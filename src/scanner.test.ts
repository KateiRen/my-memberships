import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { startScanner } from './scanner';
import { createDecoder } from './decoder';

vi.mock('./decoder', () => ({ createDecoder: vi.fn() }));

beforeEach(() => {
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('HTMLVideoElement', class {
    srcObject = null;
    play = vi.fn(() => new Promise<void>(() => {}));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test('reports denied permission and requests only a rear-facing video stream', async () => {
  const getUserMedia = vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  const onError = vi.fn();
  startScanner(new HTMLVideoElement(), vi.fn(), onError);
  await vi.waitFor(() => expect(onError).toHaveBeenCalledWith('cameraDenied'));
  expect(getUserMedia).toHaveBeenCalledWith({
    audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
});

test('releases a stream that arrives after cancellation without reporting a result', async () => {
  let resolve!: (stream: MediaStream) => void;
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise<MediaStream>((done) => { resolve = done; }) } });
  const stop = vi.fn();
  vi.stubGlobal('MediaStream', class { getTracks() { return [{ stop }]; } });
  const onError = vi.fn();
  const onResult = vi.fn();
  const cancel = startScanner(new HTMLVideoElement(), onResult, onError);
  cancel();
  resolve(new MediaStream());
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
  expect(onError).not.toHaveBeenCalled();
  expect(onResult).not.toHaveBeenCalled();
});

test('hiding the app releases capture and reports that scanning paused', async () => {
  const stop = vi.fn();
  const track = Object.assign(new EventTarget(), { stop });
  vi.stubGlobal('MediaStream', class {
    getTracks() { return [track]; }
    getVideoTracks() { return [track]; }
  });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => new MediaStream() } });
  const video = new HTMLVideoElement();
  const onError = vi.fn();
  startScanner(video, vi.fn(), onError);
  await vi.waitFor(() => expect(video.srcObject).not.toBeNull());
  Object.defineProperty(document, 'hidden', { value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(stop).toHaveBeenCalledOnce();
  expect(video.srcObject).toBeNull();
  expect(onError).toHaveBeenCalledWith('cameraPaused');
});

test.each([
  { source: [1920, 1080], preview: [400, 300], zoom: 2, crop: [600, 270, 720, 540], output: [720, 540] },
  { source: [1080, 1920], preview: [400, 300], zoom: 3, crop: [360, 825, 360, 270], output: [360, 270] },
  { source: [3840, 2160], preview: [400, 300], zoom: 1, crop: [480, 0, 2880, 2160], output: [1280, 960] },
])('decodes the visible centered crop at $zoom× without unnecessary upscaling', async ({ source, preview, zoom, crop, output }) => {
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({
    getTracks: () => [track], getVideoTracks: () => [track],
  }) } });
  const image = { data: new Uint8ClampedArray(), width: output[0], height: output[1] };
  const context = { drawImage: vi.fn(), getImageData: vi.fn(() => image) };
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => context) };
  Object.assign(document, { createElement: vi.fn(() => canvas) });
  const video = Object.assign(new HTMLVideoElement(), {
    readyState: 4, videoWidth: source[0], videoHeight: source[1],
    clientWidth: preview[0], clientHeight: preview[1], play: vi.fn().mockResolvedValue(undefined),
  });
  const barcode = { format: 'qrcode', value: '00042' } as const;
  const decode = vi.fn(() => barcode);
  vi.mocked(createDecoder).mockReturnValue(decode);
  const onResult = vi.fn();
  const onError = vi.fn();
  startScanner(video, onResult, onError, () => zoom);
  await vi.waitFor(() => expect(onResult).toHaveBeenCalledWith(barcode));
  expect(context.drawImage).toHaveBeenCalledWith(video, ...crop, 0, 0, ...output);
  expect(context.getImageData).toHaveBeenCalledWith(0, 0, ...output);
  expect(decode).toHaveBeenCalledWith(image);
  expect(onError).not.toHaveBeenCalled();
  expect(track.stop).toHaveBeenCalledOnce();
});
