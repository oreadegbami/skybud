# Spec 01: On-Device Lined-Paper Ink Extractor & Expandable Notebook

## EARS Requirements
- **REQ-1.1:** WHEN a user writes or draws on the in-app Notebook Pad, THE SYSTEM SHALL provide a full-screen (`100dvh`) vertically expandable canvas up to `3200px` with Draw/Pan switching.
- **REQ-1.2:** WHEN exporting strokes from an expanded notebook page, THE SYSTEM SHALL tight-crop around ink bounds with padding and scale to `<= 1024px` JPEG so handwriting stays legible for Gemini Vision.
- **REQ-1.3:** WHEN processing a cropped phone photo of ruled notebook paper, THE SYSTEM SHALL normalize illumination per RGB channel, deskew rulings (`-12°` to `+12°`), and suppress horizontal lines while preserving pen ink.
