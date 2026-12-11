// The offline response is public and requires no cached customer data or assets.
const offlinePage = `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rina Vape</title>
<style>
body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; background: linear-gradient(135deg,#fbd9ca,#cce7e0); color:#362c32; font-family: system-ui,sans-serif; }
main { max-width: 380px; padding: 26px; border-radius: 24px; background:#fffd; border:1px solid #fff; }
a { color:#214d48; }
</style>
<main>
<h1>Rina Vape</h1>
<p>쿠폰 데이터를 불러오려면 인터넷 연결이 필요합니다.</p>
<a href="./">다시 연결하기</a>
</main>
</html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("rina-vape-shell-")).map((key) => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request, { cache: "no-store" }).catch(() => new Response(offlinePage, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  })));
});
