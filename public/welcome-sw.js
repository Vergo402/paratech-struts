// Loaded by the generated sw.js before its precache route, which always answers from the saved
// copy: a returning visitor saw the old welcome page one time after each deploy. The welcome page
// asks the network first. No signal, an error or 3 s of silence shows the saved copy.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode !== 'navigate' || new URL(request.url).pathname !== '/welcome.html') return;
  event.stopImmediatePropagation();
  event.respondWith(welcome(request));
});

async function welcome(request) {
  const network = fetch(request).then((res) => (res.ok ? res : undefined), () => undefined);
  const late = new Promise((done) => setTimeout(done, 3000));
  return (
    (await Promise.race([network, late])) ||
    (await caches.match('/welcome.html', { ignoreSearch: true })) ||
    (await network) ||
    Response.error()
  );
}
