(function(){
  if(window.showCustomAlert && window.showCustomConfirm && window.showCustomPrompt) return;

  let queue = Promise.resolve();
  let dom = null;
  let activeResolver = null;
  let requireConfirmation = false;
  let activeType = "alert";

  function nextTick(fn){
    requestAnimationFrame(()=>requestAnimationFrame(fn));
  }

  function ensureDom(){
    if(dom) return dom;

    const overlay = document.createElement("div");
    overlay.className = "custom-dialog-overlay";
    overlay.setAttribute("aria-hidden", "true");

    const box = document.createElement("div");
    box.className = "custom-dialog-box";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");

    const head = document.createElement("div");
    head.className = "custom-dialog-head";
    const title = document.createElement("span");
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "custom-dialog-close";
    closeBtn.classList.add("rv-text-close");
    closeBtn.setAttribute("aria-label", "닫기");
    const closeSizingText = document.createElement("span");
    closeSizingText.textContent = "닫기";
    closeSizingText.setAttribute("aria-hidden", "true");
    closeBtn.append(closeSizingText);
    closeBtn.hidden = true;
    head.append(title, closeBtn);

    const body = document.createElement("div");
    body.className = "custom-dialog-body";

    const message = document.createElement("div");
    message.className = "custom-dialog-message";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "custom-dialog-input";
    input.style.display = "none";

    const actions = document.createElement("div");
    actions.className = "custom-dialog-actions";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "custom-dialog-btn cancel";
    cancelBtn.textContent = "취소";

    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "custom-dialog-btn ok";
    okBtn.textContent = "확인";

    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    body.appendChild(message);
    body.appendChild(input);
    box.appendChild(head);
    box.appendChild(body);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    function closeWith(kind){
      if(!activeResolver || (requireConfirmation && kind !== "ok")) return;
      const resolver = activeResolver;
      activeResolver = null;

      overlay.classList.remove("show");
      overlay.classList.add("closing");
      overlay.setAttribute("aria-hidden", "true");

      const value =
        activeType === "alert" ? true :
        activeType === "confirm" ? (kind === "dismiss" ? null : kind === "ok") :
        (kind === "ok" ? input.value : null);

      setTimeout(()=>{
        overlay.classList.remove("closing");
        document.body.classList.remove("custom-dialog-open");
        resolver(value);
      }, 230);
    }

    closeBtn.addEventListener("click", ()=>closeWith("dismiss"));
    cancelBtn.addEventListener("click", ()=>closeWith("cancel"));
    okBtn.addEventListener("click", ()=>closeWith("ok"));
    overlay.addEventListener("click", (e)=>{
      if(e.target !== overlay) return;
      closeWith(closeBtn.hidden ? "cancel" : "dismiss");
    });
    overlay.addEventListener("keydown", (e)=>{
      if(e.key === "Escape"){
        e.preventDefault();
        closeWith(closeBtn.hidden ? "cancel" : "dismiss");
        return;
      }
      if(e.key === "Enter" && e.target !== closeBtn && e.target !== cancelBtn && e.target !== okBtn){
        if(activeType === "prompt" && e.target === input){
          e.preventDefault();
          closeWith("ok");
          return;
        }
        if(activeType !== "prompt"){
          e.preventDefault();
          closeWith("ok");
        }
      }
    });

    dom = { overlay, title, message, input, cancelBtn, okBtn, closeBtn };
    return dom;
  }

  function enqueue(task){
    const run = queue.then(task);
    queue = run.catch(()=>{});
    return run;
  }

  function openDialog(type, text, options){
    const opts = options || {};
    return enqueue(()=>new Promise(resolve=>{
      const ui = ensureDom();
      activeType = type;
      requireConfirmation = Boolean(opts.requireConfirmation);
      activeResolver = resolve;

      ui.title.textContent = opts.title || (type === "prompt" ? "입력" : "알림");
      ui.closeBtn.hidden = !opts.dismissible;
      ui.message.textContent = String(text || "");

      const isPrompt = type === "prompt";
      const isAlert = type === "alert";

      ui.input.style.display = isPrompt ? "block" : "none";
      ui.input.value = isPrompt ? String(opts.defaultValue || "") : "";
      ui.cancelBtn.style.display = isAlert ? "none" : "inline-flex";
      ui.okBtn.textContent = opts.okText || "확인";
      ui.okBtn.classList.toggle("is-danger", opts.danger === true);
      ui.cancelBtn.textContent = opts.cancelText || "취소";

      ui.overlay.classList.remove("closing");
      ui.overlay.classList.add("show");
      ui.overlay.setAttribute("aria-hidden", "false");
      document.body.classList.add("custom-dialog-open");

      nextTick(()=>{
        if(isPrompt){
          ui.input.focus({ preventScroll: true });
          ui.input.select();
        }else{
          (opts.focusCancel && !isAlert ? ui.cancelBtn : ui.okBtn).focus({ preventScroll: true });
        }
      });
    }));
  }

  window.showCustomAlert = function(message, options){
    return openDialog("alert", message, options);
  };
  window.showCustomConfirm = function(message, options){
    return openDialog("confirm", message, options);
  };
  window.showCustomPrompt = function(message, defaultValue, options){
    const opts = Object.assign({}, options || {}, { defaultValue: defaultValue || "" });
    return openDialog("prompt", message, opts);
  };
})();
