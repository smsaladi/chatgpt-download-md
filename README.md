# ChatGPT to Markdown

A Chrome extension that downloads ChatGPT conversations and deep research reports as clean Markdown files.

## Features

- **Conversations**: Exports full multi-turn conversations with user/assistant role labels
- **Deep research reports**: Handles long-form research output with proper structure
- **Citations to references**: Converts ChatGPT citation pills into inline Markdown links and appends a numbered references section
- **Tables**: Preserves table formatting as standard Markdown tables
- **Code blocks**: Maintains fenced code blocks with language annotations
- **Headings, lists, emphasis**: Faithful conversion of all common HTML elements
- **Screen-reader cleanup**: Strips `sr-only` elements that would otherwise pollute the output

## Installation

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable **Developer mode** (toggle in the top-right corner)
4. Click **Load unpacked** and select this folder
5. The extension icon will appear in your toolbar

## Usage

1. Navigate to any conversation at [chatgpt.com](https://chatgpt.com) or [chat.openai.com](https://chat.openai.com)
2. Click the extension icon in the Chrome toolbar
3. Click **Download as Markdown**
4. A `.md` file named after the conversation title will be saved to your downloads folder

## How It Works

The extension injects two scripts into the active ChatGPT tab:

1. **markdownify.js** -- A full HTML-to-Markdown converter ported from Python [markdownify](https://github.com/matthewwithanm/python-markdownify), extended with ChatGPT-specific logic for citation pills, `sr-only` element removal, and role detection via `data-message-author-role` attributes.

2. **content.js** -- A thin wrapper that calls the converter on the page DOM and returns the Markdown string to the popup.

The popup (`popup.js`) orchestrates injection via the `chrome.scripting` API, receives the Markdown output, and triggers a file download as a blob.

## Project Structure

```
manifest.json      Chrome Manifest V3 configuration
popup.html         Extension popup UI
popup.css          Dark-themed popup styles
popup.js           Popup logic: inject scripts, trigger download
content.js         Content script entry point
markdownify.js     HTML-to-Markdown converter
test.mjs           jsdom-based test harness
icons/             Extension icons
```

## Development

### Prerequisites

- Node.js (for running tests)

### Install dependencies

```bash
npm install
```

### Run tests

The test harness runs unit tests on `MarkdownConverter` and integration tests against `example_chat.html`:

```bash
node test.mjs
```

### Modifying the converter

`markdownify.js` is a self-contained browser script with no module imports. It exposes `MarkdownConverter` and `convertChatGPTToMarkdown` on `window`. Edit it directly and reload the extension in Chrome (`chrome://extensions/` > click the refresh icon).

## Credits

The Markdown converter is ported from [python-markdownify](https://github.com/matthewwithanm/python-markdownify) (MIT), adapted to plain browser JavaScript with ChatGPT-specific extensions.

## License

MIT
