const installed = matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches
  || navigator.standalone === true;
const version = document.querySelector('meta[name="rina-release"]').content;
const isRelease = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);

if (installed && isRelease(version)) enableUpdates();

function enableUpdates() {
  const notice = document.getElementById("rvAppUpdate");
  const versionKey = "rina-app-release";
  const reloadKey = "rina-app-update-attempt";
  const checkInterval = 60_000;
  const postponeInterval = 5 * checkInterval;
  let checking = false;
  let noticeTimer;
  let postponedVersion;
  let postponedUntil = 0;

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

  const isBusy = () => document.hidden || Boolean(document.querySelector(
    "dialog[open], .custom-dialog-overlay:is(.show, .closing), .rv-context-hamburger.open, body.swipe-navigation"
  ));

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
      if (!isRelease(latest) || latest === version || isBusy() ||
          (postponedVersion === latest && Date.now() < postponedUntil)) return;

      // An update may still be propagating. Wait before prompting again after a reload.
      try {
        const attempt = JSON.parse(sessionStorage.getItem(reloadKey) ?? "null");
        if (attempt?.version === latest && Date.now() - attempt.time < checkInterval) return;
      } catch {}

      const accepted = await window.showCustomConfirm("새 버전이 준비됐습니다. 지금 업데이트할까요?", {
        title: "업데이트 안내",
        okText: "확인",
        cancelText: "나중에",
        focusCancel: true,
      });
      postponedVersion = latest;
      postponedUntil = Date.now() + postponeInterval;
      if (!accepted) return;

      try {
        if (window.rinaCloud && !await window.rinaCloud.flush()) {
          await window.showCustomAlert("저장하지 못한 변경이 있습니다. 동기화가 끝난 뒤 다시 시도해 주세요.");
          return;
        }
      } catch {
        await window.showCustomAlert("동기화 상태를 확인한 뒤 다시 시도해 주세요.");
        return;
      }

      try {
        sessionStorage.setItem(reloadKey, JSON.stringify({ version: latest, time: Date.now() }));
      } catch {}
      announce("새 버전을 적용하고 있습니다…", 3200);
      location.reload();
    } catch {
      // Connection failures leave the current screen usable.
    } finally {
      checking = false;
    }
  }

  window.addEventListener("pageshow", checkForUpdate);
  window.addEventListener("focus", checkForUpdate);
  window.addEventListener("online", checkForUpdate);
  document.addEventListener("visibilitychange", checkForUpdate);
  setInterval(checkForUpdate, checkInterval);
  void checkForUpdate();
}
