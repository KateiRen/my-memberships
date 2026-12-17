import { barcodeSvg, type Card, type Language } from './model';
import type { MessageKey } from './i18n';
import { startScanner } from './scanner';

const en = {
  scanCard: 'Scan your card', scanHelp: 'Point the rear camera at a QR, Aztec, Code 128, Code 39, ITF (Interleaved 2 of 5), EAN-13, or EAN-8 code. Scanning stays on this device.',
  cameraPreview: 'Live camera preview', scanAgain: 'Scan with camera', manualEntry: 'Enter manually',
  scanLooking: 'Looking for a code. You can also enter the card manually.',
  scanCaptured: 'Code captured. Review its value and format, add a card name, then save. Long QR text needs a separate membership number.',
  cameraUnavailable: 'Camera unavailable. Enter the code manually or try again.',
  cameraDenied: 'Camera access denied. Allow access in browser settings or enter the code manually.',
  cameraPaused: 'Camera stopped. You can continue manually or scan again.',
  scanGuide: 'Keep the entire barcode or QR code inside the frame. Adjust the zoom and hold the card steady at a comfortable distance.',
  cameraZoom: 'Camera zoom',
};
const de: Record<keyof typeof en, string> = {
  scanCard: 'Karte scannen', scanHelp: 'Richte die Rückkamera auf einen QR-, Aztec-, Code-128-, Code-39-, ITF- (Interleaved 2 of 5), EAN-13- oder EAN-8-Code. Der Scan bleibt auf diesem Gerät.',
  cameraPreview: 'Live-Kameravorschau', scanAgain: 'Mit Kamera scannen', manualEntry: 'Manuell eingeben',
  scanLooking: 'Code wird gesucht. Du kannst die Karte auch manuell eingeben.',
  scanCaptured: 'Code erkannt. Prüfe Wert und Format, ergänze den Kartennamen und speichere. Lange QR-Texte benötigen eine separate Mitgliedsnummer.',
  cameraUnavailable: 'Kamera nicht verfügbar. Gib den Code manuell ein oder versuche es erneut.',
  cameraDenied: 'Kamerazugriff verweigert. Erlaube ihn in den Browsereinstellungen oder gib den Code manuell ein.',
  cameraPaused: 'Kamera gestoppt. Fahre manuell fort oder scanne erneut.',
  scanGuide: 'Halte den gesamten Strichcode oder QR-Code innerhalb des Rahmens. Passe den Zoom an und halte die Karte ruhig in einem angenehmen Abstand.',
  cameraZoom: 'Kamera-Zoom',
};

export function mountCamera(host: HTMLElement, form: HTMLFormElement, language: Language, translate: (key: MessageKey) => string, onCaptured: () => void, autoStart: boolean): () => void {
  const labels = { ...(language === 'de' ? de : en), invalidBarcode: translate('invalidBarcode'), scanFailed: translate('scanFailed') };
  const t = (key: keyof typeof labels) => labels[key];
  host.innerHTML = `<h2>${t('scanCard')}</h2><p class="hint">${t('scanHelp')}</p>
    <div class="camera-capture">
      <div class="camera-viewport" style="--scan-zoom: 2">
        <video autoplay muted playsinline aria-label="${t('cameraPreview')}" aria-describedby="scan-guide"></video>
        <div class="camera-target" aria-hidden="true"></div>
      </div>
      <p class="hint" id="scan-guide">${t('scanGuide')}</p>
      <label class="camera-zoom" for="scan-zoom"><span>${t('cameraZoom')}</span>
        <output for="scan-zoom">2×</output>
        <input id="scan-zoom" type="range" min="1" max="3" step="0.25" value="2">
      </label>
    </div>
    <p class="hint" id="scan-status" role="status"></p>
    <div class="stack-actions"><button type="button" class="button secondary" id="scan-start">${t('scanAgain')}</button>
    <button type="button" class="text-button" id="scan-manual">${t('manualEntry')}</button></div>`;
  const video = host.querySelector<HTMLVideoElement>('video')!;
  const capture = host.querySelector<HTMLElement>('.camera-capture')!;
  const viewport = host.querySelector<HTMLElement>('.camera-viewport')!;
  const zoom = host.querySelector<HTMLInputElement>('#scan-zoom')!;
  const zoomValue = host.querySelector<HTMLOutputElement>('output')!;
  const updateZoom = () => {
    viewport.style.setProperty('--scan-zoom', zoom.value);
    zoomValue.value = `${new Intl.NumberFormat(language).format(zoom.valueAsNumber)}×`;
  };
  zoom.addEventListener('input', updateZoom);
  const status = host.querySelector<HTMLElement>('#scan-status')!;
  const start = host.querySelector<HTMLButtonElement>('#scan-start')!;
  const manual = host.querySelector<HTMLButtonElement>('#scan-manual')!;
  let stopScan: (() => void) | undefined;
  const message = (key: keyof typeof labels, error = false) => {
    stopScan?.();
    stopScan = undefined;
    capture.hidden = true;
    start.hidden = false;
    status.setAttribute('role', error ? 'alert' : 'status');
    status.textContent = t(key);
  };
  const result = (barcode: NonNullable<Card['barcode']>) => {
    try { barcodeSvg(barcode); }
    catch { message('invalidBarcode', true); return; }
    const number = form.querySelector<HTMLInputElement>('[name="number"]')!;
    const format = form.querySelector<HTMLSelectElement>('#barcode-format')!;
    const value = form.querySelector<HTMLTextAreaElement>('[name="barcode-value"]')!;
    const sameNumber = form.querySelector<HTMLInputElement>('#same-number')!;
    number.value = barcode.value.length <= 200 ? barcode.value : '';
    format.value = barcode.format;
    value.value = barcode.value;
    form.dataset.barcodeValue = encodeURIComponent(barcode.value);
    value.readOnly = false;
    sameNumber.checked = false;
    form.querySelector<HTMLElement>('#barcode-fields')!.hidden = false;
    message('scanCaptured');
    onCaptured();
    form.querySelector<HTMLInputElement>('[name="name"]')?.focus();
  };
  const begin = () => {
    stopScan?.();
    capture.hidden = false;
    start.hidden = true;
    status.setAttribute('role', 'status');
    status.textContent = t('scanLooking');
    stopScan = startScanner(video, result, (error) => message(error, error !== 'cameraPaused'), () => zoom.valueAsNumber);
  };
  const editing = () => { if (stopScan) message('cameraPaused'); };
  start.addEventListener('click', begin);
  manual.addEventListener('click', () => {
    message('cameraPaused');
    form.querySelector<HTMLInputElement>('[name="name"]')?.focus();
  });
  form.addEventListener('input', editing);
  if (autoStart) begin(); else message('cameraPaused');
  return () => {
    stopScan?.();
    form.removeEventListener('input', editing);
    start.removeEventListener('click', begin);
    zoom.removeEventListener('input', updateZoom);
  };
}
