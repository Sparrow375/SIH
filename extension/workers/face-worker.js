/**
 * PrivacyLens - Visual Face Detection Web Worker (Layer 4)
 * Analyzes captured image bitmaps and screen frames to detect human faces
 * and profile photos for visual redaction (Gaussian blur / mosaic masking).
 */

let faceDetector = null;
let isInitializing = false;

/**
 * Initializes MediaPipe Tasks Vision Face Detector
 */
async function initializeFaceDetector() {
  if (faceDetector) return faceDetector;
  if (isInitializing) return null;

  isInitializing = true;
  try {
    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18');
    const { FaceDetector, FilesetResolver } = vision;

    const wasmFileset = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
    );

    faceDetector = await FaceDetector.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
        delegate: 'GPU'
      },
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.5
    });

    self.postMessage({ type: 'STATUS', status: 'FACE_DETECTOR_READY' });
    isInitializing = false;
    return faceDetector;
  } catch (err) {
    console.warn('[Face Worker] MediaPipe GPU init failed, falling back to heuristic/CPU face scanner:', err);
    isInitializing = false;
    return null;
  }
}

/**
 * Fallback skin-region & circular avatar detector for profile pictures and ID photos
 */
function heuristicAvatarDetector(imageData) {
  const { data, width, height } = imageData;
  const detections = [];

  // Look for circular / square profile avatar clusters (e.g. 60x60 to 300x300 regions)
  // Check for common avatar/photo aspect ratios and skin color distribution
  const step = 24;
  for (let y = 0; y < height - 60; y += step) {
    for (let x = 0; x < width - 60; x += step) {
      let skinPixels = 0;
      let totalSampled = 0;
      const boxSize = 80;

      for (let dy = 0; dy < boxSize && (y + dy) < height; dy += 8) {
        for (let dx = 0; dx < boxSize && (x + dx) < width; dx += 8) {
          const idx = ((y + dy) * width + (x + dx)) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          // Normalized skin tone heuristic (RGB color space rule)
          if (r > 60 && g > 40 && b > 20 && (r - g) > 10 && r > b && (Math.max(r, g, b) - Math.min(r, g, b)) > 15) {
            skinPixels++;
          }
          totalSampled++;
        }
      }

      const skinRatio = totalSampled > 0 ? skinPixels / totalSampled : 0;
      if (skinRatio > 0.45) {
        detections.push({
          bbox: {
            x: Math.max(0, x - 10),
            y: Math.max(0, y - 10),
            width: Math.min(width - x, boxSize + 20),
            height: Math.min(height - y, boxSize + 20)
          },
          confidence: 0.72
        });
        x += boxSize; // Skip ahead
      }
    }
  }

  return detections;
}

/**
 * Detects faces in image payload
 */
async function detectFaces(imageBitmap, imageData) {
  const t0 = performance.now();
  let faces = [];

  try {
    const detector = await initializeFaceDetector();

    if (detector && imageBitmap) {
      const results = detector.detect(imageBitmap);
      if (results && results.detections) {
        faces = results.detections.map((d, i) => {
          const b = d.boundingBox;
          return {
            id: `L4_FACE_${i + 1}`,
            type: 'FACE',
            category: 'BIOMETRIC',
            severity: 'CRITICAL',
            confidence: Math.round((d.categories[0]?.score || 0.9) * 100) / 100,
            layer: 'LAYER_4_FACE',
            bbox: {
              x: Math.round(b.originX),
              y: Math.round(b.originY),
              width: Math.round(b.width),
              height: Math.round(b.height)
            },
            badgeText: 'FACE',
            badgeColor: '#EC4899',
            method: 'BLUR'
          };
        });
      }
    } else if (imageData) {
      const heuristicFaces = heuristicAvatarDetector(imageData);
      faces = heuristicFaces.map((d, i) => ({
        id: `L4_AVATAR_${i + 1}`,
        type: 'FACE',
        category: 'BIOMETRIC',
        severity: 'CRITICAL',
        confidence: d.confidence,
        layer: 'LAYER_4_FACE',
        bbox: d.bbox,
        badgeText: 'FACE_AVATAR',
        badgeColor: '#EC4899',
        method: 'BLUR'
      }));
    }
  } catch (err) {
    console.warn('[Face Worker] Detection error:', err);
  }

  const durationMs = Math.round(performance.now() - t0);
  return { faces, durationMs };
}

self.onmessage = async (e) => {
  const { id, type, payload } = e.data;

  if (type === 'INIT') {
    await initializeFaceDetector();
    self.postMessage({ id, type: 'INIT_COMPLETE' });
  } else if (type === 'DETECT_FACES') {
    const result = await detectFaces(payload.imageBitmap, payload.imageData);
    self.postMessage({ id, type: 'FACE_RESULT', result });
  }
};
