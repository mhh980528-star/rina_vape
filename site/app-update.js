const installed = matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches
  || navigator.standalone === true;
const version = document.querySelector('meta[name="rina-release"]').content;
const isRelease = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);

if (installed && isRelease(version)) enableUpdates();

function enableUpdates() {
  const notice = document.getElementById("rvAppUpdate");
  const versionKey = "rina-app-release";
  const reloadKey = "rina-app-update-attempt";
  let checking = false;
  let noticeTimer;

  function announce(message, duration) {
    clearTimeout(noticeTimer);
    notice.hidden = false;
    notice.textContent = message;
    if (duration) noticeTimer = setTimeout(() => { notice.hidden = true; }, duration);
  }

  try {
    const previous = localStorage.getItem(versionKey);
    localStorage.setItem(versionKey, version);
    if (isRelease(previous) && previous !== version) {
      announce("새 버전으로 업데이트했습니다.", 3200);
    }
  } catch {
    // Update checks still work when storage is unavailable.
  }

  const isBusy = () => document.hidden || Boolean(document.querySelector("dialog[open], .custom-dialog-overlay.show"));

  async function checkForUpdate() {
    if (checking || isBusy()) return;
    checking = true;
    try {
      const response = await fetch("./release.json", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return;
      const { version: latest } = await response.json();
      if (!isRelease(latest) || latest === version || isBusy()) return;

      const attempt = `${latest}:${Math.floor(Date.now() / 60000)}`;
      if (sessionStorage.getItem(reloadKey) === attempt) return;
      announce("새 버전을 적용하고 있습니다…", 3200);
      await new Promise(resolve => setTimeout(resolve, 850));
      if (isBusy() || (window.rinaCloud && !await window.rinaCloud.flush()) || isBusy()) return;
      sessionStorage.setItem(reloadKey, attempt);
      location.reload();
    } catch {
      // Connection failures leave the current screen usable.
    } finally {
      checking = false;
    }
  }

  window.addEventListener("pageshow", checkForUpdate);
  window.addEventListener("online", checkForUpdate);
  document.addEventListener("visibilitychange", checkForUpdate);
  void checkForUpdate();
}
