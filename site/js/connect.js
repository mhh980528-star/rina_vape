(() => {
  const gate = document.getElementById("cloudGate");
  const message = document.getElementById("cloudGateMessage");
  const retry = document.getElementById("cloudReconnect");
  function showConnectionError() {
    if (gate.inert || !message.querySelector(".cloud-connection-dots")) return;
    message.textContent = "연결을 완료하지 못했습니다. 잠시 후 다시 연결해 주세요.";
    retry.hidden = false;
  }
  retry.addEventListener("click", () => location.reload());
  setTimeout(showConnectionError, 12000);
  const moduleUrl = new URL("./cloud.js", document.baseURI);
  moduleUrl.searchParams.set("v", document.querySelector('meta[name="rina-release"]').content);
  import(moduleUrl.href).catch(error => {
    console.error(error);
    showConnectionError();
  });
})();
