import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { InkCutout, SceneIntent } from '../core/schema';
import { primeAudioContext } from '../ai/client';
import { buildStrokeCutout, countInkPixels, MIN_INK_PIXELS, type Stroke } from '../vision/strokeCutout';
import {
  computeStrokeCropBounds,
  fitWithinMaxEdge,
  growNotebookHeight,
  NOTEBOOK_INITIAL_HEIGHT,
  NOTEBOOK_MAX_HEIGHT,
  NOTEBOOK_WIDTH,
} from '../vision/notebookCanvas';

const PENS = [
  { id: 'ink', label: 'Ink', color: '#e2e8f0', paperColor: '#111827' },
  { id: 'blue', label: 'Blue', color: '#38bdf8', paperColor: '#1d4ed8' },
  { id: 'emerald', label: 'Green', color: '#34d399', paperColor: '#047857' },
  { id: 'rose', label: 'Red', color: '#fb7185', paperColor: '#be123c' },
] as const;

const SIZES = { fine: 3.2, bold: 6.5 } as const;

interface Props {
  mode?: 'companion' | 'page';
  onCancel: () => void;
  onConfirm: (payload: { rawCropDataUrl: string; cutout: InkCutout; intent: SceneIntent; userNote: string }) => void;
}

/** Paints either a calm dark-obsidian dot/ruled sheet or classic warm paper. */
function paintNotebookBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  paperStyle: 'paper' | 'dark',
) {
  if (paperStyle === 'dark') {
    ctx.fillStyle = '#0e1118';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let y = 44; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
    return;
  }

  ctx.fillStyle = '#faf7f0';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.22)';
  ctx.lineWidth = 1;
  for (let y = 44; y < h; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.28)';
  ctx.beginPath();
  ctx.moveTo(52.5, 0);
  ctx.lineTo(52.5, h);
  ctx.stroke();
}

function paintStroke(ctx: CanvasRenderingContext2D, st: Stroke) {
  const pts = st.points;
  if (pts.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over';
  ctx.strokeStyle = st.erase ? 'rgba(0,0,0,1)' : st.color;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = st.erase ? st.size * 3.8 : st.size;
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

export function SketchPad({ mode = 'page', onCancel, onConfirm }: Props) {
  const viewRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const strokeLayerRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const liveRef = useRef<Stroke | null>(null);

  const [padHeight, setPadHeight] = useState(NOTEBOOK_INITIAL_HEIGHT);
  const [paperStyle, setPaperStyle] = useState<'paper' | 'dark'>('paper');
  const [penId, setPenId] = useState<(typeof PENS)[number]['id']>('blue');
  const [tool, setTool] = useState<'draw' | 'erase' | 'scroll'>('draw');
  const [size, setSize] = useState<keyof typeof SIZES>('fine');
  const [strokeCount, setStrokeCount] = useState(0);
  const [inkPixels, setInkPixels] = useState(0);
  const [userNote, setUserNote] = useState('');

  const ensureStrokeLayer = useCallback((height: number) => {
    if (typeof document === 'undefined') return null;
    if (!strokeLayerRef.current) {
      const c = document.createElement('canvas');
      c.width = NOTEBOOK_WIDTH;
      c.height = height;
      strokeLayerRef.current = c;
    } else if (strokeLayerRef.current.height !== height) {
      strokeLayerRef.current.width = NOTEBOOK_WIDTH;
      strokeLayerRef.current.height = height;
    }
    return strokeLayerRef.current;
  }, []);

  const composite = useCallback(() => {
    const view = viewRef.current;
    const layer = strokeLayerRef.current;
    if (!view || !layer) return;
    const ctx = view.getContext('2d')!;
    paintNotebookBackdrop(ctx, NOTEBOOK_WIDTH, padHeight, paperStyle);
    ctx.drawImage(layer, 0, 0);
  }, [padHeight, paperStyle]);

  const repaintLayer = useCallback(() => {
    const layer = ensureStrokeLayer(padHeight);
    if (!layer) return;
    const lctx = layer.getContext('2d', { willReadFrequently: true })!;
    lctx.clearRect(0, 0, NOTEBOOK_WIDTH, padHeight);
    for (const st of strokesRef.current) paintStroke(lctx, st);
    if (liveRef.current) paintStroke(lctx, liveRef.current);
    composite();
  }, [composite, ensureStrokeLayer, padHeight]);

  const refreshInk = useCallback(() => {
    const layer = strokeLayerRef.current;
    if (!layer) return;
    const data = layer.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, NOTEBOOK_WIDTH, padHeight).data;
    setInkPixels(countInkPixels(data));
  }, [padHeight]);

  useEffect(() => {
    repaintLayer();
  }, [repaintLayer]);

  const activeColor = () => {
    const entry = PENS.find((p) => p.id === penId) ?? PENS[0];
    return paperStyle === 'dark' ? entry.color : entry.paperColor;
  };

  const toPad = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * NOTEBOOK_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * padHeight,
    };
  };

  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'scroll') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    liveRef.current = {
      points: [toPad(e)],
      color: activeColor(),
      size: SIZES[size],
      erase: tool === 'erase',
    };
    repaintLayer();
  };

  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const live = liveRef.current;
    if (!live || tool === 'scroll') return;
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
      if (Math.hypot(p.x - prev.x, p.y - prev.y) >= 1.1) live.points.push(p);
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

  const expandPage = () => {
    const next = growNotebookHeight(padHeight);
    if (next === padHeight) return;
    setPadHeight(next);
    window.requestAnimationFrame(() => {
      const sc = scrollRef.current;
      if (sc) sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });
    });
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
    setInkPixels(0);
    repaintLayer();
  };

  const confirm = () => {
    const layer = strokeLayerRef.current;
    if (!layer) return;
    primeAudioContext();

    // Tight-crop around actual ink so even long handwritten notes stay razor sharp for Gemini Vision!
    const bounds = computeStrokeCropBounds(strokesRef.current, NOTEBOOK_WIDTH, padHeight, 44) ?? {
      x: 0,
      y: 0,
      w: NOTEBOOK_WIDTH,
      h: Math.min(padHeight, 640),
    };
    const fit = fitWithinMaxEdge(bounds.w, bounds.h, 1024);

    // Cropped transparent stroke layer
    const croppedStroke = document.createElement('canvas');
    croppedStroke.width = fit.w;
    croppedStroke.height = fit.h;
    const csCtx = croppedStroke.getContext('2d', { willReadFrequently: true })!;
    csCtx.drawImage(layer, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, fit.w, fit.h);
    const data = csCtx.getImageData(0, 0, fit.w, fit.h).data;

    const result = buildStrokeCutout(data, fit.w, fit.h, strokesRef.current, {
      png: rgbaToPng,
      compositeJpeg: () => {
        const out = document.createElement('canvas');
        out.width = fit.w;
        out.height = fit.h;
        const octx = out.getContext('2d')!;
        paintNotebookBackdrop(octx, fit.w, fit.h, paperStyle);
        octx.drawImage(croppedStroke, 0, 0);
        return out.toDataURL('image/jpeg', 0.88);
      },
    });
    if (!result) return;

    onConfirm({
      rawCropDataUrl: result.rawCropDataUrl,
      cutout: result.cutout,
      intent: mode === 'companion' ? 'character' : 'study_note',
      userNote: userNote.trim(),
    });
  };

  const ready = inkPixels >= MIN_INK_PIXELS;
  const canGrow = padHeight < NOTEBOOK_MAX_HEIGHT;

  return (
    <div className="pad-fullscreen">
      {/* Slim Top Bar */}
      <header className="pad-header">
        <button type="button" className="mini-btn" onClick={onCancel}>
          Cancel
        </button>
        <span className="pad-title">Notebook Canvas</span>
        <div className="row gap-6">
          <button
            type="button"
            className="mini-btn"
            onClick={() => setPaperStyle((s) => (s === 'paper' ? 'dark' : 'paper'))}
            title="Switch light paper / dark board"
          >
            {paperStyle === 'paper' ? 'Dark' : 'Paper'}
          </button>
          <button type="button" className="btn primary pad-send-btn" disabled={!ready} onClick={confirm}>
            Send
          </button>
        </div>
      </header>

      {/* Compact Floating Toolbar */}
      <div className="pad-toolbar" role="toolbar" aria-label="Notebook tools">
        {PENS.map((p) => {
          const col = paperStyle === 'dark' ? p.color : p.paperColor;
          const active = tool === 'draw' && penId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              className={`pad-swatch-btn ${active ? 'active' : ''}`}
              aria-label={p.label}
              onClick={() => {
                setPenId(p.id);
                setTool('draw');
              }}
            >
              <span className="swatch" style={{ background: col }} />
            </button>
          );
        })}

        <button
          type="button"
          className={`mini-btn ${tool === 'erase' ? 'active-chip' : ''}`}
          onClick={() => setTool((t) => (t === 'erase' ? 'draw' : 'erase'))}
        >
          Eraser
        </button>
        <button
          type="button"
          className={`mini-btn ${tool === 'scroll' ? 'active-chip' : ''}`}
          onClick={() => setTool((t) => (t === 'scroll' ? 'draw' : 'scroll'))}
          title="Switch to Scroll mode to pan long pages"
        >
          {tool === 'scroll' ? 'Scrolling' : 'Pan'}
        </button>
        <button
          type="button"
          className="mini-btn"
          onClick={() => setSize((s) => (s === 'fine' ? 'bold' : 'fine'))}
        >
          {size === 'fine' ? 'Fine' : 'Bold'}
        </button>
        <button type="button" className="mini-btn" onClick={undo} disabled={strokeCount === 0}>
          Undo
        </button>
        <button type="button" className="mini-btn" onClick={clear} disabled={strokeCount === 0}>
          Clear
        </button>
      </div>

      {/* Expandable Full-Height Scrollable Page */}
      <div ref={scrollRef} className="pad-scroll-area">
        <canvas
          ref={viewRef}
          className={`pad-canvas ${tool === 'scroll' ? 'panning' : ''}`}
          width={NOTEBOOK_WIDTH}
          height={padHeight}
          style={{ touchAction: tool === 'scroll' ? 'pan-y' : 'none' }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          aria-label="Expandable notebook drawing canvas"
        />
        {canGrow && (
          <div className="pad-grow-row">
            <button type="button" className="pad-grow-btn" onClick={expandPage}>
              + Add More Writing Space
            </button>
          </div>
        )}
      </div>

      {/* Clean Single-Line Optional Caption Bar */}
      <div className="pad-footer">
        <input
          type="text"
          className="composer-text grow"
          placeholder="Optional note or instruction (leave blank to just read/animate what you wrote)"
          value={userNote}
          onChange={(e) => setUserNote(e.target.value)}
        />
      </div>
    </div>
  );
}
