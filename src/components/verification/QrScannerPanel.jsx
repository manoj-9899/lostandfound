import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, Upload, X } from 'lucide-react';
import { StatusBanner } from '../common/MotionPrimitives';
import { extractItemCodeFromQrPayload } from '../../utils/qrHelper';

export default function QrScannerPanel({ onDetected, onClose }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [scanError, setScanError] = useState('');
  const [statusMessage, setStatusMessage] = useState(
    'Point your camera at a CampusLedger QR tag, or upload a photo of a QR code.'
  );

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleDecodedText = useCallback(
    (rawText) => {
      const itemCode = extractItemCodeFromQrPayload(rawText);
      if (!itemCode) {
        setScanError(
          'This QR code is not a valid CampusLedger verification link or item code.'
        );
        return false;
      }
      stopCamera();
      setScanError('');
      onDetected(itemCode);
      return true;
    },
    [onDetected, stopCamera]
  );

  const startCamera = async () => {
    setScanError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setScanError(
        'Live camera scanning is unavailable in this browser. Use "Scan from Photo" below instead.'
      );
      return;
    }

    setStartingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });

      streamRef.current = stream;
      setCameraActive(true);
      setStatusMessage('Align the CampusLedger QR code inside the camera frame.');

      // Attach stream after video element renders
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.play().catch(() => {
          // Autoplay handled by muted + playsInline
        });

        timerRef.current = window.setInterval(() => {
          if (!videoRef.current || !canvasRef.current) return;
          const v = videoRef.current;
          if (v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) {
            return;
          }

          const canvas = canvasRef.current;
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          });

          if (code?.data) {
            handleDecodedText(code.data);
          }
        }, 200);
      });
    } catch (err) {
      stopCamera();
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setScanError(
          'Camera permission was denied. Allow camera access or use "Scan from Photo" below.'
        );
      } else if (name === 'NotFoundError') {
        setScanError(
          'No camera was detected on this device. Use "Scan from Photo" below.'
        );
      } else {
        setScanError(
          'Could not start camera scanner. Use "Scan from Photo" below instead.'
        );
      }
    } finally {
      setStartingCamera(false);
    }
  };

  const handleImageFileScan = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setScanError('');
    setStatusMessage('Reading QR code from image...');

    try {
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error('Could not decode image file.'));
          image.src = objectUrl;
        });

        const canvas = canvasRef.current || document.createElement('canvas');
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          throw new Error('Image decoding context unavailable.');
        }

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });

        if (!decoded?.data) {
          setScanError(
            'No readable QR code was found in that image. Try a clearer, well-lit photo.'
          );
          setStatusMessage(
            'Point your camera at a CampusLedger QR tag, or upload a photo of a QR code.'
          );
          return;
        }

        handleDecodedText(decoded.data);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch (err) {
      setScanError(err.message || 'Could not scan QR image.');
      setStatusMessage(
        'Point your camera at a CampusLedger QR tag, or upload a photo of a QR code.'
      );
    }
  };

  return (
    <div className="ll-card mt-4 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Scan CampusLedger QR Code
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">{statusMessage}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label="Close QR scanner"
          className="ll-btn ll-icon inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Camera viewport when active */}
      {cameraActive && (
        <div className="ll-fade-in relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950 aspect-[4/3] max-h-[340px] w-full flex items-center justify-center">
          <video
            ref={videoRef}
            muted
            playsInline
            className="h-full w-full object-cover"
          />
          {/* Minimal scan target frame */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="h-48 w-48 rounded-lg border-2 border-white/85 shadow-[0_0_0_9999px_rgba(15,23,42,0.4)]" />
          </div>
        </div>
      )}

      {/* Hidden canvas used for jsQR frame decoding */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      <StatusBanner
        show={Boolean(scanError)}
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
      >
        {scanError}
      </StatusBanner>

      <div className="flex flex-wrap items-center gap-3">
        {!cameraActive ? (
          <button
            type="button"
            disabled={startingCamera}
            onClick={startCamera}
            className="ll-btn ll-icon inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-blue-800 disabled:opacity-60"
          >
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{startingCamera ? 'Starting Camera...' : 'Use Live Camera'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stopCamera}
            className="ll-btn ll-icon inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 whitespace-nowrap hover:bg-slate-50"
          >
            <CameraOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Stop Camera</span>
          </button>
        )}

        <label
          htmlFor="qr-photo-upload"
          className="ll-btn ll-icon inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 whitespace-nowrap hover:bg-slate-50"
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Scan from Photo / Image</span>
        </label>
        <input
          id="qr-photo-upload"
          type="file"
          accept="image/*"
          onChange={handleImageFileScan}
          className="sr-only"
        />
      </div>
    </div>
  );
}
