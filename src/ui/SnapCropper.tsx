import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { extractInkFromCanvas } from '../vision/extractInk';
import type { InkCutout, SceneIntent } from '../core/schema';
import { primeAudioContext } from '../ai/client';
import { SketchPad } from './SketchPad';

interface Props {
  mode: 'companion' | 'page';
  onCancel: () => void;
  onConfirm: (payload: {
    rawCropDataUrl: string;
    cutout: InkCutout;
    intent: SceneIntent;
    userNote: string;
  }) => void;
}

export function SnapCropper({ mode, onCancel, onConfirm }: Props) {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState({ x: 0.12, y: 0.16, w: 0.76, h: 0.56 });
  const [cleanStrength, setCleanStrength] = useState(0.52);
  const [intent, setIntent] = useState<SceneIntent>(mode === 'companion' ? 'character' : 'explainer');
  const [userNote, setUserNote] = useState('');
  const [cutout, setCutout] = useState<InkCutout | null>(null);
  const [rawCropUrl, setRawCropUrl] = useState('');
  const [drawing, setDrawing] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number } | null>(null);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  // Re-run fast pure-TS CV extractor whenever crop or Clean Lines slider moves
  useEffect(() => {
    if (!imgEl) return;
    const timer = window.setTimeout(() => {
      const sx = Math.round(crop.x * imgEl.naturalWidth);
      const sy = Math.round(crop.y * imgEl.naturalHeight);
      const sw = Math.max(24, Math.round(crop.w * imgEl.naturalWidth));
      const sh = Math.max(24, Math.round(crop.h * imgEl.naturalHeight));

      const c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      c.getContext('2d')!.drawImage(imgEl, sx, sy, sw, sh, 0, 0, sw, sh);
      setRawCropUrl(c.toDataURL('image/jpeg', 0.84));
      setCutout(extractInkFromCanvas(c, { cleanStrength }));
    }, 90);
    return () => window.clearTimeout(timer);
  }, [imgEl, crop, cleanStrength]);

  const toNorm = (e: PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!stageRef.current) return;
    stageRef.current.setPointerCapture(e.pointerId);
    const p = toNorm(e);
    dragRef.current = { startX: p.x, startY: p.y };
    setCrop({ x: p.x, y: p.y, w: 0.04, h: 0.04 });
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const p = toNorm(e);
    const x = Math.min(dragRef.current.startX, p.x);
    const y = Math.min(dragRef.current.startY, p.y);
    const w = Math.max(0.08, Math.abs(p.x - dragRef.current.startX));
    const h = Math.max(0.08, Math.abs(p.y - dragRef.current.startY));
    setCrop({ x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) });
  };

  const onUp = () => {
    dragRef.current = null;
  };

  if (drawing) {
    return <SketchPad mode={mode} onCancel={() => setDrawing(false)} onConfirm={onConfirm} />;
  }

  return (
    <section className="panel">
      <div className="row between">
        <h2>{mode === 'companion' ? 'Snap or Draw Your Friend' : 'Snap / Draw Page'}</h2>
        <button className="btn ghost small" onClick={onCancel}>
          Back
        </button>
      </div>

      {!imgEl ? (
        <div className="capture-box">
          <p className="muted">
            {mode === 'companion'
              ? 'Draw a stickman, anime character, or creature on any paper (even lined!), then snap it.'
              : 'Snap any equation, class note, circuit diagram, or expressive doodle.'}
          </p>
          <div className="row wrap">
            <label className="btn primary grow">
              Open Camera
              <input
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
            <label className="btn grow">
              Upload Photo
              <input type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            <button type="button" className="btn draw-btn grow" onClick={() => setDrawing(true)}>
              ✎ Draw Here
            </button>
          </div>
          <small className="muted">No paper? Draw right on your screen.</small>
        </div>
      ) : (
        <>
          <p className="small muted">Drag a finger box around ONE sketch to strip lined paper & shadows cleanly:</p>
          <div
            ref={stageRef}
            className="crop-stage"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
          >
            <img src={imgEl.src} alt="Captured notebook" draggable={false} />
            <div
              className="crop-rect"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
              }}
            />
          </div>

          <label className="slider-row">
            <span>
              Clean Lined Paper: <b>{Math.round(cleanStrength * 100)}%</b>
            </span>
            <input
              type="range"
              min={0.15}
              max={0.9}
              step={0.03}
              value={cleanStrength}
              onChange={(e) => setCleanStrength(Number(e.target.value))}
            />
          </label>

          {cutout && (
            <div className="preview-grid">
              <div className="preview-card">
                <span className="tag">Lifted Neon Ink</span>
                <img src={cutout.neonDataUrl} alt="Lifted ink preview" />
                <small className="muted">
                  {cutout.inkPixels} px · deskew {cutout.tiltDeg.toFixed(1)}° · {Math.round(cutout.uploadBytes / 1024)} KB
                </small>
              </div>
            </div>
          )}

          {mode === 'page' && (
            <>
              <div className="intent-row">
                {(
                  [
                    ['explainer', 'Explainer / Math / RLC'],
                    ['story_scene', 'Story / Doodle'],
                    ['character', 'Character'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    className={`chip-btn ${intent === k ? 'active' : ''}`}
                    onClick={() => setIntent(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                className="text-input"
                placeholder={
                  intent === 'explainer'
                    ? 'Optional note: e.g. 2x + 4 = 8 or Explain this RLC circuit'
                    : intent === 'story_scene'
                      ? 'Optional note: What story or doodle did you draw?'
                      : 'Optional note: Describe your character'
                }
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
              />
            </>
          )}

          {mode === 'companion' && (
            <input
              className="text-input"
              placeholder="Name your friend (default: Sky)"
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
            />
          )}

          <div className="row wrap">
            <button className="btn ghost" onClick={() => setImgEl(null)}>
              Retake
            </button>
            <button
              className="btn primary grow"
              disabled={!cutout}
              onClick={() => {
                primeAudioContext();
                if (cutout) onConfirm({ rawCropDataUrl: rawCropUrl, cutout, intent, userNote: userNote.trim() });
              }}
            >
              {mode === 'companion' ? 'Wake Up My Friend!' : 'Bring Page to Life!'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
