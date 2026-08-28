/**
 * PrivacyLens - Action Executor
 * Executes validated UI commands (click, type, scroll, select, hover)
 * with visual feedback highlights, realistic DOM event dispatching,
 * and error handling.
 */

let highlightOverlay = null;

/**
 * Creates or gets the glowing visual feedback highlight element
 */
function getHighlightOverlay() {
  if (!highlightOverlay || !document.body.contains(highlightOverlay)) {
    highlightOverlay = document.createElement('div');
    highlightOverlay.id = 'privacylens-action-halo';
    highlightOverlay.style.position = 'absolute';
    highlightOverlay.style.pointerEvents = 'none';
    highlightOverlay.style.zIndex = '2147483647';
    highlightOverlay.style.borderRadius = '6px';
    highlightOverlay.style.border = '2px solid #06B6D4';
    highlightOverlay.style.boxShadow = '0 0 16px rgba(6, 182, 212, 0.8), inset 0 0 10px rgba(6, 182, 212, 0.3)';
    highlightOverlay.style.transition = 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
    highlightOverlay.style.opacity = '0';
    document.body.appendChild(highlightOverlay);
  }
  return highlightOverlay;
}

/**
 * Highlights a target DOM element with a pulsating glow
 */
export async function highlightElement(el, durationMs = 600) {
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });

  const overlay = getHighlightOverlay();
  const rect = el.getBoundingClientRect();

  overlay.style.left = `${rect.left + window.scrollX - 4}px`;
  overlay.style.top = `${rect.top + window.scrollY - 4}px`;
  overlay.style.width = `${rect.width + 8}px`;
  overlay.style.height = `${rect.height + 8}px`;
  overlay.style.opacity = '1';

  await new Promise((r) => setTimeout(r, durationMs));
  overlay.style.opacity = '0';
}

/**
 * Finds target element by SoM ID, Unique Attribute, or CSS Selector
 */
export function findTargetElement(cmd, domElementsMap) {
  if (!cmd) return null;

  // 1. Try finding by direct data-privacylens-id stamped attribute
  if (cmd.targetId) {
    const byAttr = document.querySelector(`[data-privacylens-id="${cmd.targetId}"]`);
    if (byAttr) return byAttr;
  }

  // 2. Try lookup in domElementsMap cached selectors
  if (cmd.targetId && domElementsMap) {
    const matched = domElementsMap.find(e => e.id === cmd.targetId);
    if (matched && matched.selector) {
      try {
        const el = document.querySelector(matched.selector);
        if (el) return el;
      } catch (e) {}
    }
  }

  // 3. Try direct targetSelector
  if (cmd.targetSelector) {
    try {
      const el = document.querySelector(cmd.targetSelector);
      if (el) return el;
    } catch (e) {}
  }

  // 4. Fallback search by semantic description
  const desc = (cmd.description || '').toLowerCase();
  const candidates = Array.from(document.querySelectorAll('button, input, textarea, select, [role="button"], a'));
  for (const el of candidates) {
    const text = (el.innerText || el.textContent || el.getAttribute('name') || el.getAttribute('placeholder') || el.getAttribute('aria-label') || '').toLowerCase();
    if (text && desc && (desc.includes(text) || text.includes(desc))) {
      return el;
    }
  }

  return null;
}

/**
 * Dispatches realistic mouse click event sequence
 */
async function simulateClick(el) {
  await highlightElement(el, 400);

  const rect = el.getBoundingClientRect();
  const clientX = rect.left + rect.width / 2;
  const clientY = rect.top + rect.height / 2;

  const eventOpts = {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX,
    clientY
  };

  if (el.type === 'checkbox' || el.type === 'radio' || el.getAttribute('role') === 'checkbox') {
    el.checked = !el.checked;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  el.dispatchEvent(new PointerEvent('pointerdown', eventOpts));
  el.dispatchEvent(new MouseEvent('mousedown', eventOpts));
  el.focus();
  el.dispatchEvent(new PointerEvent('pointerup', eventOpts));
  el.dispatchEvent(new MouseEvent('mouseup', eventOpts));
  el.dispatchEvent(new MouseEvent('click', eventOpts));

  if (typeof el.click === 'function') {
    el.click();
  }
}

/**
 * Types text into input/textarea field with deep framework compatibility
 * (Works with Google Forms, React, Vue, Angular, Material Design, and Vanilla DOM)
 */
async function simulateType(el, text) {
  await highlightElement(el, 400);

  el.focus();
  el.click();

  // 1. Select existing text if any
  if (typeof el.select === 'function') {
    try { el.select(); } catch (e) {}
  }

  // 2. Try native execCommand insertText (natively updates Google Forms & contenteditable)
  let insertedViaExec = false;
  try {
    insertedViaExec = document.execCommand('insertText', false, text);
  } catch (e) {}

  // 3. If execCommand didn't change value, use Prototype property setter
  if (el.value !== text) {
    const prototype = Object.getPrototypeOf(el);
    const valueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (valueSetter) {
      valueSetter.call(el, text);
    } else {
      el.value = text;
    }
  }

  // 4. React value tracker sync
  if (el._valueTracker) {
    el._valueTracker.setValue('');
  }

  // 5. Fire full input event suite
  el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
  el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}

/**
 * Deep container scrolling across window and inner scrollable elements
 */
function performScroll(amount = 450, direction = 'down') {
  let topDelta = direction === 'up' ? -amount : amount;
  if (direction === 'top') topDelta = -window.scrollY;
  if (direction === 'bottom') topDelta = document.body.scrollHeight;

  // 1. Scroll window
  window.scrollBy({ top: topDelta, behavior: 'smooth' });

  // 2. Scroll document root & body
  if (document.documentElement) document.documentElement.scrollBy({ top: topDelta, behavior: 'smooth' });
  if (document.body) document.body.scrollBy({ top: topDelta, behavior: 'smooth' });

  // 3. Scroll all nested scrollable containers (Google Forms, SPAs, Material)
  const scrollables = Array.from(document.querySelectorAll('div, main, section, form, [role="main"]')).filter(el => {
    const style = window.getComputedStyle(el);
    return (style.overflowY === 'auto' || style.overflowY === 'scroll') && (el.scrollHeight > el.clientHeight + 10);
  });
  scrollables.forEach(s => s.scrollBy({ top: topDelta, behavior: 'smooth' }));
}

/**
 * Executes a single action command
 */
export async function executeAction(cmd, domElementsMap) {
  const t0 = Date.now();
  console.log('[ActionExecutor] Executing command:', cmd);

  try {
    switch (cmd.action) {
      case 'click': {
        const target = findTargetElement(cmd, domElementsMap);
        if (!target) {
          return { success: false, action: 'click', error: `Target element not found: ${cmd.targetSelector || cmd.targetId}`, timestamp: t0 };
        }
        await simulateClick(target);
        return { success: true, action: 'click', message: `Clicked ${target.tagName.toLowerCase()}`, timestamp: t0 };
      }

      case 'type': {
        const target = findTargetElement(cmd, domElementsMap);
        if (!target) {
          return { success: false, action: 'type', error: `Target input not found: ${cmd.targetSelector || cmd.targetId}`, timestamp: t0 };
        }
        await simulateType(target, cmd.text || '');
        return { success: true, action: 'type', message: `Typed "${cmd.text}" into ${target.tagName.toLowerCase()}`, timestamp: t0 };
      }

      case 'scroll': {
        const amount = cmd.amount || 450;
        performScroll(amount, cmd.direction || 'down');
        await new Promise((r) => setTimeout(r, 450));
        return { success: true, action: 'scroll', message: `Scrolled ${cmd.direction || 'down'} ${amount}px`, timestamp: t0 };
      }

      case 'select': {
        const target = findTargetElement(cmd, domElementsMap);
        if (!target || target.tagName.toLowerCase() !== 'select') {
          return { success: false, action: 'select', error: `Select element not found`, timestamp: t0 };
        }
        await highlightElement(target, 400);
        target.value = cmd.value || '';
        target.dispatchEvent(new Event('change', { bubbles: true }));
        return { success: true, action: 'select', message: `Selected option "${cmd.value}"`, timestamp: t0 };
      }

      case 'hover': {
        const target = findTargetElement(cmd, domElementsMap);
        if (!target) {
          return { success: false, action: 'hover', error: `Target element not found`, timestamp: t0 };
        }
        await highlightElement(target, 600);
        target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        target.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        return { success: true, action: 'hover', message: `Hovered over element`, timestamp: t0 };
      }

      case 'wait': {
        const duration = cmd.amount || 1000;
        await new Promise((r) => setTimeout(r, duration));
        return { success: true, action: 'wait', message: `Waited ${duration}ms`, timestamp: t0 };
      }

      case 'navigate': {
        if (cmd.url) {
          window.location.href = cmd.url;
          return { success: true, action: 'navigate', message: `Navigating to ${cmd.url}`, timestamp: t0 };
        }
        return { success: false, action: 'navigate', error: 'No URL provided', timestamp: t0 };
      }

      default:
        return { success: false, action: cmd.action, error: `Unknown action type`, timestamp: t0 };
    }
  } catch (err) {
    return { success: false, action: cmd.action, error: err?.message || String(err), timestamp: t0 };
  }
}
