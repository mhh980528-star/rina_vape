/* ===== Coupon complete: add coupon button without rerender ===== */
function ensureCouponAddButtonForUserCard(userCard, user){
  if(!userCard || !user) return;

  const right = userCard.querySelector(".user-main-header .user-header-right");
  if(!right) return;

  if(right.querySelector(".coupon-add-btn")) return;

  const btn = document.createElement("button");
  btn.className = "search-btn new-set-btn appear coupon-add-btn";
  btn.type = "button";
  btn.textContent = "쿠폰 추가";

  btn.onclick = (e)=>{
    e.preventDefault();
    e.stopPropagation();

    const latestSet = user.history[user.history.length - 1];
    if(latestSet) latestSet.collapsed = true;

    const newSet = createEmptySet();
    user.history.push(newSet);
    save();

    renderUsers(currentFilter, true);
  };

  right.appendChild(btn);
}

/* ===== Shared Korean search logic: coupon screen = user list screen ===== */
(function(){
  const CHO = ["ㄱ","ㄲ","ㄴ","ㄷ","ㄸ","ㄹ","ㅁ","ㅂ","ㅃ","ㅅ","ㅆ","ㅇ","ㅈ","ㅉ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];
  const JUNG = ["ㅏ","ㅐ","ㅑ","ㅒ","ㅓ","ㅔ","ㅕ","ㅖ","ㅗ","ㅘ","ㅙ","ㅚ","ㅛ","ㅜ","ㅝ","ㅞ","ㅟ","ㅠ","ㅡ","ㅢ","ㅣ"];
  const JONG = ["","ㄱ","ㄲ","ㄳ","ㄴ","ㄵ","ㄶ","ㄷ","ㄹ","ㄺ","ㄻ","ㄼ","ㄽ","ㄾ","ㄿ","ㅀ","ㅁ","ㅂ","ㅄ","ㅅ","ㅆ","ㅇ","ㅈ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];

  function normalizeJamo(jamo){
    const map = {"ㄲ":"ㄱ","ㄸ":"ㄷ","ㅃ":"ㅂ","ㅆ":"ㅅ","ㅉ":"ㅈ"};
    return map[jamo] || jamo;
  }

  function decomposeChar(ch){
    const code = ch.charCodeAt(0);
    if(code >= 0xAC00 && code <= 0xD7A3){
      const offset = code - 0xAC00;
      const cho = Math.floor(offset / 588);
      const jung = Math.floor((offset % 588) / 28);
      const jong = offset % 28;
      return [normalizeJamo(CHO[cho]), JUNG[jung], JONG[jong]].filter(Boolean);
    }
    if(/^[ㄱ-ㅎ]$/.test(ch)) return [normalizeJamo(ch)];
    return [ch];
  }

  function toSearchUnits(str){
    const units = [];
    for(const ch of String(str || "").trim()){
      units.push(...decomposeChar(ch));
    }
    return units;
  }

  window.createUserListSearchMatcher = function(query){
    const queryUnits = toSearchUnits(query);
    if(!queryUnits.length) return () => true;
    return name => {
      const nameUnits = toSearchUnits(name);
      return queryUnits.every((unit, index) => nameUnits[index] === unit);
    };
  };

  window.userNameMatchesListSearch = (name, query) => createUserListSearchMatcher(query)(name);

  window.getMatchedUserNames = function(q){
    const query = String(q || "").trim();
    if(!query) return [];
    return Object.keys(db)
      .filter(createUserListSearchMatcher(query))
      .sort(userListNameOrder.compare);
  };
})();

/* ===== Coupon main search override: same matching, closed coupons ===== */
(function(){
  let couponSearchBusy = false;

  window.executeSearch = async function(){
    if(couponSearchBusy || document.querySelector("#userContainer .route-loading-note")) return;
    couponSearchBusy = true;

    try{
    const searchInput = document.getElementById("searchInput");
    const q = searchInput ? searchInput.value.trim() : "";

    if(!q){
      await showCustomAlert("유저 이름을 입력해주세요!");
      return;
    }

    const matched = window.getMatchedUserNames ? window.getMatchedUserNames(q) : [];

    if(matched.length === 0){
      await showCustomAlert("존재하지 않는 유저입니다.");
      if(window.rinaCloud?.canCreateCustomers() && await showCustomConfirm("유저를 추가하시겠습니까?")){
        if(!Object.hasOwn(db, q)) await addUser(q, false);
        prepareUserForCouponEntry(q);
        renderExactUser(q, true);
        if(searchInput) searchInput.value = q;
        document.body.classList.remove("lock-scroll");
        const wrap = document.getElementById("wrap");
        if(wrap) wrap.classList.add("top-align");
      }
      return;
    }

    const cont = document.getElementById("userContainer");
    const wrap = document.getElementById("wrap");
    const mainAdd = document.getElementById("mainAddUserArea");

    if(cont) cont.innerHTML = "";
    if(mainAdd) mainAdd.style.display = "none";
    document.body.classList.remove("lock-scroll");
    if(wrap) wrap.classList.add("top-align");

    matched.forEach(name=>{
      prepareUserForCouponEntry(name);
    });

    if(matched.length === 1){
      renderExactUser(matched[0], true);
      if(searchInput) searchInput.value = q;
      return;
    }

    currentFilter = q;

    const title = createCouponListHeading();
    cont.appendChild(title);

    matched.forEach(name=>{
      renderUserCard(cont, name, db[name]);
    });

    cont.classList.remove("slide-in");
    cont.classList.remove("coupon-live-refresh");
    void cont.offsetWidth;
    cont.classList.add("coupon-live-refresh");

    if(typeof updateMainHeaderBackState === "function") updateMainHeaderBackState();
    }finally{
      couponSearchBusy = false;
    }
  };

  try{
    executeSearch = window.executeSearch;
  }catch(_err){}
})();

/* ===== Coupon screen live search like user list ===== */
(function(){
  function renderCouponLiveSearch(){
    const searchInput = document.getElementById("searchInput");
    const cont = document.getElementById("userContainer");
    const wrap = document.getElementById("wrap");
    const mainAdd = document.getElementById("mainAddUserArea");

    if(!searchInput || !cont || cont.querySelector(".route-loading-note")) return;

    const q = searchInput.value.trim();

    // 검색어가 비어도 메인으로 돌아가지 않고 쿠폰 화면 유지
    const matched = q
      ? (window.getMatchedUserNames ? window.getMatchedUserNames(q) : [])
      : Object.keys(db).sort((a,b)=>a.localeCompare(b, "ko-KR"));

    cont.innerHTML = "";
    document.getElementById("couponCardsViewport").scrollTop = 0;
    if(mainAdd) mainAdd.style.display = "none";
    document.body.classList.remove("lock-scroll");
    if(wrap) wrap.classList.add("top-align");

    currentFilter = q;

    const title = createCouponListHeading();
    cont.appendChild(title);

    const exactUser = q && Object.hasOwn(db, q) ? db[q] : null;
    const needsCoupon = exactUser && !window.rinaCloud?.needsDetails(exactUser) && !exactUser.history?.length;

    if(matched.length === 0 || needsCoupon){
      const result = document.createElement("div");
      result.className = "coupon-search-result";
      const empty = document.createElement("div");
      empty.className = "user-list-empty coupon-search-empty";

      const message = document.createElement("span");
      message.textContent = needsCoupon ? "등록된 쿠폰이 없습니다." : "검색 결과가 없습니다.";
      empty.appendChild(message);
      result.appendChild(empty);

      if(q && (needsCoupon ? window.rinaCloud?.canEditCustomers() : window.rinaCloud?.canCreateCustomers())){
        const add = document.createElement("button");
        add.type = "button";
        add.className = "search-btn coupon-search-add";
        add.textContent = "추가하기";
        add.setAttribute("aria-label", needsCoupon ? q + " 쿠폰 추가하기" : q + " 유저 추가하기");
        add.addEventListener("click", async ()=>{
          add.disabled = true;
          let name = q;
          if(Object.hasOwn(db, q)){
            if(!db[q].history?.length){
              db[q].history = [createEmptySet()];
              save();
            }
          }else{
            name = await addUser(q, false);
          }

          if(name && searchInput.value.trim() === q && result.isConnected){
            renderExactUser(name, true, { openLatest: true });
          }
        });
        result.appendChild(add);
      }
      cont.appendChild(result);
    }

    if(matched.length){
      matched.forEach(name=>{
        prepareUserForCouponEntry(name); // 쿠폰은 닫힌 상태 유지
        renderUserCard(cont, name, db[name]);
      });
    }

    cont.classList.remove("slide-in");
    cont.classList.remove("coupon-live-refresh");
    void cont.offsetWidth;
    cont.classList.add("coupon-live-refresh");

    if(typeof updateMainHeaderBackState === "function") updateMainHeaderBackState();
  }

  document.addEventListener("DOMContentLoaded", ()=>{
    const searchInput = document.getElementById("searchInput");
    const searchBtn = document.getElementById("searchBtn");

    if(searchInput){
      searchInput.addEventListener("input", renderCouponLiveSearch);
      searchInput.addEventListener("keydown", e=>{
        if(e.key === "Enter" && !e.isComposing && e.keyCode !== 229){
          e.preventDefault();
          void window.executeSearch();
        }
      });
    }

    if(searchBtn){
      searchBtn.onclick = ()=>{ void window.executeSearch(); };
    }
  });
})();
