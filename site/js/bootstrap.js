{
  // Every published route loads the same app and resolves its assets from a fixed root.
  const base = new URL(location.href);
  base.pathname = base.pathname.replace(/\/(?:users|coupons)(?:\/index\.html)?\/?$/, "/")
    .replace(/index\.html$/, "");
  base.search = base.hash = "";
  document.getElementById("rinaAppBase").href = base.href;
}

if (matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches ||
    navigator.standalone === true) {
  document.documentElement.classList.add("installed-launch");
}
