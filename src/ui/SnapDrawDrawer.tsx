import React, { useEffect, useRef, useState } from 'react';

export interface SnapDrawDrawerProps {
  initialTab?: 'draw' | 'snap';
  onAttachImage: (dataUrl: string, defaultPrompt?: string) => void;
  onClose: () => void;
}

/**
 * Cohesive Obsidian Studio Sketch & Snap Drawer:
 * Replaces the legacy neon-cyan/navy modal so drawing on dark graph paper or
 * snapping a real notebook photo matches the #000000 animation theater seamlessly.
 */
export const SnapDrawDrawer: React.FC<SnapDrawDrawerProps> = ({
  initialTab = 'draw',
  onAttachImage,
  onClose,
}) => {
  const [tab, setTab] = useState<'draw' | 'snap'>(initialTab);
  const [inkColor, setInkColor] = useState<string>('#60a5fa');
  const [hasStrokes, setHasStrokes] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<boolean>(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const paintNotebookGrid = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#070709';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    const step = 28;
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  };

  useEffect(() => {
    if (tab !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintNotebookGrid(ctx, w, h);
    setHasStrokes(false);
  }, [tab]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPtRef.current = getPos(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const pt = getPos(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPtRef.current = pt;
    if (!hasStrokes) setHasStrokes(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    paintNotebookGrid(ctx, Math.round(rect.width), Math.round(rect.height));
    setHasStrokes(false);
  };

  const handleUseSketch = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    onAttachImage(dataUrl, 'Explain and animate my sketch step-by-step');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onAttachImage(reader.result, 'Explain this notebook diagram visually');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="studio-modal-backdrop" role="dialog" aria-modal="true" aria-label="Sketch or Snap Page">
      <div className="studio-modal-card">
        <div className="studio-modal-header">
          <div className="studio-tab-group">
            <button
              type="button"
              className={`ghost-btn ${tab === 'draw' ? 'is-active' : ''}`}
              onClick={() => setTab('draw')}
            >
              ✎ Draw on Pad
            </button>
            <button
              type="button"
              className={`ghost-btn ${tab === 'snap' ? 'is-active' : ''}`}
              onClick={() => setTab('snap')}
            >
              ◎ Snap / Upload Photo
            </button>
          </div>
          <button type="button" className="ghost-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={handleFileChange}
        />

        {tab === 'draw' ? (
          <div className="studio-draw-body">
            <div className="ink-palette-row">
              <span className="ink-label">Ink:</span>
              {['#60a5fa', '#d97757', '#34d399', '#f472b6', '#f7f5ee'].map((col) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`Select ink color ${col}`}
                  className={`ink-swatch ${inkColor === col ? 'is-selected' : ''}`}
                  style={{ backgroundColor: col }}
                  onClick={() => setInkColor(col)}
                />
              ))}
              <button type="button" className="ghost-btn" onClick={handleClearCanvas} style={{ marginLeft: 'auto' }}>
                Clear
              </button>
            </div>

            <canvas
              ref={canvasRef}
              className="studio-sketch-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />

            <div className="studio-modal-footer">
              <button
                type="button"
                className="primary-studio-btn"
                disabled={!hasStrokes}
                onClick={handleUseSketch}
              >
                Animate & Explain Sketch →
              </button>
            </div>
          </div>
        ) : (
          <div className="studio-snap-body">
            <p className="studio-snap-hint">
              Snap any handwritten equation, circuit schematic, biology diagram, or class note—SkyBud will lift it onto the stage and narrate it beat by beat.
            </p>
            <div className="studio-snap-actions">
              <button
                type="button"
                className="primary-studio-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                Open Camera / Choose Photo
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
