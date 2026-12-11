/* ======================
   유저 목록 화면
====================== */

let userPaginationObserver;
let routeStackObserver;
const USER_LIST_GROUPS_PER_PAGE = 5;
const userListNameOrder = new Intl.Collator("ko-KR");
const unopenedUserGroups = new WeakMap();

function updateUserListScrollIndicator(){
  const screen = document.getElementById("userListScreen");
  const rail = document.getElementById("userListScrollIndicator");
  const viewport = screen.clientHeight;
  const contentHeight = screen.scrollHeight;
  const scrollRange = contentHeight - viewport;
  const keepScrollbar = screen.classList.contains("keep-list-scrollbar");
  rail.hidden = !viewport || screen.offsetWidth !== screen.clientWidth || (scrollRange <= 1 && !keepScrollbar);
  if(rail.hidden) return;
  const fraction = Math.min(1, viewport / contentHeight);
  const position = scrollRange > 0 ? Math.min(1, Math.max(0, screen.scrollTop / scrollRange)) : 0;
  rail.style.setProperty("--scroll-thumb-size", `${fraction * 100}%`);
  rail.style.setProperty("--scroll-thumb-top", `${position * (1 - fraction) * 100}%`);
}

function updateUserListScrollbar(){
  const screen = document.getElementById("userListScreen");
  if(!screen.classList.contains("active")) return;
  const list = document.getElementById("userListGroups");
  const inner = screen.querySelector(".user-list-inner");
  const cards = [...list.querySelectorAll(".user-list-group-card")];
  if(!screen.classList.contains("has-user-pagination") || !cards.length){
    screen.classList.remove("keep-list-scrollbar");
    updateUserListScrollIndicator();
    return;
  }

  // Reserve the scrollbar for shorter pages whenever a full page needs it.
  const collapsedHeight = Math.max(...cards.map(card =>
    card.offsetHeight - card.querySelector(".user-list-group-body").offsetHeight
  ));
  const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
  const extraRows = Math.max(0, USER_LIST_GROUPS_PER_PAGE - cards.length);
  const paddingTop = parseFloat(getComputedStyle(screen).paddingTop) || 0;
  const requiredHeight = inner.offsetHeight + paddingTop + 32 + extraRows * (collapsedHeight + gap);
  screen.classList.toggle("keep-list-scrollbar", requiredHeight > screen.clientHeight + 1);
  updateUserListScrollIndicator();
}

document.addEventListener("DOMContentLoaded", ()=>{
  const screen = document.getElementById("userListScreen");
  const observer = new ResizeObserver(updateUserListScrollbar);
  observer.observe(screen);
  observer.observe(screen.querySelector(".user-list-inner"));
  let scrollFrame;
  screen.addEventListener("scroll", () => {
    scrollFrame ??= requestAnimationFrame(() => {
      scrollFrame = undefined;
      updateUserListScrollIndicator();
    });
  }, { passive: true });
});

function hideUserPagination(dock, groupsWrap, screen){
  const floating = dock.classList.contains("is-visible");
  const floatingNav = dock.firstElementChild;
  dock.classList.remove("is-visible");
  dock.inert = true;
  if(!floatingNav) return;

  const exit = dock.getAnimations();
  if(floating || exit.length){
    // Keep the outgoing glass surface mounted until its opacity and motion finish.
    Promise.allSettled(exit.map(animation => animation.finished)).then(() => {
      if(dock.firstElementChild === floatingNav && !dock.classList.contains("is-visible")) floatingNav.remove();
    });
    return;
  }

  floatingNav.remove();
  const inlineNav = groupsWrap.querySelector("nav.cloud-pagination");
  if(!inlineNav || !screen.classList.contains("active") ||
     matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const rect = inlineNav.getBoundingClientRect();
  const viewport = screen.getBoundingClientRect();
  if(rect.height === 0 || rect.top < viewport.top || rect.bottom > viewport.bottom) return;

  // The filtered list may change height immediately. Let the old bar leave from its current position.
  inlineNav.inert = true;
  inlineNav.style.cssText = `position:fixed; top:${rect.top}px; left:${rect.left}px; width:${rect.width}px; z-index:5; margin:0;`;
  screen.appendChild(inlineNav);
  inlineNav.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(8px) scale(.96)" }],
    { duration: 220, easing: "ease-out", fill: "forwards" }).finished.then(
      () => inlineNav.remove(), () => inlineNav.remove()
    );
}

function renderUserListGroups(keyword="", forceOpenBySearch=false, page=0, animate=true, scrollTop=null){
  const screen = document.getElementById("userListScreen");
  const groupsWrap = document.getElementById("userListGroups");
  const paging = scrollTop !== null;
  groupsWrap.classList.toggle("route-entry", !animate || paging);
  groupsWrap.style.minBlockSize = "";
  const dock = document.getElementById("userPaginationDock");
  userPaginationObserver?.disconnect();
  const wasFloating = dock.classList.contains("is-visible");
  screen.classList.remove("has-user-pagination");
  groupsWrap.dataset.page = "0";

  const q = (keyword || "").trim();
  const allNames = Object.keys(db);
  refreshUserListEditButton();
  const match = createUserListSearchMatcher(q);
  const filterInitial = userListInitialFilter && userListInitialFilter !== "all";
  const names = allNames.filter(name=>
    (!filterInitial || getInitialConsonant(name) === userListInitialFilter) && match(name)
  ).sort(userListNameOrder.compare);

  if(names.length === 0){
    hideUserPagination(dock, groupsWrap, screen);
    const message = allNames.length ? "검색 결과가 없습니다." : "등록된 유저가 없습니다.";
    const empty = document.createElement("div");
    empty.className = "user-list-empty rina-empty-entering";
    empty.textContent = message;
    groupsWrap.replaceChildren(empty);
    updateUserListScrollbar();
    return;
  }

  const groups = new Map();
  for(const name of names){
    const [surname] = name;
    if(!groups.has(surname)) groups.set(surname, []);
    groups.get(surname).push(name);
  }

  const paginate = filterInitial;
  const groupsPerPage = USER_LIST_GROUPS_PER_PAGE;
  const surnames = [...groups.keys()].sort(userListNameOrder.compare);
  const slices = paginate ? Math.ceil(surnames.length / groupsPerPage) : 1;
  if(slices === 1) hideUserPagination(dock, groupsWrap, screen);
  groupsWrap.replaceChildren();
  page = Math.max(0, Math.min(page, slices - 1));
  const visibleSurnames = paginate ? surnames.slice(page * groupsPerPage, (page + 1) * groupsPerPage) : surnames;
  groupsWrap.dataset.page = page;
  let inlineNav;
  if(slices > 1){
    function createPagination(label){
      const nav = document.createElement("nav");
      nav.className = "cloud-pagination";
      nav.setAttribute("aria-label", label);
      nav.tabIndex = -1;

      const indicator = document.createElement("span");
      indicator.className = "cloud-pagination-count";
      indicator.textContent = `${page + 1} / ${slices}`;
      indicator.setAttribute("aria-label", `전체 ${slices}페이지 중 ${page + 1}페이지`);

      function createPageButton(direction, name){
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.direction = direction;
        button.disabled = direction < 0 ? page === 0 : page === slices - 1;
        const icon = document.createElement("span");
        icon.className = "cloud-pagination-arrow";
        icon.setAttribute("aria-hidden", "true");
        button.setAttribute("aria-label", name);
        button.appendChild(icon);
        button.onclick = () => {
          const fromDock = dock.contains(button);
          const restoreFocus = fromDock || button.matches(":focus-visible");
          renderUserListGroups(keyword, forceOpenBySearch, page + direction, true, screen.scrollTop);
          if(!restoreFocus) return;
          const nextNav = fromDock ? dock.querySelector("nav") : groupsWrap.querySelector("nav");
          const nextButton = nextNav?.querySelector(`[data-direction="${direction}"]:enabled`);
          (nextButton || nextNav)?.focus({ preventScroll:true });
        };
        return button;
      }
      nav.append(createPageButton(-1, "이전"), indicator, createPageButton(1, "다음"));
      return nav;
    }

    inlineNav = createPagination("유저 리스트 페이지 이동");
    dock.replaceChildren(createPagination("플로팅 유저 리스트 페이지 이동"));
    screen.classList.add("has-user-pagination");
    dock.classList.toggle("is-visible", wasFloating);
    dock.inert = !wasFloating;
    userPaginationObserver = new IntersectionObserver(([entry])=>{
      if(!inlineNav.isConnected) return;
      const visible = entry.intersectionRatio >= .99;
      const focused = document.activeElement;
      if(visible && dock.contains(focused)){
        const direction = focused.dataset.direction;
        const matchingButton = inlineNav.querySelector(`[data-direction="${direction}"]:enabled`);
        (matchingButton || inlineNav).focus({preventScroll:true});
      }
      dock.classList.toggle("is-visible", !visible);
      dock.inert = visible;
      if(!visible && inlineNav.contains(focused)){
        const floatingNav = dock.querySelector("nav");
        const direction = focused.dataset.direction;
        const matchingButton = floatingNav.querySelector(`[data-direction="${direction}"]:enabled`);
        (matchingButton || floatingNav).focus({preventScroll:true});
      }
    }, {root:screen, threshold:[0, .99, 1]});
  }

  const rows = document.createDocumentFragment();
  const initiallyOpen = userListEditMode || (forceOpenBySearch && !!q);
  visibleSurnames.forEach((surname, index)=>{
    const users = groups.get(surname);

    const groupEl = document.createElement("div");
    groupEl.className = "user-list-group";

    const card = document.createElement("div");
    card.className = "user-list-group-card";

    const header = document.createElement("button");
    header.type = "button";
    header.className = "user-list-group-header";
    header.setAttribute("aria-expanded", String(initiallyOpen));

    const badge = document.createElement("span");
    badge.className = "user-list-surname-badge";
    badge.textContent = surname;

    const arrow = document.createElement("span");
    arrow.className = "user-list-toggle-arrow";
    arrow.textContent = "▶";

    const count = document.createElement("span");
    count.className = "user-list-group-count";
    count.textContent = `${users.length}명`;
    arrow.setAttribute("aria-hidden", "true");

    header.append(badge, count, arrow);

    const body = document.createElement("div");
    body.className = "user-list-group-body";
    body.id = `user-list-group-body-${index}`;
    header.setAttribute("aria-controls", body.id);
    body.inert = !initiallyOpen;
    arrow.classList.toggle("arrow-open", initiallyOpen);

    if(initiallyOpen){
      renderUserListNames(body, users);
    }else{
      unopenedUserGroups.set(card, users);
    }
    card.appendChild(header);
    card.appendChild(body);
    groupEl.appendChild(card);
    groupEl.style.animationDelay = q ? "0s" : `${Math.min(index, 4) * .035}s`;
    rows.appendChild(groupEl);

    card.dataset.open = String(initiallyOpen);
    card.classList.add(initiallyOpen ? "is-open" : "is-closed");
    body.classList.add(initiallyOpen ? "body-open" : "body-closed");
    body.style.maxHeight = initiallyOpen ? "none" : "0px";

    body.addEventListener("transitionend", event=>{
      if(event.target === body && event.propertyName === "max-height" && card.dataset.open === "true"){
        body.style.maxHeight = body.scrollHeight + "px";
      }
    });

    card.onclick = (e)=>{
      if(e.target.closest(".user-list-name-row")) return;
      const isOpen = card.dataset.open === "true";
      setUserListGroupOpen(card, !isOpen);
    };
  });
  if(!animate || paging) stageRouteStack(rows);
  if(inlineNav) rows.appendChild(inlineNav);
  groupsWrap.appendChild(rows);
  if(inlineNav) userPaginationObserver.observe(inlineNav);
  updateUserListScrollbar();
  if(paging){
    // A shorter page still needs enough room to keep the current viewport in place.
    const missingHeight = Math.ceil(scrollTop + screen.clientHeight - screen.scrollHeight);
    if(missingHeight > 0) groupsWrap.style.minBlockSize = `${groupsWrap.offsetHeight + missingHeight}px`;
    screen.scrollTop = scrollTop;
  }
}

function renderUserListNames(body, users){
  const ul = document.createElement("ul");
  ul.className = "user-list-names";

  users.forEach(u=>{
    const li = document.createElement("li");
    li.className = "user-list-name-row";

    const nameBtn = document.createElement("button");
    nameBtn.type = "button";
    nameBtn.className = "user-list-name-btn";
    nameBtn.textContent = u;
    nameBtn.onclick = (e)=>{
      e.stopPropagation();
      if(userListEditMode) return;
      window.navigateRinaPage("coupon", { customerName: getUserNameFromRow(li) });
    };
    li.appendChild(nameBtn);
    const day = window.rinaCloud?.dateFor(db[u]);
    if(day){
      const created = document.createElement("time");
      created.className = "user-list-first-coupon-date";
      created.dateTime = day;
      created.textContent = day.slice(2).replaceAll("-", ". ") + ".";
      created.setAttribute("aria-label", "쿠폰 최초 생성일 " + created.textContent);
      li.appendChild(created);
    }

    if(userListEditMode) addEditActionsToUserRow(li);
    ul.appendChild(li);
  });
  body.appendChild(ul);
}

function refreshUserListEditButton(){
  const hasUsers = Object.keys(db).length > 0 &&
    (window.rinaCloud?.canEditCustomers() || window.rinaCloud?.canDeleteCustomers());
  if(!hasUsers) userListEditMode = false;
  for(const id of ["userListEditBtn", "rvMenuEdit"]){
    const editBtn = document.getElementById(id);
    if(!editBtn) continue;
    editBtn.hidden = !hasUsers;
    editBtn.disabled = !hasUsers;
    editBtn.textContent = userListEditMode ? "편집 종료" : "유저 편집";
    editBtn.classList.toggle("active", userListEditMode);
    editBtn.setAttribute("aria-pressed", String(userListEditMode));
  }
}

function getUserNameFromRow(row){
  const nameBtn = row ? row.querySelector(".user-list-name-btn") : null;
  return nameBtn ? nameBtn.textContent : "";
}

function setUserListGroupOpen(card, isOpen){
  if(!card) return;
  const body = card.querySelector(".user-list-group-body");
  const arrow = card.querySelector(".user-list-toggle-arrow");
  if(!body) return;

  card.dataset.open = isOpen ? "true" : "false";
  card.querySelector(".user-list-group-header").setAttribute("aria-expanded", String(isOpen));
  body.inert = !isOpen;
  card.classList.toggle("is-open", isOpen);
  card.classList.toggle("is-closed", !isOpen);
  if(arrow) arrow.classList.toggle("arrow-open", isOpen);
  body.classList.toggle("body-open", isOpen);
  body.classList.toggle("body-closed", !isOpen);

  if(isOpen){
    const names = unopenedUserGroups.get(card);
    if(names){
      unopenedUserGroups.delete(card);
      renderUserListNames(body, names);
    }
    body.style.maxHeight = body.scrollHeight + "px";
  }else{
    body.style.maxHeight = body.scrollHeight + "px";
    void body.offsetHeight;
    body.style.maxHeight = "0px";
  }
}

function addEditActionsToUserRow(row){
  row.classList.add("edit-mode");
  const existing = row.querySelector(".user-list-edit-actions");
  if(existing){
    existing.style.removeProperty("opacity");
    existing.style.removeProperty("transform");
    return;
  }

  const editWrap = document.createElement("div");
  editWrap.className = "user-list-edit-actions";

  const renameBtn = document.createElement("button");
  renameBtn.type = "button";
  renameBtn.className = "user-list-mini-btn rename";
  renameBtn.textContent = "수정";
  renameBtn.onclick = (e)=>{
    e.stopPropagation();
    void renameUserFromList(getUserNameFromRow(row));
  };

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "user-list-mini-btn delete";
  deleteBtn.textContent = "삭제";
  deleteBtn.onclick = (e)=>{
    e.stopPropagation();
    void deleteUserFromList(getUserNameFromRow(row));
  };

  if(window.rinaCloud?.canEditCustomers()) editWrap.appendChild(renameBtn);
  if(window.rinaCloud?.canDeleteCustomers()) editWrap.appendChild(deleteBtn);
  row.appendChild(editWrap);
}

function enableUserListEditModeNoRender(){
  if(!Object.keys(db).length) return;
  userListEditMode = true;
  refreshUserListEditButton();

  document.querySelectorAll(".user-list-name-row").forEach(row=>{
    addEditActionsToUserRow(row);
  });

  requestAnimationFrame(()=>{
    if(!userListEditMode) return;
    document.querySelectorAll(".user-list-group-card").forEach(card=> setUserListGroupOpen(card, true));
  });
}

function disableUserListEditModeNoRender(){
  userListEditMode = false;
  refreshUserListEditButton();

  document.querySelectorAll(".user-list-name-row").forEach(row=>{
    row.classList.remove("edit-mode");
    const actions = row.querySelector(".user-list-edit-actions");
    if(actions){
      actions.style.opacity = "0";
      actions.style.transform = "translateX(8px)";
      setTimeout(()=>{
        if(!row.classList.contains("edit-mode")) actions.remove();
      }, 180);
    }
  });

  document.querySelectorAll(".user-list-group-card").forEach(card=>{
    setUserListGroupOpen(card, false);
  });
}

function refreshUserListAfterChange(){
  const keyword = document.getElementById("userListSearchInput").value;
  const page = Number(document.getElementById("userListGroups").dataset.page || 0);
  renderUserListGroups(keyword, !!keyword.trim(), page);
}

async function renameUserFromList(oldName){
  if(!window.rinaCloud?.canEditCustomers()) return;
  const activeRow = document.activeElement ? document.activeElement.closest(".user-list-name-row") : null;
  const currentName = oldName || getUserNameFromRow(activeRow);
  const nextName = await showCustomPrompt("변경할 유저명을 입력하세요.", currentName);
  if(nextName === null) return;

  const newName = nextName.trim();
  if(!newName){
    await showCustomAlert("유저 이름을 입력해주세요!");
    return;
  }
  if(newName === currentName) return;
  if(db[newName]){
    await showCustomAlert("이미 존재하는 유저명입니다.");
    return;
  }

  db[newName] = db[currentName];
  delete db[currentName];
  save();

  refreshUserListAfterChange();
}

async function deleteUserFromList(name){
  if(!window.rinaCloud?.canDeleteCustomers()) return;
  const activeRow = document.activeElement ? document.activeElement.closest(".user-list-name-row") : null;
  const targetName = name || getUserNameFromRow(activeRow);
  if(!await showCustomConfirm("'" + targetName + "' 유저를 삭제할까요?\n쿠폰 데이터도 함께 삭제됩니다.")) return;

  delete db[targetName];
  refreshUserListEditButton();
  save();

  const row = activeRow || Array.from(document.querySelectorAll(".user-list-name-row")).find(r=>getUserNameFromRow(r) === targetName);
  if(!row){
    refreshUserListAfterChange();
    return;
  }

  const body = row.closest(".user-list-group-body");
  if(body) body.style.maxHeight = body.scrollHeight + "px";
  row.style.overflow = "hidden";
  row.style.willChange = "opacity, transform, max-height, padding, margin";
  row.style.transition = "opacity .26s cubic-bezier(.22,.61,.36,1), transform .30s cubic-bezier(.22,.61,.36,1), max-height .34s cubic-bezier(.22,.9,.25,1), padding .34s ease, margin .34s ease";
  row.style.maxHeight = row.scrollHeight + "px";
  row.style.opacity = "1";
  row.style.transform = "translateX(0) scale(1)";
  void row.offsetHeight;
  requestAnimationFrame(()=>{
    row.style.opacity = "0";
    row.style.transform = "translateX(14px) scale(.985)";
    row.style.maxHeight = "0px";
    row.style.paddingTop = "0px";
    row.style.paddingBottom = "0px";
    row.style.marginTop = "0px";
    row.style.marginBottom = "0px";
  });

  setTimeout(()=>{
    if(row.isConnected) refreshUserListAfterChange();
  }, 360);
}

function openUserListScreen(immediate=false){
  if(immediate !== true && window.navigateRinaPage){
    window.navigateRinaPage("list");
    return;
  }
  const screen = document.getElementById("userListScreen");
  const userListSearchInput = document.getElementById("userListSearchInput");
  const groups = document.getElementById("userListGroups");
  const dock = document.getElementById("userPaginationDock");
  const loading = document.getElementById("userListLoading").content.firstElementChild.cloneNode(true);

  // Keep only one browser-native scrollbar while the user list overlay is open.
  document.body.classList.add("lock-scroll");

  userListInitialFilter = "all";
  refreshInitialFilterButtons();
  userListEditMode = false;
  refreshUserListEditButton();
  if(userListSearchInput) userListSearchInput.value = "";

  userPaginationObserver?.disconnect();
  dock.classList.remove("is-visible");
  dock.inert = true;
  groups.style.minBlockSize = "";
  groups.replaceChildren(loading);
  screen.classList.remove("closing", "main-returning", "userlist-opening-in", "userlist-opened",
    "has-user-pagination", "keep-list-scrollbar");
  screen.classList.add("active");
  screen.scrollTop = 0;
  document.getElementById("initialFilterWrap").scrollTo({left: 0, behavior: "instant"});

  const loadList = signal => {
    if(signal?.aborted || loading.parentElement !== groups) return;
    const keyword = userListSearchInput?.value.trim() ?? "";
    renderUserListGroups(keyword, Boolean(keyword), 0, false);
  };
  if(immediate === true) return loadList;
  loadList();
}

function stageRouteStack(rows){
  if(!routeStackObserver){
    routeStackObserver = new IntersectionObserver(entries => {
      let index = 0;
      for(const { target, isIntersecting } of entries){
        if(!isIntersecting || !target.isConnected) continue;
        routeStackObserver.unobserve(target);
        target.style.setProperty("--rina-stack-delay", `${Math.min(index++, 6) * 36}ms`);
        target.classList.replace("rina-stack-pending", "rina-stack-entering");
      }
    });

    // Renders replace whole lists and can discard cards before they enter the viewport.
    const cleanup = new MutationObserver(records => {
      for(const { removedNodes } of records){
        for(const node of removedNodes){
          if(node.classList?.contains("rina-stack-pending")) routeStackObserver.unobserve(node);
        }
      }
    });
    for(const id of ["userListGroups", "userContainer"]){
      cleanup.observe(document.getElementById(id), { childList: true });
    }
  }

  for(const row of rows.children){
    if(!row.matches(".user-list-group, .user-card")) continue;
    row.classList.add("rina-stack-pending");
    routeStackObserver.observe(row);
  }
}

function afterPagePaint(work){
  const schedule = () => setTimeout(() => {
    if(!document.hidden && document.documentElement.classList.contains("rina-swipe-dragging")){
      requestAnimationFrame(schedule);
      return;
    }
    work();
  }, 0);
  if(document.hidden) schedule();
  else requestAnimationFrame(schedule);
}
function closeUserListScreen(){
  const screen = document.getElementById("userListScreen");
  const wrap = document.getElementById("wrap");
  if(screen) screen.classList.remove("active", "userlist-opening-in", "userlist-opened");
  if(wrap) wrap.classList.remove("userlist-opening-out");
}

function resetToMainView(options={}){
  const animate = options.animate !== false;
  const sourceHeader = options.sourceHeader || null;

  currentFilter = "";

  const cont = document.getElementById("userContainer");
  const wrap = document.getElementById("wrap");
  const mainAdd = document.getElementById("mainAddUserArea");
  const searchInput = document.getElementById("searchInput");
  const addUserInput = document.getElementById("addUserInput");
  const userListSearchInput = document.getElementById("userListSearchInput");

  if(sourceHeader){
    sourceHeader.classList.add("header-tap");
  }

  const applyMainState = ()=>{
    closeUserListScreen();

    if(cont) cont.innerHTML = "";
    if(searchInput) searchInput.value = "";
    if(addUserInput) addUserInput.value = "";
    if(userListSearchInput) userListSearchInput.value = "";
    if(mainAdd) mainAdd.style.display = "flex";

    document.body.classList.add("lock-scroll");
    if(wrap){
      wrap.classList.remove("top-align", "fade-out", "main-returning", "userlist-opening-out");
      wrap.classList.add("main-returned");
      updateMainHeaderBackState();
      setTimeout(()=>wrap.classList.remove("main-returned"), 460);
    }
    if(sourceHeader){
      setTimeout(()=>sourceHeader.classList.remove("header-tap"), 220);
    }
  };

  if(!animate){
    applyMainState();
    return;
  }

  if(wrap){
    wrap.classList.add("main-returning");
  }
  setTimeout(applyMainState, 260);
}

function goMainFromUserList(sourceHeader=null){
  const screen = document.getElementById("userListScreen");

  if(sourceHeader){
    sourceHeader.classList.add("header-tap");
  }

  // 쿠폰 화면에서 메인으로 이동할 때와 동일한 리듬으로
  // 현재 화면을 먼저 부드럽게 내보낸 뒤 메인 상태를 복원한다.
  if(screen){
    screen.classList.remove("closing");
    screen.classList.add("main-returning");
  }

  setTimeout(()=>{
    if(screen){
      screen.classList.remove("main-returning");
    }
    resetToMainView({animate:false, sourceHeader});
  }, 260);
}

function updateMainHeaderBackState(){
  const header = document.getElementById("mainHeaderBanner");
  const cont = document.getElementById("userContainer");
  const isCouponScreen = !!(currentFilter && cont && cont.children.length > 0);
  if(header){
    header.classList.toggle("header-back-enabled", isCouponScreen);
  }
}



/* ======================
   유저 목록 선택: 정확히 선택한 유저만 표시
====================== */
function renderExactUser(name, animate=true, options={}){
  const openLatest = !!(options && options.openLatest);

  if(!db[name]){
    void showCustomAlert("\uC874\uC7AC\uD558\uC9C0 \uC54A\uB294 \uC720\uC800\uC785\uB2C8\uB2E4.");
    return;
  }

  if(openLatest){
    const targetUser = db[name];
    if(targetUser && Array.isArray(targetUser.history)){
      const latestIdx = targetUser.history.length - 1;
      targetUser.history.forEach((set, idx)=>{
        set.collapsed = idx !== latestIdx;
        set.editing = false;
      });
      save();
    }
  }else{
    /* coupon exact entry collapsed guard */
    prepareUserForCouponEntry(name);
  }

  currentFilter = name;

  const cont = document.getElementById("userContainer");
  const wrap = document.getElementById("wrap");
  const mainAdd = document.getElementById("mainAddUserArea");

  cont.innerHTML = "";
  wrap.classList.add("top-align");
  document.body.classList.remove("lock-scroll");
  if(mainAdd) mainAdd.style.display = "none";

  const title = createCouponListHeading();
  cont.appendChild(title);

  const user = db[name];
  renderUserCard(cont, name, user);

  if(animate){
    cont.classList.remove("slide-in");
    cont.classList.remove("coupon-live-refresh");
    void cont.offsetWidth;
    cont.classList.add("coupon-live-refresh");
  }

  updateMainHeaderBackState();
}


function refreshInitialFilterButtons(){
  document.querySelectorAll(".initial-filter-btn").forEach(btn=>{
    const selected = btn.dataset.initial === userListInitialFilter;
    btn.classList.toggle("active", selected);
    btn.setAttribute("aria-pressed", String(selected));
  });
}

// 유저 목록 화면 버튼
document.addEventListener("DOMContentLoaded", ()=>{
  const editBtn = document.getElementById("userListEditBtn");
  if(editBtn){
    editBtn.addEventListener("click", ()=>{
      if(userListEditMode){
        disableUserListEditModeNoRender();
      }else{
        enableUserListEditModeNoRender();
      }
    });
  }

  const userListSearchInput = document.getElementById("userListSearchInput");
  const userListSearchBtn = document.getElementById("userListSearchBtn");
  let searchFrame;
  const runUserListSearch = ()=>{
    cancelAnimationFrame(searchFrame);
    if(document.querySelector("#userListGroups .route-loading-note")) return;
    renderUserListGroups(userListSearchInput ? userListSearchInput.value : "", true);
  };
  if(userListSearchBtn){
    userListSearchBtn.addEventListener("click", runUserListSearch);
  }
  if(userListSearchInput){
    userListSearchInput.addEventListener("input", ()=>{
      cancelAnimationFrame(searchFrame);
      searchFrame = requestAnimationFrame(runUserListSearch);
    });
    userListSearchInput.addEventListener("keydown", e=>{
      if(e.key === "Enter" && !e.isComposing) runUserListSearch();
    });
  }

  document.querySelectorAll(".initial-filter-btn").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      userListInitialFilter = btn.dataset.initial || "all";
      refreshInitialFilterButtons();
      runUserListSearch();
    });
  });
});


/* 초기 실행 */
db = Object.create(null);

/* 페이지 재진입 시 항상 메인 화면부터 시작 */
currentFilter = "";
const initCont = document.getElementById("userContainer");
initCont.innerHTML = "";
document.getElementById("searchInput").value = "";
document.getElementById("mainAddUserArea").style.display = "flex";
document.body.classList.add("lock-scroll");
document.getElementById("wrap").classList.remove("top-align");
updateMainHeaderBackState();
