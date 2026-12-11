window.addEventListener("load", ()=>{
  const splash = document.getElementById("splash");
  const wrap = document.getElementById("wrap");
  if(!splash || !wrap) return;

  /*
    로고 화면 → 메인 화면 전환 안정화
    기존 방식은 splash 제거 후 wrap을 보여줘서 첫 프레임에서 화면이 밀리거나
    뚝 끊기는 느낌이 생길 수 있었음.
    메인 화면을 먼저 제 위치에 깔아두고, splash만 자연스럽게 fade-out 처리.
  */
  wrap.classList.add("main-ready-under-splash");
  wrap.style.transition = "none";
  wrap.style.opacity = "1";
  wrap.style.transform = "translate3d(0,0,0)";

  requestAnimationFrame(()=>{
    requestAnimationFrame(()=>{
      splash.classList.add("fade-out");
    });
  });

  const removeSplash = ()=>{
    splash.removeEventListener("transitionend", removeSplash);
    splash.remove();
    wrap.classList.remove("main-ready-under-splash");
    wrap.style.transition = "opacity .45s ease, transform .45s ease";
    wrap.style.opacity = "1";
    wrap.style.transform = "translate3d(0,0,0)";
  };

  splash.addEventListener("transitionend", removeSplash);
  setTimeout(removeSplash, 1200);
});


document.getElementById("mainUserListBtn").onclick=()=>{ openUserListScreen(); };
document.getElementById("mainAddUserBtn").addEventListener("click", () => {
  void addUserFromMain();
});

{
  let press;
  let missedTap;
  const tapTargets = "button:not(.banner-home-button), .coupon-slot";
  const unavailable = ":disabled, .locked, [aria-disabled='true']";
  function clearMissedTap(){
    clearTimeout(missedTap?.timer);
    missedTap = undefined;
  }
  const clearPress = () => {
    press = undefined;
    clearMissedTap();
  };

  function withinTapRange(touch, start){
    // Surname groups and filters share their hit areas with horizontal gestures.
    const maxSidewaysDrift = start.target.matches(".user-list-group-header, #initialFilterWrap button") ? 9 : 20;
    return touch.identifier === start.id &&
      Math.abs(touch.clientX - start.x) <= maxSidewaysDrift && Math.abs(touch.clientY - start.y) <= 8;
  }

  function canActivateTap({ target, x, y }){
    return !target.matches(unavailable) && !target.closest("[inert]") &&
      target.contains(document.elementFromPoint(x, y));
  }

  document.addEventListener("pointerdown", clearPress, { capture: true, passive: true });
  document.addEventListener("touchstart", event => {
    clearPress();
    if(!event.isTrusted || event.touches.length !== 1) return;
    const target = event.target.closest(tapTargets);
    if(!target || target.matches(unavailable) || target.closest("[inert]")) return;
    const { identifier, clientX, clientY } = event.touches[0];
    press = { target, id: identifier, x: clientX, y: clientY, time: event.timeStamp };
  }, { passive: true });

  document.addEventListener("touchmove", event => {
    if(press && (event.touches.length !== 1 || !withinTapRange(event.touches[0], press))) clearPress();
  }, { passive: true });
  document.addEventListener("touchcancel", clearPress, { passive: true });
  document.addEventListener("scroll", () => {
    press = undefined;
    if(!missedTap?.activated) clearMissedTap();
  }, { capture: true, passive: true });
  document.addEventListener("contextmenu", clearPress, { passive: true });

  document.addEventListener("click", event => {
    const tap = missedTap;
    if(!tap || !event.isTrusted) return;
    const fromTouch = event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents;
    if(!fromTouch && (event.detail === 0 || !tap.target.contains(event.target))) return;
    clearMissedTap();
    if(tap.activated){
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  document.addEventListener("touchend", event => {
    const start = press;
    clearPress();
    if(!start || event.defaultPrevented || event.touches.length ||
        event.timeStamp - start.time > 350) return;
    const touch = event.changedTouches[0];
    if(!touch || !withinTapRange(touch, start)) return;
    const tap = { target: start.target, x: touch.clientX, y: touch.clientY, activated: false };
    if(!canActivateTap(tap)) return;
    // Allow the native click first. Recover only a missed tap, on the same control.
    missedTap = tap;
    tap.timer = setTimeout(() => {
      if(!canActivateTap(tap)){
        clearMissedTap();
        return;
      }
      tap.activated = true;
      tap.target.click();
      // Ignore a late native click from this touch, but accept the next deliberate press.
      tap.timer = setTimeout(() => {
        if(missedTap === tap) clearMissedTap();
      }, 325);
    }, 55);
  }, { passive: true });
}
