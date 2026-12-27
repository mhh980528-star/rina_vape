{
  const narrowSearch = matchMedia("(max-width: 600px)");
  const searchHints = [
    ["searchInput", "유저 이름 검색"],
    ["addUserInput", "추가할 유저 이름"],
    ["userListSearchInput", "유저 이름 검색"],
  ].map(([id, shortHint]) => {
    const input = document.getElementById(id);
    return { input, shortHint, fullHint: input.placeholder };
  });

  const updateSearchHints = () => {
    for (const { input, shortHint, fullHint } of searchHints) {
      input.placeholder = narrowSearch.matches ? shortHint : fullHint;
    }
  };

  updateSearchHints();
  narrowSearch.addEventListener("change", updateSearchHints);
}

(() => {
  const mobile = matchMedia("(pointer: coarse), (max-width: 600px) and (any-pointer: coarse)");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const list = document.getElementById("userListScreen");
  const workspace = document.getElementById("wrap");
  const coupons = document.getElementById("userContainer");
  const userCards = document.getElementById("userCardsViewport");
  const couponCards = document.getElementById("couponCardsViewport");
  const hint = document.getElementById("rvBackHint");
  const swipePreview = document.getElementById("rinaSwipePreview");
  const swipePreviewContent = swipePreview.querySelector(".swipe-preview-inner");
  const swipePreviewTitle = swipePreview.querySelector(".swipe-preview-title");
  const footer = workspace.querySelector(".footer-static");
  const previewFooter = footer.cloneNode(true);
  previewFooter.classList.add("swipe-preview-footer");
  swipePreviewContent.append(previewFooter);
  const homePreviewParts = [
    [workspace.querySelector("#mainHeaderBanner"), swipePreviewContent.querySelector(".app-header")],
    [workspace.querySelector(".search-box"), swipePreviewContent.querySelector(".swipe-preview-search")],
    [workspace.querySelector("#mainAddUserArea"), swipePreviewContent.querySelector(".swipe-preview-add")],
    [footer, previewFooter],
  ];
  const pageEasing = "cubic-bezier(.21, .82, .24, 1)";
  const hintDuration = 2400;
  const sideMenu = document.getElementById("cloudSideMenu");
  const mobileHistoryId = crypto.randomUUID();
  const routePaths = { main: "./", list: "users/", coupon: "coupons/" };
  const couponFilters = new Map();
  let active;
  let hintTimer;
  let menuEntry = false;
  let removingMenuEntry = false;
  let removingPopupEntry = false;
  const openDialogs = [];
  let restoringTo;
  let restoreTimer;
  let resumingPage;
  let exiting = false;
  let pageTransition;
  let pageAnimation;
  let pendingPage;
  let pageLoad;
  let exitingDock;
  let historyArmed = false;
  let swipeFrame;
  let swipeMotion;
  let homePreviewViewport;
  let scrollEdge;
  let edgeBounce;
  let lastWheelTime = -Infinity;

  const pageOrder = ["list", "main", "coupon"];
  const showPage = {
    main: () => window.returnToMainUnified(true),
    list: () => openUserListScreen(true),
    coupon: () => window.openMainCouponList(true),
  };

  function routeSurface(screen) {
    return screen === "list" ? list.querySelector(".user-list-inner") : workspace;
  }

  function cardViewport(screen) {
    return screen === "list" ? userCards : couponCards;
  }

  function readScrollEdge(scroller) {
    const range = scroller.scrollHeight - scroller.clientHeight;
    const top = scroller.scrollTop;
    const edge = range <= 2 ? 0 : top <= 1 ? 1 : range - top <= 1 ? -1 : 0;
    return { scroller, top, edge };
  }

  function bounceScrollEdge(scroller, edge) {
    if (!edge || reduceMotion.matches || document.hidden ||
        pageAnimation || pageTransition || swipeMotion || !canNavigateBySwipe() || openMenuButton() ||
        edgeBounce?.playState === "running") return;
    const content = scroller.firstElementChild;
    edgeBounce = content?.animate?.([
      { translate: "0 0", easing: "cubic-bezier(.2,.65,.38,1)" },
      { translate: `0 ${edge * 8}px`, offset: .3, easing: "cubic-bezier(.18,.7,.28,1)" },
      { translate: "0 0" },
    ], { duration: 280 });
  }

  function rememberHomePreviewLayout() {
    // Use the real home bounds so the preview hands off at the same height.
    const boxes = homePreviewParts.map(([element]) => element.getBoundingClientRect());
    const [banner] = boxes;
    if (!banner.height) return;
    for (const [index, [, preview]] of homePreviewParts.entries()) {
      const box = boxes[index];
      preview.toggleAttribute("data-home-part-hidden", !box.height);
      preview.style.setProperty("--rina-home-preview-part-top", `${box.top - banner.top}px`);
      preview.style.setProperty("--rina-home-preview-part-height", `${box.height}px`);
    }
    const bottom = Math.max(...boxes.map(box => box.bottom));
    swipePreviewContent.style.setProperty("--rina-home-preview-top", `${banner.top + window.scrollY}px`);
    swipePreviewContent.style.setProperty("--rina-home-preview-width", `${banner.width}px`);
    swipePreviewContent.style.setProperty("--rina-home-preview-height", `${bottom - banner.top}px`);
    homePreviewViewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
  }

  function clearSwipeDock(dock) {
    if (!dock) return;
    dock.classList.remove("rina-swipe-dock");
    dock.style.removeProperty("--rina-dock-drop");
    dock.style.removeProperty("--rina-dock-opacity");
  }

  function finishDockExit() {
    if (!exitingDock) return;
    const { dock, animation } = exitingDock;
    exitingDock = undefined;
    dock.classList.add("rina-dock-settled");
    animation.cancel();
    clearSwipeDock(dock);
    requestAnimationFrame(() => requestAnimationFrame(() => dock.classList.remove("rina-dock-settled")));
  }

  function clearSwipeMotion() {
    cancelAnimationFrame(swipeFrame);
    swipeFrame = undefined;
    if (!swipeMotion) return;
    for (const animation of swipeMotion.animations) animation.cancel();
    swipeMotion.surface.style.translate = swipeMotion.initialTranslate;
    swipeMotion.surface.classList.remove("rina-swipe-source");
    if (exitingDock?.dock !== swipeMotion.dock) clearSwipeDock(swipeMotion.dock);
    swipeMotion = undefined;
    swipePreview.hidden = true;
    document.documentElement.classList.remove("rina-swipe-dragging");
  }

  function previewSwipe(screen, destination, delta, width) {
    if (reduceMotion.matches || !destination) return;
    if (!swipeMotion) {
      edgeBounce?.cancel();
      pageTransition?.skipTransition();
      pageAnimation?.finish();
      const surface = routeSurface(screen);
      const dock = document.querySelector(screen === "main" ? ".main-userlist-wrapper" : ".rv-context-hamburger");
      swipeMotion = { surface, dock, initialTranslate: surface.style.translate, animations: [] };
      surface.classList.add("rina-swipe-source");
      dock?.classList.add("rina-swipe-dock");
      document.documentElement.classList.add("rina-swipe-dragging");
    }
    if (swipePreview.dataset.destination !== destination) {
      swipePreview.dataset.destination = destination;
      swipePreviewTitle.textContent = { list: "유저 리스트", coupon: "쿠폰 리스트", main: "" }[destination];
    }
    if (destination === "main") {
      swipePreview.toggleAttribute("data-home-layout",
        homePreviewViewport?.width === width && homePreviewViewport.height === window.innerHeight);
    }
    const range = Math.min(width * .34, 160);
    const travel = range * (1 - Math.exp(-Math.abs(delta) / (width * .4)));
    const progress = travel / range;
    const sign = Math.sign(delta);
    swipeMotion.offset = sign * travel;
    swipeMotion.previewOffset = -sign * (range - travel * .85);
    swipeMotion.opacity = .18 + progress * .52;
    swipeMotion.dockDrop = progress * 14;
    swipeMotion.dockOpacity = 1 - progress * .19;
    swipeMotion.surface.style.translate = `${swipeMotion.offset}px 0`;
    swipeMotion.dock?.style.setProperty("--rina-dock-drop", `${swipeMotion.dockDrop}px`);
    swipeMotion.dock?.style.setProperty("--rina-dock-opacity", swipeMotion.dockOpacity);
    const side = sign > 0 ? "left" : "right";
    if (swipePreview.dataset.side !== side) swipePreview.dataset.side = side;
    swipePreviewContent.style.translate = `${swipeMotion.previewOffset}px 0`;
    swipePreviewContent.style.opacity = swipeMotion.opacity;
    if (swipePreview.hidden) swipePreview.hidden = false;
  }

  function retractSwipe() {
    cancelAnimationFrame(swipeFrame);
    swipeFrame = undefined;
    const motion = swipeMotion;
    if (!motion) return;
    if (!motion.surface.animate || reduceMotion.matches) {
      clearSwipeMotion();
      return;
    }
    const timing = { duration: 220, easing: pageEasing, fill: "forwards" };
    motion.animations.push(
      motion.surface.animate([{ translate: `${motion.offset}px 0` }, { translate: "0 0" }], timing),
      swipePreviewContent.animate([
        { opacity: motion.opacity, translate: `${motion.previewOffset}px 0` },
        { opacity: 0, translate: `${motion.previewOffset * 1.25}px 0` },
      ], timing),
    );
    if (motion.dock) {
      motion.animations.push(motion.dock.animate([
        { opacity: motion.dockOpacity, transform: `translateY(${motion.dockDrop}px)` },
        { opacity: 1, transform: "translateY(0)" },
      ], timing));
    }
    void Promise.allSettled(motion.animations.map(animation => animation.finished)).then(() => {
      if (swipeMotion === motion) clearSwipeMotion();
    });
  }

  function cancelPageTransition(keepSwipe = false) {
    finishCouponFold();
    edgeBounce?.cancel();
    pageLoad?.abort();
    pageTransition?.skipTransition();
    pageAnimation?.cancel();
    finishDockExit();
    pageTransition = pageAnimation = pendingPage = undefined;
    document.documentElement.classList.remove("rina-route-moving", "rina-route-entering");
    if (!keepSwipe) clearSwipeMotion();
  }

  function transitionPage(destination, apply, { animate = true, swipe = false, gesture } = {}) {
    cancelPageTransition(Boolean(gesture));
    pageLoad = new AbortController();
    const signal = pageLoad.signal;
    const root = document.documentElement;
    const source = readRoute().screen;
    if (source === "main" && destination !== "main") rememberHomePreviewLayout();
    const direction = Math.sign(pageOrder.indexOf(destination) - pageOrder.indexOf(source));
    const moving = animate && direction !== 0 && !reduceMotion.matches && !document.hidden;
    const distance = Math.min(root.clientWidth * .24, 138);
    const enterOffset = gesture?.previewOffset ?? direction * distance;
    const exitOffset = -direction * Math.max(28, distance - Math.abs(gesture?.offset ?? 0));
    let load;

    function commit() {
      if (signal.aborted) return;
      pendingPage = undefined;
      clearSwipeMotion();
      if (root.classList.contains("rina-route-moving")) root.classList.add("rina-route-entering");
      document.body.classList.toggle("swipe-navigation", swipe && moving);
      load = apply();
      scrollEdge = undefined;
    }

    function finish() {
      if (signal.aborted) return;
      pageTransition = pageAnimation = pendingPage = undefined;
      root.classList.remove("rina-route-moving", "rina-route-entering");
      finishDockExit();
      document.body.classList.remove("swipe-navigation");
      if (load) afterPagePaint(() => { if (!signal.aborted) load(signal); });
    }

    if (!moving) {
      commit();
      finish();
      return;
    }

    pendingPage = destination;
    // Keep touch release on the live layers instead of recapturing the viewport.
    if (swipe || mobile.matches || !document.startViewTransition) {
      const outgoing = routeSurface(source);
      const exitTime = gesture ? 95 : 130;
      const enterTime = gesture ? 255 : 320;
      const incomingOffset = gesture ? enterOffset * .72 : enterOffset;
      const incomingOpacity = gesture ? .6 : .42;
      const incoming = () => {
        if (signal.aborted) return;
        commit();
        pageAnimation = routeSurface(destination).animate?.(
          [{ opacity: incomingOpacity, translate: `${incomingOffset}px 0` }, { opacity: 1, translate: "0 0" }],
          { duration: enterTime, easing: pageEasing },
        );
        if (pageAnimation) void pageAnimation.finished.then(finish, finish);
        else finish();
      };
      const startOffset = gesture?.offset ?? 0;
      const timing = { duration: exitTime, easing: pageEasing, fill: "forwards" };
      pageAnimation = outgoing.animate?.([
        { opacity: 1, translate: `${startOffset}px 0` },
        { opacity: .22, translate: `${startOffset + exitOffset * .66}px 0` },
      ], timing);
      if (gesture && swipePreviewContent.animate) {
        gesture.animations.push(swipePreviewContent.animate([
          { opacity: gesture.opacity, translate: `${enterOffset}px 0` },
          { opacity: incomingOpacity, translate: `${incomingOffset}px 0` },
        ], timing));
      }
      const dock = gesture?.dock;
      if (dock?.animate) {
        const animation = dock.animate([
          { opacity: gesture.dockOpacity, transform: `translateY(${gesture.dockDrop}px)` },
          { opacity: 0, transform: "translateY(27px) scale(.96)" },
        ], { duration: exitTime + enterTime, easing: pageEasing, fill: "forwards" });
        exitingDock = { dock, animation };
      }
      if (pageAnimation) {
        const leaving = pageAnimation;
        void leaving.finished.then(() => {
          leaving.cancel();
          incoming();
        }, finish);
      } else incoming();
      return;
    }

    root.style.setProperty("--rina-page-enter", `${enterOffset}px`);
    root.style.setProperty("--rina-page-exit", `${exitOffset}px`);
    root.classList.add("rina-route-moving");
    pageTransition = document.startViewTransition(commit);
    void pageTransition.ready.catch(() => {});
    void pageTransition.finished.then(finish, finish);
  }

  window.navigateRinaPage = (destination, options) => {
    if (pendingPage === destination || exiting || !Object.hasOwn(showPage, destination) ||
        document.body.matches(".cloud-locked, .customer-access-denied")) return;
    const customerName = options?.customerName;
    const apply = destination === "coupon" && customerName
      ? () => window.openMainCouponList(true, customerName, true)
      : showPage[destination];
    transitionPage(destination, apply, options);
  };

  function readRoute() {
    if (list.classList.contains("active")) return { screen: "list" };
    if (document.body.classList.contains("coupon-view-active")) {
      return { screen: "coupon" };
    }
    return { screen: "main" };
  }

  for (const [id, screen] of [["userListHeaderBanner", "list"], ["mainHeaderBanner", "coupon"]]) {
    const button = document.querySelector(`#${id} .banner-home-button`);
    let touchPress;

    function activate() {
      if (readRoute().screen !== screen || pendingPage === "main" ||
          exiting || sideMenu.open || topPopup()?.matches(":not(.closing, .is-closing)") ||
          document.body.matches(".cloud-locked, .customer-access-denied")) return;
      transitionPage("main", showPage.main);
    }

    button.addEventListener("click", activate);
    button.addEventListener("pointerdown", event => {
      if (event.pointerType === "touch" && event.isPrimary) {
        touchPress = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    });
    button.addEventListener("pointerup", event => {
      if (touchPress?.id !== event.pointerId) return;
      const tap = Math.hypot(event.clientX - touchPress.x, event.clientY - touchPress.y) < 15;
      touchPress = undefined;
      if (tap) activate();
    });
    button.addEventListener("pointercancel", () => { touchPress = undefined; });
  }

  function rememberCouponFilter(route) {
    if (route.screen === "coupon" && currentFilter) {
      couponFilters.set(route.index, currentFilter);
    } else {
      couponFilters.delete(route.index);
    }
  }

  document.addEventListener("rina:workspace-locked", () => {
    cancelPageTransition();
    document.body.classList.remove("swipe-navigation");
    couponFilters.clear();
    currentFilter = "";
    document.getElementById("searchInput").value = "";
    document.getElementById("userListSearchInput").value = "";
  });

  function routeUrl(route) {
    const url = new URL(routePaths[route.screen], document.baseURI);
    url.search = location.search;
    url.hash = location.hash;
    return url;
  }

  function writeRoute(route, index, method = "pushState") {
    for (const savedIndex of couponFilters.keys()) {
      if (savedIndex > index) couponFilters.delete(savedIndex);
    }
    active = { screen: route.screen, index };
    rememberCouponFilter(active);
    history[method]({
      ...history.state, rinaMobile: active, rinaMobileDocument: mobileHistoryId, rinaInitialEntry: false,
    }, "", routeUrl(active));
  }

  function resumePageEntry(route, restore = false) {
    // A new push in popstate can make the preceding app entries skippable on native Back.
    // Traverse back to the existing page entry and replace its route instead.
    resumingPage = { route, restore };
    history.forward();
  }

  function closeHint() {
    clearTimeout(hintTimer);
    hintTimer = undefined;
    hint.classList.remove("is-visible");
  }

  function trackRoute() {
    if (!active || exiting || resumingPage || menuEntry || history.state?.rinaPopupEntry || removingPopupEntry ||
        document.body.classList.contains("cloud-locked")) return;
    const route = readRoute();
    if (restoringTo) {
      if (route.screen === restoringTo.screen) {
        clearTimeout(restoreTimer);
        restoringTo = undefined;
      }
      return;
    }
    if (route.screen === active.screen) {
      rememberCouponFilter(active);
      return;
    }
    closeHint();
    // Only the current screen occupies the app's page entry.
    if (active.index === 0) resumePageEntry(route);
    else writeRoute(route, 1, "replaceState");
  }

  function restoreRoute(route, animate = true) {
    if (document.body.classList.contains("cloud-locked")) return;
    const filter = couponFilters.get(route.index) || "";
    if (!pendingPage && readRoute().screen === route.screen &&
        (route.screen !== "coupon" || currentFilter === filter)) return;
    clearTimeout(restoreTimer);
    restoringTo = route;
    restoreTimer = setTimeout(() => { restoringTo = undefined; }, 900);
    const apply = route.screen === "coupon" && filter
      ? () => window.openMainCouponList(true, filter)
      : showPage[route.screen];
    transitionPage(route.screen, apply, { animate });
  }

  async function prepareExitBoundary(route, initialEntry) {
    exiting = true;
    const saved = !window.rinaCloud || await window.rinaCloud.flush().catch(() => false);
    exiting = false;
    if (!saved || topPopup() || openMenuButton()) {
      resumePageEntry(readRoute());
      return;
    }
    active = route;
    // Return to the original entry so the next Back belongs to the browser or OS.
    if (initialEntry) showExitHint();
    else history.back();
  }

  function showExitHint() {
    hint.textContent = "종료하려면 다시 누르세요.";
    hint.classList.add("is-visible");
    hintTimer = setTimeout(() => {
      closeHint();
      if (active.index === 0) resumePageEntry(readRoute());
    }, hintDuration);
  }

  function initializeHistory() {
    const main = { screen: "main" };
    // Installed browsers can restore the last URL when starting a new app document.
    const screen = document.documentElement.classList.contains("installed-launch")
      ? main.screen
      : document.body.dataset.entryScreen;
    // A reload creates a new document. Give it its own same-document back entry.
    history.replaceState({
      ...history.state,
      rinaMenuEntry: false,
      rinaPopupEntry: false,
      rinaMobile: { ...main, index: 0 },
      rinaMobileDocument: mobileHistoryId,
      rinaInitialEntry: true,
    }, "", routeUrl(main));
    writeRoute({ screen }, 1);
  }

  function armBrowserBack() {
    if (exiting || resumingPage || !active || !navigator.userActivation?.hasBeenActive ||
        history.state?.rinaPopupEntry || history.state?.rinaMenuEntry) return;
    if (active.index === 0) {
      closeHint();
      writeRoute(readRoute(), 1);
      return;
    }
    if (historyArmed) return;
    // Chromium can skip entries created before the page receives a gesture.
    // Make the current entry the boundary and add a new entry after activation.
    historyArmed = true;
    const main = { screen: "main" };
    history.replaceState({
      ...history.state,
      rinaMobile: { ...main, index: 0 },
      rinaInitialEntry: false,
    }, "");
    writeRoute(active, 1);
  }

  initializeHistory();
  document.addEventListener("rina:workspace-ready", () => {
    if (readRoute().screen === "main") rememberHomePreviewLayout();
    if (document.body.classList.contains("customer-access-denied")) {
      active = { screen: "main", index: active.index };
      history.replaceState({ ...history.state, rinaMobile: active }, "", routeUrl(active));
    }
    restoreRoute(active, false);
  });
  window.addEventListener("pointerup", armBrowserBack, true);
  window.addEventListener("click", armBrowserBack, true);
  window.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") armBrowserBack();
  }, true);

  function openMenuButton() {
    return sideMenu.open
      ? document.getElementById("cloudMenuClose")
      : document.querySelector(".rv-context-hamburger.open #rvMenuToggle");
  }

  function syncMenuEntry() {
    if (!menuEntry || removingMenuEntry || removingPopupEntry || topPopup() || openMenuButton() ||
        history.state?.rinaPopupEntry || !history.state?.rinaMenuEntry) return;
    removingMenuEntry = true;
    history.back();
  }

  const menuObserver = new MutationObserver(() => {
    if (sideMenu.open) {
      pageTransition?.skipTransition();
      swipe = undefined;
      clearSwipeMotion();
    }
    syncMenuEntry();
  });
  menuObserver.observe(sideMenu, { attributes: true, attributeFilter: ["open"] });

  sideMenu.addEventListener("cancel", closeHint);
  document.addEventListener("click", event => {
    const toggle = event.target.closest("#cloudMenuToggle, #rvMenuToggle");
    if (!toggle || !active || exiting) return;
    closeHint();
    if (openMenuButton() || menuEntry) return;
    // Add this entry during the opening tap so the browser can traverse it on Back.
    if (toggle.id === "rvMenuToggle") {
      menuObserver.observe(toggle, { attributes: true, attributeFilter: ["aria-expanded"] });
    }
    history.pushState({ ...history.state, rinaMenuEntry: true }, "");
    menuEntry = true;
  }, true);

  function topPopup() {
    return openDialogs.at(-1) || document.querySelector(".custom-dialog-overlay:is(.show, .closing)");
  }

  function pushPopupEntry() {
    closeHint();
    if (active.index === 0) {
      resumePageEntry(readRoute());
      return;
    }
    history.pushState({ ...history.state, rinaPopupEntry: true }, "");
  }

  function syncPopupEntry() {
    if (exiting || resumingPage || removingMenuEntry || removingPopupEntry) return;
    const popup = topPopup();
    if (popup && !history.state?.rinaPopupEntry) {
      pushPopupEntry();
    } else if (!popup && history.state?.rinaPopupEntry) {
      removingPopupEntry = true;
      history.back();
    }
  }

  // Dialogs enter the browser's top layer in opening order, independently of DOM order.
  const dialogObserver = new MutationObserver(records => {
    for (const { target } of records) {
      const index = openDialogs.indexOf(target);
      if (index !== -1) openDialogs.splice(index, 1);
      if (target.open) {
        pageTransition?.skipTransition();
        swipe = undefined;
        clearSwipeMotion();
        openDialogs.push(target);
      }
    }
    syncPopupEntry();
  });
  for (const dialog of document.querySelectorAll("dialog")) {
    if (dialog !== sideMenu) dialogObserver.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  }
  new MutationObserver(syncPopupEntry).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  function dismissTopPopup(popup) {
    if (popup.classList.contains("is-closing") || popup.classList.contains("closing")) return;
    if (!(popup instanceof HTMLDialogElement)) {
      popup.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
      return;
    }
    if (popup.id === "cloudPermissions" && !document.getElementById("cloudPermissionsRoleMenu").inert) {
      const roleToggle = document.getElementById("cloudPermissionsRole");
      roleToggle.click();
      roleToggle.focus({ preventScroll: true });
      return;
    }
    if (popup.id === "cloudProgress") {
      // Use the existing import pause and confirmation flow for a running import.
      const stop = document.getElementById("cloudImportStop");
      if (!stop.hidden) stop.click();
      return;
    }
    if (popup.dispatchEvent(new Event("cancel", { cancelable: true }))) popup.close();
  }

  let swipe;

  function swipeDestination(screen, delta) {
    if (delta === 0) return;
    return pageOrder[pageOrder.indexOf(screen) - Math.sign(delta)];
  }

  function paintSwipeFrame() {
    swipeFrame = undefined;
    if (!swipe) return;
    const { screen, width, delta } = swipe;
    const destination = swipeDestination(screen, delta);
    if (destination) previewSwipe(screen, destination, delta, width);
    else clearSwipeMotion();
  }

  function canNavigateBySwipe() {
    return !exiting && !restoringTo && !pendingPage && !sideMenu.open && !topPopup() &&
      !document.body.matches(".cloud-locked, .customer-access-denied");
  }

  window.addEventListener("scroll", event => {
    if (reduceMotion.matches) return;
    const screen = readRoute().screen;
    if (screen === "main" || event.target !== cardViewport(screen)) return;
    const previous = scrollEdge;
    scrollEdge = readScrollEdge(event.target);
    if (previous?.scroller !== event.target || previous.edge === scrollEdge.edge) return;
    if (previous.edge) edgeBounce?.cancel();
    // A list shrinking can clamp to the bottom while moving in the opposite direction.
    if (scrollEdge.edge * (scrollEdge.top - previous.top) < 0) {
      bounceScrollEdge(event.target, scrollEdge.edge);
    }
  }, { capture: true, passive: true });

  document.addEventListener("wheel", event => {
    if (reduceMotion.matches || event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        event.target.closest("input, textarea, select, [contenteditable]")) return;
    const screen = readRoute().screen;
    const scroller = cardViewport(screen);
    if (screen === "main" || !scroller.contains(event.target)) return;
    const gap = event.timeStamp - lastWheelTime;
    lastWheelTime = event.timeStamp;
    if (gap < 200) return;
    scrollEdge = readScrollEdge(scroller);
    if (scrollEdge.edge === -Math.sign(event.deltaY)) bounceScrollEdge(scroller, scrollEdge.edge);
  }, { passive: true });

  document.addEventListener("touchstart", event => {
    swipe = undefined;
    if (!pendingPage) clearSwipeMotion();
    if (event.touches.length !== 1 || !canNavigateBySwipe() ||
        event.target.closest("input, textarea, select, [contenteditable], #couponDetailPane, .rv-context-hamburger, .main-userlist-wrapper")) return;
    const control = event.target.closest("button, a");
    const canSwipe = !event.target.closest("#initialFilterWrap") &&
      (!control || control.matches(".banner-home-button, .user-list-group-header"));
    const screen = readRoute().screen;
    if (!canSwipe && (screen === "main" || !routeSurface(screen).contains(event.target))) return;
    const { clientX, clientY, identifier } = event.touches[0];
    const width = document.documentElement.clientWidth;
    // Leave system Back gestures at either screen edge available.
    if (clientX < 24 || clientX > width - 24) return;
    const viewport = screen !== "main" && cardViewport(screen);
    const scroller = viewport && viewport.contains(event.target) ? viewport : null;
    if (scroller) scrollEdge = readScrollEdge(scroller);
    swipe = { x: clientX, y: clientY, width, identifier, screen, scroller, canSwipe, time: event.timeStamp };
  }, { passive: true });

  document.addEventListener("touchmove", event => {
    if (!swipe) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.identifier !== swipe.identifier) {
      swipe = undefined;
      retractSwipe();
      return;
    }
    const delta = touch.clientX - swipe.x;
    const dx = Math.abs(delta);
    const dy = Math.abs(touch.clientY - swipe.y);
    if (!swipe.horizontal && dy > 12 && dy > dx * 1.12) {
      if (swipe.scroller) {
        const { edge } = readScrollEdge(swipe.scroller);
        if (edge === Math.sign(touch.clientY - swipe.y)) bounceScrollEdge(swipe.scroller, edge);
      }
      swipe = undefined;
    } else if (dx > 10 && dx > dy * 1.15) {
      if (swipe.canSwipe) swipe.horizontal = true;
      else swipe = undefined;
    }
    if (!swipe?.horizontal) return;
    swipe.delta = delta;
    swipeFrame ??= requestAnimationFrame(paintSwipeFrame);
  }, { passive: true });
  document.addEventListener("touchcancel", () => {
    if (!swipe) return;
    swipe = undefined;
    retractSwipe();
  }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    edgeBounce?.cancel();
    swipe = undefined;
    clearSwipeMotion();
  });

  document.addEventListener("touchend", event => {
    const start = swipe;
    swipe = undefined;
    if (!start?.canSwipe) return;
    cancelAnimationFrame(swipeFrame);
    swipeFrame = undefined;
    if (!canNavigateBySwipe() || readRoute().screen !== start.screen) {
      retractSwipe();
      return;
    }
    const touch = [...event.changedTouches].find(item => item.identifier === start.identifier);
    if (!touch) {
      retractSwipe();
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const minDistance = event.timeStamp - start.time <= 240 ? 26 : 34;
    const destination = swipeDestination(start.screen, dx);
    if (!destination || Math.abs(dx) < minDistance || Math.abs(dx) < Math.abs(dy) * 1.18) {
      if (start.horizontal && Math.abs(dx) >= 18 && event.cancelable) event.preventDefault();
      retractSwipe();
      return;
    }
    if (event.cancelable) event.preventDefault();
    armBrowserBack();
    openMenuButton()?.click();
    previewSwipe(start.screen, destination, dx, start.width);
    window.navigateRinaPage(destination, { swipe: true, gesture: swipeMotion });
  }, { passive: false });

  const observer = new MutationObserver(trackRoute);
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  observer.observe(list, { attributes: true, attributeFilter: ["class"] });
  observer.observe(coupons, { childList: true });

  window.addEventListener("popstate", event => {
    const savedRoute = event.state?.rinaMobile;
    const next = savedRoute && { screen: savedRoute.screen, index: savedRoute.index };
    if (savedRoute && Object.hasOwn(savedRoute, "filter")) {
      history.replaceState({ ...event.state, rinaMobile: next }, "");
    }
    if (!next || event.state.rinaMobileDocument !== mobileHistoryId ||
        !active || exiting) return;
    if (swipe) {
      swipe = undefined;
      clearSwipeMotion();
    }
    if (resumingPage) {
      // The first user gesture can add a second boundary before the page entry.
      if (next.index === 0) {
        history.forward();
        return;
      }
      const { route, restore } = resumingPage;
      resumingPage = undefined;
      writeRoute(route, 1, "replaceState");
      if (restore) restoreRoute(active);
      syncPopupEntry();
      trackRoute();
      return;
    }
    if (removingPopupEntry) {
      removingPopupEntry = false;
      syncPopupEntry();
      syncMenuEntry();
      trackRoute();
      return;
    }

    const popup = topPopup();
    if (popup && !removingMenuEntry) {
      if (!event.state.rinaPopupEntry) {
        if (next.index !== active.index) writeRoute(active, active.index);
        if (menuEntry && openMenuButton() && !history.state.rinaMenuEntry) {
          history.pushState({ ...history.state, rinaMenuEntry: true }, "");
        }
        pushPopupEntry();
        dismissTopPopup(popup);
      }
      return;
    }
    if (event.state.rinaPopupEntry) {
      const { rinaPopupEntry, ...routeState } = history.state;
      history.replaceState(routeState, "");
    }
    if (menuEntry && !event.state.rinaMenuEntry) {
      const wasRemoving = removingMenuEntry;
      menuEntry = removingMenuEntry = false;
      closeHint();
      if (next.index < active.index) writeRoute(active, active.index);
      if (!wasRemoving) openMenuButton()?.click();
      syncPopupEntry();
      trackRoute();
      return;
    }
    if (event.state.rinaMenuEntry) {
      const { rinaMenuEntry, ...routeState } = history.state;
      history.replaceState(routeState, "");
    }
    if (next.index === 0 && active.index === 0) {
      if (event.state.rinaInitialEntry && hintTimer === undefined) showExitHint();
      return;
    }
    if (next.index >= active.index) {
      active = next;
      closeHint();
      restoreRoute(next);
      return;
    }

    const menuClose = openMenuButton();
    if (menuClose) {
      writeRoute(active, active.index);
      closeHint();
      menuClose.click();
      return;
    }

    if (next.index === 0) {
      if (active.screen !== "main" || (pendingPage ?? readRoute().screen) !== "main") {
        closeHint();
        resumePageEntry({ screen: "main" }, true);
        return;
      }
      void prepareExitBoundary(next, event.state.rinaInitialEntry);
      return;
    }

    active = next;
    closeHint();
    restoreRoute(next);
  });
})();
