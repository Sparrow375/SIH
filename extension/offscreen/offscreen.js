/**
 * PrivacyLens - Offscreen Canvas & Redaction Processor (Self-Contained MV3 Bundle)
 * Operates in MV3 offscreen context with full Canvas and DOM access.
 * Performs client-side irreversible pixel redaction, privacy badges, and Set-of-Mark overlays.
 */

// --- 1. BOUNDING BOX & FUSION UTILITIES ---

function calculateIoU(boxA, boxB) {
  if (!boxA || !boxB) return 0;
  const xA = Math.max(boxA.x, boxB.x);
  const yA = Math.max(boxA.y, boxB.y);
  const xB = Math.min(boxA.x + boxA.width, boxB.x + boxB.width);
  const yB = Math.min(boxA.y + boxA.height, boxB.y + boxB.height);

  const interWidth = Math.max(0, xB - xA);
  const interHeight = Math.max(0, yB - yA);
  const interArea = interWidth * interHeight;

  if (interArea === 0) return 0;

  const areaA = boxA.width * boxA.height;
  const areaB = boxB.width * boxB.height;
  const unionArea = areaA + areaB - interArea;

  return unionArea > 0 ? interArea / unionArea : 0;
}

function isContainedOrOverlapping(boxA, boxB, threshold = 0.25) {
  if (!boxA || !boxB) return false;
  const xA = Math.max(boxA.x, boxB.x);
  const yA = Math.max(boxA.y, boxB.y);
  const xB = Math.min(boxA.x + boxA.width, boxB.x + boxB.width);
  const yB = Math.min(boxA.y + boxA.height, boxB.y + boxB.height);

  const interWidth = Math.max(0, xB - xA);
  const interHeight = Math.max(0, yB - yA);
  const interArea = interWidth * interHeight;

  if (interArea === 0) return false;

  const areaA = boxA.width * boxA.height;
  const areaB = boxB.width * boxB.height;
  const minArea = Math.min(areaA, areaB);

  return (interArea / minArea) >= threshold;
}

function mergeBoxes(boxA, boxB) {
  const minX = Math.min(boxA.x, boxB.x);
  const minY = Math.min(boxA.y, boxB.y);
  const maxX = Math.max(boxA.x + boxA.width, boxB.x + boxB.width);
  const maxY = Math.max(boxA.y + boxA.height, boxB.y + boxB.height);

  return {
    x: Math.round(minX),
    y: Math.round(minY),
    width: Math.round(maxX - minX),
    height: Math.round(maxY - minY)
  };
}

function applyPadding(bbox, padding = 5, maxWidth = 3840, maxHeight = 2160) {
  const x = Math.max(0, bbox.x - padding);
  const y = Math.max(0, bbox.y - padding);
  const right = Math.min(maxWidth, bbox.x + bbox.width + padding);
  const bottom = Math.min(maxHeight, bbox.y + bbox.height + padding);

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(Math.max(10, right - x)),
    height: Math.round(Math.max(10, bottom - y))
  };
}

function fuseDetections(
  layer1Detections = [],
  layer2Detections = [],
  layer3Detections = [],
  layer4Detections = [],
  viewport = { width: 1920, height: 1080 }
) {
  const allDetections = [
    ...(layer1Detections || []),
    ...(layer2Detections || []),
    ...(layer3Detections || []),
    ...(layer4Detections || [])
  ];

  const layerCounts = {
    LAYER_1_DOM: (layer1Detections || []).length,
    LAYER_2_REGEX: (layer2Detections || []).length,
    LAYER_3_NER: (layer3Detections || []).length,
    LAYER_4_FACE: (layer4Detections || []).length
  };

  if (allDetections.length === 0) {
    return {
      redactionRegions: [],
      metrics: {
        totalDetected: 0,
        fusedCount: 0,
        layerCounts
      }
    };
  }

  const severityRank = {
    CRITICAL: 4,
    HIGH: 3,
    MEDIUM: 2,
    LOW: 1
  };

  const sorted = [...allDetections].sort((a, b) => {
    const sDiff = (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
    if (sDiff !== 0) return sDiff;
    return (b.confidence || 0.9) - (a.confidence || 0.9);
  });

  const merged = [];
  const visited = new Set();

  for (let i = 0; i < sorted.length; i++) {
    if (visited.has(i)) continue;

    let current = { ...sorted[i] };
    visited.add(i);

    for (let j = i + 1; j < sorted.length; j++) {
      if (visited.has(j)) continue;

      const other = sorted[j];
      const iou = calculateIoU(current.bbox, other.bbox);
      const isOverlap = isContainedOrOverlapping(current.bbox, other.bbox, 0.2);

      if (iou > 0.3 || isOverlap) {
        current.bbox = mergeBoxes(current.bbox, other.bbox);
        current.confidence = Math.max(current.confidence || 0.9, other.confidence || 0.9);
        if ((severityRank[other.severity] || 0) > (severityRank[current.severity] || 0)) {
          current.severity = other.severity;
          current.type = other.type;
          current.badgeText = other.badgeText;
          current.badgeColor = other.badgeColor;
        }
        visited.add(j);
      }
    }

    current.bbox = applyPadding(current.bbox, 5, viewport.width || 1920, viewport.height || 1080);
    merged.push(current);
  }

  return {
    redactionRegions: merged,
    metrics: {
      totalDetected: allDetections.length,
      fusedCount: merged.length,
      layerCounts
    }
  };
}

// --- 2. REDACTION & SOM CANVAS ENGINE ---

class RedactionEngine {
  constructor(width = 1920, height = 1080) {
    if (typeof document !== 'undefined') {
      const existing = document.getElementById('offscreen-canvas');
      this.canvas = existing || document.createElement('canvas');
      this.canvas.width = width;
      this.canvas.height = height;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    } else {
      const offscreen = new OffscreenCanvas(width, height);
      this.canvas = offscreen;
      this.ctx = offscreen.getContext('2d', { willReadFrequently: true });
    }
  }

  get width() {
    return this.canvas.width;
  }

  get height() {
    return this.canvas.height;
  }

  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  async drawImageSource(imageSource) {
    if (typeof imageSource === 'string') {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = imageSource;
      });
      this.resize(img.width, img.height);
      this.ctx.drawImage(img, 0, 0);
    } else {
      const src = imageSource;
      const w = src.width || src.videoWidth || this.canvas.width;
      const h = src.height || src.videoHeight || this.canvas.height;
      this.resize(w, h);
      this.ctx.drawImage(imageSource, 0, 0, w, h);
    }
  }

  applyPixelation(x, y, width, height, blockSize = 16) {
    const rx = Math.max(0, Math.floor(x));
    const ry = Math.max(0, Math.floor(y));
    const rw = Math.min(this.canvas.width - rx, Math.ceil(width));
    const rh = Math.min(this.canvas.height - ry, Math.ceil(height));

    if (rw <= 0 || rh <= 0) return;

    try {
      const imgData = this.ctx.getImageData(rx, ry, rw, rh);
      const data = imgData.data;

      for (let py = 0; py < rh; py += blockSize) {
        for (let px = 0; px < rw; px += blockSize) {
          let r = 0, g = 0, b = 0, count = 0;

          for (let dy = 0; dy < blockSize && py + dy < rh; dy++) {
            for (let dx = 0; dx < blockSize && px + dx < rw; dx++) {
              const idx = ((py + dy) * rw + (px + dx)) * 4;
              r += data[idx];
              g += data[idx + 1];
              b += data[idx + 2];
              count++;
            }
          }

          r = Math.floor(r / count);
          g = Math.floor(g / count);
          b = Math.floor(b / count);

          for (let dy = 0; dy < blockSize && py + dy < rh; dy++) {
            for (let dx = 0; dx < blockSize && px + dx < rw; dx++) {
              const idx = ((py + dy) * rw + (px + dx)) * 4;
              data[idx] = r;
              data[idx + 1] = g;
              data[idx + 2] = b;
            }
          }
        }
      }
      this.ctx.putImageData(imgData, rx, ry);
    } catch (e) {
      console.warn('[RedactionEngine] Pixelation fallback:', e);
      this.ctx.fillStyle = '#0F172A';
      this.ctx.fillRect(rx, ry, rw, rh);
    }
  }

  applySolidBadgeRedaction(target) {
    const { x, y, width, height } = target.bbox;
    const rx = Math.max(0, Math.floor(x));
    const ry = Math.max(0, Math.floor(y));
    const rw = Math.min(this.canvas.width - rx, Math.ceil(width));
    const rh = Math.min(this.canvas.height - ry, Math.ceil(height));

    if (rw <= 0 || rh <= 0) return;

    this.ctx.save();
    this.ctx.fillStyle = '#0B0F19';
    this.ctx.fillRect(rx, ry, rw, rh);

    const borderCol = target.badgeColor || '#EF4444';
    this.ctx.strokeStyle = borderCol;
    this.ctx.lineWidth = 2;
    this.ctx.strokeRect(rx, ry, rw, rh);

    const labelText = `[REDACTED: ${target.badgeText || target.type}]`;
    const fontSize = Math.max(10, Math.min(14, Math.floor(rh * 0.55)));
    this.ctx.font = `bold ${fontSize}px "Segoe UI", Inter, system-ui, sans-serif`;
    this.ctx.textBaseline = 'middle';
    this.ctx.textAlign = 'center';

    const textMetrics = this.ctx.measureText(labelText);
    const textWidth = textMetrics.width + 12;
    const textHeight = fontSize + 6;

    const centerX = rx + rw / 2;
    const centerY = ry + rh / 2;

    if (rw > textWidth && rh > textHeight) {
      this.ctx.fillStyle = borderCol;
      this.drawRoundedRect(centerX - textWidth / 2, centerY - textHeight / 2, textWidth, textHeight, 4);
      this.ctx.fill();

      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.fillText(labelText, centerX, centerY);
    } else {
      this.ctx.fillStyle = borderCol;
      this.ctx.fillText(`[REDACTED]`, centerX, centerY);
    }

    this.ctx.restore();
  }

  applySetOfMarks(elements) {
    if (!elements || elements.length === 0) return;

    this.ctx.save();

    elements.forEach((el) => {
      const { x, y, width, height } = el.bbox;
      if (width <= 0 || height <= 0) return;

      const markerColor = '#06B6D4';
      const markerText = `[${el.id}]`;

      this.ctx.strokeStyle = 'rgba(6, 182, 212, 0.65)';
      this.ctx.lineWidth = 1.5;
      this.ctx.setLineDash([4, 2]);
      this.ctx.strokeRect(x, y, width, height);
      this.ctx.setLineDash([]);

      const badgeFontSize = 11;
      this.ctx.font = `bold ${badgeFontSize}px monospace, system-ui`;
      const textMetrics = this.ctx.measureText(markerText);
      const badgeW = textMetrics.width + 8;
      const badgeH = badgeFontSize + 6;

      const badgeX = Math.max(2, x);
      const badgeY = Math.max(2, y - badgeH + 2);

      this.ctx.fillStyle = markerColor;
      this.drawRoundedRect(badgeX, badgeY, badgeW, badgeH, 3);
      this.ctx.fill();

      this.ctx.fillStyle = '#000000';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(markerText, badgeX + badgeW / 2, badgeY + badgeH / 2);
    });

    this.ctx.restore();
  }

  process(redactionTargets = [], somElements = []) {
    for (const target of redactionTargets) {
      if (target.type === 'FACE' || target.method === 'PIXELATE') {
        this.applyPixelation(target.bbox.x, target.bbox.y, target.bbox.width, target.bbox.height, 14);
        this.ctx.save();
        this.ctx.strokeStyle = '#EC4899';
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(target.bbox.x, target.bbox.y, target.bbox.width, target.bbox.height);
        this.ctx.restore();
      } else {
        this.applySolidBadgeRedaction(target);
      }
    }

    this.applySetOfMarks(somElements);
  }

  toDataURL() {
    return this.canvas.toDataURL('image/png');
  }

  drawRoundedRect(x, y, w, h, r) {
    this.ctx.beginPath();
    this.ctx.moveTo(x + r, y);
    this.ctx.lineTo(x + w - r, y);
    this.ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    this.ctx.lineTo(x + w, y + h - r);
    this.ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    this.ctx.lineTo(x + r, y + h);
    this.ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    this.ctx.lineTo(x, y + r);
    this.ctx.quadraticCurveTo(x, y, x + r, y);
    this.ctx.closePath();
  }
}

// --- 3. MESSAGE LISTENER & RUNTIME EXECUTION ---

console.log('[PrivacyLens] Self-contained Offscreen processor initialized');

const engine = new RedactionEngine();

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== 'offscreen') return;

  const { action, payload } = message;

  if (action === 'PROCESS_SCREENSHOT_REDACTION') {
    processRedactionRequest(payload)
      .then((res) => {
        sendResponse({ success: true, ...res });
      })
      .catch((err) => {
        console.error('[Offscreen] Redaction error:', err);
        sendResponse({ success: false, error: err.message });
      });
    return true; // Keep response channel open
  }
});

async function processRedactionRequest(payload) {
  const t0 = performance.now();
  const {
    rawScreenshotUrl,
    layer1Detections = [],
    layer2Detections = [],
    layer3Detections = [],
    layer4Detections = [],
    somElements = [],
    viewport = { width: 1920, height: 1080 }
  } = payload;

  await engine.drawImageSource(rawScreenshotUrl);

  const canvasW = engine.width;
  const canvasH = engine.height;
  const scaleX = (viewport.width && viewport.width > 0 && Math.abs(canvasW - viewport.width) > 2) ? (canvasW / viewport.width) : 1;
  const scaleY = (viewport.height && viewport.height > 0 && Math.abs(canvasH - viewport.height) > 2) ? (canvasH / viewport.height) : 1;

  const scaleBBox = (item) => {
    if (!item || !item.bbox) return item;
    return {
      ...item,
      bbox: {
        x: Math.round(item.bbox.x * scaleX),
        y: Math.round(item.bbox.y * scaleY),
        width: Math.round(item.bbox.width * scaleX),
        height: Math.round(item.bbox.height * scaleY)
      }
    };
  };

  const scaledL1 = layer1Detections.map(scaleBBox);
  const scaledL2 = layer2Detections.map(scaleBBox);
  const scaledL3 = layer3Detections.map(scaleBBox);
  const scaledL4 = layer4Detections.map(scaleBBox);
  const scaledSom = somElements.map(scaleBBox);

  const { redactionRegions, metrics } = fuseDetections(
    scaledL1,
    scaledL2,
    scaledL3,
    scaledL4,
    { width: canvasW, height: canvasH }
  );

  const safeSoMElements = scaledSom.filter((som) => {
    return !redactionRegions.some((red) => {
      const xOverlap = Math.max(0, Math.min(som.bbox.x + som.bbox.width, red.bbox.x + red.bbox.width) - Math.max(som.bbox.x, red.bbox.x));
      const yOverlap = Math.max(0, Math.min(som.bbox.y + som.bbox.height, red.bbox.y + red.bbox.height) - Math.max(som.bbox.y, red.bbox.y));
      return (xOverlap * yOverlap) > 0;
    });
  });

  engine.process(redactionRegions, safeSoMElements);

  const redactedPngBase64 = engine.toDataURL();
  const processingTimeMs = Math.round(performance.now() - t0);

  return {
    redactedImageBase64: redactedPngBase64,
    redactionManifest: redactionRegions,
    somElements: safeSoMElements,
    metrics: {
      ...metrics,
      processingTimeMs
    }
  };
}
