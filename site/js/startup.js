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
  safeClick(() => addUserFromMain());
});
