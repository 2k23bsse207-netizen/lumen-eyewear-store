export type VtoErrorCode =
  | 'insecure-context'
  | 'unsupported'
  | 'permission-denied'
  | 'no-camera'
  | 'camera-busy'
  | 'camera-failed'
  | 'camera-interrupted'
  | 'webgl-unavailable'
  | 'tracking-init-failed'
  | 'tracking-failed';

export interface VtoErrorInfo {
  code: VtoErrorCode;
  title: string;
  message: string;
  canRetry: boolean;
}

const VTO_ERRORS: Record<VtoErrorCode, VtoErrorInfo> = {
  'insecure-context': {
    code: 'insecure-context',
    title: 'Secure connection required',
    message:
      'Camera try-on only works on a secure (HTTPS) connection. Open this page securely and try again.',
    canRetry: false,
  },
  unsupported: {
    code: 'unsupported',
    title: 'Browser not supported',
    message:
      'This browser can’t access the camera for try-on. Try the latest Chrome, Safari, Edge or Firefox.',
    canRetry: false,
  },
  'permission-denied': {
    code: 'permission-denied',
    title: 'Camera access is blocked',
    message:
      'Allow camera access for this site in your browser settings (look for the camera or lock icon in the address bar), then try again.',
    canRetry: true,
  },
  'no-camera': {
    code: 'no-camera',
    title: 'No camera found',
    message:
      'We couldn’t find a front-facing camera on this device. Connect a camera and try again.',
    canRetry: true,
  },
  'camera-busy': {
    code: 'camera-busy',
    title: 'Camera is in use',
    message:
      'Another app or browser tab is using your camera. Close it and try again.',
    canRetry: true,
  },
  'camera-failed': {
    code: 'camera-failed',
    title: 'Camera couldn’t start',
    message:
      'Something went wrong while starting your camera. Please try again.',
    canRetry: true,
  },
  'camera-interrupted': {
    code: 'camera-interrupted',
    title: 'Camera disconnected',
    message:
      'Your camera stopped unexpectedly. Reconnect it and try again.',
    canRetry: true,
  },
  'webgl-unavailable': {
    code: 'webgl-unavailable',
    title: '3D preview unavailable',
    message:
      'Your browser couldn’t start WebGL, which is needed to render the frames. Try enabling hardware acceleration or opening a different browser.',
    canRetry: false,
  },
  'tracking-init-failed': {
    code: 'tracking-init-failed',
    title: 'Try-on couldn’t start',
    message:
      'The on-device face tracker didn’t load. Check your connection and try again — your camera images stay on this device.',
    canRetry: true,
  },
  'tracking-failed': {
    code: 'tracking-failed',
    title: 'Face tracking stopped',
    message:
      'Live tracking stopped unexpectedly. Your camera has been turned off — try again to restart it.',
    canRetry: true,
  },
};

export function getVtoError(code: VtoErrorCode): VtoErrorInfo {
  return VTO_ERRORS[code];
}

export function getVtoErrorForException(error: unknown): VtoErrorInfo {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name ?? '')
      : '';
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';
  const code = `${name} ${message}`.toLowerCase();

  if (name === 'NotSupportedError') {
    return VTO_ERRORS.unsupported;
  }
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError' ||
    /permission|denied|not allowed|blocked by/.test(code)
  ) {
    return VTO_ERRORS['permission-denied'];
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return VTO_ERRORS['no-camera'];
  }
  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    /could not start video source|device in use|in use/.test(code)
  ) {
    return VTO_ERRORS['camera-busy'];
  }
  return VTO_ERRORS['camera-failed'];
}

export interface VtoSupportEnvironment {
  isSecureContext: boolean;
  hasMediaDevices: boolean;
  hasGetUserMedia: boolean;
}

/**
 * Checks requirements before asking for camera permission. WebGL is verified
 * separately when the overlay renderer is created.
 */
export function checkVtoSupport(env: VtoSupportEnvironment): VtoErrorInfo | null {
  if (!env.isSecureContext) return VTO_ERRORS['insecure-context'];
  if (!env.hasMediaDevices || !env.hasGetUserMedia) return VTO_ERRORS.unsupported;
  return null;
}
