const btn = document.getElementById("toggle");
const status = document.getElementById("status");

async function render() {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  btn.textContent = enabled ? "Turn off" : "Turn on";
  btn.classList.toggle("off", !enabled);
  status.textContent = enabled ? "Blocking is on" : "Blocking is off — refresh pages to apply";
}

btn.addEventListener("click", async () => {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  await chrome.storage.local.set({ enabled: !enabled });
  render();
});

render();
