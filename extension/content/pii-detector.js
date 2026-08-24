/**
 * PrivacyLens - DOM & Text Node PII Detector (Layers 1 & 2)
 * Injected content script module that identifies sensitive DOM elements,
 * form fields, and text content spans, converting them to exact screen bounding boxes.
 */

import { PII_PATTERNS, SENSITIVE_INPUT_KEYWORDS, SENSITIVE_AUTOCOMPLETE_VALUES } from '../privacy/pii-patterns.js';

export interface ScannedPIIResult {
  layer1: Array<{
    id: string;
    type: string;
    category: string;
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    confidence: number;
    layer: 'LAYER_1_DOM';
    bbox: { x: number; y: number; width: number; height: number };
    badgeText: string;
    badgeColor: string;
    elementSelector: string;
  }>;
  layer2: Array<{
    id: string;
    type: string;
    category: string;
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    confidence: number;
    layer: 'LAYER_2_REGEX';
    bbox: { x: number; y: number; width: number; height: number };
    badgeText: string;
    badgeColor: string;
    previewMasked: string;
  }>;
  scanTimeMs: number;
}

/**
 * Checks if an HTML element is visible in the viewport
 */
function isElementVisible(el: HTMLElement): boolean {
  if (!el || !el.getBoundingClientRect) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  // Check if within viewport window
  return (
    rect.bottom >= 0 &&
    rect.right >= 0 &&
    rect.top <= (window.innerHeight || document.documentElement.clientHeight) &&
    rect.left <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

/**
 * Computes CSS selector for an element
 */
function getUniqueSelector(el: HTMLElement): string {
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.getAttribute('name')) return `${el.tagName.toLowerCase()}[name="${CSS.escape(el.getAttribute('name')!)}"]`;
  
  let path: string[] = [];
  let current: HTMLElement | null = el;
  while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body) {
    let selector = current.tagName.toLowerCase();
    if (current.className && typeof current.className === 'string') {
      const firstClass = current.className.trim().split(/\s+/)[0];
      if (firstClass && !/[:\[\]]/.test(firstClass)) {
        selector += `.${CSS.escape(firstClass)}`;
      }
    }
    path.unshift(selector);
    current = current.parentElement;
  }
  return path.join(' > ');
}

/**
 * Layer 1: Fast DOM Semantic Attribute Scanner (<1ms)
 */
export function scanLayer1DOM(): ScannedPIIResult['layer1'] {
  const results: ScannedPIIResult['layer1'] = [];
  let idCounter = 1;

  // 1. Check all input, textarea, and select elements
  const formElements = Array.from(document.querySelectorAll<HTMLElement>(
    'input, textarea, select, [contenteditable="true"], [data-sensitive="true"]'
  ));

  formElements.forEach((el) => {
    if (!isElementVisible(el)) return;

    const rect = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    const name = (el.getAttribute('name') || '').toLowerCase();
    const id = (el.getAttribute('id') || '').toLowerCase();
    const placeholder = (el.getAttribute('placeholder') || '').toLowerCase();
    const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
    const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
    const isExplicitSensitive = el.getAttribute('data-sensitive') === 'true';

    let detectedType: string | null = null;
    let badgeColor = '#EF4444';
    let badgeText = 'SENSITIVE';
    let severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' = 'HIGH';
    let category = 'CREDENTIALS';

    if (type === 'password' || isExplicitSensitive) {
      detectedType = 'PASSWORD';
      badgeText = 'PASSWORD';
      badgeColor = '#DC2626';
      severity = 'CRITICAL';
      category = 'CREDENTIALS';
    } else if (SENSITIVE_AUTOCOMPLETE_VALUES.includes(autocomplete)) {
      detectedType = `AUTO_${autocomplete.toUpperCase().replace('-', '_')}`;
      badgeText = autocomplete.toUpperCase();
      badgeColor = '#EF4444';
      severity = 'CRITICAL';
      category = autocomplete.startsWith('cc-') ? 'FINANCIAL' : 'PERSONAL';
    } else {
      // Keyword matching on name, id, placeholder, aria-label
      const combinedText = `${name} ${id} ${placeholder} ${ariaLabel}`;
      for (const kw of SENSITIVE_INPUT_KEYWORDS) {
        if (combinedText.includes(kw)) {
          detectedType = kw.toUpperCase();
          badgeText = kw.toUpperCase();
          badgeColor = kw.includes('card') || kw.includes('cvv') || kw.includes('ssn') || kw.includes('aadhaar') ? '#EF4444' : '#F59E0B';
          severity = ['card', 'cvv', 'ssn', 'aadhaar', 'password', 'token', 'pin'].includes(kw) ? 'CRITICAL' : 'HIGH';
          category = ['card', 'cvv', 'salary', 'income'].includes(kw) ? 'FINANCIAL' : 'PERSONAL';
          break;
        }
      }
    }

    if (detectedType) {
      // If there's an associated label element, include it or flag the input
      results.push({
        id: `L1_${idCounter++}_${detectedType}`,
        type: detectedType,
        category,
        severity,
        confidence: 0.95,
        layer: 'LAYER_1_DOM',
        bbox: {
          x: Math.round(rect.left + window.scrollX),
          y: Math.round(rect.top + window.scrollY),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        },
        badgeText,
        badgeColor,
        elementSelector: getUniqueSelector(el)
      });
    }
  });

  return results;
}

/**
 * Layer 2: Regex text node scanning with Range bounding box mapping (~5-15ms)
 */
export function scanLayer2Regex(): ScannedPIIResult['layer2'] {
  const results: ScannedPIIResult['layer2'] = [];
  let idCounter = 1;

  // Walk text nodes in the visible document body
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) => {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName.toLowerCase();
        if (['script', 'style', 'noscript', 'svg', 'canvas'].includes(tag)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!isElementVisible(parent)) return NodeFilter.FILTER_REJECT;
        const text = node.textContent || '';
        if (text.trim().length < 3) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  let currentNode: Node | null = walker.nextNode();

  while (currentNode) {
    const text = currentNode.textContent || '';
    const textNode = currentNode;

    for (const pattern of PII_PATTERNS) {
      pattern.regex.lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = pattern.regex.exec(text)) !== null) {
        const matchText = match[0];
        const matchStart = match.index;
        const matchEnd = matchStart + matchText.length;

        // Run algorithmic validator if defined (e.g. Luhn, Verhoeff)
        if (pattern.validator && !pattern.validator(matchText)) {
          continue;
        }

        // Measure exact pixel coordinates using Range
        try {
          const range = document.createRange();
          range.setStart(textNode, matchStart);
          range.setEnd(textNode, matchEnd);
          const rangeRect = range.getBoundingClientRect();

          if (rangeRect.width > 0 && rangeRect.height > 0) {
            // Mask preview string for logging/telemetry without leaking
            const previewMasked = matchText.length > 4
              ? matchText.slice(0, 2) + '*'.repeat(Math.max(4, matchText.length - 4)) + matchText.slice(-2)
              : '***';

            results.push({
              id: `L2_${idCounter++}_${pattern.type}`,
              type: pattern.type,
              category: pattern.category,
              severity: pattern.severity as any,
              confidence: pattern.validator ? 0.98 : 0.88,
              layer: 'LAYER_2_REGEX',
              bbox: {
                x: Math.round(rangeRect.left + window.scrollX),
                y: Math.round(rangeRect.top + window.scrollY),
                width: Math.round(rangeRect.width),
                height: Math.round(rangeRect.height)
              },
              badgeText: pattern.badgeText,
              badgeColor: pattern.badgeColor,
              previewMasked
            });
          }
        } catch (e) {
          // Fallback to parent element rect if range fails
          const parentRect = textNode.parentElement?.getBoundingClientRect();
          if (parentRect && parentRect.width > 0) {
            results.push({
              id: `L2_${idCounter++}_${pattern.type}`,
              type: pattern.type,
              category: pattern.category,
              severity: pattern.severity as any,
              confidence: 0.80,
              layer: 'LAYER_2_REGEX',
              bbox: {
                x: Math.round(parentRect.left + window.scrollX),
                y: Math.round(parentRect.top + window.scrollY),
                width: Math.round(parentRect.width),
                height: Math.round(parentRect.height)
              },
              badgeText: pattern.badgeText,
              badgeColor: pattern.badgeColor,
              previewMasked: '***'
            });
          }
        }
      }
    }

    currentNode = walker.nextNode();
  }

  return results;
}

/**
 * Executes full Client-Side DOM PII Scan (Layers 1 & 2)
 */
export function runDOMPIIScan(): ScannedPIIResult {
  const t0 = performance.now();
  const layer1 = scanLayer1DOM();
  const layer2 = scanLayer2Regex();
  const scanTimeMs = Math.round(performance.now() - t0);

  return {
    layer1,
    layer2,
    scanTimeMs
  };
}
