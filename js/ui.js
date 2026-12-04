/* Navegación, cabecera y guardado continuo de la visita abierta */
import { esc, debounce, $ } from './util.js';
import { borradores } from './db.js';
import { onEstado } from './sync.js';

const pantallas = {};
let actual = { nombre: '', params: {} };
let _estadoRed = { online: navigator.onLine, pendientes: 0 };

export function registrar(nombre, fn) { pantallas[nombre] = fn; }

export async function ir(nombre, params, sinScroll) {
  await guardarYa();
  actual = { nombre: nombre, params: params || {} };
  try { history.replaceState(null, '', '#' + nombre); } catch (e) { /* */ }
  await pintar(sinScroll);
}

export function pantallaActual() { return actual; }

export async function pintar(mantenerScroll) {
  const y = window.scrollY;
  const fn = pantallas[actual.nombre];
  const app = document.getElementById('app');
  if (!fn) { app.innerHTML = '<div class="cargando">Pantalla no encontrada</div>'; return; }
  await fn(app, actual.params);
  pintarRed();
  if (mantenerScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
}

/* ---------------- Indicador de cobertura y cola ---------------- */

onEstado(e => { _estadoRed = e; pintarRed(); });

export function htmlRed() {
  return '<div class="estado-red" id="estadoRed"></div>';
}

function pintarRed() {
  const el = document.getElementById('estadoRed');
  if (!el) return;
  const e = _estadoRed;
  const txt = [];
  txt.push('<span class="punto' + (e.online ? '' : ' off') + '"></span>' + (e.online ? 'Con cobertura' : 'Sin cobertura · se guarda todo en el móvil'));
  if (e.pendientes) txt.push('<b>' + e.pendientes + ' pendiente' + (e.pendientes > 1 ? 's' : '') + ' de subir</b>' + (e.subiendo ? ' (subiendo…)' : ''));
  if (e.bajando) txt.push('actualizando citas…');
  if (e.sesionCaducada) txt.push('<b>Sesión caducada: vuelve a entrar</b>');
  else if (e.error) txt.push('⚠ ' + esc(e.error));
  el.innerHTML = txt.join(' · ');
}

export function cabecera(titulo, opts) {
  const o = opts || {};
  let h = '<div class="cab' + (o.color ? ' ' + o.color : '') + '"><div class="cab-fila">';
  if (o.atras) h += '<button class="cab-btn" data-acc="' + esc(o.atras) + '">‹</button>';
  h += '<div class="cab-tit">' + esc(titulo) + '</div>';
  (o.botones || []).forEach(b => { h += '<button class="cab-btn" data-acc="' + esc(b.acc) + '">' + esc(b.txt) + '</button>'; });
  h += '</div>';
  if (o.pasos) {
    h += '<div class="pasos">' + o.pasos.map((p, i) =>
      '<button data-acc="paso" data-i="' + i + '" class="' + (i === o.paso ? 'act' : '') + '">' + esc(p) + '</button>').join('') + '</div>';
  }
  if (o.extra) h += o.extra;
  h += htmlRed() + '</div>';
  return h;
}

/* ---------------- Visita abierta: guardado continuo ---------------- */

let _b = null;
const _guardar = debounce(async () => {
  if (!_b) return;
  _b.actualizado = Date.now();
  await borradores.put(_b);
}, 250);

export function visitaAbierta() { return _b; }
export function abrirVisita(b) { _b = b; }
export function cerrarVisita() { _b = null; }
export function guardar() { _guardar(); }
export async function guardarYa() { if (_b) { _b.actualizado = Date.now(); await borradores.put(_b); } }

window.addEventListener('pagehide', () => { if (_b) borradores.put(_b); });
document.addEventListener('visibilitychange', () => { if (document.hidden && _b) borradores.put(_b); });

/* ---------------- Enlace de campos (data-b="ruta.a.campo") ---------------- */

export function leer(obj, ruta) {
  return ruta.split('.').reduce((o, k) => (o === null || o === undefined) ? undefined : o[k], obj);
}

export function escribir(obj, ruta, val) {
  const ks = ruta.split('.');
  let o = obj;
  ks.slice(0, -1).forEach(k => { if (o[k] === undefined || o[k] === null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
  o[ks[ks.length - 1]] = val;
}

/** Escucha inputs con data-b y clics con data-acc en la raíz. onCambio(ruta, valor) tras escribir en el borrador */
export function enlazar(raiz, acciones, onCambio) {
  raiz.addEventListener('input', e => {
    const el = e.target;
    const ruta = el.getAttribute && el.getAttribute('data-b');
    if (!ruta || !_b) return;
    const val = el.type === 'checkbox' ? el.checked : el.value;
    escribir(_b, ruta, val);
    guardar();
    if (onCambio) onCambio(ruta, val, el);
  });
  raiz.addEventListener('change', e => {
    const el = e.target;
    if (el.getAttribute && el.getAttribute('data-b')) guardarYa();
  });
  raiz.addEventListener('click', async e => {
    const el = e.target.closest('[data-acc]');
    if (!el || !raiz.contains(el)) return;
    const acc = el.getAttribute('data-acc');
    const f = acciones[acc];
    if (f) { if (el.tagName !== 'INPUT') e.preventDefault(); await f(el, e); }
  });
}

export function confirmar(texto, si, no) {
  return new Promise(ok => {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = '<div class="modal-caja"><div style="font-size:15px;white-space:pre-wrap">' + esc(texto) + '</div><div class="fila">' +
      '<button class="btn sec" data-r="0">' + esc(no || 'Cancelar') + '</button><button class="btn" data-r="1">' + esc(si || 'Aceptar') + '</button></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', e => {
      const r = e.target.getAttribute && e.target.getAttribute('data-r');
      if (r === null || r === undefined) return;
      m.remove(); ok(r === '1');
    });
  });
}

/** Contenedor nuevo en cada pintado (así los oyentes no se acumulan) */
export function nuevaRaiz(app) {
  app.innerHTML = '';
  const d = document.createElement('div');
  app.appendChild(d);
  return d;
}

export function scrollA(sel) { const el = $(sel); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
