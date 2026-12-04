/* Sincronización: baja citas y listas cuando hay cobertura y sube la cola de visitas cerradas.
   Nada se borra del móvil hasta que el servidor confirma que lo ha recibido. */
import { kv, borradores, archivos, cola } from './db.js';
import { llamar, ErrorApi } from './api.js';
import { blobADataURL, isoLocal, claveDia } from './util.js';
import { payloadDe } from './payload.js';

const oyentes = new Set();
const estado = { online: navigator.onLine, pendientes: 0, subiendo: false, bajando: false, error: '', ultimaBajada: null, sesionCaducada: false };

export function onEstado(fn) { oyentes.add(fn); fn(Object.assign({}, estado)); return () => oyentes.delete(fn); }
function avisar() { oyentes.forEach(f => { try { f(Object.assign({}, estado)); } catch (e) { /* */ } }); }

export async function contarPendientes() {
  estado.pendientes = (await cola.todos()).length;
  avisar();
  return estado.pendientes;
}

/** Baja visitas (y listas maestras si hace falta o se fuerza) */
export async function bajar(forzarMaestros) {
  if (estado.bajando) return false;
  estado.bajando = true; avisar();
  try {
    const hoy = new Date();
    const desde = claveDia(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 60));
    const hasta = claveDia(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 92));
    const v = await llamar('visitas', { desde: desde, hasta: hasta });
    v.rango = { desde: desde, hasta: hasta };
    await kv.set('visitas', v);
    estado.ultimaBajada = Date.now();
    await kv.set('ultimaBajada', estado.ultimaBajada);
    const m = await kv.get('maestros');
    const viejo = !m || !m._bajado || (Date.now() - m._bajado > 6 * 3600000);
    if (forzarMaestros || viejo) {
      const nm = await llamar('maestros', {}, 90000);
      nm._bajado = Date.now();
      await kv.set('maestros', nm);
    }
    estado.error = ''; estado.sesionCaducada = false;
    return true;
  } catch (e) {
    if (e.message === 'NO_AUTORIZADO') estado.sesionCaducada = true;
    estado.error = e.red ? '' : e.message;
    return false;
  } finally {
    estado.bajando = false; avisar();
  }
}

/** Citas de un mes fuera del rango bajado (al mirar el calendario con cobertura) */
export async function bajarMes(anio, mes) {
  const desde = claveDia(new Date(anio, mes, 1));
  const hasta = claveDia(new Date(anio, mes + 1, 1));
  const v = await llamar('visitas', { desde: desde, hasta: hasta });
  const extra = (await kv.get('visitasExtra')) || { visitas: [], rutas: {}, meses: {} };
  const ids = new Set(v.visitas.map(x => x.vivId));
  extra.visitas = extra.visitas.filter(x => !ids.has(x.vivId)).concat(v.visitas);
  Object.assign(extra.rutas, v.rutas || {});
  extra.meses[desde.slice(0, 7)] = Date.now();
  await kv.set('visitasExtra', extra);
  return extra;
}

/** Mete una visita cerrada en la cola de envío */
export async function encolarVisita(b) {
  const ya = (await cola.todos()).find(x => x.uuid === b.uuid);
  if (!ya) await cola.add({ tipo: 'visita', uuid: b.uuid, vivId: b.vivId });
  await contarPendientes();
  subir();
}

let _subiendo = null;
/** Sube la cola en orden. Devuelve cuando termina (o se corta por falta de cobertura) */
export function subir() {
  if (_subiendo) return _subiendo;
  _subiendo = (async () => {
    estado.subiendo = true; avisar();
    try {
      const items = (await cola.todos()).sort((a, b) => a.id - b.id);
      for (const it of items) {
        try {
          await subirVisita(it);
          await cola.del(it.id);
          estado.error = '';
        } catch (e) {
          if (e instanceof ErrorApi && e.red) break;          // sin cobertura: se reintenta luego
          if (e.message === 'NO_AUTORIZADO') { estado.sesionCaducada = true; break; }
          it.intentos = (it.intentos || 0) + 1;
          it.error = e.message;
          it.ultimoIntento = Date.now();
          await cola.put(it);
          estado.error = e.message;
        }
        await contarPendientes();
      }
    } finally {
      estado.subiendo = false;
      _subiendo = null;
      await contarPendientes();
    }
  })();
  return _subiendo;
}

async function subirVisita(it) {
  const b = await borradores.get(it.vivId);
  if (!b || b.uuid !== it.uuid) throw new Error('No encuentro los datos de la visita en el móvil.');
  b.estado = 'subiendo'; await borradores.put(b);
  // 1) Archivos (fotos, firmas, tickets, PDF), uno a uno
  const arch = await archivos.deVisita(b.uuid);
  for (const a of arch) {
    if (a.fileId || a.descartado) continue;
    const base64 = await blobADataURL(a.blob);
    const r = await llamar('archivo', { datos: { uuid: b.uuid, vivId: b.vivId, nombre: a.nombre, mime: a.blob.type, base64: base64 } }, 120000);
    a.fileId = r.fileId; a.url = r.url; a.subidoEn = Date.now();
    await archivos.put(a);
  }
  // 2) La visita con las referencias a los archivos
  const mapa = {};
  (await archivos.deVisita(b.uuid)).forEach(a => { mapa[a.id] = { fileId: a.fileId, url: a.url, nombre: a.nombre }; });
  const p = payloadDe(b, mapa);
  const r = await llamar('visita', { datos: p }, 180000);
  b.estado = 'subida'; b.subidaEn = isoLocal(new Date()); b.avisosServidor = r.avisos || [];
  await borradores.put(b);
}

/** Borra del móvil lo ya subido hace más de 10 días (fotos y PDF incluidos) */
export async function limpiar() {
  const lim = Date.now() - 10 * 86400000;
  const bs = await borradores.todos();
  for (const b of bs) {
    if (b.estado !== 'subida' || !b.subidaEn) continue;
    if (new Date(b.subidaEn).getTime() > lim) continue;
    for (const a of await archivos.deVisita(b.uuid)) await archivos.del(a.id);
    await borradores.del(b.vivId);
  }
}

/** Arranque: escucha la cobertura y reintenta cada minuto */
export function iniciar() {
  window.addEventListener('online', () => { estado.online = true; avisar(); subir(); bajar(); });
  window.addEventListener('offline', () => { estado.online = false; avisar(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine) { subir(); } });
  setInterval(() => { if (navigator.onLine) subir(); }, 60000);
  setInterval(() => { if (navigator.onLine) bajar(); }, 15 * 60000);
  kv.get('ultimaBajada').then(x => { estado.ultimaBajada = x || null; avisar(); });
  contarPendientes().then(() => { if (navigator.onLine) subir(); });
}
