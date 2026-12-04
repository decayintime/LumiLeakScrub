const STORAGE_KEY = 'spindle_leaked_tag_scrubber_enabled';

// Tags whose entire contents should be hidden
const BLOCK_TAGS = [
  'thinking',
  'thought',
  'antthinking',
  'reasoning',
  'scratchpad',
  'internal',
  'internal_thought',
  'reflection',
  'cot',
  'monologue',
];

// Tags where only the stray tag itself should be stripped (prose inside stays)
const WRAPPER_TAGS = [
  'response',
  'output',
  'reply',
  'story',
  'narrative',
  'message',
  'answer',
  'final',
  'content',
];

const ALL_TAGS = [...BLOCK_TAGS, ...WRAPPER_TAGS];

// Paired block tags inside a single text node
const PAIRED_BLOCK_RE = new RegExp(
  `<(${BLOCK_TAGS.join('|')})(?:\\s[^>]*)?>[\\s\\S]*?<\\/\\1>\\s*`,
  'gi'
);

// Unclosed opening block tag at/near start or end of a text node
const OPEN_BLOCK_RE = new RegExp(`<(${BLOCK_TAGS.join('|')})(?:\\s[^>]*)?>`, 'i');

// Any remaining stray opening or closing tag from either list
const STRAY_TAG_RE = new RegExp(`<\\/?(${ALL_TAGS.join('|')})(?:\\s[^>]*)?>`, 'gi');

// Never touch inputs, code blocks, modals, or Live Markdown Input's mirror layer
const SKIP_SELECTOR =
  'textarea, input, select, script, style, code, pre, [contenteditable="true"], [role="dialog"], .lmi-mirror';

function shouldSkip(node) {
  const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  return !el || Boolean(el.closest(SKIP_SELECTOR));
}

export function setup(ctx) {
  let enabled = localStorage.getItem(STORAGE_KEY) !== 'false';
  let isScrubbing = false;
  let rafId = null;

  // Non-destructive tracking so toggling off restores original text cleanly
  const originalTextMap = new WeakMap();
  const lastScrubbedMap = new WeakMap();
  const trackedNodes = new Set();
  const hiddenElements = new Set();

  // Layer 1: Pure CSS hides actual unknown HTML elements if the Markdown parser didn't escape them
  const tagCssSelectors = BLOCK_TAGS.map((t) => `body.lts-enabled ${t}`).join(',\n');
  const removeStyle = ctx.dom.addStyle(`
    ${tagCssSelectors} {
      display: none !important;
    }
    body.lts-enabled .lts-hidden-block {
      display: none !important;
    }
  `);

  function applyBodyClass() {
    document.body.classList.toggle('lts-enabled', enabled);
  }

  function scrubTextNode(node, customTransform) {
    if (!node || !node.isConnected || shouldSkip(node)) return;

    const current = node.nodeValue || '';
    if (!current) return;

    // If the framework updated this node (e.g., streaming), refresh its stored original text
    if (current !== lastScrubbedMap.get(node)) {
      originalTextMap.set(node, current);
    }

    const raw = originalTextMap.get(node) ?? current;
    let cleaned = customTransform ? customTransform(raw) : raw;

    // Strip paired inline block tags, then any orphaned/wrapper tags
    cleaned = cleaned.replace(PAIRED_BLOCK_RE, '');
    cleaned = cleaned.replace(STRAY_TAG_RE, '');

    if (cleaned !== current) {
      node.nodeValue = cleaned;
      lastScrubbedMap.set(node, cleaned);
      trackedNodes.add(node);
    }
  }

  // Layer 2: Handle multi-paragraph leaked blocks (<thinking> in <p>1, </thinking> in <p>3)
  function scrubMultiParagraphBlocks() {
    // Clear stale classes first
    for (const el of hiddenElements) {
      if (!el.isConnected) {
        hiddenElements.delete(el);
      } else {
        el.classList.remove('lts-hidden-block');
      }
    }
    hiddenElements.clear();

    const paragraphs = document.querySelectorAll('p, blockquote');
    const visitedParents = new Set();

    for (const p of paragraphs) {
      if (shouldSkip(p)) continue;
      const parent = p.parentElement;
      if (!parent || visitedParents.has(parent)) continue;
      visitedParents.add(parent);

      let activeTag = null;
      const children = Array.from(parent.children);

      for (const child of children) {
        if (shouldSkip(child)) continue;
        const text = child.textContent || '';

        if (!activeTag) {
          const openMatch = text.match(OPEN_BLOCK_RE);
          if (!openMatch) continue;

          const tagName = openMatch[1];
          const closeRe = new RegExp(`<\\/${tagName}>`, 'i');

          // If it opens and closes in the same element, text-node pass handles it
          if (closeRe.test(text)) continue;

          activeTag = tagName;

          // Hide whole paragraph if nothing precedes the opening tag
          const beforeTag = text.slice(0, openMatch.index).trim();
          if (!beforeTag) {
            child.classList.add('lts-hidden-block');
            hiddenElements.add(child);
          }
        } else {
          const closeRe = new RegExp(`<\\/${activeTag}>`, 'i');
          const closeMatch = text.match(closeRe);

          if (!closeMatch) {
            // Still inside the multi-paragraph thinking block
            child.classList.add('lts-hidden-block');
            hiddenElements.add(child);
          } else {
            const afterTag = text.slice(closeMatch.index + closeMatch[0].length).trim();
            if (!afterTag) {
              child.classList.add('lts-hidden-block');
              hiddenElements.add(child);
            } else {
              // Mixed paragraph: hide everything up to and including </tag>
              const walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
              let foundClose = false;
              let n;
              while ((n = walker.nextNode())) {
                if (foundClose) break;
                const val = originalTextMap.get(n) ?? n.nodeValue ?? '';
                const m = val.match(closeRe);
                if (m) {
                  foundClose = true;
                  scrubTextNode(n, (raw) => raw.slice(m.index + m[0].length).replace(/^\s+/, ''));
                } else {
                  scrubTextNode(n, () => '');
                }
              }
            }
            activeTag = null;
          }
        }
      }
    }
  }

  // Layer 3: Walk visible text nodes for inline blocks and stray tags
  function scrubAllTextNodes() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const val = node.nodeValue;
      if (!val || (!val.includes('<') && !trackedNodes.has(node))) continue;
      scrubTextNode(node);
    }

    // Prune detached nodes to keep memory flat
    for (const n of trackedNodes) {
      if (!n.isConnected) trackedNodes.delete(n);
    }
  }

  function restoreAll() {
    isScrubbing = true;
    try {
      for (const el of hiddenElements) {
        el.classList.remove('lts-hidden-block');
      }
      hiddenElements.clear();

      for (const node of trackedNodes) {
        if (node.isConnected && originalTextMap.has(node)) {
          node.nodeValue = originalTextMap.get(node);
          lastScrubbedMap.delete(node);
        }
      }
      trackedNodes.clear();
    } finally {
      isScrubbing = false;
    }
  }

  function runScrub() {
    if (!enabled || isScrubbing) return;
    isScrubbing = true;
    try {
      scrubMultiParagraphBlocks();
      scrubAllTextNodes();
    } finally {
      isScrubbing = false;
    }
  }

  function scheduleScrub() {
    if (!enabled || isScrubbing || rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      runScrub();
    });
  }

  // Watch DOM & streaming text updates
  const observer = new MutationObserver(() => {
    if (!isScrubbing) scheduleScrub();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  // Toggle inside the chat input bar's Extras menu
  let inputAction = null;
  if (ctx.ui?.registerInputBarAction) {
    inputAction = ctx.ui.registerInputBarAction({
      id: 'toggle-leaked-tag-scrubber',
      label: 'Toggle Tag Scrubber',
      onClick: () => {
        enabled = !enabled;
        localStorage.setItem(STORAGE_KEY, String(enabled));
        applyBodyClass();
        if (enabled) {
          runScrub();
        } else {
          restoreAll();
        }
      },
    });
  }

  applyBodyClass();
  if (enabled) runScrub();

  return () => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    observer.disconnect();
    restoreAll();
    document.body.classList.remove('lts-enabled');
    if (typeof inputAction === 'function') inputAction();
    else inputAction?.dispose?.();
    removeStyle?.();
  };
}
