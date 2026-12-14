// ezad background service worker
chrome.runtime.onInstalled.addListener(async () => {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  await applyState(enabled);
});

async function applyState(enabled) {
  await chrome.declarativeNetRequest.updateEnabledRulesets(
    enabled
      ? { enableRulesetIds: ["ezad_rules"], disableRulesetIds: [] }
      : { enableRulesetIds: [], disableRulesetIds: ["ezad_rules"] }
  );
  await chrome.action.setBadgeText({ text: enabled ? "" : "off" });
  await chrome.action.setBadgeBackgroundColor({ color: "#555555" });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.enabled) applyState(changes.enabled.newValue);
});
