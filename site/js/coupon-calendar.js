(function(){
  const dialog = document.getElementById("couponDateDialog");
  const selection = document.getElementById("couponDateSelection");
  const previous = document.getElementById("couponDatePrevious");
  const next = document.getElementById("couponDateNext");
  const heading = document.getElementById("couponDateMonthToggle");
  const days = document.getElementById("couponDateDays");
  const grid = document.getElementById("couponDateGrid");
  const months = document.getElementById("couponDateMonths");
  const dateLabel = new Intl.DateTimeFormat("ko-KR", { dateStyle: "full" });
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let selected;
  let month;
  let choosingMonth;
  let resolveDate;
  let periodMotion;
  let pressedButton;
  let releaseTimer;

  function calendarDate(year, monthIndex, day = 1){
    const date = new Date(0);
    date.setFullYear(year, monthIndex, day);
    date.setHours(12, 0, 0, 0);
    return date;
  }

  function sameMonth(a, b){
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  }

  function calendarButton(label){
    const button = document.createElement("button");
    button.type = "button";
    const text = document.createElement("span");
    text.className = "coupon-calendar-label";
    text.textContent = label;
    button.append(text);
    return button;
  }

  function renderCalendar(focusDay){
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const period = choosingMonth ? "연도" : "달";
    previous.setAttribute("aria-label", "이전 " + period);
    next.setAttribute("aria-label", "다음 " + period);
    previous.disabled = year === 1 && (choosingMonth || monthIndex === 0);
    next.disabled = year === 9999 && (choosingMonth || monthIndex === 11);
    const periodLabel = choosingMonth ? `${year}년` : `${year}년 ${monthIndex + 1}월`;
    heading.firstElementChild.textContent = periodLabel;
    heading.setAttribute("aria-label", periodLabel + (choosingMonth ? " 날짜 보기" : " 월·연도 선택"));
    heading.setAttribute("aria-expanded", String(choosingMonth));
    days.hidden = choosingMonth;
    months.hidden = !choosingMonth;

    if(choosingMonth){
      const options = document.createDocumentFragment();
      for(let index = 0; index < 12; index++){
        const button = calendarButton(`${index + 1}월`);
        button.dataset.month = index;
        button.setAttribute("aria-pressed", String(index === monthIndex));
        options.append(button);
      }
      months.replaceChildren(options);
      return;
    }

    const focused = focusDay ?? (sameMonth(selected, month) ? selected.getDate() : 1);
    const today = new Date().toDateString();
    const count = calendarDate(year, monthIndex + 1, 0).getDate();
    const cells = document.createDocumentFragment();
    for(let day = 1; day <= count; day++){
      const date = calendarDate(year, monthIndex, day);
      const button = calendarButton(day);
      button.dataset.day = day;
      button.tabIndex = day === focused ? 0 : -1;
      button.setAttribute("aria-label", dateLabel.format(date));
      button.setAttribute("aria-pressed", String(date.toDateString() === selected.toDateString()));
      if(date.toDateString() === today) button.setAttribute("aria-current", "date");
      cells.append(button);
    }
    grid.style.setProperty("--coupon-first-weekday", month.getDay() + 1);
    grid.replaceChildren(cells);
    if(focusDay !== undefined) grid.querySelector("[tabindex='0']").focus({ preventScroll: true });
  }

  function finishPeriodMotion(){
    if(!periodMotion) return;
    const { outgoing, exit, enter } = periodMotion;
    periodMotion = undefined;
    outgoing.remove();
    exit.cancel();
    enter.cancel();
  }

  function changePeriod(newMonth, showMonths, focusDay){
    finishPeriodMotion();
    const current = choosingMonth ? months : days;
    const distance = choosingMonth === showMonths ? Math.sign(newMonth - month) * 16 : 0;
    const outgoing = !reducedMotion.matches && current.animate ? current.cloneNode(true) : null;
    month = newMonth;
    choosingMonth = showMonths;
    renderCalendar(focusDay);
    if(!outgoing) return;

    outgoing.removeAttribute("id");
    for(const duplicate of outgoing.querySelectorAll("[id]")) duplicate.removeAttribute("id");
    outgoing.inert = true;
    outgoing.setAttribute("aria-hidden", "true");
    outgoing.classList.add("coupon-calendar-outgoing");
    const incoming = choosingMonth ? months : days;
    incoming.after(outgoing);

    const frame = (offset, opacity) => ({ transform: `translateX(${offset}px)`, opacity });
    const timing = { duration: 220, easing: "cubic-bezier(.22,.85,.3,1)", fill: "both" };
    const exit = outgoing.animate([frame(0, 1), frame(-distance, 0)], timing);
    const enter = incoming.animate([frame(distance, 0), frame(0, 1)], timing);
    const motion = { outgoing, exit, enter };
    periodMotion = motion;
    void enter.finished.then(() => {
      if(periodMotion === motion) finishPeriodMotion();
    }, () => {});
  }

  function moveMonth(step){
    const amount = choosingMonth ? step * 12 : step;
    changePeriod(calendarDate(month.getFullYear(), month.getMonth() + amount), choosingMonth);
  }

  async function closeCalendar(value = ""){
    if(!dialog.open || dialog.classList.contains("is-closing")) return;
    if(reducedMotion.matches || !dialog.animate){
      dialog.close(value);
      return;
    }
    const { opacity, transform } = getComputedStyle(dialog);
    dialog.classList.add("is-closing");
    dialog.inert = true;
    const exit = dialog.animate(
      [{ opacity, transform }, { opacity: 0, transform: "translateY(8px) scale(.97)" }],
      { duration: 180, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" },
    );
    await exit.finished.catch(() => {});
    if(dialog.open) dialog.close(value);
    exit.cancel();
  }

  function clearPress(){
    clearTimeout(releaseTimer);
    pressedButton?.classList.remove("coupon-calendar-pressed");
    pressedButton = undefined;
  }

  document.addEventListener("pointerdown", event => {
    if(!event.isPrimary || event.button !== 0 || reducedMotion.matches) return;
    const button = event.target.closest("#couponDateDialog button:enabled, .coupon-date-button:enabled");
    if(!button) return;
    clearPress();
    pressedButton = button;
    pressedButton.classList.add("coupon-calendar-pressed");
  });
  window.addEventListener("pointerup", event => {
    if(pressedButton && event.isPrimary) releaseTimer = setTimeout(clearPress, 75);
  });
  window.addEventListener("pointercancel", clearPress);

  previous.addEventListener("click", () => moveMonth(-1));
  next.addEventListener("click", () => moveMonth(1));
  heading.addEventListener("click", () => changePeriod(month, !choosingMonth));
  months.addEventListener("click", event => {
    const button = event.target.closest("button[data-month]");
    if(!button) return;
    const destination = calendarDate(month.getFullYear(), Number(button.dataset.month));
    changePeriod(destination, false, sameMonth(selected, destination) ? selected.getDate() : 1);
  });
  grid.addEventListener("click", event => {
    const button = event.target.closest("button[data-day]");
    if(!button) return;
    selected = calendarDate(month.getFullYear(), month.getMonth(), Number(button.dataset.day));
    selection.textContent = dateLabel.format(selected);
    grid.querySelector("[aria-pressed='true']")?.setAttribute("aria-pressed", "false");
    grid.querySelector("[tabindex='0']").tabIndex = -1;
    button.setAttribute("aria-pressed", "true");
    button.tabIndex = 0;
    button.focus({ preventScroll: true });
  });
  grid.addEventListener("keydown", event => {
    const button = event.target.closest("button[data-day]");
    if(!button) return;
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if(!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const date = calendarDate(month.getFullYear(), month.getMonth(), Number(button.dataset.day) + offsets[event.key]);
    if(date.getFullYear() < 1 || date.getFullYear() > 9999) return;
    if(sameMonth(date, month)){
      const focused = grid.querySelector(`[data-day="${date.getDate()}"]`);
      button.tabIndex = -1;
      focused.tabIndex = 0;
      focused.focus({ preventScroll: true });
    }else{
      changePeriod(calendarDate(date.getFullYear(), date.getMonth()), false, date.getDate());
    }
  });
  dialog.addEventListener("submit", event => {
    event.preventDefault();
    void closeCalendar(event.submitter?.value);
  });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    void closeCalendar();
  });
  dialog.addEventListener("close", () => {
    dialog.inert = false;
    dialog.classList.remove("is-closing");
    clearPress();
    finishPeriodMotion();
    const resolve = resolveDate;
    resolveDate = null;
    resolve?.(dialog.returnValue === "confirm" ? selected : null);
  });

  window.pickCouponDate = function(value){
    if(resolveDate) return Promise.resolve(null);
    const date = new Date(value);
    selected = Number.isNaN(date.getTime()) ? new Date() : date;
    month = calendarDate(selected.getFullYear(), selected.getMonth());
    choosingMonth = false;
    selection.textContent = dateLabel.format(selected);
    dialog.returnValue = "";
    renderCalendar();
    dialog.showModal();
    grid.querySelector("[tabindex='0']").focus({ preventScroll: true });
    return new Promise(resolve => { resolveDate = resolve; });
  };
})();
