/**
 * Self-hosted MediaPipe Face Landmarker assets (Apache-2.0). Loading the SDK
 * via dynamic import here keeps MediaPipe/WASM out of ordinary page bundles
 * and is only executed after the customer opens Try On.
 */
export const FACE_LANDMARKER_BASE_PATH = '/models/mediapipe/wasm';
export const FACE_LANDMARKER_MODEL_PATH = '/models/mediapipe/face_landmarker.task';

export interface FacialTransformationMatrixLike {
  rows: number;
  columns: number;
  data: ArrayLike<number>;
}

export interface FaceLandmarkerLike {
  detectForVideo(
    video: HTMLVideoElement,
    timestampMs: number
  ): {
    faceLandmarks: Array<Array<{ x: number; y: number; z: number }>>;
    facialTransformationMatrixes?: FacialTransformationMatrixLike[];
  };
  close(): void;
}

export interface FaceLandmarkerConfig {
  basePath?: string;
  modelPath?: string;
}

interface VisionTasksModuleLike {
  FilesetResolver: {
    forVisionTasks(basePath?: string): Promise<unknown>;
  };
  FaceLandmarker: {
    createFromOptions(
      fileset: unknown,
      options: Record<string, unknown>
    ): Promise<FaceLandmarkerLike>;
  };
}

export function buildFaceLandmarkerOptions(
  modelPath: string,
  delegate: 'GPU' | 'CPU'
): Record<string, unknown> {
  return {
    baseOptions: {
      modelAssetPath: modelPath,
      delegate,
    },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: true,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.45,
    minTrackingConfidence: 0.35,
  };
}

const BENIGN_WASM_INFO_PATTERN =
  /^(?:INFO:\s|I\d{4}\s)|Created TensorFlow Lite XNNPACK delegate/i;

function isBenignWasmInfoLog(args: unknown[]): boolean {
  const first = args[0];
  return typeof first === 'string' && BENIGN_WASM_INFO_PATTERN.test(first);
}

let activeFilterDepth = 0;
let originalConsoleError: typeof console.error | null = null;

function enterWasmInfoFilter(): () => void {
  if (typeof console === 'undefined' || typeof console.error !== 'function') {
    return () => {};
  }
  if (activeFilterDepth === 0) {
    originalConsoleError = console.error;
    const baseError = originalConsoleError;
    console.error = (...args: unknown[]) => {
      if (isBenignWasmInfoLog(args)) {
        if (typeof console.info === 'function') console.info(...args);
        return;
      }
      baseError.apply(console, args);
    };
  }
  activeFilterDepth += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeFilterDepth = Math.max(0, activeFilterDepth - 1);
    if (activeFilterDepth === 0 && originalConsoleError) {
      console.error = originalConsoleError;
      originalConsoleError = null;
    }
  };
}

function wrapLandmarkerWarmup(landmarker: FaceLandmarkerLike): FaceLandmarkerLike {
  if (typeof landmarker.detectForVideo !== 'function') return landmarker;
  const originalDetect = landmarker.detectForVideo.bind(landmarker);
  const originalOwnDescriptor = Object.getOwnPropertyDescriptor(landmarker, 'detectForVideo');
  const restore = () => {
    try {
      if (originalOwnDescriptor) {
        Object.defineProperty(landmarker, 'detectForVideo', originalOwnDescriptor);
      } else {
        delete (landmarker as Partial<FaceLandmarkerLike>).detectForVideo;
      }
    } catch {
      // Non-configurable object: leave warmed flag set.
    }
  };
  let warmedUp = false;
  try {
    landmarker.detectForVideo = (video, timestampMs) => {
      if (warmedUp) return originalDetect(video, timestampMs);
      warmedUp = true;
      const release = enterWasmInfoFilter();
      try {
        return originalDetect(video, timestampMs);
      } finally {
        release();
        restore();
      }
    };
  } catch {
    return landmarker;
  }
  return landmarker;
}

/**
 * Creates the on-device Face Landmarker, preferring the GPU delegate and
 * falling back to CPU if GPU init fails. Exported with an injectable loader so
 * init/fallback behaviour is unit-testable without WASM.
 */
export async function createFaceLandmarkerWith(
  loadModule: () => Promise<VisionTasksModuleLike>,
  config: FaceLandmarkerConfig = {}
): Promise<FaceLandmarkerLike> {
  const basePath = config.basePath ?? FACE_LANDMARKER_BASE_PATH;
  const modelPath = config.modelPath ?? FACE_LANDMARKER_MODEL_PATH;
  const vision = await loadModule();
  const fileset = await vision.FilesetResolver.forVisionTasks(basePath);

  const release = enterWasmInfoFilter();
  try {
    try {
      const gpuLandmarker = await vision.FaceLandmarker.createFromOptions(
        fileset,
        buildFaceLandmarkerOptions(modelPath, 'GPU')
      );
      return wrapLandmarkerWarmup(gpuLandmarker);
    } catch (gpuError) {
      try {
        const cpuLandmarker = await vision.FaceLandmarker.createFromOptions(
          fileset,
          buildFaceLandmarkerOptions(modelPath, 'CPU')
        );
        return wrapLandmarkerWarmup(cpuLandmarker);
      } catch {
        throw gpuError;
      }
    }
  } finally {
    release();
  }
}

export async function createFaceLandmarker(
  config: FaceLandmarkerConfig = {}
): Promise<FaceLandmarkerLike> {
  return createFaceLandmarkerWith(async () => {
    const vision = await import('@mediapipe/tasks-vision');
    return vision as unknown as VisionTasksModuleLike;
  }, config);
}
