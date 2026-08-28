/**
 * PrivacyLens - Sidepanel Controller
 * Handles user interactions, tab switching, real-time telemetry updates,
 * live preview rendering, PII audit table display, and action approvals.
 */

// DOM Elements
const tabs = document.querySelectorAll('.tab-btn');
const panes = document.querySelectorAll('.tab-pane');
const startScanBtn = document.getElementById('start-scan-btn');
const resetBtn = document.getElementById('reset-session-btn');
const taskInput = document.getElementById('task-input');
const chipBtns = document.querySelectorAll('.chip-btn');
const statusBadge = document.getElementById('agent-status-badge');
const statusText = document.getElementById('agent-status-text');

// Telemetry Elements
const metricPiiTime = document.getElementById('metric-pii-time');
const metricRedactionTime = document.getElementById('metric-redaction-time');
const metricVlmTime = document.getElementById('metric-vlm-time');
const metricTotalTime = document.getElementById('metric-total-time');

// Action Queue Elements
const actionCountBadge = document.getElementById('action-count-badge');
const executeAllBtn = document.getElementById('execute-all-btn');
const actionListContainer = document.getElementById('action-list-container');
const logListContainer = document.getElementById('log-list-container');

// Preview Elements
const previewImg = document.getElementById('redacted-preview-img');
const previewPlaceholder = document.getElementById('preview-placeholder');

// PII Audit Elements
const piiCountBadge = document.getElementById('pii-count-badge');
const auditTableBody = document.getElementById('audit-table-body');

// HITL Settings Elements
const hitlScroll = document.getElementById('hitl-scroll');
const hitlHover = document.getElementById('hitl-hover');
const hitlType = document.getElementById('hitl-type');
const hitlClick = document.getElementById('hitl-click');
const hitlNavigate = document.getElementById('hitl-navigate');
const serverUrlInput = document.getElementById('server-url-input');
const saveServerUrlBtn = document.getElementById('save-server-url-btn');

/**
 * Tab Navigation
 */
tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    tabs.forEach((t) => t.classList.remove('active'));
    panes.forEach((p) => p.classList.remove('active'));

    tab.classList.add('active');
    const targetPaneId = tab.getAttribute('data-tab');
    document.getElementById(targetPaneId)?.classList.add('active');
  });
});

/**
 * Quick Scenario Chips
 */
chipBtns.forEach((chip) => {
  chip.addEventListener('click', () => {
    const prompt = chip.getAttribute('data-prompt');
    if (prompt) {
      taskInput.value = prompt;
    }
  });
});

/**
 * Update UI from Session State
 */
function renderSessionState(session) {
  if (!session) return;

  // Status Badge
  statusText.innerText = session.status || 'IDLE';
  statusBadge.className = 'status-badge';
  if (['CAPTURING', 'REDACTING', 'ANALYZING', 'EXECUTING'].includes(session.status)) {
    statusBadge.classList.add('busy');
  } else if (session.status === 'ERROR') {
    statusBadge.classList.add('error');
  }

  // Telemetry Metrics
  if (session.metrics) {
    metricPiiTime.innerText = `${session.metrics.piiScanTimeMs || 0} ms`;
    metricRedactionTime.innerText = `${session.metrics.redactionTimeMs || 0} ms`;
    metricVlmTime.innerText = `${session.metrics.serverVlmTimeMs || 0} ms`;
    metricTotalTime.innerText = `${session.metrics.totalLatencyMs || 0} ms`;
  }

  // Live Redaction Preview
  if (session.redactedImage) {
    previewImg.src = session.redactedImage;
    previewImg.style.display = 'block';
    previewPlaceholder.style.display = 'none';
  } else {
    previewImg.style.display = 'none';
    previewPlaceholder.style.display = 'flex';
  }

  // PII Audit Manifest Table
  const manifest = session.redactionManifest || [];
  piiCountBadge.innerText = manifest.length;

  if (manifest.length > 0) {
    auditTableBody.innerHTML = manifest.map((item) => `
      <tr>
        <td><strong style="color:${item.badgeColor || '#EF4444'}">${item.type}</strong></td>
        <td><code>${item.layer}</code></td>
        <td>${Math.round((item.confidence || 0.9) * 100)}%</td>
        <td><span class="badge" style="background:rgba(255,255,255,0.08);">${item.method || 'SOLID_BADGE'}</span></td>
      </tr>
    `).join('');
  } else {
    auditTableBody.innerHTML = `<tr><td colspan="4" class="text-center" style="color:var(--text-muted);padding:14px;">No PII detected.</td></tr>`;
  }

  // Action Queue
  const queue = session.actionQueue || [];
  const pendingActions = queue.filter(a => a.status === 'PENDING');
  actionCountBadge.innerText = `${pendingActions.length} Pending`;

  if (pendingActions.length > 0) {
    executeAllBtn.style.display = 'inline-flex';
  } else {
    executeAllBtn.style.display = 'none';
  }

  if (queue.length > 0) {
    actionListContainer.innerHTML = queue.map((act) => `
      <div class="action-card ${act.status.toLowerCase()}">
        <div class="action-card-header">
          <span class="action-type-tag">${act.action.toUpperCase()} ${act.targetId ? `[${act.targetId}]` : ''}</span>
          <span class="badge ${act.status === 'EXECUTED' ? 'badge-secure' : 'badge-accent'}">${act.status}</span>
        </div>
        <p class="action-desc">${act.description || act.action}</p>
        ${act.status === 'PENDING' ? `
          <div class="action-card-controls">
            <button class="btn btn-sm btn-secondary reject-btn" data-id="${act.id}">Reject</button>
            <button class="btn btn-sm btn-primary approve-btn" data-id="${act.id}">Approve & Run</button>
          </div>
        ` : ''}
      </div>
    `).join('');

    // Attach Action Card Button Listeners
    document.querySelectorAll('.approve-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = (e.currentTarget).getAttribute('data-id');
        chrome.runtime.sendMessage({ type: 'EXECUTE_ACTION', payload: { actionId: id } });
      });
    });

    document.querySelectorAll('.reject-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = (e.currentTarget).getAttribute('data-id');
        chrome.runtime.sendMessage({ type: 'REJECT_ACTION', payload: { actionId: id } });
      });
    });
  } else {
    actionListContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="1.8"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
        </div>
        <p class="empty-text">No active actions. Click "Scan, Redact & Assist" above.</p>
      </div>
    `;
  }

  // Execution History Log
  const logs = session.executionLog || [];
  if (logs.length > 0) {
    logListContainer.innerHTML = logs.map((l) => `
      <div class="log-item ${l.type === 'SUCCESS' ? 'success' : 'error'}">
        <span class="log-time">[${new Date(l.timestamp).toLocaleTimeString()}]</span>
        <span class="log-badge ${l.type === 'SUCCESS' ? 'log-success' : 'log-error'}">${l.type === 'SUCCESS' ? 'SUCCESS' : 'ERROR'}</span>
        <span class="log-text">${l.description || l.message || l.error}</span>
      </div>
    `).join('');
  } else {
    logListContainer.innerHTML = `<div class="log-empty">System ready. Waiting for tasks...</div>`;
  }

  // HITL Settings sync
  if (session.hitlSettings) {
    hitlScroll.checked = !!session.hitlSettings.autoApproveScroll;
    hitlHover.checked = !!session.hitlSettings.autoApproveHover;
    hitlType.checked = !!session.hitlSettings.autoApproveType;
    hitlClick.checked = !!session.hitlSettings.autoApproveClick;
    hitlNavigate.checked = !!session.hitlSettings.autoApproveNavigate;
  }
}

/**
 * Start Vision Agent Cycle Button
 */
startScanBtn.addEventListener('click', async () => {
  const task = taskInput.value.trim();
  startScanBtn.disabled = true;
  statusBadge.className = 'status-badge busy';
  statusText.innerText = 'PROCESSING...';

  try {
    const res = await chrome.runtime.sendMessage({
      type: 'START_AGENT_CYCLE',
      payload: { task }
    });
    if (res?.session) {
      renderSessionState(res.session);
    }
  } catch (err) {
    console.error('Scan trigger error:', err);
  } finally {
    startScanBtn.disabled = false;
  }
});

/**
 * Reset Session Button
 */
resetBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'CLEAR_SESSION' });
});

/**
 * Execute All Actions Button
 */
executeAllBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'EXECUTE_ALL_PENDING' });
});

/**
 * HITL Settings Change Listeners
 */
function updateHITLSettings() {
  const newSettings = {
    autoApproveScroll: hitlScroll.checked,
    autoApproveHover: hitlHover.checked,
    autoApproveType: hitlType.checked,
    autoApproveClick: hitlClick.checked,
    autoApproveNavigate: hitlNavigate.checked
  };
  chrome.runtime.sendMessage({ type: 'UPDATE_HITL_SETTINGS', payload: newSettings });
}

[hitlScroll, hitlHover, hitlType, hitlClick, hitlNavigate].forEach((input) => {
  input.addEventListener('change', updateHITLSettings);
});

saveServerUrlBtn.addEventListener('click', () => {
  const serverUrl = serverUrlInput.value.trim();
  chrome.runtime.sendMessage({ type: 'UPDATE_SERVER_URL', payload: { serverUrl } });
  alert('Server endpoint updated to: ' + serverUrl);
});

/**
 * Listen for Background State Updates
 */
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'SESSION_STATE_UPDATE') {
    renderSessionState(message.session);
  }
});

// Initial state fetch
chrome.runtime.sendMessage({ type: 'GET_SESSION_STATE' }, (res) => {
  if (res?.session) {
    renderSessionState(res.session);
  }
});
