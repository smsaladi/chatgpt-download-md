// picker.js - In-page response picker for ChatGPT Markdown Download
// Injected into the ChatGPT page. Self-contained IIFE.
(function () {
  'use strict';

  // Prevent double-injection
  if (document.getElementById('__chatgpt-md-picker-banner')) return;

  // -----------------------------------------------------------------------
  // Cleanup registry
  // -----------------------------------------------------------------------
  const cleanupFns = [];

  function cleanup() {
    for (const fn of cleanupFns) {
      try { fn(); } catch (_) { /* ignore */ }
    }
    cleanupFns.length = 0;
  }

  // -----------------------------------------------------------------------
  // Inject highlight styles
  // -----------------------------------------------------------------------
  const style = document.createElement('style');
  style.textContent = `
    .__chatgpt-md-picker-highlight {
      outline: 2px solid #10a37f !important;
      outline-offset: -2px;
      background: rgba(16, 163, 127, 0.06) !important;
      cursor: pointer !important;
      transition: outline-color 0.15s, background 0.15s;
    }
  `;
  document.head.appendChild(style);
  cleanupFns.push(() => style.remove());

  // -----------------------------------------------------------------------
  // Create banner
  // -----------------------------------------------------------------------
  const banner = document.createElement('div');
  banner.id = '__chatgpt-md-picker-banner';
  Object.assign(banner.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    right: '0',
    zIndex: '2147483647',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '16px',
    padding: '10px 20px',
    background: '#1e1e1e',
    borderBottom: '2px solid #10a37f',
    color: '#ececec',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '14px',
    fontWeight: '500',
  });

  const msg = document.createElement('span');
  msg.textContent = 'Click a ChatGPT response to download as Markdown';

  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = 'Cancel';
  Object.assign(cancelBtn.style, {
    padding: '4px 14px',
    background: 'transparent',
    color: '#ececec',
    border: '1px solid #555',
    borderRadius: '4px',
    fontSize: '13px',
    cursor: 'pointer',
  });
  cancelBtn.addEventListener('mouseenter', () => { cancelBtn.style.borderColor = '#888'; });
  cancelBtn.addEventListener('mouseleave', () => { cancelBtn.style.borderColor = '#555'; });
  cancelBtn.addEventListener('click', cleanup);

  banner.appendChild(msg);
  banner.appendChild(cancelBtn);
  document.body.appendChild(banner);
  cleanupFns.push(() => banner.remove());

  // -----------------------------------------------------------------------
  // Find selectable targets: artifact cards AND assistant articles
  // Artifact cards take hover priority since they're nested inside articles.
  // -----------------------------------------------------------------------
  const articles = Array.from(
    document.querySelectorAll('article[data-testid^="conversation-turn"]')
  ).filter(
    (a) => a.querySelector('[data-message-author-role="assistant"]')
  );

  // Artifact cards: containers with .deep-research-result inside.
  // Walk up from .deep-research-result to the .contain-inline-size card container.
  const artifactCards = [];
  const artifactToArticle = new Map(); // artifact card → parent article
  const articleHasArtifact = new Set(); // articles that contain an artifact

  for (const drDiv of document.querySelectorAll('.deep-research-result')) {
    const card = drDiv.closest('.contain-inline-size');
    if (!card) continue;
    const parentArticle = card.closest('article[data-testid^="conversation-turn"]');
    if (!parentArticle || !articles.includes(parentArticle)) continue;
    artifactCards.push(card);
    artifactToArticle.set(card, parentArticle);
    articleHasArtifact.add(parentArticle);
  }

  // -----------------------------------------------------------------------
  // Hover state tracking
  // -----------------------------------------------------------------------
  let currentHighlight = null;

  function setHighlight(el) {
    if (currentHighlight === el) return;
    if (currentHighlight) currentHighlight.classList.remove('__chatgpt-md-picker-highlight');
    if (el) el.classList.add('__chatgpt-md-picker-highlight');
    currentHighlight = el;
  }

  // --- Artifact card hover (higher priority) ---
  for (const card of artifactCards) {
    card.addEventListener('mouseenter', () => setHighlight(card));
    card.addEventListener('mouseleave', () => {
      // When leaving artifact, re-highlight parent article if cursor stays there
      const parent = artifactToArticle.get(card);
      setHighlight(parent || null);
    });
    cleanupFns.push(() => {
      card.classList.remove('__chatgpt-md-picker-highlight');
    });
  }

  // --- Article hover ---
  for (const article of articles) {
    article.addEventListener('mouseenter', () => setHighlight(article));
    article.addEventListener('mouseleave', () => setHighlight(null));
    cleanupFns.push(() => {
      article.classList.remove('__chatgpt-md-picker-highlight');
    });
  }

  // -----------------------------------------------------------------------
  // Click handler
  // -----------------------------------------------------------------------
  function onClick(e) {
    // Check if click is on cancel button
    if (banner.contains(e.target)) return;

    // Determine the target: prefer artifact card over article
    const card = e.target.closest('.contain-inline-size');
    const clickedArtifact = card && artifactCards.includes(card) ? card : null;
    const article = e.target.closest('article[data-testid^="conversation-turn"]');
    const clickedArticle = article && articles.includes(article) ? article : null;

    const target = clickedArtifact || clickedArticle;
    if (!target) return;

    e.preventDefault();
    e.stopPropagation();

    // Convert to markdown
    if (typeof convertSingleTurn !== 'function') {
      // eslint-disable-next-line no-alert
      alert('Markdown converter not loaded. Please try again.');
      cleanup();
      return;
    }

    const markdown = convertSingleTurn(document, target);
    if (!markdown) {
      cleanup();
      return;
    }

    // Build filename: page title + truncated first line of response
    const pageTitle = document.title || 'chatgpt-response';
    const safePage = pageTitle
      .replace(' | ChatGPT', '')
      .replace(/[^a-zA-Z0-9 _-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .substring(0, 60);

    // Get first text line from the response for filename context
    const firstLine = markdown
      .split('\n')
      .find((l) => l && !l.startsWith('#') && !l.startsWith('---'));
    const safeSnippet = (firstLine || '')
      .replace(/[^a-zA-Z0-9 _-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .substring(0, 40);

    const filename =
      (safePage || 'chatgpt-response') +
      (safeSnippet ? '-' + safeSnippet : '') +
      '.md';

    // Trigger download
    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    cleanup();
  }

  document.addEventListener('click', onClick, true);
  cleanupFns.push(() => document.removeEventListener('click', onClick, true));

  // -----------------------------------------------------------------------
  // ESC key to cancel
  // -----------------------------------------------------------------------
  function onKeyDown(e) {
    if (e.key === 'Escape') {
      cleanup();
    }
  }
  document.addEventListener('keydown', onKeyDown, true);
  cleanupFns.push(() => document.removeEventListener('keydown', onKeyDown, true));
})();
