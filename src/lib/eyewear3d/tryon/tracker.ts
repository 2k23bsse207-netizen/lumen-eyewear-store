/**
 * Self-hosted MediaPipe Face Landmarker assets (Apache-2.0). Loading the SDK
 * via dynamic import here keeps MediaPipe/WASM out of ordinary page bundles
 * and is only executed after the customer opens Try On.
 */
export const FACE_LANDMARKER_BASE_PATH = '/models/mediapipe/wasm';
export const FACE_LANDMARKER_MODEL_PATH = '/models/mediapipe/face_landmarker.task';

export interface FaceLandmarkerLike {
  detectForVideo(
    video: HTMLVideoElement,
    timestampMs: number
  ): {
    faceLandmarks: Array<Array<{ x: number; y: number; z: number }>>;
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
    outputFacialTransformationMatrixes: false,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  };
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

  try {
    return await vision.FaceLandmarker.createFromOptions(
      fileset,
      buildFaceLandmarkerOptions(modelPath, 'GPU')
    );
  } catch (gpuError) {
    try {
      return await vision.FaceLandmarker.createFromOptions(
        fileset,
        buildFaceLandmarkerOptions(modelPath, 'CPU')
      );
    } catch {
      throw gpuError;
    }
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
