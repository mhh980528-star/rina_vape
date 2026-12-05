import { supabaseUrl, supabasePublishableKey } from "./config.js";

const gate = document.getElementById("cloudGate");
const form = document.getElementById("cloudLogin");
const signupForm = document.getElementById("cloudSignup");
const signupButton = document.getElementById("cloudShowSignup");
const loginButton = document.getElementById("cloudShowLogin");
const gateMessage = document.getElementById("cloudGateMessage");
const status = document.getElementById("cloudStatus");
const retry = document.getElementById("cloudRetry");
const sideMenu = document.getElementById("cloudSideMenu");
const menuToggle = document.getElementById("cloudMenuToggle");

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
    [{ transform, opacity }, { transform: "translateX(calc(100% + 24px))", opacity: 0 }],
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
const loadedUsers = new Map();
const byUser = new WeakMap();
const pageSize = 250;
let client;
let owner;
let queued = false;
let flushing;
let timer;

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
  const first = user.history.reduce((earliest, set) => {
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
      .eq("owner_id", owner).order("id").limit(pageSize);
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
  if (!entry || entry.body !== null) return;
  entry.loading ??= (async () => {
    const row = requireData(await client.from("rina_customers")
      .select("history,total_memo,first_coupon_on,revision").eq("id", entry.id).single());
    user.history = row.history;
    user.totalMemo = row.total_memo;
    entry.firstDate = row.first_coupon_on;
    entry.revision = row.revision;
    entry.body = serialized(user);
  })().finally(() => { entry.loading = null; });
  await entry.loading;
}

async function writeChanges() {
  const existing = new Set();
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

    const change = { name };
    if (body !== null && body !== entry.body) {
      Object.assign(change, JSON.parse(body), { first_coupon_on: firstCouponDate(user) });
    }
    let row;
    if (entry.revision === null) {
      row = requireData(await client.from("rina_customers").insert({ id: entry.id, ...change }).select("revision").single());
    } else {
      row = requireData(await client.from("rina_customers").update(change)
        .eq("id", entry.id).eq("revision", entry.revision).select("revision").maybeSingle());
      if (!row) throw new Error("다른 기기에서 변경된 유저가 있습니다. 이 화면의 변경은 아직 전송되지 않았습니다.");
    }
    entry.name = name;
    entry.revision = row.revision;
    entry.body = body;
  }

  for (const [id, entry] of loadedUsers) {
    if (existing.has(id)) continue;
    if (entry.revision !== null) {
      const result = requireData(await client.from("rina_customers").delete()
        .eq("id", id).eq("revision", entry.revision).select("id").maybeSingle());
      if (!result) throw new Error("다른 기기에서 수정된 유저는 삭제할 수 없습니다.");
    }
    loadedUsers.delete(id);
  }
}

function flush() {
  clearTimeout(timer);
  if (flushing) return flushing;
  if (!queued) return Promise.resolve(true);
  flushing = (async () => {
    try {
      while (queued) {
        queued = false;
        await writeChanges();
      }
      showStatus("저장 완료");
      return true;
    } catch (error) {
      queued = true;
      console.error("Rina save:", error);
      showStatus(error.message || "저장하지 못했습니다.", true);
      return false;
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

function scheduleSave() {
  if (!owner) return;
  queued = true;
  showStatus("저장 중…");
  clearTimeout(timer);
  timer = setTimeout(() => { void flush(); }, 180);
}

window.rinaCloud = {
  needsDetails,
  hydrate,
  dateFor: (user) => needsDetails(user) ? byUser.get(user).firstDate : firstCouponDate(user),
  save: scheduleSave,
  flush,
  report: (error) => showStatus(error.message || "데이터를 불러오지 못했습니다."),
};
retry.addEventListener("click", () => { void flush(); });
window.addEventListener("online", () => { void flush(); });
window.addEventListener("beforeunload", (event) => {
  if (queued || flushing) event.preventDefault();
});

async function start() {
  if (!supabaseUrl || !supabasePublishableKey) {
    gateMessage.textContent = "Supabase 연결 설정이 필요합니다.";
    return;
  }

  const { createClient } = await import("./vendor/supabase.js");
  client = createClient(supabaseUrl, supabasePublishableKey);

  async function openWorkspace() {
    const { user } = requireData(await client.auth.getUser());
    owner = user.id;
    db = await roster();
    document.body.classList.remove("cloud-locked");
    gate.hidden = true;
    showStatus("Supabase 연결됨");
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

  form.hidden = false;
  gateMessage.textContent = "";
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector("button");
    clearAuthWarning();
    submit.disabled = true;
    try {
      const fields = new FormData(form);
      requireData(await client.auth.signInWithPassword({
        email: String(fields.get("email")).trim(),
        password: String(fields.get("password")),
      }));
      form.reset();
      await openWorkspace();
    } catch (error) {
      gateMessage.textContent = error.message || "로그인하지 못했습니다.";
    } finally {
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

  signupButton.addEventListener("click", () => {
    showAuthForm(signupForm, "", form.elements.email.value);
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
      const { session } = requireData(await client.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: new URL("./", location.href).href },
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
      gateMessage.textContent = messages[error.code] || "계정을 등록하지 못했습니다. 다시 시도해 주세요.";
    } finally {
      submit.disabled = loginButton.disabled = false;
    }
  });

  document.getElementById("cloudLogout").addEventListener("click", async () => {
    sideMenu.close();
    if (!await flush()) return;
    const { error } = await client.auth.signOut();
    if (error) showStatus(error.message);
    else location.reload();
  });

  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" && owner) {
      owner = null;
      document.body.classList.add("cloud-locked");
      document.getElementById("userContainer").replaceChildren();
      document.getElementById("userListGroups").replaceChildren();
      db = Object.create(null);
      if (queued || flushing) {
        gate.hidden = false;
        gateMessage.textContent = "로그인이 만료되었습니다. 아직 저장되지 않은 변경이 있을 수 있습니다.";
      } else {
        location.reload();
      }
    }
  });

  const { session } = requireData(await client.auth.getSession());
  if (session) await openWorkspace();
}

void start().catch((error) => {
  gateMessage.textContent = error.message || "연결을 확인한 뒤 페이지를 다시 열어 주세요.";
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(console.error);
}

const backupPicker = document.getElementById("cloudImportFile");
document.getElementById("cloudImport").addEventListener("click", async () => {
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
  if (!file || !owner) return;
  try {
    const backup = JSON.parse(await file.text());
    if (!backup || typeof backup !== "object" || Array.isArray(backup)) throw new Error("백업 파일 형식을 확인하세요.");
    const entries = Object.entries(backup);
    for (const [name, user] of entries) {
      if (!name.trim() || name.length > 240 || !Array.isArray(user?.history) ||
          (user.totalMemo != null && typeof user.totalMemo !== "string") ||
          user.history.some((set) => !Array.isArray(set?.coupons) || set.coupons.some((coupon) => !coupon || typeof coupon !== "object"))) {
        throw new Error("백업 파일에 유효하지 않은 유저 또는 쿠폰 데이터가 있습니다.");
      }
    }
    const newEntries = entries.filter(([name]) => !Object.hasOwn(db, name));
    const skipped = entries.length - newEntries.length;
    if (!newEntries.length) {
      showStatus("추가할 유저가 없습니다. 기존 유저는 건너뛰었습니다.");
      return;
    }
    if (!await showCustomConfirm(`새 유저 ${newEntries.length}명을 현재 Supabase 계정으로 가져올까요?\n기존 이름 ${skipped}개는 건너뜁니다.`)) return;
    for (const [name, user] of newEntries) {
      if (!Object.hasOwn(db, name)) db[name] = user;
    }
    scheduleSave();
    if (await flush()) showStatus(`백업 가져오기 완료. 기존 이름 ${skipped}개를 건너뛰었습니다.`);
  } catch (error) {
    showStatus(error.message || "백업 파일을 읽지 못했습니다.");
  }
});
