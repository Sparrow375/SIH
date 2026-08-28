/**
 * PrivacyLens - Visual Redaction & Set-of-Mark (SoM) Engine
 * Renders irreversible pixel-level masking, privacy badges, and numbered
 * Set-of-Mark (SoM) annotations on client-side Canvas before any network dispatch.
 */

class RedactionEngine {
  constructor(width = 1920, height = 1080) {
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = width;
      this.canvas.height = height;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    } else {
      // In offscreen / worker context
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

  /**
   * Resize canvas if image dimensions differ
   */
  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  /**
   * Loads image or image bitmap onto canvas
   */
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

  /**
   * Applies Gaussian/mosaic pixelation directly to a region
   */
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

          // Average block colors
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

          // Fill block with averaged color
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
      console.warn('[RedactionEngine] Pixelation fallback to solid block:', e);
      this.ctx.fillStyle = '#0F172A';
      this.ctx.fillRect(rx, ry, rw, rh);
    }
  }

  /**
   * Applies solid badge redaction (Permanent pixel overwrite with label)
   */
  applySolidBadgeRedaction(target) {
    const { x, y, width, height } = target.bbox;
    const rx = Math.max(0, Math.floor(x));
    const ry = Math.max(0, Math.floor(y));
    const rw = Math.min(this.canvas.width - rx, Math.ceil(width));
    const rh = Math.min(this.canvas.height - ry, Math.ceil(height));

    if (rw <= 0 || rh <= 0) return;

    // 1. Permanent pixel blackout/fill
    this.ctx.save();
    this.ctx.fillStyle = '#0B0F19'; // Deep non-reflective slate
    this.ctx.fillRect(rx, ry, rw, rh);

    // 2. High-visibility border
    const borderCol = target.badgeColor || '#EF4444';
    this.ctx.strokeStyle = borderCol;
    this.ctx.lineWidth = 2;
    this.ctx.strokeRect(rx, ry, rw, rh);

    // 3. Render badge label
    const labelText = `[REDACTED: ${target.badgeText || target.type}]`;
    const fontSize = Math.max(10, Math.min(14, Math.floor(rh * 0.55)));
    this.ctx.font = `bold ${fontSize}px "Segoe UI", Inter, system-ui, sans-serif`;
    this.ctx.textBaseline = 'middle';
    this.ctx.textAlign = 'center';

    // Badge background tag inside the box if large enough, or on top
    const textMetrics = this.ctx.measureText(labelText);
    const textWidth = textMetrics.width + 12;
    const textHeight = fontSize + 6;

    const centerX = rx + rw / 2;
    const centerY = ry + rh / 2;

    if (rw > textWidth && rh > textHeight) {
      // Draw centered pill inside
      this.ctx.fillStyle = borderCol;
      this.drawRoundedRect(centerX - textWidth / 2, centerY - textHeight / 2, textWidth, textHeight, 4);
      this.ctx.fill();

      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.fillText(labelText, centerX, centerY);
    } else {
      // Compact badge
      this.ctx.fillStyle = borderCol;
      this.ctx.fillText(`[REDACTED]`, centerX, centerY);
    }

    this.ctx.restore();
  }

  /**
   * Renders Set-of-Mark (SoM) interactive element markers
   * Numbered neon badges [1], [2], [3] placed at the top-left of interactive elements
   */
  applySetOfMarks(elements) {
    if (!elements || elements.length === 0) return;

    this.ctx.save();

    elements.forEach((el) => {
      const { x, y, width, height } = el.bbox;
      if (width <= 0 || height <= 0) return;

      const markerColor = '#06B6D4'; // Cyan neon for interactive UI markers
      const markerText = `[${el.id}]`;

      // 1. Subtle outline around the interactive element
      this.ctx.strokeStyle = 'rgba(6, 182, 212, 0.65)';
      this.ctx.lineWidth = 1.5;
      this.ctx.setLineDash([4, 2]);
      this.ctx.strokeRect(x, y, width, height);
      this.ctx.setLineDash([]);

      // 2. High-contrast SoM Marker Badge at top-left corner
      const badgeFontSize = 11;
      this.ctx.font = `bold ${badgeFontSize}px monospace, system-ui`;
      const textMetrics = this.ctx.measureText(markerText);
      const badgeW = textMetrics.width + 8;
      const badgeH = badgeFontSize + 6;

      const badgeX = Math.max(2, x);
      const badgeY = Math.max(2, y - badgeH + 2);

      // Badge background
      this.ctx.fillStyle = markerColor;
      this.drawRoundedRect(badgeX, badgeY, badgeW, badgeH, 3);
      this.ctx.fill();

      // Badge text
      this.ctx.fillStyle = '#000000';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(markerText, badgeX + badgeW / 2, badgeY + badgeH / 2);
    });

    this.ctx.restore();
  }

  /**
   * Executes the full redaction and annotation pipeline on the canvas
   */
  process(redactionTargets = [], somElements = []) {
    // 1. Apply Redactions
    for (const target of redactionTargets) {
      if (target.type === 'FACE' || target.method === 'PIXELATE') {
        this.applyPixelation(target.bbox.x, target.bbox.y, target.bbox.width, target.bbox.height, 14);
        // Overlay privacy border and badge
        this.ctx.save();
        this.ctx.strokeStyle = '#EC4899'; // Pink border for face redaction
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(target.bbox.x, target.bbox.y, target.bbox.width, target.bbox.height);
        this.ctx.restore();
      } else {
        this.applySolidBadgeRedaction(target);
      }
    }

    // 2. Overlay Set-of-Mark annotations on non-sensitive interactive elements
    this.applySetOfMarks(somElements);
  }

  /**
   * Exports sanitized canvas to lossless PNG base64 string
   */
  toDataURL() {
    return this.canvas.toDataURL('image/png');
  }

  /**
   * Exports sanitized canvas to PNG Blob
   */
  async toBlob() {
    if (this.canvas.convertToBlob) {
      return this.canvas.convertToBlob({ type: 'image/png' });
    }
    return new Promise((resolve) => {
      this.canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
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

if (typeof window !== 'undefined') {
  window.RedactionEngine = RedactionEngine;
}
