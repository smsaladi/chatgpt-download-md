import { readFileSync } from "fs";
import { JSDOM } from "jsdom";

// ---------------------------------------------------------------------------
// Setup helpers
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  \u2713 ${message}`);
  } else {
    failed++;
    console.log(`  \u2717 ${message}`);
  }
}

function assertIncludes(haystack, needle, message) {
  assert(haystack.includes(needle), message || `output includes "${needle}"`);
}

function assertNotIncludes(haystack, needle, message) {
  assert(!haystack.includes(needle), message || `output does not include "${needle}"`);
}

function assertMatch(str, regex, message) {
  assert(regex.test(str), message || `output matches ${regex}`);
}

/** Create a JSDOM window with the converter loaded. */
function makeWindow(html) {
  const converterCode = readFileSync(
    new URL("./markdownify.js", import.meta.url),
    "utf-8"
  );
  const dom = new JSDOM(html || "<html><body></body></html>", {
    url: "https://chatgpt.com/test",
    runScripts: "dangerously",
  });
  const scriptEl = dom.window.document.createElement("script");
  scriptEl.textContent = converterCode;
  dom.window.document.head.appendChild(scriptEl);
  return dom.window;
}

/** Shortcut: convert an HTML fragment using MarkdownConverter directly. */
function md(html, options) {
  const win = makeWindow(`<html><body>${html}</body></html>`);
  const converter = new win.MarkdownConverter(options || {});
  return converter.convert(win.document.body);
}

// ===========================================================================
// Unit tests — MarkdownConverter
// ===========================================================================

console.log("\n=== Unit tests: MarkdownConverter ===\n");

// -- Paragraphs --
{
  const out = md("<p>Hello world</p>");
  assert(out.trim() === "Hello world", "paragraph converts to plain text");
}

{
  const out = md("<p>One</p><p>Two</p>");
  assertIncludes(out, "One", "multiple paragraphs: first present");
  assertIncludes(out, "Two", "multiple paragraphs: second present");
  assert(out.indexOf("One") < out.indexOf("Two"), "multiple paragraphs: order preserved");
}

// -- Bold / strong --
{
  const out = md("<b>bold</b>");
  assertIncludes(out, "**bold**", "b tag produces bold markdown");
}
{
  const out = md("<strong>strong</strong>");
  assertIncludes(out, "**strong**", "strong tag produces bold markdown");
}

// -- Italic / emphasis --
{
  const out = md("<i>italic</i>");
  assertIncludes(out, "*italic*", "i tag produces italic markdown");
}
{
  const out = md("<em>emphasis</em>");
  assertIncludes(out, "*emphasis*", "em tag produces italic markdown");
}

// -- Bold + italic --
{
  const out = md("<b><i>both</i></b>");
  assertIncludes(out, "***both***", "bold + italic combined");
}

// -- Strikethrough --
{
  const out = md("<del>removed</del>");
  assertIncludes(out, "~~removed~~", "del tag produces strikethrough");
}
{
  const out = md("<s>removed</s>");
  assertIncludes(out, "~~removed~~", "s tag produces strikethrough");
}

// -- Links --
{
  const out = md('<a href="https://example.com">click</a>');
  assertIncludes(out, "[click](https://example.com)", "link converts to markdown link");
}
{
  const out = md('<a href="https://example.com">click</a>', { autolinks: false });
  assertIncludes(out, "[click](https://example.com)", "link with autolinks off");
}

// -- Images --
{
  const out = md('<img src="img.png" alt="photo">');
  assertIncludes(out, "![photo](img.png)", "image converts to markdown image");
}

// -- Headings (ATX) --
for (let level = 1; level <= 6; level++) {
  const out = md(`<h${level}>Heading ${level}</h${level}>`);
  const hashes = "#".repeat(level);
  assertIncludes(out, `${hashes} Heading ${level}`, `h${level} converts to ${hashes}`);
}

// -- Headings (underlined) --
{
  const out = md("<h1>Title</h1>", { heading_style: "underlined" });
  assertIncludes(out, "Title\n=", "h1 underlined style");
}
{
  const out = md("<h2>Sub</h2>", { heading_style: "underlined" });
  assertIncludes(out, "Sub\n-", "h2 underlined style");
}

// -- Code (inline) --
{
  const out = md("<code>foo()</code>");
  assertIncludes(out, "`foo()`", "inline code with backticks");
}
{
  const out = md("<code>has `backtick` inside</code>");
  assertMatch(out, /``/, "inline code with nested backtick uses double backticks");
}

// -- Code blocks --
{
  const out = md("<pre><code>line1\nline2</code></pre>");
  assertIncludes(out, "```", "pre/code produces fenced code block");
  assertIncludes(out, "line1\nline2", "code block preserves content");
}
{
  const out = md('<pre><code class="language-python">print(1)</code></pre>', {
    code_language_callback: (el) => {
      const c = el.querySelector("code");
      if (c) for (const cls of c.classList) if (cls.startsWith("language-")) return cls.slice(9);
      return "";
    },
  });
  assertIncludes(out, "```python", "code block detects language from class");
}

// -- Blockquote --
{
  const out = md("<blockquote>quoted text</blockquote>");
  assertIncludes(out, "> quoted text", "blockquote conversion");
}

// -- Unordered list --
{
  const out = md("<ul><li>a</li><li>b</li><li>c</li></ul>");
  assertIncludes(out, "* a", "unordered list bullet");
  assertIncludes(out, "* b", "unordered list second item");
}

// -- Ordered list --
{
  const out = md("<ol><li>first</li><li>second</li></ol>");
  assertIncludes(out, "1. first", "ordered list first item");
  assertIncludes(out, "2. second", "ordered list second item");
}

// -- Ordered list with start attribute --
{
  const out = md('<ol start="5"><li>five</li><li>six</li></ol>');
  assertIncludes(out, "5. five", "ordered list respects start attribute");
  assertIncludes(out, "6. six", "ordered list increments from start");
}

// -- Horizontal rule --
{
  const out = md("<hr>");
  assertIncludes(out, "---", "hr converts to ---");
}

// -- Table --
{
  const out = md(
    "<table><thead><tr><th>A</th><th>B</th></tr></thead>" +
      "<tbody><tr><td>1</td><td>2</td></tr></tbody></table>"
  );
  assertIncludes(out, "---", "table has separator row");
  assertIncludes(out, "| A", "table header cell");
  assertIncludes(out, "| 1", "table body cell");
}

// -- Nested list --
{
  const out = md("<ul><li>top<ul><li>nested</li></ul></li></ul>");
  assertIncludes(out, "nested", "nested list item present");
}

// -- Line break --
{
  const out = md("line1<br>line2");
  assertIncludes(out, "line1", "br preserves text before");
  assertIncludes(out, "line2", "br preserves text after");
}

// -- Script / style stripped --
{
  const out = md("<p>text</p><script>alert(1)</script>");
  assertNotIncludes(out, "alert", "script tag content stripped");
}
{
  const out = md("<p>text</p><style>.foo{}</style>");
  assertNotIncludes(out, ".foo", "style tag content stripped");
}

// -- Escape options --
{
  const out = md("<p>has * asterisk</p>", { escape_asterisks: true });
  assertIncludes(out, "\\*", "asterisks escaped when option on");
}
{
  const out = md("<p>has * asterisk</p>", { escape_asterisks: false });
  assertNotIncludes(out, "\\*", "asterisks not escaped when option off");
}

// -- Empty input --
{
  const out = md("");
  assert(out.trim() === "", "empty input produces empty output");
}

// -- Whitespace handling --
{
  const out = md("<p>  lots   of   spaces  </p>");
  assertNotIncludes(out, "   ", "consecutive whitespace collapsed");
}

// -- Quote tag --
{
  const out = md("<q>quoted</q>");
  assertIncludes(out, '"quoted"', "q tag wraps in quotes");
}

// ===========================================================================
// Integration tests — convertChatGPTToMarkdown with test fixture
// ===========================================================================

console.log("\n=== Integration tests: test-fixture.html ===\n");

const fixtureHtml = readFileSync(
  new URL("./test-fixture.html", import.meta.url),
  "utf-8"
);
const win = makeWindow(fixtureHtml);
const markdown = win.convertChatGPTToMarkdown(win.document);

// -- Basic output --
assert(markdown.length > 500, `output is substantial (${markdown.length} chars)`);
assert(markdown.split("\n").length > 20, `output has many lines`);

// -- Page title --
assertIncludes(markdown, "# Influenza Methods Review", "page title becomes h1");

// -- Role labels --
assertMatch(markdown, /^## You$/m, "contains '## You' role heading");
assertMatch(markdown, /^## ChatGPT$/m, "contains '## ChatGPT' role heading");

// -- Multiple turns --
{
  const youCount = (markdown.match(/^## You$/gm) || []).length;
  assert(youCount === 3, `has 3 user turns (found ${youCount})`);
  // Turn 6 has two assistant role divs (intro + artifact), so 2 + 1 + 2 = 4 total
  const gptCount = (markdown.match(/^## ChatGPT$/gm) || []).length;
  assert(gptCount === 4, `has 4 assistant sections (found ${gptCount})`);
}

// -- Section separators --
{
  const sepCount = (markdown.match(/^---$/gm) || []).length;
  assert(sepCount >= 7, `has section separators between turns (${sepCount})`);
}

// -- Headings in content --
assertIncludes(markdown, "# Advances in Influenza Serological Assays", "h1 in content");
assertIncludes(markdown, "## Introduction", "h2 Introduction in content");
assertIncludes(markdown, "## Methods Overview", "h2 Methods Overview in content");
assertIncludes(markdown, "## Key Findings", "h2 Key Findings in content");
assertIncludes(markdown, "## Conclusion", "h2 Conclusion in content");
assertIncludes(markdown, "## ELLA in Detail", "h2 from second assistant turn");

// -- Bold text --
assertIncludes(markdown, "**serological assays**", "bold text preserved");
assertIncludes(markdown, "**antigenic characterization**", "bold text preserved (2)");
assertIncludes(markdown, "**HAI**", "bold in list item");

// -- Italic text --
assertIncludes(markdown, "*Smith et al.*", "italic text preserved");
assertIncludes(markdown, "*standardization*", "italic text preserved (2)");
assertIncludes(markdown, "*neuraminidase*", "italic in second turn");

// -- Strikethrough --
assertIncludes(markdown, "~~older~~", "strikethrough preserved");

// -- Links (non-citation) --
assertIncludes(markdown, "[WHO reference labs](https://www.who.int/influenza)", "regular link preserved");

// -- Citation pills converted to inline links --
assertMatch(markdown, /\[mdpi\.com\]\(https:\/\/www\.mdpi\.com/, "citation pill converted to link");
assertMatch(markdown, /\[nature\.com\]\(https:\/\/www\.nature\.com/, "second citation converted");
assertMatch(markdown, /\[journals\.asm\.org\]\(https:\/\/journals\.asm\.org/, "third citation converted");

// -- Citation URL cleaned (fragment stripped) --
assertNotIncludes(markdown, "#:~:text=", "citation URL text fragment stripped");

// -- Citation deduplication in references --
{
  // mdpi.com appears twice in HTML but should be deduplicated in References
  const refSection = markdown.split("## References")[1] || "";
  const refLines = refSection.trim().split("\n").filter((l) => /^\d+\./.test(l));
  const mdpiLines = refLines.filter((l) => l.includes("mdpi.com"));
  assert(mdpiLines.length === 1, `mdpi.com appears once in References (deduped, found ${mdpiLines.length})`);
}

// -- References section --
assertMatch(markdown, /^## References$/m, "has References section");
assertMatch(markdown, /\d+\.\s+\[/, "references are numbered");

// -- Table --
assertMatch(markdown, /\|.*Method.*\|/, "table header present");
assertMatch(markdown, /\|.*HAI.*\|/, "table body row present");
assertIncludes(markdown, "---", "table has separator");
{
  const tableRows = (markdown.match(/^\|/gm) || []).length;
  assert(tableRows >= 4, `table has header + body rows (${tableRows})`);
}

// -- Unordered list --
assertMatch(markdown, /^\* .*imaging/m, "unordered list item present");
assertMatch(markdown, /^\* .*Multiplex/m, "unordered list second item");
assertMatch(markdown, /^\* .*Machine learning/m, "unordered list third item");

// -- Ordered list --
assertMatch(markdown, /^1\. Standardize/m, "ordered list first item");
assertMatch(markdown, /^2\. Validate/m, "ordered list second item");
assertMatch(markdown, /^3\. Develop/m, "ordered list third item");

// -- Blockquote --
assertMatch(markdown, /^> .*WHO recommends/m, "blockquote preserved");

// -- Code block --
assertIncludes(markdown, "```python", "code block with language annotation");
assertIncludes(markdown, "def calculate_titer", "code block content preserved");
assertIncludes(markdown, "```\n", "code block closing fence");

// -- User message content --
assertIncludes(markdown, "review recent advances", "user message content present");
assertIncludes(markdown, "elaborate on the ELLA", "second user message present");

// -- No raw HTML leakage --
assertNotIncludes(markdown, "<p>", "no <p> tags leaked");
assertNotIncludes(markdown, "<p ", "no <p> tags leaked (with attrs)");
assertNotIncludes(markdown, "<div>", "no <div> tags leaked");
assertNotIncludes(markdown, "<div ", "no <div> tags leaked (with attrs)");
assertNotIncludes(markdown, "<span>", "no <span> tags leaked");
assertNotIncludes(markdown, "<span ", "no <span> tags leaked (with attrs)");
assertNotIncludes(markdown, "<li>", "no <li> tags leaked");
assertNotIncludes(markdown, "<strong>", "no <strong> tags leaked");
assertNotIncludes(markdown, "<em>", "no <em> tags leaked");
assertNotIncludes(markdown, "<table", "no <table> tags leaked");
assertNotIncludes(markdown, "<tr", "no <tr> tags leaked");
assertNotIncludes(markdown, "<td", "no <td> tags leaked");

// -- No sr-only leakage --
assertNotIncludes(markdown, "sr-only", "no sr-only class text leaked");
assertNotIncludes(markdown, "You said:", "sr-only 'You said:' stripped");
assertNotIncludes(markdown, "ChatGPT said:", "sr-only 'ChatGPT said:' stripped");

// -- Code block fences balanced --
{
  const fenceCount = (markdown.match(/^```/gm) || []).length;
  assert(fenceCount % 2 === 0, `code block fences are balanced (${fenceCount})`);
}

// ===========================================================================
// Integration tests — convertSingleTurn with test fixture
// ===========================================================================

console.log("\n=== Integration tests: convertSingleTurn ===\n");

{
  const singleWin = makeWindow(fixtureHtml);

  // Test converting a single assistant article (turn 2)
  const articles = singleWin.document.querySelectorAll(
    'article[data-testid^="conversation-turn"]'
  );
  const assistantArticle = articles[1]; // Turn 2 (first assistant)
  assert(
    assistantArticle
      .querySelector("[data-message-author-role]")
      .getAttribute("data-message-author-role") === "assistant",
    "turn 2 is an assistant turn"
  );

  const singleMd = singleWin.convertSingleTurn(singleWin.document, assistantArticle);

  // Should include page title
  assertIncludes(singleMd, "# Influenza Methods Review", "single turn has page title");

  // Should include the assistant role heading
  assertMatch(singleMd, /^## ChatGPT$/m, "single turn has ChatGPT role heading");

  // Should NOT include user content or second assistant turn
  assertNotIncludes(singleMd, "## You", "single turn has no user role heading");
  assertNotIncludes(singleMd, "ELLA in Detail", "single turn excludes other assistant turns");

  // Should include content from this turn
  assertIncludes(singleMd, "Advances in Influenza Serological Assays", "single turn has h1 content");
  assertIncludes(singleMd, "**serological assays**", "single turn has bold text");
  assertIncludes(singleMd, "```python", "single turn has code block");
  assertIncludes(singleMd, "def calculate_titer", "single turn has code content");

  // Should have citation links
  assertMatch(singleMd, /\[mdpi\.com\]\(https:\/\/www\.mdpi\.com/, "single turn has citation link");
  assertNotIncludes(singleMd, "#:~:text=", "single turn citation URL cleaned");

  // Should have references section
  assertMatch(singleMd, /^## References$/m, "single turn has References section");

  // Test converting the second assistant article (turn 4)
  const secondAssistant = articles[3]; // Turn 4
  const singleMd2 = singleWin.convertSingleTurn(singleWin.document, secondAssistant);

  assertIncludes(singleMd2, "ELLA in Detail", "second assistant turn has ELLA heading");
  assertIncludes(singleMd2, "**enzyme-linked lectin assay**", "second turn has bold text");
  assertIncludes(singleMd2, "~~older~~", "second turn has strikethrough");
  assertNotIncludes(singleMd2, "Advances in Influenza", "second turn excludes first assistant content");

  // Test converting just the artifact card container from turn 6
  const turn6 = articles[5]; // Turn 6 (assistant with artifact)
  const artifactCard = turn6.querySelector(".contain-inline-size");
  assert(artifactCard !== null, "turn 6 has an artifact card container");

  const artifactMd = singleWin.convertSingleTurn(singleWin.document, artifactCard);

  // Artifact content should be present
  assertIncludes(artifactMd, "Neuraminidase Inhibition Assays", "artifact has h1 content");
  assertIncludes(artifactMd, "## Background", "artifact has h2 heading");
  assertIncludes(artifactMd, "## Protocol", "artifact has Protocol heading");
  assertIncludes(artifactMd, "**neuraminidase inhibition**", "artifact has bold text");
  assertIncludes(artifactMd, "*neuraminidase*", "artifact has italic text");
  assertIncludes(artifactMd, "1. Coat plates", "artifact has ordered list");
  assertIncludes(artifactMd, "**peanut agglutinin**", "artifact has bold in list");
  assertMatch(artifactMd, /\[journals\.asm\.org\]/, "artifact has citation link");
  assertNotIncludes(artifactMd, "#:~:text=", "artifact citation URL cleaned");

  // Artifact should NOT include the intro message
  assertNotIncludes(artifactMd, "compile a detailed report", "artifact excludes intro message");
  // Artifact should NOT include content from other turns
  assertNotIncludes(artifactMd, "ELLA in Detail", "artifact excludes other turns");

  // Test converting the full turn 6 article (includes intro + artifact)
  const fullTurn6 = singleWin.convertSingleTurn(singleWin.document, turn6);
  assertIncludes(fullTurn6, "compile a detailed report", "full turn 6 includes intro message");
  assertIncludes(fullTurn6, "Neuraminidase Inhibition Assays", "full turn 6 includes artifact content");
}

// ===========================================================================
// Summary
// ===========================================================================

console.log("\n=== Summary ===\n");
console.log(`  ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) {
  console.log("\n  SOME TESTS FAILED\n");
  process.exit(1);
} else {
  console.log("\n  ALL TESTS PASSED\n");
}
