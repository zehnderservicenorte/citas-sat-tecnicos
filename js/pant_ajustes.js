/* Ajustes: firma del técnico, cola de envíos, listas y sesión */
import { registrar, ir, cabecera, nuevaRaiz, enlazar, confirmar } from './ui.js';
import { kv, cola, borradores } from './db.js';
import { subir, bajar, contarPendientes } from './sync.js';
import { guardarToken, urlApi } from './api.js';
import { pedirFirma } from './firma.js';
import { esc, toast, blobADataURL } from './util.js';
import { VERSION } from './config.js';

registrar('ajustes', async (app) => {
  const u = (await kv.get('usuario')) || {};
  const firma = await kv.get('firmaTecnico');
  const firmaUrl = firma ? await blobADataURL(firma) : '';
  const items = (await cola.todos()).sort((a, b) => a.id - b.id);
  const bs = {};
  (await borradores.todos()).forEach(b => { bs[b.vivId] = b; });
  const m = await kv.get('maestros');

  let h = '<div class="card"><h3>Mi firma</h3><div class="nota">Se pone sola en todos tus informes.</div>' +
    (firmaUrl ? '<img class="firma-img" src="' + firmaUrl + '">' : '<div class="firma-vacia">Sin firma guardada</div>') +
    '<button class="btn sec" data-acc="firma">' + (firmaUrl ? 'Cambiar mi firma' : 'Dibujar mi firma') + '</button></div>';

  h += '<div class="card"><h3>Pendiente de subir (' + items.length + ')</h3>';
  if (!items.length) h += '<div class="nota ok">Todo subido.</div>';
  items.forEach(it => {
    const b = bs[it.vivId] || {};
    h += '<div class="kv"><span>' + esc((b.persona || {}).nombre || it.vivId) + ' · ' + esc(b.tipo || '') + '</span><span>' +
      (it.error ? '<span class="mal">Error</span>' : 'en cola') + '</span></div>' +
      (it.error ? '<div class="nota ko">' + esc(it.error) + ' (intentos: ' + (it.intentos || 0) + ')</div>' : '');
  });
  if (items.length) h += '<button class="btn" data-acc="subir">Subir ahora</button>';
  h += '</div>';

  h += '<div class="card"><h3>Listas del Sheet</h3><div class="nota">Tarifa, lecturas por modelo, revisión, observaciones y descuentos. ' +
    (m && m._bajado ? 'Bajadas: ' + new Date(m._bajado).toLocaleString('es-ES') : 'Sin bajar') + '</div>' +
    '<button class="btn sec" data-acc="listas">Actualizar listas</button></div>';

  h += '<div class="card"><h3>Sesión</h3><div class="kv"><span>Técnico</span><span>' + esc(u.nombre || '') + '</span></div>' +
    '<div class="kv"><span>Servidor</span><span style="font-size:11px;word-break:break-all">' + esc((await urlApi()).slice(0, 60)) + '…</span></div>' +
    '<div class="kv"><span>Versión</span><span>' + esc(VERSION) + '</span></div>' +
    '<button class="btn sec" data-acc="reentrar">Volver a entrar</button>' +
    '<button class="btn-txt" data-acc="config">Cambiar enlace del servidor</button></div>';

  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Ajustes', { atras: 'volver' }) + '<div class="cuerpo">' + h + '</div>';
  enlazar(r, {
    volver: () => ir('dia'),
    firma: async () => {
      const blob = await pedirFirma('Mi firma', 'Firma como en los certificados');
      if (blob) { await kv.set('firmaTecnico', blob); toast('Firma guardada', 'ok'); ir('ajustes', {}, true); }
    },
    subir: async () => {
      if (!navigator.onLine) { toast('Sin cobertura ahora mismo'); return; }
      for (const it of await cola.todos()) { it.error = ''; await cola.put(it); }
      toast('Subiendo…'); await subir(); await contarPendientes(); ir('ajustes', {}, true);
    },
    listas: async () => {
      if (!navigator.onLine) { toast('Sin cobertura ahora mismo'); return; }
      toast('Actualizando…'); const ok = await bajar(true); toast(ok ? 'Listas actualizadas' : 'No se pudo', ok ? 'ok' : 'error'); ir('ajustes', {}, true);
    },
    reentrar: async () => {
      if (!navigator.onLine) { toast('Hace falta cobertura para entrar'); return; }
      const ok = await confirmar('Vas a volver a escribir tu contraseña. No se borra nada del móvil: visitas, fotos y cola se quedan.', 'Continuar');
      if (!ok) return;
      await guardarToken('');
      ir('login');
    },
    config: () => ir('config')
  });
});
