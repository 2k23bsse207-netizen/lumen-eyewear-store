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

/**
 * Transparent Three.js overlay rendered in stage pixel space. An orthographic
 * camera maps one world unit to one CSS pixel so landmark-derived positions
 * line up directly with the mirrored, object-fit: cover video underneath.
 */
export class TryOnRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly pivot: THREE.Group;
  private readonly holder: THREE.Group;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private currentObject: THREE.Object3D | null = null;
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
    this.scene.environmentIntensity = 0.5;
    (room as unknown as { dispose?: () => void }).dispose?.();
    pmrem.dispose();

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#cfe3e7', 0.9));
    const keyLight = new THREE.DirectionalLight('#ffffff', 2.15);
    keyLight.position.set(180, 240, 420);
    this.scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#fff3d1', 0.55);
    fillLight.position.set(-220, -80, 300);
    this.scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#bfe7ef', 0.7);
    rimLight.position.set(-140, 140, -260);
    this.scene.add(rimLight);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10000);
    this.camera.position.set(0, 0, 5000);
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
    this.camera.left = -safeWidth / 2;
    this.camera.right = safeWidth / 2;
    this.camera.top = safeHeight / 2;
    this.camera.bottom = -safeHeight / 2;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Places the loaded GLB so its front plane is centered in X/Y on the pivot
   * origin; temples keep extending toward -Z, matching the face depth axis.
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
    this.pivot.position.set(pose.position[0], pose.position[1], pose.position[2]);
    this.pivot.quaternion.set(
      pose.quaternion[0],
      pose.quaternion[1],
      pose.quaternion[2],
      pose.quaternion[3]
    );
    this.pivot.scale.setScalar(pose.scale);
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
