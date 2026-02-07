const pickBtn = document.getElementById("pick-btn");
const downloadBtn = document.getElementById("download-btn");
const status = document.getElementById("status");

function setStatus(msg, type) {
  status.textContent = msg;
  status.className = type || "";
}

// --- Pick a Response ---
pickBtn.addEventListener("click", async () => {
  pickBtn.disabled = true;
  setStatus("Injecting picker...");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    // Inject markdownify.js (provides convertSingleTurn), then picker.js
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["markdownify.js"],
    });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["picker.js"],
    });

    // Close the popup so the user can interact with the page
    window.close();
  } catch (err) {
    setStatus(err.message || "Something went wrong", "error");
    pickBtn.disabled = false;
  }
});

// --- Download All ---
downloadBtn.addEventListener("click", async () => {
  downloadBtn.disabled = true;
  setStatus("Converting...");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    // Inject markdownify.js first, then content.js which depends on it
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["markdownify.js"],
    });

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"],
    });

    const markdown = results?.[0]?.result;
    if (!markdown) {
      throw new Error("No content found. Is this a ChatGPT conversation page?");
    }

    // Build filename from page title
    const title = tab.title || "chatgpt-conversation";
    const safeName = title
      .replace(/[^a-zA-Z0-9 _-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .substring(0, 100);
    const filename = (safeName || "chatgpt-conversation") + ".md";

    // Trigger download via blob
    const blob = new Blob([markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setStatus("Downloaded!", "success");
  } catch (err) {
    setStatus(err.message || "Something went wrong", "error");
  } finally {
    downloadBtn.disabled = false;
  }
});
