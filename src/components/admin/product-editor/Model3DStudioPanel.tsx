'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  AlertCircle,
  Box,
  CheckCircle2,
  Download,
  Eye,
  ImagePlus,
  Info,
  Layers,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  EyewearImageAngle,
  EyewearProduct,
  ProductImageAsset,
  ProductModel3d,
} from '@/types/eyewear';
import {
  BRIDGE_STYLES,
  FRAME_FINISHES,
  GLASSES_CONFIG_LIMITS,
  GLASSES_FRAME_SHAPES,
  GLASSES_GENERATOR_VERSION,
  type BridgeStyle,
  type ContourPoint,
  type FrameComponentId,
  type FrameFinish,
  type GlassesConfigInput,
  type GlassesFrameShape,
  type ResolvedGlassesConfig,
} from '@/lib/eyewear3d/types';
import {
  applyGlassesAppearance,
  buildGlassesModel,
  disposeGlassesModel,
  type GlassesModel,
} from '@/lib/eyewear3d/generator';
import {
  applyStudioConfigPatch,
  getFeasibleFrameWidthRange,
  getStudioConfigFromSpecs,
  getStudioDefaultConfig,
  studioGeometrySignature,
} from '@/lib/eyewear3d/studio';
import { exportGlassesGlb, type GlbReloadVerification } from '@/lib/eyewear3d/export';
import type { MultiViewExtractionResult } from '@/lib/eyewear3d/referenceExtractor';
import type {
  DetectedComponentRegion,
  MultiViewMaterialExtractionResult,
} from '@/lib/eyewear3d/materialExtractor';
import MaterialComponentEditor from '@/components/admin/product-editor/MaterialComponentEditor';
import ReferenceGuidedTracer, {
  type ReferenceSlotMap,
} from '@/components/admin/product-editor/ReferenceGuidedTracer';
import {
  MAX_MODEL3D_REFERENCE_IMAGES,
  MODEL3D_MIME_TYPE,
} from '@/lib/model3d/glb';
import {
  ADMIN_SELECT_CLASS,
  AdminButton,
  AdminConfirmDialog,
  AdminFeedbackBanner,
} from '@/components/admin/ui/AdminUI';
import {
  apiAdminAddGalleryModel3dReference,
  apiAdminDeleteProductModel3d,
  apiAdminDeleteProductModel3dReference,
  apiAdminSaveProductModel3d,
  apiAdminSetProductModel3dEnabled,
  apiAdminUploadProductModel3dReference,
} from '@/lib/api/client';

type StudioView = 'front' | 'left' | 'right' | 'top' | 'three-quarter';
type Scope = 'product' | string;

export interface StagedModel3dBundle {
  blob: Blob;
  fileName: string;
  config: ResolvedGlassesConfig;
  referenceFiles: Array<{ file: File; angle: EyewearImageAngle }>;
}

interface DraftProductSpecs {
  frameWidthMm?: number;
  lensWidthMm?: number;
  lensHeightMm?: number;
  bridgeWidthMm?: number;
  templeLengthMm?: number;
}

interface Model3DStudioPanelProps {
  product: EyewearProduct | null;
  onProductUpdated: (product: EyewearProduct) => void;
  draftShape?: string;
  draftSpecs?: DraftProductSpecs;
  onStagedExportChange?: (bundle: StagedModel3dBundle | null) => void;
}

interface ReviewExport {
  blob: Blob;
  fileName: string;
  verification: GlbReloadVerification;
  configSignature: string;
}

const VIEW_OPTIONS: ReadonlyArray<{ id: StudioView; label: string }> = [
  { id: 'front', label: 'Front' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
  { id: 'three-quarter', label: '3/4' },
];

const BRIDGE_STYLE_LABELS: Record<BridgeStyle, string> = {
  auto: 'Auto',
  saddle: 'Saddle',
  keyhole: 'Keyhole',
  wire: 'Wire',
  double: 'Double',
};

const SHAPE_LABELS: Record<GlassesFrameShape, string> = {
  round: 'Round',
  rectangle: 'Rectangle',
  square: 'Square',
  aviator: 'Aviator',
  'cat-eye': 'Cat-eye',
  oval: 'Oval',
};

const FINISH_LABELS: Record<FrameFinish, string> = {
  gloss: 'Gloss',
  matte: 'Matte',
  metal: 'Metallic',
};

const FRAME_COLOR_PRESETS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: 'Lumen Teal', hex: '#054a50' },
  { name: 'Ink Black', hex: '#15191b' },
  { name: 'Tortoise', hex: '#6b4226' },
  { name: 'Crystal', hex: '#d6e3e6' },
  { name: 'Champagne', hex: '#c7a76b' },
];

const LENS_TINT_PRESETS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: 'Clear Smoke', hex: '#1f2a2e' },
  { name: 'Forest', hex: '#2f5d4e' },
  { name: 'Amber', hex: '#7a4e1d' },
  { name: 'Rose', hex: '#7a3b4a' },
  { name: 'Slate Blue', hex: '#344b63' },
];

const REFERENCE_ANGLES: ReadonlyArray<{ id: EyewearImageAngle; label: string }> = [
  { id: 'front', label: 'Front' },
  { id: 'angled', label: 'Three-quarter' },
  { id: 'side', label: 'Side' },
  { id: 'model', label: 'On model' },
  { id: 'case', label: 'With case' },
  { id: 'detail', label: 'Detail' },
];

const REFERENCE_ANGLE_LABELS: Record<string, string> = Object.fromEntries(
  REFERENCE_ANGLES.map((a) => [a.id, a.label])
);

const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function productStudioShape(shape: string | undefined): GlassesFrameShape {
  return shape && (GLASSES_FRAME_SHAPES as readonly string[]).includes(shape)
    ? (shape as GlassesFrameShape)
    : 'round';
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function dedupeAssets(...lists: Array<ProductImageAsset[] | undefined>): ProductImageAsset[] {
  const seen = new Set<string>();
  const out: ProductImageAsset[] = [];
  for (const list of lists) {
    for (const asset of list ?? []) {
      if (!asset?.id || seen.has(asset.id)) continue;
      seen.add(asset.id);
      out.push(asset);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Interactive Three.js preview (disposes all GPU resources on rebuild/unmount)
// ---------------------------------------------------------------------------

interface PreviewEngine {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  ground: THREE.Mesh;
  applyView: (view: StudioView) => void;
  requestRender: () => void;
}

interface StudioPreviewProps {
  config: ResolvedGlassesConfig;
  view: StudioView;
  modelRef: RefObject<GlassesModel | null>;
  onError: (message: string) => void;
}

function StudioPreview({ config, view, modelRef, onError }: StudioPreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PreviewEngine | null>(null);
  const currentModelRef = useRef<GlassesModel | null>(null);
  const geometrySignatureRef = useRef<string | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onErrorRef.current(
        'Interactive 3D preview is unavailable because WebGL could not start in this browser.'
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
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.setAttribute(
      'aria-label',
      'Interactive 3D preview of the eyewear frame. Drag to rotate and scroll to zoom.'
    );
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    scene.environment = envRT.texture;
    (room as unknown as { dispose?: () => void }).dispose?.();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, 1, 1, 2000);
    camera.position.set(165, 95, 200);

    scene.add(new THREE.HemisphereLight('#ffffff', '#cfe3e7', 0.55));

    const keyLight = new THREE.DirectionalLight('#ffffff', 2.3);
    keyLight.position.set(110, 170, 130);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 650;
    keyLight.shadow.camera.left = -180;
    keyLight.shadow.camera.right = 180;
    keyLight.shadow.camera.top = 180;
    keyLight.shadow.camera.bottom = -180;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#bfe7ef', 1.15);
    rimLight.position.set(-140, 80, -120);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight('#fff3d1', 0.55);
    fillLight.position.set(-90, -30, 160);
    scene.add(fillLight);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800),
      new THREE.ShadowMaterial({ color: '#06343a', opacity: 0.16 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -36, -55);
    ground.receiveShadow = true;
    scene.add(ground);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 110;
    controls.maxDistance = 520;
    controls.minPolarAngle = Math.PI * 0.08;
    controls.maxPolarAngle = Math.PI * 0.9;
    controls.target.set(0, -2, -55);

    const viewDirections: Record<StudioView, THREE.Vector3> = {
      front: new THREE.Vector3(0, 0.02, 1).normalize(),
      left: new THREE.Vector3(-1, 0.02, 0).normalize(),
      right: new THREE.Vector3(1, 0.02, 0).normalize(),
      top: new THREE.Vector3(0, 1, 0.04).normalize(),
      'three-quarter': new THREE.Vector3(0.58, 0.34, 0.74).normalize(),
    };
    const viewBaseDistances: Record<StudioView, number> = {
      front: 295,
      left: 315,
      right: 315,
      top: 325,
      'three-quarter': 330,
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

    const applyView = (nextView: StudioView) => {
      const width = container.clientWidth || 1;
      const height = container.clientHeight || 1;
      const aspect = width / height;
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const fitWidthDistance =
        104 / (Math.tan(vFov / 2) * Math.max(aspect, 0.45));
      const distance = Math.max(viewBaseDistances[nextView], fitWidthDistance);
      const target = new THREE.Vector3(0, -2, -55);
      controls.target.copy(target);
      camera.position
        .copy(target)
        .addScaledVector(viewDirections[nextView], distance);
      camera.lookAt(target);
      controls.update();
      requestRender();
    };

    const handleControlsChange = () => {
      requestRender();
    };
    controls.addEventListener('change', handleControlsChange);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      cancelAnimationFrame(raf);
      raf = 0;
      renderScheduled = false;
      onErrorRef.current(
        'The 3D studio graphics context was interrupted. Re-open this panel or refresh to restore.'
      );
    };
    const handleContextRestored = () => {
      contextLost = false;
      renderer.shadowMap.needsUpdate = true;
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const resize = () => {
      const width = container.clientWidth || 1;
      const height = container.clientHeight || 1;
      renderer.setPixelRatio(getCappedDpr());
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      requestRender();
    };
    const resizeObserver = new ResizeObserver(() => {
      resize();
    });
    resizeObserver.observe(container);
    resize();
    requestRender();

    engineRef.current = { scene, camera, controls, ground, applyView, requestRender };

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      controls.removeEventListener('change', handleControlsChange);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      const model = currentModelRef.current;
      if (model) {
        scene.remove(model.group);
        disposeGlassesModel(model.group);
        currentModelRef.current = null;
        modelRef.current = null;
      }
      controls.dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
    // Mount-only: Three.js scene is owned imperatively for stable WebGL context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.applyView(view);
  }, [view]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const signature = studioGeometrySignature(config);
      const existing = currentModelRef.current;
      if (!existing || geometrySignatureRef.current !== signature) {
        if (existing) {
          engine.scene.remove(existing.group);
          disposeGlassesModel(existing.group);
        }
        const model = buildGlassesModel(config, {
          onTextureReady: () => engineRef.current?.requestRender(),
        });
        model.group.traverse((object) => {
          if ((object as THREE.Mesh).isMesh) {
            object.castShadow = true;
          }
        });
        model.group.updateMatrixWorld(true);
        engine.scene.add(model.group);
        currentModelRef.current = model;
        modelRef.current = model;
        geometrySignatureRef.current = signature;

        const box = new THREE.Box3().setFromObject(model.group);
        engine.ground.position.set(0, box.min.y - 4, (box.min.z + box.max.z) / 2);
      } else {
        applyGlassesAppearance(existing, config, {
          onTextureReady: () => engineRef.current?.requestRender(),
        });
        modelRef.current = existing;
      }
      engine.requestRender();
      setReady((prev) => (prev ? prev : true));
    } catch (error) {
      setReady(false);
      onErrorRef.current(
        error instanceof Error ? error.message : 'Unable to build the 3D preview.'
      );
    }
    // config changes every control edit; rebuild vs appearance is decided above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  return (
    <div ref={containerRef} className="relative h-full w-full">
      {!ready && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-[#054A50] shadow-sm">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Preparing studio preview…
          </span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small control primitives
// ---------------------------------------------------------------------------

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
  disabled = false,
  formatValue,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  formatValue?: (value: number) => string;
  hint?: string;
}) {
  const id = useId();
  const clamped = Math.min(max, Math.max(min, value));
  const display = formatValue
    ? formatValue(value)
    : `${step >= 1 ? value.toFixed(0) : value.toFixed(1)}${unit}`;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold text-slate-700">
          {label}
        </label>
        <span className="rounded-md bg-[#EDF5F6] px-2 py-0.5 font-display text-[11px] font-bold tabular-nums text-[#054A50]">
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[#054A50] disabled:cursor-not-allowed disabled:opacity-50"
      />
      {hint && <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{hint}</p>}
    </div>
  );
}

function ControlGroup({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[#E8EEEF] bg-[#FBFDFD] p-3.5 sm:p-4">
      <div className="mb-3 flex items-start gap-2.5">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#E3F2F6] text-[#054A50]">
          {icon}
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-[13px] font-semibold text-[#0B1F22]">
            {title}
          </h3>
          {description && (
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{description}</p>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Studio panel
// ---------------------------------------------------------------------------

export default function Model3DStudioPanel({
  product,
  onProductUpdated,
  draftShape,
  draftSpecs,
  onStagedExportChange,
}: Model3DStudioPanelProps) {
  const modelRef = useRef<GlassesModel | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputId = useId();

  const initialShape = productStudioShape(product?.shape ?? draftShape);
  const [scope, setScope] = useState<Scope>('product');
  const [config, setConfig] = useState<ResolvedGlassesConfig>(() =>
    getStudioConfigFromSpecs(initialShape, product?.specifications ?? draftSpecs)
  );
  const [view, setView] = useState<StudioView>('three-quarter');
  const [configError, setConfigError] = useState<string | null>(null);
  const [configNote, setConfigNote] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Reference-guided modelling state (works before and after saving product).
  const [tracerSlots, setTracerSlots] = useState<ReferenceSlotMap>({});
  const [overlayEnabled, setOverlayEnabled] = useState(false);
  const [overlayOpacity, setOverlayOpacity] = useState(0.42);
  const [extractedFrameBox, setExtractedFrameBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [compareBefore, setCompareBefore] = useState(false);
  const [beforeConfig, setBeforeConfig] = useState<ResolvedGlassesConfig | null>(null);

  const [exported, setExported] = useState<ReviewExport | null>(null);
  const [exportState, setExportState] = useState<'idle' | 'exporting' | 'review' | 'saving'>(
    'idle'
  );
  const [exportError, setExportError] = useState<string | null>(null);
  const [saveProgress, setSaveProgress] = useState(0);
  const [assetMessage, setAssetMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [referenceMessage, setReferenceMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [referenceAngle, setReferenceAngle] = useState<EyewearImageAngle>('front');
  const [referenceUploadProgress, setReferenceUploadProgress] = useState<number | null>(
    null
  );

  const previousScopeRef = useRef({ scope: '__init__', basisKey: 'init', swatchHex: '' });
  const initializedRef = useRef(false);

  const scopeSwatch =
    scope === 'product'
      ? null
      : product?.swatches.find((swatch) => swatch.id === scope) ?? null;
  const savedModel: ProductModel3d | undefined =
    scope === 'product' ? product?.model3d : scopeSwatch?.model3d;
  const sharedModel = product?.model3d;
  const inheritedModel = scope !== 'product' ? sharedModel : undefined;
  const basisModel = savedModel ?? inheritedModel;

  // If the selected variant no longer exists on the saved product, return to shared scope.
  useEffect(() => {
    if (scope !== 'product' && product && !product.swatches.some((s) => s.id === scope)) {
      setScope('product');
    }
  }, [product, scope]);

  // Sync controls when scope changes or a saved model appears/updates (save/delete).
  useEffect(() => {
    const swatchHex =
      scopeSwatch?.hex && HEX_COLOR_PATTERN.test(scopeSwatch.hex) ? scopeSwatch.hex : '';
    const basisKey = basisModel
      ? `${basisModel.asset.createdAt}|${basisModel.asset.fileSize}|${JSON.stringify(basisModel.config)}`
      : 'none';
    const prev = previousScopeRef.current;
    const scopeChanged = prev.scope !== scope;
    const basisChanged = prev.basisKey !== basisKey;
    const swatchChanged = prev.swatchHex !== swatchHex;

    if (!initializedRef.current) {
      initializedRef.current = true;
      previousScopeRef.current = { scope, basisKey, swatchHex };
      if (basisModel) {
        setConfig({ ...basisModel.config });
      } else {
        setConfig(getStudioDefaultConfig(initialShape, swatchHex || undefined));
      }
      return;
    }

    if (scopeChanged || (basisChanged && basisModel) || (scope !== 'product' && swatchChanged)) {
      const useInheritedShared =
        scope !== 'product' && !savedModel && Boolean(inheritedModel);
      let nextConfig: ResolvedGlassesConfig;
      if (savedModel) {
        nextConfig = { ...savedModel.config };
      } else if (useInheritedShared && inheritedModel) {
        nextConfig = {
          ...inheritedModel.config,
          ...(swatchHex ? { frameColor: swatchHex.toLowerCase() } : {}),
        };
      } else {
        nextConfig = getStudioDefaultConfig(initialShape, swatchHex || undefined);
      }
      setConfig(nextConfig);
      setConfigError(null);
      setConfigNote(null);
      setExported(null);
      setExportState('idle');
      setExportError(null);
      setSaveProgress(0);
    }
    previousScopeRef.current = { scope, basisKey, swatchHex };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, basisModel, savedModel, inheritedModel, scopeSwatch?.hex, initialShape]);

  const coreBusy = exportState === 'exporting' || exportState === 'saving';
  const scopeLocked = coreBusy || busyAction !== null;
  const controlsLocked = coreBusy;

  const configSignature = JSON.stringify(config);
  const reviewCurrent =
    Boolean(exported) && exported!.configSignature === configSignature;
  const savedConfigSignature = savedModel ? JSON.stringify(savedModel.config) : null;
  const draftMatchesSaved =
    savedConfigSignature !== null && savedConfigSignature === configSignature;

  const shape = config.frameShape;
  const widthRange = getFeasibleFrameWidthRange({
    lensWidthMm: config.lensWidthMm,
    bridgeWidthMm: config.bridgeWidthMm,
    frameThicknessMm: config.frameThicknessMm,
  });
  const frameWidthMin = Math.min(
    Math.ceil(widthRange.min * 2) / 2,
    config.frameWidthMm
  );
  const frameWidthMax = Math.max(
    Math.floor(widthRange.max * 2) / 2,
    config.frameWidthMm
  );

  const canManageReferences = Boolean(product && savedModel);
  const references = savedModel?.referenceImages ?? [];
  const referencedGalleryIds = new Set(
    references.map((ref) => ref.galleryAssetId).filter((id): id is string => Boolean(id))
  );
  const galleryAssets = dedupeAssets(
    scope === 'product' ? product?.galleryImages : scopeSwatch?.images,
    product?.galleryImages
  );
  const availableGalleryAssets = galleryAssets.filter(
    (asset) => !referencedGalleryIds.has(asset.id)
  );

  const clearReview = () => {
    setExported(null);
    setExportError(null);
    setExportState((prev) => (prev === 'saving' ? prev : 'idle'));
    setSaveProgress(0);
    onStagedExportChange?.(null);
  };

  // Notify parent editor whenever an approved GLB is ready for automatic upload on create/save.
  useEffect(() => {
    if (!onStagedExportChange) return;
    if (exported && reviewCurrent && scope === 'product') {
      const referenceFiles: Array<{ file: File; angle: EyewearImageAngle }> = [];
      if (tracerSlots.front?.file) {
        referenceFiles.push({ file: tracerSlots.front.file, angle: 'front' });
      }
      if (tracerSlots.left?.file) {
        referenceFiles.push({ file: tracerSlots.left.file, angle: 'side' });
      }
      if (tracerSlots.right?.file) {
        referenceFiles.push({ file: tracerSlots.right.file, angle: 'side' });
      }
      if (tracerSlots.top?.file) {
        referenceFiles.push({ file: tracerSlots.top.file, angle: 'detail' });
      }
      onStagedExportChange({
        blob: exported.blob,
        fileName: exported.fileName,
        config,
        referenceFiles,
      });
    } else {
      onStagedExportChange(null);
    }
  }, [exported, reviewCurrent, scope, config, tracerSlots, onStagedExportChange]);

  const updateConfig = (
    patch: GlassesConfigInput,
    options?: { clearKeys?: Array<keyof GlassesConfigInput> }
  ) => {
    if (controlsLocked) return;
    const result = applyStudioConfigPatch(config, patch, options);
    if (!result.ok) {
      setConfigError(result.error);
      return;
    }
    setConfigError(null);
    setConfigNote(result.adjustmentNote ?? null);
    setConfig(result.config);
    clearReview();
    setAssetMessage(null);
  };

  const handleSyncFromSpecs = () => {
    if (controlsLocked) return;
    const specs = product?.specifications ?? draftSpecs;
    const nextShape = productStudioShape(product?.shape ?? draftShape);
    const next = getStudioConfigFromSpecs(
      nextShape,
      specs,
      scopeSwatch?.hex && HEX_COLOR_PATTERN.test(scopeSwatch.hex) ? scopeSwatch.hex : config.frameColor
    );
    setConfig({
      ...next,
      ...(config.lensContour ? { lensContour: config.lensContour } : {}),
    });
    setConfigError(null);
    setConfigNote('Synced dimensions and shape from product specifications.');
    clearReview();
  };

  const handleApplyExtraction = (
    patch: GlassesConfigInput,
    result: MultiViewExtractionResult,
    materialResult?: MultiViewMaterialExtractionResult | null
  ) => {
    if (controlsLocked) return;
    setBeforeConfig(config);
    setCompareBefore(false);
    const next = applyStudioConfigPatch(config, patch);
    if (!next.ok) {
      setConfigError(next.error);
      return;
    }
    setConfigError(null);
    const matSummary = materialResult
      ? ` · Pattern: ${materialResult.framePattern} (${Math.round(
          materialResult.overallConfidence * 100
        )}%)`
      : '';
    setConfigNote(
      `Applied reference geometry (${Math.round(result.overallConfidence * 100)}% confidence)${matSummary}.`
    );
    setConfig(next.config);
    clearReview();
    setAssetMessage(null);
    if (result.front?.frameBox) {
      setExtractedFrameBox(result.front.frameBox);
    }
    if (result.front) setView('front');
  };

  const handleApplyRegionMaterial = (
    component: FrameComponentId,
    region: DetectedComponentRegion
  ) => {
    if (controlsLocked) return;
    const currentMap = config.componentMaterials ?? {};
    const nextMap = {
      ...currentMap,
      [component]: {
        ...(currentMap[component] ?? {}),
        color: region.primaryHex,
        ...(region.secondaryHex ? { secondaryColor: region.secondaryHex } : {}),
        ...(region.finishHint ? { finish: region.finishHint } : {}),
        ...(region.pattern !== 'solid' ? { pattern: region.pattern } : {}),
        ...(region.transparencyEstimate > 0.2
          ? { transparency: region.transparencyEstimate }
          : {}),
        ...(region.extractedPatchDataUrl
          ? {
              extractedPatchDataUrl: region.extractedPatchDataUrl,
              useExtractedTexture: true,
            }
          : {}),
      },
    };
    updateConfig({ componentMaterials: nextMap });
    setConfigNote(
      `Re-sampled ${region.label}: ${region.primaryHex} (${region.pattern}).`
    );
  };

  const handleContourChange = (contour: ContourPoint[]) => {
    if (controlsLocked) return;
    updateConfig({ lensContour: contour });
  };

  const handleClearContour = () => {
    if (controlsLocked) return;
    updateConfig({}, { clearKeys: ['lensContour'] });
    setConfigNote('Cleared custom contour; reverted to preset silhouette.');
  };

  const handleReset = () => {
    if (controlsLocked) return;
    const swatchHex =
      scopeSwatch?.hex && HEX_COLOR_PATTERN.test(scopeSwatch.hex) ? scopeSwatch.hex : '';
    try {
      const next = getStudioDefaultConfig(initialShape, swatchHex || undefined);
      setConfig(next);
      setConfigError(null);
      setConfigNote('Controls reset to studio defaults.');
      clearReview();
      setAssetMessage(null);
    } catch {
      setConfigError('Unable to reset controls for these values.');
    }
  };

  const handleRestoreSaved = () => {
    if (controlsLocked || !savedModel) return;
    setConfig({ ...savedModel.config });
    setConfigError(null);
    setConfigNote('Restored the saved model settings.');
    clearReview();
  };

  const handleScopeChange = (nextScope: Scope) => {
    if (scopeLocked || nextScope === scope) return;
    setScope(nextScope);
    setAssetMessage(null);
    setReferenceMessage(null);
    setConfigError(null);
    setConfigNote(null);
    setExportError(null);
    setExported(null);
    setExportState('idle');
    setSaveProgress(0);
    setReferenceUploadProgress(null);
    if (uploadInputRef.current) uploadInputRef.current.value = '';
  };

  const handleExport = async () => {
    if (coreBusy) return;
    const model = modelRef.current;
    if (!model || webglError) {
      setExportError(
        '3D export is unavailable because the interactive preview could not start. Try a WebGL-capable browser.'
      );
      return;
    }
    setExportState('exporting');
    setExportError(null);
    setAssetMessage(null);
    try {
      const stem = [
        product?.slug || 'lumen-eyewear',
        scope === 'product' ? 'shared' : scope,
        config.frameShape,
      ].join('-');
      const result = await exportGlassesGlb(model, { fileName: stem });
      setExported({
        blob: result.blob,
        fileName: result.fileName,
        verification: result.verification,
        configSignature: JSON.stringify(config),
      });
      setExportState('review');
    } catch (error) {
      setExported(null);
      setExportState('idle');
      setExportError(
        error instanceof Error ? error.message : 'Unable to export the 3D model as GLB.'
      );
    }
  };

  const handleDownloadReview = () => {
    if (!exported) return;
    const url = URL.createObjectURL(exported.blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = exported.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const handleSaveModel = async () => {
    if (coreBusy || !product || !exported || !reviewCurrent) return;
    setExportState('saving');
    setSaveProgress(0);
    setAssetMessage(null);
    setExportError(null);
    try {
      const formData = new FormData();
      const file = new File([exported.blob], exported.fileName, {
        type: MODEL3D_MIME_TYPE,
      });
      formData.append('file', file);
      formData.append('config', JSON.stringify(config));
      formData.append('enabled', String(savedModel?.enabled ?? true));
      if (scope !== 'product') formData.append('swatchId', scope);
      const res = await apiAdminSaveProductModel3d(product.id, formData, (percent) =>
        setSaveProgress(percent)
      );
      onProductUpdated(res.product);
      setExported(null);
      setExportState('idle');
      setSaveProgress(0);
      setAssetMessage({
        type: 'success',
        text:
          scope === 'product'
            ? 'Shared 3D model saved and ready for both product and unmodified variants.'
            : 'Variant 3D model override saved for this colour.',
      });
    } catch (error) {
      setExportState('review');
      setSaveProgress(0);
      setAssetMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Unable to save the 3D model.',
      });
    }
  };

  const handleToggleEnabled = async () => {
    if (!product || !savedModel || busyAction || coreBusy) return;
    const nextEnabled = !savedModel.enabled;
    setBusyAction('toggle');
    setAssetMessage(null);
    try {
      const res = await apiAdminSetProductModel3dEnabled(product.id, {
        enabled: nextEnabled,
        ...(scope !== 'product' ? { swatchId: scope } : {}),
      });
      onProductUpdated(res.product);
      setAssetMessage({
        type: 'success',
        text: nextEnabled
          ? '3D model enabled for this scope.'
          : '3D model disabled for this scope. The asset is kept on file.',
      });
    } catch (error) {
      setAssetMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Unable to update model status.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!product || !savedModel || busyAction || coreBusy) return;
    setBusyAction('delete');
    setAssetMessage(null);
    try {
      const res = await apiAdminDeleteProductModel3d(
        product.id,
        scope === 'product' ? undefined : scope
      );
      onProductUpdated(res.product);
      setConfirmDeleteOpen(false);
      setExported(null);
      setExportState('idle');
      setSaveProgress(0);
      setAssetMessage({
        type: 'success',
        text:
          scope === 'product'
            ? 'Shared 3D model deleted. Gallery images were not changed.'
            : 'Variant 3D model override deleted. Gallery images were not changed.',
      });
    } catch (error) {
      setConfirmDeleteOpen(false);
      setAssetMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Unable to delete the 3D model.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddGalleryReference = async (asset: ProductImageAsset) => {
    if (!product || !canManageReferences || busyAction || coreBusy) return;
    setBusyAction(`gallery-${asset.id}`);
    setReferenceMessage(null);
    try {
      const res = await apiAdminAddGalleryModel3dReference(product.id, {
        galleryAssetId: asset.id,
        ...(scope !== 'product' ? { swatchId: scope } : {}),
      });
      onProductUpdated(res.product);
      setReferenceMessage({
        type: 'success',
        text: 'Gallery photo attached as a reference. The gallery itself is unchanged.',
      });
    } catch (error) {
      setReferenceMessage({
        type: 'error',
        text:
          error instanceof Error ? error.message : 'Unable to add the gallery reference.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadReferences = async (fileList: FileList | null) => {
    const input = uploadInputRef.current;
    const files = fileList ? Array.from(fileList) : [];
    if (input) input.value = '';
    if (files.length === 0) return;
    if (!product || !canManageReferences || busyAction || coreBusy) return;

    const remaining = MAX_MODEL3D_REFERENCE_IMAGES - references.length;
    if (files.length > remaining) {
      setReferenceMessage({
        type: 'error',
        text:
          remaining <= 0
            ? `This model already has the maximum of ${MAX_MODEL3D_REFERENCE_IMAGES} reference photos.`
            : `You can add ${remaining} more reference photo${remaining === 1 ? '' : 's'} (maximum ${MAX_MODEL3D_REFERENCE_IMAGES}).`,
      });
      return;
    }
    const invalid = files.find(
      (file) =>
        !ACCEPTED_IMAGE_TYPES.includes(file.type) ||
        file.size <= 0 ||
        file.size > MAX_IMAGE_BYTES
    );
    if (invalid) {
      setReferenceMessage({
        type: 'error',
        text: `"${invalid.name}" is not a supported image. Use JPEG, PNG, WebP or AVIF up to 8 MB.`,
      });
      return;
    }

    setBusyAction('ref-upload');
    setReferenceMessage(null);
    setReferenceUploadProgress(0);
    let uploaded = 0;
    try {
      for (let i = 0; i < files.length; i += 1) {
        const formData = new FormData();
        formData.append('file', files[i]!);
        formData.append('angle', referenceAngle);
        if (scope !== 'product') formData.append('swatchId', scope);
        const res = await apiAdminUploadProductModel3dReference(
          product.id,
          formData,
          (percent) =>
            setReferenceUploadProgress(
              Math.round(((i + percent / 100) / files.length) * 100)
            )
        );
        onProductUpdated(res.product);
        uploaded += 1;
      }
      setReferenceMessage({
        type: 'success',
        text: `${uploaded} reference photo${uploaded === 1 ? '' : 's'} uploaded. Gallery images were not changed.`,
      });
    } catch (error) {
      setReferenceMessage({
        type: 'error',
        text:
          uploaded > 0
            ? `${uploaded} uploaded before an error: ${error instanceof Error ? error.message : 'upload failed.'}`
            : error instanceof Error
              ? error.message
              : 'Unable to upload the reference photo.',
      });
    } finally {
      setBusyAction(null);
      setReferenceUploadProgress(null);
    }
  };

  const handleRemoveReference = async (refId: string) => {
    if (!product || busyAction || coreBusy) return;
    setBusyAction(`ref-${refId}`);
    setReferenceMessage(null);
    try {
      const res = await apiAdminDeleteProductModel3dReference(
        product.id,
        refId,
        scope === 'product' ? undefined : scope
      );
      onProductUpdated(res.product);
      setReferenceMessage({
        type: 'success',
        text: 'Reference photo removed. Gallery images were not changed.',
      });
    } catch (error) {
      setReferenceMessage({
        type: 'error',
        text:
          error instanceof Error ? error.message : 'Unable to remove the reference photo.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const scopeLabel =
    scope === 'product'
      ? 'Shared product model'
      : `${scopeSwatch?.name ?? 'Variant'} override`;

  const frameWidthDisplay = `${config.frameWidthMm.toFixed(1)} mm`;
  const finishLabel = FINISH_LABELS[config.frameFinish];

  const activeOverlayUrl =
    overlayEnabled && view !== 'three-quarter' ? tracerSlots[view]?.url ?? null : null;
  const savedIsOutdated = Boolean(
    savedModel && savedModel.generatorVersion < GLASSES_GENERATOR_VERSION
  );
  const matchingTemples =
    config.templeColor === config.frameColor && config.templeFinish === config.frameFinish;
  const hasTipSleeve = Boolean(config.templeTipColor);

  return (
    <div className="space-y-5">
      {!product && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#CFE1E4] bg-[#EDF5F6] px-4 py-3 text-xs leading-relaxed text-[#054A50]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong className="font-semibold">Integrated creation workflow:</strong> Load
            reference photos below, design and export your GLB right here. When you save this
            new product, your approved GLB and reference photos upload automatically.
          </span>
        </div>
      )}

      {savedIsOutdated && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            This saved model uses <strong className="font-semibold">generator v{savedModel!.generatorVersion}</strong> (latest is <strong className="font-semibold">v{GLASSES_GENERATOR_VERSION}</strong>). Export and save to safely regenerate it with product-specific contour support and upgraded geometry.
          </span>
        </div>
      )}

      {/* Reference-guided modelling (Front / Left / Right / Top) */}
      <ReferenceGuidedTracer
        slots={tracerSlots}
        onSlotsChange={setTracerSlots}
        galleryAssets={galleryAssets}
        referenceFrameWidthMm={config.frameWidthMm}
        hasCustomContour={Boolean(config.lensContour?.length)}
        onApplyExtraction={handleApplyExtraction}
        onApplyRegionMaterial={handleApplyRegionMaterial}
        onContourChange={handleContourChange}
        onClearContour={handleClearContour}
        overlayEnabled={overlayEnabled}
        onOverlayEnabledChange={setOverlayEnabled}
        overlayOpacity={overlayOpacity}
        onOverlayOpacityChange={setOverlayOpacity}
        disabled={controlsLocked}
      />

      {/* Scope selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
            Model scope
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={scopeLocked}
              onClick={() => handleScopeChange('product')}
              aria-pressed={scope === 'product'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                scope === 'product'
                  ? 'border-[#054A50] bg-[#054A50] text-white'
                  : 'border-[#DCE3E3] bg-white text-slate-700 hover:border-[#054A50] hover:text-[#054A50]'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>Shared model</span>
              {product?.model3d && (
                <span
                  aria-label="Shared model saved"
                  className={`h-1.5 w-1.5 rounded-full ${
                    scope === 'product' ? 'bg-[#F7D426]' : 'bg-[#054A50]'
                  }`}
                />
              )}
            </button>
            {(product?.swatches ?? []).map((swatch) => {
              const active = scope === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  disabled={scopeLocked}
                  onClick={() => handleScopeChange(swatch.id)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    active
                      ? 'border-[#054A50] bg-[#054A50] text-white'
                      : 'border-[#DCE3E3] bg-white text-slate-700 hover:border-[#054A50] hover:text-[#054A50]'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-black/15"
                    style={{ backgroundColor: swatch.hex }}
                    aria-hidden="true"
                  />
                  <span className="max-w-[140px] truncate">{swatch.name}</span>
                  {swatch.model3d && (
                    <span
                      title="Variant model override saved"
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? 'bg-[#F7D426]' : 'bg-[#054A50]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Variants reuse the shared model automatically for colour/finish-only changes. Pick
            a variant to save a separate override when its geometry differs.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              savedModel
                ? savedModel.enabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
                : 'border-[#DCE3E3] bg-[#FAFCFC] text-slate-500'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                savedModel
                  ? savedModel.enabled
                    ? 'bg-emerald-500'
                    : 'bg-slate-400'
                  : 'bg-slate-300'
              }`}
            />
            {savedModel
              ? savedModel.enabled
                ? 'Saved · Enabled'
                : 'Saved · Disabled'
              : 'Not saved for this scope'}
          </span>
        </div>
      </div>

      {scope !== 'product' && !savedModel && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#E9DFA8] bg-[#FFFBEB] px-4 py-3 text-xs leading-relaxed text-[#6B5510]">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#B08A10]" />
          <span>
            {sharedModel
              ? `This variant inherits the shared product model (v${sharedModel.modelVersion}). Saving here creates a separate "${scopeSwatch?.name ?? 'variant'}" override.`
              : `No shared model exists yet. Saving here creates a separate "${scopeSwatch?.name ?? 'variant'}" override using this variant's colour as the starting point.`}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Large interactive preview */}
        <div className="space-y-3 lg:sticky lg:top-24 lg:col-span-7">
          <div className="relative overflow-hidden rounded-2xl border border-[#D2E3E6] bg-[radial-gradient(120%_120%_at_20%_0%,#F7FCFD_0%,#E3F2F6_48%,#CBE6EE_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]">
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-2 p-3">
              <div className="rounded-xl border border-white/70 bg-white/75 px-3 py-2 shadow-sm backdrop-blur">
                <p className="whitespace-nowrap font-display text-[10px] font-bold uppercase tracking-[0.16em] text-[#054A50]">
                  Lumen 3D Studio
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  {scopeLabel} · {SHAPE_LABELS[shape]}
                </p>
              </div>
              <div className="pointer-events-auto inline-flex rounded-xl border border-white/80 bg-white/95 p-1 shadow-sm">
                {VIEW_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setView(option.id)}
                    aria-pressed={view === option.id}
                    className={`whitespace-nowrap rounded-lg px-2 py-1.5 text-[10.5px] font-semibold transition-colors sm:px-2.5 sm:text-[11px] ${
                      view === option.id
                        ? 'bg-[#054A50] text-white shadow-sm'
                        : 'text-slate-600 hover:text-[#054A50]'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {(beforeConfig || savedModel?.config) && (
                <div className="pointer-events-auto inline-flex rounded-xl border border-white/80 bg-white/95 p-1 shadow-sm">
                  <button
                    type="button"
                    onClick={() => setCompareBefore(true)}
                    aria-pressed={compareBefore}
                    className={`whitespace-nowrap rounded-lg px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
                      compareBefore
                        ? 'bg-[#054A50] text-white'
                        : 'text-slate-600 hover:text-[#054A50]'
                    }`}
                  >
                    Before
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareBefore(false)}
                    aria-pressed={!compareBefore}
                    className={`whitespace-nowrap rounded-lg px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
                      !compareBefore
                        ? 'bg-[#054A50] text-white'
                        : 'text-slate-600 hover:text-[#054A50]'
                    }`}
                  >
                    After
                  </button>
                </div>
              )}
            </div>

            <div className="relative h-[350px] w-full overflow-hidden sm:h-[430px]">
              <StudioPreview
                config={
                  compareBefore
                    ? beforeConfig ?? savedModel?.config ?? config
                    : config
                }
                view={view}
                modelRef={modelRef}
                onError={setWebglError}
              />
              {activeOverlayUrl && (
                <img
                  src={activeOverlayUrl}
                  alt={`${view} reference comparison overlay`}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain p-4"
                  style={
                    view === 'front' && extractedFrameBox && extractedFrameBox.width > 0.1
                      ? (() => {
                          const scale = Math.min(2.4, Math.max(0.75, 0.72 / extractedFrameBox.width));
                          const cx = extractedFrameBox.x + extractedFrameBox.width / 2;
                          const cy = extractedFrameBox.y + extractedFrameBox.height / 2;
                          const tx = (0.5 - cx) * 100;
                          const ty = (0.5 - cy) * 100;
                          return {
                            opacity: overlayOpacity,
                            transformOrigin: '50% 50%',
                            transform: `scale(${scale.toFixed(3)}) translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%)`,
                          };
                        })()
                      : { opacity: overlayOpacity }
                  }
                />
              )}
            </div>

            {webglError && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#E3F2F6] px-6 text-center">
                <AlertCircle className="h-5 w-5 text-rose-600" />
                <p className="font-display text-sm font-semibold text-[#0B1F22]">
                  3D preview unavailable
                </p>
                <p className="max-w-xs text-xs leading-relaxed text-slate-600">{webglError}</p>
              </div>
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-2 p-3">
              <span className="rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-medium text-slate-600">
                {activeOverlayUrl
                  ? `Comparing ${view} overlay (${Math.round(overlayOpacity * 100)}%)`
                  : 'Drag to rotate · Scroll to zoom'}
              </span>
              <span className="rounded-full border border-[#D4E3E6] bg-white/90 px-2.5 py-1 font-display text-[10px] font-bold tabular-nums text-[#054A50]">
                {config.lensContour ? 'Custom contour · ' : ''}
                {frameWidthDisplay} front · v{GLASSES_GENERATOR_VERSION}
              </span>
            </div>
          </div>

          {/* Live design stats */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E8EEEF] bg-white px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                Lens
              </p>
              <p className="font-display text-[12.5px] font-bold tabular-nums text-[#0B1F22]">
                {config.lensWidthMm} × {config.lensHeightMm} mm
              </p>
            </div>
            <div className="rounded-xl border border-[#E8EEEF] bg-white px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                Bridge / Temple
              </p>
              <p className="font-display text-[12.5px] font-bold tabular-nums text-[#0B1F22]">
                {config.bridgeWidthMm} / {config.templeLengthMm} mm
              </p>
            </div>
            <div className="rounded-xl border border-[#E8EEEF] bg-white px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                Rim
              </p>
              <p className="font-display text-[12.5px] font-bold tabular-nums text-[#0B1F22]">
                {config.frameThicknessMm.toFixed(1)} mm · {finishLabel}
              </p>
            </div>
            <div className="rounded-xl border border-[#E8EEEF] bg-white px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                Lens clarity
              </p>
              <p className="font-display text-[12.5px] font-bold tabular-nums text-[#0B1F22]">
                {Math.round(config.lensTransparency * 100)}%
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="h-5 w-5 rounded-full border border-black/15"
                style={{ backgroundColor: config.frameColor }}
                aria-hidden="true"
              />
              <span className="font-mono text-[11px] font-semibold uppercase text-slate-600">
                {config.frameColor}
              </span>
              <span className="text-slate-300">/</span>
              <span
                className="h-5 w-5 rounded-full border border-black/15"
                style={{ backgroundColor: config.lensTint }}
                aria-hidden="true"
              />
              <span className="font-mono text-[11px] font-semibold uppercase text-slate-600">
                {config.lensTint}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AdminButton
                variant="secondary"
                size="sm"
                onClick={handleSyncFromSpecs}
                disabled={controlsLocked}
              >
                <Ruler className="h-3.5 w-3.5" />
                Sync from specs
              </AdminButton>
              <AdminButton
                variant="secondary"
                size="sm"
                onClick={handleReset}
                disabled={controlsLocked}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset controls
              </AdminButton>
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="space-y-3.5 lg:col-span-5">
          <ControlGroup
            icon={<Sparkles className="h-3.5 w-3.5" />}
            title="Frame shape"
            description="Switching shape applies proportion presets you can refine below."
          >
            <div className="grid grid-cols-3 gap-1.5">
              {GLASSES_FRAME_SHAPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  disabled={controlsLocked}
                  aria-pressed={shape === option}
                  onClick={() => updateConfig({ frameShape: option })}
                  className={`rounded-lg border px-2 py-2 text-[11px] font-semibold capitalize transition-colors disabled:opacity-60 ${
                    shape === option
                      ? 'border-[#054A50] bg-[#054A50] text-white shadow-sm'
                      : 'border-[#DCE3E3] bg-white text-slate-700 hover:border-[#054A50]/60 hover:text-[#054A50]'
                  }`}
                >
                  {SHAPE_LABELS[option]}
                </button>
              ))}
            </div>
          </ControlGroup>

          <ControlGroup
            icon={<Ruler className="h-3.5 w-3.5" />}
            title="Dimensions & fit"
            description="All measurements in millimetres. Changes update the preview immediately."
          >
            <div className="space-y-3.5">
              <RangeControl
                label="Frame width"
                value={config.frameWidthMm}
                min={frameWidthMin}
                max={frameWidthMax}
                step={0.5}
                unit=" mm"
                disabled={controlsLocked}
                onChange={(value) => updateConfig({ frameWidthMm: value })}
                hint={`Feasible for this lens/bridge/rim: ${widthRange.min.toFixed(1)}–${widthRange.max.toFixed(1)} mm`}
              />
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <RangeControl
                  label="Lens width"
                  value={config.lensWidthMm}
                  min={30}
                  max={70}
                  step={1}
                  unit=" mm"
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ lensWidthMm: value })}
                />
                <RangeControl
                  label="Lens height"
                  value={config.lensHeightMm}
                  min={20}
                  max={60}
                  step={1}
                  unit=" mm"
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ lensHeightMm: value })}
                />
                <RangeControl
                  label="Bridge width"
                  value={config.bridgeWidthMm}
                  min={10}
                  max={30}
                  step={1}
                  unit=" mm"
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ bridgeWidthMm: value })}
                />
                <RangeControl
                  label="Temple length"
                  value={config.templeLengthMm}
                  min={100}
                  max={160}
                  step={1}
                  unit=" mm"
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ templeLengthMm: value })}
                />
              </div>
              <RangeControl
                label="Frame thickness"
                value={config.frameThicknessMm}
                min={1.5}
                max={8}
                step={0.1}
                unit=" mm"
                disabled={controlsLocked}
                onChange={(value) => updateConfig({ frameThicknessMm: value })}
                hint="Radial rim wall width; rim depth scales proportionally."
              />
            </div>
            {configError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium leading-snug text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{configError}</span>
              </div>
            )}
            {configNote && !configError && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] leading-snug text-[#054A50]">
                <Info className="h-3.5 w-3.5 shrink-0" />
                {configNote}
              </p>
            )}
          </ControlGroup>

          <ControlGroup
            icon={<Layers className="h-3.5 w-3.5" />}
            title="Frame colour & finish"
            description="Materials are exported into the GLB exactly as shown."
          >
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-1.5">
                {FRAME_FINISHES.map((finish) => (
                  <button
                    key={finish}
                    type="button"
                    disabled={controlsLocked}
                    aria-pressed={config.frameFinish === finish}
                    onClick={() => updateConfig({ frameFinish: finish })}
                    className={`rounded-lg border px-2 py-2 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                      config.frameFinish === finish
                        ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50]'
                        : 'border-[#DCE3E3] bg-white text-slate-700 hover:border-[#054A50]/50'
                    }`}
                  >
                    {FINISH_LABELS[finish]}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {FRAME_COLOR_PRESETS.map((preset) => {
                  const selected = config.frameColor === preset.hex;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      disabled={controlsLocked}
                      title={`${preset.name} (${preset.hex})`}
                      aria-label={`Frame colour ${preset.name}`}
                      aria-pressed={selected}
                      onClick={() => updateConfig({ frameColor: preset.hex })}
                      className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-105 disabled:opacity-60 ${
                        selected
                          ? 'border-[#054A50] ring-2 ring-[#F7D426] ring-offset-1'
                          : 'border-white shadow-[0_0_0_1px_#D5DFDF]'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  );
                })}
                <label className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3E3] bg-white px-2 py-1 text-[11px] font-semibold text-slate-600">
                  <span>Custom</span>
                  <input
                    type="color"
                    value={config.frameColor}
                    disabled={controlsLocked}
                    aria-label="Custom frame colour"
                    onChange={(event) => updateConfig({ frameColor: event.target.value })}
                    className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
              </div>
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                Frame {config.frameColor} · {finishLabel}
              </p>
              <RangeControl
                label="Frame transparency (crystal acetate)"
                value={config.frameTransparency}
                min={0}
                max={1}
                step={0.05}
                disabled={controlsLocked}
                onChange={(value) => updateConfig({ frameTransparency: value })}
                formatValue={(value) =>
                  value <= 0.01 ? 'Solid opaque' : `${Math.round(value * 100)}% crystal`
                }
                hint="0% = opaque solid frame · 100% = clear crystal acetate"
              />
            </div>
          </ControlGroup>

          <MaterialComponentEditor
            config={config}
            onUpdateConfig={updateConfig}
            disabled={controlsLocked}
          />

          <ControlGroup
            icon={<Box className="h-3.5 w-3.5" />}
            title="Bridge, hinge & temple geometry"
            description="Fine-tune product-specific construction extracted from Front, Left, Right & Top views."
          >
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-700">Bridge style</p>
                <div className="grid grid-cols-5 gap-1">
                  {BRIDGE_STYLES.map((style) => {
                    const active = (config.bridgeStyle ?? 'auto') === style;
                    return (
                      <button
                        key={style}
                        type="button"
                        disabled={controlsLocked}
                        aria-pressed={active}
                        onClick={() => {
                          if (style === 'auto') {
                            updateConfig({}, { clearKeys: ['bridgeStyle'] });
                          } else {
                            updateConfig({ bridgeStyle: style });
                          }
                        }}
                        className={`rounded-lg border px-1.5 py-1.5 text-[10.5px] font-semibold transition-colors disabled:opacity-60 ${
                          active
                            ? 'border-[#054A50] bg-[#054A50] text-white'
                            : 'border-[#DCE3E3] bg-white text-slate-700 hover:border-[#054A50]'
                        }`}
                      >
                        {BRIDGE_STYLE_LABELS[style]}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <RangeControl
                  label="Bridge height"
                  value={config.bridgeHeightRatio ?? 0.22}
                  min={GLASSES_CONFIG_LIMITS.bridgeHeightRatio.min}
                  max={GLASSES_CONFIG_LIMITS.bridgeHeightRatio.max}
                  step={0.01}
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ bridgeHeightRatio: value })}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                />
                <RangeControl
                  label="Bridge arch"
                  value={config.bridgeArchRatio ?? 0.16}
                  min={GLASSES_CONFIG_LIMITS.bridgeArchRatio.min}
                  max={GLASSES_CONFIG_LIMITS.bridgeArchRatio.max}
                  step={0.01}
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ bridgeArchRatio: value })}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                />
                <RangeControl
                  label="Hinge height"
                  value={config.hingeHeightRatio ?? 0.22}
                  min={GLASSES_CONFIG_LIMITS.hingeHeightRatio.min}
                  max={GLASSES_CONFIG_LIMITS.hingeHeightRatio.max}
                  step={0.01}
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ hingeHeightRatio: value })}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                />
                <RangeControl
                  label="Ear-hook drop"
                  value={config.templeDropMm ?? 20}
                  min={GLASSES_CONFIG_LIMITS.templeDropMm.min}
                  max={GLASSES_CONFIG_LIMITS.templeDropMm.max}
                  step={1}
                  unit=" mm"
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ templeDropMm: value })}
                />
                <RangeControl
                  label="Temple bow (top)"
                  value={config.templeBowMm ?? (config.templeFinish === 'metal' ? 2.6 : 1.8)}
                  min={GLASSES_CONFIG_LIMITS.templeBowMm.min}
                  max={GLASSES_CONFIG_LIMITS.templeBowMm.max}
                  step={0.2}
                  unit=" mm"
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ templeBowMm: value })}
                />
                <RangeControl
                  label="Ear hook-in (top)"
                  value={config.templeHookInMm ?? (config.templeFinish === 'metal' ? 8.2 : 6.4)}
                  min={GLASSES_CONFIG_LIMITS.templeHookInMm.min}
                  max={GLASSES_CONFIG_LIMITS.templeHookInMm.max}
                  step={0.2}
                  unit=" mm"
                  disabled={controlsLocked}
                  onChange={(value) => updateConfig({ templeHookInMm: value })}
                />
              </div>
            </div>
          </ControlGroup>

          <ControlGroup
            icon={<Sparkles className="h-3.5 w-3.5" />}
            title="Temples & ear-tip sleeves"
            description="Support two-tone metal/acetate arms and contrasting ear-tip sleeves."
          >
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={matchingTemples}
                  disabled={controlsLocked}
                  onChange={(e) => {
                    if (e.target.checked) {
                      updateConfig({
                        templeColor: config.frameColor,
                        templeFinish: config.frameFinish,
                      });
                    } else {
                      updateConfig({
                        templeColor: config.frameColor === '#c7a76b' ? '#15191b' : '#c7a76b',
                        templeFinish: config.frameFinish === 'metal' ? 'gloss' : 'metal',
                      });
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 accent-[#054A50]"
                />
                Match front frame colour &amp; finish
              </label>

              {!matchingTemples && (
                <div className="space-y-2.5 rounded-lg border border-[#E5ECEE] bg-white p-2.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    {FRAME_FINISHES.map((finish) => (
                      <button
                        key={finish}
                        type="button"
                        disabled={controlsLocked}
                        aria-pressed={config.templeFinish === finish}
                        onClick={() => updateConfig({ templeFinish: finish })}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                          config.templeFinish === finish
                            ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50]'
                            : 'border-[#DCE3E3] bg-white text-slate-700'
                        }`}
                      >
                        {FINISH_LABELS[finish]}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase text-slate-500">
                      Temple {config.templeColor}
                    </span>
                    <input
                      type="color"
                      value={config.templeColor}
                      disabled={controlsLocked}
                      aria-label="Temple arm colour"
                      onChange={(e) => updateConfig({ templeColor: e.target.value })}
                      className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                    />
                  </div>
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2 border-t border-[#E8EEEF] pt-2.5 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={hasTipSleeve}
                  disabled={controlsLocked}
                  onChange={(e) => {
                    if (e.target.checked) {
                      updateConfig({
                        templeTipColor: config.frameColor,
                        templeTipFinish: 'gloss',
                        templeTipTransparency: 0,
                      });
                    } else {
                      updateConfig({}, { clearKeys: ['templeTipColor', 'templeTipFinish'] });
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 accent-[#054A50]"
                />
                Separate acetate ear-tip sleeve
              </label>

              {hasTipSleeve && config.templeTipColor && (
                <div className="space-y-2.5 rounded-lg border border-[#E5ECEE] bg-white p-2.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    {FRAME_FINISHES.map((finish) => (
                      <button
                        key={finish}
                        type="button"
                        disabled={controlsLocked}
                        aria-pressed={(config.templeTipFinish ?? 'gloss') === finish}
                        onClick={() => updateConfig({ templeTipFinish: finish })}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                          (config.templeTipFinish ?? 'gloss') === finish
                            ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50]'
                            : 'border-[#DCE3E3] bg-white text-slate-700'
                        }`}
                      >
                        {FINISH_LABELS[finish]}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase text-slate-500">
                      Ear-tip {config.templeTipColor}
                    </span>
                    <input
                      type="color"
                      value={config.templeTipColor}
                      disabled={controlsLocked}
                      aria-label="Ear-tip sleeve colour"
                      onChange={(e) => updateConfig({ templeTipColor: e.target.value })}
                      className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                    />
                  </div>
                  <RangeControl
                    label="Ear-tip transparency"
                    value={config.templeTipTransparency}
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={controlsLocked}
                    onChange={(value) => updateConfig({ templeTipTransparency: value })}
                    formatValue={(v) => (v <= 0.01 ? 'Solid' : `${Math.round(v * 100)}% clear`)}
                  />
                </div>
              )}
            </div>
          </ControlGroup>

          <ControlGroup
            icon={<Eye className="h-3.5 w-3.5" />}
            title="Lenses"
            description="Tint and transparency control lens colour and opacity."
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {LENS_TINT_PRESETS.map((preset) => {
                  const selected = config.lensTint === preset.hex;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      disabled={controlsLocked}
                      title={`${preset.name} (${preset.hex})`}
                      aria-label={`Lens tint ${preset.name}`}
                      aria-pressed={selected}
                      onClick={() => updateConfig({ lensTint: preset.hex })}
                      className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-105 disabled:opacity-60 ${
                        selected
                          ? 'border-[#054A50] ring-2 ring-[#F7D426] ring-offset-1'
                          : 'border-white shadow-[0_0_0_1px_#D5DFDF]'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  );
                })}
                <label className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3E3] bg-white px-2 py-1 text-[11px] font-semibold text-slate-600">
                  <span>Custom</span>
                  <input
                    type="color"
                    value={config.lensTint}
                    disabled={controlsLocked}
                    aria-label="Custom lens tint"
                    onChange={(event) => updateConfig({ lensTint: event.target.value })}
                    className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
              </div>
              <RangeControl
                label="Lens transparency"
                value={config.lensTransparency}
                min={0}
                max={1}
                step={0.01}
                disabled={controlsLocked}
                onChange={(value) => updateConfig({ lensTransparency: value })}
                formatValue={(value) => `${Math.round(value * 100)}% clear`}
                hint="0% = deep opaque tint · 100% = nearly clear optical lens"
              />
            </div>
          </ControlGroup>
        </div>
      </div>

      {/* Export, save & saved model */}
      <div className="space-y-4 rounded-2xl border border-[#E5EAEA] bg-[#FAFCFC] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0B1F22]">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#054A50] text-white">
                <Download className="h-3.5 w-3.5" />
              </span>
              Export &amp; save 3D model
            </h3>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-500">
              Export runs client-side with Three.js GLTFExporter, validates the GLB structure
              and reloads it with GLTFLoader before you save. Files are stored through the
              configured media provider.
            </p>
          </div>
          <AdminButton
            variant="primary"
            onClick={() => void handleExport()}
            disabled={coreBusy || Boolean(webglError)}
            className="shrink-0"
          >
            {exportState === 'exporting' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{exportState === 'exporting' ? 'Exporting…' : 'Export GLB'}</span>
          </AdminButton>
        </div>

        {assetMessage && (
          <AdminFeedbackBanner
            type={assetMessage.type}
            message={assetMessage.text}
            onDismiss={() => setAssetMessage(null)}
          />
        )}
        {exportError && (
          <AdminFeedbackBanner
            type="error"
            message={exportError}
            onDismiss={() => setExportError(null)}
          />
        )}

        {exported && reviewCurrent ? (
          <div className="rounded-xl border border-[#B9D8DF] bg-white p-4 shadow-[0_1px_2px_rgba(5,25,28,0.03)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E9DFA8] bg-[#F7D426]/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#6B5510]">
                    Review before saving
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Valid GLB 2.0 · generator v{GLASSES_GENERATOR_VERSION} · reload verified
                  </span>
                </div>
                <p className="mt-2 break-all font-mono text-xs font-semibold text-[#0B1F22]">
                  {exported.fileName}
                </p>
              </div>
              <span className="rounded-lg bg-[#EDF5F6] px-2.5 py-1 font-display text-xs font-bold tabular-nums text-[#054A50]">
                {formatBytes(exported.blob.size)}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="rounded-lg border border-[#E8EEEF] bg-[#FBFDFD] px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Meshes
                </p>
                <p className="font-display text-sm font-bold tabular-nums text-[#0B1F22]">
                  {exported.verification.meshCount}
                </p>
              </div>
              <div className="rounded-lg border border-[#E8EEEF] bg-[#FBFDFD] px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Materials
                </p>
                <p className="font-display text-sm font-bold tabular-nums text-[#0B1F22]">
                  {exported.verification.materials.length}
                </p>
              </div>
              <div className="rounded-lg border border-[#E8EEEF] bg-[#FBFDFD] px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Textures
                </p>
                <p className="font-display text-sm font-bold tabular-nums text-[#0B1F22]">
                  {exported.verification.textureCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-[#E8EEEF] bg-[#FBFDFD] px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Shape
                </p>
                <p className="font-display text-sm font-bold capitalize text-[#0B1F22]">
                  {SHAPE_LABELS[shape]}
                </p>
              </div>
              <div className="rounded-lg border border-[#E8EEEF] bg-[#FBFDFD] px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Finish
                </p>
                <p className="font-display text-sm font-bold text-[#0B1F22]">
                  {finishLabel}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {exported.verification.materials.map((material, idx) => (
                <span
                  key={`${material.name}-${material.type}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8EEEF] bg-[#FBFDFD] px-2 py-1 text-[10.5px] font-medium text-slate-600"
                >
                  {material.colorHex && (
                    <span
                      className="h-3 w-3 rounded-full border border-black/10"
                      style={{ backgroundColor: material.colorHex }}
                    />
                  )}
                  <span>{material.name}</span>
                  {material.hasMap && (
                    <span className="font-semibold text-[#054A50]">· Map</span>
                  )}
                  {material.colorHex && (
                    <span className="font-mono uppercase text-slate-400">
                      {material.colorHex}
                    </span>
                  )}
                  {typeof material.opacity === 'number' && material.transparent && (
                    <span className="tabular-nums text-slate-400">
                      · opacity {material.opacity.toFixed(2)}
                    </span>
                  )}
                </span>
              ))}
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              Geometry, colours, finish and lens transparency are preserved in the binary glTF.
              Nothing has been uploaded yet — review the file, then save or download it.
            </p>

            {exportState === 'saving' && (
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[#054A50]">
                  <span>Uploading GLB…</span>
                  <span className="tabular-nums">{saveProgress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E3F2F6]">
                  <div
                    className="h-full rounded-full bg-[#054A50] transition-[width] duration-200"
                    style={{ width: `${saveProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <AdminButton
                variant="primary"
                onClick={() => void handleSaveModel()}
                disabled={!product || coreBusy}
              >
                {exportState === 'saving' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                <span>
                  {exportState === 'saving'
                    ? `Saving ${saveProgress}%…`
                    : savedModel
                      ? 'Replace saved model'
                      : 'Save model to product'}
                </span>
              </AdminButton>
              <AdminButton
                variant="secondary"
                onClick={handleDownloadReview}
                disabled={exportState === 'saving'}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .glb</span>
              </AdminButton>
              {!product && (
                <span className="text-[11px] font-medium text-[#054A50]">
                  {onStagedExportChange
                    ? 'Ready — this GLB and any local reference photos will upload automatically when you save the product.'
                    : 'Save the product above before storing this model.'}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#CFDDE0] bg-white/70 px-4 py-5 text-center">
            <p className="text-xs font-medium text-slate-600">
              {exported
                ? 'The design changed after the last export. Export again to review the updated model.'
                : 'No GLB exported yet. Export the current design to review its geometry, materials and file checks before saving.'}
            </p>
          </div>
        )}

        {/* Saved model details + enable/delete */}
        {product && savedModel ? (
          <div className="rounded-xl border border-[#DCE9EC] bg-white p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    savedModel.enabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-slate-100 text-slate-600'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      savedModel.enabled ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {savedModel.enabled ? 'Try-on enabled' : 'Try-on disabled'}
                </span>
                <span className="text-xs font-semibold text-slate-700">{scopeLabel}</span>
                <span className="text-[11px] tabular-nums text-slate-400">
                  model v{savedModel.modelVersion} · generator v{savedModel.generatorVersion}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!draftMatchesSaved && (
                  <AdminButton
                    variant="ghost"
                    size="sm"
                    onClick={handleRestoreSaved}
                    disabled={controlsLocked}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore saved settings
                  </AdminButton>
                )}
                <AdminButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleToggleEnabled()}
                  disabled={coreBusy || busyAction !== null}
                >
                  {busyAction === 'toggle' && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {savedModel.enabled ? 'Disable' : 'Enable'}
                </AdminButton>
                <AdminButton
                  variant="dangerSoft"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                  disabled={coreBusy || busyAction !== null}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete model
                </AdminButton>
              </div>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-[#EEF2F2] bg-[#FBFDFD] px-3 py-2">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Stored GLB
                </dt>
                <dd className="mt-0.5 font-display text-xs font-bold tabular-nums text-[#0B1F22]">
                  {formatBytes(savedModel.asset.fileSize)}
                </dd>
              </div>
              <div className="rounded-lg border border-[#EEF2F2] bg-[#FBFDFD] px-3 py-2">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Provider
                </dt>
                <dd className="mt-0.5 truncate font-display text-xs font-bold capitalize text-[#0B1F22]">
                  {savedModel.asset.provider}
                </dd>
              </div>
              <div className="rounded-lg border border-[#EEF2F2] bg-[#FBFDFD] px-3 py-2">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Reference photos
                </dt>
                <dd className="mt-0.5 font-display text-xs font-bold tabular-nums text-[#0B1F22]">
                  {savedModel.referenceImages.length} / {MAX_MODEL3D_REFERENCE_IMAGES}
                </dd>
              </div>
              <div className="rounded-lg border border-[#EEF2F2] bg-[#FBFDFD] px-3 py-2">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Last saved
                </dt>
                <dd className="mt-0.5 truncate font-display text-xs font-bold text-[#0B1F22]">
                  {formatDate(savedModel.updatedAt)}
                </dd>
              </div>
            </dl>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <a
                href={savedModel.asset.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#054A50] hover:underline"
              >
                <Link2 className="h-3.5 w-3.5" />
                Open stored GLB
              </a>
              {!draftMatchesSaved && (
                <span className="text-[11px] font-medium text-amber-700">
                  Preview settings differ from the saved model — export and save to update.
                </span>
              )}
            </div>
          </div>
        ) : product ? (
          <div className="rounded-xl border border-dashed border-[#CFDDE0] bg-white/70 px-4 py-4 text-center text-xs text-slate-500">
            No 3D model has been stored for <strong className="font-semibold text-slate-700">{scopeLabel}</strong> yet.
            {scope !== 'product' && sharedModel
              ? ' Until you save an override, this variant reuses the shared product model.'
              : ' Export and save a model to make it available for this scope.'}
          </div>
        ) : null}
      </div>

      {/* Reference photos */}
      <div className="space-y-4 rounded-2xl border border-[#E5EAEA] bg-[#FAFCFC] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0B1F22]">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#E3F2F6] text-[#054A50]">
                <ImagePlus className="h-3.5 w-3.5" />
              </span>
              Reference photos
              {savedModel && (
                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#054A50] ring-1 ring-[#DCE9EC]">
                  {references.length} / {MAX_MODEL3D_REFERENCE_IMAGES}
                </span>
              )}
            </h3>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">
              Attach existing gallery images or upload extra photos from different angles.
              Reference photos are for design guidance only — the procedural generator never
              converts photos into 3D geometry automatically, and your galleries are never
              modified here.
            </p>
          </div>
        </div>

        {referenceMessage && (
          <AdminFeedbackBanner
            type={referenceMessage.type}
            message={referenceMessage.text}
            onDismiss={() => setReferenceMessage(null)}
          />
        )}

        {!product ? (
          <div className="rounded-xl border border-dashed border-[#CFDDE0] bg-white/70 px-4 py-4 text-center text-xs text-slate-500">
            Save the product first to attach reference photos.
          </div>
        ) : !canManageReferences ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#CFE1E4] bg-white px-4 py-3 text-xs leading-relaxed text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#054A50]" />
            <span>
              {scope !== 'product' && sharedModel
                ? 'This variant is reusing the shared product model. Save a variant override above to attach variant-specific reference photos (shared references stay on the shared scope).'
                : 'Save a 3D model for this scope before adding reference photos.'}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Attached references */}
            <div className="space-y-2 lg:col-span-7">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Attached references
              </p>
              {references.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CFDDE0] bg-white/70 px-4 py-8 text-center text-xs text-slate-500">
                  No reference photos attached yet. Pick from the gallery or upload a photo.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {references.map((ref) => {
                    const removing = busyAction === `ref-${ref.id}`;
                    return (
                      <div
                        key={ref.id}
                        className="group overflow-hidden rounded-xl border border-[#E3EAEB] bg-white"
                      >
                        <div className="relative h-24 w-full bg-[#EDF5F6]">
                          <img
                            src={ref.url}
                            alt={ref.alt ?? `${scopeLabel} reference photo`}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute left-1.5 top-1.5 rounded-md bg-white/90 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#054A50] shadow-sm backdrop-blur">
                            {ref.source === 'gallery' ? 'Gallery' : 'Upload'}
                          </span>
                          <button
                            type="button"
                            aria-label="Remove reference photo"
                            disabled={coreBusy || busyAction !== null}
                            onClick={() => void handleRemoveReference(ref.id)}
                            className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-white/90 text-slate-500 shadow-sm backdrop-blur transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                          >
                            {removing ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <X className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                          <span className="truncate text-[10.5px] font-semibold text-slate-600">
                            {ref.angle ? REFERENCE_ANGLE_LABELS[ref.angle] ?? ref.angle : 'Unlabelled angle'}
                          </span>
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Add references */}
            <div className="space-y-3 lg:col-span-5">
              <div className="rounded-xl border border-[#E8EEEF] bg-white p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Upload reference photo
                </p>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  JPEG, PNG, WebP or AVIF up to 8 MB. Uploaded references are stored separately
                  from the product gallery.
                </p>
                <div className="mt-2.5 flex flex-col gap-2">
                  <label className="text-[11px] font-semibold text-slate-600" htmlFor={`${uploadInputId}-angle`}>
                    Photo angle
                  </label>
                  <select
                    id={`${uploadInputId}-angle`}
                    value={referenceAngle}
                    disabled={coreBusy || busyAction !== null}
                    onChange={(event) =>
                      setReferenceAngle(event.target.value as EyewearImageAngle)
                    }
                    className={`${ADMIN_SELECT_CLASS} w-full`}
                  >
                    {REFERENCE_ANGLES.map((angle) => (
                      <option key={angle.id} value={angle.id}>
                        {angle.label}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={uploadInputRef}
                    id={uploadInputId}
                    type="file"
                    multiple
                    accept={ACCEPTED_IMAGE_TYPES.join(',')}
                    className="sr-only"
                    onChange={(event) => void handleUploadReferences(event.target.files)}
                  />
                  <AdminButton
                    variant="secondary"
                    onClick={() => uploadInputRef.current?.click()}
                    disabled={
                      coreBusy ||
                      busyAction !== null ||
                      references.length >= MAX_MODEL3D_REFERENCE_IMAGES
                    }
                  >
                    {busyAction === 'ref-upload' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {busyAction === 'ref-upload'
                        ? referenceUploadProgress !== null
                          ? `Uploading ${referenceUploadProgress}%…`
                          : 'Uploading…'
                        : 'Choose photos'}
                    </span>
                  </AdminButton>
                  {referenceUploadProgress !== null && busyAction === 'ref-upload' && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E3F2F6]">
                      <div
                        className="h-full rounded-full bg-[#054A50] transition-[width] duration-200"
                        style={{ width: `${referenceUploadProgress}%` }}
                      />
                    </div>
                  )}
                  {references.length >= MAX_MODEL3D_REFERENCE_IMAGES && (
                    <p className="text-[11px] font-medium text-amber-800">
                      Maximum of {MAX_MODEL3D_REFERENCE_IMAGES} reference photos reached. Remove
                      one to add another.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#E8EEEF] bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
                    From gallery
                  </p>
                  <span className="text-[10.5px] tabular-nums text-slate-400">
                    {availableGalleryAssets.length} available
                  </span>
                </div>
                {availableGalleryAssets.length === 0 ? (
                  <p className="mt-2 rounded-lg border border-dashed border-[#DCE3E3] bg-[#FBFDFD] px-3 py-4 text-center text-[11px] leading-relaxed text-slate-500">
                    {galleryAssets.length === 0
                      ? 'No gallery images yet. Add product gallery photos above, then pick them here.'
                      : 'Every gallery photo is already attached as a reference.'}
                  </p>
                ) : (
                  <div className="mt-2.5 grid max-h-52 grid-cols-3 gap-2 overflow-y-auto pr-0.5">
                    {availableGalleryAssets.map((asset) => {
                      const adding = busyAction === `gallery-${asset.id}`;
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          disabled={coreBusy || busyAction !== null}
                          onClick={() => void handleAddGalleryReference(asset)}
                          title="Attach as reference photo"
                          aria-label={`Attach gallery photo${asset.alt ? `: ${asset.alt}` : ''}`}
                          className="group relative h-20 overflow-hidden rounded-lg border border-[#E3EAEB] bg-[#EDF5F6] focus:outline-none focus:ring-2 focus:ring-[#054A50]/40 disabled:opacity-60"
                        >
                          <img
                            src={asset.url}
                            alt={asset.alt ?? 'Gallery photo'}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-[#054A50]/0 transition-colors group-hover:bg-[#054A50]/35">
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-[#054A50] opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                              {adding ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Plus className="h-4 w-4" />
                              )}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <AdminConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => {
          if (busyAction !== 'delete') setConfirmDeleteOpen(false);
        }}
        onConfirm={() => void handleDeleteConfirmed()}
        title={`Delete ${scopeLabel}?`}
        description={
          <span>
            This removes the stored GLB and any reference photos attached to{' '}
            <strong className="font-semibold text-slate-800">{scopeLabel}</strong>. Uploaded
            reference files are cleaned up from storage; product and variant galleries are not
            touched.
            {scope === 'product' && (product?.swatches ?? []).some((sw) => sw.model3d) && (
              <> Variant-specific overrides are kept.</>
            )}
          </span>
        }
        confirmLabel="Delete 3D model"
        cancelLabel="Keep model"
        loading={busyAction === 'delete'}
      />
    </div>
  );
}

