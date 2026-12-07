const installed = matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches
  || navigator.standalone === true;
const version = document.querySelector('meta[name="rina-release"]').content;
const isRelease = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const released = isRelease(version);
const menu = document.getElementById("cloudSideMenu");
const versionLabel = document.getElementById("rvAppVersion");
const checkButton = document.getElementById("rvUpdateCheck");
const dot = document.getElementById("rvUpdateDot");
const dialog = document.getElementById("rvUpdateDialog");
const message = document.getElementById("rvUpdateMessage");
const cancelButton = document.getElementById("rvUpdateCancel");
const applyButton = document.getElementById("rvUpdateApply");
const notice = document.getElementById("rvAppUpdate");
const versionKey = "rina-app-release";
const reloadKey = "rina-app-update-attempt";
const checkInterval = 60_000;
const postponeInterval = 5 * checkInterval;
let request;
let offeredVersion;
let postponedVersion;
let postponedUntil = 0;
let applying = false;
let dialogRequest = 0;

versionLabel.textContent = released ? version.slice(0, 7) : "개발 버전";
if (released) versionLabel.title = version;

function announceUpdate() {
  try {
    const previous = localStorage.getItem(versionKey);
    localStorage.setItem(versionKey, version);
    if (isRelease(previous) && previous !== version) {
      notice.textContent = "새 버전으로 업데이트했습니다.";
      notice.hidden = false;
      setTimeout(() => { notice.hidden = true; }, 3200);
    }
  } catch {
    // Update checks still work when storage is unavailable.
  }
}

async function fetchRelease() {
  try {
    const response = await fetch("./release.json", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return;
    const { version: latest } = await response.json();
    if (!isRelease(latest)) return;
    dot.hidden = latest === version;
    if (dot.hidden) checkButton.removeAttribute("aria-label");
    else checkButton.setAttribute("aria-label", "업데이트 확인, 새 업데이트 있음");
    return latest;
  } catch {
    // Keep the last known badge when the release server is temporarily unavailable.
  }
}

function checkRelease() {
  request ??= fetchRelease().finally(() => { request = undefined; });
  return request;
}

function showResult(status, latest) {
  offeredVersion = latest;
  applyButton.hidden = !latest;
  cancelButton.textContent = latest ? "나중에" : "닫기";
  message.textContent = status;
  if (!dialog.open) dialog.showModal();
}

function offerUpdate(latest) {
  showResult(`새 버전(${latest.slice(0, 7)})이 준비됐습니다. 지금 업데이트할까요?`, latest);
  postponedVersion = latest;
  postponedUntil = Date.now() + postponeInterval;
}

function recentlyTried(latest) {
  try {
    const attempt = JSON.parse(sessionStorage.getItem(reloadKey) ?? "null");
    return attempt?.version === latest && Date.now() - attempt.time < checkInterval;
  } catch {
    return false;
  }
}

async function checkInBackground() {
  if (document.hidden || (!installed && !menu.open)) return;
  const latest = await checkRelease();
  if (!installed || !latest || latest === version ||
      (postponedVersion === latest && Date.now() < postponedUntil) || recentlyTried(latest) ||
      document.hidden || document.querySelector(
        "dialog[open], .custom-dialog-overlay:is(.show, .closing), .rv-context-hamburger.open, html:is(.rina-route-moving, .rina-swipe-dragging), body.swipe-navigation"
      )) return;
  offerUpdate(latest);
}

checkButton.addEventListener("click", async () => {
  if (!released) {
    showResult("배포된 앱에서 업데이트를 확인할 수 있습니다.");
    return;
  }
  const sequence = ++dialogRequest;
  showResult("업데이트를 확인하고 있습니다…");
  const latest = await checkRelease();
  if (!dialog.open || sequence !== dialogRequest) return;
  if (!latest) showResult("업데이트를 확인할 수 없습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.");
  else if (latest === version) showResult("현재 최신 버전을 사용하고 있습니다.");
  else offerUpdate(latest);
});

dialog.addEventListener("cancel", event => {
  if (applying) event.preventDefault();
});

applyButton.addEventListener("click", async () => {
  if (!offeredVersion || applying) return;
  const target = offeredVersion;
  applying = applyButton.disabled = cancelButton.disabled = true;
  message.textContent = "새 버전을 적용하고 있습니다…";
  try {
    if (window.rinaCloud && !await window.rinaCloud.flush()) {
      message.textContent = "저장하지 못한 변경이 있습니다. 동기화가 끝난 뒤 다시 시도해 주세요.";
      return;
    }
    try {
      sessionStorage.setItem(reloadKey, JSON.stringify({ version: target, time: Date.now() }));
    } catch {}
    location.reload();
  } catch {
    message.textContent = "동기화 상태를 확인한 뒤 다시 시도해 주세요.";
  } finally {
    applying = applyButton.disabled = cancelButton.disabled = false;
  }
});

if (released) {
  announceUpdate();
  new MutationObserver(() => {
    if (menu.open) void checkInBackground();
  }).observe(menu, { attributes: true, attributeFilter: ["open"] });
  window.addEventListener("pageshow", checkInBackground);
  window.addEventListener("focus", checkInBackground);
  window.addEventListener("online", checkInBackground);
  document.addEventListener("visibilitychange", checkInBackground);
  setInterval(checkInBackground, checkInterval);
  void checkInBackground();
}
