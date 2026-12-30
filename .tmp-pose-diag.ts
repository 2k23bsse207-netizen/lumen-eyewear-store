import { readFileSync } from 'node:fs';
import { computeStageProjection, projectLandmarkToStage, computeFaceFrame, FACE_LANDMARK_INDEX } from '@/lib/eyewear3d/tryon/landmarks';
import { computeGlassesPose } from '@/lib/eyewear3d/tryon/fitting';
import { quatRotateVec, addVec3, scaleVec3 } from '@/lib/eyewear3d/tryon/math';

const data = JSON.parse(readFileSync('/private/var/folders/kb/x5178bnj6k3bz8_7pjf8fxlc0000gn/T/opencode/catalogue/diag/landmarks.json', 'utf8'));
const stageW = 744, stageH = 780;
for (const [id, rec] of Object.entries<any>(data)) {
  const proj = computeStageProjection(480, 720, stageW, stageH)!;
  const lmo = rec.lm.map((p: number[]) => ({ x: p[0], y: p[1], z: p[2] }));
  const face = computeFaceFrame(lmo, proj)!;
  const q = face.quaternion;
  // euler-ish: project local axes
  const X = quatRotateVec(q, [1, 0, 0]);
  const Y = quatRotateVec(q, [0, 1, 0]);
  const Z = quatRotateVec(q, [0, 0, 1]);
  const yaw = Math.atan2(X[2], X[0]) * 180 / Math.PI;
  const pitch = Math.asin(-Z[1]) * 180 / Math.PI; // + means face tilts down/up?
  const roll = Math.atan2(X[1], X[0]) * 180 / Math.PI;
  const rollY = Math.atan2(Y[0], Y[1]) * 180 / Math.PI;
  const pose = computeGlassesPose({ anchor: face.anchor, quaternion: q, faceWidthPx: face.faceWidthPx }, { frameWidthMm: 144, bboxWidthUnits: 150 }, null)!;
  const P = (local: [number, number, number]) => addVec3(pose.position, scaleVec3(quatRotateVec(pose.quaternion, local), pose.scale));
  const hingeR = P([72, 7, -3]);
  const hingeL = P([-72, 7, -3]);
  const tipR = P([60, -9, -148]);
  const tipL = P([-60, -9, -148]);
  const frontBottom = P([0, -21.5, 0]);
  const frontTop = P([0, 21.5, 0]);
  // landmark stage positions
  const L = (i: number) => projectLandmarkToStage(lmo[i], proj);
  const earR = L(234), earL = L(454);
  console.log(`\n== face ${id} (${rec.w}x${rec.h})`);
  console.log('faceWidthPx', face.faceWidthPx.toFixed(1), 'eyeDistPx', face.eyeDistancePx.toFixed(1), 'coverage', face.coverage.toFixed(2), 'anchor', face.anchor.map(v => v.toFixed(1)));
  console.log('euler yaw(Xz)', yaw.toFixed(1), 'pitch(Zy)', pitch.toFixed(1), 'roll(Xy)', roll.toFixed(1), 'rollY', rollY.toFixed(1));
  console.log('axes X', X.map(v => +v.toFixed(2)), 'Y', Y.map(v => +v.toFixed(2)), 'Z', Z.map(v => +v.toFixed(2)));
  console.log('pose scale px/mm', (pose.scale * 150 / 144).toFixed(2), 'rendered frame width px (front)', (144 * pose.scale).toFixed(1), 'bbox width px', (150 * pose.scale).toFixed(1));
  console.log('landmarks stage: cheekR(234)', earR.map(v => +v.toFixed(0)), 'cheekL(454)', earL.map(v => +v.toFixed(0)), '127', L(127).map(v => +v.toFixed(0)), '356', L(356).map(v => +v.toFixed(0)), '93', L(93).map(v => +v.toFixed(0)), '323', L(323).map(v => +v.toFixed(0)));
  console.log('glasses stage: hingeR', hingeR.map(v => +v.toFixed(0)), 'hingeL', hingeL.map(v => +v.toFixed(0)), 'tipR', tipR.map(v => +v.toFixed(0)), 'tipL', tipL.map(v => +v.toFixed(0)), 'top', frontTop.map(v => +v.toFixed(0)), 'bottom', frontBottom.map(v => +v.toFixed(0)));
  console.log('landmark z samples: cheek234', lmo[234].z.toFixed(3), '454', lmo[454].z.toFixed(3), 'forehead10', lmo[10].z.toFixed(3), 'chin152', lmo[152].z.toFixed(3), 'iris468', lmo[468].z.toFixed(3), 'nose1', lmo[1].z.toFixed(3), 'ear127', lmo[127].z.toFixed(3), '356', lmo[356].z.toFixed(3));
}
