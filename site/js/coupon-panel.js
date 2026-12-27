(() => {
  const directory = document.getElementById("userContainer");
  const workspace = document.getElementById("wrap");
  const pane = document.getElementById("couponDetailTemplate").content.firstElementChild.cloneNode(true);
  const title = pane.querySelector("#couponDetailTitle");
  const closeButton = pane.querySelector("#couponDetailClose");
  const addAction = pane.querySelector("#couponDetailAdd");
  const picker = pane.querySelector("#couponDetailPicker");
  const content = pane.querySelector("#couponDetailContent");
  const notice = pane.querySelector("#couponDetailStatus");
  document.body.appendChild(pane);

  const desktop = matchMedia("(min-width: 820px) and (pointer: fine) and (hover: hover)");
  const unfolded = matchMedia("(min-width: 650px) and (min-height: 480px) and (min-aspect-ratio: 3/4) and (pointer: coarse)");
  const segments = matchMedia("(horizontal-viewport-segments: 2)");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const settle = "cubic-bezier(.22,.85,.3,1)";
  const rows = new WeakMap();
  let selection;
  let displayed;
  let workspaceMotion;
  let paneMotion;
  let contentMotion;
  let outgoingCard;
  let dockMotion;
  let supported = false;

  function onCouponPage(){
    return document.body.matches(".coupon-view-active:not(.cloud-locked,.customer-access-denied)") &&
      !document.getElementById("userListScreen").classList.contains("active");
  }

  function available(){
    return onCouponPage() && (desktop.matches || unfolded.matches || segments.matches);
  }

  function setNotice(text){
    notice.textContent = text;
    notice.hidden = !text;
  }

  function setBusy(busy){
    content.inert = addAction.inert = picker.inert = busy;
    if(busy) content.setAttribute("aria-busy", "true");
    else content.removeAttribute("aria-busy");
  }

  function setWorkspaceOpen(open, animate){
    const from = workspace.getBoundingClientRect();
    workspaceMotion?.cancel();
    document.body.classList.toggle("coupon-detail-open", open);
    if(!animate || reduceMotion.matches || !from.width) return;
    const to = workspace.getBoundingClientRect();
    if(Math.abs(from.x - to.x) < 1 && Math.abs(from.width - to.width) < 1) return;
    const origin = document.body.getBoundingClientRect().left + parseFloat(getComputedStyle(document.body).paddingLeft);
    workspaceMotion = workspace.animate([from, to].map(rect => ({
      inlineSize: `${rect.width}px`,
      marginInlineStart: `${rect.x - origin}px`,
    })), { duration: 300, easing: settle });
  }

  function moveDock(open, animate){
    const dock = document.getElementById("rvContextHamburger");
    if(!dock) return;
    const opacity = getComputedStyle(dock).opacity;
    dockMotion?.cancel();
    const place = () => dock.classList.toggle("coupon-panel-dock", open);
    if(!animate || reduceMotion.matches || !document.body.classList.contains("rv-hamburger-visible")){
      place();
      dock.inert = false;
      return;
    }

    dock.inert = true;
    const exit = dock.animate([{opacity}, {opacity: 0}], {duration: 100, fill: "forwards"});
    dockMotion = exit;
    void exit.finished.then(() => {
      if(dockMotion !== exit) return;
      place();
      exit.cancel();
      const enter = dock.animate(
        [{ opacity: 0, translate: "0 5px" }, { opacity: 1, translate: "0 0" }],
        { delay: 75, duration: 190, easing: settle, fill: "both" }
      );
      dockMotion = enter;
      void enter.finished.then(() => {
        if(dockMotion !== enter) return;
        enter.cancel();
        dock.inert = false;
      }, () => {});
    }, () => {});
  }

  function showPane(){
    paneMotion?.cancel();
    pane.hidden = pane.inert = false;
    setWorkspaceOpen(true, true);
    moveDock(true, true);
    if(!reduceMotion.matches){
      paneMotion = pane.animate(
        [{ opacity: 0, translate: "26px 0" }, { opacity: 1, translate: "0 0" }],
        { duration: 290, easing: settle }
      );
    }
  }

  function finishCardTransition(){
    contentMotion?.cancel();
    contentMotion = undefined;
    outgoingCard?.remove();
    outgoingCard = undefined;
  }

  function close({ animate = true, restoreFocus = false } = {}){
    const button = selection?.button;
    selection = displayed = undefined;
    button?.setAttribute("aria-expanded", "false");
    finishCouponFold();
    finishCardTransition();
    const visible = !pane.hidden;
    paneMotion?.cancel();
    pane.inert = true;
    setWorkspaceOpen(false, animate && visible);
    moveDock(false, animate && visible);
    if(restoreFocus && button?.isConnected) button.focus({ preventScroll: true });

    function clear(){
      if(selection) return;
      pane.hidden = true;
      content.replaceChildren();
      addAction.replaceChildren();
      picker.replaceChildren();
      picker.hidden = true;
      setBusy(false);
      setNotice("");
    }
    if(!visible || !animate || reduceMotion.matches){
      clear();
      return;
    }
    paneMotion = pane.animate(
      [{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "24px 0" }],
      { duration: 210, easing: "ease-in", fill: "forwards" }
    );
    void paneMotion.finished.then(clear, () => {});
  }

  function updatePicker(entry, added){
    const count = entry.user.history.length;
    const userChanged = displayed?.user !== entry.user;
    if(userChanged || picker.childElementCount !== count){
      const buttons = document.createDocumentFragment();
      for(let index = count - 1; index >= 0; index--){
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.couponIndex = String(index);
        const number = document.createElement("span");
        number.textContent = `쿠폰 #${index + 1}`;
        const status = document.createElement("span");
        status.className = "coupon-completion-icon coupon-picker-status";
        status.setAttribute("role", "img");
        status.setAttribute("aria-label", "클리어");
        status.title = "클리어";
        button.append(number, status);
        buttons.appendChild(button);
      }
      picker.replaceChildren(buttons);
    }
    picker.hidden = count <= 1;
    for(const button of picker.children){
      const index = Number(button.dataset.couponIndex);
      button.setAttribute("aria-pressed", String(index === entry.couponIndex));
      const status = button.querySelector(".coupon-picker-status");
      status.setAttribute("aria-hidden", String(!isAllChecked(entry.user.history[index])));
    }
    if(userChanged || added) picker.scrollLeft = 0;
    if(added && !reduceMotion.matches){
      picker.firstElementChild?.animate(
        [{ opacity: 0, translate: "-8px 0" }, { opacity: 1, translate: "0 0" }],
        { duration: 245, easing: settle }
      );
    }
  }

  function showCard(entry, { direction = 1, added = false } = {}){
    finishCouponFold();
    finishCardTransition();
    const previous = content.firstElementChild;
    const fragment = document.createDocumentFragment();
    renderUserCard(fragment, entry.name, entry.user, { detail: true, couponIndex: entry.couponIndex });
    const next = fragment.firstElementChild;
    const add = fragment.querySelector(".coupon-add-btn");
    addAction.replaceChildren();
    if(add) addAction.appendChild(add);
    const slide = previous && !added && !reduceMotion.matches;
    if(slide){
      previous.inert = true;
      outgoingCard = previous;
      content.append(fragment);
    }else{
      content.replaceChildren(fragment);
    }
    title.textContent = entry.name;
    updatePicker(entry, added);
    displayed = entry;
    setBusy(false);
    setNotice("");
    if(slide){
      const timing = { duration: 290, easing: settle, fill: "both" };
      previous.animate(
        [{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: `${-direction * 16}px 0` }],
        timing
      );
      const motion = next.animate(
        [{ opacity: 0, translate: `${direction * 30}px 0` }, { opacity: 1, translate: "0 0" }],
        timing
      );
      contentMotion = motion;
      void motion.finished.then(() => {
        if(contentMotion === motion) finishCardTransition();
      }, () => {});
    }else if(added && !reduceMotion.matches){
      contentMotion = next.animate(
        [{ opacity: 0, translate: "0 16px", scale: ".985" }, { opacity: 1, translate: "0 0", scale: "1" }],
        { duration: 305, easing: settle }
      );
    }
  }

  async function select(row){
    const entry = rows.get(row);
    if(!entry?.button || !row.isConnected || !available()) return;
    if(selection?.user === entry.user && !selection.failed) return;

    selection?.button?.setAttribute("aria-expanded", "false");
    const next = { ...entry, row, failed: false };
    const moveFocus = document.activeElement === next.button;
    selection = next;
    next.button.setAttribute("aria-expanded", "true");
    if(!document.body.classList.contains("coupon-detail-open")) showPane();
    if(moveFocus) closeButton.focus({ preventScroll: true });
    if(!displayed){
      title.textContent = next.name;
      content.replaceChildren();
      addAction.replaceChildren();
    }
    setBusy(true);
    setNotice(next.name + " 쿠폰을 불러오는 중…");

    try{
      const latestName = window.rinaCloud?.needsDetails(next.user) ? await window.rinaCloud.hydrate(next.user) : next.name;
      if(selection !== next || !available()) return;
      if(db[latestName] !== next.user){
        close();
        return;
      }
      if(latestName !== next.name){
        next.name = latestName;
        next.row.querySelector(".user-name").textContent = latestName;
        next.button.setAttribute("aria-label", latestName + " 불러오기");
        rows.get(next.row).name = latestName;
      }

      const opened = next.user.history.findLastIndex(set => !set.collapsed);
      next.couponIndex = opened >= 0 ? opened : next.user.history.length - 1;
      showCard(next);
    }catch(error){
      if(selection !== next) return;
      next.failed = true;
      next.button.setAttribute("aria-expanded", "false");
      displayed = undefined;
      finishCardTransition();
      content.replaceChildren();
      addAction.replaceChildren();
      picker.replaceChildren();
      picker.hidden = true;
      title.textContent = next.name;
      setBusy(false);
      setNotice("쿠폰을 불러오지 못했습니다. 유저를 다시 선택해 주세요.");
      window.rinaCloud?.report(error);
    }
  }

  function track(row, name, user, button = null){
    rows.set(row, { name, user, button });
    if(!button || !available()) return;
    const selected = selection?.user === user;
    button.setAttribute("aria-controls", pane.id);
    button.setAttribute("aria-expanded", String(selected && !selection.failed));
    if(selected) Object.assign(selection, { row, button, name });
  }

  function syncLayout(){
    const next = available();
    if(next === supported) return;
    supported = next;
    if(!next){
      if(onCouponPage() && displayed?.row.isConnected){
        const { row, name, user, couponIndex } = displayed;
        user.history.forEach((set, index) => { set.collapsed = index !== couponIndex; });
        const fragment = document.createDocumentFragment();
        renderUserCard(fragment, name, user);
        row.replaceWith(fragment);
      }
      close({ animate: false });
      return;
    }
    for(const card of directory.querySelectorAll(":scope > .user-card:not(.cloud-summary)")){
      const entry = rows.get(card);
      if(!entry) continue;
      const fragment = document.createDocumentFragment();
      renderUserCard(fragment, entry.name, entry.user);
      const row = fragment.firstElementChild;
      const open = !selection && card.querySelector(".coupon-toggle-btn[aria-expanded='true']");
      card.replaceWith(fragment);
      if(open) void select(row);
    }
  }

  picker.addEventListener("click", event => {
    const button = event.target.closest("[data-coupon-index]");
    if(!button || !displayed || picker.inert) return;
    const index = Number(button.dataset.couponIndex);
    if(index === displayed.couponIndex) return;
    const direction = Math.sign(displayed.couponIndex - index);
    displayed.couponIndex = index;
    showCard(displayed, { direction });
  });
  picker.addEventListener("wheel", event => {
    if(Math.abs(event.deltaX) >= Math.abs(event.deltaY) || picker.scrollWidth <= picker.clientWidth) return;
    event.preventDefault();
    picker.scrollLeft += event.deltaMode === 1 ? event.deltaY * 18 : event.deltaY;
  }, { passive: false });

  closeButton.addEventListener("click", () => close({ restoreFocus: true }));
  document.addEventListener("keydown", event => {
    if(event.key !== "Escape" || !selection || document.body.classList.contains("custom-dialog-open") ||
       document.querySelector("dialog[open], .custom-dialog-overlay.closing")) return;
    event.preventDefault();
    close({ restoreFocus: true });
  });
  for(const query of [desktop, unfolded, segments]) query.addEventListener("change", syncLayout);
  const observer = new MutationObserver(syncLayout);
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  observer.observe(document.getElementById("userListScreen"), { attributes: true, attributeFilter: ["class"] });

  window.rinaCouponPanel = {
    available,
    select,
    track,
    updateCouponStatus(user, index, cleared){
      if(displayed?.user !== user) return;
      const status = picker.querySelector(`[data-coupon-index="${index}"] .coupon-picker-status`);
      status?.setAttribute("aria-hidden", String(!cleared));
    },
    refresh(user, { added = false } = {}){
      if(selection?.user !== user || displayed?.user !== user || !available()) return;
      selection.couponIndex = user.history.length - 1;
      showCard(selection, { added });
    },
  };
})();
