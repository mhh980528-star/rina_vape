import { supabaseUrl, supabasePublishableKey } from "./config.js";

const gate = document.getElementById("cloudGate");
const form = document.getElementById("cloudLogin");
const autoLogin = document.getElementById("cloudAutoLogin");
const signupForm = document.getElementById("cloudSignup");
const signupButton = document.getElementById("cloudShowSignup");
const loginButton = document.getElementById("cloudShowLogin");
const gateMessage = document.getElementById("cloudGateMessage");
const reconnect = document.getElementById("cloudReconnect");
const status = document.getElementById("cloudStatus");
const signedInEmail = document.getElementById("cloudSignedInEmail");
const roleBadges = document.querySelectorAll(".cloud-role-badge");
const retry = document.getElementById("cloudRetry");
const syncIsland = document.getElementById("cloudSyncIsland");
const syncPill = document.getElementById("cloudSyncPill");
const sideMenu = document.getElementById("cloudSideMenu");
const menuToggle = document.getElementById("cloudMenuToggle");

const mobileSyncPull = matchMedia("(max-width: 600px) and (any-pointer: coarse)");
let syncPull;
let dismissPullTimer;

document.addEventListener("touchstart", (event) => {
  if (syncPull) endSyncPull();
  if (!mobileSyncPull.matches || !gate.hidden || event.touches.length !== 1 ||
      event.target.closest("dialog, .custom-dialog-overlay, input, textarea, select")) return;
  let scroller = document.scrollingElement;
  if (document.querySelector("#userListScreen.active")) {
    scroller = document.getElementById("userCardsViewport");
  } else if (document.body.classList.contains("coupon-view-active")) {
    scroller = document.getElementById("couponCardsViewport");
  }
  // A drag that starts inside the list must finish before starting a pull at the top.
  if (scroller.scrollTop > 1) return;
  const touch = event.touches[0];
  syncPull = { scroller, x: touch.clientX, y: touch.clientY, id: touch.identifier, revealed: false };
}, { passive: true });

document.addEventListener("touchmove", (event) => {
  if (!syncPull || event.touches.length !== 1) return;
  const touch = event.touches[0];
  if (touch.identifier !== syncPull.id) return;
  const distance = touch.clientY - syncPull.y;
  const sideways = Math.abs(touch.clientX - syncPull.x);
  if (!syncPull.revealed && (syncPull.scroller.scrollTop > 1 ||
      distance < -8 || (sideways > 12 && sideways > distance))) {
    syncPull = null;
    return;
  }
  if (distance < 46 && !syncPull.revealed) return;
  clearTimeout(dismissPullTimer);
  syncPull.revealed = true;
  syncIsland.setAttribute("data-pull", "");
  syncIsland.style.setProperty("--sync-pull-offset", `${Math.min(16, Math.max(0, distance - 46) / 5)}px`);
}, { passive: true });

function endSyncPull() {
  if (syncPull?.revealed) {
    syncIsland.style.removeProperty("--sync-pull-offset");
    dismissPullTimer = setTimeout(() => syncIsland.removeAttribute("data-pull"), 1800);
  }
  syncPull = null;
}
document.addEventListener("touchend", endSyncPull, { passive: true });
document.addEventListener("touchcancel", endSyncPull, { passive: true });

menuToggle.addEventListener("click", (event) => {
  event.stopPropagation();
  sideMenu.showModal();
  menuToggle.setAttribute("aria-expanded", "true");
});
async function dismissSideMenu() {
  if (!sideMenu.open || sideMenu.classList.contains("cloud-side-closing")) return;
  if ((CSS.supports("overlay: auto") && CSS.supports("transition-behavior: allow-discrete")) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) {
    sideMenu.close();
    return;
  }
  // Older browsers need the dialog to stay modal until its exit animation ends.
  const { transform, opacity } = getComputedStyle(sideMenu);
  sideMenu.classList.add("cloud-side-closing");
  const motion = sideMenu.animate(
    [{ transform, opacity }, { transform: "translateX(var(--menu-slide-offset))", opacity: 0 }],
    { duration: 260, easing: "cubic-bezier(.22,.85,.3,1)", fill: "forwards" },
  );
  try {
    await motion.finished;
  } finally {
    sideMenu.close();
    motion.cancel();
    sideMenu.classList.remove("cloud-side-closing");
  }
}
document.getElementById("cloudMenuClose").addEventListener("click", dismissSideMenu);
sideMenu.addEventListener("cancel", (event) => {
  event.preventDefault();
  void dismissSideMenu();
});
sideMenu.addEventListener("close", () => menuToggle.setAttribute("aria-expanded", "false"));
sideMenu.addEventListener("click", (event) => {
  if (event.target !== sideMenu) return;
  const { left, right, top, bottom } = sideMenu.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
    void dismissSideMenu();
  }
});
const progressDialog = document.getElementById("cloudProgress");
const progressTitle = document.getElementById("cloudProgressTitle");
const progressStage = document.getElementById("cloudProgressStage");
const progressBar = document.getElementById("cloudProgressBar");
const progressCount = document.getElementById("cloudProgressCount");
const importStopButton = document.getElementById("cloudImportStop");
const importStopDialog = document.getElementById("cloudImportStopDialog");
const importStopped = Symbol("import stopped");
let activeImport;

importStopButton.addEventListener("click", () => {
  const operation = activeImport;
  if (!operation || operation.pause) return;
  importStopDialog.returnValue = "";
  operation.pause = new Promise((resolve) => {
    importStopDialog.addEventListener("close", () => {
      operation.stopped = importStopDialog.returnValue === "stop";
      operation.pause = null;
      resolve();
    }, { once: true });
  });
  importStopDialog.showModal();
});

async function importCheckpoint() {
  const operation = activeImport;
  if (!operation) return;
  await operation.pause;
  if (operation.stopped) throw importStopped;
}

async function reloadStoppedImport(error) {
  if (activeImport?.pause) await activeImport.pause;
  if (error !== importStopped && !activeImport?.stopped) return false;
  clearTimeout(timer);
  queued = false;
  location.reload();
  return true;
}

progressDialog.addEventListener("cancel", (event) => event.preventDefault());

function beginProgress(title, initialStage, animateDots = false) {
  const dots = animateDots ? document.createElement("span") : null;
  if (dots) {
    dots.className = "cloud-connection-dots";
    dots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement("span");
      dot.textContent = ".";
      dots.append(dot);
    }
  }

  function update(stage, done, total) {
    progressStage.textContent = stage;
    if (total > 0) {
      progressBar.max = total;
      progressBar.value = done;
      progressCount.textContent = `${done.toLocaleString()} / ${total.toLocaleString()} · ${Math.round(done / total * 100)}%`;
    } else {
      progressBar.removeAttribute("value");
      progressCount.textContent = "";
    }
  }

  function show(stage) {
    importStopButton.hidden = !animateDots;
    importStopButton.disabled = false;
    progressTitle.textContent = title;
    if (dots) progressTitle.append(dots);
    update(stage);
    if (!progressDialog.open) progressDialog.showModal();
  }

  async function close() {
    if (!progressDialog.open) return;
    importStopButton.disabled = true;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      progressDialog.classList.add("is-closing");
      await new Promise((resolve) => setTimeout(resolve, 170));
      progressDialog.classList.remove("is-closing");
    }
    progressDialog.close();
  }

  show(initialStage);
  async function paint() {
    await new Promise((resolve) => setTimeout(resolve, 24));
    if (animateDots) await importCheckpoint();
  }
  return { update, show, close, paint };
}

function beginImportProgress(initialStage) {
  const operation = { pause: null, stopped: false };
  activeImport = operation;
  const progress = beginProgress("데이터 불러오는 중", initialStage, true);
  return {
    ...progress,
    async finish() {
      await progress.close();
      if (activeImport === operation && !operation.stopped) activeImport = null;
    },
  };
}

async function confirmImportCompletion(message) {
  await showCustomAlert(message, { requireConfirmation: true });
  location.reload();
}

function readImportFile(file, progress, asBuffer = false) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("progress", ({ lengthComputable, loaded, total }) => {
      if (lengthComputable && total > 0) {
        progress.update("파일 읽는 중", Math.round(loaded / total * 100), 100);
        progressCount.textContent = `${Math.round(loaded / total * 100)}%`;
      }
    });
    reader.addEventListener("load", () => resolve(reader.result), { once: true });
    reader.addEventListener("error", () => reject(reader.error), { once: true });
    reader.addEventListener("abort", () => reject(new Error("파일 읽기가 중단되었습니다.")), { once: true });
    if (asBuffer) reader.readAsArrayBuffer(file);
    else reader.readAsText(file);
  });
}

const loadedUsers = new Map();
const byUser = new WeakMap();
const pageSize = 250;
let client;
let owner;
let customerAccess = "none";
let customerPermissions = {};
let queued = false;
let flushing;
let resetting = false;
let timer;

function setSyncState(state, message) {
  if (syncIsland.dataset.sync === state) return;
  syncIsland.dataset.sync = state;
  syncPill.textContent = message;
}

function showStatus(message, canRetry = false) {
  status.textContent = message;
  retry.hidden = !canRetry;
}

function requireData({ data, error }) {
  if (error) throw error;
  return data;
}

function serialized(user) {
  return JSON.stringify({
    history: user.history.map(({ collapsed, editing, ...set }) => ({ ...set, collapsed: true, editing: false })),
    total_memo: user.totalMemo ?? "",
  });
}

function firstCouponDate(user) {
  if (user.firstCouponOn) return user.firstCouponOn;
  return earliestCouponDate(user.history);
}

function earliestCouponDate(history) {
  const first = history.reduce((earliest, set) => {
    const value = set.originalCreatedAt ?? set.createdAt;
    const timestamp = value ? Date.parse(value) : NaN;
    return Number.isFinite(timestamp) ? Math.min(earliest, timestamp) : earliest;
  }, Infinity);
  return Number.isFinite(first) ? formatDate(first) : null;
}

async function roster() {
  const customers = Object.create(null);
  let cursor;
  for (;;) {
    let query = client.from("rina_customers").select("id,name,first_coupon_on,revision")
      .order("id").limit(pageSize);
    if (cursor) query = query.gt("id", cursor);
    const rows = requireData(await query);
    for (const row of rows) {
      const user = { history: [], totalMemo: "" };
      const entry = { user, id: row.id, name: row.name, firstDate: row.first_coupon_on, revision: row.revision, body: null };
      customers[row.name] = user;
      loadedUsers.set(row.id, entry);
      byUser.set(user, entry);
    }
    if (rows.length < pageSize) return customers;
    cursor = rows.at(-1).id;
  }
}

function needsDetails(user) {
  return byUser.get(user)?.body === null;
}

async function hydrate(user) {
  const entry = byUser.get(user);
  if (!entry || entry.body !== null) return entry?.name;
  // Serialize full hydration with in-flight writes so an old summary cannot replace the baseline.
  if (flushing) await flushing;
  if (entry.body !== null) return entry.name;
  entry.loading ??= (async () => {
    const revision = entry.revision;
    const row = requireData(await client.from("rina_customers")
      .select("name,history,total_memo,first_coupon_on,revision").eq("id", entry.id).single());
    let localName = db[entry.name] === user ? entry.name : Object.keys(db).find(name => db[name] === user);
    if (!localName) return;
    if (entry.revision !== revision || (localName !== entry.name && row.revision !== revision)) {
      throw new Error("다른 곳에서 변경된 유저입니다. 최신 목록을 다시 불러와 주세요.");
    }
    if (localName === entry.name && row.name !== localName) {
      if (Object.hasOwn(db, row.name)) throw new Error("이름이 변경된 유저가 있습니다. 최신 목록을 다시 불러와 주세요.");
      delete db[localName];
      db[row.name] = user;
      localName = row.name;
    }
    entry.name = row.name;
    user.history = row.history;
    user.totalMemo = row.total_memo;
    entry.firstDate = row.first_coupon_on;
    entry.revision = row.revision;
    entry.body = serialized(user);
    return localName;
  })().finally(() => { entry.loading = null; });
  return entry.loading;
}

function canonicalJson(value) {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
      : item
  );
}

async function recoverPendingInsert(entry) {
  const pending = entry.pendingInsert;
  if (!pending) return false;
  const row = requireData(await client.from("rina_customers")
    .select("name,history,total_memo,first_coupon_on,revision").eq("id", entry.id).maybeSingle());
  if (!row) return false;
  if (row.name !== pending.name || row.first_coupon_on !== pending.firstDate ||
      canonicalJson({ history: row.history, total_memo: row.total_memo }) !== canonicalJson(JSON.parse(pending.body))) {
    throw new Error("서버에 저장된 유저 내용이 다릅니다. 최신 목록을 확인해 주세요.");
  }
  entry.name = pending.name;
  entry.body = pending.body;
  entry.firstDate = pending.firstDate;
  entry.revision = row.revision;
  entry.pendingInsert = null;
  return true;
}

const saveObservers = new Set();

async function writeChanges() {
  const loading = [...loadedUsers.values()].flatMap(entry => entry.loading ? [entry.loading] : []);
  if (loading.length) await Promise.allSettled(loading);
  const existing = new Set();
  const changes = [];
  for (const [name, user] of Object.entries(db)) {
    let entry = byUser.get(user);
    if (!entry) {
      entry = { user, id: crypto.randomUUID(), name, revision: null, body: "" };
      byUser.set(user, entry);
      loadedUsers.set(entry.id, entry);
    }
    existing.add(entry.id);
    const body = entry.body === null ? null : serialized(user);
    if (entry.revision !== null && entry.name === name && entry.body === body) continue;

    const isNew = entry.revision === null;
    const change = {};
    let firstDate = entry.firstDate;
    if (isNew || entry.name !== name) change.name = name;
    if (body !== null && body !== entry.body) {
      const next = JSON.parse(body);
      if (isNew) {
        firstDate = firstCouponDate(user);
        Object.assign(change, next, { first_coupon_on: firstDate });
      } else {
        const previous = JSON.parse(entry.body);
        if (next.total_memo !== previous.total_memo) change.total_memo = next.total_memo;
        if (JSON.stringify(next.history) !== JSON.stringify(previous.history)) {
          change.history = next.history;
          const earliest = earliestCouponDate(next.history);
          if (earliest && earliest !== earliestCouponDate(previous.history) &&
              (!firstDate || earliest < firstDate)) {
            firstDate = earliest;
            change.first_coupon_on = earliest;
          }
        }
      }
    }
    if (Object.keys(change).length) changes.push({ entry, name, change, body, firstDate });
  }

  const removals = [...loadedUsers].filter(([id]) => !existing.has(id));
  const total = changes.length + removals.length;
  let done = 0;
  const report = () => {
    for (const observer of saveObservers) observer("Supabase에 저장 중", done, total);
  };
  report();
  for (const { entry, name, change, body, firstDate } of changes) {
    if (activeImport) await importCheckpoint();
    let row;
    if (entry.revision === null) {
      if (await recoverPendingInsert(entry)) {
        // Re-evaluate edits made after the original request against the recovered baseline.
        queued = true;
        done++;
        report();
        continue;
      }
      entry.pendingInsert = { name, body, firstDate };
      row = requireData(await client.from("rina_customers").insert({ id: entry.id, ...change }).select("revision").single());
    } else {
      row = requireData(await client.from("rina_customers").update(change)
        .eq("id", entry.id).eq("revision", entry.revision).select("revision").maybeSingle());
      if (!row) throw new Error("다른 기기에서 변경된 유저가 있습니다. 이 화면의 변경은 아직 전송되지 않았습니다.");
    }
    entry.name = name;
    entry.revision = row.revision;
    entry.body = body;
    entry.firstDate = firstDate;
    entry.pendingInsert = null;
    done++;
    report();
  }

  for (const [id, entry] of removals) {
    if (activeImport) await importCheckpoint();
    if (entry.revision !== null || await recoverPendingInsert(entry)) {
      const result = requireData(await client.rpc("rina_remove_shared_customers", {
        target_id: id, expected_revision: entry.revision,
      }));
      if (!result) throw new Error("다른 기기에서 수정된 유저는 삭제할 수 없습니다.");
    }
    loadedUsers.delete(id);
    done++;
    report();
  }
}

function flushPending() {
  clearTimeout(timer);
  if (flushing) return flushing;
  if (resetting) return Promise.resolve(false);
  if (!queued) return Promise.resolve(true);
  setSyncState("saving", "데이터 동기화 중…");
  flushing = (async () => {
    try {
      while (queued) {
        queued = false;
        await writeChanges();
        if (activeImport) await importCheckpoint();
      }
      setSyncState("saved", "저장 완료");
      showStatus("");
      return true;
    } catch (error) {
      if (activeImport?.pause) await activeImport.pause;
      if (error === importStopped || activeImport?.stopped) {
        queued = false;
        throw importStopped;
      }
      queued = true;
      console.error("Rina save:", error);
      setSyncState("failed", "동기화 실패");
      showStatus(error.message || "저장하지 못했습니다.", true);
      return false;
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

async function flush(observer) {
  if (observer) saveObservers.add(observer);
  try {
    return await flushPending();
  } finally {
    if (observer) saveObservers.delete(observer);
  }
}

function scheduleSave() {
  if (!owner) return;
  queued = true;
  setSyncState("saving", "데이터 동기화 중…");
  showStatus("");
  clearTimeout(timer);
  timer = setTimeout(() => { void flush(); }, 180);
}

window.rinaCloud = {
  beginProgress,
  beginImportProgress,
  confirmImportCompletion,
  reloadStoppedImport,
  readImportFile,
  restoreBackup,
  needsDetails,
  hydrate,
  dateFor: (user) => {
    const entry = byUser.get(user);
    return entry?.revision != null ? entry.firstDate : firstCouponDate(user);
  },
  save: scheduleSave,
  canCreateCustomers: () => customerPermissions.create_users === true,
  canEditCustomers: () => customerPermissions.edit_users === true,
  canDeleteCustomers: () => customerPermissions.delete_users === true,
  canImportCustomers: () => owner != null && customerAccess === "admin",
  requireCustomerImportAccess,
  flush,
  report: (error) => showStatus(error.message || "데이터를 불러오지 못했습니다."),
};
retry.addEventListener("click", () => { void flush(); });
window.addEventListener("online", () => { void flush(); });
window.addEventListener("beforeunload", (event) => {
  if (queued || flushing) event.preventDefault();
});

async function signupAvailability() {
  const setting = requireData(await client.from("rina_signup_settings").select("enabled").single());
  return setting.enabled === true;
}

async function refreshSignupButton() {
  const enabled = await signupAvailability().catch(() => false);
  signupButton.hidden = !enabled;
  return enabled;
}

function setupAccountManagement() {
  const openButton = document.getElementById("cloudAccountManage");
  const dialog = document.getElementById("cloudAccounts");
  const list = document.getElementById("cloudAccountsList");
  const accountsLoading = document.getElementById("cloudAccountsLoading");
  const notice = document.getElementById("cloudAccountsStatus");
  const toggle = document.getElementById("cloudSignupToggle");
  const confirmation = document.getElementById("cloudAccountConfirm");
  const confirmText = document.getElementById("cloudAccountConfirmText");
  const confirmButton = document.getElementById("cloudAccountConfirmButton");
  const closeButton = document.getElementById("cloudAccountsClose");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" });
  let busy = false;
  let signupEnabled;
  let accounts = [];
  let accessCheck = 0;
  let accountsRequest;
  const adminTools = document.getElementById("cloudAccountAdminTools");

  async function manage(action, fields = {}) {
    return requireData(await client.rpc("rina_manage_accounts", { action, ...fields }));
  }

  async function dismissPopup(popup, value = "") {
    if (!popup.open || popup.classList.contains("is-closing")) return;
    if (!reducedMotion.matches && popup.animate) {
      const { opacity, transform } = getComputedStyle(popup);
      popup.classList.add("is-closing");
      const exit = popup.animate(
        [{ opacity, transform }, { opacity: 0, transform: "translateY(7px) scale(.98)" }],
        { duration: 180, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" },
      );
      await exit.finished.catch(() => {});
      popup.close(value);
      exit.cancel();
      popup.classList.remove("is-closing");
    } else {
      popup.close(value);
    }
  }

  function confirmAction(message, danger = false) {
    confirmText.textContent = message;
    confirmButton.classList.toggle("is-danger", danger);
    confirmation.returnValue = "";
    return new Promise((resolve) => {
      confirmation.addEventListener("close", () => resolve(confirmation.returnValue === "confirm"), { once: true });
      confirmation.showModal();
    });
  }

  const permissionDialog = document.getElementById("cloudPermissions");
  const permissionTarget = document.getElementById("cloudPermissionsTarget");
  const permissionLoading = document.getElementById("cloudPermissionsLoading");
  const permissionNote = document.getElementById("cloudPermissionsStatus");
  const permissionForm = document.getElementById("cloudPermissionsForm");
  const permissionSave = document.getElementById("cloudPermissionsSave");
  const permissionCancel = document.getElementById("cloudPermissionsCancel");
  const permissionSwitches = [...permissionForm.querySelectorAll("[data-permission]")];
  const roleToggle = document.getElementById("cloudPermissionsRole");
  const roleValue = document.getElementById("cloudPermissionsRoleValue");
  const roleMenu = document.getElementById("cloudPermissionsRoleMenu");
  const roleOptions = [...roleMenu.querySelectorAll("[data-role]")];
  const rolePicker = roleToggle.closest(".cloud-permission-role-picker");
  const permissionScopes = document.querySelectorAll("#cloudPermissionsScope [data-role]");
  let permissionAccount;
  let permissionRequest;
  let draftPermissions;
  let draftRole = "";
  let permissionSaving = false;

  function renderPermissions() {
    roleToggle.disabled = permissionSaving || !draftPermissions;
    roleValue.textContent = roleOptions.find(option => option.dataset.role === draftRole)?.textContent || "개별 설정";
    for (const option of roleOptions) {
      option.setAttribute("aria-checked", String(option.dataset.role === draftRole));
    }
    for (const scope of permissionScopes) {
      scope.classList.toggle("is-current", scope.dataset.role === draftRole);
    }
    for (const button of permissionSwitches) {
      const key = button.dataset.permission;
      button.setAttribute("aria-checked", String(draftPermissions?.[key] === true));
      button.disabled = permissionSaving || !draftPermissions || draftRole === "admin" ||
        (key !== "db_access" && !draftPermissions.db_access);
    }
    permissionSave.disabled = permissionSaving || !draftPermissions;
    permissionCancel.disabled = permissionSaving;
  }

  async function openPermissions(account) {
    const request = Symbol();
    permissionRequest = request;
    const isCurrent = () => permissionRequest === request && permissionDialog.open &&
      !permissionDialog.classList.contains("is-closing");
    permissionAccount = account;
    draftPermissions = null;
    draftRole = "";
    permissionTarget.textContent = account.email || account.id;
    permissionNote.textContent = "";
    renderPermissions();
    permissionDialog.showModal();
    permissionLoading.showPopover?.();
    permissionLoading.toggleAttribute("data-loading", true);
    try {
      const permissions = requireData(await client.rpc("rina_staff_permissions", { target_id: account.id }));
      if (!isCurrent()) return;
      draftPermissions = Object.fromEntries(permissionSwitches.map(({ dataset }) =>
        [dataset.permission, permissions[dataset.permission] === true]));
      draftRole = permissions.role === "staff" ? "" : permissions.role ?? (draftPermissions.db_access ? "" : "none");
    } catch {
      if (isCurrent()) permissionNote.textContent = "권한을 불러오지 못했습니다. 닫고 다시 열어 주세요.";
    } finally {
      if (isCurrent()) {
        permissionLoading.removeAttribute("data-loading");
        renderPermissions();
      }
    }
  }
  function closeRoleMenu(restoreFocus = false) {
    roleMenu.inert = true;
    roleToggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) roleToggle.focus({ preventScroll: true });
  }

  function openRoleMenu(option) {
    roleMenu.inert = false;
    roleToggle.setAttribute("aria-expanded", "true");
    option.focus({ preventScroll: true });
  }

  roleToggle.addEventListener("click", () => {
    if (roleMenu.inert) {
      openRoleMenu(roleOptions.find(option => option.dataset.role === draftRole) || roleOptions[0]);
    } else {
      closeRoleMenu();
    }
  });
  roleToggle.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    openRoleMenu(event.key === "ArrowDown" ? roleOptions[0] : roleOptions.at(-1));
  });
  rolePicker.addEventListener("focusout", event => {
    if (!rolePicker.contains(event.relatedTarget)) closeRoleMenu();
  });
  rolePicker.addEventListener("keydown", event => {
    if (roleMenu.inert) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeRoleMenu(true);
      return;
    }
    const index = roleOptions.indexOf(event.target);
    if (index === -1) return;
    const count = roleOptions.length;
    const next = { ArrowDown: (index + 1) % count, ArrowUp: (index + count - 1) % count, Home: 0, End: count - 1 };
    if (!Object.hasOwn(next, event.key)) return;
    event.preventDefault();
    roleOptions[next[event.key]].focus({ preventScroll: true });
  });
  permissionDialog.addEventListener("pointerdown", event => {
    if (!rolePicker.contains(event.target)) closeRoleMenu();
  });
  permissionDialog.addEventListener("close", () => {
    if (permissionDialog.open) return;
    permissionRequest = undefined;
    permissionLoading.removeAttribute("data-loading");
    permissionLoading.hidePopover?.();
    closeRoleMenu();
  });
  for (const option of roleOptions) {
    option.addEventListener("click", () => {
      draftRole = option.dataset.role;
      for (const { dataset } of permissionSwitches) {
        draftPermissions[dataset.permission] = draftRole !== "none";
      }
      renderPermissions();
      closeRoleMenu(true);
    });
  }
  for (const button of permissionSwitches) {
    button.addEventListener("click", () => {
      const key = button.dataset.permission;
      draftPermissions[key] = !draftPermissions[key];
      if (!draftPermissions.db_access) {
        for (const { dataset } of permissionSwitches) draftPermissions[dataset.permission] = false;
      }
      draftRole = draftPermissions.db_access ? "" : "none";
      renderPermissions();
    });
  }
  permissionCancel.addEventListener("click", () => { void dismissPopup(permissionDialog); });
  permissionDialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!permissionSaving) void dismissPopup(permissionDialog);
  });
  permissionForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!draftPermissions || permissionSaving) return;
    permissionSaving = true;
    permissionNote.textContent = "저장 중…";
    renderPermissions();
    try {
      const saved = requireData(await client.rpc("rina_staff_permissions", {
        target_id: permissionAccount.id,
        permissions: draftRole ? { role: draftRole } : draftPermissions,
      }));
      permissionAccount.is_admin = saved.role === "admin";
      permissionAccount.can_receive_admin = !permissionAccount.is_admin;
      notice.textContent = `${permissionTarget.textContent} 계정의 권한을 저장했습니다.`;
      await dismissPopup(permissionDialog);
      render();
    } catch {
      permissionNote.textContent = "권한을 저장하지 못했습니다. 다시 시도해 주세요.";
    } finally {
      permissionSaving = false;
      renderPermissions();
    }
  });

  function render() {
    toggle.hidden = signupEnabled === undefined;
    toggle.disabled = busy || toggle.hidden;
    toggle.setAttribute("aria-checked", String(signupEnabled === true));
    list.replaceChildren(...accounts.map((account) => {
      const row = document.createElement("li");
      row.className = "cloud-account-row";
      const details = document.createElement("div");
      details.className = "cloud-account-details";
      const label = account.email || account.id;
      const name = document.createElement("strong");
      name.textContent = label;
      const meta = document.createElement("small");
      const lastLogin = account.last_sign_in_at ? dateFormat.format(new Date(account.last_sign_in_at)) : "기록 없음";
      meta.textContent = account.is_admin ? `관리자 · 최근 로그인 ${lastLogin}` : `최근 로그인 ${lastLogin}`;
      details.append(name, meta);
      row.append(details);
      const actions = document.createElement("div");
      actions.className = "cloud-account-row-actions";
      if (account.id !== owner && (account.is_admin || account.can_receive_admin)) {
        const grant = document.createElement("button");
        grant.type = "button";
        grant.className = "cloud-account-chip is-primary";
        grant.textContent = "권한 관리";
        grant.disabled = busy;
        grant.setAttribute("aria-label", `${label} 계정 권한 관리`);
        grant.addEventListener("click", () => { void openPermissions(account); });
        actions.append(grant);
      }
      if (!account.is_admin) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "cloud-account-chip is-cancel";
        remove.textContent = "삭제";
        remove.disabled = busy;
        remove.setAttribute("aria-label", `${label} 계정 삭제`);
        remove.addEventListener("click", async () => {
          if (!await confirmAction(`${label} 계정을 삭제하시겠습니까? 계정 삭제는 되돌릴 수 없습니다. 공유 유저와 쿠폰 데이터는 계속 보관됩니다.`, true)) return;
          await run("계정을 삭제하지 못했습니다.", async () => {
            await manage("delete", { target_id: account.id });
            accounts = accounts.filter(({ id }) => id !== account.id);
            notice.textContent = "계정이 삭제되었습니다.";
          });
        });
        actions.append(remove);
      }
      if (actions.childElementCount) row.append(actions);
      return row;
    }));
  }

  async function run(errorMessage, operation) {
    if (busy) return;
    busy = true;
    toggle.disabled = true;
    list.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    closeButton.disabled = true;
    try {
      await operation();
    } catch (error) {
      console.error(error);
      notice.textContent = errorMessage;
    } finally {
      busy = false;
      closeButton.disabled = false;
      render();
    }
  }

  closeButton.addEventListener("click", () => { if (!busy) void dismissPopup(dialog); });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (!busy) void dismissPopup(dialog);
  });
  confirmation.addEventListener("cancel", (event) => {
    event.preventDefault();
    void dismissPopup(confirmation);
  });
  confirmation.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    void dismissPopup(confirmation, event.submitter?.value);
  });
  dialog.addEventListener("click", (event) => {
    if (busy || event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      void dismissPopup(dialog);
    }
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    accountsRequest = undefined;
    accountsLoading.removeAttribute("data-loading");
    accountsLoading.hidePopover?.();
    const focusTarget = sideMenu.open
      ? (openButton.hidden ? document.getElementById("cloudMenuClose") : openButton)
      : menuToggle;
    focusTarget.focus({ preventScroll: true });
  });
  openButton.addEventListener("click", async () => {
    if (!owner) return;
    const currentOwner = owner;
    const request = Symbol();
    accountsRequest = request;
    const isCurrent = () => accountsRequest === request && currentOwner === owner && dialog.open &&
      !dialog.classList.contains("is-closing");
    dialog.showModal();
    accountsLoading.showPopover?.();
    accountsLoading.setAttribute("data-loading", "");
    try {
      await refreshAccess();
      if (!isCurrent() || adminTools.hidden) return;
      await run("계정 정보를 불러오지 못했습니다. 닫은 뒤 다시 시도해 주세요.", async () => {
        const [loadedAccounts, loadedSignup] = await Promise.all([manage("list"), signupAvailability()]);
        if (!isCurrent()) return;
        accounts = loadedAccounts;
        signupEnabled = loadedSignup;
        notice.textContent = `등록 계정 ${accounts.length}개`;
      });
    } finally {
      if (accountsRequest === request) accountsLoading.removeAttribute("data-loading");
    }
  });
  toggle.addEventListener("click", async () => {
    const next = !signupEnabled;
    if (!next && !await confirmAction("회원가입을 끄면 로그인 화면의 회원가입 버튼이 비활성화됩니다. 계속하시겠습니까?")) return;
    await run("회원가입 설정을 변경하지 못했습니다.", async () => {
      signupEnabled = await manage("set_signup", { signup_enabled: next });
      notice.textContent = signupEnabled ? "회원가입이 활성화되었습니다." : "회원가입이 비활성화되었습니다.";
      signupButton.hidden = !signupEnabled;
    });
    toggle.focus({ preventScroll: true });
  });

  function setAdminVisibility(visible) {
    const badgeRole = visible ? "admin" : customerAccess === "deputy" ? "deputy" : "none";
    for (const badge of roleBadges) badge.hidden = badge.dataset.role !== badgeRole;
    adminTools.hidden = !visible;
    document.getElementById("cloudDataManagement").hidden = !visible;
    document.getElementById("cloudImportSection").hidden = !visible;
    document.getElementById("cloudExportSection").hidden = !visible;
  }

  async function refreshAccess() {
    const check = ++accessCheck;
    const currentOwner = owner;
    const canManage = await manage("access").catch(() => false);
    if (check === accessCheck && currentOwner === owner) setAdminVisibility(canManage === true);
  }

  menuToggle.addEventListener("click", () => { if (owner) void refreshAccess(); });
  return refreshAccess;
}

async function start() {
  if (!supabaseUrl || !supabasePublishableKey) {
    gateMessage.textContent = "Supabase 연결 설정이 필요합니다.";
    return;
  }

  const { createClient } = await import("./vendor/supabase.js");
  const preferenceKey = "rina-auto-login";
  const memoryStorage = new Map();
  const authFragment = new URLSearchParams(location.hash.slice(1));
  let recoveryLink = authFragment.get("type") === "recovery" && authFragment.has("access_token");
  const expiredLink = authFragment.has("error_code");
  let rememberSession = false;
  let storageAvailable = true;
  try {
    rememberSession = localStorage.getItem(preferenceKey) === "on";
  } catch {
    storageAvailable = false;
  }
  autoLogin.defaultChecked = autoLogin.checked = rememberSession;

  const storage = {
    getItem(key) {
      if (rememberSession && storageAvailable && !recoveryLink) {
        try { return localStorage.getItem(key); } catch { storageAvailable = false; }
      }
      return memoryStorage.get(key) ?? null;
    },
    setItem(key, value) {
      memoryStorage.set(key, value);
      if (rememberSession && storageAvailable && !recoveryLink) {
        try { localStorage.setItem(key, value); } catch { storageAvailable = false; }
      }
    },
    removeItem(key) {
      memoryStorage.delete(key);
      if (rememberSession && storageAvailable && !recoveryLink) {
        try { localStorage.removeItem(key); } catch { storageAvailable = false; }
      }
    },
  };
  const sessionKey = "rina-auth-session";
  client = createClient(supabaseUrl, supabasePublishableKey, {
    auth: { storageKey: sessionKey, storage },
  });
  let recoverySession = false;
  client.auth.onAuthStateChange(event => {
    if (event === "PASSWORD_RECOVERY") recoverySession = true;
  });
  const refreshAccountAccess = setupAccountManagement();

  function showLogin(message = "") {
    gateMessage.textContent = message;
    reconnect.hidden = true;
    form.hidden = false;
    void refreshSignupButton();
  }

  const passwordDialog = document.getElementById("cloudPassword");
  const passwordForm = document.getElementById("cloudPasswordForm");
  const passwordStatus = document.getElementById("cloudPasswordStatus");
  const passwordSubmit = document.getElementById("cloudPasswordSubmit");
  const passwordCancel = document.getElementById("cloudPasswordCancel");
  let passwordMode;

  function openPasswordDialog(mode) {
    passwordMode = mode;
    passwordForm.reset();
    passwordStatus.textContent = "";
    passwordCancel.textContent = "취소";
    passwordSubmit.hidden = false;
    document.getElementById("cloudPasswordTitle").textContent =
      mode === "find" ? "비밀번호 찾기" : mode === "recovery" ? "새 비밀번호 설정" : "비밀번호 변경";
    for (const label of passwordForm.querySelectorAll("[data-password-modes]")) {
      label.hidden = !label.dataset.passwordModes.split(" ").includes(mode);
      label.querySelector("input").disabled = label.hidden;
    }
    if (mode === "find") passwordForm.elements.email.value = form.elements.email.value;
    passwordDialog.showModal();
  }

  async function finishRecovery(message) {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw error;
    try { localStorage.removeItem(sessionKey); } catch {}
    recoveryLink = recoverySession = false;
    passwordDialog.close();
    showLogin(message);
  }

  document.getElementById("cloudFindPassword").addEventListener("click", () => openPasswordDialog("find"));
  document.getElementById("cloudChangePassword").addEventListener("click", () => openPasswordDialog("change"));
  passwordCancel.addEventListener("click", async () => {
    if (passwordMode !== "recovery") {
      passwordDialog.close();
      return;
    }
    try {
      passwordCancel.disabled = passwordSubmit.disabled = true;
      await finishRecovery("");
    } catch {
      passwordStatus.textContent = "연결 상태를 확인한 뒤 다시 시도해 주세요.";
    } finally {
      passwordCancel.disabled = passwordSubmit.disabled = false;
    }
  });
  passwordDialog.addEventListener("cancel", event => {
    event.preventDefault();
    passwordCancel.click();
  });
  passwordDialog.addEventListener("close", () => passwordForm.reset());
  passwordForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (passwordSubmit.disabled || passwordSubmit.hidden) return;
    const fields = passwordForm.elements;
    if (passwordMode !== "find" && fields.password.value !== fields.confirmPassword.value) {
      passwordStatus.textContent = "새 비밀번호가 일치하지 않습니다.";
      fields.confirmPassword.focus();
      return;
    }
    const mode = passwordMode;
    const nextPassword = fields.password.value;
    passwordCancel.disabled = passwordSubmit.disabled = true;
    passwordStatus.textContent = "처리 중…";
    try {
      if (mode === "find") {
        requireData(await client.auth.resetPasswordForEmail(fields.email.value.trim(), {
          redirectTo: document.baseURI,
        }));
        passwordStatus.textContent = "등록된 이메일이라면 비밀번호 재설정 링크가 발송됩니다.";
      } else {
        if (mode === "change") {
          const { user } = requireData(await client.auth.getUser());
          if (!owner || user.id !== owner || !user.email) throw new Error("로그인 상태를 확인해 주세요.");
          const { user: verified } = requireData(await client.auth.signInWithPassword({
            email: user.email, password: fields.current.value,
          }));
          if (verified.id !== owner) throw new Error("로그인 상태를 확인해 주세요.");
        } else if (!recoverySession) {
          throw new Error("유효한 재설정 링크가 필요합니다.");
        }
        requireData(await client.auth.updateUser({ password: nextPassword }));
        if (mode === "recovery") {
          await finishRecovery("비밀번호를 변경했습니다. 새 비밀번호로 로그인해 주세요.");
          return;
        }
        passwordForm.reset();
        passwordStatus.textContent = "비밀번호를 변경했습니다.";
      }
      passwordSubmit.hidden = true;
      passwordCancel.textContent = "닫기";
    } catch (error) {
      const messages = {
        invalid_credentials: "현재 비밀번호를 다시 확인해 주세요.",
        weak_password: "더 강한 비밀번호를 입력해 주세요.",
        same_password: "기존 비밀번호와 다른 비밀번호를 입력해 주세요.",
        over_email_send_rate_limit: "메일 발송 요청이 많습니다. 잠시 뒤 다시 시도해 주세요.",
        session_not_found: "인증이 만료되었습니다. 다시 시도해 주세요.",
      };
      passwordStatus.textContent = messages[error.code] || "요청을 완료하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
    } finally {
      passwordCancel.disabled = passwordSubmit.disabled = false;
    }
  });

  async function openWorkspace() {
    const { user } = requireData(await client.auth.getUser());
    if (owner && owner !== user.id) document.dispatchEvent(new Event("rina:workspace-locked"));
    owner = user.id;
    customerPermissions = requireData(await client.rpc("rina_staff_permissions"));
    customerAccess = customerPermissions.role;
    const canAccessCustomers = customerPermissions.db_access === true;
    document.body.classList.toggle("customer-no-create", !customerPermissions.create_users);
    document.body.classList.toggle("customer-no-edit", !customerPermissions.edit_users);
    db = canAccessCustomers ? await roster() : Object.create(null);
    document.body.classList.toggle("customer-access-denied", !canAccessCustomers);
    document.getElementById("cloudCustomerAccessNotice").hidden = canAccessCustomers;
    refreshUserListEditButton();
    signedInEmail.textContent = user.email || user.phone || user.id;
    document.getElementById("cloudAccountManage").hidden = false;
    document.body.classList.remove("cloud-locked");
    document.dispatchEvent(new Event("rina:workspace-ready"));
    gate.inert = true;
    reconnect.hidden = true;
    if (reducedAuthMotion.matches || !gate.animate) {
      gate.hidden = true;
    } else {
      const options = { duration: 340, easing: authEasing };
      document.getElementById("wrap").animate(
        [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
        options,
      );
      const fade = gate.animate([{ opacity: 1 }, { opacity: 0 }], { ...options, fill: "forwards" });
      void fade.finished.then(() => {
        if (owner === user.id) gate.hidden = true;
        fade.cancel();
      }, () => {});
    }
    setSyncState("connected", "동기화 연결됨");
    void refreshAccountAccess();
  }

  const authPanel = gate.querySelector(".cloud-panel");
  const authEasing = "cubic-bezier(.22,.78,.25,1)";
  const reducedAuthMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let authPanelMotion;

  function resizeAuthPanelFrom(previousHeight, duration) {
    authPanelMotion?.cancel();
    if (reducedAuthMotion.matches || !authPanel.animate) return null;

    const nextHeight = authPanel.getBoundingClientRect().height;
    authPanelMotion = authPanel.animate(
      [{ height: `${previousHeight}px`, overflow: "clip" }, { height: `${nextHeight}px`, overflow: "clip" }],
      { duration, easing: authEasing },
    );
    return authPanelMotion;
  }

  function clearAuthWarning() {
    if (!gateMessage.hasAttribute("data-warning")) return;
    gateMessage.removeAttribute("data-warning");
    gateMessage.textContent = "";
    gate.querySelector('[aria-invalid="true"]')?.removeAttribute("aria-invalid");
  }

  for (const authForm of [form, signupForm]) {
    authForm.addEventListener("invalid", (event) => {
      event.preventDefault();
      const field = event.target;
      if (field !== authForm.querySelector(":invalid")) return;

      const previousHeight = authPanel.getBoundingClientRect().height;
      const previousWarning = gateMessage.hasAttribute("data-warning") ? gateMessage.textContent : "";
      clearAuthWarning();
      const { validity, name } = field;
      const requiredMessages = {
        email: "이메일을 입력해 주세요.",
        password: "비밀번호를 입력해 주세요.",
        confirmPassword: "비밀번호 확인을 입력해 주세요.",
      };
      gateMessage.textContent = validity.valueMissing ? requiredMessages[name] :
        validity.typeMismatch ? "이메일 주소를 다시 확인해 주세요." :
        validity.tooShort ? "비밀번호를 8자 이상 입력해 주세요." : field.validationMessage;
      gateMessage.setAttribute("data-warning", "");
      field.setAttribute("aria-invalid", "true");
      if (gateMessage.textContent !== previousWarning && resizeAuthPanelFrom(previousHeight, 250)) {
        gateMessage.animate(
          [{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }],
          { duration: 230, easing: authEasing },
        );
      }
      field.focus({ preventScroll: true });
    }, true);
    authForm.addEventListener("input", () => {
      if (!gateMessage.hasAttribute("data-warning")) return;
      const previousHeight = authPanel.getBoundingClientRect().height;
      clearAuthWarning();
      resizeAuthPanelFrom(previousHeight, 200);
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector("button");
    clearAuthWarning();
    submit.disabled = true;
    const progress = beginProgress("로그인 중…", "계정 확인 중");
    try {
      await progress.paint();
      const fields = new FormData(form);
      rememberSession = autoLogin.checked;
      autoLogin.defaultChecked = rememberSession;
      try {
        localStorage.setItem(preferenceKey, rememberSession ? "on" : "off");
        if (!rememberSession) localStorage.removeItem(sessionKey);
      } catch { storageAvailable = false; }
      requireData(await client.auth.signInWithPassword({
        email: String(fields.get("email")).trim(),
        password: String(fields.get("password")),
      }));
      form.reset();
      progress.update("유저 목록 불러오는 중");
      await openWorkspace();
    } catch (error) {
      gateMessage.textContent = error.message || "로그인하지 못했습니다.";
    } finally {
      await progress.close();
      submit.disabled = false;
    }
  });

  function showAuthForm(nextForm, message, email = "") {
    const previousHeight = authPanel.getBoundingClientRect().height;
    clearAuthWarning();
    form.reset();
    signupForm.reset();
    form.hidden = nextForm !== form;
    signupForm.hidden = nextForm !== signupForm;
    nextForm.elements.email.value = email;
    gateMessage.textContent = message;

    const focusEmail = () => {
      if (!gate.hidden && !nextForm.hidden && document.activeElement === document.body &&
          matchMedia("(pointer: fine)").matches) {
        nextForm.elements.email.focus({ preventScroll: true });
      }
    };
    const motion = resizeAuthPanelFrom(previousHeight, 320);
    if (!motion) {
      focusEmail();
      return;
    }

    const fade = [{ opacity: .55 }, { opacity: 1 }];
    nextForm.animate(fade, { duration: 260, easing: authEasing });
    (nextForm === form ? signupButton : loginButton).animate(fade, { duration: 260, easing: authEasing });
    void motion.finished.then(focusEmail, () => {});
  }

  signupButton.addEventListener("click", async () => {
    if (await refreshSignupButton()) showAuthForm(signupForm, "", form.elements.email.value);
  });
  loginButton.addEventListener("click", () => {
    showAuthForm(form, "", signupForm.elements.email.value);
  });

  signupForm.elements.confirmPassword.addEventListener("input", () => {
    signupForm.elements.confirmPassword.setCustomValidity("");
  });
  signupForm.elements.password.addEventListener("input", () => {
    signupForm.elements.confirmPassword.setCustomValidity("");
  });
  signupForm.addEventListener("reset", () => signupForm.elements.confirmPassword.setCustomValidity(""));

  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = signupForm.querySelector('[type="submit"]');
    if (submit.disabled) return;
    const email = signupForm.elements.email.value.trim();
    const password = signupForm.elements.password.value;
    const confirmation = signupForm.elements.confirmPassword;
    if (password !== confirmation.value) {
      confirmation.setCustomValidity("비밀번호가 일치하지 않습니다.");
      confirmation.reportValidity();
      return;
    }

    clearAuthWarning();
    submit.disabled = loginButton.disabled = true;
    gateMessage.textContent = "계정을 등록하고 있습니다.";
    try {
      if (!await refreshSignupButton()) {
        showAuthForm(form, "현재 새 계정 등록이 중지되어 있습니다.", email);
        return;
      }
      const { session } = requireData(await client.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: document.baseURI },
      }));
      signupForm.reset();
      if (session) {
        await openWorkspace();
      } else {
        showAuthForm(form, "이메일로 받은 인증 링크를 확인한 뒤 로그인해 주세요.", email);
      }
    } catch (error) {
      const messages = {
        email_address_not_authorized: "이 주소로 인증 메일을 보낼 수 없습니다. 관리자에게 문의해 주세요.",
        email_address_invalid: "이메일 주소를 다시 확인해 주세요.",
        over_email_send_rate_limit: "메일 발송 요청이 많습니다. 잠시 뒤 다시 시도해 주세요.",
        signup_disabled: "현재 새 계정 등록이 중지되어 있습니다.",
        weak_password: "더 강한 비밀번호를 입력해 주세요.",
      };
      if (!await refreshSignupButton()) {
        showAuthForm(form, messages.signup_disabled, email);
      } else {
        gateMessage.textContent = messages[error.code] || "계정을 등록하지 못했습니다. 다시 시도해 주세요.";
      }
    } finally {
      submit.disabled = loginButton.disabled = false;
    }
  });

  const logout = document.getElementById("cloudLogout");
  logout.addEventListener("click", async () => {
    if (logout.disabled) return;
    logout.disabled = true;
    sideMenu.close();
    try {
      while (!await flush().catch(() => false)) {
        const discard = await showCustomConfirm(
          "저장하지 못한 변경이 있습니다. 다시 저장하거나, 변경을 버리고 로그아웃할 수 있습니다.",
          { cancelText: "다시 저장", okText: "변경을 버리고 로그아웃", danger: true, focusCancel: true },
        );
        if (discard) break;
      }
      clearTimeout(timer);
      queued = false;
      document.body.classList.add("cloud-locked");
      document.dispatchEvent(new Event("rina:workspace-locked"));
      const { error } = await client.auth.signOut().catch(error => ({ error }));
      if (error) {
        // Revoke the device's remembered session even when the auth server is unavailable.
        storage.removeItem(sessionKey);
        try { localStorage.removeItem(sessionKey); } catch {}
      }
      location.reload();
    } finally {
      logout.disabled = false;
    }
  });

  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" && owner) {
      owner = null;
      customerAccess = "none";
      customerPermissions = {};
      endSyncPull();
      clearTimeout(dismissPullTimer);
      syncIsland.removeAttribute("data-pull");
      signedInEmail.textContent = "";
      for (const badge of roleBadges) badge.hidden = true;
      document.getElementById("cloudImportSection").hidden = true;
      document.getElementById("cloudExportSection").hidden = true;
      document.getElementById("cloudDataManagement").hidden = true;
      document.getElementById("cloudAccountManage").hidden = true;
      document.body.classList.add("cloud-locked");
      document.dispatchEvent(new Event("rina:workspace-locked"));
      document.getElementById("userContainer").replaceChildren();
      document.getElementById("userListGroups").replaceChildren();
      db = Object.create(null);
      refreshUserListEditButton();
      if (queued || flushing) {
        gate.inert = false;
        gate.hidden = false;
        gateMessage.textContent = "로그인이 만료되었습니다. 아직 저장되지 않은 변경이 있을 수 있습니다.";
      } else {
        location.reload();
      }
    }
  });

  const { session } = requireData(await client.auth.getSession());
  // Recovery links use isolated storage, so any session here came from the validated link.
  if (session && (recoverySession || recoveryLink)) {
    recoverySession = true;
    gateMessage.textContent = "";
    reconnect.hidden = true;
    openPasswordDialog("recovery");
  } else if (session && !recoveryLink && !expiredLink) {
    await openWorkspace();
  } else {
    recoveryLink = false;
    if (expiredLink || authFragment.get("type") === "recovery") {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
    showLogin(expiredLink || authFragment.get("type") === "recovery"
      ? "인증 링크가 만료되었거나 유효하지 않습니다. 비밀번호 찾기에서 다시 요청해 주세요."
      : "");
  }
  window.addEventListener("pageshow", () => { if (!form.hidden && !gate.hidden) void refreshSignupButton(); });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !form.hidden && !gate.hidden) void refreshSignupButton();
  });
}

void start().catch((error) => {
  console.error(error);
  gateMessage.textContent = "연결을 완료하지 못했습니다. 잠시 후 다시 연결해 주세요.";
  reconnect.hidden = false;
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(console.error);
}

async function requireCustomerImportAccess() {
  const importOwner = owner;
  if (!importOwner || customerAccess !== "admin" ||
      requireData(await client.rpc("rina_manage_accounts", { action: "access" })) !== true ||
      owner !== importOwner) {
    throw new Error("데이터 불러오기는 관리자만 사용할 수 있습니다.");
  }
}

const backupPicker = document.getElementById("cloudImportFile");
document.getElementById("cloudImport").addEventListener("click", async () => {
  if (!owner || customerAccess !== "admin") return;
  sideMenu.close();
  const shouldImport = await showCustomConfirm(
    "JSON 백업 데이터를 불러오시겠습니까?\n[.json 백업 파일을 불러올 수 있습니다.]",
    { dismissible: true },
  );
  if (shouldImport) backupPicker.click();
  else menuToggle.focus({ preventScroll: true });
});
backupPicker.addEventListener("change", async () => {
  const file = backupPicker.files[0];
  backupPicker.value = "";
  if (!file || !owner || customerAccess !== "admin") return;
  const progress = beginImportProgress("JSON 파일 읽는 중");
  try {
    const text = await readImportFile(file, progress);
    progress.update("JSON 데이터 분석 중");
    await progress.paint();
    await restoreBackup(JSON.parse(text), progress);
  } catch (error) {
    if (await reloadStoppedImport(error)) return;
    await progress.close();
    showStatus(error.message || "백업 파일을 읽지 못했습니다.", queued);
  } finally {
    await progress.finish();
  }
});

async function restoreBackup(backup, progress) {
  if (!backup || typeof backup !== "object" || Array.isArray(backup)) throw new Error("백업 파일 형식을 확인하세요.");
  const entries = Object.entries(backup);
  for (const [name, user] of entries) {
    if (!name.trim() || name.length > 240 || !Array.isArray(user?.history) ||
        (user.totalMemo != null && typeof user.totalMemo !== "string") ||
        (user.firstCouponOn != null && (typeof user.firstCouponOn !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(user.firstCouponOn) ||
          new Date(user.firstCouponOn).toJSON()?.slice(0, 10) !== user.firstCouponOn)) ||
        user.history.some((set) => !Array.isArray(set?.coupons) || set.coupons.some((coupon) => !coupon || typeof coupon !== "object"))) {
      throw new Error("백업 파일에 유효하지 않은 유저 또는 쿠폰 데이터가 있습니다.");
    }
  }
  const newEntries = entries.filter(([name]) => !Object.hasOwn(db, name));
  const skipped = entries.length - newEntries.length;
  if (!newEntries.length) {
    await progress.close();
    await showCustomAlert("추가할 유저가 없습니다. 기존 유저는 건너뛰었습니다.");
    return;
  }
  await progress.close();
  if (!await showCustomConfirm(`새 유저 ${newEntries.length}명을 공유 목록으로 가져올까요?\n기존 이름 ${skipped}개는 건너뜁니다.`)) return;
  progress.show("저장 준비 중");
  await progress.paint();
  await requireCustomerImportAccess();
  for (const [name, user] of newEntries) {
    if (!Object.hasOwn(db, name)) db[name] = user;
  }
  scheduleSave();
  if (!await flush(progress.update)) throw new Error("백업 데이터를 저장하지 못했습니다.");
  const summary = `백업 가져오기 완료. 기존 이름 ${skipped}개를 건너뛰었습니다.`;
  await progress.close();
  showStatus(summary);
  await confirmImportCompletion(`백업 가져오기 완료\n- 유저: ${newEntries.length}명\n- 건너뛴 이름: ${skipped}개`);
}

async function exportData(extension) {
  if (!owner || customerAccess !== "admin") return;
  const exportOwner = owner;
  const progress = beginProgress("데이터 내보내는 중…", "저장된 데이터 확인 중");
  try {
    await progress.paint();
    if (!await flush()) throw new Error("저장 대기 중인 변경을 먼저 저장해 주세요.");
    const backup = Object.create(null);
    let cursor;
    let count = 0;
    for (;;) {
      if (owner !== exportOwner) throw new Error("로그인 상태가 변경되었습니다.");
      const rows = requireData(await client.rpc("rina_export_customers", { after_id: cursor ?? null }));
      if (!rows.length) break;
      for (const row of rows) {
        backup[row.name] = {
          history: row.history,
          totalMemo: row.total_memo,
          firstCouponOn: row.first_coupon_on,
        };
      }
      count += rows.length;
      progress.update(`유저 ${count.toLocaleString()}명 읽음`);
      cursor = rows.at(-1).id;
    }
    progress.update("백업 파일 만드는 중");
    await progress.paint();
    const file = await makeBackupFile(backup, extension);
    if (owner !== exportOwner) throw new Error("로그인 상태가 변경되었습니다.");
    const url = URL.createObjectURL(file);
    const download = document.createElement("a");
    download.href = url;
    download.download = `Rina-Vape-Backup-${new Date().toISOString().replace(/[:.]/g, "-")}.${extension}`;
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (error) {
    await progress.close();
    await showCustomAlert(error.message || "백업을 내보내지 못했습니다.");
  } finally {
    await progress.close();
  }
}

async function makeBackupFile(backup, extension) {
  if (extension === "json") return new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });

  const rows = [["유저 이름", "Rina Vape Backup v1"]];
  for (const [name, user] of Object.entries(backup)) {
    const readableName = /^\s*[=+@-]|^[\t\r\n]/.test(name) ? `'${name}` : name;
    const data = JSON.stringify([name, user]);
    const row = [readableName];
    // Keep each cell below Excel's text limit and protect each chunk from formula parsing.
    for (let offset = 0; offset < data.length;) {
      let end = Math.min(offset + 30000, data.length);
      if (end < data.length && /[\uD800-\uDBFF]/.test(data[end - 1])) end--;
      row.push(`J:${data.slice(offset, end)}`);
      offset = end;
    }
    rows.push(row);
  }
  if (extension === "xlsx") {
    if (rows.length > 1048576 || rows.some(row => row.length > 16384)) {
      throw new Error("엑셀의 행 또는 열 한도를 초과했습니다. JSON 파일로 내보내 주세요.");
    }
    const XLSX = await window.rinaSheetLibrary();
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Rina Vape");
    return new Blob([XLSX.write(workbook, { bookType: "xlsx", type: "array" })], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
  const delimiter = extension === "csv" ? "," : "\t";
  const lines = rows.map(row => row.map(cell => '"' + cell.replaceAll('"', '""') + '"').join(delimiter));
  return new Blob(["\uFEFF", lines.join("\r\n")], {
    type: extension === "csv" ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8",
  });
}

const exportFormat = document.getElementById("cloudExportFormat");
document.getElementById("cloudExportFile").addEventListener("click", () => {
  exportFormat.returnValue = "";
  exportFormat.showModal();
});
exportFormat.addEventListener("close", () => {
  if (exportFormat.returnValue !== "export") return;
  const extension = document.getElementById("cloudExportExtension").value;
  sideMenu.close();
  void exportData(extension);
});
document.getElementById("cloudExportJson").addEventListener("click", () => {
  sideMenu.close();
  void exportData("json");
});

document.getElementById("cloudDataReset").addEventListener("click", async () => {
  if (!owner) return;
  const resetOwner = owner;
  sideMenu.close();
  const confirmed = await showCustomConfirm(
    "모든 계정에서 사용하는 공유 유저와 쿠폰 데이터를 전부 삭제하시겠습니까? 삭제 후에는 복구할 수 없습니다.",
    { dismissible: true },
  );
  if (!confirmed || resetting || owner !== resetOwner) return;
  resetting = true;
  const progress = beginProgress("데이터 초기화 중…", "유저와 쿠폰 데이터 삭제 중");
  clearTimeout(timer);
  try {
    await progress.paint();
    if (flushing) await flushing;
    if (owner !== resetOwner) throw new Error("로그인 상태가 변경되었습니다.");
    requireData(await client.rpc("rina_remove_shared_customers", {}));
    queued = false;
    loadedUsers.clear();
    db = Object.create(null);
    setSyncState("saved", "저장 완료");
    showStatus("");
    await progress.close();
    renderUsers("", false);
    renderUserListGroups();
    await showCustomAlert("데이터 초기화가 완료되었습니다.");
  } catch (error) {
    await progress.close();
    if (queued) setSyncState("failed", "동기화 실패");
    showStatus(error.message || "데이터를 초기화하지 못했습니다.", queued);
    await showCustomAlert("데이터 초기화에 실패했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.");
  } finally {
    resetting = false;
    await progress.close();
  }
});
