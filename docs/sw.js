// Solo cachea los archivos de la app (red primero). Nunca toca las llamadas a la API.
const CACHE = 'velador-v34';
const ARCHIVOS = ['./', 'index.html', 'styles.css?v=25', 'logica.js?v=25', 'nieve.js?v=25', 'bichos.js?v=25', 'app.js?v=25', 'manifest-v2.webmanifest', 'favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'icon-luna-192.png', 'icon-luna-512.png', 'icon-luna-maskable.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks =>
  Promise.all(ks.filter(k => k.startsWith('velador-') && k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const copia = caches.match(e.request);
  const red = fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
    return r;
  });
  e.waitUntil(red.catch(() => {}));
  // red primero; si tarda más de 2,5 s o falla, la copia guardada
  const espera = new Promise(ok => setTimeout(ok, 2500)).then(() => copia).then(r => r || red);
  e.respondWith(Promise.race([red, espera]).catch(() => copia));
});
