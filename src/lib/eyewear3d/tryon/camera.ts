export const FRONT_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: 'user' },
    width: { ideal: 1280 },
    height: { ideal: 720 },
  },
};

export const FALLBACK_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: true,
};

export interface CameraMediaDevicesLike {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
}

function abortError(): Error {
  const error = new Error('The camera start was cancelled.');
  error.name = 'AbortError';
  return error;
}

export function stopMediaStream(
  stream: Pick<MediaStream, 'getTracks'> | null | undefined
): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Stop every remaining track even if one throws.
    }
  }
}

/**
 * Requests a front-facing camera. Falls back to a minimal video request when
 * the preferred resolution/facing constraint is unsupported. If `signal`
 * aborts while permission/startup is pending, an acquired stream is stopped
 * immediately and the promise rejects with AbortError.
 */
export async function startFrontCamera(
  mediaDevices: CameraMediaDevicesLike | null | undefined,
  signal?: AbortSignal,
  constraints: MediaStreamConstraints = FRONT_CAMERA_CONSTRAINTS
): Promise<MediaStream> {
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
    const error = new Error('Camera access is not available in this browser.');
    error.name = 'NotSupportedError';
    throw error;
  }
  if (signal?.aborted) throw abortError();

  let firstError: unknown;
  try {
    const stream = await mediaDevices.getUserMedia(constraints);
    if (signal?.aborted) {
      stopMediaStream(stream);
      throw abortError();
    }
    return stream;
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw abortError();
    }
    firstError = error;
  }

  const name =
    firstError && typeof firstError === 'object' && 'name' in firstError
      ? String((firstError as { name?: unknown }).name)
      : '';
  if (name !== 'OverconstrainedError' && name !== 'TypeError') {
    throw firstError;
  }

  const fallback = await mediaDevices.getUserMedia(FALLBACK_CAMERA_CONSTRAINTS);
  if (signal?.aborted) {
    stopMediaStream(fallback);
    throw abortError();
  }
  return fallback;
}

export interface CameraSessionOptions {
  mediaDevices?: CameraMediaDevicesLike | null;
  /** Fired when a live camera track ends externally (unplugged / revoked). */
  onInterrupted?: () => void;
}

/**
 * Owns one camera stream and guarantees every track is stopped on stop(),
 * on interruption, or when an in-flight start resolves after stop().
 */
export class CameraSession {
  private readonly mediaDevices: CameraMediaDevicesLike | null | undefined;
  private readonly onInterrupted?: () => void;
  private stream: MediaStream | null = null;
  private generation = 0;
  private active = false;

  constructor(options: CameraSessionOptions = {}) {
    this.mediaDevices =
      options.mediaDevices ??
      (typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined);
    this.onInterrupted = options.onInterrupted;
  }

  get isActive(): boolean {
    return this.active;
  }

  get currentStream(): MediaStream | null {
    return this.stream;
  }

  private readonly handleTrackEnded = () => {
    if (!this.active) return;
    this.stop();
    this.onInterrupted?.();
  };

  async start(): Promise<MediaStream> {
    this.stop();
    const generation = ++this.generation;
    this.active = true;

    let stream: MediaStream;
    try {
      stream = await startFrontCamera(this.mediaDevices);
    } catch (error) {
      if (generation === this.generation) this.active = false;
      throw error;
    }
    if (generation !== this.generation) {
      stopMediaStream(stream);
      throw abortError();
    }

    this.stream = stream;
    for (const track of stream.getTracks()) {
      track.addEventListener?.('ended', this.handleTrackEnded);
    }
    return stream;
  }

  stop(): void {
    this.generation += 1;
    this.active = false;
    const stream = this.stream;
    this.stream = null;
    if (!stream) return;
    for (const track of stream.getTracks()) {
      track.removeEventListener?.('ended', this.handleTrackEnded);
    }
    stopMediaStream(stream);
  }
}

interface VideoReadyTarget {
  readyState: number;
  videoWidth: number;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

/** Waits until video metadata and dimensions are available to the tracker. */
export function waitForVideoReady(
  video: VideoReadyTarget,
  signal?: AbortSignal,
  timeoutMs = 10_000
): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0) return Promise.resolve();

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      video.removeEventListener('loadedmetadata', check);
      video.removeEventListener('loadeddata', check);
      video.removeEventListener('canplay', check);
      signal?.removeEventListener('abort', onAbort);
      if (timer !== null) clearTimeout(timer);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onAbort = () => {
      const error = new Error('The video start was cancelled.');
      error.name = 'AbortError';
      fail(error);
    };
    const check = () => {
      if (video.readyState >= 2 && video.videoWidth > 0) finish();
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    video.addEventListener('loadedmetadata', check);
    video.addEventListener('loadeddata', check);
    video.addEventListener('canplay', check);
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      const error = new Error('The camera stream did not start in time.');
      error.name = 'CameraTimeoutError';
      fail(error);
    }, timeoutMs);
  });
}
