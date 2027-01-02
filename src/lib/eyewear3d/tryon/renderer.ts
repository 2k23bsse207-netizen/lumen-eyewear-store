import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  applyFrameColorOverride,
  configureLoadedModel,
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
  private readonly occluderGroup: THREE.Group;
  private readonly occluderMaterial: THREE.MeshBasicMaterial;
  private readonly headOccluderGeo: THREE.SphereGeometry;
  private readonly cheekOccluderGeo: THREE.CylinderGeometry;
  private readonly noseOccluderGeo: THREE.CylinderGeometry;
  private readonly headMesh: THREE.Mesh;
  private readonly cheekMesh: THREE.Mesh;
  private readonly noseMesh: THREE.Mesh;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private currentObject: THREE.Object3D | null = null;
  private cameraZ = 800;
  private contextLost = false;
  private disposed = false;

  private readonly onContextLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
  };

  private readonly onContextRestored = () => {
    this.contextLost = false;
  };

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

    // Invisible depth-only head + temple occluder: writes strictly to the depth
    // buffer before glasses render so the far temple hides naturally behind the
    // user's cheek/head when turning left or right.
    this.occluderGroup = new THREE.Group();
    this.occluderGroup.name = 'HeadOccluder';
    this.occluderMaterial = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
    });

    // Head cranium ellipsoid (model mm space; scaled automatically with pivot.scale).
    // Front face sits just behind the bridge plane (-5 mm) and just inside the
    // outer temple span so near temples stay crisp while the far temple hides
    // naturally behind the head/skull on 45-65° turns and downward pitch.
    this.headOccluderGeo = new THREE.SphereGeometry(1, 24, 16);
    this.headMesh = new THREE.Mesh(this.headOccluderGeo, this.occluderMaterial);
    this.headMesh.position.set(0, -4, -85);
    this.headMesh.scale.set(67.5, 99, 82);
    this.headMesh.renderOrder = -3;
    this.occluderGroup.add(this.headMesh);

    // Mid-face / cheek cylinder seated right behind the lens rim plane so the
    // far hinge and front temple shaft disappear cleanly behind the face contour
    // on 25°-65° yaw turns.
    this.cheekOccluderGeo = new THREE.CylinderGeometry(1, 0.88, 122, 20);
    this.cheekMesh = new THREE.Mesh(this.cheekOccluderGeo, this.occluderMaterial);
    this.cheekMesh.position.set(0, -32, -55);
    this.cheekMesh.scale.set(64, 1, 52);
    this.cheekMesh.renderOrder = -2;
    this.occluderGroup.add(this.cheekMesh);

    // Anatomical forward-sloped nasal ridge occluder seated right behind the
    // rear face of the frame bridge so the far rim's inner edge and pad tuck
    // naturally behind the nose on strong profile turns (matching Zenni's 60° view).
    this.noseOccluderGeo = new THREE.CylinderGeometry(6.0, 11.4, 44, 14);
    this.noseMesh = new THREE.Mesh(this.noseOccluderGeo, this.occluderMaterial);
    this.noseMesh.position.set(0, -14, -1.0);
    this.noseMesh.rotation.x = THREE.MathUtils.degToRad(-24);
    this.noseMesh.renderOrder = -1;
    this.occluderGroup.add(this.noseMesh);

    this.pivot.add(this.occluderGroup);
    this.scene.add(this.pivot);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    activeRendererByCanvas.set(canvas, this);
  }

  /**
   * Adapts the depth-only face and nose occluder ellipsoid to the wearer's
   * measured face proportions so temples disappear behind the side of the head
   * accurately for narrow, average, and wide faces.
   */
  setHeadProfile(profile: {
    estimatedFaceWidthMm?: number;
    widthToHeightRatio?: number;
    jawToWidthRatio?: number;
    foreheadToWidthRatio?: number;
  }): void {
    if (this.disposed) return;
    const widthMm =
      typeof profile.estimatedFaceWidthMm === 'number' && Number.isFinite(profile.estimatedFaceWidthMm)
        ? Math.max(112, Math.min(160, profile.estimatedFaceWidthMm))
        : 130;
    const whRatio =
      typeof profile.widthToHeightRatio === 'number' && Number.isFinite(profile.widthToHeightRatio)
        ? Math.max(0.6, Math.min(0.95, profile.widthToHeightRatio))
        : 0.72;
    const jawRatio =
      typeof profile.jawToWidthRatio === 'number' && Number.isFinite(profile.jawToWidthRatio)
        ? Math.max(0.65, Math.min(0.95, profile.jawToWidthRatio))
        : 0.78;

    const halfWidth = widthMm * 0.5;
    // Slightly narrower than outer cheekbone width so temple shafts glide past
    // cleanly before tucking behind the ear.
    const headRx = Math.max(57, Math.min(80, halfWidth * 0.985));
    const headRy = Math.max(82, Math.min(115, headRx / whRatio));
    const headRz = Math.max(70, Math.min(94, headRx * 1.2));
    this.headMesh.scale.set(headRx, headRy, headRz);
    this.headMesh.position.set(0, -4 * (headRy / 99), -headRz - 5);

    const cheekRx = Math.max(53, Math.min(76, headRx * (0.94 + (jawRatio - 0.78) * 0.16)));
    const cheekRz = Math.max(42, Math.min(64, headRz * 0.64));
    this.cheekMesh.scale.set(cheekRx, headRy / 99, cheekRz);
    this.cheekMesh.position.set(0, -32 * (headRy / 99), -cheekRz - 5);

    const noseWidthScale = Math.max(
      0.86,
      Math.min(1.2, (widthMm / 137) * (0.94 + (jawRatio - 0.78) * 0.32))
    );
    this.noseMesh.scale.set(noseWidthScale, 1, noseWidthScale);
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));
    const vw = typeof window !== 'undefined' ? window.innerWidth : safeWidth;
    const dprCap = vw < 768 ? 1.5 : 2;
    const dpr = Math.min(
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      dprCap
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
   * Places the loaded GLB so its optical axis is centered in X/Y and its rear
   * bridge face seats flush on the nasal saddle pivot (z = 0), with temples
   * extending along -Z behind the wearer's ears.
   */
  setModel(
    object: THREE.Object3D,
    centerX: number,
    centerY: number,
    bridgeRearZ?: number
  ): void {
    if (this.disposed) {
      disposeViewerObject(object);
      return;
    }
    if (this.currentObject) {
      this.holder.remove(this.currentObject);
      disposeViewerObject(this.currentObject);
    }
    this.currentObject = object;
    configureLoadedModel(object);
    // Keep shadow maps disabled inside the transparent live-camera VTO overlay.
    object.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
    // Align the measured rear face of the frame's Bridge just in front of the
    // nasal saddle (z = +1.5 mm clearance) instead of a fixed +4 mm offset so
    // every frame style seats naturally without floating or clipping into the nose.
    const seatZ =
      typeof bridgeRearZ === 'number' && Number.isFinite(bridgeRearZ)
        ? Math.max(-2, Math.min(6, -bridgeRearZ + 1.5))
        : 2.2;
    this.holder.position.set(-centerX, -centerY, seatZ);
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

    // Lock the nasal-saddle rotation pivot onto the calibrated z = 0 stage
    // plane (1 world unit == 1 CSS pixel) so weak-perspective MediaPipe z noise
    // never pumps the scale or drifts X/Y off the nose bridge, while the
    // PerspectiveCamera applies authentic 3D foreshortening to the far rim and
    // receding temples during head turns.
    this.pivot.position.set(pose.position[0], pose.position[1], 0);
    this.pivot.quaternion.set(
      pose.quaternion[0],
      pose.quaternion[1],
      pose.quaternion[2],
      pose.quaternion[3]
    );
    this.pivot.scale.setScalar(pose.scale);
  }

  render(): void {
    if (this.disposed || this.contextLost) return;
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
    this.headOccluderGeo.dispose();
    this.cheekOccluderGeo.dispose();
    this.noseOccluderGeo.dispose();
    this.occluderMaterial.dispose();
    this.envTarget.dispose();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.dispose();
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
