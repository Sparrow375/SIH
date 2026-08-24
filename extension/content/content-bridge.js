/**
 * PrivacyLens - Content Script Bridge
 * Injected entry point for web pages. Orchestrates DOM analysis,
 * PII scanning, visual feedback rendering, and action execution requests from the extension.
 */

import { runDOMPIIScan } from './pii-detector.js';
import { extractPageDOMContext } from './dom-analyzer.js';
import { executeAction, highlightElement, findTargetElement } from './action-executor.js';

console.log('[PrivacyLens] Content script bridge initialized on:', window.location.href);

// Cache of current DOM interactive element map
let currentDOMMap = [];

/**
 * Message listener for extension background service worker and sidepanel
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { action, payload, id } = message;

  switch (action) {
    case 'PING': {
      sendResponse({ status: 'PONG', url: window.location.href, title: document.title });
      break;
    }

    case 'SCAN_DOM_PII': {
      try {
        const piiResult = runDOMPIIScan();
        const domContext = extractPageDOMContext();
        currentDOMMap = domContext.elements.map(e => ({ id: e.id, selector: e.selector }));

        sendResponse({
          success: true,
          pii: piiResult,
          domContext,
          viewport: domContext.viewport
        });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
      break;
    }

    case 'EXECUTE_ACTION': {
      const command = payload?.command;
      if (!command) {
        sendResponse({ success: false, error: 'No command provided' });
        return;
      }

      executeAction(command, currentDOMMap)
        .then((result) => {
          sendResponse({ success: result.success, result });
        })
        .catch((err) => {
          sendResponse({ success: false, error: err.message });
        });
      return true; // Keep channel open for async response
    }

    case 'HIGHLIGHT_ELEMENT': {
      const target = findTargetElement(payload?.command, currentDOMMap);
      if (target) {
        highlightElement(target, payload?.duration || 1000).then(() => {
          sendResponse({ success: true });
        });
        return true;
      } else {
        sendResponse({ success: false, error: 'Element not found' });
      }
      break;
    }

    default:
      sendResponse({ success: false, error: `Unknown action: ${action}` });
  }

  return true;
});
