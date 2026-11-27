# Spec 01: On-Device Lined-Paper Ink Extractor

## EARS Requirements
- **REQ-1.1:** WHEN a user captures or uploads a phone photo of a lined or plain notebook page, THE SYSTEM SHALL allow a touch-friendly finger crop around a single sketch before processing.
- **REQ-1.2:** WHEN processing a cropped region with uneven lighting or shadows, THE SYSTEM SHALL normalize illumination per RGB channel so shadows do not trigger false ink detections.
- **REQ-1.3:** WHEN processing blue or black pen ink on ruled notebook paper, THE SYSTEM SHALL estimate local ruling tilt (`-12°` to `+12°`) and subtract capped horizontal row baselines so printed rules are suppressed while darker horizontal pen strokes survive.
- **REQ-1.4:** WHEN the user adjusts the "Clean Lines" sensitivity slider, THE SYSTEM SHALL re-threshold and preview the lifted transparent ink cutout within `250 ms`.
- **REQ-1.5:** WHEN preparing an image for `/api/*`, THE SYSTEM SHALL compress the cropped bitmap to `<= 1024px` max edge and `< 500 KB` JPEG so Vercel's 4.5 MB request limit is never exceeded.
