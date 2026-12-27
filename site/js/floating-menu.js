/* ===== Final override: contextual hamburger rollback logic ===== */
(function(){
  const ROOT_ID = "rvContextHamburger";
  const userListScreen = document.getElementById("userListScreen");
  const userCards = document.getElementById("userCardsViewport");
  const couponCards = document.getElementById("couponCardsViewport");
  const couponDirectory = document.getElementById("userContainer");
  const scrollEdges = {
    userlist: [document.getElementById("userScrollEdges"), document.getElementById("userDesktopScrollFades")],
    coupon: [document.getElementById("couponScrollEdges"), document.getElementById("couponDesktopScrollFades")],
  };

  let root = null;
  let toggleBtn = null;
  let panel = null;
  let btnMain = null;
  let btnSecondary = null;
  let secondaryAction = "";
  let scrollFrame;
  let scrollIdleTimer;
  let scrollPosition;

  function mode(){
    if(userListScreen && userListScreen.classList.contains("active")) return "userlist";
    if(document.body.classList.contains("coupon-view-active")) return "coupon";
    return "main";
  }

  function setOpen(isOpen){
    if(!root || !toggleBtn) return;
    root.classList.toggle("open", !!isOpen);
    toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }

  function updateContext(){
    if(!root || !btnSecondary) return;

    const current = mode();
    const visible = current !== "main";
    if(root.dataset.mode !== current){
      root.dataset.mode = current;
      if(visible){
        // Start at the new screen's settled scroll position, including its reset to the top.
        scrollPosition = scrollSurface(current).scrollTop;
        clearTimeout(scrollIdleTimer);
        hideScrollJumps();
      }
    }
    updateScrollEdges();
    document.body.classList.toggle("rv-hamburger-visible", visible);

    if(!visible){
      setOpen(false);
      return;
    }

    if(current === "coupon"){
      btnSecondary.textContent = "유저 리스트";
      secondaryAction = "open-user-list";
      return;
    }

    btnSecondary.textContent = "쿠폰 리스트";
    secondaryAction = "open-coupon-list";
  }

  function callMainReturn(){
    if(typeof window.returnToMainUnified === "function"){
      window.returnToMainUnified();
      return;
    }
    if(typeof window.goMainFromUserList === "function"){
      window.goMainFromUserList();
      return;
    }
    if(typeof window.resetToMainView === "function"){
      window.resetToMainView({ animate:true });
    }
  }

  function callSecondary(){
    if(secondaryAction === "open-user-list"){
      if(typeof window.openUserListScreen === "function"){
        window.openUserListScreen();
      }
      return;
    }
    if(secondaryAction === "open-coupon-list"){
      if(typeof window.openMainCouponList === "function"){
        window.openMainCouponList();
      }
    }
  }

  function scrollSurface(current){
    return listScrollSurface(current === "userlist" ? "list" : current);
  }

  function hideScrollJumps(){
    const jumps = root.querySelector(".rv-scroll-jumps");
    if(jumps.contains(document.activeElement)) toggleBtn.focus({preventScroll:true});
    jumps.inert = true;
    jumps.classList.remove("is-scrolling");
  }

  function showScrollJumps(event){
    const current = mode();
    if(current === "main" || current !== root.dataset.mode) return;
    const scroller = scrollSurface(current);
    const source = scroller === document.scrollingElement ? document : scroller;
    if(event.target !== source || scroller.scrollTop === scrollPosition) return;
    scrollPosition = scroller.scrollTop;
    updateScrollEdges();
    const jumps = root.querySelector(".rv-scroll-jumps");
    jumps.inert = false;
    jumps.classList.add("is-scrolling");
    clearTimeout(scrollIdleTimer);
    scrollIdleTimer = setTimeout(hideScrollJumps, 1100);
  }

  function updateScrollEdges(){
    if(!root || scrollFrame) return;
    scrollFrame = requestAnimationFrame(()=>{
      scrollFrame = 0;
      const current = mode();
      if(current === "main" && root.classList.contains("rina-swipe-dock")) return;
      const scroller = scrollSurface(current);
      const canGoUp = scroller.scrollTop > 3;
      const canGoDown = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop > 3;
      const showUp = current !== "main" && canGoUp;
      const showDown = current !== "main" && canGoDown;
      const upButton = root.querySelector("#rvScrollTop");
      const downButton = root.querySelector("#rvScrollBottom");
      upButton.disabled = !showUp;
      downButton.disabled = !showDown;
      root.classList.toggle("has-both-scroll-jumps", showUp && showDown);
      for(const [screen, edges] of Object.entries(scrollEdges)){
        for(const edge of edges){
          edge.classList.toggle("fade-scroll-top", current === screen && canGoUp);
          edge.classList.toggle("fade-scroll-bottom", current === screen && canGoDown);
        }
      }
    });
  }

  function build(){
    if(document.getElementById(ROOT_ID)) return;

    root = document.createElement("div");
    root.id = ROOT_ID;
    root.className = "rv-context-hamburger";
    root.innerHTML = `
      <div class="rv-scroll-jumps" inert>
        <button id="rvScrollTop" type="button" aria-label="맨 위로 이동" disabled><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 3h13" stroke-width="2" opacity=".55"/><path d="M2.5 12.5 8 7l5.5 5.5" stroke-width="3"/></svg></button>
        <button id="rvScrollBottom" type="button" aria-label="맨 아래로 이동" disabled><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 3h13" stroke-width="2" opacity=".55"/><path d="M2.5 12.5 8 7l5.5 5.5" stroke-width="3"/></svg></button>
      </div>
      <div class="rv-hamburger-panel" id="rvHamburgerPanel" role="menu" aria-label="빠른 메뉴">
        <button class="rv-hamburger-item" id="rvMenuMain" type="button">메인 화면</button>
        <button class="rv-hamburger-item" id="rvMenuSecondary" type="button">유저 리스트</button>
        <button class="rv-hamburger-item" id="rvMenuEdit" type="button" aria-pressed="false" hidden disabled>유저 편집</button>
      </div>
      <button class="rv-hamburger-btn" id="rvMenuToggle" type="button" aria-label="메뉴 열기/닫기" aria-expanded="false" aria-controls="rvHamburgerPanel">
        <span class="line"></span>
        <span class="line"></span>
        <span class="line"></span>
      </button>
    `;
    document.body.appendChild(root);

    toggleBtn = root.querySelector("#rvMenuToggle");
    panel = root.querySelector("#rvHamburgerPanel");
    btnMain = root.querySelector("#rvMenuMain");
    btnSecondary = root.querySelector("#rvMenuSecondary");
    root.querySelector("#rvMenuEdit").addEventListener("click", ()=>{
      setOpen(false);
      document.getElementById("userListEditBtn").click();
      toggleBtn.focus({preventScroll:true});
    });
    for(const [id, bottom] of [["rvScrollTop", false], ["rvScrollBottom", true]]){
      root.querySelector("#"+id).addEventListener("click", ()=>{
        const scroller = scrollSurface(mode());
        scroller.scrollTo({top:bottom ? scroller.scrollHeight : 0,
          behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
      });
    }
    window.addEventListener("scroll", showScrollJumps, {capture:true, passive:true});
    window.addEventListener("resize", updateScrollEdges, {passive:true});
    desktopListScroll.addEventListener("change", updateContext);
    const sizeObserver = new ResizeObserver(updateScrollEdges);
    sizeObserver.observe(document.getElementById("userListScreen"));
    sizeObserver.observe(document.querySelector(".user-list-inner"));
    sizeObserver.observe(document.getElementById("wrap"));
    sizeObserver.observe(userCards);
    sizeObserver.observe(couponCards);
    sizeObserver.observe(userCards.firstElementChild);
    sizeObserver.observe(couponCards.firstElementChild);
    for(const list of [document.getElementById("userListGroups"), couponDirectory]){
      sizeObserver.observe(list);
      // Entry transforms can extend the scroll area without resizing the list.
      list.addEventListener("animationend", updateScrollEdges);
      list.addEventListener("animationcancel", updateScrollEdges);
    }

    toggleBtn.addEventListener("click", (e)=>{
      e.preventDefault();
      e.stopPropagation();
      setOpen(!root.classList.contains("open"));
    });

    panel.addEventListener("click", (e)=>{
      e.stopPropagation();
    });

    btnMain.addEventListener("click", ()=>{
      setOpen(false);
      callMainReturn();
    });

    btnSecondary.addEventListener("click", ()=>{
      setOpen(false);
      callSecondary();
    });

    document.addEventListener("click", (e)=>{
      if(!root || !root.classList.contains("open")) return;
      if(root.contains(e.target)) return;
      setOpen(false);
    });

    document.addEventListener("keydown", (e)=>{
      if(e.key === "Escape"){
        setOpen(false);
      }
    });

    const observer = new MutationObserver(updateContext);
    observer.observe(document.body, { attributes:true, attributeFilter:["class"] });
    if(userListScreen){
      observer.observe(userListScreen, { attributes:true, attributeFilter:["class"] });
    }

    updateContext();
  }

  document.addEventListener("DOMContentLoaded", build);
})();
