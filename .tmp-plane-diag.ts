import { readFileSync } from 'node:fs';
import { computeStageProjection, projectLandmarkToStage } from '@/lib/eyewear3d/tryon/landmarks';
import { crossVec3, normalizeVec3, subVec3, dotVec3, type Vec3 } from '@/lib/eyewear3d/tryon/math';
const data = JSON.parse(readFileSync('/private/var/folders/kb/x5178bnj6k3bz8_7pjf8fxlc0000gn/T/opencode/catalogue/diag/landmarks.json', 'utf8'));
const proj = computeStageProjection(480, 720, 744, 780)!;
function planeNormal(pts: Vec3[]): Vec3 {
  const c: Vec3 = [0, 0, 0];
  for (const p of pts) { c[0]+=p[0]; c[1]+=p[1]; c[2]+=p[2]; }
  c[0]/=pts.length; c[1]/=pts.length; c[2]/=pts.length;
  // covariance 3x3
  const m = [[0,0,0],[0,0,0],[0,0,0]];
  for (const p of pts) { const d=[p[0]-c[0],p[1]-c[1],p[2]-c[2]]; for(let i=0;i<3;i++) for(let j=0;j<3;j++) m[i][j]+=d[i]*d[j]; }
  // find eigenvector of smallest eigenvalue via inverse power iteration: solve (M + eps I) x = prev using Cramer
  let v: number[] = [0.1, 0.2, 1];
  const det3 = (a: number[][]) => a[0][0]*(a[1][1]*a[2][2]-a[1][2]*a[2][1]) - a[0][1]*(a[1][0]*a[2][2]-a[1][2]*a[2][0]) + a[0][2]*(a[1][0]*a[2][1]-a[1][1]*a[2][0]);
  for (let it=0; it<200; it++) {
    const tr = m[0][0]+m[1][1]+m[2][2];
    const a = [[m[0][0]+tr*1e-6+1e-9, m[0][1], m[0][2]],[m[1][0], m[1][1]+tr*1e-6+1e-9, m[1][2]],[m[2][0], m[2][1], m[2][2]+tr*1e-6+1e-9]];
    const d = det3(a);
    const nx = det3([[v[0],a[0][1],a[0][2]],[v[1],a[1][1],a[1][2]],[v[2],a[2][1],a[2][2]]])/d;
    const ny = det3([[a[0][0],v[0],a[0][2]],[a[1][0],v[1],a[1][2]],[a[2][0],v[2],a[2][2]]])/d;
    const nz = det3([[a[0][0],a[0][1],v[0]],[a[1][0],a[1][1],v[1]],[a[2][0],a[2][1],v[2]]])/d;
    const l = Math.hypot(nx,ny,nz); v=[nx/l,ny/l,nz/l];
  }
  return [v[0],v[1],v[2]];
}
const sets: Record<string, number[]> = {
  perimeterA: [234,454,127,356,93,323,33,263,132,361,58,288,172,397,136,365,150,379,149,378,176,400,148,377,10,152],
  perimeterB: [234,454,127,356,93,323,33,263,132,361,58,288,172,397,136,365],
  cheeksTemplesEyes: [234,454,127,356,33,263,133,362],
  cheeksSides: [234,454,127,356,93,323,132,361],
};
for (const [id, rec] of Object.entries<any>(data)) {
  const lm = rec.lm.map((p: number[]) => ({ x: p[0], y: p[1], z: p[2] }));
  const P = (i: number) => projectLandmarkToStage(lm[i], proj);
  console.log(`\n== ${id}`);
  for (const [name, idxs] of Object.entries(sets)) {
    const n = planeNormal(idxs.map(P));
    if (n[2] < 0) { n[0]=-n[0]; n[1]=-n[1]; n[2]=-n[2]; }
    const yaw = Math.atan2(n[0], n[2]) * 180/Math.PI;
    const pitch = -Math.asin(Math.max(-1, Math.min(1, n[1]))) * 180/Math.PI;
    console.log(name.padEnd(20), 'normal', n.map(x=>+x.toFixed(3)), 'yaw', yaw.toFixed(1), 'pitch', pitch.toFixed(1));
  }
}
