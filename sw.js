/* Guarda la app en el móvil para que abra siempre, con o sin cobertura.
   Al publicar cambios, sube VERSION para que los móviles descarguen la nueva. */
const VERSION = 'sat-tec-1.3.1';
const ARCHIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'lib/jspdf.umd.min.js',
  'img/icono-192.png', 'img/icono-512.png', 'img/logo_zehnder.png', 'img/logo_service.png', 'img/cert_cabecera.png', 'img/cert_pie.png',
  'js/app.js', 'js/config.js', 'js/db.js', 'js/util.js', 'js/api.js', 'js/sync.js', 'js/payload.js', 'js/calc.js',
  'js/ui.js', 'js/fotos.js', 'js/firma.js', 'js/pdf.js', 'js/pant_inicio.js', 'js/pant_dia.js', 'js/pant_ajustes.js',
  'js/visita.js', 'js/visita_mant.js', 'js/visita_pm.js', 'js/calc_pm.js', 'js/pdf_pm.js', 'js/visita_rep.js', 'js/valoracion.js', 'js/garantia.js', 'js/pdf_rep.js', 'js/pdf_pres.js', 'img/logo_pres.jpg', 'js/visita_asis.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(req).then(r => {
        if (r && r.ok) { const copia = r.clone(); caches.open(VERSION).then(c => c.put(req, copia)); }
        return r;
      }).catch(() => caches.match('index.html'));
    })
  );
});
