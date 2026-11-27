import { useEffect, useRef, useState } from 'react';
import { SketchPad } from './SketchPad';
import { extractInkFromCanvas } from '../vision/extractInk';
import type { InkCutout, SceneIntent } from '../core/schema';
import { primeAudioContext } from '../ai/client';

export interface CapturedMediaPayload {
  previewUrl: string;
  uploadJpegDataUrl: string;
  mode: 'doodle' | 'photo';
  note: string;
  detectedCircles: number;
}

interface Props {
  onClose: () => void;
  onSendMedia: (payload: CapturedMediaPayload) => void;
}

/**
 * WebView-resilient media capture sheet:
 * - Avoids `display: none` on file inputs (Android WebViews often ignore clicks on `hidden` inputs).
 * - Provides live `getUserMedia` camera capture with automatic file-input fallback if WebView blocks camera streams.
 * - Includes the in-app Scribble Pad ("Draw Here") for zero-paper sketching.
 */
export function CaptureSheet({ onClose, onSendMedia }: Props) {
  const [tab, setTab] = useState<'pick' | 'camera' | 'draw' | 'crop'>('pick');
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [note, setNote] = useState('');
  const [camError, setCamError] = useState('');
  const [webViewHint, setWebViewHint] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    const ua = navigator.userAgent || '';
    if (/\bwv\b|Instagram|FBAN|FBAV|Line\/|TikTok/i.test(ua)) {
      setWebViewHint(true);
    }
    return () => stopCamera();
  }, []);

  const startLiveCamera = async () => {
    setCamError('');
    setTab('camera');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        fileInputRef.current?.click();
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      stopCamera();
      setCamError('Live camera preview blocked here — opening native picker instead.');
      fileInputRef.current?.click();
    }
  };

  const snapFromVideo = () => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth === 0) return;
    const c = document.createElement('canvas');
    c.width = vid.videoWidth;
    c.height = vid.videoHeight;
    c.getContext('2d')!.drawImage(vid, 0, 0);
    stopCamera();
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
      setTab('crop');
    };
    img.src = c.toDataURL('image/jpeg', 0.85);
  };

  const handleFileChange = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        setImgEl(img);
        setTab('crop');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const confirmPhoto = () => {
    if (!imgEl) return;
    primeAudioContext();
    const maxEdge = 1024;
    const scale = Math.min(1, maxEdge / Math.max(imgEl.naturalWidth || 1, imgEl.naturalHeight || 1));
    const w = Math.max(32, Math.round((imgEl.naturalWidth || 480) * scale));
    const h = Math.max(32, Math.round((imgEl.naturalHeight || 320) * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(imgEl, 0, 0, w, h);
    const jpeg = c.toDataURL('image/jpeg', 0.84);
    const extracted = extractInkFromCanvas(c, { cleanStrength: 0.52 });
    onSendMedia({
      previewUrl: jpeg,
      uploadJpegDataUrl: jpeg,
      mode: 'photo',
      note: note.trim(),
      detectedCircles: extracted.detectedCircles.length,
    });
  };

  const handleSketchConfirm = (p: {
    rawCropDataUrl: string;
    cutout: InkCutout;
    intent: SceneIntent;
    userNote: string;
  }) => {
    onSendMedia({
      previewUrl: p.rawCropDataUrl,
      uploadJpegDataUrl: p.cutout.uploadJpegDataUrl,
      mode: 'doodle',
      note: p.userNote || (p.intent === 'toybox' ? 'Animate this vehicle' : p.intent === 'circuit' ? 'Explain this circuit' : ''),
      detectedCircles: p.cutout.detectedCircles.length,
    });
  };

  if (tab === 'draw') {
    return (
      <div className="sheet-backdrop" onClick={onClose}>
        <div className="sheet-card wide" onClick={(e) => e.stopPropagation()}>
          <SketchPad mode="page" onCancel={() => setTab('pick')} onConfirm={handleSketchConfirm} />
        </div>
      </div>
    );
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
        <div className="row between mb-8">
          <h3>Add Sketch or Photo</h3>
          <button
            type="button"
            className="mini-btn"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            Close
          </button>
        </div>

        {webViewHint && (
          <p className="wv-banner">
            In-app browser detected. If camera/gallery doesn't open, tap the menu and choose <strong>Open in Chrome</strong>.
          </p>
        )}
        {camError && <p className="wv-banner">{camError}</p>}

        {tab === 'pick' && (
          <div className="capture-actions">
            <button type="button" className="action-tile" onClick={() => void startLiveCamera()}>
              <strong>📷 Camera</strong>
              <span>Snap a page or diagram</span>
            </button>
            <button type="button" className="action-tile" onClick={() => fileInputRef.current?.click()}>
              <strong>🖼️ Upload Image</strong>
              <span>Pick from gallery / files</span>
            </button>
            <button type="button" className="action-tile accent" onClick={() => setTab('draw')}>
              <strong>✎ Scribble Pad</strong>
              <span>Draw right on screen</span>
            </button>
          </div>
        )}

        {/* Accessible, non-display:none file input so WebViews allow triggering */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="sr-file-input"
          onChange={(e) => handleFileChange(e.target.files)}
        />

        {tab === 'camera' && (
          <div className="cam-box">
            <video ref={videoRef} playsInline muted autoPlay className="cam-video" />
            <div className="row gap-8 mt-8">
              <button type="button" className="btn ghost grow" onClick={() => { stopCamera(); setTab('pick'); }}>
                Cancel
              </button>
              <button type="button" className="btn primary grow" onClick={snapFromVideo}>
                Capture Frame
              </button>
            </div>
          </div>
        )}

        {tab === 'crop' && imgEl && (
          <div className="crop-confirm">
            <img src={imgEl.src} alt="Selected preview" className="photo-preview" />
            <input
              type="text"
              className="composer-text"
              placeholder="What should we do with this? (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="row gap-8 mt-8">
              <button type="button" className="btn ghost" onClick={() => setTab('pick')}>
                Change
              </button>
              <button type="button" className="btn primary grow" onClick={confirmPhoto}>
                Send & Animate
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
