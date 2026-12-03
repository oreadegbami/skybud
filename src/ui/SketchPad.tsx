import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { InkCutout, SceneIntent } from '../core/schema';
import { primeAudioContext } from '../ai/client';
import { buildStrokeCutout, countInkPixels, MIN_INK_PIXELS, type Stroke } from '../vision/strokeCutout';

const PAD_W = 480;
const PAD_H = 320;
const PENS = [
  { id: 'biro', label: 'Blue Biro', color: '#1e3a8a' },
  { id: 'black', label: 'Black Pen', color: '#111827' },
] as const;
const SIZES = { thin: 3, medium: 6 } as const;

interface Props {
  mode: 'companion' | 'page';
  onCancel: () => void;
  onConfirm: (payload: { rawCropDataUrl: string; cutout: InkCutout; intent: SceneIntent; userNote: string }) => void;
}

/** Faint digital lined paper (backdrop only; never part of the stroke layer). */
function paintPaper(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#fbf8f0';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
  ctx.lineWidth = 1;
  for (let y = 36; y < h; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
  ctx.beginPath();
  ctx.moveTo(42.5, 0);
  ctx.lineTo(42.5, h);
  ctx.stroke();
}

/** Smooth stroke via quadratic midpoint curves. */
function paintStroke(ctx: CanvasRenderingContext2D, st: Stroke) {
  const pts = st.points;
  if (pts.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over';
  ctx.strokeStyle = st.erase ? 'rgba(0,0,0,1)' : st.color;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = st.erase ? st.size * 3 : st.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

function rgbaToPng(rgba: Uint8ClampedArray, w: number, h: number): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  return c.toDataURL('image/png');
}

export function SketchPad({ mode, onCancel, onConfirm }: Props) {
  const viewRef = useRef<HTMLCanvasElement>(null);
  const strokeLayer = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const liveRef = useRef<Stroke | null>(null);
  const [pen, setPen] = useState<(typeof PENS)[number]['id']>('biro');
  const [eraser, setEraser] = useState(false);
  const [size, setSize] = useState<keyof typeof SIZES>('thin');
  const [strokeCount, setStrokeCount] = useState(0);
  const [inkPixels, setInkPixels] = useState(0);
  const [intent, setIntent] = useState<SceneIntent>(mode === 'companion' ? 'character' : 'explainer');
  const [userNote, setUserNote] = useState('');

  if (!strokeLayer.current && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = PAD_W;
    c.height = PAD_H;
    strokeLayer.current = c;
  }

  const composite = useCallback(() => {
    const view = viewRef.current;
    const layer = strokeLayer.current;
    if (!view || !layer) return;
    const ctx = view.getContext('2d')!;
    paintPaper(ctx, PAD_W, PAD_H);
    ctx.drawImage(layer, 0, 0);
  }, []);

  const repaintLayer = useCallback(() => {
    const layer = strokeLayer.current;
    if (!layer) return;
    const lctx = layer.getContext('2d', { willReadFrequently: true })!;
    lctx.clearRect(0, 0, PAD_W, PAD_H);
    for (const st of strokesRef.current) paintStroke(lctx, st);
    if (liveRef.current) paintStroke(lctx, liveRef.current);
    composite();
  }, [composite]);

  const refreshInk = useCallback(() => {
    const layer = strokeLayer.current;
    if (!layer) return;
    const data = layer.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, PAD_W, PAD_H).data;
    setInkPixels(countInkPixels(data));
  }, []);

  useEffect(() => {
    composite();
  }, [composite]);

  const toPad = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * PAD_W,
      y: ((e.clientY - rect.top) / rect.height) * PAD_H,
    };
  };

  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const color = PENS.find((p) => p.id === pen)!.color;
    liveRef.current = { points: [toPad(e)], color, size: SIZES[size], erase: eraser };
    repaintLayer();
  };

  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const live = liveRef.current;
    if (!live) return;
    e.preventDefault();
    // Coalesced events keep fast finger/stylus strokes dense on mobile
    const native = e.nativeEvent as globalThis.PointerEvent;
    const evts = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const rect = e.currentTarget.getBoundingClientRect();
    const pts = (evts.length ? evts : [native]).map((ev) => ({
      x: ((ev.clientX - rect.left) / rect.width) * PAD_W,
      y: ((ev.clientY - rect.top) / rect.height) * PAD_H,
    }));
    for (const p of pts) {
      const prev = live.points[live.points.length - 1];
      if (Math.hypot(p.x - prev.x, p.y - prev.y) >= 1.2) live.points.push(p);
    }
    repaintLayer();
  };

  const onUp = () => {
    const live = liveRef.current;
    if (!live) return;
    liveRef.current = null;
    strokesRef.current = [...strokesRef.current, live];
    setStrokeCount(strokesRef.current.length);
    repaintLayer();
    refreshInk();
  };

  const undo = () => {
    strokesRef.current = strokesRef.current.slice(0, -1);
    setStrokeCount(strokesRef.current.length);
    repaintLayer();
    refreshInk();
  };

  const clear = () => {
    strokesRef.current = [];
    setStrokeCount(0);
    repaintLayer();
    refreshInk();
  };

  const confirm = () => {
    const layer = strokeLayer.current;
    if (!layer) return;
    primeAudioContext();
    const data = layer.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, PAD_W, PAD_H).data;
    const result = buildStrokeCutout(data, PAD_W, PAD_H, strokesRef.current, {
      png: rgbaToPng,
      compositeJpeg: () => {
        const c = document.createElement('canvas');
        c.width = PAD_W; // 480 <= 1024px upload cap
        c.height = PAD_H;
        const ctx = c.getContext('2d')!;
        paintPaper(ctx, PAD_W, PAD_H);
        ctx.drawImage(layer, 0, 0);
        return c.toDataURL('image/jpeg', 0.86);
      },
    });
    if (!result) return;
    onConfirm({ rawCropDataUrl: result.rawCropDataUrl, cutout: result.cutout, intent, userNote: userNote.trim() });
  };

  const ready = inkPixels >= MIN_INK_PIXELS;

  return (
    <section className="panel">
      <div className="row between">
        <h2>{mode === 'companion' ? 'Draw Your Friend' : 'Draw a Page'}</h2>
        <button className="btn ghost small" onClick={onCancel}>
          Back
        </button>
      </div>

      <div className="sketch-toolbar" role="toolbar" aria-label="Drawing tools">
        {PENS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`tool-btn ${!eraser && pen === p.id ? 'active' : ''}`}
            onClick={() => {
              setPen(p.id);
              setEraser(false);
            }}
            aria-pressed={!eraser && pen === p.id}
          >
            <span className="swatch" style={{ background: p.color }} />
            {p.label}
          </button>
        ))}
        <button
          type="button"
          className={`tool-btn ${eraser ? 'active' : ''}`}
          onClick={() => setEraser((v) => !v)}
          aria-pressed={eraser}
        >
          Eraser
        </button>
        <button
          type="button"
          className="tool-btn"
          onClick={() => setSize((s) => (s === 'thin' ? 'medium' : 'thin'))}
          aria-label="Stroke size"
        >
          {size === 'thin' ? 'Thin' : 'Medium'}
        </button>
        <button type="button" className="tool-btn" onClick={undo} disabled={strokeCount === 0}>
          Undo
        </button>
        <button type="button" className="tool-btn" onClick={clear} disabled={strokeCount === 0}>
          Clear
        </button>
      </div>

      <canvas
        ref={viewRef}
        className="sketch-pad"
        width={PAD_W}
        height={PAD_H}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        aria-label="Scribble pad"
      />
      <small className="muted">
        {ready ? `${inkPixels} ink px · ready` : 'Draw with your finger, mouse, or stylus. Paper is optional!'}
      </small>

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

      <button className="btn primary" disabled={!ready} onClick={confirm}>
        {mode === 'companion' ? 'Wake Up My Friend!' : 'Bring Page to Life!'}
      </button>
    </section>
  );
}
