/**
 * PrivacyLens - Multi-Layer Sanitizer & Bounding Box Fusion Engine
 * Combines detections from Layer 1 (DOM Semantic), Layer 2 (Regex Text Range),
 * Layer 3 (NER), and Layer 4 (Face Detection), performs IoU bounding box fusion,
 * applies safety margins, and generates the redaction manifest.
 */

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectedEntity {
  id: string;
  type: string;
  category: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  confidence: number;
  layer: 'LAYER_1_DOM' | 'LAYER_2_REGEX' | 'LAYER_3_NER' | 'LAYER_4_FACE';
  bbox: BoundingBox;
  badgeText: string;
  badgeColor: string;
  previewMasked?: string;
  elementSelector?: string;
}

/**
 * Calculates the Intersection over Union (IoU) of two bounding boxes.
 */
export function calculateIoU(boxA: BoundingBox, boxB: BoundingBox): number {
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

/**
 * Checks if boxA is largely contained within boxB or vice-versa
 */
export function isContainedOrOverlapping(boxA: BoundingBox, boxB: BoundingBox, threshold = 0.25): boolean {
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

/**
 * Merges two bounding boxes into a single enclosing bounding box.
 */
export function mergeBoxes(boxA: BoundingBox, boxB: BoundingBox): BoundingBox {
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

/**
 * Adds safe margin padding around a bounding box without going out of viewport bounds.
 */
export function applyPadding(
  bbox: BoundingBox,
  padding = 6,
  maxWidth = 3840,
  maxHeight = 2160
): BoundingBox {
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

/**
 * Fuse multi-layer detections into a clean, non-redundant list of redacted regions.
 */
export function fuseDetections(
  layer1Detections: DetectedEntity[] = [],
  layer2Detections: DetectedEntity[] = [],
  layer3Detections: DetectedEntity[] = [],
  layer4Detections: DetectedEntity[] = [],
  viewport = { width: 1920, height: 1080 }
): {
  redactionRegions: DetectedEntity[];
  metrics: {
    totalDetected: number;
    fusedCount: number;
    layerCounts: Record<string, number>;
  };
} {
  const allDetections = [
    ...layer1Detections,
    ...layer2Detections,
    ...layer3Detections,
    ...layer4Detections
  ];

  const layerCounts = {
    LAYER_1_DOM: layer1Detections.length,
    LAYER_2_REGEX: layer2Detections.length,
    LAYER_3_NER: layer3Detections.length,
    LAYER_4_FACE: layer4Detections.length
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

  // Sort by severity (CRITICAL > HIGH > MEDIUM > LOW) and layer priority
  const severityRank: Record<string, number> = {
    CRITICAL: 4,
    HIGH: 3,
    MEDIUM: 2,
    LOW: 1
  };

  const sorted = [...allDetections].sort((a, b) => {
    const sDiff = (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
    if (sDiff !== 0) return sDiff;
    return b.confidence - a.confidence;
  });

  const merged: DetectedEntity[] = [];
  const visited = new Set<number>();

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
        // Merge bounding boxes
        current.bbox = mergeBoxes(current.bbox, other.bbox);
        current.confidence = Math.max(current.confidence, other.confidence);
        // Retain highest severity
        if ((severityRank[other.severity] || 0) > (severityRank[current.severity] || 0)) {
          current.severity = other.severity;
          current.type = other.type;
          current.badgeText = other.badgeText;
          current.badgeColor = other.badgeColor;
        }
        visited.add(j);
      }
    }

    // Apply safety padding to merged box
    current.bbox = applyPadding(current.bbox, 5, viewport.width, viewport.height);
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
