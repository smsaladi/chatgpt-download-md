// markdownify.js - HTML to Markdown converter for ChatGPT conversations
// Ported from Python markdownify (https://github.com/matthewwithanm/python-markdownify)
// Extended with ChatGPT-specific handling for citations, roles, and sr-only elements.
// Plain browser JS (no modules). Exposes MarkdownConverter and convertChatGPTToMarkdown.
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Regex and constants
  // ---------------------------------------------------------------------------
  const lineWithContentRe = /^(.*)$/gm;
  const whitespaceRe = /[\t ]+/g;
  const allWhitespaceRe = /[\t \r\n]+/g;
  const newlineWhitespaceRe = /[\t \r\n]*[\r\n][\t \r\n]*/g;
  const htmlHeadingRe = /^h[1-6]$/;
  const extractNewlinesRe = /^(\n*)((?:.*[^\n])?)(\n*)$/s;
  const backtickRunsRe = /`+/g;

  const ATX = 'atx';
  const ATX_CLOSED = 'atx_closed';
  const UNDERLINED = 'underlined';

  const SPACES = 'spaces';
  const BACKSLASH = 'backslash';

  const ASTERISK = '*';
  const UNDERSCORE = '_';

  // ---------------------------------------------------------------------------
  // Helper functions
  // ---------------------------------------------------------------------------

  function chomp(text) {
    const prefix = text && text[0] === ' ' ? ' ' : '';
    const suffix = text && text[text.length - 1] === ' ' ? ' ' : '';
    const trimmed = text.trim();
    return [prefix, suffix, trimmed];
  }

  function findAncestor(el, tagNames) {
    let current = el.parentNode;
    while (current) {
      if (
        current.nodeType === Node.ELEMENT_NODE &&
        tagNames.includes(current.tagName.toLowerCase())
      ) {
        return current;
      }
      current = current.parentNode;
    }
    return null;
  }

  function isBlockContent(node) {
    if (!node) return false;
    if (node.nodeType === Node.ELEMENT_NODE) return true;
    if (
      node.nodeType === Node.COMMENT_NODE ||
      node.nodeType === Node.DOCUMENT_TYPE_NODE
    )
      return false;
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue.trim() !== '';
    return false;
  }

  function nextBlockContentSibling(node) {
    let sibling = node.nextSibling;
    while (sibling) {
      if (isBlockContent(sibling)) return sibling;
      sibling = sibling.nextSibling;
    }
    return null;
  }

  function shouldRemoveWhitespaceInside(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    if (htmlHeadingRe.test(tag)) return true;
    return [
      'p', 'blockquote', 'article', 'div', 'section',
      'ol', 'ul', 'li', 'dl', 'dt', 'dd',
      'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
    ].includes(tag);
  }

  function shouldRemoveWhitespaceOutside(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    return shouldRemoveWhitespaceInside(el) || el.tagName.toLowerCase() === 'pre';
  }

  function abstractInlineConversion(markupFn, context, el, text, parentTags) {
    if (parentTags.has('_noformat')) return text;
    const [prefix, suffix, chompedText] = chomp(text);
    if (!chompedText) return '';
    const markupPrefix = markupFn.call(context);
    if (!markupPrefix) return text;
    const markupSuffix =
      markupPrefix.startsWith('<') && markupPrefix.endsWith('>')
        ? '</' + markupPrefix.slice(1)
        : markupPrefix;
    return prefix + markupPrefix + chompedText + markupSuffix + suffix;
  }

  function wordWrap(str, width) {
    const words = str.split(' ');
    const lines = [];
    let currentLine = '';
    for (const word of words) {
      if ((currentLine + word).length > width) {
        lines.push(currentLine.trim());
        currentLine = word + ' ';
      } else {
        currentLine += word + ' ';
      }
    }
    if (currentLine) lines.push(currentLine.trim());
    return lines.join('\n');
  }

  // ---------------------------------------------------------------------------
  // MarkdownConverter class
  // ---------------------------------------------------------------------------

  class MarkdownConverter {
    constructor(options) {
      this.options = Object.assign(
        {
          autolinks: true,
          bullets: '*+-',
          code_language: '',
          code_language_callback: null,
          convert: null,
          default_title: false,
          escape_asterisks: true,
          escape_underscores: true,
          escape_misc: false,
          heading_style: ATX,
          keep_inline_images_in: [],
          newline_style: SPACES,
          strip: null,
          strong_em_symbol: ASTERISK,
          sub_symbol: '',
          sup_symbol: '',
          table_infer_header: false,
          wrap: false,
          wrap_width: 80,
        },
        options || {}
      );
      if (this.options.strip !== null && this.options.convert !== null) {
        throw new Error(
          'You may specify either tags to strip or tags to convert, but not both.'
        );
      }
    }

    convert(dom) {
      return this.processTag(dom, new Set());
    }

    processTag(node, parentTags) {
      const tag = node.tagName ? node.tagName.toLowerCase() : '';
      const shouldRemoveInside = shouldRemoveWhitespaceInside(node);

      // Build parent context for children
      const childParentTags = new Set(parentTags);
      if (tag) childParentTags.add(tag);
      if (htmlHeadingRe.test(tag) || tag === 'td' || tag === 'th') {
        childParentTags.add('_inline');
      }
      if (['pre', 'code', 'kbd', 'samp'].includes(tag)) {
        childParentTags.add('_noformat');
      }

      function canIgnore(child) {
        if (child.nodeType === Node.ELEMENT_NODE) return false;
        if (
          child.nodeType === Node.COMMENT_NODE ||
          child.nodeType === Node.DOCUMENT_TYPE_NODE
        )
          return true;
        if (child.nodeType === Node.TEXT_NODE) {
          if (child.nodeValue.trim() !== '') return false;
          if (shouldRemoveInside && (!child.previousSibling || !child.nextSibling))
            return true;
          if (
            shouldRemoveWhitespaceOutside(child.previousSibling) ||
            shouldRemoveWhitespaceOutside(child.nextSibling)
          )
            return true;
          return false;
        }
        return false;
      }

      // Convert children to strings
      const childStrings = [];
      for (const child of node.childNodes) {
        if (canIgnore(child)) continue;
        let s;
        if (child.nodeType === Node.TEXT_NODE) {
          s = this.processText(child, childParentTags);
        } else {
          s = this.processTag(child, childParentTags);
        }
        if (s) childStrings.push(s);
      }

      // Collapse newlines at child boundaries (unless inside <pre>)
      let text;
      if (parentTags.has('pre') || tag === 'pre') {
        text = childStrings.join('');
      } else {
        const collapsed = [''];
        for (const cs of childStrings) {
          const m = extractNewlinesRe.exec(cs);
          const leadingNl = m ? m[1] : '';
          const content = m ? m[2] : cs;
          const trailingNl = m ? m[3] : '';

          if (collapsed[collapsed.length - 1] && leadingNl) {
            const prevTrailing = collapsed.pop();
            const n = Math.min(2, Math.max(prevTrailing.length, leadingNl.length));
            collapsed.push('\n'.repeat(n));
          } else if (leadingNl) {
            collapsed.push(leadingNl);
          }
          collapsed.push(content);
          if (trailingNl) collapsed.push(trailingNl);
        }
        text = collapsed.join('');
      }

      // Apply this tag's conversion function
      const convertFn = this._getConvertFn(tag);
      if (convertFn) {
        text = convertFn.call(this, node, text, parentTags);
      }

      return text;
    }

    processText(node, parentTags) {
      let text = node.nodeValue || '';

      // Normalize whitespace (unless inside <pre>)
      if (!parentTags.has('pre')) {
        if (this.options.wrap) {
          text = text.replace(allWhitespaceRe, ' ');
        } else {
          text = text.replace(newlineWhitespaceRe, '\n').replace(whitespaceRe, ' ');
        }
      }

      // Escape special characters (unless inside code/pre)
      if (!parentTags.has('_noformat')) {
        text = this.escape(text);
      }

      // Strip whitespace at block boundaries
      if (
        shouldRemoveWhitespaceOutside(node.previousSibling) ||
        (node.parentNode &&
          shouldRemoveWhitespaceInside(node.parentNode) &&
          !node.previousSibling)
      ) {
        text = text.replace(/^\s+/, '');
      }
      if (
        shouldRemoveWhitespaceOutside(node.nextSibling) ||
        (node.parentNode &&
          shouldRemoveWhitespaceInside(node.parentNode) &&
          !node.nextSibling)
      ) {
        text = text.replace(/\s+$/, '');
      }

      return text;
    }

    _getConvertFn(tag) {
      if (!tag || !this.shouldConvertTag(tag)) return null;
      const fnName = 'convert_' + tag.replace(/[\[\]:-]/g, '_');
      if (typeof this[fnName] === 'function') return this[fnName];
      const m = htmlHeadingRe.exec(tag);
      if (m) {
        const n = parseInt(tag.charAt(1), 10);
        return function (el, text, pt) {
          return this._convertHn(n, el, text, pt);
        };
      }
      return null;
    }

    shouldConvertTag(tag) {
      const t = tag.toLowerCase();
      if (this.options.strip !== null) return !this.options.strip.includes(t);
      if (this.options.convert !== null) return this.options.convert.includes(t);
      return true;
    }

    escape(text) {
      if (!text) return '';
      if (this.options.escape_misc) {
        text = text
          .replace(/([\\&<`\[\]>~=+|])/g, '\\$1')
          .replace(/(\s|^)(-+(?:\s|$))/g, '$1\\$2')
          .replace(/(\s|^)(#{1,6}(?:\s|$))/g, '$1\\$2')
          .replace(/((?:\s|^)[0-9]{1,9})([.)](?:\s|$))/g, '$1\\$2');
      }
      if (this.options.escape_asterisks) text = text.replace(/\*/g, '\\*');
      if (this.options.escape_underscores) text = text.replace(/_/g, '\\_');
      return text;
    }

    underline(text, padChar) {
      text = (text || '').trimEnd();
      return text ? '\n\n' + text + '\n' + padChar.repeat(text.length) + '\n\n' : '';
    }

    // ----- Tag conversion methods -----

    convert_a(el, text, parentTags) {
      if (parentTags.has('_noformat')) return text;
      const [prefix, suffix, chompedText] = chomp(text);
      if (!chompedText) return '';
      const href = el.getAttribute('href');
      let title = el.getAttribute('title');
      if (
        this.options.autolinks &&
        chompedText.replace(/\\_/g, '_') === href &&
        !title &&
        !this.options.default_title
      ) {
        return '<' + href + '>';
      }
      if (this.options.default_title && !title) title = href;
      const titlePart = title ? ' "' + title.replace(/"/g, '\\"') + '"' : '';
      return href
        ? prefix + '[' + chompedText + '](' + href + titlePart + ')' + suffix
        : text;
    }

    convert_b(el, text, parentTags) {
      return abstractInlineConversion(
        () => this.options.strong_em_symbol.repeat(2),
        this, el, text, parentTags
      );
    }

    convert_blockquote(el, text, parentTags) {
      text = (text || '').trim();
      if (parentTags.has('_inline')) return ' ' + text + ' ';
      if (!text) return '\n';
      text = text.replace(lineWithContentRe, (m, p1) => (p1 ? '> ' + p1 : '>'));
      return '\n' + text + '\n\n';
    }

    convert_br(el, text, parentTags) {
      if (parentTags.has('_inline')) return ' ';
      return this.options.newline_style.toLowerCase() === BACKSLASH ? '\\\n' : '  \n';
    }

    convert_code(el, text, parentTags) {
      if (parentTags.has('_noformat')) return text;
      const [prefix, suffix, chompedText] = chomp(text);
      if (!chompedText) return '';
      const runs = chompedText.match(backtickRunsRe) || [];
      const maxBt = runs.reduce((max, r) => Math.max(max, r.length), 0);
      const delim = '`'.repeat(maxBt + 1);
      const padded = maxBt > 0 ? ' ' + chompedText + ' ' : chompedText;
      return prefix + delim + padded + delim + suffix;
    }

    convert_del(el, text, parentTags) {
      return abstractInlineConversion(() => '~~', this, el, text, parentTags);
    }

    convert_div(el, text, parentTags) {
      if (parentTags.has('_inline')) return ' ' + text.trim() + ' ';
      text = text.trim();
      return text ? '\n\n' + text + '\n\n' : '';
    }

    convert_article(el, text, parentTags) {
      return this.convert_div(el, text, parentTags);
    }

    convert_section(el, text, parentTags) {
      return this.convert_div(el, text, parentTags);
    }

    convert_em(el, text, parentTags) {
      return abstractInlineConversion(
        () => this.options.strong_em_symbol,
        this, el, text, parentTags
      );
    }

    convert_kbd(el, text, parentTags) {
      return this.convert_code(el, text, parentTags);
    }

    convert_i(el, text, parentTags) {
      return this.convert_em(el, text, parentTags);
    }

    convert_dd(el, text, parentTags) {
      text = (text || '').trim();
      if (parentTags.has('_inline')) return ' ' + text + ' ';
      if (!text) return '\n';
      text = text.replace(lineWithContentRe, (m, p1) => (p1 ? '    ' + p1 : ''));
      text = ':' + text.slice(1);
      return text + '\n';
    }

    convert_dl(el, text, parentTags) {
      return this.convert_div(el, text, parentTags);
    }

    convert_dt(el, text, parentTags) {
      text = (text || '').trim().replace(allWhitespaceRe, ' ');
      if (parentTags.has('_inline')) return ' ' + text + ' ';
      if (!text) return '\n';
      return '\n\n' + text + '\n';
    }

    _convertHn(n, el, text, parentTags) {
      if (parentTags.has('_inline')) return text;
      n = Math.max(1, Math.min(6, n));
      const style = this.options.heading_style.toLowerCase();
      text = text.trim();
      if (style === UNDERLINED && n <= 2) {
        return this.underline(text, n === 1 ? '=' : '-');
      }
      text = text.replace(allWhitespaceRe, ' ');
      const hashes = '#'.repeat(n);
      if (style === ATX_CLOSED) return '\n\n' + hashes + ' ' + text + ' ' + hashes + '\n\n';
      return '\n\n' + hashes + ' ' + text + '\n\n';
    }

    convert_hr(el, text, parentTags) {
      return '\n\n---\n\n';
    }

    convert_img(el, text, parentTags) {
      const alt = el.getAttribute('alt') || '';
      const src = el.getAttribute('src') || '';
      const title = el.getAttribute('title') || '';
      const titlePart = title ? ' "' + title.replace(/"/g, '\\"') + '"' : '';
      if (
        parentTags.has('_inline') &&
        (!el.parentNode ||
          !this.options.keep_inline_images_in.includes(el.parentNode.tagName.toLowerCase()))
      ) {
        return alt;
      }
      return '![' + alt + '](' + src + titlePart + ')';
    }

    convert_list(el, text, parentTags) {
      let beforeParagraph = false;
      const nextSib = nextBlockContentSibling(el);
      if (nextSib && nextSib.tagName && !['ul', 'ol'].includes(nextSib.tagName.toLowerCase())) {
        beforeParagraph = true;
      }
      if (parentTags.has('li')) {
        return '\n' + text.replace(/\n+$/, '');
      }
      return '\n\n' + text + (beforeParagraph ? '\n' : '');
    }

    convert_ul(el, text, parentTags) {
      return this.convert_list(el, text, parentTags);
    }

    convert_ol(el, text, parentTags) {
      return this.convert_list(el, text, parentTags);
    }

    convert_li(el, text, parentTags) {
      text = (text || '').trim();
      if (!text) return '\n';
      const parent = el.parentNode;
      let bullet;
      if (parent && parent.tagName && parent.tagName.toLowerCase() === 'ol') {
        const startAttr = parent.getAttribute('start');
        const start = startAttr && !isNaN(startAttr) ? parseInt(startAttr, 10) : 1;
        const prevLis = Array.from(parent.children).filter(
          (c) => c.tagName && c.tagName.toLowerCase() === 'li'
        );
        bullet = (start + prevLis.indexOf(el)) + '.';
      } else {
        let depth = -1;
        let cur = el;
        while (cur) {
          if (cur.tagName && cur.tagName.toLowerCase() === 'ul') depth++;
          cur = cur.parentNode;
        }
        const bullets = this.options.bullets;
        bullet = bullets[depth % bullets.length];
      }
      bullet += ' ';
      const bw = bullet.length;
      const indent = ' '.repeat(bw);
      text = text.replace(lineWithContentRe, (m, p1) => (p1 ? indent + p1 : ''));
      text = bullet + text.slice(bw);
      return text + '\n';
    }

    convert_p(el, text, parentTags) {
      if (parentTags.has('_inline')) return ' ' + text.trim() + ' ';
      text = text.trim();
      if (this.options.wrap && this.options.wrap_width != null) {
        text = text
          .split('\n')
          .map((l) => wordWrap(l.trimStart(), this.options.wrap_width))
          .join('\n');
      }
      return text ? '\n\n' + text + '\n\n' : '';
    }

    convert_pre(el, text, parentTags) {
      if (!text) return '';
      let lang = this.options.code_language;
      if (this.options.code_language_callback) {
        lang = this.options.code_language_callback(el) || lang;
      }
      // Strip one leading/trailing newline
      text = text.replace(/^ *\n/, '').replace(/\n *$/, '');
      return '\n\n```' + lang + '\n' + text + '\n```\n\n';
    }

    convert_q(el, text, parentTags) {
      return '"' + text + '"';
    }

    convert_script(el, text, parentTags) {
      return '';
    }

    convert_style(el, text, parentTags) {
      return '';
    }

    convert_s(el, text, parentTags) {
      return this.convert_del(el, text, parentTags);
    }

    convert_strong(el, text, parentTags) {
      return this.convert_b(el, text, parentTags);
    }

    convert_samp(el, text, parentTags) {
      return this.convert_code(el, text, parentTags);
    }

    convert_sub(el, text, parentTags) {
      return abstractInlineConversion(() => this.options.sub_symbol, this, el, text, parentTags);
    }

    convert_sup(el, text, parentTags) {
      return abstractInlineConversion(() => this.options.sup_symbol, this, el, text, parentTags);
    }

    convert_table(el, text, parentTags) {
      return '\n\n' + text.trim() + '\n\n';
    }

    convert_caption(el, text, parentTags) {
      return text.trim() + '\n\n';
    }

    convert_figcaption(el, text, parentTags) {
      return '\n\n' + text.trim() + '\n\n';
    }

    convert_td(el, text, parentTags) {
      let colspan = 1;
      const cs = el.getAttribute('colspan');
      if (cs && !isNaN(cs)) colspan = Math.max(1, Math.min(1000, parseInt(cs, 10)));
      return ' ' + text.trim().replace(/\n/g, ' ') + ' |'.repeat(colspan);
    }

    convert_th(el, text, parentTags) {
      return this.convert_td(el, text, parentTags);
    }

    convert_tr(el, text, parentTags) {
      const cells = Array.from(el.children).filter((c) => {
        const t = c.tagName ? c.tagName.toLowerCase() : '';
        return t === 'td' || t === 'th';
      });
      const isFirstRow = !el.previousElementSibling;
      const isHeadRow =
        cells.every((c) => c.tagName && c.tagName.toLowerCase() === 'th') ||
        (el.parentNode &&
          el.parentNode.tagName &&
          el.parentNode.tagName.toLowerCase() === 'thead' &&
          el.parentNode.children.length === 1);
      const isHeadRowMissing =
        (isFirstRow && el.parentNode && el.parentNode.tagName.toLowerCase() !== 'tbody') ||
        (isFirstRow &&
          el.parentNode &&
          el.parentNode.tagName.toLowerCase() === 'tbody' &&
          !el.parentNode.parentNode.querySelector('thead'));

      let fullColspan = 0;
      for (const cell of cells) {
        const cs = cell.getAttribute('colspan');
        fullColspan += cs && !isNaN(cs) ? Math.max(1, Math.min(1000, parseInt(cs, 10))) : 1;
      }

      let overline = '';
      let underline = '';
      if ((isHeadRow || (isHeadRowMissing && this.options.table_infer_header)) && isFirstRow) {
        underline += '| ' + Array(fullColspan).fill('---').join(' | ') + ' |\n';
      } else if (
        (isHeadRowMissing && !this.options.table_infer_header) ||
        (isFirstRow &&
          (el.parentNode.tagName.toLowerCase() === 'table' ||
            (el.parentNode.tagName.toLowerCase() === 'tbody' &&
              !el.parentNode.previousElementSibling)))
      ) {
        overline += '| ' + Array(cells.length).fill('').join(' | ') + ' |\n';
        overline += '| ' + Array(cells.length).fill('---').join(' | ') + ' |\n';
      }
      return overline + '|' + text + '\n' + underline;
    }
  }

  // ---------------------------------------------------------------------------
  // ChatGPT-specific conversion
  // ---------------------------------------------------------------------------

  function convertChatGPTToMarkdown(doc) {
    const converter = new MarkdownConverter({
      heading_style: ATX,
      escape_asterisks: false,
      escape_underscores: false,
      code_language_callback: function (el) {
        // Detect language from <code class="language-xxx">
        const codeEl = el.querySelector('code');
        if (codeEl) {
          for (const cls of codeEl.classList) {
            if (cls.startsWith('language-')) return cls.slice(9);
          }
        }
        // Detect from ChatGPT code block header
        const header = el.previousElementSibling;
        if (header) {
          const span = header.querySelector('span');
          if (span && span.textContent) {
            const lang = span.textContent.trim().toLowerCase();
            if (lang && lang.length < 20) return lang;
          }
        }
        return '';
      },
    });

    const articles = doc.querySelectorAll('article[data-testid^="conversation-turn"]');
    if (articles.length === 0) {
      const main = doc.querySelector('main');
      if (main) return converter.convert(main).trim();
      return '';
    }

    const parts = [];
    const allCitations = [];
    let citIndex = 0;

    // Page title
    const titleEl = doc.querySelector('title');
    const pageTitle = titleEl ? titleEl.textContent.trim() : '';
    if (pageTitle && !pageTitle.startsWith('ChatGPT')) {
      parts.push('# ' + pageTitle.replace(' | ChatGPT', ''));
    }

    for (const article of articles) {
      const roleDivs = article.querySelectorAll('[data-message-author-role]');
      if (roleDivs.length === 0) continue;

      for (const roleDiv of roleDivs) {
        const role = roleDiv.getAttribute('data-message-author-role');
        const roleLabel = role === 'user' ? 'You' : 'ChatGPT';

        // Find content element
        const markdownDiv =
          roleDiv.querySelector('[class*="markdown"]') ||
          roleDiv.querySelector('.whitespace-pre-wrap');
        if (!markdownDiv) continue;

        // Clone and preprocess
        const clone = markdownDiv.cloneNode(true);

        // Remove sr-only elements
        for (const srOnly of clone.querySelectorAll('.sr-only')) {
          srOnly.remove();
        }

        // Convert citation pills to text links
        const pills = clone.querySelectorAll('[data-testid="webpage-citation-pill"]');
        for (const pill of pills) {
          const link = pill.querySelector('a[href]');
          if (!link) {
            pill.remove();
            continue;
          }
          const href = link.getAttribute('href') || '';
          const cleanUrl = href.split('#:~:text=')[0];
          let domain = '';
          try {
            domain = new URL(cleanUrl).hostname.replace(/^www\./, '');
          } catch (e) {
            domain = cleanUrl;
          }

          citIndex++;
          // Deduplicate
          if (!allCitations.some((c) => c.url === cleanUrl)) {
            allCitations.push({ index: citIndex, url: cleanUrl, domain: domain });
          }

          const refText = doc.createTextNode(
            ' [' + (domain || citIndex) + '](' + cleanUrl + ')'
          );
          // The pill may be wrapped in an outer span with data-state
          const outer = pill.parentElement;
          if (outer && outer.tagName === 'SPAN' && outer.hasAttribute('data-state')) {
            outer.replaceWith(refText);
          } else {
            pill.replaceWith(refText);
          }
        }

        // Convert
        let md;
        if (role === 'user') {
          md = clone.textContent.trim();
        } else {
          md = converter.convert(clone);
        }

        md = md.replace(/\n{3,}/g, '\n\n').trim();
        if (md) {
          parts.push('## ' + roleLabel + '\n\n' + md);
        }
      }
    }

    // References section
    if (allCitations.length > 0) {
      const refs = allCitations
        .map((c) => c.index + '. [' + (c.domain || c.url) + '](' + c.url + ')')
        .join('\n');
      parts.push('## References\n\n' + refs);
    }

    return parts.join('\n\n---\n\n') + '\n';
  }

  // ---------------------------------------------------------------------------
  // Single-turn conversion (used by picker)
  // ---------------------------------------------------------------------------

  function convertSingleTurn(doc, articleEl) {
    const converter = new MarkdownConverter({
      heading_style: ATX,
      escape_asterisks: false,
      escape_underscores: false,
      code_language_callback: function (el) {
        const codeEl = el.querySelector('code');
        if (codeEl) {
          for (const cls of codeEl.classList) {
            if (cls.startsWith('language-')) return cls.slice(9);
          }
        }
        const header = el.previousElementSibling;
        if (header) {
          const span = header.querySelector('span');
          if (span && span.textContent) {
            const lang = span.textContent.trim().toLowerCase();
            if (lang && lang.length < 20) return lang;
          }
        }
        return '';
      },
    });

    const parts = [];
    const allCitations = [];
    let citIndex = 0;

    // Page title
    const titleEl = doc.querySelector('title');
    const pageTitle = titleEl ? titleEl.textContent.trim() : '';
    if (pageTitle && !pageTitle.startsWith('ChatGPT')) {
      parts.push('# ' + pageTitle.replace(' | ChatGPT', ''));
    }

    const roleDivs = articleEl.querySelectorAll('[data-message-author-role]');
    for (const roleDiv of roleDivs) {
      const role = roleDiv.getAttribute('data-message-author-role');
      const roleLabel = role === 'user' ? 'You' : 'ChatGPT';

      const markdownDiv =
        roleDiv.querySelector('[class*="markdown"]') ||
        roleDiv.querySelector('.whitespace-pre-wrap');
      if (!markdownDiv) continue;

      const clone = markdownDiv.cloneNode(true);

      // Remove sr-only elements
      for (const srOnly of clone.querySelectorAll('.sr-only')) {
        srOnly.remove();
      }

      // Convert citation pills to text links
      const pills = clone.querySelectorAll('[data-testid="webpage-citation-pill"]');
      for (const pill of pills) {
        const link = pill.querySelector('a[href]');
        if (!link) {
          pill.remove();
          continue;
        }
        const href = link.getAttribute('href') || '';
        const cleanUrl = href.split('#:~:text=')[0];
        let domain = '';
        try {
          domain = new URL(cleanUrl).hostname.replace(/^www\./, '');
        } catch (e) {
          domain = cleanUrl;
        }

        citIndex++;
        if (!allCitations.some((c) => c.url === cleanUrl)) {
          allCitations.push({ index: citIndex, url: cleanUrl, domain: domain });
        }

        const refText = doc.createTextNode(
          ' [' + (domain || citIndex) + '](' + cleanUrl + ')'
        );
        const outer = pill.parentElement;
        if (outer && outer.tagName === 'SPAN' && outer.hasAttribute('data-state')) {
          outer.replaceWith(refText);
        } else {
          pill.replaceWith(refText);
        }
      }

      // Convert
      let md;
      if (role === 'user') {
        md = clone.textContent.trim();
      } else {
        md = converter.convert(clone);
      }

      md = md.replace(/\n{3,}/g, '\n\n').trim();
      if (md) {
        parts.push('## ' + roleLabel + '\n\n' + md);
      }
    }

    // References section
    if (allCitations.length > 0) {
      const refs = allCitations
        .map((c) => c.index + '. [' + (c.domain || c.url) + '](' + c.url + ')')
        .join('\n');
      parts.push('## References\n\n' + refs);
    }

    return parts.join('\n\n---\n\n') + '\n';
  }

  // ---------------------------------------------------------------------------
  // Expose globally
  // ---------------------------------------------------------------------------
  window.MarkdownConverter = MarkdownConverter;
  window.convertChatGPTToMarkdown = convertChatGPTToMarkdown;
  window.convertSingleTurn = convertSingleTurn;
})();
