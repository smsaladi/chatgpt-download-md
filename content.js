// content.js - Injected into ChatGPT page after markdownify.js
// Returns the converted markdown string to popup.js
(function () {
  if (typeof convertChatGPTToMarkdown === "function") {
    return convertChatGPTToMarkdown(document);
  }
  return null;
})();
