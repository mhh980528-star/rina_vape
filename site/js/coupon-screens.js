/* ===== Main Coupon List Screen Entry ===== */
function openMainCouponList(){
  const wrap = document.getElementById("wrap");
  const cont = document.getElementById("userContainer");
  const mainAdd = document.getElementById("mainAddUserArea");
  const searchInput = document.getElementById("searchInput");

  if(!cont || !wrap) return;

  if(searchInput) searchInput.value = "";
  currentFilter = "";

  const renderAllCoupons = ()=>{
    cont.innerHTML = "";

    if(mainAdd) mainAdd.style.display = "none";
    document.body.classList.remove("lock-scroll");
    wrap.classList.add("top-align");

    const title = createCouponListHeading();
    cont.appendChild(title);

    const names = Object.keys(db).sort((a,b)=>a.localeCompare(b, "ko-KR"));

    if(names.length === 0){
      document.body.classList.add("lock-scroll");
      const empty = document.createElement("div");
      empty.className = "user-list-empty";
      empty.textContent = "등록된 쿠폰이 없습니다.";
      cont.appendChild(empty);
    }else{
      document.body.classList.remove("lock-scroll");
      names.forEach(name=>{
        const user = db[name];
        if(user && Array.isArray(user.history)){
          user.history.forEach(set=>{
            set.collapsed = true;
            set.editing = false;
          });
        }
        renderUserCard(cont, name, user);
      });
      save();
    }

    cont.classList.remove("slide-in");
    cont.classList.remove("coupon-live-refresh");
    void cont.offsetWidth;
    cont.classList.add("slide-in");

    if(typeof updateMainHeaderBackState === "function"){
      updateMainHeaderBackState();
    }
  };

  wrap.classList.remove("userlist-opening-out");
  void wrap.offsetWidth;
  wrap.classList.add("userlist-opening-out");

  setTimeout(()=>{
    renderAllCoupons();
    wrap.classList.remove("userlist-opening-out");
    wrap.classList.remove("fade-out");
    wrap.classList.add("fade-in");
    setTimeout(()=>wrap.classList.remove("fade-in"), 420);
  }, 260);
}

/* ===== Final coupon list navigation refinement ===== */
(function(){
  function setCouponViewActive(active){
    document.body.classList.toggle("coupon-view-active", !!active);
  }

  // 기존 함수 덮어쓰기: 쿠폰 리스트 진입
  window.openMainCouponList = function(){
    const wrap = document.getElementById("wrap");
    const cont = document.getElementById("userContainer");
    const mainAdd = document.getElementById("mainAddUserArea");
    const searchInput = document.getElementById("searchInput");

    if(!cont || !wrap) return;

    const renderAllCoupons = ()=>{
      const userListScreen = document.getElementById("userListScreen");
      if(userListScreen) userListScreen.classList.remove("active");

      if(searchInput) searchInput.value = "";
      currentFilter = "";

      cont.innerHTML = "";
      if(mainAdd) mainAdd.style.display = "none";

      document.body.classList.remove("lock-scroll");
      setCouponViewActive(true);
      wrap.classList.add("top-align");
      cont.classList.add("coupon-list-entry");

      const title = createCouponListHeading();
      cont.appendChild(title);

      const names = Object.keys(db).sort((a,b)=>a.localeCompare(b, "ko-KR"));

      if(names.length === 0){
        document.body.classList.add("lock-scroll");
        const empty = document.createElement("div");
        empty.className = "user-list-empty";
        empty.textContent = "등록된 쿠폰이 없습니다.";
        cont.appendChild(empty);
      }else{
        document.body.classList.remove("lock-scroll");
        names.forEach((name, idx)=>{
          const user = db[name];
          if(user && Array.isArray(user.history)){
            user.history.forEach(set=>{
              set.collapsed = true;
              set.editing = false;
            });
          }
          renderUserCard(cont, name, user);
          const last = cont.lastElementChild;
          if(last) last.style.animationDelay = (idx * 0.035) + "s";
        });
        save();
      }

      cont.classList.remove("slide-in");
      void cont.offsetWidth;
      cont.classList.add("slide-in");

      if(typeof updateMainHeaderBackState === "function"){
        updateMainHeaderBackState();
      }
    };

    wrap.classList.remove("userlist-opening-out");
    void wrap.offsetWidth;
    wrap.classList.add("userlist-opening-out");

    setTimeout(()=>{
      renderAllCoupons();
      wrap.classList.remove("userlist-opening-out");
      wrap.classList.remove("fade-out");
      wrap.classList.add("fade-in");
      setTimeout(()=>wrap.classList.remove("fade-in"), 420);
    }, 260);
  };

  // 메인 복귀 시 상태 초기화 보강
  const originalGoMain = window.goMainFromUserList;
  if(typeof originalGoMain === "function"){
    window.goMainFromUserList = function(){
      setCouponViewActive(false);
      const cont = document.getElementById("userContainer");
      if(cont) cont.classList.remove("coupon-list-entry");
      originalGoMain();
    };
  }

  // renderExactUser / renderUsers 경로는 쿠폰 화면 상태로 잡아 하단 쿠폰리스트 버튼 숨김
  const originalRenderExactUser = window.renderExactUser;
  if(typeof originalRenderExactUser === "function"){
    window.renderExactUser = function(){
      setCouponViewActive(true);
      const cont = document.getElementById("userContainer");
      if(cont) cont.classList.remove("coupon-list-entry");
      return originalRenderExactUser.apply(this, arguments);
    };
  }

  const originalExecuteSearch = window.executeSearch;
  if(typeof originalExecuteSearch === "function"){
    window.executeSearch = async function(){
      const result = await originalExecuteSearch.apply(this, arguments);
      const cont = document.getElementById("userContainer");
      if(cont && cont.children.length){
        setCouponViewActive(true);
      }
      return result;
    };
  }

})();

document.addEventListener("DOMContentLoaded", ()=>{
  const searchInput = document.getElementById("searchInput");
  if(searchInput){
    searchInput.addEventListener("input", ()=>{
      const cont = document.getElementById("userContainer");
      if(cont && cont.children.length){
        document.body.classList.add("coupon-view-active");
      }
    });
  }
});

/* ===== Final patch: faster coupon list entry + unified header back transition ===== */
(function(){
  function clearMainToDefault(){
    const cont = document.getElementById("userContainer");
    const wrap = document.getElementById("wrap");
    const mainAdd = document.getElementById("mainAddUserArea");
    const searchInput = document.getElementById("searchInput");
    const addUserInput = document.getElementById("addUserInput");
    const userListSearchInput = document.getElementById("userListSearchInput");
    const userListScreen = document.getElementById("userListScreen");

    if(userListScreen) userListScreen.classList.remove("active", "closing", "main-returning");
    if(cont){
      cont.innerHTML = "";
      cont.classList.remove("coupon-list-entry", "slide-in", "coupon-live-refresh");
    }

    currentFilter = "";

    if(searchInput) searchInput.value = "";
    if(addUserInput) addUserInput.value = "";
    if(userListSearchInput) userListSearchInput.value = "";
    if(mainAdd) mainAdd.style.display = "flex";

    document.body.classList.add("lock-scroll");
    document.body.classList.remove("coupon-view-active");

    if(wrap){
      wrap.classList.remove("top-align", "fade-out", "userlist-opening-out", "couponlist-opening-out");
      wrap.classList.add("fade-in");
      setTimeout(()=>wrap.classList.remove("fade-in"), 420);
    }

    if(typeof updateMainHeaderBackState === "function"){
      updateMainHeaderBackState();
    }
  }

  window.returnToMainUnified = function(){
    const wrap = document.getElementById("wrap");
    const userListScreen = document.getElementById("userListScreen");
    const activeHeader =
      (userListScreen && userListScreen.classList.contains("active"))
        ? document.getElementById("userListHeaderBanner")
        : document.getElementById("mainHeaderBanner");

    if(activeHeader){
      activeHeader.classList.add("header-tap");
      setTimeout(()=>activeHeader.classList.remove("header-tap"), 180);
    }

    // 유저 리스트에서 메인으로 돌아갈 때 쓰는 느낌과 동일하게 통일
    if(userListScreen && userListScreen.classList.contains("active")){
      userListScreen.classList.add("main-returning");
      setTimeout(()=>{
        userListScreen.classList.remove("main-returning", "active");
        clearMainToDefault();
      }, 340);
      return;
    }

    if(wrap){
      wrap.classList.add("main-returning");
      setTimeout(()=>{
        wrap.classList.remove("main-returning");
        clearMainToDefault();
      }, 340);
    }else{
      clearMainToDefault();
    }
  };

  // 쿠폰 리스트 진입 속도 조정: 유저 리스트 진입과 같은 템포
  window.openMainCouponList = function(){
    const wrap = document.getElementById("wrap");
    const cont = document.getElementById("userContainer");
    const mainAdd = document.getElementById("mainAddUserArea");
    const searchInput = document.getElementById("searchInput");

    if(!cont || !wrap) return;

    const renderAllCoupons = ()=>{
      const userListScreen = document.getElementById("userListScreen");
      if(userListScreen) userListScreen.classList.remove("active");

      if(searchInput) searchInput.value = "";
      currentFilter = "";

      cont.innerHTML = "";
      cont.classList.add("coupon-list-entry");

      if(mainAdd) mainAdd.style.display = "none";

      document.body.classList.remove("lock-scroll");
      document.body.classList.add("coupon-view-active");

      wrap.classList.add("top-align");

      const title = createCouponListHeading();
      cont.appendChild(title);

      const names = Object.keys(db).sort((a,b)=>a.localeCompare(b, "ko-KR"));

      if(names.length === 0){
        document.body.classList.add("lock-scroll");
        const empty = document.createElement("div");
        empty.className = "user-list-empty";
        empty.textContent = "등록된 쿠폰이 없습니다.";
        cont.appendChild(empty);
      }else{
        document.body.classList.remove("lock-scroll");
        names.forEach((name, idx)=>{
          const user = db[name];
          if(user && Array.isArray(user.history)){
            user.history.forEach(set=>{
              set.collapsed = true;
              set.editing = false;
            });
          }
          renderUserCard(cont, name, user);
          const last = cont.lastElementChild;
          if(last) last.style.animationDelay = (idx * 0.035) + "s";
        });
        save();
      }

      cont.classList.remove("slide-in");
      void cont.offsetWidth;
      cont.classList.add("slide-in");

      if(typeof updateMainHeaderBackState === "function"){
        updateMainHeaderBackState();
      }
    };

    wrap.classList.remove("couponlist-opening-out", "userlist-opening-out");
    void wrap.offsetWidth;
    wrap.classList.add("couponlist-opening-out");

    setTimeout(()=>{
      renderAllCoupons();
      wrap.classList.remove("couponlist-opening-out");
      wrap.classList.add("fade-in");
      setTimeout(()=>wrap.classList.remove("fade-in"), 420);
    }, 280);
  };

  document.addEventListener("DOMContentLoaded", ()=>{
    const mainCouponBtn = document.getElementById("mainCouponListBtn");
    const userListCouponBtn = document.getElementById("userListCouponBtn");

    if(mainCouponBtn) mainCouponBtn.onclick = window.openMainCouponList;
    if(userListCouponBtn) userListCouponBtn.onclick = window.openMainCouponList;
  });
})();

/* ===== Final detail runtime patch ===== */
(function(){
  function tapHeader(el){
    if(!el) return;
    el.classList.add("header-tap");
    setTimeout(()=>el.classList.remove("header-tap"), 180);
  }

  function resetMainStateNoFlicker(){
    const cont = document.getElementById("userContainer");
    const wrap = document.getElementById("wrap");
    const mainAdd = document.getElementById("mainAddUserArea");
    const searchInput = document.getElementById("searchInput");
    const addUserInput = document.getElementById("addUserInput");
    const userListSearchInput = document.getElementById("userListSearchInput");
    const userListScreen = document.getElementById("userListScreen");

    if(userListScreen){
      userListScreen.classList.remove("active", "closing", "main-returning", "userlist-opening-in", "userlist-opened");
    }

    if(cont){
      cont.innerHTML = "";
      cont.classList.remove("coupon-list-entry", "slide-in", "coupon-live-refresh");
    }

    currentFilter = "";

    if(searchInput) searchInput.value = "";
    if(addUserInput) addUserInput.value = "";
    if(userListSearchInput) userListSearchInput.value = "";
    if(mainAdd) mainAdd.style.display = "flex";

    document.body.classList.add("lock-scroll");
    document.body.classList.remove("coupon-view-active");

    if(wrap){
      wrap.style.opacity = "1";
      wrap.style.transform = "translateY(0)";
      wrap.classList.remove("top-align", "main-returning", "couponlist-opening-out", "userlist-opening-out", "fade-out");
      wrap.classList.add("fade-in");
      setTimeout(()=>{
        wrap.classList.remove("fade-in");
        wrap.style.opacity = "1";
        wrap.style.transform = "translateY(0)";
      }, 420);
    }

    if(typeof updateMainHeaderBackState === "function") updateMainHeaderBackState();
  }

  window.returnToMainUnified = function(){
    const wrap = document.getElementById("wrap");
    const userListScreen = document.getElementById("userListScreen");
    const isUserList = userListScreen && userListScreen.classList.contains("active");
    const header = isUserList ? document.getElementById("userListHeaderBanner") : document.getElementById("mainHeaderBanner");

    tapHeader(header);

    if(isUserList){
      userListScreen.classList.add("main-returning");
      setTimeout(()=>{
        userListScreen.classList.remove("main-returning", "active");
        resetMainStateNoFlicker();
      }, 340);
      return;
    }

    if(wrap){
      wrap.classList.add("main-returning");
      setTimeout(()=>{
        wrap.classList.remove("main-returning");
        resetMainStateNoFlicker();
      }, 340);
    }else{
      resetMainStateNoFlicker();
    }
  };

  window.openMainCouponList = function(){
    const wrap = document.getElementById("wrap");
    const cont = document.getElementById("userContainer");
    const mainAdd = document.getElementById("mainAddUserArea");
    const searchInput = document.getElementById("searchInput");
    const userListScreen = document.getElementById("userListScreen");

    if(!cont || !wrap) return;

    const renderAllCoupons = ()=>{
      if(userListScreen) userListScreen.classList.remove("active", "main-returning", "closing");

      if(searchInput) searchInput.value = "";
      currentFilter = "";

      cont.innerHTML = "";
      cont.classList.add("coupon-list-entry");

      if(mainAdd) mainAdd.style.display = "none";

      document.body.classList.remove("lock-scroll");
      document.body.classList.add("coupon-view-active");

      wrap.classList.add("top-align");

      const title = createCouponListHeading();
      cont.appendChild(title);

      const names = Object.keys(db).sort((a,b)=>a.localeCompare(b, "ko-KR"));

      if(names.length === 0){
        document.body.classList.add("lock-scroll");
        const empty = document.createElement("div");
        empty.className = "user-list-empty";
        empty.textContent = "등록된 쿠폰이 없습니다.";
        cont.appendChild(empty);
      }else{
        document.body.classList.remove("lock-scroll");
        names.forEach((name, idx)=>{
          const user = db[name];
          if(user && Array.isArray(user.history)){
            user.history.forEach(set=>{
              set.collapsed = true;
              set.editing = false;
            });
          }
          renderUserCard(cont, name, user);
          const last = cont.lastElementChild;
          if(last) last.style.animationDelay = (idx * 0.035) + "s";
        });
        save();
      }

      cont.classList.remove("slide-in");
      void cont.offsetWidth;
      cont.classList.add("slide-in");

      if(typeof updateMainHeaderBackState === "function") updateMainHeaderBackState();
    };

    // 유저 리스트와 같은 짧은 전환
    wrap.classList.remove("couponlist-opening-out", "userlist-opening-out", "fade-in");
    void wrap.offsetWidth;
    wrap.classList.add("couponlist-opening-out");

    setTimeout(()=>{
      renderAllCoupons();
      wrap.classList.remove("couponlist-opening-out");
      wrap.classList.add("fade-in");
      setTimeout(()=>wrap.classList.remove("fade-in"), 420);
    }, 180);
  };

  document.addEventListener("DOMContentLoaded", ()=>{
    const mainCouponBtn = document.getElementById("mainCouponListBtn");
    const userListCouponBtn = document.getElementById("userListCouponBtn");

    if(mainCouponBtn) mainCouponBtn.onclick = window.openMainCouponList;
    if(userListCouponBtn) userListCouponBtn.onclick = window.openMainCouponList;
  });
})();

/* ===== Final runtime override: stable main return + unified header tap + fast coupon cards ===== */
(function(){
  function restoreMainStable(){
    const wrap = document.getElementById("wrap");
    const cont = document.getElementById("userContainer");
    const mainAdd = document.getElementById("mainAddUserArea");
    const searchInput = document.getElementById("searchInput");
    const addUserInput = document.getElementById("addUserInput");
    const userListSearchInput = document.getElementById("userListSearchInput");
    const userListScreen = document.getElementById("userListScreen");

    if(userListScreen){
      userListScreen.classList.remove(
        "active",
        "closing",
        "main-returning",
        "userlist-opening-in",
        "userlist-opened"
      );
      userListScreen.style.opacity = "";
      userListScreen.style.transform = "";
    }

    if(cont){
      cont.innerHTML = "";
      cont.classList.remove(
        "coupon-list-entry",
        "slide-in",
        "coupon-live-refresh"
      );
      cont.style.opacity = "";
      cont.style.transform = "";
    }

    currentFilter = "";

    if(searchInput) searchInput.value = "";
    if(addUserInput) addUserInput.value = "";
    if(userListSearchInput) userListSearchInput.value = "";
    if(mainAdd) mainAdd.style.display = "flex";

    document.body.classList.add("lock-scroll");
    document.body.classList.remove("coupon-view-active");

    if(wrap){
      wrap.style.opacity = "1";
      wrap.style.transform = "translateY(0)";
      wrap.classList.remove(
        "top-align",
        "main-returning",
        "couponlist-opening-out",
        "userlist-opening-out",
        "fade-out",
        "fade-in",
        "main-return-fade-out",
        "main-return-fade-in"
      );
    }

    window.scrollTo({top: 0, left: 0, behavior: "instant"});
    if(typeof updateMainHeaderBackState === "function"){
      updateMainHeaderBackState();
    }
  }

  window.returnToMainUnified = function(immediate=false){
    if(immediate !== true && window.navigateRinaPage){
      window.navigateRinaPage("main");
      return;
    }
    restoreMainStable();
  };

  window.openMainCouponList = function(immediate=false, filter="", exact=false){
    if(immediate !== true && window.navigateRinaPage){
      window.navigateRinaPage("coupon");
      return;
    }
    const wrap = document.getElementById("wrap");
    const cont = document.getElementById("userContainer");
    const mainAdd = document.getElementById("mainAddUserArea");
    const searchInput = document.getElementById("searchInput");
    const userListScreen = document.getElementById("userListScreen");

    if(!wrap || !cont) return;

    userListScreen.classList.remove("active", "main-returning", "closing");
    searchInput.value = currentFilter = filter;
    if(mainAdd) mainAdd.style.display = "none";

    document.body.classList.remove("lock-scroll");
    document.body.classList.add("coupon-view-active");
    wrap.classList.remove("couponlist-opening-out", "userlist-opening-out", "fade-in");
    wrap.classList.add("top-align");
    window.scrollTo({top: 0, behavior: "instant"});
    document.getElementById("couponCardsViewport").scrollTop = 0;

    const title = createCouponListHeading();
    const loading = document.getElementById("couponListLoading").content.firstElementChild.cloneNode(true);
    cont.classList.remove("coupon-list-entry", "slide-in", "coupon-live-refresh");
    cont.replaceChildren(title, loading);
    updateMainHeaderBackState();

    const loadCoupons = signal => {
      if(signal?.aborted || loading.parentElement !== cont) return;
      const query = searchInput.value.trim();
      if(exact && query === filter && Object.hasOwn(db, filter)){
        renderExactUser(filter, false);
        stageRouteStack(cont);
        return;
      }
      if(query || filter){
        loading.remove();
        searchInput.dispatchEvent(new Event("input", { bubbles: true }));
        cont.classList.remove("coupon-live-refresh");
        stageRouteStack(cont);
        return;
      }

      const names = Object.keys(db).sort(userListNameOrder.compare);
      if(!names.length){
        document.body.classList.add("lock-scroll");
        const empty = document.createElement("div");
        empty.className = "user-list-empty rina-empty-entering";
        empty.setAttribute("role", "status");
        empty.textContent = "등록된 쿠폰이 없습니다.";
        loading.replaceWith(empty);
        return;
      }

      let index = 0;
      function appendCards(){
        if(signal?.aborted || title.parentElement !== cont) return;
        const rows = document.createDocumentFragment();
        const end = Math.min(names.length, index + 24);
        const deadline = performance.now() + 5;
        do {
          const name = names[index++];
          const user = db[name];
          if(user){
            prepareUserForCouponEntry(name);
            renderUserCard(rows, name, user);
          }
        } while(index < end && performance.now() < deadline);

        stageRouteStack(rows);
        loading.remove();
        cont.append(rows);
        if(index < names.length) afterPagePaint(appendCards);
      }
      appendCards();
    };

    if(immediate === true) return loadCoupons;
    loadCoupons();
  };

  document.addEventListener("DOMContentLoaded", ()=>{
    const mainCouponBtn = document.getElementById("mainCouponListBtn");
    const userListCouponBtn = document.getElementById("userListCouponBtn");

    if(mainCouponBtn){
      mainCouponBtn.onclick = window.openMainCouponList;
    }

    if(userListCouponBtn){
      userListCouponBtn.onclick = window.openMainCouponList;
    }
  });
})();
