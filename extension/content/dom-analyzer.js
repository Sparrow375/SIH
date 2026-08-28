/**
 * PrivacyLens - DOM Structure & Interactive Element Analyzer
 * Builds a structured semantic map of visible UI elements, calculates bounding boxes,
 * assigns unique Set-of-Mark (SoM) IDs, and prepares the contextual payload.
 */

/**
 * Checks if element is visible and within viewport
 */
function isVisible(el) {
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
 * Finds the human-readable question title or label associated with a field
 * (Works across Google Forms, Material Design, React, Angular, and standard forms)
 */
function findAssociatedLabel(el) {
  if (el.getAttribute('aria-label')) return el.getAttribute('aria-label').trim();
  
  if (el.id) {
    const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (lbl && lbl.innerText.trim()) return lbl.innerText.trim();
  }
  
  if (el.getAttribute('aria-labelledby')) {
    const ids = el.getAttribute('aria-labelledby').split(/\s+/);
    const texts = ids.map(id => document.getElementById(id)?.innerText?.trim()).filter(Boolean);
    if (texts.length > 0) return texts.join(' ');
  }

  // Check parent card / container for question title / heading (Google Forms / SPAs)
  let parent = el.parentElement;
  for (let depth = 0; depth < 6 && parent; depth++) {
    const heading = parent.querySelector('[role="heading"], label, .exportItemTitle, h1, h2, h3, h4, legend, .title');
    if (heading && heading !== el) {
      const ht = heading.innerText?.trim();
      if (ht) return ht.replace(/\s+/g, ' ');
    }
    parent = parent.parentElement;
  }

  return el.getAttribute('name') || el.getAttribute('placeholder') || el.getAttribute('id') || '';
}

/**
 * Generates an actionable CSS selector for an element
 */
function buildSelector(el, somId) {
  if (el.hasAttribute('data-privacylens-id')) {
    return `[data-privacylens-id="${el.getAttribute('data-privacylens-id')}"]`;
  }
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.getAttribute('name')) return `${el.tagName.toLowerCase()}[name="${CSS.escape(el.getAttribute('name'))}"]`;
  if (el.getAttribute('aria-label')) return `[aria-label="${CSS.escape(el.getAttribute('aria-label'))}"]`;

  const tag = el.tagName.toLowerCase();
  return `${tag}[data-privacylens-id="${somId}"]`;
}

/**
 * Cleans and truncates visible text
 */
function getCleanText(el, maxLen = 60) {
  const text = el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '';
  return text.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

/**
 * Analyzes the DOM and produces a complete semantic interactive element map
 */
export function extractPageDOMContext() {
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

  const rawElements = Array.from(document.querySelectorAll(interactiveSelectors));
  const elements = [];
  let somCounter = 1;

  rawElements.forEach((el) => {
    if (!isVisible(el)) return;

    const somId = somCounter++;
    // Stamp unique attribute directly onto DOM element for 100% reliable action execution
    el.setAttribute('data-privacylens-id', String(somId));

    const rect = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    const type = el.getAttribute('type') || undefined;
    const role = el.getAttribute('role') || (tag === 'button' ? 'button' : tag === 'a' ? 'link' : tag === 'input' ? 'input' : 'generic');
    const semanticName = findAssociatedLabel(el);
    const placeholder = el.getAttribute('placeholder') || undefined;
    const text = getCleanText(el);
    const isDisabled = el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true';

    // Store key attributes
    const attributes = {};
    for (const attr of ['id', 'name', 'type', 'placeholder', 'aria-label', 'href']) {
      const val = el.getAttribute(attr);
      if (val) attributes[attr] = val;
    }

    elements.push({
      id: somId,
      tagName: tag,
      type,
      role,
      name: semanticName,
      text,
      placeholder,
      selector: buildSelector(el, somId),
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
  const formsSummary = Array.from(document.querySelectorAll('form, [role="form"], div[role="list"]')).map((form) => ({
    id: form.id || undefined,
    action: form.getAttribute('action') || undefined,
    inputCount: form.querySelectorAll('input, select, textarea').length,
    fields: Array.from(form.querySelectorAll('input, select, textarea'))
      .map(i => findAssociatedLabel(i) || i.tagName.toLowerCase())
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
