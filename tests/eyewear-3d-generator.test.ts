import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  GLASSES_CONFIG_LIMITS,
  GLASSES_FRAME_SHAPES,
  GLASSES_SHAPE_DEFAULTS,
  applyGlassesAppearance,
  buildGlassesModel,
  naturalFrontWidthMm,
  resolveGlassesConfig,
  unitLensContour,
  type GlassesSide,
} from '@/lib/eyewear3d';

const SIDES: GlassesSide[] = ['Left', 'Right'];

function worldBox(object: THREE.Object3D): THREE.Box3 {
  object.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(object);
}

function boxesIntersect(a: THREE.Box3, b: THREE.Box3, epsilon = 1e-6): boolean {
  return (
    a.min.x <= b.max.x + epsilon &&
    a.max.x >= b.min.x - epsilon &&
    a.min.y <= b.max.y + epsilon &&
    a.max.y >= b.min.y - epsilon &&
    a.min.z <= b.max.z + epsilon &&
    a.max.z >= b.min.z - epsilon
  );
}

function raycastFromFront(object: THREE.Object3D, x: number, y: number): THREE.Intersection[] {
  object.updateWorldMatrix(true, true);
  const raycaster = new THREE.Raycaster(
    new THREE.Vector3(x, y, 200),
    new THREE.Vector3(0, 0, -1)
  );
  return raycaster.intersectObject(object, false);
}

function triangleCount(mesh: THREE.Mesh): number {
  const geometry = mesh.geometry;
  if (geometry.index) return geometry.index.count / 3;
  const position = geometry.getAttribute('position');
  return position ? position.count / 3 : 0;
}

function assertFiniteGeometry(mesh: THREE.Mesh): void {
  const position = mesh.geometry.getAttribute('position');
  assert.ok(position && position.count > 0, `${mesh.name} has no vertices`);
  for (let i = 0; i < position.count; i += 1) {
    assert.ok(
      Number.isFinite(position.getX(i)) &&
        Number.isFinite(position.getY(i)) &&
        Number.isFinite(position.getZ(i)),
      `${mesh.name} contains a non-finite vertex at ${i}`
    );
  }
}

function assertConnectedAssembly(model: ReturnType<typeof buildGlassesModel>): void {
  const { rims, lenses, bridge, hinges, temples } = model.parts;
  const rimBoxes = SIDES.map((s) => worldBox(rims[s]));
  const bridgeBox = worldBox(bridge);

  for (const side of SIDES) {
    const rimBox = worldBox(rims[side]);
    const lensBox = worldBox(lenses[side]);
    const hingeGroupBox = worldBox(hinges[side].group);
    const blockBox = worldBox(hinges[side].block);
    const barrelBox = worldBox(hinges[side].barrel);
    const armBox = worldBox(temples[side].arm);

    assert.ok(
      boxesIntersect(rimBox, bridgeBox),
      `${side} rim does not connect to the bridge`
    );
    assert.ok(
      boxesIntersect(rimBox, blockBox),
      `${side} rim does not connect to its hinge block`
    );
    assert.ok(
      boxesIntersect(hingeGroupBox, armBox) && boxesIntersect(barrelBox, armBox),
      `${side} hinge barrel does not connect to its temple arm`
    );
    assert.ok(
      boxesIntersect(blockBox, barrelBox) || boxesIntersect(rimBox, barrelBox),
      `${side} hinge block and barrel are disconnected`
    );

    // Lens sits inside the rim's outer bounds and is centred on the opening.
    assert.ok(
      lensBox.min.x >= rimBox.min.x - 1e-6 &&
        lensBox.max.x <= rimBox.max.x + 1e-6 &&
        lensBox.min.y >= rimBox.min.y - 1e-6 &&
        lensBox.max.y <= rimBox.max.y + 1e-6,
      `${side} lens is not contained within its rim`
    );
    // Lens and rim meshes share the exact same opening origin (asymmetric
    // contours like aviator/cat-eye have offset bounding-box centres).
    const lensOrigin = lenses[side].getWorldPosition(new THREE.Vector3());
    const rimOrigin = rims[side].getWorldPosition(new THREE.Vector3());
    assert.ok(
      lensOrigin.distanceTo(rimOrigin) < 1e-6,
      `${side} lens is not aligned with its rim opening`
    );
  }

  // Both rims meet the same bridge.
  assert.ok(boxesIntersect(rimBoxes[0], bridgeBox) && boxesIntersect(rimBoxes[1], bridgeBox));

  // Left/right front frames are mirror-symmetric about X = 0.
  const leftRim = worldBox(rims.Left);
  const rightRim = worldBox(rims.Right);
  assert.ok(Math.abs(leftRim.min.x + rightRim.max.x) < 1e-3, 'front frame is not symmetric in X');
}

describe('procedural glasses generator: geometry for all six shapes', () => {
  for (const shape of GLASSES_FRAME_SHAPES) {
    it(`builds a connected, valid ${shape} frame`, () => {
      const model = buildGlassesModel({ frameShape: shape });
      const { rims, lenses, bridge, hinges, temples } = model.parts;
      const defaults = GLASSES_SHAPE_DEFAULTS[shape];

      assert.equal(model.group.name, 'LumenGlasses');
      assert.equal(model.group.userData.glassesConfig.frameShape, shape);
      assert.equal(model.config.frameShape, shape);

      // Full part inventory and naming.
      const names = new Set<string>();
      model.group.traverse((obj) => {
        if (obj.name) names.add(obj.name);
      });
      for (const side of SIDES) {
        assert.ok(names.has(`Rim_${side}`));
        assert.ok(names.has(`Lens_${side}`));
        assert.ok(names.has(`Hinge_${side}`));
        assert.ok(names.has(`HingeBlock_${side}`));
        assert.ok(names.has(`HingeBarrel_${side}`));
        assert.ok(names.has(`Temple_${side}`));
        assert.ok(names.has(`TempleArm_${side}`));
        assertFiniteGeometry(rims[side]);
        assertFiniteGeometry(lenses[side]);
        assertFiniteGeometry(hinges[side].block);
        assertFiniteGeometry(hinges[side].barrel);
        assertFiniteGeometry(temples[side].arm);
      }
      assertFiniteGeometry(bridge);

      // Real rim wall with an actual lens opening: the centre of each lens
      // opening must be clear of rim geometry, while the rim wall must be hit.
      for (const side of SIDES) {
        const sign = side === 'Right' ? 1 : -1;
        const centerX = sign * model.resolved.lensCenterXMm;
        assert.equal(
          raycastFromFront(rims[side], centerX, 0).length,
          0,
          `${side} rim is solid across the lens opening`
        );
        const wallX = sign * (model.resolved.lensCenterXMm + defaults.lensWidthMm / 2 + defaults.frameThicknessMm / 2);
        assert.ok(
          raycastFromFront(rims[side], wallX, 0).length > 0,
          `${side} rim wall is missing`
        );
        assert.ok(
          raycastFromFront(lenses[side], centerX, 0).length > 0,
          `${side} lens surface is missing`
        );
      }

      // Rendered geometry is substantial (not placeholder boxes) and the
      // rim/lens surfaces have real triangles.
      for (const side of SIDES) {
        assert.ok(triangleCount(rims[side]) > 500, `${side} rim geometry is too coarse`);
        assert.ok(triangleCount(lenses[side]) >= 60, `${side} lens geometry is too coarse`);
        assert.ok(triangleCount(temples[side].arm) > 150);
      }
      assert.ok(triangleCount(bridge) > 200);

      // Connected components: rims <-> bridge, rims <-> hinges <-> temples.
      assertConnectedAssembly(model);

      // Dimensions match the requested frame in each part's local optical frame
      // (world AABBs include the 6.5° pantoscopic tilt and 4° face-form wrap).
      const localBox = (mesh: THREE.Mesh) => {
        mesh.geometry.computeBoundingBox();
        return mesh.geometry.boundingBox!.clone();
      };
      const rightRimBox = localBox(rims.Right);
      const rimDepth = model.resolved.rimDepthMm;
      const bevel = model.resolved.rimBevelMm;
      const expectedRimWidth = defaults.lensWidthMm + 2 * (defaults.frameThicknessMm + bevel);
      const expectedRimHeight = defaults.lensHeightMm + 2 * (defaults.frameThicknessMm + bevel);
      // Variable acetate brow sculpting can add up to ~0.45mm at the upper-outer shoulder.
      const rimTol = model.config.frameFinish === 'metal' ? 0.15 : 0.75;
      assert.ok(Math.abs(rightRimBox.max.x - rightRimBox.min.x - expectedRimWidth) < rimTol);
      assert.ok(Math.abs(rightRimBox.max.y - rightRimBox.min.y - expectedRimHeight) < rimTol);
      assert.ok(Math.abs(rightRimBox.max.z - rightRimBox.min.z - rimDepth) < 0.05);

      const lensBox = localBox(lenses.Right);
      assert.ok(Math.abs(lensBox.max.x - lensBox.min.x - defaults.lensWidthMm) < 0.05);
      assert.ok(Math.abs(lensBox.max.y - lensBox.min.y - defaults.lensHeightMm) < 0.05);
      // The lens opening is centred on the lens mesh origin.
      const lensBoxCenter = lensBox.getCenter(new THREE.Vector3());
      assert.ok(Math.abs(lensBoxCenter.x) < 0.05);
      assert.ok(Math.abs(lensBoxCenter.y) < 0.05);

      // Front width spans outer rim edge to outer rim edge (plus bevel and wrap cosine).
      const rightRimOuter = worldBox(rims.Right);
      const leftRimOuter = worldBox(rims.Left);
      const frontWidth = rightRimOuter.max.x - leftRimOuter.min.x;
      const naturalWidth = naturalFrontWidthMm(defaults);
      assert.equal(model.resolved.frameWidthMm, naturalWidth);
      assert.ok(Math.abs(frontWidth - (naturalWidth + 2 * bevel)) < 1.5);

      const overallBox = worldBox(model.group);
      // Temples extend backwards from the front plane; pantoscopic tilt projects top rim slightly forward.
      assert.ok(overallBox.min.z < -defaults.templeLengthMm * 0.95);
      const tiltFrontAllowance =
        (defaults.lensHeightMm / 2 + defaults.frameThicknessMm) * Math.sin(THREE.MathUtils.degToRad(8));
      const wrapFrontAllowance =
        (defaults.lensWidthMm / 2 + defaults.frameThicknessMm) * Math.sin(THREE.MathUtils.degToRad(6));
      assert.ok(overallBox.max.z <= rimDepth / 2 + tiltFrontAllowance + wrapFrontAllowance + 1.0);

      // Pantoscopic tilt (6-8°) and subtle horizontal face-form wrap (4-6°).
      const frontFrame = model.group.getObjectByName('FrontFrame')!;
      const tiltDeg = THREE.MathUtils.radToDeg(frontFrame.rotation.x);
      assert.ok(tiltDeg >= 6 && tiltDeg <= 8, `expected 6-8° pantoscopic tilt, got ${tiltDeg}`);
      const wrapDeg = THREE.MathUtils.radToDeg(rims.Right.rotation.y);
      assert.ok(wrapDeg >= 3.5 && wrapDeg <= 6.5, `expected 4-6° front wrap, got ${wrapDeg}`);

      // Every vertex normal must be finite and unit-length (zero GLTFExporter warnings).
      model.group.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const n = (obj as THREE.Mesh).geometry.getAttribute('normal');
        assert.ok(n && n.count > 0, `${obj.name} missing normals`);
        for (let i = 0; i < n.count; i += 1) {
          const len = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
          assert.ok(Math.abs(len - 1) < 1e-3, `${obj.name} non-unit normal length ${len}`);
        }
      });

      model.dispose();
    });
  }

  it('produces six visually distinct lens contours with shape-specific features', () => {
    const signatures = new Set(
      GLASSES_FRAME_SHAPES.map((shape) =>
        unitLensContour(shape)
          .slice(0, 8)
          .map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)
          .join('|')
      )
    );
    assert.equal(signatures.size, GLASSES_FRAME_SHAPES.length);

    for (const shape of GLASSES_FRAME_SHAPES) {
      const contour = unitLensContour(shape);
      assert.ok(contour.length >= 48);
      for (const p of contour) {
        assert.ok(p.x >= -1.0001 && p.x <= 1.0001);
        assert.ok(p.y >= -1.0001 && p.y <= 1.0001);
      }
      // Counter-clockwise winding.
      let area = 0;
      for (let i = 0; i < contour.length; i += 1) {
        const a = contour[i];
        const b = contour[(i + 1) % contour.length];
        area += a.x * b.y - b.x * a.y;
      }
      assert.ok(area > 0, `${shape} contour is not counter-clockwise`);
    }

    // Cat-eye: the outer (+X) brow is lifted higher than the inner (-X) brow.
    const catEye = unitLensContour('cat-eye');
    const maxYAt = (points: typeof catEye, predicate: (p: (typeof catEye)[number]) => boolean) =>
      Math.max(...points.filter(predicate).map((p) => p.y));
    assert.ok(maxYAt(catEye, (p) => p.x > 0.55) > maxYAt(catEye, (p) => p.x < -0.55) + 0.08);

    // Aviator: teardrop narrows toward the bottom.
    const aviator = unitLensContour('aviator');
    const maxAbsXAtY = (points: typeof aviator, y: number) => {
      const near = points.filter((p) => Math.abs(p.y - y) < 0.15);
      return Math.max(...near.map((p) => Math.abs(p.x)));
    };
    assert.ok(maxAbsXAtY(aviator, 0.5) > maxAbsXAtY(aviator, -0.5) * 1.08);

    // Square is boxier than round: more contour points sit near the corners.
    const cornerScore = (points: typeof catEye) =>
      points.filter((p) => Math.abs(p.x) > 0.8 && Math.abs(p.y) > 0.8).length;
    assert.ok(cornerScore(unitLensContour('square')) > cornerScore(unitLensContour('round')));
  });
});

describe('procedural glasses generator: configuration, materials and dimensions', () => {
  it('validates configuration and throws RangeError for bad input', () => {
    assert.throws(() => buildGlassesModel({ frameShape: 'browline' }), RangeError);
    assert.throws(() => buildGlassesModel({ frameShape: 'geometric' }), RangeError);
    assert.throws(() => buildGlassesModel({ frameColor: 'teal' }), RangeError);
    assert.throws(() => buildGlassesModel({ lensTint: '#12' }), RangeError);
    assert.throws(() => buildGlassesModel({ frameFinish: 'chrome' as never }), RangeError);
    assert.throws(
      () => buildGlassesModel({ lensWidthMm: GLASSES_CONFIG_LIMITS.lensWidthMm.max + 1 }),
      RangeError
    );
    assert.throws(() => buildGlassesModel({ lensTransparency: 1.5 }), RangeError);
    assert.throws(() => buildGlassesModel({ frameThicknessMm: 0 }), RangeError);
    assert.throws(() => buildGlassesModel({ frameWidthMm: 300 }), RangeError);
    // Inconsistent overall width relative to lens/bridge/thickness.
    assert.throws(() => buildGlassesModel({ frameShape: 'round', frameWidthMm: 190 }), RangeError);

    // Shorthand hex colours are expanded.
    const resolved = resolveGlassesConfig({ frameColor: '#abc', lensTint: '0AF' });
    assert.equal(resolved.frameColor, '#aabbcc');
    assert.equal(resolved.lensTint, '#00aaff');
  });

  it('derives shape defaults and applies frame-width scaling without disconnecting parts', () => {
    for (const shape of GLASSES_FRAME_SHAPES) {
      const defaults = GLASSES_SHAPE_DEFAULTS[shape];
      const natural = naturalFrontWidthMm(defaults);
      const requested = Math.round(natural * 1.06 * 10) / 10;
      const model = buildGlassesModel({ frameShape: shape, frameWidthMm: requested });
      assert.ok(Math.abs(model.resolved.frameWidthMm - requested) < 1e-6);
      assert.ok(Math.abs(model.resolved.frameScaleX - requested / natural) < 1e-9);

      const frontWidth =
        worldBox(model.parts.rims.Right).max.x - worldBox(model.parts.rims.Left).min.x;
      const expected =
        requested + 2 * model.resolved.rimBevelMm * model.resolved.frameScaleX;
      assert.ok(Math.abs(frontWidth - expected) < 1.5);
      assertConnectedAssembly(model);
      model.dispose();
    }
  });

  it('honours lens, bridge, temple and thickness parameters', () => {
    const base = buildGlassesModel({ frameShape: 'rectangle' });
    const wider = buildGlassesModel({ frameShape: 'rectangle', lensWidthMm: 56, bridgeWidthMm: 22 });
    const taller = buildGlassesModel({ frameShape: 'rectangle', lensHeightMm: 42 });
    const longer = buildGlassesModel({ frameShape: 'rectangle', templeLengthMm: 160 });
    const thicker = buildGlassesModel({ frameShape: 'rectangle', frameThicknessMm: 6 });

    const widthOf = (m: ReturnType<typeof buildGlassesModel>) => {
      const b = worldBox(m.group);
      return b.max.x - b.min.x;
    };
    const heightOf = (m: ReturnType<typeof buildGlassesModel>) => {
      const b = worldBox(m.parts.rims.Right);
      return b.max.y - b.min.y;
    };
    const depthOf = (m: ReturnType<typeof buildGlassesModel>) => {
      const b = worldBox(m.group);
      return b.max.z - b.min.z;
    };

    // +4mm per lens width x2 lenses, +4mm bridge = ~12mm overall (minor cosine delta from 4° wrap).
    assert.ok(Math.abs(widthOf(wider) - widthOf(base) - 12) < 0.6);
    assert.ok(heightOf(taller) > heightOf(base) + 5.5);
    // Temples wrap inward 1 degree at the hinge, so extra length projects by cos(1 deg).
    const wrap = Math.cos(THREE.MathUtils.degToRad(1));
    assert.ok(Math.abs(depthOf(longer) - depthOf(base) - 15 * wrap) < 0.05);
    assert.ok(heightOf(thicker) > heightOf(base) + 3.5);
    assert.ok(
      worldBox(thicker.parts.rims.Right).max.z - worldBox(thicker.parts.rims.Right).min.z >
        worldBox(base.parts.rims.Right).max.z - worldBox(base.parts.rims.Right).min.z
    );

    for (const m of [base, wider, taller, longer, thicker]) {
      assertConnectedAssembly(m);
      m.dispose();
    }
  });

  it('creates finish-appropriate frame materials and tinted transparent lenses', () => {
    const gloss = buildGlassesModel({ frameFinish: 'gloss', frameColor: '#054A50' });
    const matte = buildGlassesModel({ frameFinish: 'matte', frameColor: '#222222' });
    const metal = buildGlassesModel({ frameFinish: 'metal', frameColor: '#C9C9C9' });

    const frameMat = (m: ReturnType<typeof buildGlassesModel>) =>
      m.parts.rims.Right.material as THREE.MeshPhysicalMaterial;

    assert.equal(frameMat(gloss).color.getHexString(), '054a50');
    assert.equal(frameMat(matte).color.getHexString(), '222222');
    assert.equal(frameMat(metal).color.getHexString(), 'c9c9c9');

    assert.ok(frameMat(matte).roughness > frameMat(gloss).roughness);
    assert.ok(frameMat(gloss).clearcoat > frameMat(matte).clearcoat);
    assert.ok(frameMat(metal).metalness > 0.8);
    assert.ok(frameMat(gloss).metalness < 0.1);

    // All frame components share one frame material and hinges use metal.
    for (const m of [gloss, matte, metal]) {
      assert.equal(m.parts.rims.Left.material, m.parts.rims.Right.material);
      assert.equal(m.parts.bridge.material, m.parts.rims.Right.material);
      assert.equal(m.parts.temples.Left.arm.material, m.parts.rims.Right.material);
      assert.equal(m.parts.temples.Right.arm.material, m.parts.rims.Right.material);
      assert.notEqual(m.parts.hinges.Right.barrel.material, m.parts.rims.Right.material);
      assert.ok((m.parts.hinges.Right.barrel.material as THREE.MeshStandardMaterial).metalness > 0.5);
    }

    const clear = buildGlassesModel({ lensTint: '#884422', lensTransparency: 0.9 });
    const dark = buildGlassesModel({ lensTint: '#884422', lensTransparency: 0.1 });
    const clearLens = clear.parts.lenses.Left.material as THREE.MeshPhysicalMaterial;
    const darkLens = dark.parts.lenses.Left.material as THREE.MeshPhysicalMaterial;
    assert.equal(clearLens.color.getHexString(), '884422');
    assert.equal(clearLens.transparent, true);
    assert.equal(clearLens.depthWrite, false);
    assert.equal(clearLens.side, THREE.DoubleSide);
    assert.ok(darkLens.opacity > clearLens.opacity + 0.3);
    assert.ok(clearLens.opacity >= 0.16 && darkLens.opacity <= 0.88);
    assert.equal(clear.parts.lenses.Left.material, clear.parts.lenses.Right.material);

    for (const m of [gloss, matte, metal, clear, dark]) m.dispose();
  });

  it('builds crystal acetate frames with two-tone metal temples and an ear-tip sleeve', () => {
    const crystal = buildGlassesModel({
      frameShape: 'square',
      frameColor: '#f2f7f8',
      frameFinish: 'gloss',
      frameTransparency: 0.85,
      templeColor: '#c9c4b6',
      templeFinish: 'metal',
      templeTipColor: '#aab3b8',
      templeTipFinish: 'gloss',
      templeTipTransparency: 0.45,
    });
    try {
      const frameMat = crystal.parts.rims.Right.material as THREE.MeshPhysicalMaterial;
      const templeMat = crystal.parts.temples.Right.arm.material as THREE.MeshPhysicalMaterial;
      const tip = crystal.parts.temples.Right.tip;
      assert.ok(tip, 'expected an ear-tip sleeve mesh');
      const tipMat = tip.material as THREE.MeshPhysicalMaterial;

      // Crystal frame is translucent glass-like clearcoat; hinge metal stays opaque.
      assert.equal(frameMat.name, 'Frame_gloss');
      assert.equal(frameMat.transparent, true);
      assert.equal(frameMat.depthWrite, false);
      assert.ok(frameMat.opacity < 0.7 && frameMat.opacity >= 0.34);
      assert.equal(crystal.parts.bridge.material, frameMat);

      // Wire temples and ear tips are distinct, non-transparent-frame materials.
      assert.notEqual(templeMat, frameMat);
      assert.equal(templeMat.name, 'FrameTemple_metal');
      assert.equal(templeMat.metalness, 0.95);
      assert.equal(templeMat.transparent, false);
      assert.equal(tipMat.name, 'FrameTip_gloss');
      assert.equal(tipMat.color.getHexString(), 'aab3b8');
      assert.equal(tipMat.transparent, true);
      assert.equal(tipMat, crystal.parts.temples.Left.tip!.material);
      assert.notEqual(tip, crystal.parts.temples.Left.tip);

      // Sleeve follows the rear wire: starts well behind the hinge and reaches
      // the rear tip, wrapping (wider than) the wire it covers.
      const armBox = worldBox(crystal.parts.temples.Right.arm);
      const tipBox = worldBox(tip);
      assert.ok(tipBox.max.z < armBox.max.z - 8, 'sleeve should start behind the hinge');
      assert.ok(Math.abs(tipBox.min.z - armBox.min.z) < 2.5, 'sleeve should reach the wire tip');
      assert.ok(tipBox.min.y < armBox.min.y, 'sleeve should hang below the wire for ear clearance');
      const tipSize = tipBox.getSize(new THREE.Vector3());
      const armSize = armBox.getSize(new THREE.Vector3());
      assert.ok(tipSize.x > 9 && tipSize.y > armSize.y * 0.9);
      assertConnectedAssembly(crystal);

      // Runtime appearance changes keep the separate materials and update them.
      applyGlassesAppearance(crystal, {
        frameTransparency: 0.1,
        templeTipColor: '#334455',
        templeTipTransparency: 0.9,
      });
      assert.ok(frameMat.opacity > 0.8);
      assert.equal(frameMat.transparent, true);
      assert.equal(tipMat.color.getHexString(), '334455');
      assert.ok(tipMat.opacity < 0.5);
      assert.equal(templeMat.transparent, false);

      applyGlassesAppearance(crystal, { frameTransparency: 0 });
      assert.equal(frameMat.transparent, false);
      assert.equal(frameMat.opacity, 1);
      assert.equal(frameMat.depthWrite, true);
    } finally {
      crystal.dispose();
    }
  });

  it('disposes every shared geometry, material and is idempotent', () => {
    const model = buildGlassesModel();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    model.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
      if (mesh.material) {
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        list.forEach((m) => materials.add(m));
      }
    });

    assert.ok(geometries.size >= 11);
    assert.equal(materials.size, 3); // frame, lens, hinge

    let geometryDisposals = 0;
    let materialDisposals = 0;
    for (const geometry of geometries) {
      const original = geometry.dispose.bind(geometry);
      geometry.dispose = () => {
        geometryDisposals += 1;
        original();
      };
    }
    for (const material of materials) {
      const original = material.dispose.bind(material);
      material.dispose = () => {
        materialDisposals += 1;
        original();
      };
    }

    model.dispose();
    assert.equal(geometryDisposals, geometries.size);
    assert.equal(materialDisposals, materials.size);
    // Safe to call again without throwing.
    assert.doesNotThrow(() => model.dispose());
  });
});
