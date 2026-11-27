import { useEffect, useRef, useState } from 'react';
import { SketchPad } from './SketchPad';
import type { InkCutout, SceneIntent } from '../core/schema';
import { primeAudioContext } from '../ai/client';

export interface CapturedMediaPayload {
  previewUrl: string;
  uploadJpegDataUrl: string;
  mode: 'doodle' | 'photo';
  note: string;
}

interface Props {
  initialTab?: 'pick' | 'draw';
  onClose: () => void;
  onSendMedia: (payload: CapturedMediaPayload) => void;
}

/**
 * WebView-resilient media capture sheet:
 * - "Notebook Pad" opens directly into the full-screen (100dvh) expandable SketchPad.
 * - "Camera" uses live getUserMedia with automatic native picker fallback.
 * - "Upload Photo" uses a real label-wrapped non-display:none file input so Android WebViews don't silently drop taps.
 */
export function CaptureSheet({ initialTab = 'pick', onClose, onSendMedia }: Props) {
  const [tab, setTab] = useState<'pick' | 'camera' | 'draw' | 'crop'>(initialTab);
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
        setTab('pick');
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
      setTab('pick');
      setCamError('Camera preview is blocked in this in-app browser — tap Upload Photo or open this link in Chrome.');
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
    img.src = c.toDataURL('image/jpeg', 0.86);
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
    const jpeg = c.toDataURL('image/jpeg', 0.85);
    onSendMedia({
      previewUrl: jpeg,
      uploadJpegDataUrl: jpeg,
      mode: 'photo',
      note: note.trim(),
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
      note: p.userNote,
    });
  };

  // Full-screen expandable notebook directly — no cramped modal wrapper!
  if (tab === 'draw') {
    return <SketchPad mode="page" onCancel={onClose} onConfirm={handleSketchConfirm} />;
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
        <div className="row between mb-10">
          <strong className="sheet-title">Attach to Notebook</strong>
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
            In-app browser detected. If camera or gallery won&apos;t open, tap the top menu and pick <strong>Open in Chrome</strong>.
          </p>
        )}
        {camError && <p className="wv-banner">{camError}</p>}

        {tab === 'pick' && (
          <div className="capture-actions">
            <button type="button" className="action-tile accent" onClick={() => setTab('draw')}>
              <strong>Write / Draw</strong>
              <span>Full-screen expandable pad</span>
            </button>
            <button type="button" className="action-tile" onClick={() => void startLiveCamera()}>
              <strong>Camera</strong>
              <span>Snap real paper</span>
            </button>
            <label className="action-tile">
              <strong>Upload Photo</strong>
              <span>Gallery or files</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="native-file-overlay"
                onChange={(e) => handleFileChange(e.target.files)}
              />
            </label>
          </div>
        )}

        {tab === 'camera' && (
          <div className="cam-box">
            <video ref={videoRef} playsInline muted autoPlay className="cam-video" />
            <div className="row gap-8 mt-8">
              <button
                type="button"
                className="btn ghost grow"
                onClick={() => {
                  stopCamera();
                  setTab('pick');
                }}
              >
                Cancel
              </button>
              <button type="button" className="btn primary grow" onClick={snapFromVideo}>
                Capture
              </button>
            </div>
          </div>
        )}

        {tab === 'crop' && imgEl && (
          <div className="crop-confirm">
            <img src={imgEl.src} alt="Selected preview" className="photo-preview" />
            <input
              type="text"
              className="composer-text full mt-8"
              placeholder="Optional question or note about this image…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="row gap-8 mt-8">
              <button type="button" className="btn ghost" onClick={() => setTab('pick')}>
                Change
              </button>
              <button type="button" className="btn primary grow" onClick={confirmPhoto}>
                Send
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
