/**
 * PrivacyLens - Unified Content Script Bundle (Self-Contained for MV3)
 * Bundles PII Patterns, DOM & Regex Detectors, DOM Context Extractor, Action Executor, and Bridge.
 */

(function() {
  console.log('[PrivacyLens] Content Script Bundle Initialized on:', window.location.href);

  // --- 1. PII PATTERNS & VALIDATORS ---
  function isValidLuhn(cardNumber) {
    const cleanNum = String(cardNumber).replace(/[\s-]/g, '');
    if (!/^\d{13,19}$/.test(cleanNum)) return false;
    let sum = 0, shouldDouble = false;
    for (let i = cleanNum.length - 1; i >= 0; i--) {
      let digit = parseInt(cleanNum.charAt(i), 10);
      if (shouldDouble) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  }

  const verhoeffD = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
  ];
  const verhoeffP = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
  ];

  function isValidAadhaar(numStr) {
    const clean = String(numStr).replace(/[\s-]/g, '');
    if (!/^[2-9]\d{11}$/.test(clean)) return false;
    let c = 0;
    const reversed = clean.split('').reverse().map(Number);
    for (let i = 0; i < reversed.length; i++) {
      c = verhoeffD[c][verhoeffP[i % 8][reversed[i]]];
    }
    return c === 0;
  }

  const PII_PATTERNS = [
    {
      type: 'CREDIT_CARD',
      name: 'Credit Card',
      category: 'FINANCIAL',
      severity: 'CRITICAL',
      regex: /\b(?:\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}|\d{4}[ -]\d{6}[ -]\d{5})\b/g,
      validator: isValidLuhn,
      badgeColor: '#EF4444',
      badgeText: 'CREDIT_CARD'
    },
    {
      type: 'CVV',
      name: 'Card CVV',
      category: 'FINANCIAL',
      severity: 'CRITICAL',
      regex: /\b(?:cvv|cvc|security code)[\s:=#]*(\d{3,4})\b/gi,
      badgeColor: '#DC2626',
      badgeText: 'CVV'
    },
    {
      type: 'AADHAAR',
      name: 'Aadhaar (UIDAI)',
      category: 'GOVERNMENT_ID',
      severity: 'CRITICAL',
      regex: /\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b/g,
      validator: isValidAadhaar,
      badgeColor: '#F59E0B',
      badgeText: 'AADHAAR'
    },
    {
      type: 'PAN_CARD',
      name: 'PAN Card',
      category: 'GOVERNMENT_ID',
      severity: 'CRITICAL',
      regex: /\b[A-Z]{5}[0-9]{4}[A-Z]{1}\b/g,
      badgeColor: '#F59E0B',
      badgeText: 'PAN_CARD'
    },
    {
      type: 'US_SSN',
      name: 'US SSN',
      category: 'GOVERNMENT_ID',
      severity: 'CRITICAL',
      regex: /\b(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g,
      badgeColor: '#F59E0B',
      badgeText: 'SSN'
    },
    {
      type: 'EMAIL',
      name: 'Email Address',
      category: 'CONTACT',
      severity: 'HIGH',
      regex: /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g,
      badgeColor: '#3B82F6',
      badgeText: 'EMAIL'
    },
    {
      type: 'PHONE_IN',
      name: 'Phone Number (India)',
      category: 'CONTACT',
      severity: 'HIGH',
      regex: /\b(?:(?:\+91|91)[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g,
      badgeColor: '#3B82F6',
      badgeText: 'PHONE'
    },
    {
      type: 'JWT_TOKEN',
      name: 'JWT Token',
      category: 'CREDENTIALS',
      severity: 'CRITICAL',
      regex: /\beyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*\b/g,
      badgeColor: '#9333EA',
      badgeText: 'JWT_TOKEN'
    }
  ];

  const SENSITIVE_INPUT_KEYWORDS = [
    'password', 'passwd', 'secret', 'token', 'auth',
    'ssn', 'aadhaar', 'uidai', 'pan', 'passport',
    'card', 'cc_num', 'cvv', 'cvc', 'creditcard', 'debitcard',
    'otp', 'pin', 'salary', 'diagnosis', 'medical'
  ];

  const SENSITIVE_AUTOCOMPLETE_VALUES = [
    'current-password', 'new-password', 'one-time-code',
    'cc-name', 'cc-number', 'cc-exp', 'cc-csc', 'bday'
  ];

  function isElementVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    return rect.bottom >= 0 && rect.right >= 0 &&
           rect.top <= (window.innerHeight || document.documentElement.clientHeight) &&
           rect.left <= (window.innerWidth || document.documentElement.clientWidth);
  }

  function getUniqueSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;
    if (el.getAttribute('name')) return `${el.tagName.toLowerCase()}[name="${CSS.escape(el.getAttribute('name'))}"]`;
    return el.tagName.toLowerCase();
  }

  // --- 2. LAYER 1 & 2 PII SCANNER ---
  function scanLayer1DOM() {
    const results = [];
    let idCounter = 1;
    const formElements = Array.from(document.querySelectorAll('input, textarea, select, [contenteditable="true"], [data-sensitive="true"]'));

    formElements.forEach((el) => {
      if (!isElementVisible(el)) return;
      const rect = el.getBoundingClientRect();
      const type = (el.getAttribute('type') || '').toLowerCase();
      const name = (el.getAttribute('name') || '').toLowerCase();
      const id = (el.getAttribute('id') || '').toLowerCase();
      const placeholder = (el.getAttribute('placeholder') || '').toLowerCase();
      const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
      const isExplicitSensitive = el.getAttribute('data-sensitive') === 'true';

      let detectedType = null;
      let badgeColor = '#EF4444';
      let badgeText = 'SENSITIVE';
      let severity = 'HIGH';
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
        severity = 'CRITICAL';
        category = autocomplete.startsWith('cc-') ? 'FINANCIAL' : 'PERSONAL';
      } else {
        const combinedText = `${name} ${id} ${placeholder}`;
        for (const kw of SENSITIVE_INPUT_KEYWORDS) {
          if (combinedText.includes(kw)) {
            detectedType = kw.toUpperCase();
            badgeText = kw.toUpperCase();
            badgeColor = ['card', 'cvv', 'ssn', 'aadhaar'].includes(kw) ? '#EF4444' : '#F59E0B';
            severity = ['card', 'cvv', 'ssn', 'aadhaar', 'password'].includes(kw) ? 'CRITICAL' : 'HIGH';
            category = ['card', 'cvv', 'salary'].includes(kw) ? 'FINANCIAL' : 'PERSONAL';
            break;
          }
        }
      }

      if (detectedType) {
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

  function scanLayer2Regex() {
    const results = [];
    let idCounter = 1;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        const parent = node.parentElement;
        if (!parent || ['script', 'style', 'noscript', 'svg', 'canvas'].includes(parent.tagName.toLowerCase())) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!isElementVisible(parent)) return NodeFilter.FILTER_REJECT;
        if ((node.textContent || '').trim().length < 3) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let currentNode = walker.nextNode();
    while (currentNode) {
      const text = currentNode.textContent || '';
      const textNode = currentNode;

      for (const pattern of PII_PATTERNS) {
        pattern.regex.lastIndex = 0;
        let match;
        while ((match = pattern.regex.exec(text)) !== null) {
          const matchText = match[0];
          if (pattern.validator && !pattern.validator(matchText)) continue;

          try {
            const range = document.createRange();
            range.setStart(textNode, match.index);
            range.setEnd(textNode, match.index + matchText.length);
            const rRect = range.getBoundingClientRect();

            if (rRect.width > 0 && rRect.height > 0) {
              results.push({
                id: `L2_${idCounter++}_${pattern.type}`,
                type: pattern.type,
                category: pattern.category,
                severity: pattern.severity,
                confidence: pattern.validator ? 0.98 : 0.88,
                layer: 'LAYER_2_REGEX',
                bbox: {
                  x: Math.round(rRect.left + window.scrollX),
                  y: Math.round(rRect.top + window.scrollY),
                  width: Math.round(rRect.width),
                  height: Math.round(rRect.height)
                },
                badgeText: pattern.badgeText,
                badgeColor: pattern.badgeColor,
                previewMasked: '***'
              });
            }
          } catch (e) {}
        }
      }
      currentNode = walker.nextNode();
    }
    return results;
  }

  // Helper to find associated label or question title (works on Google Forms, Material, React, SPAs)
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

  // --- 3. DOM CONTEXT EXTRACTOR & SET-OF-MARK (SoM) MAPPER ---
  function extractDOMContext() {
    const rawElements = Array.from(document.querySelectorAll(
      'button, input, textarea, select, a[href], [role="button"], [role="link"], [role="checkbox"], [role="radio"], [tabindex]:not([tabindex="-1"])'
    ));

    const elements = [];
    let counter = 1;

    rawElements.forEach((el) => {
      if (!isElementVisible(el)) return;
      const somId = counter++;
      // Stamp unique attribute directly onto DOM element for 100% reliable action execution
      el.setAttribute('data-privacylens-id', String(somId));

      const rect = el.getBoundingClientRect();
      const tag = el.tagName.toLowerCase();
      const type = el.getAttribute('type') || undefined;
      const semanticName = findAssociatedLabel(el);
      const text = (el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);

      elements.push({
        id: somId,
        tagName: tag,
        type,
        role: el.getAttribute('role') || (tag === 'button' ? 'button' : tag === 'a' ? 'link' : tag === 'input' ? 'input' : 'generic'),
        name: semanticName,
        text,
        placeholder: el.getAttribute('placeholder') || undefined,
        selector: `[data-privacylens-id="${somId}"]`,
        isInteractive: !el.hasAttribute('disabled'),
        bbox: {
          x: Math.round(rect.left + window.scrollX),
          y: Math.round(rect.top + window.scrollY),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        }
      });
    });

    return {
      title: document.title,
      url: window.location.href,
      domain: window.location.hostname,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY
      },
      elements,
      formsSummary: []
    };
  }

  // --- 4. ACTION EXECUTOR & GLOWING HIGHLIGHT OVERLAY ---
  let highlightOverlay = null;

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

  async function highlightTarget(el, duration = 500) {
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });

    const overlay = getHighlightOverlay();
    const rect = el.getBoundingClientRect();
    overlay.style.left = `${rect.left + window.scrollX - 4}px`;
    overlay.style.top = `${rect.top + window.scrollY - 4}px`;
    overlay.style.width = `${rect.width + 8}px`;
    overlay.style.height = `${rect.height + 8}px`;
    overlay.style.opacity = '1';

    await new Promise((r) => setTimeout(r, duration));
    overlay.style.opacity = '0';
  }

  let domMap = [];

  function findTarget(cmd) {
    if (!cmd) return null;

    // 1. Try finding by direct data-privacylens-id stamped attribute
    if (cmd.targetId) {
      const byAttr = document.querySelector(`[data-privacylens-id="${cmd.targetId}"]`);
      if (byAttr) return byAttr;
    }

    // 2. Try direct targetSelector
    if (cmd.targetSelector) {
      try {
        const el = document.querySelector(cmd.targetSelector);
        if (el) return el;
      } catch (e) {}
    }

    // 3. Fallback scan across all interactive form and button elements
    const desc = (cmd.description || '').toLowerCase();
    const allCandidates = Array.from(document.querySelectorAll('button, input, textarea, select, a, [role="button"], [role="link"], [role="checkbox"]'));

    for (const el of allCandidates) {
      const text = (el.innerText || el.textContent || el.getAttribute('name') || el.getAttribute('placeholder') || el.getAttribute('aria-label') || '').toLowerCase();
      if (text && desc && (desc.includes(text) || text.includes(desc))) {
        return el;
      }
    }

    return null;
  }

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

  async function executeCommand(cmd) {
    if (!cmd) return { success: false, error: 'Empty command' };
    const t0 = Date.now();
    try {
      if (cmd.action === 'click') {
        const target = findTarget(cmd);
        if (!target) return { success: false, action: 'click', error: 'Target element not found' };
        await highlightTarget(target, 400);

        if (target.type === 'checkbox' || target.type === 'radio' || target.getAttribute('role') === 'checkbox') {
          target.checked = !target.checked;
          target.dispatchEvent(new Event('change', { bubbles: true }));
          target.dispatchEvent(new Event('input', { bubbles: true }));
        }

        target.focus();
        target.click();
        return { success: true, action: 'click', message: `Clicked ${target.tagName.toLowerCase()}` };
      } else if (cmd.action === 'type') {
        const target = findTarget(cmd);
        if (!target) return { success: false, action: 'type', error: 'Input target not found' };
        await highlightTarget(target, 350);

        target.focus();
        target.click();

        // 1. Select existing text if any
        if (typeof target.select === 'function') {
          try { target.select(); } catch (e) {}
        }

        // 2. Try native execCommand insertText (Google Forms / contenteditable)
        const textToInsert = cmd.text || '';
        try {
          document.execCommand('insertText', false, textToInsert);
        } catch (e) {}

        // 3. Fallback with Prototype property setter if value not changed
        if (target.value !== textToInsert) {
          const prototype = Object.getPrototypeOf(target);
          const valueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
          if (valueSetter) {
            valueSetter.call(target, textToInsert);
          } else {
            target.value = textToInsert;
          }
        }

        // 4. React value tracker sync
        if (target._valueTracker) {
          target._valueTracker.setValue('');
        }

        // 5. Fire event suite
        target.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: textToInsert }));
        target.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: textToInsert }));
        target.dispatchEvent(new Event('input', { bubbles: true }));
        target.dispatchEvent(new Event('change', { bubbles: true }));
        target.dispatchEvent(new Event('blur', { bubbles: true }));

        return { success: true, action: 'type', message: `Typed "${textToInsert}"` };
      } else if (cmd.action === 'scroll') {
        const amount = cmd.amount || 450;
        performScroll(amount, cmd.direction || 'down');
        await new Promise((r) => setTimeout(r, 450));
        return { success: true, action: 'scroll', message: `Scrolled ${cmd.direction || 'down'} ${amount}px` };
      } else if (cmd.action === 'wait') {
        await new Promise((r) => setTimeout(r, cmd.amount || 800));
        return { success: true, action: 'wait', message: 'Waited' };
      } else if (cmd.action === 'select') {
        const target = findTarget(cmd);
        if (!target || target.tagName.toLowerCase() !== 'select') {
          return { success: false, action: 'select', error: 'Select element not found' };
        }
        await highlightTarget(target, 400);
        target.value = cmd.value || cmd.text || '';
        target.dispatchEvent(new Event('change', { bubbles: true }));
        return { success: true, action: 'select', message: `Selected ${target.value}` };
      }
      return { success: false, action: cmd.action, error: 'Unsupported action' };
    } catch (err) {
      return { success: false, action: cmd.action, error: err.message };
    }
  }

  // --- 5. MESSAGE LISTENER ---
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'SCAN_DOM_PII') {
      const l1 = scanLayer1DOM();
      const l2 = scanLayer2Regex();
      const domContext = extractDOMContext();
      domMap = domContext.elements;

      sendResponse({
        success: true,
        pii: { layer1: l1, layer2: l2 },
        domContext,
        viewport: domContext.viewport
      });
    } else if (message.action === 'EXECUTE_ACTION') {
      executeCommand(message.payload?.command).then((res) => {
        sendResponse({ success: res.success, result: res });
      });
      return true;
    }
    return true;
  });
})();
