/**
 * PrivacyLens - Action Executor
 * Executes validated UI commands (click, type, scroll, select, hover)
 * with visual feedback highlights, realistic DOM event dispatching,
 * and error handling.
 */

export interface ActionCommand {
  action: 'click' | 'type' | 'scroll' | 'select' | 'hover' | 'wait' | 'navigate';
  targetId?: number; // SoM ID
  targetSelector?: string;
  text?: string;
  value?: string;
  direction?: 'up' | 'down' | 'top' | 'bottom';
  amount?: number;
  url?: string;
  description?: string;
}

export interface ExecutionResult {
  success: boolean;
  action: string;
  target?: string;
  message?: string;
  error?: string;
  timestamp: number;
}

let highlightOverlay: HTMLDivElement | null = null;

/**
 * Creates or gets the glowing visual feedback highlight element
 */
function getHighlightOverlay(): HTMLDivElement {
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
export async function highlightElement(el: HTMLElement, durationMs = 1200): Promise<void> {
  const overlay = getHighlightOverlay();
  const rect = el.getBoundingClientRect();

  overlay.style.left = `${rect.left + window.scrollX - 4}px`;
  overlay.style.top = `${rect.top + window.scrollY - 4}px`;
  overlay.style.width = `${rect.width + 8}px`;
  overlay.style.height = `${rect.height + 8}px`;
  overlay.style.opacity = '1';

  // Smooth scroll into view if out of viewport
  if (rect.top < 0 || rect.bottom > window.innerHeight) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  await new Promise((r) => setTimeout(r, durationMs));
  overlay.style.opacity = '0';
}

/**
 * Finds target element by SoM ID or CSS Selector
 */
export function findTargetElement(cmd: ActionCommand, domElementsMap?: Array<{ id: number; selector: string }>): HTMLElement | null {
  // 1. Try finding by SoM ID
  if (cmd.targetId && domElementsMap) {
    const matched = domElementsMap.find(e => e.id === cmd.targetId);
    if (matched && matched.selector) {
      try {
        const el = document.querySelector<HTMLElement>(matched.selector);
        if (el) return el;
      } catch (e) {
        console.warn('[ActionExecutor] Failed selector lookup for SoM ID:', cmd.targetId, e);
      }
    }
  }

  // 2. Try direct targetSelector
  if (cmd.targetSelector) {
    try {
      const el = document.querySelector<HTMLElement>(cmd.targetSelector);
      if (el) return el;
    } catch (e) {
      console.warn('[ActionExecutor] Invalid selector:', cmd.targetSelector);
    }
  }

  // 3. Try fallback text search for buttons/links
  if (cmd.description) {
    const buttons = Array.from(document.querySelectorAll<HTMLElement>('button, a, input[type="button"], input[type="submit"]'));
    const descLower = cmd.description.toLowerCase();
    for (const b of buttons) {
      const text = (b.innerText || b.getAttribute('value') || '').toLowerCase().trim();
      if (text && (descLower.includes(text) || text.includes(descLower))) {
        return b;
      }
    }
  }

  return null;
}

/**
 * Dispatches realistic mouse click event sequence
 */
async function simulateClick(el: HTMLElement): Promise<void> {
  await highlightElement(el, 600);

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

  el.dispatchEvent(new PointerEvent('pointerdown', eventOpts));
  el.dispatchEvent(new MouseEvent('mousedown', eventOpts));
  el.focus();
  el.dispatchEvent(new PointerEvent('pointerup', eventOpts));
  el.dispatchEvent(new MouseEvent('mouseup', eventOpts));
  el.dispatchEvent(new MouseEvent('click', eventOpts));

  if (typeof (el as any).click === 'function') {
    (el as any).click();
  }
}

/**
 * Types text into input/textarea field with input/change events
 */
async function simulateType(el: HTMLElement, text: string): Promise<void> {
  await highlightElement(el, 500);

  el.focus();
  const inputEl = el as HTMLInputElement | HTMLTextAreaElement;

  if ('value' in inputEl) {
    // Set value and trigger native value tracker (for React 16+)
    const lastValue = inputEl.value;
    inputEl.value = text;
    const event = new Event('input', { bubbles: true });
    (event as any).simulated = true;

    // React-specific value tracker setter
    const tracker = (inputEl as any)._valueTracker;
    if (tracker) {
      tracker.setValue(lastValue);
    }

    inputEl.dispatchEvent(event);
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (el.isContentEditable) {
    el.innerText = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

/**
 * Executes a single action command
 */
export async function executeAction(
  cmd: ActionCommand,
  domElementsMap?: Array<{ id: number; selector: string }>
): Promise<ExecutionResult> {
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
        return { success: true, action: 'click', message: `Clicked ${target.tagName.toLowerCase()} "${target.innerText?.slice(0, 20)}"`, timestamp: t0 };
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
        const amount = cmd.amount || 400;
        let topDelta = cmd.direction === 'up' ? -amount : amount;
        if (cmd.direction === 'top') topDelta = -window.scrollY;
        if (cmd.direction === 'bottom') topDelta = document.body.scrollHeight;

        window.scrollBy({ top: topDelta, behavior: 'smooth' });
        await new Promise((r) => setTimeout(r, 400));
        return { success: true, action: 'scroll', message: `Scrolled ${cmd.direction || 'down'} ${amount}px`, timestamp: t0 };
      }

      case 'select': {
        const target = findTargetElement(cmd, domElementsMap) as HTMLSelectElement;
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
        await highlightElement(target, 800);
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
        return { success: false, action: (cmd as any).action, error: `Unknown action type`, timestamp: t0 };
    }
  } catch (err: any) {
    return { success: false, action: cmd.action, error: err?.message || String(err), timestamp: t0 };
  }
}
