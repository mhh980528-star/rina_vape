const desktopListScroll = matchMedia("(hover: hover) and (pointer: fine)");

function listScrollSurface(screen){
  if(screen === "list"){
    return document.getElementById(desktopListScroll.matches ? "userListScreen" : "userCardsViewport");
  }
  if(screen === "coupon" && !desktopListScroll.matches) return document.getElementById("couponCardsViewport");
  return document.scrollingElement;
}

(() => {
  const form = document.getElementById("desktopListSearch");
  const field = form.querySelector("input");
  const userScreen = document.getElementById("userListScreen");
  const searches = [
    [document.getElementById("userListSearchInput"), document.getElementById("userListSearchBtn")],
    [document.getElementById("searchInput"), document.getElementById("searchBtn")],
  ].map(([input, button]) => ({ input, button, box: input.parentElement }));
  let current;
  let frame;

  function refresh(){
    frame = undefined;
    const next = userScreen.classList.contains("active") ? searches[0]
      : document.body.classList.contains("coupon-view-active") ? searches[1] : null;
    if(next && (next !== current || !form.contains(document.activeElement))){
      field.value = next.input.value;
    }
    current = next;
    form.inert = !desktopListScroll.matches || !current ||
      document.body.matches(".cloud-locked, .customer-access-denied, .custom-dialog-open") ||
      document.documentElement.classList.contains("rina-route-moving") ||
      Boolean(document.querySelector("dialog[open]")) ||
      (current.box.getBoundingClientRect().bottom > 0 && !form.contains(document.activeElement));
  }

  function requestRefresh(){
    if(!desktopListScroll.matches && form.inert) return;
    frame ??= requestAnimationFrame(refresh);
  }

  field.addEventListener("input", () => {
    if(!current || form.inert) return;
    current.input.value = field.value;
    current.input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if(!form.inert) current.button.click();
  });
  form.addEventListener("focusout", requestRefresh);
  for(const {input} of searches) input.addEventListener("input", requestRefresh);

  window.addEventListener("scroll", requestRefresh, { capture: true, passive: true });
  window.addEventListener("resize", requestRefresh, { passive: true });
  desktopListScroll.addEventListener("change", requestRefresh);

  const sizes = new ResizeObserver(requestRefresh);
  sizes.observe(document.getElementById("wrap"));
  sizes.observe(userScreen.querySelector(".user-list-inner"));

  const state = new MutationObserver(requestRefresh);
  for(const element of [document.body, document.documentElement, userScreen]){
    state.observe(element, { attributes: true, attributeFilter: ["class"] });
  }
  for(const dialog of document.querySelectorAll("dialog")){
    state.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  }
  requestRefresh();
})();
