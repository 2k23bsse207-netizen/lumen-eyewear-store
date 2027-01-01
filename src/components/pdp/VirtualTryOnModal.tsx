'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  AlertCircle,
  ChevronDown,
  RefreshCw,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import { resolveProductViewerModel } from '@/lib/eyewear3d/viewerModel';
import { clearGlbCache, loadGlbBuffer } from '@/lib/eyewear3d/glbLoader';
import {
  applyFrameColorOverride,
  configureLoadedModel,
  disposeViewerObject,
} from '@/lib/eyewear3d/viewerScene';
import { TryOnRenderer } from '@/lib/eyewear3d/tryon/renderer';
import {
  computeFaceFrame,
  computeStageProjection,
  type FaceFrame,
  type FaceLandmark,
} from '@/lib/eyewear3d/tryon/landmarks';
import {
  clampTryOnCalibration,
  computeGlassesPose,
  DEFAULT_TRYON_CALIBRATION,
  TRYON_CALIBRATION_RANGES,
  type GlassesPose,
  type TryOnCalibration,
} from '@/lib/eyewear3d/tryon/fitting';
import { PoseSmoother } from '@/lib/eyewear3d/tryon/smoothing';
import {
  evaluateFrameFit,
  FaceProfileAnalyzer,
  formatFaceShapeLabel,
  type FaceProfile,
} from '@/lib/eyewear3d/tryon/faceProfile';
import {
  computeAverageLuma,
  deriveVtoGuidance,
  type VtoGuidance,
} from '@/lib/eyewear3d/tryon/guidance';
import { executeTryOnModelSwap } from '@/lib/eyewear3d/tryon/modelSwap';
import {
  clearSessionTryOnCalibration,
  loadSessionTryOnCalibration,
  saveSessionTryOnCalibration,
} from '@/lib/eyewear3d/tryon/calibrationStorage';
import {
  CameraSession,
  waitForVideoReady,
} from '@/lib/eyewear3d/tryon/camera';
import {
  createFaceLandmarker,
  type FaceLandmarkerLike,
} from '@/lib/eyewear3d/tryon/tracker';
import {
  checkVtoSupport,
  getVtoError,
  getVtoErrorForException,
  type VtoErrorInfo,
} from '@/lib/eyewear3d/tryon/errors';

export interface VirtualTryOnModalProps {
  product: EyewearProduct;
  selectedSwatch: FrameSwatch;
  onSelectSwatch?: (swatch: FrameSwatch) => void;
  onClose: () => void;
}

type VtoPhase = 'initializing' | 'live' | 'error' | 'paused' | 'unsupported';
type ModelStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';

const LOST_FACE_GRACE_MS = 750;
const DETECT_INTERVAL_MS = 33;
const LUMINANCE_SAMPLE_INTERVAL_MS = 1200;

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: () => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

const CALIBRATION_FIELDS: Array<{
  key: keyof TryOnCalibration;
  label: string;
  format: (value: number) => string;
}> = [
  {
    key: 'size',
    label: 'Frame size',
    format: (value) => `${Math.round(value * 100)}%`,
  },
  {
    key: 'offsetXmm',
    label: 'Horizontal',
    format: (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)} mm`,
  },
  {
    key: 'offsetYmm',
    label: 'Vertical',
    format: (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)} mm`,
  },
  {
    key: 'depthMm',
    label: 'Depth',
    format: (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)} mm`,
  },
  {
    key: 'tiltDeg',
    label: 'Tilt',
    format: (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}°`,
  },
];

const INITIAL_GUIDANCE: VtoGuidance = {
  code: 'searching',
  label: 'Finding your face…',
  showGlasses: false,
  tone: 'wait',
};

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50] focus-visible:ring-offset-2';

export default function VirtualTryOnModal({
  product,
  selectedSwatch,
  onSelectSwatch,
  onClose,
}: VirtualTryOnModalProps) {
  const titleId = useId();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<TryOnRenderer | null>(null);
  const loadedModelRef = useRef<{
    url: string;
    bboxWidthUnits: number;
    frontWidthUnits: number;
    frameWidthMm: number;
    bridgeYOffsetMm: number;
  } | null>(null);
  const sessionStopRef = useRef<(() => void) | null>(null);
  const calibrationRef = useRef<TryOnCalibration>({
    ...DEFAULT_TRYON_CALIBRATION,
  });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [sessionNonce, setSessionNonce] = useState(0);
  const [rendererVersion, setRendererVersion] = useState(0);
  const [modelRetryNonce, setModelRetryNonce] = useState(0);
  const [phase, setPhase] = useState<VtoPhase>('initializing');
  const [errorInfo, setErrorInfo] = useState<VtoErrorInfo | null>(null);
  const [hud, setHud] = useState<VtoGuidance>(INITIAL_GUIDANCE);
  const [modelStatus, setModelStatus] = useState<ModelStatus>('idle');
  const [modelError, setModelError] = useState<string | null>(null);
  const [calibration, setCalibration] = useState<TryOnCalibration>(() => {
    const initial = loadSessionTryOnCalibration(product.id);
    calibrationRef.current = initial;
    return initial;
  });
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const faceAnalyzerRef = useRef<FaceProfileAnalyzer>(new FaceProfileAnalyzer());
  const lastProfileKeyRef = useRef('');
  const [faceProfile, setFaceProfile] = useState<FaceProfile>(() =>
    faceAnalyzerRef.current.getProfile()
  );

  const handleReanalyzeFace = useCallback(() => {
    faceAnalyzerRef.current.reset();
    lastProfileKeyRef.current = '';
    setFaceProfile(faceAnalyzerRef.current.getProfile());
  }, []);

  // Sync calibration when the active product changes (session-scoped only).
  useEffect(() => {
    const stored = loadSessionTryOnCalibration(product.id);
    calibrationRef.current = stored;
    setCalibration(stored);
  }, [product.id]);

  const resolvedModel = useMemo(
    () => resolveProductViewerModel(product, selectedSwatch),
    [product, selectedSwatch]
  );
  const usableSwatches = useMemo(
    () =>
      product.swatches.filter(
        (swatch) => resolveProductViewerModel(product, swatch) !== null
      ),
    [product]
  );

  const handleClose = useCallback(() => {
    // Stop camera tracks synchronously before the parent unmounts the modal.
    sessionStopRef.current?.();
    onCloseRef.current();
  }, []);

  const updateCalibration = useCallback(
    (patch: Partial<TryOnCalibration>) => {
      const next = clampTryOnCalibration({ ...calibrationRef.current, ...patch });
      calibrationRef.current = next;
      setCalibration(next);
      saveSessionTryOnCalibration(product.id, next);
    },
    [product.id]
  );

  const resetCalibration = useCallback(() => {
    const next = clampTryOnCalibration(DEFAULT_TRYON_CALIBRATION);
    calibrationRef.current = next;
    setCalibration(next);
    clearSessionTryOnCalibration(product.id);
  }, [product.id]);

  // Modal affordances: body scroll lock, Escape close, initial focus.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const focusTarget = panelRef.current;
    const timer = window.setTimeout(() => {
      focusTarget?.focus({ preventScroll: true });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [handleClose]);

  // If the selected variant loses its model, try-on is no longer available.
  useEffect(() => {
    if (!resolvedModel) handleClose();
  }, [resolvedModel, handleClose]);

  // Camera + on-device tracker session. Restarts only on retry/resume, never
  // when the selected variant changes.
  useEffect(() => {
    let disposed = false;
    const stage = stageRef.current;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!stage || !video || !canvas) return;

    if (typeof document !== 'undefined' && document.hidden) {
      setPhase('paused');
      return;
    }

    setPhase('initializing');
    setErrorInfo(null);
    setHud(INITIAL_GUIDANCE);

    const supportError = checkVtoSupport({
      isSecureContext:
        typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false,
      hasMediaDevices:
        typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices),
      hasGetUserMedia:
        typeof navigator !== 'undefined' &&
        typeof navigator.mediaDevices?.getUserMedia === 'function',
    });
    if (supportError) {
      setPhase(supportError.canRetry ? 'error' : 'unsupported');
      setErrorInfo(supportError);
      return;
    }

    let renderer: TryOnRenderer;
    try {
      renderer = new TryOnRenderer(canvas);
    } catch {
      const info = getVtoError('webgl-unavailable');
      setPhase('error');
      setErrorInfo(info);
      return;
    }
    rendererRef.current = renderer;
    loadedModelRef.current = null;
    setRendererVersion((version) => version + 1);

    const stageSize = {
      width: Math.max(1, stage.clientWidth),
      height: Math.max(1, stage.clientHeight),
    };
    renderer.resize(stageSize.width, stageSize.height);

    const abortController = new AbortController();
    let cameraSession: CameraSession | null = null;
    let landmarker: FaceLandmarkerLike | null = null;
    let stopped = false;
    let running = false;
    let rafRender = 0;
    let rafDetect = 0;
    let rvfcHandle: number | null = null;
    let lastVideoTime = -1;
    let lastDetectAt = 0;
    let lastDetectTimestamp = 0;
    let lastFaceSeenAt = -Infinity;
    let lastFaceFrame: FaceFrame | null = null;
    let faceDirty = false;
    let lastSmoothedInput: {
      position: [number, number, number];
      quaternion: [number, number, number, number];
      scale: number;
    } | null = null;
    let hadFace = false;
    let lastGuidanceKey = '';
    let lastLuminanceSampleAt = -Infinity;
    let lastLuminance: number | null = null;
    let luminanceCanvas: HTMLCanvasElement | null = null;
    let luminanceContext: CanvasRenderingContext2D | null = null;
    const smoother = new PoseSmoother();

    const stopLoops = () => {
      running = false;
      if (rafRender) {
        cancelAnimationFrame(rafRender);
        rafRender = 0;
      }
      if (rafDetect) {
        cancelAnimationFrame(rafDetect);
        rafDetect = 0;
      }
      if (rvfcHandle !== null) {
        (video as VideoWithFrameCallback).cancelVideoFrameCallback?.(rvfcHandle);
        rvfcHandle = null;
      }
    };

    const stopLiveResources = () => {
      if (stopped) return;
      stopped = true;
      stopLoops();
      abortController.abort();
      // CameraSession owns and stops every track; only detach the element here.
      cameraSession?.stop();
      if (video.srcObject) video.srcObject = null;
      try {
        video.pause();
      } catch {
        // Ignore pause errors from already-detached video elements.
      }
      const activeLandmarker = landmarker;
      landmarker = null;
      try {
        activeLandmarker?.close();
      } catch {
        // Ignore MediaPipe cleanup errors.
      }
      renderer.setPose(null);
      renderer.render();
    };
    sessionStopRef.current = stopLiveResources;

    const setGuidance = (nextFace: FaceFrame | null) => {
      const next = deriveVtoGuidance({
        face: nextFace,
        luminance: nextFace ? null : lastLuminance,
      });
      const key = `${next.code}|${next.label}|${next.detail ?? ''}|${next.showGlasses}`;
      if (key === lastGuidanceKey) return;
      lastGuidanceKey = key;
      setHud(next);
    };

    const sampleVideoLuminance = (): number | null => {
      try {
        if (!luminanceCanvas) {
          luminanceCanvas = document.createElement('canvas');
          luminanceCanvas.width = 40;
          luminanceCanvas.height = 30;
          luminanceContext = luminanceCanvas.getContext('2d', {
            willReadFrequently: true,
          });
        }
        if (!luminanceContext || !luminanceCanvas) return null;
        luminanceContext.drawImage(
          video,
          0,
          0,
          luminanceCanvas.width,
          luminanceCanvas.height
        );
        const pixels = luminanceContext.getImageData(
          0,
          0,
          luminanceCanvas.width,
          luminanceCanvas.height
        ).data;
        return computeAverageLuma(pixels);
      } catch {
        return null;
      }
    };

    const failTracking = () => {
      if (disposed) return;
      stopLiveResources();
      setErrorInfo(getVtoError('tracking-failed'));
      setPhase('error');
    };

    const runDetection = (now: number) => {
      if (
        !running ||
        stopped ||
        !landmarker ||
        video.readyState < 2 ||
        video.videoWidth <= 0
      ) {
        return;
      }
      if (now - lastDetectAt < DETECT_INTERVAL_MS) return;
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      lastDetectAt = now;

      const projection = computeStageProjection(
        video.videoWidth,
        video.videoHeight,
        stageSize.width,
        stageSize.height
      );
      if (!projection) return;

      const timestamp = Math.max(now, lastDetectTimestamp + 1);
      lastDetectTimestamp = timestamp;

      let faceLandmarks: FaceLandmark[] | undefined;
      let facialMatrix:
        | { rows: number; columns: number; data: ArrayLike<number> }
        | undefined;
      try {
        const result = landmarker.detectForVideo(video, timestamp);
        faceLandmarks = result.faceLandmarks?.[0] as FaceLandmark[] | undefined;
        facialMatrix = result.facialTransformationMatrixes?.[0];
      } catch {
        failTracking();
        return;
      }

      const face = computeFaceFrame(faceLandmarks, projection, facialMatrix);
      if (face) {
        if (!hadFace) {
          smoother.reset();
          hadFace = true;
        }
        lastFaceFrame = face;
        faceDirty = true;
        lastFaceSeenAt = now;
        lastLuminance = null;
        const nextProfile = faceAnalyzerRef.current.ingest({
          faceWidthPx: face.faceWidthPx,
          faceHeightPx: face.faceHeightPx,
          eyeDistancePx: face.eyeDistancePx,
          jawWidthPx: face.jawWidthPx,
          foreheadWidthPx: face.foreheadWidthPx,
          yawDeg: face.yawDeg,
          pitchDeg: face.pitchDeg,
        });
        const profileKey = `${nextProfile.ready}|${Math.round(nextProfile.progress * 5)}|${nextProfile.faceShape}|${nextProfile.estimatedFaceWidthMm}`;
        if (profileKey !== lastProfileKeyRef.current) {
          lastProfileKeyRef.current = profileKey;
          setFaceProfile(nextProfile);
          if (nextProfile.ready) {
            renderer.setHeadProfile(nextProfile);
          }
        }
        setGuidance(face);
        return;
      }

      if (now - lastFaceSeenAt <= LOST_FACE_GRACE_MS) return;
      if (hadFace) {
        hadFace = false;
        lastFaceFrame = null;
        faceDirty = false;
        lastSmoothedInput = null;
      }
      if (now - lastLuminanceSampleAt >= LUMINANCE_SAMPLE_INTERVAL_MS) {
        lastLuminanceSampleAt = now;
        lastLuminance = sampleVideoLuminance();
      }
      setGuidance(null);
    };

    const startLoops = () => {
      if (running || stopped || !landmarker) return;
      running = true;
      smoother.reset();

      const renderFrame = () => {
        if (!running) return;
        const now = performance.now();
        const loaded = loadedModelRef.current;
        const face = lastFaceFrame;
        const withinGrace =
          Boolean(face) && now - lastFaceSeenAt <= LOST_FACE_GRACE_MS;
        if (face && withinGrace && loaded) {
          if (faceDirty || !lastSmoothedInput) {
            lastSmoothedInput = smoother.update(
              {
                position: face.anchor,
                quaternion: face.quaternion,
                scale: face.faceWidthPx,
              },
              now
            );
            faceDirty = false;
          }
          // Always compute pose from the latest SMOOTHED tracker state (never
          // overwrite intermediate 60fps frames with raw unsmoothed landmarks).
          const activeProfile = faceAnalyzerRef.current.getProfile();
          const smoothedPose: GlassesPose | null = computeGlassesPose(
            {
              anchor: lastSmoothedInput.position,
              quaternion: lastSmoothedInput.quaternion,
              faceWidthPx: lastSmoothedInput.scale,
              faceHeightPx: face.faceHeightPx,
              eyeDistancePx: face.eyeDistancePx,
              yawDeg: face.yawDeg,
              pitchDeg: face.pitchDeg,
              widthToHeightRatio: activeProfile.ready
                ? activeProfile.widthToHeightRatio
                : undefined,
              ipdToWidthRatio: activeProfile.ready
                ? activeProfile.ipdToWidthRatio
                : undefined,
            },
            {
              frameWidthMm: loaded.frameWidthMm,
              bboxWidthUnits: loaded.bboxWidthUnits,
              frontWidthUnits: loaded.frontWidthUnits,
              bridgeYOffsetMm: loaded.bridgeYOffsetMm,
            },
            calibrationRef.current
          );
          renderer.setPose(smoothedPose);
        } else {
          renderer.setPose(null);
        }
        renderer.render();
        rafRender = requestAnimationFrame(renderFrame);
      };
      rafRender = requestAnimationFrame(renderFrame);

      const videoWithFrameCallback = video as VideoWithFrameCallback;
      if (typeof videoWithFrameCallback.requestVideoFrameCallback === 'function') {
        const onVideoFrame = () => {
          if (!running) return;
          runDetection(performance.now());
          if (running) {
            rvfcHandle =
              videoWithFrameCallback.requestVideoFrameCallback?.(onVideoFrame) ??
              null;
          }
        };
        rvfcHandle =
          videoWithFrameCallback.requestVideoFrameCallback(onVideoFrame);
      } else {
        const onAnimationFrame = () => {
          if (!running) return;
          runDetection(performance.now());
          if (running) rafDetect = requestAnimationFrame(onAnimationFrame);
        };
        rafDetect = requestAnimationFrame(onAnimationFrame);
      }
    };

    const startSession = async () => {
      cameraSession = new CameraSession({
        mediaDevices:
          typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined,
        onInterrupted: () => {
          if (disposed || stopped) return;
          stopLiveResources();
          setErrorInfo(getVtoError('camera-interrupted'));
          setPhase('error');
        },
      });

      const cameraPromise = cameraSession.start().then(
        (stream) => ({ ok: true as const, stream }),
        (error) => ({ ok: false as const, error })
      );
      const trackerPromise = createFaceLandmarker().then(
        (instance) => ({ ok: true as const, instance }),
        (error) => ({ ok: false as const, error })
      );
      const stopStream = (stream: MediaStream) => {
        for (const track of stream.getTracks()) track.stop();
      };
      const closeTracker = (result: Awaited<typeof trackerPromise>) => {
        if (!result.ok) return;
        try {
          result.instance.close();
        } catch {
          // Ignore MediaPipe cleanup errors from an abandoned session.
        }
      };

      // Surface camera errors as soon as they happen even if the tracking
      // runtime is still downloading; the late tracker is then discarded.
      const cameraResult = await cameraPromise;
      if (disposed || stopped) {
        if (cameraResult.ok) stopStream(cameraResult.stream);
        void trackerPromise.then(closeTracker);
        return;
      }
      if (!cameraResult.ok) {
        void trackerPromise.then(closeTracker);
        stopLoops();
        setErrorInfo(getVtoErrorForException(cameraResult.error));
        setPhase('error');
        return;
      }

      const trackerResult = await trackerPromise;
      if (disposed || stopped) {
        // CameraSession.stop() already stopped the stream on teardown.
        closeTracker(trackerResult);
        return;
      }
      if (!trackerResult.ok) {
        cameraSession?.stop();
        stopLoops();
        setErrorInfo(getVtoError('tracking-init-failed'));
        setPhase('error');
        return;
      }

      landmarker = trackerResult.instance;
      video.srcObject = cameraResult.stream;
      try {
        await waitForVideoReady(video, abortController.signal);
        await video.play();
      } catch (error) {
        if (disposed || stopped) return;
        if (error instanceof Error && error.name === 'AbortError') return;
        stopLiveResources();
        setErrorInfo(getVtoErrorForException(error));
        setPhase('error');
        return;
      }
      if (disposed || stopped) return;

      setPhase('live');
      startLoops();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'hidden' || stopped || disposed) return;
      stopLiveResources();
      setPhase((current) =>
        current === 'error' || current === 'unsupported' ? current : 'paused'
      );
    };
    const handlePageHide = () => {
      if (!stopped) stopLiveResources();
    };
    const handleWebglContextLost = (event: Event) => {
      event.preventDefault();
      if (disposed || stopped) return;
      stopLiveResources();
      setErrorInfo(getVtoError('webgl-unavailable'));
      setPhase('error');
    };

    const resizeObserver = new ResizeObserver(() => {
      const width = Math.max(1, stage.clientWidth);
      const height = Math.max(1, stage.clientHeight);
      stageSize.width = width;
      stageSize.height = height;
      if (!disposed) renderer.resize(width, height);
    });
    resizeObserver.observe(stage);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    canvas.addEventListener('webglcontextlost', handleWebglContextLost);

    void startSession();

    return () => {
      disposed = true;
      stopLiveResources();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      canvas.removeEventListener('webglcontextlost', handleWebglContextLost);
      if (sessionStopRef.current === stopLiveResources) {
        sessionStopRef.current = null;
      }
      if (rendererRef.current === renderer) {
        rendererRef.current = null;
      }
      loadedModelRef.current = null;
      renderer.dispose();
    };
  }, [sessionNonce]);

  // Loads the resolved variant GLB once the overlay renderer exists, and
  // swaps/recolours it in place when the customer switches variants. Camera
  // and tracking are untouched.
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || rendererVersion === 0) return;

    const current = loadedModelRef.current;
    const frameWidthMm = resolvedModel?.model.config.frameWidthMm ?? 140;
    const controller = new AbortController();
    let cancelled = false;
    const isStale = () => cancelled || rendererRef.current !== renderer;

    const clearCurrentModel = () => {
      renderer.clearModel();
      loadedModelRef.current = null;
      setLoadedUrl(null);
    };

    if (resolvedModel && current?.url !== resolvedModel.model.asset.url) {
      setModelStatus('loading');
      setModelError(null);
    }

    void executeTryOnModelSwap<{
      scene: THREE.Object3D;
      centerX: number;
      centerY: number;
      bridgeRearZ?: number;
      bridgeYOffsetMm: number;
      bboxWidthUnits: number;
      frontWidthUnits: number;
    }>({
      currentUrl: current?.url ?? null,
      next: resolvedModel,
      isStale,
      clearModel: clearCurrentModel,
      applyFrameColor: (frameColorOverride) => {
        renderer.applyFrameColor(frameColorOverride);
        if (current && resolvedModel) {
          loadedModelRef.current = {
            ...current,
            frameWidthMm: resolvedModel.model.config.frameWidthMm,
          };
          setLoadedUrl(current.url);
        }
      },
      loadModel: async (url) => {
        const buffer = await loadGlbBuffer(url, { signal: controller.signal });
        const loader = new GLTFLoader();
        const gltf = await loader.parseAsync(buffer, '').catch(() => {
          throw new Error('We couldn’t read this 3D frame file.');
        });
        if (configureLoadedModel(gltf.scene) === 0) {
          disposeViewerObject(gltf.scene);
          throw new Error('This 3D frame doesn’t contain a viewable shape.');
        }
        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        if (box.isEmpty()) {
          disposeViewerObject(gltf.scene);
          throw new Error('This 3D frame doesn’t contain a viewable shape.');
        }
        const center = box.getCenter(new THREE.Vector3());
        const bboxWidthUnits = box.max.x - box.min.x;
        if (!(bboxWidthUnits > 0)) {
          disposeViewerObject(gltf.scene);
          throw new Error('This 3D frame doesn’t contain a viewable shape.');
        }

        // Measure true rim-to-rim optical width (Rim_Left + Rim_Right + Bridge),
        // excluding flared Endpiece wings and curved temple tips so cat-eye horns
        // never shrink or distort fitting scale. Align Y on the optical lens axis.
        const frontFrame = gltf.scene.getObjectByName('FrontFrame');
        const frontBox = frontFrame ? new THREE.Box3().setFromObject(frontFrame) : null;
        const rimLeft = gltf.scene.getObjectByName('Rim_Left');
        const rimRight = gltf.scene.getObjectByName('Rim_Right');
        const bridge = gltf.scene.getObjectByName('Bridge');
        const rimSpanBox = new THREE.Box3();
        if (rimLeft) rimSpanBox.expandByObject(rimLeft);
        if (rimRight) rimSpanBox.expandByObject(rimRight);
        if (bridge) rimSpanBox.expandByObject(bridge);
        const rimSpanWidth =
          !rimSpanBox.isEmpty() ? rimSpanBox.max.x - rimSpanBox.min.x : 0;
        const frontWidthUnits =
          rimSpanWidth > 0
            ? rimSpanWidth
            : frontBox && !frontBox.isEmpty() && frontBox.max.x - frontBox.min.x > 0
              ? frontBox.max.x - frontBox.min.x
              : bboxWidthUnits;
        const lensLeft = gltf.scene.getObjectByName('Lens_Left');
        const lensRight = gltf.scene.getObjectByName('Lens_Right');
        let centerY = center.y;
        if (lensLeft && lensRight) {
          const leftBox = new THREE.Box3().setFromObject(lensLeft);
          const rightBox = new THREE.Box3().setFromObject(lensRight);
          if (!leftBox.isEmpty() && !rightBox.isEmpty()) {
            centerY =
              (leftBox.getCenter(new THREE.Vector3()).y +
                rightBox.getCenter(new THREE.Vector3()).y) /
              2;
          }
        } else if (frontBox && !frontBox.isEmpty()) {
          centerY = frontBox.getCenter(new THREE.Vector3()).y;
        }
        const centerX =
          !rimSpanBox.isEmpty()
            ? rimSpanBox.getCenter(new THREE.Vector3()).x
            : frontBox && !frontBox.isEmpty()
              ? frontBox.getCenter(new THREE.Vector3()).x
              : center.x;

        const bridgeBox = bridge ? new THREE.Box3().setFromObject(bridge) : null;
        const bridgeRearZ =
          bridgeBox && !bridgeBox.isEmpty() && Number.isFinite(bridgeBox.min.z)
            ? bridgeBox.min.z
            : undefined;
        // High-bridge frames (round, aviator, rectangle) place the bridge bar
        // ~10-13 mm above lensCenterY; nudging them slightly downward seats the
        // bridge naturally on the nasal saddle with pupils in the upper lens.
        const bridgeRelY =
          bridgeBox && !bridgeBox.isEmpty()
            ? (bridgeBox.getCenter(new THREE.Vector3()).y - centerY) *
              (frameWidthMm / frontWidthUnits)
            : 6;
        const bridgeYOffsetMm = Math.max(
          -4,
          Math.min(1.5, -1.5 - Math.max(0, bridgeRelY - 7) * 0.32)
        );

        return {
          scene: gltf.scene,
          centerX,
          centerY,
          bridgeRearZ,
          bridgeYOffsetMm,
          bboxWidthUnits,
          frontWidthUnits,
        };
      },
      commitModel: (model, url, frameColorOverride) => {
        applyFrameColorOverride(model.scene, frameColorOverride);
        renderer.setModel(
          model.scene,
          model.centerX,
          model.centerY,
          model.bridgeRearZ
        );
        loadedModelRef.current = {
          url,
          bboxWidthUnits: model.bboxWidthUnits,
          frontWidthUnits: model.frontWidthUnits,
          frameWidthMm,
          bridgeYOffsetMm: model.bridgeYOffsetMm,
        };
        setLoadedUrl(url);
      },
      disposeModel: (model) => {
        disposeViewerObject(model.scene);
      },
    }).then((result) => {
      if (isStale() || result.status === 'aborted') return;
      setModelStatus(result.status);
      setModelError(result.errorMessage);
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [rendererVersion, resolvedModel, modelRetryNonce]);

  const handleRetrySession = () => {
    setSessionNonce((nonce) => nonce + 1);
  };

  const handleRetryModel = () => {
    if (resolvedModel) clearGlbCache(resolvedModel.model.asset.url);
    setModelRetryNonce((nonce) => nonce + 1);
  };

  const isLive = phase === 'live';
  const isModelReady = modelStatus === 'ready';
  const showGlassesGuidance = isLive && isModelReady && hud.showGlasses;
  const showFaceGuide =
    isLive && !isModelReady && modelStatus !== 'error'
      ? true
      : isLive && !hud.showGlasses && modelStatus === 'ready';
  const statusLabel =
    phase === 'initializing'
      ? 'Starting camera…'
      : phase === 'paused'
        ? 'Camera paused'
        : phase === 'error' || phase === 'unsupported'
          ? 'Try-on unavailable'
          : !isModelReady && modelStatus === 'error'
            ? 'Frame unavailable'
            : !isModelReady
              ? 'Loading frame…'
              : hud.label;
  const statusToneLive =
    isLive && isModelReady && hud.tone === 'live' && !modelError;

  const showOverlayError =
    (phase === 'error' || phase === 'unsupported') && errorInfo;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#032B2F]/80 p-0 backdrop-blur-sm sm:p-4 lg:p-6"
      data-vto-modal
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex h-[100dvh] w-full max-w-[1080px] flex-col overflow-hidden bg-[#F3F8F9] outline-none sm:h-[min(92dvh,780px)] sm:rounded-[28px] sm:shadow-2xl lg:flex-row"
      >
        {/* Camera stage */}
        <div
          ref={stageRef}
          className="relative min-h-0 flex-1 overflow-hidden bg-[#06343A]"
          data-vto-stage
          data-vto-phase={phase}
          data-vto-hud={isLive && isModelReady ? hud.code : modelStatus}
          data-vto-model={modelStatus}
          data-vto-loaded-url={loadedUrl ?? ''}
          data-vto-tracking={showGlassesGuidance ? 'on' : 'off'}
        >
          <video
            ref={videoRef}
            className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover"
            autoPlay
            muted
            playsInline
            aria-label="Front camera preview"
          />
          <canvas
            key={sessionNonce}
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          />

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#032B2F]/35 via-transparent to-[#032B2F]/45" />

          {/* Status chip */}
          <div className="absolute left-3 top-3 z-20 sm:left-4 sm:top-4">
            <div
              className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/90 px-3 py-1.5 shadow-sm backdrop-blur"
              role="status"
              aria-live="polite"
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  statusToneLive
                    ? 'bg-emerald-500 motion-safe:animate-pulse'
                    : 'bg-[#F7D426]'
                }`}
              />
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-[#054A50]">
                {statusLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close virtual try-on and turn off camera"
            className={`absolute right-3 top-3 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/70 bg-white/90 text-[#054A50] shadow-sm backdrop-blur transition-colors hover:bg-white hover:text-[#03373C] motion-reduce:transition-none sm:right-4 sm:top-4 ${focusRing}`}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          {/* Face positioning guide */}
          {showFaceGuide && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[52%] w-[46%] max-w-[250px] -translate-x-1/2 -translate-y-1/2 rounded-[48%] border-2 border-dashed border-white/60"
            />
          )}

          {/* Initializing overlay */}
          {phase === 'initializing' && (
            <div
              className="absolute inset-0 z-10 flex items-center justify-center bg-[#032B2F]/45 p-5"
              role="status"
              aria-live="polite"
            >
              <div className="max-w-xs rounded-2xl border border-white/60 bg-white/95 px-5 py-4 text-center shadow-xl">
                <span
                  aria-hidden="true"
                  className="mx-auto mb-2.5 block h-6 w-6 animate-spin rounded-full border-2 border-[#CBE6EE] border-t-[#054A50] motion-reduce:animate-none"
                />
                <p className="font-display text-sm font-bold text-[#054A50]">
                  Starting your try-on…
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#284E52]">
                  Loading the camera and on-device face tracking. Nothing leaves
                  your device.
                </p>
              </div>
            </div>
          )}

          {/* Paused overlay */}
          {phase === 'paused' && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#032B2F]/60 p-5">
              <div className="max-w-xs rounded-2xl border border-white/60 bg-white/95 px-5 py-4 text-center shadow-xl">
                <p className="font-display text-sm font-bold text-[#054A50]">
                  Camera paused
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#284E52]">
                  We turned your camera off when this tab was hidden. Resume
                  whenever you’re ready.
                </p>
                <button
                  type="button"
                  onClick={handleRetrySession}
                  className={`mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#054A50] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#03373C] motion-reduce:transition-none ${focusRing}`}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Resume camera
                </button>
              </div>
            </div>
          )}

          {/* Fatal camera / tracker / WebGL error */}
          {showOverlayError && errorInfo && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#032B2F]/65 p-5">
              <div
                role="alert"
                className="w-full max-w-sm rounded-2xl border border-[#CBE6EE] bg-white px-5 py-5 text-center shadow-xl"
              >
                <span
                  aria-hidden="true"
                  className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#E3F2F6] text-[#054A50]"
                >
                  <AlertCircle className="h-5 w-5" />
                </span>
                <p className="font-display text-base font-bold text-[#054A50]">
                  {errorInfo.title}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#284E52]">
                  {errorInfo.message}
                </p>
                <div className="mt-4 flex items-center justify-center gap-2">
                  {errorInfo.canRetry && (
                    <button
                      type="button"
                      onClick={handleRetrySession}
                      className={`inline-flex items-center gap-1.5 rounded-full bg-[#054A50] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#03373C] motion-reduce:transition-none ${focusRing}`}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Try again
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClose}
                    className={`inline-flex items-center rounded-full border border-[#CBE6EE] px-4 py-2 text-xs font-semibold text-[#054A50] transition-colors hover:border-[#054A50] hover:bg-[#F4FAFB] motion-reduce:transition-none ${focusRing}`}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* No-face / low-light guidance card */}
          {isLive && modelStatus !== 'error' && !hud.showGlasses && (
            <div
              className="pointer-events-none absolute inset-x-4 bottom-5 z-10 flex justify-center sm:bottom-7"
              role="status"
              aria-live="polite"
            >
              <div className="flex max-w-sm items-start gap-3 rounded-2xl border border-white/70 bg-white/94 px-4 py-3 text-left shadow-lg backdrop-blur">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E3F2F6] text-[#054A50]"
                >
                  {hud.code === 'low-light' ? (
                    <Sun className="h-4 w-4" />
                  ) : (
                    <ScanFace className="h-4 w-4" />
                  )}
                </span>
                <span>
                  <span className="block text-xs font-bold text-[#054A50]">
                    {hud.code === 'low-light' ? hud.label : 'Center your face in the frame'}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-[#284E52]">
                    {hud.detail ??
                      'Make sure your face is well lit and fully visible.'}
                  </span>
                </span>
              </div>
            </div>
          )}

          {/* Position / distance guidance pill while tracking */}
          {isLive && isModelReady && hud.showGlasses && hud.code !== 'tracking' && (
            <div
              className="pointer-events-none absolute inset-x-4 bottom-5 z-10 flex justify-center sm:bottom-7"
              role="status"
              aria-live="polite"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/92 px-4 py-2 text-xs font-semibold text-[#054A50] shadow-lg backdrop-blur">
                <ScanFace className="h-4 w-4" aria-hidden="true" />
                {hud.label}
              </div>
            </div>
          )}

          {/* Frame model error while camera stays live */}
          {isLive && modelStatus === 'error' && (
            <div className="absolute inset-x-4 bottom-5 z-10 flex justify-center sm:bottom-7">
              <div
                role="alert"
                className="flex max-w-sm items-center gap-3 rounded-2xl border border-amber-200 bg-white/95 px-4 py-3 shadow-lg"
              >
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#054A50]">
                    We couldn’t load this frame
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#284E52]">
                    {modelError ?? 'Please try again.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRetryModel}
                  className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-[#054A50] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#03373C] motion-reduce:transition-none ${focusRing}`}
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Retry
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <aside className="flex max-h-[46dvh] w-full shrink-0 flex-col gap-4 overflow-y-auto border-t border-[#CBE6EE] bg-white p-4 sm:p-5 lg:max-h-none lg:w-[336px] lg:border-l lg:border-t-0 lg:p-6">
          <div>
            <p className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-[#09737D]">
              Live Virtual Try-On
            </p>
            <h2
              id={titleId}
              className="mt-1 font-display text-xl font-extrabold leading-tight text-[#054A50]"
            >
              {product.name}
            </h2>
            <p className="mt-1 text-xs text-[#284E52]">
              {selectedSwatch.name} · {product.brandLine}
            </p>
          </div>

          {/* Live face analysis & fit readout */}
          {isLive && (
            <div className="rounded-xl border border-[#CBE6EE] bg-[#F7FBFC] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#054A50]">
                  <ScanFace className="h-3.5 w-3.5" aria-hidden="true" />
                  {faceProfile.ready ? 'Face fit analyzed' : 'Analyzing your face…'}
                </span>
                {faceProfile.ready && (
                  <button
                    type="button"
                    onClick={handleReanalyzeFace}
                    className={`text-[10.5px] font-semibold text-[#09737D] hover:underline ${focusRing}`}
                  >
                    Re-scan
                  </button>
                )}
              </div>
              {faceProfile.ready ? (
                (() => {
                  const frameWidthMm =
                    resolvedModel?.model.config.frameWidthMm ?? 140;
                  const fit = evaluateFrameFit(frameWidthMm, faceProfile);
                  return (
                    <div className="mt-1.5 space-y-1">
                      <p className="text-[11px] font-semibold text-[#054A50]">
                        {fit.verdict} · {formatFaceShapeLabel(faceProfile.faceShape)} face · ~
                        {faceProfile.estimatedFaceWidthMm} mm
                      </p>
                      <p className="text-[10.5px] leading-snug text-[#284E52]/85">
                        {fit.summary} Turn left or right to check temple fit.
                      </p>
                    </div>
                  );
                })()
              ) : (
                <div className="mt-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCEEF2]">
                    <div
                      className="h-full rounded-full bg-[#054A50] transition-[width] duration-200"
                      style={{
                        width: `${Math.max(8, Math.round(faceProfile.progress * 100))}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1 text-[10.5px] text-[#284E52]/80">
                    Look straight ahead briefly so we can tune scale and bridge alignment.
                  </p>
                </div>
              )}
            </div>
          )}

          {onSelectSwatch && usableSwatches.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#284E52]">
                Frame colour
              </p>
              <div
                className="mt-2 flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Frame colour"
              >
                {usableSwatches.map((swatch) => {
                  const active = swatch.id === selectedSwatch.id;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      onClick={() => onSelectSwatch(swatch)}
                      aria-label={`Try ${swatch.name}`}
                      aria-pressed={active}
                      title={swatch.name}
                      className={`h-8 w-8 rounded-full border transition-transform cursor-pointer ${focusRing} ${
                        active
                          ? 'scale-105 border-[#054A50] ring-2 ring-[#054A50]/25 ring-offset-2'
                          : 'border-gray-300 hover:scale-105'
                      }`}
                      style={{
                        background: swatch.secondaryHex
                          ? `linear-gradient(135deg, ${swatch.hex} 50%, ${swatch.secondaryHex} 50%)`
                          : swatch.hex,
                      }}
                    />
                  );
                })}
                <span className="ml-1 text-xs font-medium text-[#284E52]">
                  {selectedSwatch.name}
                </span>
              </div>
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={() => setAdjustOpen((open) => !open)}
              aria-expanded={adjustOpen}
              aria-controls="vto-fit-controls"
              className={`flex w-full items-center justify-between gap-2 rounded-xl border border-[#CBE6EE] bg-[#F7FBFC] px-3.5 py-2.5 text-xs font-semibold text-[#054A50] transition-colors hover:border-[#054A50] motion-reduce:transition-none ${focusRing}`}
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Adjust fit
              </span>
              <ChevronDown
                aria-hidden="true"
                className={`h-4 w-4 transition-transform motion-reduce:transition-none ${
                  adjustOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {adjustOpen && (
              <div
                id="vto-fit-controls"
                className="mt-2 space-y-3 rounded-xl border border-[#CBE6EE] bg-white p-3.5"
              >
                {CALIBRATION_FIELDS.map((field) => {
                  const range = TRYON_CALIBRATION_RANGES[field.key];
                  const value = calibration[field.key];
                  return (
                    <label key={field.key} className="block">
                      <span className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#284E52]">
                        <span>{field.label}</span>
                        <span className="font-medium tabular-nums text-[#054A50]">
                          {field.format(value)}
                        </span>
                      </span>
                      <input
                        type="range"
                        min={range.min}
                        max={range.max}
                        step={range.step}
                        value={value}
                        onChange={(event) =>
                          updateCalibration({
                            [field.key]: Number(event.target.value),
                          })
                        }
                        aria-label={`${field.label} calibration`}
                        className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#054A50]"
                      />
                    </label>
                  );
                })}
                <button
                  type="button"
                  onClick={resetCalibration}
                  className={`inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#054A50] hover:underline ${focusRing}`}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Reset fit
                </button>
                <p className="text-[10.5px] leading-relaxed text-[#284E52]/80">
                  Sizing uses a 140 mm reference face width until calibrated.
                  Adjustments are saved for this browser session only.
                </p>
              </div>
            )}
          </div>

          <ul className="space-y-1.5 text-[11px] leading-relaxed text-[#284E52]">
            <li>Face the camera with your whole face in view.</li>
            <li>Turn, tilt or lean in — the frame follows your head.</li>
            <li>Switching colours updates the frame without restarting the camera.</li>
          </ul>

          <div className="mt-auto rounded-xl border border-[#CBE6EE] bg-[#E3F2F6]/60 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#054A50]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Private by design
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#284E52]">
              Camera frames are processed on this device for try-on only. Nothing
              is recorded, uploaded or saved.
            </p>
            <p className="mt-2 text-[10.5px] leading-relaxed text-[#284E52]/80">
              Preview only — frame size and fit are approximate based on saved
              model dimensions, not a prescription or PD measurement.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
