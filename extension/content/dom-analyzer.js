/**
 * PrivacyLens - DOM Structure & Interactive Element Analyzer
 * Builds a structured semantic map of visible UI elements, calculates bounding boxes,
 * assigns unique Set-of-Mark (SoM) IDs, and prepares the contextual payload.
 */

export interface InteractiveElement {
  id: number;
  tagName: string;
  type?: string;
  role: string;
  name: string;
  text: string;
  placeholder?: string;
  selector: string;
  isInteractive: boolean;
  isDisabled: boolean;
  bbox: { x: number; y: number; width: number; height: number };
  attributes: Record<string, string>;
}

export interface PageDOMContext {
  title: string;
  url: string;
  domain: string;
  viewport: { width: number; height: number; scrollX: number; scrollY: number };
  elements: InteractiveElement[];
  formsSummary: Array<{
    id?: string;
    action?: string;
    inputCount: number;
    fields: string[];
  }>;
}

/**
 * Checks if element is visible and within viewport
 */
function isVisible(el: HTMLElement): boolean {
  if (!el || !el.getBoundingClientRect) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 2 || rect.height <= 2) return false;

  const vpW = window.innerWidth || document.documentElement.clientWidth;
  const vpH = window.innerHeight || document.documentElement.clientHeight;

  return rect.bottom > 0 && rect.right > 0 && rect.top < vpH && rect.left < vpW;
}

/**
 * Generates an actionable CSS selector for an element
 */
function buildSelector(el: HTMLElement): string {
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.getAttribute('name')) return `${el.tagName.toLowerCase()}[name="${CSS.escape(el.getAttribute('name')!)}"]`;
  if (el.getAttribute('aria-label')) return `[aria-label="${CSS.escape(el.getAttribute('aria-label')!)}"]`;

  const tag = el.tagName.toLowerCase();
  const classes = el.className && typeof el.className === 'string'
    ? el.className.trim().split(/\s+/).filter(c => c && !/[:\[\]]/.test(c)).slice(0, 2).map(c => `.${CSS.escape(c)}`).join('')
    : '';

  return `${tag}${classes}`;
}

/**
 * Cleans and truncates visible text
 */
function getCleanText(el: HTMLElement, maxLen = 60): string {
  const text = el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '';
  return text.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

/**
 * Analyzes the DOM and produces a complete semantic interactive element map
 */
export function extractPageDOMContext(): PageDOMContext {
  const interactiveSelectors = [
    'button',
    'input',
    'textarea',
    'select',
    'a[href]',
    '[role="button"]',
    '[role="link"]',
    '[role="checkbox"]',
    '[role="radio"]',
    '[role="tab"]',
    '[role="combobox"]',
    '[role="switch"]',
    '[role="menuitem"]',
    '[onclick]',
    '[tabindex]:not([tabindex="-1"])'
  ].join(', ');

  const rawElements = Array.from(document.querySelectorAll<HTMLElement>(interactiveSelectors));
  const elements: InteractiveElement[] = [];
  let somCounter = 1;

  rawElements.forEach((el) => {
    if (!isVisible(el)) return;

    const rect = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    const type = el.getAttribute('type') || undefined;
    const role = el.getAttribute('role') || (tag === 'button' ? 'button' : tag === 'a' ? 'link' : tag === 'input' ? 'input' : 'generic');
    const name = el.getAttribute('name') || el.getAttribute('id') || '';
    const placeholder = el.getAttribute('placeholder') || undefined;
    const text = getCleanText(el);
    const isDisabled = el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true';

    // Store key attributes
    const attributes: Record<string, string> = {};
    for (const attr of ['id', 'name', 'type', 'placeholder', 'aria-label', 'value', 'href']) {
      const val = el.getAttribute(attr);
      if (val && attr !== 'value') { // Avoid exposing raw input value if sensitive
        attributes[attr] = val;
      }
    }

    elements.push({
      id: somCounter++,
      tagName: tag,
      type,
      role,
      name,
      text,
      placeholder,
      selector: buildSelector(el),
      isInteractive: !isDisabled,
      isDisabled,
      bbox: {
        x: Math.round(rect.left + window.scrollX),
        y: Math.round(rect.top + window.scrollY),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      attributes
    });
  });

  // Extract forms summary
  const formsSummary = Array.from(document.querySelectorAll('form')).map((form) => ({
    id: form.id || undefined,
    action: form.action || undefined,
    inputCount: form.querySelectorAll('input, select, textarea').length,
    fields: Array.from(form.querySelectorAll('input, select, textarea'))
      .map(i => (i.getAttribute('name') || i.getAttribute('id') || (i as HTMLElement).tagName.toLowerCase()))
      .filter(Boolean)
  }));

  return {
    title: document.title || 'Untitled Page',
    url: window.location.href,
    domain: window.location.hostname,
    viewport: {
      width: window.innerWidth || document.documentElement.clientWidth,
      height: window.innerHeight || document.documentElement.clientHeight,
      scrollX: window.scrollX || document.documentElement.scrollLeft,
      scrollY: window.scrollY || document.documentElement.scrollTop
    },
    elements,
    formsSummary
  };
}
