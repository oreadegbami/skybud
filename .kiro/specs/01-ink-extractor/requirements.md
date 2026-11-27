# Spec 01: On-Device Lined-Paper Ink Extractor & Expandable Notebook

- **REQ-1.1:** WHEN processing a phone photo of lined notebook paper, `extractInkFromRgba()` SHALL normalize illumination per RGB channel, deskew rulings (`-12°..+12°`), and suppress horizontal rules while preserving dark pen strokes.
- **REQ-1.2:** WHEN exporting strokes from an expanded notebook pad (up to `3200px` tall), `computeStrokeCropBounds()` and `fitWithinMaxEdge()` SHALL tight-crop around pen ink and cap dimensions at `<= 1024px`.
