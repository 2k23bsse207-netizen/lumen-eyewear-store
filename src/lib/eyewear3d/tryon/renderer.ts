import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  applyFrameColorOverride,
  disposeViewerObject,
} from '@/lib/eyewear3d/viewerScene';
import type { GlassesPose } from '@/lib/eyewear3d/tryon/fitting';

/**
 * Tracks which renderer currently owns each overlay canvas so a disposed
 * renderer only force-loses the context when no replacement reattached.
 */
const activeRendererByCanvas = new WeakMap<HTMLCanvasElement, TryOnRenderer>();

const CAMERA_FOV_DEG = 45;
const CAMERA_HALF_FOV_TAN = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV_DEG / 2));

/**
 * Transparent Three.js overlay using a calibrated PerspectiveCamera matched to
 * stage CSS pixels at z = 0. Front rims stay pixel-locked to eye/bridge
 * landmarks while rear temples recede behind the ears with natural perspective
 * foreshortening during head turns.
 */
export class TryOnRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pivot: THREE.Group;
  private readonly holder: THREE.Group;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private currentObject: THREE.Object3D | null = null;
  private cameraZ = 800;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTarget = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.55;
    (room as unknown as { dispose?: () => void }).dispose?.();
    pmrem.dispose();

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#cfe3e7', 0.9));
    const keyLight = new THREE.DirectionalLight('#ffffff', 2.2);
    keyLight.position.set(180, 240, 460);
    this.scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#fff3d1', 0.58);
    fillLight.position.set(-220, -80, 320);
    this.scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#bfe7ef', 0.78);
    rimLight.position.set(-140, 140, -280);
    this.scene.add(rimLight);

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, 10, 12000);
    this.camera.position.set(0, 0, this.cameraZ);
    this.camera.lookAt(0, 0, 0);

    this.pivot = new THREE.Group();
    this.pivot.visible = false;
    this.holder = new THREE.Group();
    this.pivot.add(this.holder);
    this.scene.add(this.pivot);
    activeRendererByCanvas.set(canvas, this);
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));
    const dpr = Math.min(
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      2
    );
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(safeWidth, safeHeight, false);

    // Calibrate camera distance so z = 0 maps 1 world unit == 1 CSS pixel.
    this.cameraZ = Math.max(120, safeHeight / 2 / CAMERA_HALF_FOV_TAN);
    this.camera.aspect = safeWidth / safeHeight;
    this.camera.near = Math.max(10, this.cameraZ * 0.05);
    this.camera.far = this.cameraZ * 4 + 4000;
    this.camera.position.set(0, 0, this.cameraZ);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Places the loaded GLB so its front optical axis is centered in X/Y on the
   * pivot origin; temples extend toward -Z behind the wearer's ears.
   */
  setModel(object: THREE.Object3D, centerX: number, centerY: number): void {
    if (this.disposed) {
      disposeViewerObject(object);
      return;
    }
    if (this.currentObject) {
      this.holder.remove(this.currentObject);
      disposeViewerObject(this.currentObject);
    }
    this.currentObject = object;
    this.holder.position.set(-centerX, -centerY, 0);
    this.holder.clear();
    this.holder.add(object);
  }

  clearModel(): void {
    if (this.currentObject) {
      this.holder.remove(this.currentObject);
      disposeViewerObject(this.currentObject);
      this.currentObject = null;
    }
    this.pivot.visible = false;
  }

  applyFrameColor(hex?: string | null): void {
    if (this.currentObject) applyFrameColorOverride(this.currentObject, hex);
  }

  setPose(pose: GlassesPose | null): void {
    if (!pose) {
      this.pivot.visible = false;
      return;
    }
    this.pivot.visible = true;

    // Plane-locked perspective compensation: keeps the front rim plane exact on
    // the 2D landmark coordinates while rear temples get authentic perspective
    // foreshortening and recede naturally behind the ears.
    const maxOffset = this.cameraZ * 0.45;
    const clampedZ = Math.max(-maxOffset, Math.min(maxOffset, pose.position[2]));
    const distFactor = Math.max(0.5, (this.cameraZ - clampedZ) / this.cameraZ);

    this.pivot.position.set(
      pose.position[0] * distFactor,
      pose.position[1] * distFactor,
      clampedZ
    );
    this.pivot.quaternion.set(
      pose.quaternion[0],
      pose.quaternion[1],
      pose.quaternion[2],
      pose.quaternion[3]
    );
    this.pivot.scale.setScalar(pose.scale * distFactor);
  }

  render(): void {
    if (this.disposed) return;
    if (!this.pivot.visible) {
      this.renderer.clear();
      return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearModel();
    this.envTarget.dispose();
    this.renderer.dispose();
    const canvas = this.renderer.domElement;
    if (activeRendererByCanvas.get(canvas) === this) {
      activeRendererByCanvas.delete(canvas);
    }
    // Dev StrictMode remounts the modal effect on the same canvas element, so
    // losing the context synchronously would break the replacement renderer.
    setTimeout(() => {
      if (activeRendererByCanvas.has(canvas)) return;
      try {
        this.renderer.forceContextLoss?.();
      } catch {
        // The canvas may already be detached and reclaimed by the browser.
      }
    }, 0);
  }
}
