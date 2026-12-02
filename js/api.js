/* Comunicación con el Apps Script (doPost). Sin cobertura, las llamadas fallan y la cola reintenta. */
import { API_URL } from './config.js';
import { kv } from './db.js';

let _url = null;
let _token = null;

export async function urlApi() {
  if (_url) return _url;
  _url = API_URL || (await kv.get('apiUrl')) || '';
  return _url;
}

export async function guardarUrlApi(u) {
  _url = String(u || '').trim();
  await kv.set('apiUrl', _url);
}

export async function token() {
  if (_token) return _token;
  _token = (await kv.get('token')) || '';
  return _token;
}

export async function guardarToken(t) {
  _token = t || '';
  if (t) await kv.set('token', t); else await kv.del('token');
}

export class ErrorApi extends Error {
  constructor(msg, red) { super(msg); this.red = !!red; }
}

/** fn: nombre en TEC_API del servidor. Devuelve data o lanza ErrorApi (red = sin conexión) */
export async function llamar(fn, cuerpo, msTimeout) {
  const url = await urlApi();
  if (!url) throw new ErrorApi('Falta el enlace del servidor.', false);
  if (!navigator.onLine) throw new ErrorApi('Sin cobertura.', true);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), msTimeout || 60000);
  let r;
  try {
    r = await fetch(url, {
      method: 'POST', redirect: 'follow', signal: ctrl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ fn: fn, token: await token() }, cuerpo || {}))
    });
  } catch (e) {
    throw new ErrorApi('Sin conexión con el servidor.', true);
  } finally {
    clearTimeout(t);
  }
  let j;
  try { j = await r.json(); } catch (e) { throw new ErrorApi('Respuesta no válida del servidor (' + r.status + ').', true); }
  if (!j.ok) {
    if (j.error === 'NO_AUTORIZADO') throw new ErrorApi('NO_AUTORIZADO', false);
    throw new ErrorApi(j.error || 'Error del servidor.', false);
  }
  return j.data;
}
