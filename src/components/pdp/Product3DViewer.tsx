'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  AlertCircle,
  Box,
  Image as ImageIcon,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ProductModel3d } from '@/types/eyewear';
import { clearGlbCache, loadGlbBuffer } from '@/lib/eyewear3d/glbLoader';
import {
  applyFrameColorOverride,
  computeViewerFraming,
  configureLoadedModel,
  disposeViewerObject,
  type ViewerFraming,
} from '@/lib/eyewear3d/viewerScene';

export type ViewerPreset = 'front' | 'side' | 'top' | 'three-quarter';
type ViewerStatus = 'loading' | 'ready' | 'error';

export interface Product3DViewerProps {
  model: ProductModel3d;
  source: 'product' | 'variant';
  /** Runtime frame colour for colour-only variants inheriting a shared model. */
  frameColorOverride?: string;
  productName: string;
  swatchName?: string;
  onClose: () => void;
}

const CAMERA_FOV = 34;
const DEFAULT_PRESET: ViewerPreset = 'three-quarter';

const VIEW_DIRECTIONS: Record<ViewerPreset, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0.06, 1).normalize(),
  side: new THREE.Vector3(1, 0.06, 0.02).normalize(),
  top: new THREE.Vector3(0, 1, 0.04).normalize(),
  'three-quarter': new THREE.Vector3(0.58, 0.34, 0.74).normalize(),
};

const PRESET_OPTIONS: ReadonlyArray<{
  id: ViewerPreset;
  label: string;
  ariaLabel: string;
}> = [
  { id: 'front', label: 'Front', ariaLabel: 'Front view' },
  { id: 'side', label: 'Side', ariaLabel: 'Side view' },
  { id: 'top', label: 'Top', ariaLabel: 'Top view' },
  { id: 'three-quarter', label: '3/4', ariaLabel: 'Three-quarter view' },
];

interface ViewerEngine {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  currentView: ViewerPreset | 'custom';
  setModelBox: (box: THREE.Box3) => void;
  applyView: (preset: ViewerPreset) => void;
  rotateBy: (azimuthDelta: number, polarDelta: number) => void;
  zoomBy: (factor: number) => void;
  markShadowDirty: () => void;
  requestRender: () => void;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50] focus-visible:ring-offset-2';

export default function Product3DViewer({
  model,
  source,
  frameColorOverride,
  productName,
  swatchName,
  onClose,
}: Product3DViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ViewerEngine | null>(null);
  const loadedRef = useRef<{ url: string; object: THREE.Object3D } | null>(null);
  const frameColorOverrideRef = useRef<string | undefined>(frameColorOverride);
  frameColorOverrideRef.current = frameColorOverride;

  const [retryNonce, setRetryNonce] = useState(0);
  const [engineVersion, setEngineVersion] = useState(0);
  const [status, setStatus] = useState<ViewerStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<ViewerPreset | 'custom'>(
    DEFAULT_PRESET
  );
  const hintId = useId();
  const modelUrl = model.asset.url;

  // Imperative Three.js scene owned for the lifetime of this viewer mount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setStatus('loading');
    setErrorMessage(null);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      engineRef.current = null;
      setStatus('error');
      setErrorMessage(
        'Interactive 3D is unavailable in this browser because WebGL could not start.'
      );
      return;
    }

    const getCappedDpr = () => {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const cap = vw < 768 ? 1.5 : 2;
      return Math.min(window.devicePixelRatio || 1, cap);
    };

    renderer.setPixelRatio(getCappedDpr());
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Shadows only depend on the model/light, not the camera, so render once.
    renderer.shadowMap.autoUpdate = false;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    // Tame studio reflections so dark acetate frames keep their true colour.
    scene.environmentIntensity = 0.45;
    (room as unknown as { dispose?: () => void }).dispose?.();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 4000);
    camera.position.set(0, 0, 320);

    scene.add(new THREE.HemisphereLight('#ffffff', '#cfe3e7', 0.6));

    const keyLight = new THREE.DirectionalLight('#ffffff', 2.25);
    keyLight.position.set(120, 180, 150);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.6;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight('#bfe7ef', 1.05);
    rimLight.position.set(-140, 80, -120);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight('#fff3d1', 0.55);
    fillLight.position.set(-90, -30, 160);
    scene.add(fillLight);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShadowMaterial({ color: '#06343a', opacity: 0.15 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.visible = false;
    scene.add(ground);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !prefersReducedMotion();
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.rotateSpeed = 0.8;
    controls.zoomSpeed = 0.9;
    controls.minPolarAngle = Math.PI * 0.08;
    controls.maxPolarAngle = Math.PI * 0.9;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

    let modelBox: THREE.Box3 | null = null;
    let framing: ViewerFraming | null = null;

    const applyPreset = (preset: ViewerPreset) => {
      if (!modelBox || !framing) return;
      const direction = VIEW_DIRECTIONS[preset];
      const fitted = computeViewerFraming(
        modelBox,
        camera.aspect,
        CAMERA_FOV,
        direction
      );
      if (!fitted) return;
      engine.currentView = preset;
      controls.target.copy(fitted.target);
      controls.minDistance = fitted.minDistance;
      controls.maxDistance = fitted.maxDistance;
      camera.position
        .copy(fitted.target)
        .addScaledVector(direction, fitted.distance);
      camera.lookAt(fitted.target);
      camera.updateProjectionMatrix();
      controls.update();
    };

    const updateFraming = () => {
      if (!modelBox) return;
      const next = computeViewerFraming(modelBox, camera.aspect, CAMERA_FOV);
      if (!next) return;
      framing = next;
      controls.target.copy(next.target);
      controls.minDistance = next.minDistance;
      controls.maxDistance = next.maxDistance;
      camera.near = Math.max(0.1, next.radius * 0.05);
      camera.far = Math.max(2000, next.radius * 30);
      camera.updateProjectionMatrix();

      ground.visible = true;
      ground.position.set(next.target.x, next.groundY, next.target.z);
      const groundSize = next.radius * 24;
      ground.scale.set(groundSize, groundSize, 1);

      const extent = next.radius * 1.6;
      keyLight.position.set(
        next.target.x + next.radius * 0.9,
        next.target.y + next.radius * 1.5,
        next.target.z + next.radius * 1.1
      );
      keyLight.target.position.copy(next.target);
      keyLight.target.updateMatrixWorld();
      const shadowCamera = keyLight.shadow.camera as THREE.OrthographicCamera;
      shadowCamera.left = -extent;
      shadowCamera.right = extent;
      shadowCamera.top = extent;
      shadowCamera.bottom = -extent;
      shadowCamera.near = Math.max(0.1, next.radius * 0.1);
      shadowCamera.far = next.radius * 8;
      shadowCamera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    };

    let raf = 0;
    let renderScheduled = false;
    let contextLost = false;

    const prevPos = new THREE.Vector3();
    const prevQuat = new THREE.Quaternion();

    const drawFrame = () => {
      renderScheduled = false;
      raf = 0;
      if (contextLost) return;
      prevPos.copy(camera.position);
      prevQuat.copy(camera.quaternion);
      controls.update();
      renderer.render(scene, camera);
      const moved =
        camera.position.distanceToSquared(prevPos) > 1e-6 ||
        1 - Math.abs(camera.quaternion.dot(prevQuat)) > 1e-7;
      if (controls.enableDamping && moved) {
        requestRender();
      }
    };

    const requestRender = () => {
      if (renderScheduled || contextLost) return;
      renderScheduled = true;
      raf = requestAnimationFrame(drawFrame);
    };

    const engine: ViewerEngine = {
      scene,
      camera,
      controls,
      currentView: DEFAULT_PRESET,
      setModelBox: (box) => {
        modelBox = box.clone();
        engine.currentView = DEFAULT_PRESET;
        updateFraming();
        applyPreset(DEFAULT_PRESET);
        renderer.shadowMap.needsUpdate = true;
        requestRender();
      },
      applyView: (preset) => {
        applyPreset(preset);
        requestRender();
      },
      rotateBy: (azimuthDelta, polarDelta) => {
        if (!framing) return;
        engine.currentView = 'custom';
        const offset = camera.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta += azimuthDelta;
        spherical.phi = THREE.MathUtils.clamp(
          spherical.phi + polarDelta,
          controls.minPolarAngle,
          controls.maxPolarAngle
        );
        spherical.radius = THREE.MathUtils.clamp(
          spherical.radius,
          controls.minDistance,
          controls.maxDistance
        );
        camera.position
          .copy(controls.target)
          .add(new THREE.Vector3().setFromSpherical(spherical));
        camera.lookAt(controls.target);
        controls.update();
        requestRender();
      },
      zoomBy: (factor) => {
        if (!framing) return;
        const offset = camera.position.clone().sub(controls.target);
        const nextDistance = THREE.MathUtils.clamp(
          offset.length() * factor,
          controls.minDistance,
          controls.maxDistance
        );
        offset.setLength(nextDistance);
        camera.position.copy(controls.target).add(offset);
        camera.lookAt(controls.target);
        controls.update();
        requestRender();
      },
      markShadowDirty: () => {
        renderer.shadowMap.needsUpdate = true;
        requestRender();
      },
      requestRender,
    };

    const handleControlsStart = () => {
      if (!framing) return;
      engine.currentView = 'custom';
      setActivePreset('custom');
    };
    const handleControlsChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlsStart);
    controls.addEventListener('change', handleControlsChange);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      cancelAnimationFrame(raf);
      raf = 0;
      renderScheduled = false;
      setStatus('error');
      setErrorMessage('The 3D graphics context was interrupted. Tap Try again to restore.');
    };
    const handleContextRestored = () => {
      contextLost = false;
      renderer.shadowMap.needsUpdate = true;
      if (loadedRef.current) {
        setStatus('ready');
        setErrorMessage(null);
      }
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const updateMotionPreference = () => {
      controls.enableDamping = !(motionQuery?.matches ?? false);
    };
    updateMotionPreference();
    motionQuery?.addEventListener?.('change', updateMotionPreference);

    let lastWidth = 0;
    let lastHeight = 0;
    const resize = () => {
      const width = Math.max(container.clientWidth || 1, 1);
      const height = Math.max(container.clientHeight || 1, 1);
      if (width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      renderer.setPixelRatio(getCappedDpr());
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!framing) {
        requestRender();
        return;
      }
      updateFraming();
      if (engine.currentView !== 'custom') {
        applyPreset(engine.currentView);
      } else {
        const offset = camera.position.clone().sub(controls.target);
        const clamped = THREE.MathUtils.clamp(
          offset.length(),
          controls.minDistance,
          controls.maxDistance
        );
        camera.position.copy(controls.target).add(offset.setLength(clamped));
        camera.lookAt(controls.target);
        controls.update();
      }
      requestRender();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();
    requestRender();

    engineRef.current = engine;
    // The load effect runs right after this one on mount; only a retry needs
    // to re-trigger it (and recreate the engine) without double-fetching.
    if (retryNonce > 0) {
      setEngineVersion((version) => version + 1);
    }

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      motionQuery?.removeEventListener?.('change', updateMotionPreference);
      controls.removeEventListener('start', handleControlsStart);
      controls.removeEventListener('change', handleControlsChange);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      const loaded = loadedRef.current;
      if (loaded) {
        scene.remove(loaded.object);
        disposeViewerObject(loaded.object);
        loadedRef.current = null;
      }
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      envTarget.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, [retryNonce]);

  // Loads/changes the GLB only when the viewer is mounted and the resolved
  // variant model changes. Stale async results are cancelled and discarded.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const url = modelUrl;
    if (loadedRef.current?.url === url) {
      applyFrameColorOverride(loadedRef.current.object, frameColorOverrideRef.current);
      setStatus('ready');
      setErrorMessage(null);
      return;
    }

    if (loadedRef.current) {
      engine.scene.remove(loadedRef.current.object);
      disposeViewerObject(loadedRef.current.object);
      loadedRef.current = null;
    }

    const controller = new AbortController();
    let cancelled = false;
    setStatus('loading');
    setErrorMessage(null);
    setActivePreset(DEFAULT_PRESET);

    void (async () => {
      try {
        const buffer = await loadGlbBuffer(url, { signal: controller.signal });
        if (cancelled || engineRef.current !== engine) return;

        const loader = new GLTFLoader();
        const gltf = await loader.parseAsync(buffer, '').catch(() => {
          throw new Error('We couldn’t read this 3D model file.');
        });
        if (cancelled || engineRef.current !== engine) {
          disposeViewerObject(gltf.scene);
          return;
        }

        const meshCount = configureLoadedModel(gltf.scene);
        if (meshCount === 0) {
          disposeViewerObject(gltf.scene);
          throw new Error('This 3D model doesn’t contain a viewable frame.');
        }

        gltf.scene.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(gltf.scene);
        if (rawBox.isEmpty()) {
          disposeViewerObject(gltf.scene);
          throw new Error('This 3D model doesn’t contain a viewable frame.');
        }
        const center = rawBox.getCenter(new THREE.Vector3());
        gltf.scene.position.sub(center);
        gltf.scene.updateMatrixWorld(true);
        const centeredBox = new THREE.Box3().setFromObject(gltf.scene);

        applyFrameColorOverride(gltf.scene, frameColorOverrideRef.current);
        engine.scene.add(gltf.scene);
        loadedRef.current = { url, object: gltf.scene };
        engine.setModelBox(centeredBox);
        engine.markShadowDirty();
        setStatus('ready');
        setErrorMessage(null);
      } catch (error) {
        if (
          cancelled ||
          controller.signal.aborted ||
          (error instanceof Error && error.name === 'AbortError')
        ) {
          return;
        }
        if (engineRef.current !== engine) return;
        if (loadedRef.current?.url === url) {
          engine.scene.remove(loadedRef.current.object);
          disposeViewerObject(loadedRef.current.object);
          loadedRef.current = null;
        }
        setStatus('error');
        setErrorMessage(
          error instanceof Error && error.message
            ? error.message
            : 'We couldn’t load this 3D model right now.'
        );
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [modelUrl, engineVersion]);

  // Colour-only variant changes on an inherited shared model recolour the live
  // frame material without refetching or re-parsing the GLB.
  useEffect(() => {
    const loaded = loadedRef.current;
    if (!loaded || loaded.url !== modelUrl) return;
    applyFrameColorOverride(loaded.object, frameColorOverride);
    engineRef.current?.requestRender();
  }, [frameColorOverride, modelUrl]);

  const handleSelectPreset = (preset: ViewerPreset) => {
    const engine = engineRef.current;
    if (!engine || status !== 'ready') return;
    engine.applyView(preset);
    setActivePreset(preset);
  };

  const handleZoom = (factor: number) => {
    const engine = engineRef.current;
    if (!engine || status !== 'ready') return;
    engine.zoomBy(factor);
  };

  const handleReset = () => {
    const engine = engineRef.current;
    if (!engine || status !== 'ready') return;
    engine.applyView(DEFAULT_PRESET);
    setActivePreset(DEFAULT_PRESET);
  };

  const handleRetry = () => {
    clearGlbCache(modelUrl);
    setRetryNonce((nonce) => nonce + 1);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine || status !== 'ready') return;
    switch (event.key) {
      case 'ArrowLeft':
        engine.rotateBy(-Math.PI / 12, 0);
        setActivePreset('custom');
        break;
      case 'ArrowRight':
        engine.rotateBy(Math.PI / 12, 0);
        setActivePreset('custom');
        break;
      case 'ArrowUp':
        engine.rotateBy(0, -Math.PI / 18);
        setActivePreset('custom');
        break;
      case 'ArrowDown':
        engine.rotateBy(0, Math.PI / 18);
        setActivePreset('custom');
        break;
      case '+':
      case '=':
        handleZoom(0.88);
        break;
      case '-':
      case '_':
        handleZoom(1.14);
        break;
      case 'r':
      case 'R':
        handleReset();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const viewerLabel = `Interactive 3D view of ${productName}${
    swatchName ? ` in ${swatchName}` : ''
  }. Drag to rotate, scroll or pinch to zoom. Use arrow keys to rotate and plus or minus to zoom.`;

  const primaryButton = `inline-flex items-center justify-center rounded-full bg-[#054A50] px-4 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#03373C] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${focusRing}`;
  const secondaryButton = `inline-flex items-center justify-center rounded-full border border-[#CBE6EE] bg-white px-4 py-1.5 text-[11px] font-semibold text-[#054A50] transition-colors hover:border-[#054A50] hover:bg-[#F4FAFB] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${focusRing}`;
  const iconButton = `inline-flex h-8 w-8 items-center justify-center rounded-full border border-transparent text-[#054A50] transition-colors hover:border-[#CBE6EE] hover:bg-[#F4FAFB] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${focusRing}`;

  return (
    <div
      className="w-full overflow-hidden rounded-xl border border-[#CBE6EE]/80 bg-white shadow-[0_12px_32px_-22px_rgba(5,74,80,0.55)]"
      data-viewer-state={status}
      data-model-source={source}
    >
      <div className="relative h-[300px] bg-[radial-gradient(120%_90%_at_50%_20%,#FFFFFF_0%,#F1F8FA_48%,#E3F2F6_100%)] sm:h-[360px] lg:h-[400px]">
        <div
          ref={containerRef}
          role="group"
          tabIndex={0}
          aria-label={viewerLabel}
          aria-describedby={hintId}
          onKeyDown={handleKeyDown}
          className={`absolute inset-0 h-full w-full cursor-grab touch-none outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#054A50]`}
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-3">
          <div className="flex items-center gap-2 rounded-full border border-white/80 bg-white/95 px-2.5 py-1.5 shadow-sm">
            <span
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#054A50] text-white"
              aria-hidden="true"
            >
              <Box className="h-3 w-3" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.14em] text-[#054A50]">
                3D View
              </span>
              {swatchName && (
                <span className="mt-0.5 text-[10px] font-medium text-[#284E52]">
                  {swatchName}
                </span>
              )}
            </span>
            <span
              className="ml-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F7D426]"
              aria-hidden="true"
            />
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Back to product photos"
            className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-[#054A50] shadow-sm transition-colors hover:bg-white hover:text-[#03373C] motion-reduce:transition-none ${focusRing}`}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Photos</span>
          </button>
        </div>

        <p
          id={hintId}
          className={
            status === 'ready'
              ? 'pointer-events-none absolute inset-x-0 bottom-3 z-10 mx-auto w-fit max-w-[calc(100%-24px)] rounded-full bg-white/92 px-3 py-1 text-center text-[10.5px] font-medium text-[#284E52] shadow-sm'
              : 'sr-only'
          }
        >
          Drag to rotate · Scroll or pinch to zoom
        </p>

        {status === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#F3F8F9]/95 px-6 text-center"
          >
            <span
              aria-hidden="true"
              className="h-9 w-9 animate-spin rounded-full border-2 border-[#CBE6EE] border-t-[#054A50] motion-reduce:animate-none"
            />
            <div>
              <p className="font-display text-sm font-semibold text-[#054A50]">
                Loading 3D model…
              </p>
              <p className="mt-1 text-xs text-[#284E52]">
                Preparing your interactive view
              </p>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#F3F8F9]/95 px-6 text-center"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#054A50] shadow-sm">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-sm font-semibold text-[#0B2B2F]">
                3D preview unavailable
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-[#284E52]">
                {errorMessage ?? 'We couldn’t load this 3D model right now.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={handleRetry} className={primaryButton}>
                Try again
              </button>
              <button type="button" onClick={onClose} className={secondaryButton}>
                Back to photos
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CBE6EE]/70 bg-white/80 px-2.5 py-2 sm:px-3">
        <div
          role="group"
          aria-label="Viewing presets"
          className="inline-flex items-center gap-0.5 rounded-full border border-[#CBE6EE] bg-[#F4FAFB] p-0.5"
        >
          {PRESET_OPTIONS.map((option) => {
            const isActive = activePreset === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleSelectPreset(option.id)}
                aria-label={option.ariaLabel}
                aria-pressed={isActive}
                disabled={status !== 'ready'}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors motion-reduce:transition-none ${focusRing} ${
                  isActive
                    ? 'bg-[#054A50] text-white shadow-sm'
                    : 'text-[#054A50] hover:bg-white'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="3D view controls"
          className="inline-flex items-center gap-1"
        >
          <button
            type="button"
            onClick={() => handleZoom(1.16)}
            aria-label="Zoom out"
            disabled={status !== 'ready'}
            className={iconButton}
          >
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(0.86)}
            aria-label="Zoom in"
            disabled={status !== 'ready'}
            className={iconButton}
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset camera view"
            disabled={status !== 'ready'}
            className={iconButton}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
