/**
 * PrivacyLens - Offscreen Canvas & Redaction Processor
 * Operates in MV3 offscreen context with full Canvas and DOM access.
 * Applies visual redaction, Gaussian blur, badges, and Set-of-Mark annotations.
 */

import { RedactionEngine } from '../privacy/redaction-engine.js';
import { fuseDetections } from '../privacy/sanitizer.js';

console.log('[PrivacyLens] Offscreen processor loaded');

const engine = new RedactionEngine();

/**
 * Handles messages from the background service worker
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== 'offscreen') return;

  const { action, payload, id } = message;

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

/**
 * Processes screenshot image, applies multi-layer PII redactions and Set-of-Mark annotations
 */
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

  // 1. Draw raw screenshot onto canvas
  await engine.drawImageSource(rawScreenshotUrl);

  // 2. Perform multi-layer fusion and IoU deduplication
  const { redactionRegions, metrics } = fuseDetections(
    layer1Detections,
    layer2Detections,
    layer3Detections,
    layer4Detections,
    viewport
  );

  // 3. Filter SoM elements that overlap with redacted regions so we don't annotate masked PII
  const safeSoMElements = somElements.filter((som) => {
    return !redactionRegions.some((red) => {
      const xOverlap = Math.max(0, Math.min(som.bbox.x + som.bbox.width, red.bbox.x + red.bbox.width) - Math.max(som.bbox.x, red.bbox.x));
      const yOverlap = Math.max(0, Math.min(som.bbox.y + som.bbox.height, red.bbox.y + red.bbox.height) - Math.max(som.bbox.y, red.bbox.y));
      return (xOverlap * yOverlap) > 0;
    });
  });

  // 4. Apply permanent visual redactions & Set-of-Mark overlays
  engine.process(redactionRegions, safeSoMElements);

  // 5. Export lossless PNG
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
