import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { InkCutout, SceneIntent } from '../core/schema';
import { primeAudioContext } from '../ai/client';
import {
  NOTEBOOK_INITIAL_HEIGHT,
  NOTEBOOK_MAX_HEIGHT,
  NOTEBOOK_WIDTH,
  computeStrokeCropBounds,
  fitWithinMaxEdge,
  growNotebookHeight,
} from '../vision/notebookCanvas';
import { buildStrokeCutout, countInkPixels, MIN_INK_PIXELS, type Stroke } from '../vision/strokeCutout';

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
  for (let y = 36; y < h; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
  ctx.beginPath();
  ctx.moveTo(54.5, 0);
  ctx.lineTo(54.5, h);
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
  const [padHeight, setPadHeight] = useState(NOTEBOOK_INITIAL_HEIGHT);
  const [pen, setPen] = useState<(typeof PENS)[number]['id']>('biro');
  const [eraser, setEraser] = useState(false);
  const [size, setSize] = useState<keyof typeof SIZES>('thin');
  const [strokeCount, setStrokeCount] = useState(0);
  const [inkPixels, setInkPixels] = useState(0);
  const [intent, setIntent] = useState<SceneIntent>(mode === 'companion' ? 'character' : 'explainer');
  const [userNote, setUserNote] = useState('');

  if (!strokeLayer.current && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = NOTEBOOK_WIDTH;
    c.height = NOTEBOOK_INITIAL_HEIGHT;
    strokeLayer.current = c;
  }

  const composite = useCallback(
    (h: number = padHeight) => {
      const view = viewRef.current;
      const layer = strokeLayer.current;
      if (!view || !layer) return;
      const ctx = view.getContext('2d')!;
      paintPaper(ctx, NOTEBOOK_WIDTH, h);
      ctx.drawImage(layer, 0, 0);
    },
    [padHeight],
  );

  const repaintLayer = useCallback(
    (h: number = padHeight) => {
      const layer = strokeLayer.current;
      if (!layer) return;
      if (layer.width !== NOTEBOOK_WIDTH || layer.height !== h) {
        layer.width = NOTEBOOK_WIDTH;
        layer.height = h;
      }
      const lctx = layer.getContext('2d', { willReadFrequently: true })!;
      lctx.clearRect(0, 0, NOTEBOOK_WIDTH, h);
      for (const st of strokesRef.current) paintStroke(lctx, st);
      if (liveRef.current) paintStroke(lctx, liveRef.current);
      composite(h);
    },
    [composite, padHeight],
  );

  const refreshInk = useCallback(
    (h: number = padHeight) => {
      const layer = strokeLayer.current;
      if (!layer) return;
      const data = layer.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, NOTEBOOK_WIDTH, h).data;
      setInkPixels(countInkPixels(data));
    },
    [padHeight],
  );

  // Preserve all existing strokes whenever padHeight expands
  useEffect(() => {
    repaintLayer(padHeight);
  }, [padHeight, repaintLayer]);

  const toPad = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * NOTEBOOK_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * padHeight,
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
    const native = e.nativeEvent as globalThis.PointerEvent;
    const evts = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const rect = e.currentTarget.getBoundingClientRect();
    const pts = (evts.length ? evts : [native]).map((ev) => ({
      x: ((ev.clientX - rect.left) / rect.width) * NOTEBOOK_WIDTH,
      y: ((ev.clientY - rect.top) / rect.height) * padHeight,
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

    // Auto-expand vertically if user writes near the bottom edge
    const maxStrokeY = Math.max(...live.points.map((p) => p.y));
    if (maxStrokeY > padHeight - 72 && padHeight < NOTEBOOK_MAX_HEIGHT) {
      const nextH = growNotebookHeight(padHeight);
      setPadHeight(nextH);
      repaintLayer(nextH);
      refreshInk(nextH);
      return;
    }

    repaintLayer();
    refreshInk();
  };

  const expandPage = () => {
    if (padHeight >= NOTEBOOK_MAX_HEIGHT) return;
    setPadHeight((h) => growNotebookHeight(h));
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

    // Tight-crop around meaningful ink and cap max edge at <= 1024px
    const bounds = computeStrokeCropBounds(strokesRef.current, NOTEBOOK_WIDTH, padHeight) ?? {
      x: 0,
      y: 0,
      w: NOTEBOOK_WIDTH,
      h: padHeight,
    };
    const { w: outW, h: outH } = fitWithinMaxEdge(bounds.w, bounds.h, 1024);

    const croppedStroke = document.createElement('canvas');
    croppedStroke.width = outW;
    croppedStroke.height = outH;
    const csCtx = croppedStroke.getContext('2d', { willReadFrequently: true })!;
    csCtx.drawImage(layer, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, outW, outH);
    const data = csCtx.getImageData(0, 0, outW, outH).data;

    const scaleX = outW / bounds.w;
    const scaleY = outH / bounds.h;
    const croppedStrokes: Stroke[] = strokesRef.current.map((st) => ({
      ...st,
      points: st.points.map((p) => ({
        x: (p.x - bounds.x) * scaleX,
        y: (p.y - bounds.y) * scaleY,
      })),
    }));

    const result = buildStrokeCutout(data, outW, outH, croppedStrokes, {
      png: rgbaToPng,
      compositeJpeg: () => {
        const c = document.createElement('canvas');
        c.width = outW;
        c.height = outH;
        const ctx = c.getContext('2d')!;
        paintPaper(ctx, outW, outH);
        ctx.drawImage(croppedStroke, 0, 0);
        const MAX_JPEG_BYTES = 300 * 1024;
        let url = c.toDataURL('image/jpeg', 0.84);
        for (const q of [0.72, 0.6, 0.48]) {
          if (Math.ceil((url.length * 3) / 4) <= MAX_JPEG_BYTES) break;
          url = c.toDataURL('image/jpeg', q);
        }
        return url;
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
        <button
          type="button"
          className="tool-btn"
          onClick={expandPage}
          disabled={padHeight >= NOTEBOOK_MAX_HEIGHT}
          title="Expand notebook page vertically"
        >
          + More Space
        </button>
      </div>

      <div className="sketch-scroll">
        <canvas
          ref={viewRef}
          className="sketch-pad"
          width={NOTEBOOK_WIDTH}
          height={padHeight}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          aria-label="Expandable notebook pad"
        />
      </div>
      <small className="muted">
        {ready
          ? `${inkPixels} ink px · ${NOTEBOOK_WIDTH}×${padHeight}px page · ready`
          : 'Draw with your finger, mouse, or stylus. Tap "+ More Space" for longer notes.'}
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
