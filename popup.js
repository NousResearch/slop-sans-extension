const $ = (id) => document.getElementById(id);

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  const host = url && /^(https?|file):$/.test(url.protocol) ? url.hostname : "";
  const { enabled = true, pausedSites = [] } = await chrome.storage.local.get(["enabled", "pausedSites"]);

  $("enabled").checked = enabled;
  $("site").textContent = `On ${host}`;
  $("siteOn").checked = !pausedSites.includes(host);
  $("siteOn").disabled = !enabled;
  $("siteRow").hidden = !host;
  if (!host) $("siteRow").style.display = "none";

  async function save(change) {
    await chrome.storage.local.set(change);
    // Google Docs picks its font once, while loading.
    if (host === "docs.google.com") chrome.tabs.reload(tab.id);
  }

  $("enabled").onchange = (e) => {
    $("siteOn").disabled = !e.target.checked;
    save({ enabled: e.target.checked });
  };
  $("siteOn").onchange = async (e) => {
    const { pausedSites = [] } = await chrome.storage.local.get("pausedSites");
    const others = pausedSites.filter((s) => s !== host);
    save({ pausedSites: e.target.checked ? others : [...others, host] });
  };
})();
