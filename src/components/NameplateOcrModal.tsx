import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, ScanLine, Upload, X } from 'lucide-react';
import {
  extractNameplateFromImage,
  parseNameplateText,
  SAMPLE_NAMEPLATES,
} from '../nlp/nameplateOcr';
import type { NameplateParseResult } from '../types/dialogue';

interface NameplateOcrModalProps {
  open: boolean;
  onClose: () => void;
  onApplyNameplate: (result: NameplateParseResult) => void;
}

export const NameplateOcrModal: React.FC<NameplateOcrModalProps> = ({
  open,
  onClose,
  onApplyNameplate,
}) => {
  const [stickerText, setStickerText] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanningImage, setIsScanningImage] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [ocrSource, setOcrSource] = useState<NameplateParseResult['source']>('TEXT_PARSER');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open]);

  const parsed = useMemo(
    () => parseNameplateText(stickerText, ocrSource),
    [stickerText, ocrSource]
  );

  if (!open) return null;

  const handleStartCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable in this browser. Upload a photo or pick a sample sticker.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera permission denied';
      setCameraError(msg);
    }
  };

  const runImageOcr = async (dataUrl: string) => {
    setImagePreviewUrl(dataUrl);
    setIsScanningImage(true);
    setCameraError(null);
    const res = await extractNameplateFromImage(dataUrl);
    setIsScanningImage(false);
    if (res.rawText) {
      setOcrSource(res.source);
      setStickerText(res.rawText);
    } else {
      setCameraError(
        'Photo captured. Offline browser lacks TextDetector/Vision key — paste or tap a sample sticker below to parse.'
      );
    }
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      stopCamera();
      void runImageOcr(dataUrl);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void runImageOcr(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const canApply = Boolean(
    parsed.brand || parsed.modelNumber || parsed.serialNumber || parsed.tonnage || parsed.refrigerant
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/35 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Live Nameplate and Serial OCR"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-paper-border bg-paper p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-paper-border">
          <div className="flex items-center gap-2">
            <ScanLine className="h-5 w-5 text-steel" />
            <div>
              <h2 className="text-base font-bold text-ink">AC Nameplate &amp; Serial OCR</h2>
              <p className="text-[11px] text-ink-muted">
                Capture outdoor unit sticker to auto-fill Model, Serial, Brand &amp; Tonnage
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-paper-well hover:text-ink"
            aria-label="Close Nameplate Scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Camera / Upload Controls */}
        <div className="mt-4 flex flex-wrap gap-2">
          {!cameraActive ? (
            <button
              type="button"
              onClick={() => void handleStartCamera()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-steel/40 bg-steel-soft hover:bg-steel/15 px-3 py-2 text-xs font-bold text-steel transition-colors"
            >
              <Camera className="h-4 w-4" />
              Open Live Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCaptureFrame}
              className="inline-flex items-center gap-1.5 rounded-lg bg-copper hover:bg-copper/90 px-3 py-2 text-xs font-bold text-[#FCFBF8]"
            >
              <Camera className="h-4 w-4" />
              Capture Sticker Frame
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-card hover:border-copper px-3 py-2 text-xs font-semibold text-ink transition-colors"
          >
            <Upload className="h-4 w-4 text-copper" />
            Upload Sticker Photo
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>

        {cameraError && (
          <div className="mt-3 rounded-lg border border-ochre/35 bg-ochre-soft px-3 py-2 text-xs text-ochre">
            {cameraError}
          </div>
        )}

        {cameraActive && (
          <div className="mt-3 overflow-hidden rounded-lg border border-paper-border bg-ink/10">
            <video ref={videoRef} playsInline muted className="w-full max-h-56 object-cover" />
          </div>
        )}

        {imagePreviewUrl && !cameraActive && (
          <div className="mt-3 flex items-center gap-3 rounded-lg border border-paper-border bg-paper-card p-2">
            <img
              src={imagePreviewUrl}
              alt="Captured AC nameplate"
              className="h-16 w-24 rounded object-cover border border-paper-border"
            />
            <span className="text-xs text-ink-muted">
              {isScanningImage ? 'Scanning sticker text...' : 'Sticker image attached.'}
            </span>
          </div>
        )}

        {/* Quick Sample Sticker Presets */}
        <div className="mt-3">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-ink-muted">
            Sample Outdoor Unit Stickers:
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {SAMPLE_NAMEPLATES.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => {
                  setOcrSource('TEXT_PARSER');
                  setStickerText(sample.stickerText);
                }}
                className="rounded-md border border-paper-border bg-paper-card hover:border-steel px-2.5 py-1 text-[11px] font-semibold text-ink transition-colors"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {/* Raw OCR Textarea */}
        <label className="mt-3 block">
          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            Recognized Sticker Text (Editable)
          </span>
          <textarea
            rows={4}
            value={stickerText}
            onChange={(e) => {
              setOcrSource('TEXT_PARSER');
              setStickerText(e.target.value);
            }}
            placeholder="Paste or scan nameplate text (e.g. LG MODEL: LS-Q18YNZA S/N: 409INXZ18472 1.5 TON R32)"
            className="mt-1 w-full rounded-lg border border-paper-border bg-paper-card p-2.5 font-mono text-xs text-ink focus:border-steel focus:outline-none"
          />
        </label>

        {/* Live Parsed Fields Preview */}
        <div className="mt-3 workbench-well rounded-lg p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted block mb-2">
            Extracted Nameplate Slots
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div>
              <span className="text-[10px] text-ink-subtle block">Brand</span>
              <strong className="text-ink">{parsed.brand ?? '--'}</strong>
            </div>
            <div>
              <span className="text-[10px] text-ink-subtle block">Model No</span>
              <strong className="font-mono text-steel">{parsed.modelNumber ?? '--'}</strong>
            </div>
            <div>
              <span className="text-[10px] text-ink-subtle block">Serial No</span>
              <strong className="font-mono text-copper">{parsed.serialNumber ?? '--'}</strong>
            </div>
            <div>
              <span className="text-[10px] text-ink-subtle block">Tonnage</span>
              <strong className="text-ink">{parsed.tonnage ?? '--'}</strong>
            </div>
            <div>
              <span className="text-[10px] text-ink-subtle block">Type</span>
              <strong className="text-ink">{parsed.acType ?? '--'}</strong>
            </div>
            <div>
              <span className="text-[10px] text-ink-subtle block">Refrigerant</span>
              <strong className="font-mono text-sage">{parsed.refrigerant ?? '--'}</strong>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canApply}
            onClick={() => {
              onApplyNameplate(parsed);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sage hover:bg-sage/90 disabled:opacity-50 px-4 py-2 text-xs font-bold text-[#FCFBF8] shadow-sm transition-colors"
          >
            <CheckCircle2 className="h-4 w-4" />
            Apply to Job Card &amp; Warranty
          </button>
        </div>
      </div>
    </div>
  );
};
