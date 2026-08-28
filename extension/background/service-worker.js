/**
 * PrivacyLens - Background Service Worker (Manifest V3)
 * Central orchestrator for tab capture, 4-tier PII detection, offscreen canvas redaction,
 * server VLM communication, and Human-in-the-Loop action queue management.
 */

const OFFSCREEN_DOCUMENT_PATH = 'offscreen/offscreen.html';

// In-memory runtime state
let currentSession = {
  status: 'IDLE', // IDLE | CAPTURING | REDACTING | ANALYZING | PENDING_APPROVAL | EXECUTING | COMPLETED
  currentTask: '',
  serverUrl: 'http://localhost:8000',
  redactedImage: null,
  redactionManifest: [],
  somElements: [],
  actionQueue: [],
  executionLog: [],
  metrics: {
    captureTimeMs: 0,
    piiScanTimeMs: 0,
    redactionTimeMs: 0,
    serverVlmTimeMs: 0,
    totalLatencyMs: 0
  },
  hitlSettings: {
    autoApproveScroll: true,
    autoApproveHover: true,
    autoApproveWait: true,
    autoApproveType: false,
    autoApproveClick: false,
    autoApproveNavigate: false
  }
};

/**
 * Ensures the offscreen document is created
 */
async function ensureOffscreenDocument() {
  if (chrome.offscreen.hasDocument) {
    const hasDoc = await chrome.offscreen.hasDocument();
    if (hasDoc) return;
  } else {
    const existingContexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)]
    });
    if (existingContexts.length > 0) return;
  }

  await chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    reasons: ['DOM_SCRAPING', 'BLOBS'],
    justification: 'Perform client-side canvas-based visual redaction and image manipulation'
  });
}

/**
 * Captures screenshot of active tab
 */
async function captureActiveTab(tabId, windowId) {
  return new Promise((resolve, reject) => {
    chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, (dataUrl) => {
      if (chrome.runtime.lastError) {
        return reject(chrome.runtime.lastError);
      }
      resolve(dataUrl);
    });
  });
}

/**
 * Opens Sidepanel for the extension
 */
chrome.sidePanel
  ?.setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.warn('Sidepanel behavior error:', err));

/**
 * Sends a message to a tab, automatically injecting the content script bundle if missing
 */
async function sendMessageToTab(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    console.warn(`[ServiceWorker] Direct message to tab ${tabId} failed (${err.message}). Injecting content bundle...`);
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/bundle.js']
      });
      await new Promise(r => setTimeout(r, 120));
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (injectErr) {
      throw new Error(`Unable to communicate with page. Please refresh the page tab. (${injectErr.message})`);
    }
  }
}

/**
 * Runs the end-to-end vision agent analysis and redaction cycle
 */
async function runVisionAgentCycle(taskIntent = '') {
  const startTime = performance.now();
  currentSession.status = 'CAPTURING';
  currentSession.currentTask = taskIntent;
  notifyUI();

  try {
    // 1. Get active tab
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab || !activeTab.id) {
      throw new Error('No active browser tab found');
    }

    // 2. Ensure Offscreen document exists
    await ensureOffscreenDocument();

    // 3. Capture screen state
    const tCap0 = performance.now();
    const rawScreenshotDataUrl = await captureActiveTab(activeTab.id, activeTab.windowId);
    currentSession.metrics.captureTimeMs = Math.round(performance.now() - tCap0);

    // 4. Run DOM & Regex PII Scan (Layers 1 & 2) + Extract DOM Context
    currentSession.status = 'REDACTING';
    notifyUI();

    const tPii0 = performance.now();
    const scanResponse = await sendMessageToTab(activeTab.id, { action: 'SCAN_DOM_PII' });
    if (!scanResponse || !scanResponse.success) {
      throw new Error(scanResponse?.error || 'Failed to scan DOM for PII');
    }

    const { pii, domContext, viewport } = scanResponse;
    currentSession.metrics.piiScanTimeMs = Math.round(performance.now() - tPii0);

    // 5. Send to Offscreen Canvas for Irreversible Visual Redaction + Set-of-Mark Annotations
    const tRed0 = performance.now();
    let offscreenResponse = null;
    let offscreenError = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        offscreenResponse = await chrome.runtime.sendMessage({
          target: 'offscreen',
          action: 'PROCESS_SCREENSHOT_REDACTION',
          payload: {
            rawScreenshotUrl: rawScreenshotDataUrl,
            layer1Detections: pii.layer1 || [],
            layer2Detections: pii.layer2 || [],
            layer3Detections: [], // NER layer
            layer4Detections: [], // Face layer
            somElements: domContext.elements || [],
            viewport
          }
        });
        if (offscreenResponse) break;
      } catch (err) {
        offscreenError = err;
        console.warn(`[ServiceWorker] Offscreen communication attempt ${attempt + 1} error:`, err);
        await new Promise(r => setTimeout(r, 120));
      }
    }

    if (!offscreenResponse || !offscreenResponse.success) {
      const errDetail = offscreenResponse?.error || offscreenError?.message || 'Offscreen canvas module error';
      throw new Error(`Offscreen redaction failed: ${errDetail}`);
    }

    currentSession.metrics.redactionTimeMs = Math.round(performance.now() - tRed0);
    currentSession.redactedImage = offscreenResponse.redactedImageBase64;
    currentSession.redactionManifest = offscreenResponse.redactionManifest;
    currentSession.somElements = offscreenResponse.somElements;

    // 6. Send Sanitized Payload to Server VLM
    currentSession.status = 'ANALYZING';
    notifyUI();

    const tVlm0 = performance.now();
    const payload = {
      task: taskIntent || 'Analyze the page and assist user with available actions',
      screenshot_base64: currentSession.redactedImage,
      dom_context: {
        title: domContext.title,
        url: domContext.url,
        domain: domContext.domain,
        elements: currentSession.somElements,
        forms: domContext.formsSummary
      },
      redaction_manifest: currentSession.redactionManifest,
      viewport
    };

    let serverRes;
    try {
      serverRes = await fetch(`${currentSession.serverUrl}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch (netErr) {
      throw new Error(`Cannot reach VLM Server at ${currentSession.serverUrl}. Please start server (python -m server.main). (${netErr.message})`);
    }

    if (!serverRes.ok) {
      throw new Error(`Server returned error ${serverRes.status}: ${await serverRes.text()}`);
    }

    const serverData = await serverRes.json();
    currentSession.metrics.serverVlmTimeMs = Math.round(performance.now() - tVlm0);
    currentSession.metrics.totalLatencyMs = Math.round(performance.now() - startTime);

    // 7. Store actions in queue
    currentSession.actionQueue = (serverData.actions || []).map((act, index) => ({
      id: `act_${index + 1}`,
      ...act,
      status: 'PENDING'
    }));

    currentSession.status = 'PENDING_APPROVAL';
    notifyUI();

    // 8. Auto-execute actions if HITL settings allow
    await processAutoExecutableActions(activeTab.id);

    return { success: true, session: currentSession };
  } catch (err) {
    console.error('[ServiceWorker] Agent cycle failed:', err);
    currentSession.status = 'IDLE';
    currentSession.executionLog.push({
      timestamp: Date.now(),
      type: 'ERROR',
      message: err.message
    });
    notifyUI();
    return { success: false, error: err.message };
  }
}

/**
 * Checks pending actions against HITL settings and auto-executes permitted ones
 */
async function processAutoExecutableActions(tabId) {
  const pending = currentSession.actionQueue.filter(a => a.status === 'PENDING');

  for (const act of pending) {
    const actionType = act.action;
    const canAutoRun =
      (actionType === 'scroll' && currentSession.hitlSettings.autoApproveScroll) ||
      (actionType === 'hover' && currentSession.hitlSettings.autoApproveHover) ||
      (actionType === 'wait' && currentSession.hitlSettings.autoApproveWait) ||
      (actionType === 'type' && currentSession.hitlSettings.autoApproveType) ||
      (actionType === 'click' && currentSession.hitlSettings.autoApproveClick) ||
      (actionType === 'navigate' && currentSession.hitlSettings.autoApproveNavigate);

    if (canAutoRun) {
      await executeSingleAction(act.id, tabId);
    }
  }
}

/**
 * Executes a single action by ID
 */
async function executeSingleAction(actionId, tabId) {
  const act = currentSession.actionQueue.find(a => a.id === actionId);
  if (!act || act.status === 'EXECUTED') return;

  act.status = 'RUNNING';
  notifyUI();

  try {
    let targetTabId = tabId;
    if (!targetTabId) {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      targetTabId = activeTab?.id;
    }

    const execRes = await sendMessageToTab(targetTabId, {
      action: 'EXECUTE_ACTION',
      payload: { command: act }
    });

    if (execRes && execRes.success) {
      act.status = 'EXECUTED';
      act.result = execRes.result;
      currentSession.executionLog.unshift({
        timestamp: Date.now(),
        type: 'SUCCESS',
        action: act.action,
        description: act.description || act.action,
        result: execRes.result
      });
    } else {
      act.status = 'FAILED';
      act.error = execRes?.error || 'Execution failed';
      currentSession.executionLog.unshift({
        timestamp: Date.now(),
        type: 'ERROR',
        action: act.action,
        error: act.error
      });
    }
  } catch (err) {
    act.status = 'FAILED';
    act.error = err.message;
  }

  // Update session status if all done
  const allDone = currentSession.actionQueue.every(a => a.status === 'EXECUTED' || a.status === 'FAILED' || a.status === 'REJECTED');
  if (allDone) {
    currentSession.status = 'COMPLETED';
  }

  notifyUI();
}

/**
 * Broadcasts state updates to extension UI views (Popup & Sidepanel)
 */
function notifyUI() {
  chrome.runtime.sendMessage({
    type: 'SESSION_STATE_UPDATE',
    session: currentSession
  }).catch(() => {
    // Popup or sidepanel might be closed
  });
}

/**
 * Listen for messages from popup & sidepanel
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { type, payload } = message;

  switch (type) {
    case 'GET_SESSION_STATE': {
      sendResponse({ session: currentSession });
      break;
    }

    case 'START_AGENT_CYCLE': {
      runVisionAgentCycle(payload?.task).then((res) => {
        sendResponse(res);
      });
      return true;
    }

    case 'EXECUTE_ACTION': {
      executeSingleAction(payload?.actionId).then(() => {
        sendResponse({ success: true, session: currentSession });
      });
      return true;
    }

    case 'EXECUTE_ALL_PENDING': {
      (async () => {
        const pending = currentSession.actionQueue.filter(a => a.status === 'PENDING');
        for (const act of pending) {
          await executeSingleAction(act.id);
        }
        sendResponse({ success: true, session: currentSession });
      })();
      return true;
    }

    case 'REJECT_ACTION': {
      const act = currentSession.actionQueue.find(a => a.id === payload?.actionId);
      if (act) act.status = 'REJECTED';
      notifyUI();
      sendResponse({ success: true, session: currentSession });
      break;
    }

    case 'UPDATE_HITL_SETTINGS': {
      currentSession.hitlSettings = { ...currentSession.hitlSettings, ...payload };
      notifyUI();
      sendResponse({ success: true });
      break;
    }

    case 'UPDATE_SERVER_URL': {
      currentSession.serverUrl = payload?.serverUrl || 'http://localhost:8000';
      notifyUI();
      sendResponse({ success: true });
      break;
    }

    case 'CLEAR_SESSION': {
      currentSession.status = 'IDLE';
      currentSession.redactedImage = null;
      currentSession.redactionManifest = [];
      currentSession.somElements = [];
      currentSession.actionQueue = [];
      notifyUI();
      sendResponse({ success: true });
      break;
    }
  }

  return true;
});
