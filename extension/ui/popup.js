/**
 * PrivacyLens - Popup Controller
 */

document.getElementById('open-sidepanel-btn').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.windowId) {
    chrome.sidePanel.open({ windowId: tab.windowId });
    window.close();
  }
});

document.getElementById('quick-scan-btn').addEventListener('click', async () => {
  const btn = document.getElementById('quick-scan-btn');
  btn.disabled = true;
  btn.innerText = 'Scanning & Redacting...';

  try {
    await chrome.runtime.sendMessage({
      type: 'START_AGENT_CYCLE',
      payload: { task: 'Analyze the current page and suggest automation actions' }
    });

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId) {
      chrome.sidePanel.open({ windowId: tab.windowId });
      window.close();
    }
  } catch (e) {
    console.error('Quick scan error:', e);
  }
});
