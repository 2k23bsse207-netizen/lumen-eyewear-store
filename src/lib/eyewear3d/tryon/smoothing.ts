import {
  angleBetweenQuats,
  normalizeQuat,
  slerpQuat,
  type Quat,
  type Vec3,
} from '@/lib/eyewear3d/tryon/math';

export interface OneEuroOptions {
  minCutoff?: number;
  beta?: number;
  dCutoff?: number;
}

/**
 * One Euro filter (Casiez et al.): heavy smoothing when still, quickly opens
 * up as speed increases so fast head movement is not visibly delayed.
 */
export class OneEuroFilter {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private lastValue: number | null = null;
  private lastTime = 0;
  private derivative = 0;

  constructor(options: OneEuroOptions = {}) {
    this.minCutoff = options.minCutoff ?? 1.7;
    this.beta = options.beta ?? 0.006;
    this.dCutoff = options.dCutoff ?? 1;
  }

  reset(): void {
    this.lastValue = null;
    this.lastTime = 0;
    this.derivative = 0;
  }

  filter(value: number, timestampMs: number): number {
    if (!Number.isFinite(value)) return this.lastValue ?? 0;
    if (this.lastValue === null) {
      this.lastValue = value;
      this.lastTime = timestampMs;
      this.derivative = 0;
      return value;
    }
    const dt = (timestampMs - this.lastTime) / 1000;
    if (!(dt > 0)) return this.lastValue;
    if (dt > 0.25) {
      this.lastValue = value;
      this.lastTime = timestampMs;
      this.derivative = 0;
      return value;
    }
    const rawDerivative = (value - this.lastValue) / dt;
    const alphaDerivative = smoothingFactor(dt, this.dCutoff);
    this.derivative =
      alphaDerivative * rawDerivative +
      (1 - alphaDerivative) * this.derivative;
    const cutoff = this.minCutoff + this.beta * Math.abs(this.derivative);
    const alpha = smoothingFactor(dt, cutoff);
    this.lastValue = alpha * value + (1 - alpha) * this.lastValue;
    this.lastTime = timestampMs;
    return this.lastValue;
  }
}

function smoothingFactor(dtSeconds: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * dtSeconds;
  return r / (1 + r);
}

export interface PoseTarget {
  position: Vec3;
  quaternion: Quat;
  scale: number;
}

export interface SmoothedPose {
  position: Vec3;
  quaternion: Quat;
  scale: number;
}

export interface PoseSmootherOptions {
  position?: OneEuroOptions;
  scale?: OneEuroOptions;
  rotation?: { minCutoff?: number; beta?: number };
}

/**
 * Filters face anchor, face width and orientation. First sample and samples
 * after a >250ms gap snap so the glasses never fly across the screen when a
 * face re-enters; otherwise position/scale use One Euro and rotation uses an
 * adaptive shortest-path slerp.
 */
export class PoseSmoother {
  private readonly positionFilters: [OneEuroFilter, OneEuroFilter, OneEuroFilter];
  private readonly scaleFilter: OneEuroFilter;
  private readonly rotationMinCutoff: number;
  private readonly rotationBeta: number;
  private currentQuaternion: Quat | null = null;
  private previousTargetQuaternion: Quat | null = null;
  private lastTime: number | null = null;

  constructor(options: PoseSmootherOptions = {}) {
    const position = options.position ?? {};
    this.positionFilters = [
      new OneEuroFilter({ minCutoff: 1.7, beta: 0.006, ...position }),
      new OneEuroFilter({ minCutoff: 1.7, beta: 0.006, ...position }),
      new OneEuroFilter({ minCutoff: 1.7, beta: 0.006, ...position }),
    ];
    this.scaleFilter = new OneEuroFilter({
      minCutoff: 1.3,
      beta: 0.03,
      ...(options.scale ?? {}),
    });
    this.rotationMinCutoff = options.rotation?.minCutoff ?? 1.4;
    this.rotationBeta = options.rotation?.beta ?? 0.35;
  }

  reset(): void {
    this.positionFilters.forEach((filter) => filter.reset());
    this.scaleFilter.reset();
    this.currentQuaternion = null;
    this.previousTargetQuaternion = null;
    this.lastTime = null;
  }

  update(target: PoseTarget, timestampMs: number): SmoothedPose {
    const quaternion = normalizeQuat(target.quaternion);
    const scale = Number.isFinite(target.scale) ? target.scale : 0;
    const position: Vec3 = [
      Number.isFinite(target.position[0]) ? target.position[0] : 0,
      Number.isFinite(target.position[1]) ? target.position[1] : 0,
      Number.isFinite(target.position[2]) ? target.position[2] : 0,
    ];

    if (
      this.lastTime === null ||
      this.currentQuaternion === null ||
      this.previousTargetQuaternion === null ||
      timestampMs - this.lastTime > 250 ||
      timestampMs < this.lastTime
    ) {
      const snapped: SmoothedPose = {
        position,
        quaternion,
        scale,
      };
      this.lastTime = timestampMs;
      this.currentQuaternion = quaternion;
      this.previousTargetQuaternion = quaternion;
      this.positionFilters[0].filter(position[0], timestampMs);
      this.positionFilters[1].filter(position[1], timestampMs);
      this.positionFilters[2].filter(position[2], timestampMs);
      this.scaleFilter.filter(scale, timestampMs);
      return snapped;
    }

    const dtSeconds = Math.min(0.25, Math.max(0.001, (timestampMs - this.lastTime) / 1000));
    const filteredPosition: Vec3 = [
      this.positionFilters[0].filter(position[0], timestampMs),
      this.positionFilters[1].filter(position[1], timestampMs),
      this.positionFilters[2].filter(position[2], timestampMs),
    ];
    const filteredScale = this.scaleFilter.filter(scale, timestampMs);

    const angularDelta = angleBetweenQuats(
      this.previousTargetQuaternion,
      quaternion
    );
    const angularSpeed = angularDelta / dtSeconds;
    const cutoff = this.rotationMinCutoff + this.rotationBeta * angularSpeed;
    const alpha = Math.min(
      1,
      Math.max(0.02, 1 - Math.exp(-2 * Math.PI * cutoff * dtSeconds))
    );
    this.currentQuaternion = slerpQuat(this.currentQuaternion, quaternion, alpha);
    this.previousTargetQuaternion = quaternion;
    this.lastTime = timestampMs;

    return {
      position: filteredPosition,
      quaternion: this.currentQuaternion,
      scale: filteredScale,
    };
  }
}
