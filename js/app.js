/* Arranque de la App de técnicos */
import { pedirPersistencia, kv } from './db.js';
import { urlApi, token } from './api.js';
import { iniciar as iniciarSync, bajar, limpiar } from './sync.js';
import { ir } from './ui.js';
import './pant_inicio.js';
import './pant_dia.js';
import './pant_ajustes.js';
import './visita.js';

async function arrancar() {
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('sw.js'); } catch (e) { console.warn('SW', e); }
  }
  pedirPersistencia();
  iniciarSync();
  limpiar().catch(() => {});
  if (!(await urlApi())) return ir('config');
  if (!(await token()) || !(await kv.get('usuario'))) return ir('login');
  await ir('dia');
  if (navigator.onLine) bajar().then(ok => { if (ok) ir('dia', {}, true); });
}

arrancar();
