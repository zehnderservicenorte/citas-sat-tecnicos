/* Fotos: se hacen con la cámara, se comprimen y se guardan en el móvil al instante */
import { archivos } from './db.js';
import { uuid } from './util.js';

const MAX_LADO = 1600;
const CALIDAD = 0.72;
const _urls = new Map();

/** Abre la cámara (o galería) y devuelve los Blob comprimidos */
export function elegirFotos(multiple) {
  return new Promise(ok => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.capture = 'environment';
    if (multiple) inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = async () => {
      const out = [];
      for (const f of Array.from(inp.files || [])) {
        try { out.push(await comprimir(f)); } catch (e) { console.warn(e); }
      }
      inp.remove();
      ok(out);
    };
    // Si se cancela, algunos móviles no avisan: se limpia en el próximo uso
    inp.click();
  });
}

export async function comprimir(file) {
  const bmp = await cargarImagen(file);
  let w = bmp.width, h = bmp.height;
  const k = Math.min(1, MAX_LADO / Math.max(w, h));
  w = Math.round(w * k); h = Math.round(h * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  return await new Promise(ok => c.toBlob(b => ok(b), 'image/jpeg', CALIDAD));
}

async function cargarImagen(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* sigue */ }
  }
  return await new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = ko;
    img.src = URL.createObjectURL(file);
  });
}

/** Guarda un Blob como archivo de la visita. tipo: foto | firma | ticket | pdf */
export async function guardarArchivo(b, blob, tipo, nombreBase) {
  const id = uuid();
  const ext = blob.type === 'application/pdf' ? 'pdf' : (blob.type === 'image/png' ? 'png' : (/^video\//.test(blob.type) ? (blob.type.split('/')[1] || 'mp4').replace('quicktime', 'mov') : 'jpg'));
  const n = (nombreBase || tipo) + '_' + id.slice(0, 6) + '.' + ext;
  await archivos.put({ id: id, uuid: b.uuid, vivId: b.vivId, tipo: tipo, nombre: n, blob: blob, creado: Date.now() });
  return id;
}

export async function urlArchivo(id) {
  if (!id) return '';
  if (_urls.has(id)) return _urls.get(id);
  const a = await archivos.get(id);
  if (!a) return '';
  const u = URL.createObjectURL(a.blob);
  _urls.set(id, u);
  return u;
}

/** Rellena las <img data-arch="id"> de un contenedor */
export async function pintarImagenes(raiz) {
  const imgs = Array.from((raiz || document).querySelectorAll('img[data-arch]'));
  for (const im of imgs) {
    const u = await urlArchivo(im.getAttribute('data-arch'));
    if (u) im.src = u;
  }
}
