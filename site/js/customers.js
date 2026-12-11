/* ======================
      DB 관리
====================== */
var STORAGE_KEY="coupon_multiuser_final_v5";
var COUPON_COUNT=10;
var db={};
var currentFilter="";
var isAlertOpen=false;
var userListEditMode=false;
var userListInitialFilter="all";

function load(){
  try{
    let raw=localStorage.getItem(STORAGE_KEY);
    db = raw ? JSON.parse(raw) : {};
  }catch{
    db={};
  }
}
function save(){ window.rinaCloud?.save(); }

/* ======================
  유저/세트 생성
====================== */
function createEmptySet(){
  return {
    coupons:Array.from({length:COUPON_COUNT},()=>({bought:false,memo:""})),
    collapsed:false,
    createdAt:new Date().toISOString(),
    editing:false
  };
}
function ensureUser(name){
  if(!Object.hasOwn(db, name)){
    Object.defineProperty(db, name, {
      value: {history: [], totalMemo: ""},
      enumerable: true,
      writable: true,
      configurable: true,
    });
    refreshUserListEditButton();
  }
}
function isAllChecked(set){
  return set.coupons.every(c=>c.bought);
}
function getInitialConsonant(name){
  if(!name) return "";
  const ch = name.trim().charAt(0);
  const code = ch.charCodeAt(0) - 44032;
  if(code < 0 || code > 11171) return ch;
  const cho = ["ㄱ","ㄲ","ㄴ","ㄷ","ㄸ","ㄹ","ㅁ","ㅂ","ㅃ","ㅅ","ㅆ","ㅇ","ㅈ","ㅉ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];
  const initial = cho[Math.floor(code / 588)];
  if(initial === "ㄲ") return "ㄱ";
  if(initial === "ㄸ") return "ㄷ";
  if(initial === "ㅃ") return "ㅂ";
  if(initial === "ㅆ") return "ㅅ";
  if(initial === "ㅉ") return "ㅈ";
  return initial;
}
function formatCouponCheckedDate(value){
  if(!value) return "";
  const d = new Date(value);
  if(isNaN(d.getTime())) return "";
  const m = String(d.getMonth()+1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return m + "<br>" + day;
}
function setCouponChecked(coupon, checked){
  coupon.bought = checked;
  if(checked){
    coupon.checkedAt = new Date().toISOString();
  }else{
    delete coupon.checkedAt;
  }
}
function focusCouponSet(user, targetIdx){
  if(!user || !Array.isArray(user.history)) return;
  user.history.forEach((s, idx)=>{
    s.collapsed = idx !== targetIdx;
    if(idx !== targetIdx) s.editing = false;
  });
}

function prepareUserForCouponEntry(name){
  const user = db[name];
  if(!user || !Array.isArray(user.history)) return;
  user.history.forEach((set)=>{
    set.collapsed = true;
    set.editing = false;
  });
}

const mobileCouponFold = matchMedia("(max-width: 600px), (hover: none) and (pointer: coarse)");
const reduceCouponMotion = matchMedia("(prefers-reduced-motion: reduce)");
let activeCouponFold;

function finishCouponFold(){
  if(!activeCouponFold) return;
  const { card, animations } = activeCouponFold;
  activeCouponFold = undefined;
  card.classList.remove("coupon-fold-in-progress");
  for(const animation of animations) animation.cancel();
  document.documentElement.classList.remove("coupon-fold-active");
}

window.addEventListener("resize", finishCouponFold, {passive:true});
reduceCouponMotion.addEventListener("change", finishCouponFold);

function updateCouponDisclosure(toggle, wrap, isOpen){
  if(!isOpen && wrap.contains(document.activeElement)) toggle.focus({preventScroll:true});
  wrap.inert = !isOpen;
  toggle.setAttribute("aria-expanded", String(isOpen));
  toggle.querySelector(".coupon-toggle-label").textContent = isOpen ? "쿠폰 닫기" : "쿠폰 열기";
}

function animateCouponFold(toggle, wrap, isOpen){
  const card = wrap.parentElement;
  const userCard = card.closest(".user-card");
  let from = isOpen ? 0 : 1;
  if(activeCouponFold?.card === card){
    const previous = activeCouponFold;
    const progress = previous.animations[0].effect.getComputedTiming().progress ?? 0;
    from = previous.from + (previous.to - previous.from) * progress;
    for(const animation of previous.animations) animation.cancel();
  }else{
    finishCouponFold();
    card.classList.add("coupon-fold-composited", "coupon-fold-in-progress");
    document.documentElement.classList.add("coupon-fold-active");
  }
  updateCouponDisclosure(toggle, wrap, isOpen);

  // Lay out the full card once and move the visible content below it on the compositor.
  const height = wrap.offsetHeight;
  const style = getComputedStyle(card);
  const foldedPadding = parseFloat(style.getPropertyValue("--coupon-folded-padding"));
  const lift = Math.max(0, height + parseFloat(style.paddingBlockEnd) - foldedPadding);
  const cardRadius = style.borderTopLeftRadius;
  const userRadius = getComputedStyle(userCard).borderTopLeftRadius;
  const following = [];
  const limit = 2 * window.innerHeight + lift;
  const workspace = document.getElementById("wrap");
  for(let row = card; row && row !== workspace; row = row.parentElement){
    for(let next = row.nextElementSibling; next; next = next.nextElementSibling){
      const bounds = next.getBoundingClientRect();
      if(bounds.top > limit) break;
      if(bounds.height && bounds.bottom >= 0) following.push(next);
    }
  }

  const to = isOpen ? 1 : 0;
  const timing = {
    duration: Math.max(100, Math.abs(to - from) * (isOpen ? 340 : 310)),
    easing: "cubic-bezier(.24,.68,.3,1)",
    fill: "both",
  };
  const clip = (element, amount, radius = "0px") => element.animate([from, to].map(reveal => ({
    clipPath: `inset(0 0 ${amount * (1 - reveal)}px 0 round ${radius})`,
  })), timing);
  const animations = [
    clip(wrap, height),
    clip(card, lift, cardRadius),
    clip(userCard, lift, userRadius),
    ...following.map(element => element.animate([from, to].map(reveal => ({
      transform: `translateY(${lift * (reveal - 1)}px)`,
    })), timing)),
  ];

  const motion = { card, animations, from, to };
  activeCouponFold = motion;
  void animations[0].finished.then(() => {
    if(activeCouponFold === motion) finishCouponFold();
  }, () => {});
}

function setCouponDisclosure(toggle, wrap, isOpen, animate = false){
  if(animate && mobileCouponFold.matches && !reduceCouponMotion.matches &&
     wrap.closest(".user-card") && wrap.animate && CSS.supports("clip-path", "inset(0)")){
    animateCouponFold(toggle, wrap, isOpen);
    return;
  }
  if(activeCouponFold?.card === wrap.parentElement) finishCouponFold();
  wrap.parentElement?.classList.remove("coupon-fold-composited");
  updateCouponDisclosure(toggle, wrap, isOpen);
}

function focusRenderedCouponSet(user, setIdx, currentCard){
  focusCouponSet(user, setIdx);
  if(!currentCard.parentElement) return;
  for(const card of currentCard.parentElement.children){
    if(card === currentCard) continue;
    setCouponDisclosure(card.querySelector(".coupon-toggle-btn"), card.querySelector(".collapsible"), false);
  }
}

/* ======================
      유저 추가
====================== */
async function addUser(name, shouldRender=true){
  if(!window.rinaCloud?.canCreateCustomers()) return "";
  if(!name) return "";
  name=name.trim();
  if(!name) return "";

  let names=Object.keys(db);
  let final=name;

  function getNumberedName(base){
    let n=2;
    let candidate=base+" ["+n+"]";
    while(names.includes(candidate)){
      n++;
      candidate=base+" ["+n+"]";
    }
    return candidate;
  }

  function getUniqueName(base){
    let candidate=base;
    let n=2;
    while(names.includes(candidate)){
      candidate=base+" ["+n+"]";
      n++;
    }
    return candidate;
  }

  if(names.includes(final)){
    const askAlias = await showCustomConfirm("\uB3D9\uC77C \uC774\uB984\uC758 \uC720\uC800\uAC00 \uC788\uC2B5\uB2C8\uB2E4.\n\uAD6C\uBD84\uC744 \uC704\uD574 \uBCC4\uCE6D(\uBA54\uBAA8)\uB97C \uC785\uB825\uD558\uC2DC\uACA0\uC2B5\uB2C8\uAE4C?");
    let aliasApplied = false;

    if(askAlias){
      const aliasRaw = await showCustomPrompt("\uBCC4\uCE6D(\uBA54\uBAA8)\uC744 \uC785\uB825\uD574\uC8FC\uC138\uC694.\n\uBE44\uC6CC\uB450\uACE0 \uD655\uC778\uD558\uBA74 \uC790\uB3D9 \uB118\uBC84\uB9C1\uC774 \uBD80\uC5EC\uB429\uB2C8\uB2E4.", "");
      const alias = aliasRaw ? aliasRaw.trim() : "";
      if(alias){
        final = getUniqueName(name+" ["+alias+"]");
        aliasApplied = true;
      }
    }

    if(!aliasApplied){
      final = getNumberedName(name);
      await showCustomAlert("\uB3D9\uBA85\uC774\uC778\uC774 \uC788\uC5B4 '"+final+"' \uC73C\uB85C \uB4F1\uB85D\uD569\uB2C8\uB2E4.");
    }
  }

  ensureUser(final);
  db[final].history.push(createEmptySet());
  save();

  if(shouldRender) renderUsers(final,true);
  return final;
}

async function addUserFromMain(){
  const input = document.getElementById("addUserInput");
  const button = document.getElementById("mainAddUserBtn");
  if(button.disabled) return;
  const v = input.value.trim();
  if(!v){
    await showCustomAlert("\uC720\uC800 \uC774\uB984\uC744 \uC785\uB825\uD574\uC8FC\uC138\uC694!");
    return;
  }

  button.disabled = true;
  try{
    const addedName = await addUser(v, false);
    if(!addedName) return;
    renderExactUser(addedName, true, { openLatest: true });
    input.value = "";
  }finally{
    button.disabled = false;
  }
}

document.getElementById("addUserInput").addEventListener("keydown",e=>{
  if(e.key==="Enter" && !e.isComposing) void addUserFromMain();
});

/* 날짜 */
function formatDate(s){
  let d=new Date(s);
  let y=d.getFullYear(), m=d.getMonth()+1, dd=d.getDate();
  return `${y}-${m<10?"0"+m:m}-${dd<10?"0"+dd:dd}`;
}

/* ======================
   메인 렌더링
====================== */
function createCouponListHeading(){
  const template = document.getElementById("couponListHeading");
  return template.content.firstElementChild.cloneNode(true);
}

function renderUsers(filter,animate=true){
  if(filter===undefined) filter=currentFilter;
  currentFilter=filter;

  const cont=document.getElementById("userContainer");
  const wrap=document.getElementById("wrap");

  cont.innerHTML="";
  wrap.classList.remove("top-align");

  let names=Object.keys(db).sort();
  let found=false;


// Fuzzy search sorting
let filteredNames = names.map(n=>{
    let score=0;
    let q = filter;
    if(!q) score=0;
    else {
        if(n===q) score=100;
        else {
            if(n.includes(q)) score+=5;
            if(q.includes(n)) score+=5;
            // simple consonant match
            let c1 = n.replace(/[^ㄱ-ㅎ]/g,"");
            let c2 = q.replace(/[^ㄱ-ㅎ]/g,"");
            if(c1 && c2 && c1.includes(c2)) score+=3;
        }
    }
    return {name:n,score};
}).filter(item=>{
    if(filter) return item.score>0;
    return true;
}).sort((a,b)=>b.score-a.score);

filteredNames.forEach(obj=>{
    let name=obj.name;
    /* coupon search entry collapsed guard */
    if(filter) prepareUserForCouponEntry(name);
    found=true;
    let user=db[name];
    renderUserCard(cont, name, user);
});


  document.getElementById("mainAddUserArea").style.display = found?"none":"flex";
  document.body.classList.toggle("lock-scroll",!found);
  wrap.classList.toggle("top-align",found);

  if(found){
    const title = createCouponListHeading();
    cont.prepend(title);
  }

  if(animate){
    cont.classList.remove("slide-in");
    cont.classList.remove("coupon-live-refresh");
    void cont.offsetWidth;
    cont.classList.add("coupon-live-refresh");
  }

  updateMainHeaderBackState();
}

/* ======================
 쿠폰 세트 렌더링
====================== */
function renderUserCard(container,name,user){
  let card=document.createElement("div");
  card.className="user-card user-card-grouped";

  let header=document.createElement("div");
  header.className="user-header user-main-header";

  let left=document.createElement("div");
  left.className="user-header-left";

  let nm=document.createElement("div");
  nm.className="user-name";
  nm.textContent=name;
  left.appendChild(nm);

  header.appendChild(left);

  let right=document.createElement("div");
  right.className="user-header-right";

  if(window.rinaCloud?.needsDetails(user)){
    card.classList.add("cloud-summary");
    const load = document.createElement("button");
    load.type = "button";
    load.className = "cloud-card-load";
    load.textContent = "쿠폰 불러오기";
    load.setAttribute("aria-label", name + " 쿠폰 불러오기");
    load.onclick = async () => {
      load.disabled = true;
      load.textContent = "불러오는 중…";
      try{
        const latestName = await window.rinaCloud.hydrate(user);
        if(!card.isConnected || db[latestName] !== user) return;
        if(latestName !== name && currentFilter === name){
          currentFilter = latestName;
          const search = document.getElementById("searchInput");
          if(search.value.trim() === name) search.value = latestName;
        }
        const content = document.createDocumentFragment();
        renderUserCard(content, latestName, user);
        stageRouteStack(content);
        card.replaceWith(content);
      }catch(error){
        window.rinaCloud.report(error);
        load.textContent = "다시 불러오기";
        load.disabled = false;
      }
    };
    right.appendChild(load);
    header.appendChild(right);
    card.appendChild(header);
    container.appendChild(card);
    return;
  }

  const latestSet=user.history[user.history.length-1];
  if(latestSet && isAllChecked(latestSet)){
    let btn=document.createElement("button");
    btn.className="search-btn new-set-btn appear coupon-add-btn";
    btn.textContent="쿠폰 추가";

    btn.onclick=()=>{
      const newSet = createEmptySet();
      user.history.push(newSet);
      latestSet.collapsed = true;
      save();
      renderUsers(currentFilter,true);
    };

    right.appendChild(btn);
  }

  header.appendChild(right);
  card.appendChild(header);

  let setsWrap=document.createElement("div");
  setsWrap.className="coupon-sets-wrap";

  for(let i=user.history.length-1;i>=0;i--){
    renderCouponSet(setsWrap,name,user,i);
  }

  card.appendChild(setsWrap);
  container.appendChild(card);
}

function renderCouponSet(container,name,user,setIdx){
  const set=user.history[setIdx];
  const allDone=isAllChecked(set);

  let cc=document.createElement("div");
  cc.className="coupon-card coupon-set-card";
  if(allDone){
    cc.classList.add("coupon-card-done");
  }

  let top=document.createElement("div");
  top.className="coupon-top-bar coupon-set-top";

  let info=document.createElement("div");
  info.className="coupon-set-info";

  let titleWrap=document.createElement("div");
  titleWrap.className="coupon-set-title-wrap";

  let title=document.createElement("div");
  title.className="coupon-set-title";
  title.textContent=`쿠폰 #${setIdx+1}`;
  titleWrap.appendChild(title);

  if(allDone){
    let clear=document.createElement("div");
    clear.className="coupon-clear-label";
    clear.textContent="클리어";
    titleWrap.appendChild(clear);
  }

  info.appendChild(titleWrap);
  top.appendChild(info);

  let rightTools=document.createElement("div");
  rightTools.className="coupon-set-right-tools";

  let dateWrap=document.createElement("div");
  dateWrap.className="coupon-set-date-wrap";

  let date=document.createElement("div");
  date.className="coupon-set-date";
  date.textContent=formatDate(set.createdAt);
  dateWrap.appendChild(date);
  rightTools.appendChild(dateWrap);

  let toggle=document.createElement("button");
  toggle.className="search-btn coupon-toggle-btn";
  toggle.style.display="flex";
  toggle.style.alignItems="center";
  toggle.style.gap="6px";

  let label=document.createElement("span");
  label.className = "coupon-toggle-label";
  toggle.appendChild(label);

  let arrow=document.createElement("div");
  arrow.className="toggle-arrow";
  arrow.setAttribute("aria-hidden", "true");
  toggle.appendChild(arrow);

  rightTools.appendChild(toggle);
  top.appendChild(rightTools);
  cc.appendChild(top);

  let wrap=document.createElement("div");
  wrap.className="collapsible";

  function setOpen(isOpen, animate = false){
    set.collapsed = !isOpen;
    setCouponDisclosure(toggle, wrap, isOpen, animate);
  }

  const content = document.createElement("div");
  content.className = "coupon-content";

  let grid=document.createElement("div");
  grid.className="coupon-grid";

  function syncDoneVisualState(isDone){
    cc.classList.toggle("coupon-card-done", isDone);

    let clearLabel = titleWrap.querySelector(".coupon-clear-label");
    if(isDone){
      if(!clearLabel){
        clearLabel = document.createElement("div");
        clearLabel.className = "coupon-clear-label";
        clearLabel.textContent = "\uD074\uB9AC\uC5B4";
        titleWrap.appendChild(clearLabel);
      }
    }else if(clearLabel){
      clearLabel.remove();
    }

    if(setIdx === user.history.length - 1){
      const userCard = cc.closest(".user-card");
      if(userCard){
        if(isDone){
          ensureCouponAddButtonForUserCard(userCard, user);
        }else{
          const addBtn = userCard.querySelector(".coupon-add-btn");
          if(addBtn) addBtn.remove();
        }
      }
    }

    if(!isDone){
      // 클리어 해제 시 편집 중이면 버튼을 유지하고, 수동 저장 후에만 제거한다.
      if(!set.editing){
        const editBox = cc.querySelector(".coupon-edit-bottom");
        if(editBox) editBox.remove();
      }
      grid.querySelectorAll(".coupon-slot").forEach(el=>el.classList.remove("locked"));
    }
  }

  set.coupons.forEach((c,i)=>{
    let slot=document.createElement("div");
    slot.className="coupon-slot"+(c.bought?" checked":"");
    slot.innerHTML = c.bought ? (formatCouponCheckedDate(c.checkedAt) || "✓") : (i===9 ? "액상<br>한병" : (i+1));

    if(allDone && !set.editing){
      slot.classList.add("locked");
    }

    slot.onclick=(e)=>{
      e.preventDefault();
      e.stopPropagation();
      if(!window.rinaCloud?.canEditCustomers() || (isAllChecked(set) && !set.editing)) return;

      setCouponChecked(c, !c.bought);
      slot.classList.toggle("checked", c.bought);
      slot.innerHTML = c.bought ? (formatCouponCheckedDate(c.checkedAt) || "✓") : (i===9 ? "액상<br>한병" : (i+1));

      const after = isAllChecked(set);
      syncDoneVisualState(after);
      if(after && !set.editing){
        cc.classList.add("coupon-card-done");

        if(!titleWrap.querySelector(".coupon-clear-label")){
          const clear = document.createElement("div");
          clear.className = "coupon-clear-label";
          clear.textContent = "클리어";
          titleWrap.appendChild(clear);
        }

        // 최신 쿠폰이 방금 클리어된 경우, 전체 재렌더 없이 쿠폰 추가 버튼 표시
        if(setIdx === user.history.length - 1){
          ensureCouponAddButtonForUserCard(cc.closest(".user-card"), user);
        }

        grid.querySelectorAll(".coupon-slot").forEach(el=>el.classList.add("locked"));

        mg.querySelectorAll("textarea").forEach(ta=>{
          ta.disabled = true;
          ta.oninput = null;
        });
        total.disabled = true;
        total.oninput = null;

        if(!mem.querySelector(".coupon-edit-bottom")){
          const ed = document.createElement("div");
          ed.className = "edit-controls appear coupon-edit-bottom";

          const eb = document.createElement("button");
          eb.className = "search-btn coupon-edit-btn";
          eb.textContent = "쿠폰 편집";
          eb.onclick = async (ev)=>{
            ev.preventDefault();
            ev.stopPropagation();
            if(!await showCustomConfirm("쿠폰 내용을 수정하시겠습니까?")) return;

            focusRenderedCouponSet(user, setIdx, cc);
            set.editing = true;
            setOpen(true);
            grid.querySelectorAll(".coupon-slot").forEach(el=>el.classList.remove("locked"));
            mg.querySelectorAll(".memo-item textarea").forEach((ta, idx)=>{
              ta.disabled = false;
              ta.oninput = event=>{
                if(set.coupons[idx]){
                  set.coupons[idx].memo = event.target.value;
                  save();
                }
              };
            });
            total.disabled = false;
            total.oninput = event=>{
              user.totalMemo = event.target.value;
              save();
            };

            let dateInput = ed.querySelector(".coupon-date-input");
            if(!dateInput){
              dateInput = document.createElement("input");
              dateInput.type = "date";
              dateInput.className = "coupon-date-input";
              ed.insertBefore(dateInput, eb);
            }
            dateInput.value = formatDate(set.createdAt);
            dateInput.oninput = event=>{
              if(!event.target.value) return;
              const base = new Date(set.createdAt);
              const next = new Date(event.target.value + "T00:00:00");
              if(!isNaN(next.getTime())){
                next.setHours(base.getHours(), base.getMinutes(), base.getSeconds(), base.getMilliseconds());
                set.originalCreatedAt ??= set.createdAt;
                set.createdAt = next.toISOString();
                date.textContent = formatDate(set.createdAt);
                save();
              }
            };
            eb.textContent = "수정 저장";
            eb.onclick = async (saveEv)=>{
              saveEv.preventDefault();
              saveEv.stopPropagation();
              if(!await showCustomConfirm("수정 내용을 저장하시겠습니까?")) return;
              set.editing = false;
              if(dateInput) dateInput.remove();
              eb.textContent = "쿠폰 편집";
              grid.querySelectorAll(".coupon-slot").forEach(el=>el.classList.add("locked"));
              mg.querySelectorAll(".memo-item textarea").forEach(ta=>{ ta.disabled = true; ta.oninput = null; });
              total.disabled = true;
              total.oninput = null;
              const doneNow = isAllChecked(set);
              if(!doneNow){
                grid.querySelectorAll(".coupon-slot").forEach(el=>el.classList.remove("locked"));
                mg.querySelectorAll(".memo-item textarea").forEach((ta, idx)=>{
                  ta.disabled = false;
                  ta.oninput = event=>{
                    if(set.coupons[idx]){
                      set.coupons[idx].memo = event.target.value;
                      save();
                    }
                  };
                });
                total.disabled = false;
                total.oninput = event=>{
                  user.totalMemo = event.target.value;
                  save();
                };
              }
              setOpen(true);
              syncDoneVisualState(doneNow);
              save();
            };
            save();
          };

          ed.appendChild(eb);
          mem.appendChild(ed);
        }
      }
      save();
    };

    grid.appendChild(slot);
  });

  content.appendChild(grid);

  let mem=document.createElement("div");
  mem.className="memo-section";

  let mg=document.createElement("div");
  mg.className="memo-grid";

  set.coupons.forEach((c,i)=>{
    let mi=document.createElement("div");
    mi.className="memo-item";

    let lbl=document.createElement("div");
    lbl.className="memo-item-label";
    lbl.textContent="#"+(i+1)+" 메모";

    let ta=document.createElement("textarea");
    ta.value=c.memo;
    ta.disabled=(allDone && !set.editing);

    if(!ta.disabled){
      ta.oninput=e=>{
        c.memo=e.target.value;
        save();
      };
    }

    mi.appendChild(lbl);
    mi.appendChild(ta);
    mg.appendChild(mi);
  });

  mem.appendChild(mg);

  let totalLbl=document.createElement("div");
  totalLbl.className="total-memo-label";
  totalLbl.textContent="# 통합 메모";

  let total=document.createElement("textarea");
  total.className="total-memo";
  total.value=user.totalMemo;
  total.disabled=(allDone && !set.editing);

  if(!total.disabled){
    total.oninput=e=>{
      user.totalMemo=e.target.value;
      save();
    };
  }

  mem.appendChild(totalLbl);
  mem.appendChild(total);

  if(allDone){
    let ed=document.createElement("div");
    ed.className="edit-controls appear coupon-edit-bottom";

    if(set.editing){
      let dateInput=document.createElement("input");
      dateInput.type="date";
      dateInput.className="coupon-date-input";
      dateInput.value=formatDate(set.createdAt);
      dateInput.oninput=e=>{
        if(!e.target.value) return;
        const base=new Date(set.createdAt);
        const next=new Date(e.target.value+"T00:00:00");
        if(!isNaN(next.getTime())){
          next.setHours(base.getHours(), base.getMinutes(), base.getSeconds(), base.getMilliseconds());
          set.originalCreatedAt ??= set.createdAt;
          set.createdAt=next.toISOString();
          save();
        }
      };
      ed.appendChild(dateInput);
    }

    let eb=document.createElement("button");
    eb.className="search-btn coupon-edit-btn";
    eb.textContent=set.editing?"수정 저장":"쿠폰 편집";

    eb.onclick=async (e)=>{
      e.preventDefault();
      e.stopPropagation();

      const syncCurrentEditDom = (isEditing)=>{
        setOpen(true);

        grid.querySelectorAll(".coupon-slot").forEach(slot=>{
          slot.classList.toggle("locked", isAllChecked(set) && !isEditing);
        });

        mg.querySelectorAll(".memo-item textarea").forEach((ta, idx)=>{
          ta.disabled = isAllChecked(set) && !isEditing;
          ta.oninput = ev=>{
            if(set.coupons[idx]){
              set.coupons[idx].memo = ev.target.value;
              save();
            }
          };
        });

        total.disabled = isAllChecked(set) && !isEditing;
        total.oninput = ev=>{
          user.totalMemo = ev.target.value;
          save();
        };

        let dateInput = ed.querySelector(".coupon-date-input");
        if(isEditing){
          if(!dateInput){
            dateInput = document.createElement("input");
            dateInput.type = "date";
            dateInput.className = "coupon-date-input";
            ed.insertBefore(dateInput, eb);
          }
          dateInput.value = formatDate(set.createdAt);
          dateInput.oninput = ev=>{
            if(!ev.target.value) return;
            const base = new Date(set.createdAt);
            const next = new Date(ev.target.value + "T00:00:00");
            if(!isNaN(next.getTime())){
              next.setHours(base.getHours(), base.getMinutes(), base.getSeconds(), base.getMilliseconds());
              set.originalCreatedAt ??= set.createdAt;
              set.createdAt = next.toISOString();
              date.textContent = formatDate(set.createdAt);
              save();
            }
          };
          eb.textContent = "수정 저장";
        }else{
          if(dateInput) dateInput.remove();
          eb.textContent = "쿠폰 편집";
        }
      };

      if(!set.editing){
        if(!await showCustomConfirm("쿠폰 내용을 수정하시겠습니까?")) return;
        focusRenderedCouponSet(user, setIdx, cc);
        set.editing = true;
        syncCurrentEditDom(true);
      }else {
        if(!await showCustomConfirm("수정 내용을 저장하시겠습니까?")) return;
        focusRenderedCouponSet(user, setIdx, cc);
        set.editing = false;
        syncCurrentEditDom(false);
        syncDoneVisualState(isAllChecked(set));
      }
      save();
    };

    ed.appendChild(eb);
    mem.appendChild(ed);
  }

  content.appendChild(mem);
  wrap.appendChild(content);
  if(!window.rinaCloud?.canEditCustomers()){
    content.querySelectorAll("textarea").forEach(field=>{ field.readOnly = true; });
  }
  setOpen(!set.collapsed);
  cc.appendChild(wrap);
  container.appendChild(cc);

  function handleCouponSetToggle(e, fromCard){
    if(e){
      if(fromCard){
        const t = e.target;
        if(t && t.closest("button, input, textarea, .coupon-slot, .memo-section, .edit-controls, .coupon-date-input")){
          return;
        }
      }
      e.preventDefault();
      e.stopPropagation();
    }
    setOpen(set.collapsed, true);
  }

  toggle.onclick=(e)=>handleCouponSetToggle(e, false);
  top.onclick=(e)=>handleCouponSetToggle(e, true);
}

/* ======================
       검색
====================== */
function getMatchedUserNames(q){
  const query = (q || "").trim();
  const names = Object.keys(db).sort();
  if(!query) return [];

  return names.map(n=>{
    let score = 0;
    if(n === query) score = 100;
    else {
      if(n.includes(query)) score += 5;
      if(query.includes(n)) score += 5;
      const c1 = n.replace(/[^ㄱ-ㅎ]/g, "");
      const c2 = query.replace(/[^ㄱ-ㅎ]/g, "");
      if(c1 && c2 && c1.includes(c2)) score += 3;
    }
    return {name:n, score};
  }).filter(item=>item.score > 0).sort((a,b)=>b.score-a.score).map(item=>item.name);
}

function restoreViewportAfterDialog(scrollX, scrollY){
  requestAnimationFrame(()=>{
    window.scrollTo(scrollX, scrollY);
    setTimeout(()=>window.scrollTo(scrollX, scrollY), 0);
  });
}

async function executeSearch(){
  const searchInput = document.getElementById("searchInput");
  const q = searchInput.value.trim();
  if(!q){ await showCustomAlert("유저 이름을 입력해주세요!"); return; }

  const beforeScrollX = window.scrollX;
  const beforeScrollY = window.scrollY;
  const matchedNames = getMatchedUserNames(q);

  if(matchedNames.length === 0){
    await showCustomAlert("존재하지 않는 유저입니다.");
    restoreViewportAfterDialog(beforeScrollX, beforeScrollY);

    const addConfirm = await showCustomConfirm("유저를 추가하시겠습니까?");
    restoreViewportAfterDialog(beforeScrollX, beforeScrollY);

    if(!addConfirm){
      searchInput.value = q;
      return;
    }

    ensureUser(q);
    db[q].history.push(createEmptySet());
    save();
    searchInput.value = q;
    renderExactUser(q, true);
    return;
  }

  matchedNames.forEach(name=>prepareUserForCouponEntry(name));
  renderUsers(q,true);
  document.body.classList.remove('lock-scroll');
  document.getElementById('wrap').classList.add('top-align');
}

document.getElementById("searchBtn").onclick=()=>{ void executeSearch(); };
