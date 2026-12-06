import type { Card } from './model';

export type ScanError = 'cameraUnavailable' | 'cameraDenied' | 'scanFailed' | 'cameraPaused';

export function startScanner(
  video: HTMLVideoElement,
  onResult: (barcode: NonNullable<Card['barcode']>) => void,
  onError: (error: ScanError) => void,
  getZoom: () => number = () => 2,
): () => void {
  let stopped = false;
  let stream: MediaStream | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibility);
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };
  const fail = (error: ScanError) => {
    if (stopped) return;
    stop();
    onError(error);
  };
  const visibility = () => { if (document.hidden) fail('cameraPaused'); };
  document.addEventListener('visibilitychange', visibility);
  void (async () => {
    if (document.hidden) { fail('cameraPaused'); return; }
    if (!navigator.mediaDevices?.getUserMedia) { fail('cameraUnavailable'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (stopped) { stop(); return; }
      stream.getVideoTracks().forEach((track) => track.addEventListener('ended', () => fail('cameraUnavailable')));
      video.srcObject = stream;
      await video.play();
      const { createDecoder } = await import('./decoder');
      if (stopped) return;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) { fail('scanFailed'); return; }
      const decode = createDecoder();
      const scan = () => {
        if (stopped) return;
        try {
          if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
            const aspect = video.clientWidth && video.clientHeight
              ? video.clientWidth / video.clientHeight : video.videoWidth / video.videoHeight;
            const zoom = getZoom();
            // Match the preview's centered object-fit: cover and zoom before resizing.
            const width = Math.min(video.videoWidth, video.videoHeight * aspect) / zoom;
            const height = Math.min(video.videoHeight, video.videoWidth / aspect) / zoom;
            const scale = Math.min(1, 1280 / Math.max(width, height));
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            context.drawImage(video, (video.videoWidth - width) / 2, (video.videoHeight - height) / 2,
              width, height, 0, 0, canvas.width, canvas.height);
            const result = decode(context.getImageData(0, 0, canvas.width, canvas.height));
            if (result) { stop(); onResult(result); return; }
          }
        } catch { fail('scanFailed'); return; }
        timer = setTimeout(scan, 250);
      };
      scan();
    } catch (error) {
      fail(error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
        ? 'cameraDenied' : error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'NotReadableError')
          ? 'cameraUnavailable' : 'scanFailed');
    }
  })();
  return stop;
}
