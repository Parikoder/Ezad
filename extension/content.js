// ezad cosmetic filtering: hide leftover ad slots when enabled.
(async () => {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  if (!enabled) document.documentElement.classList.add("ezad-off");
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.enabled) {
      document.documentElement.classList.toggle("ezad-off", !changes.enabled.newValue);
    }
  });
})();
