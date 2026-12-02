/* Mi día: citas por día con trayectos (abren Google Maps), huecos libres y estado de cada visita */
import { registrar, ir, cabecera, nuevaRaiz, enlazar } from './ui.js';
import { kv, borradores, cola } from './db.js';
import { bajar } from './sync.js';
import { esc, aFecha, claveDia, hhmm, minAHhmm, fechaLarga, toast } from './util.js';
import { abrirDesdeLista } from './visita.js';

let diaSel = null;

function etiquetaEstado(v, b, enCola) {
  if (b && b.estado === 'subida') return '<span class="etq subida">Subida ✓</span>';
  if (enCola && enCola.error) return '<span class="etq error">Error al subir</span>';
  if (b && (b.estado === 'cerrada' || b.estado === 'subiendo')) return '<span class="etq cola">Cerrada · pendiente de subir</span>';
  if (v && v.recibida) return '<span class="etq subida">Recibida ✓</span>';
  if (b) return '<span class="etq curso">En curso</span>';
  if (v && v.estado === 'REALIZADA') return '<span class="etq subida">Realizada</span>';
  return '<span class="etq">Pendiente</span>';
}

function tarjeta(v, b, enCola) {
  const p = v.persona || {};
  const f = aFecha(v.fechaCita);
  return '<button class="cita" data-acc="abrir" data-v="' + esc(v.vivId) + '">' +
    '<div style="display:flex;justify-content:space-between;gap:6px"><span class="t">' + esc(p.nombre || 'Sin nombre') + '</span>' + etiquetaEstado(v, b, enCola) + '</div>' +
    '<div class="s">' + esc([p.direccion, p.poblacion].filter(Boolean).join(', ')) + '</div>' +
    '<div class="s"><b>' + esc(v.tipoSolicitud || 'Visita') + '</b>' + (v.num ? ' · ' + esc(v.num) : '') + (f ? ' · ' + hhmm(f) : '') +
    (v.garantia && /s[ií]/i.test(v.garantia) ? ' · <b style="color:#6a1b9a">Garantía</b>' : '') + '</div></button>';
}

registrar('dia', async (app) => {
  const datos = (await kv.get('visitas')) || { visitas: [], rutas: {} };
  const usuario = (await kv.get('usuario')) || {};
  const bs = {};
  (await borradores.todos()).forEach(b => { bs[b.vivId] = b; });
  const cs = {};
  (await cola.todos()).forEach(c => { cs[c.vivId] = c; });

  // Días disponibles: hoy, mañana y los que tengan citas
  const hoy = claveDia(new Date());
  const man = claveDia(new Date(Date.now() + 86400000));
  const dias = new Set([hoy, man]);
  (datos.visitas || []).forEach(v => { const f = aFecha(v.fechaCita); if (f) dias.add(claveDia(f)); });
  const lista = Array.from(dias).sort();
  if (!diaSel || lista.indexOf(diaSel) < 0) diaSel = hoy;

  const tabs = '<div class="dias">' + lista.map(k => {
    const d = aFecha(k);
    const t = k === hoy ? 'Hoy' : (k === man ? 'Mañana' : fechaLarga(d).replace(/ de .*/, '').replace(/^(\w+) /, (m, a) => a.slice(0, 3) + ' '));
    return '<button data-acc="dia" data-k="' + k + '" class="' + (k === diaSel ? 'act' : '') + '">' + esc(t) + '</button>';
  }).join('') + '</div>';

  const vDia = (datos.visitas || []).filter(v => { const f = aFecha(v.fechaCita); return f && claveDia(f) === diaSel; });
  const ruta = (datos.rutas || {})[diaSel];
  let cuerpo = '<div class="nota" style="font-weight:600;color:#1f2933">' + esc(fechaLarga(aFecha(diaSel))) +
    (ruta && ruta.km ? ' · ' + ruta.km + ' km · ' + Math.round(ruta.minConduccion || 0) + ' min conduciendo' : '') + '</div>';

  const usadas = new Set();
  if (ruta && ruta.items && ruta.items.length) {
    ruta.items.forEach(it => {
      if (it.tipo === 'salida' || it.tipo === 'vuelta') {
        cuerpo += '<div class="linea-t"><div class="hora">' + minAHhmm(it.ini) + '</div><div class="nota" style="padding-top:2px">' + esc(it.texto || '') + '</div></div>';
      } else if (it.tipo === 'trayecto') {
        cuerpo += '<div class="linea-t"><div class="hora">' + minAHhmm(it.ini) + '</div><a class="tray" style="flex:1;text-decoration:none" href="' + esc(it.url || '#') + '" target="_blank" rel="noopener">' +
          '<span>🚗 ' + Math.round(it.min || 0) + ' min' + (it.margen ? ' (+' + it.margen + ')' : '') + ' · ' + (it.km || 0) + ' km → ' + esc(it.hasta || '') + '</span><b>Ir ›</b></a></div>';
      } else if (it.tipo === 'espera') {
        cuerpo += '<div class="linea-t"><div class="hora">' + minAHhmm(it.ini) + '</div><div class="hueco" style="flex:1">Hueco libre de ' + Math.round(it.fin - it.ini) + ' min (hasta las ' + minAHhmm(it.fin) + ')</div></div>';
      } else if (it.tipo === 'comida') {
        cuerpo += '<div class="linea-t"><div class="hora">' + minAHhmm(it.ini) + '</div><div class="comida" style="flex:1">🍽 Comida hasta las ' + minAHhmm(it.fin) + '</div></div>';
      } else if (it.tipo === 'cita') {
        const v = vDia.find(x => { const f = aFecha(x.fechaCita); return !usadas.has(x.vivId) && f && (f.getHours() * 60 + f.getMinutes()) === Math.round(it.citadaIni); });
        if (v) {
          usadas.add(v.vivId);
          cuerpo += '<div class="linea-t"><div class="hora">' + minAHhmm(it.ini) + '</div>' + tarjeta(v, bs[v.vivId], cs[v.vivId]) + '</div>';
        } else {
          cuerpo += '<div class="linea-t"><div class="hora">' + minAHhmm(it.ini) + '</div><div class="card" style="flex:1"><b>' + esc(it.titulo || 'Cita') + '</b><div class="nota">' + esc(it.lugar || '') + '</div></div></div>';
        }
      }
    });
  }
  const resto = vDia.filter(v => !usadas.has(v.vivId));
  if (resto.length) {
    if (usadas.size) cuerpo += '<div class="nota">Otras citas del día</div>';
    resto.forEach(v => {
      cuerpo += '<div class="linea-t"><div class="hora">' + hhmm(aFecha(v.fechaCita)) + '</div>' + tarjeta(v, bs[v.vivId], cs[v.vivId]) + '</div>';
    });
  }
  if (!vDia.length && !(ruta && ruta.items && ruta.items.length)) cuerpo += '<div class="card"><div class="nota">No hay citas este día.</div></div>';

  // Visitas del móvil que no están en la lista (para no perder nunca nada)
  const enLista = new Set((datos.visitas || []).map(v => v.vivId));
  const sueltas = Object.values(bs).filter(b => b.estado !== 'subida' && !enLista.has(b.vivId));
  if (sueltas.length) {
    cuerpo += '<div class="card"><h3>Visitas guardadas en el móvil</h3>' + sueltas.map(b =>
      '<button class="cita" data-acc="abrirB" data-v="' + esc(b.vivId) + '"><span class="t">' + esc((b.persona || {}).nombre || b.vivId) + '</span>' +
      '<span class="s">' + esc(b.tipo) + ' · ' + etiquetaEstado(null, b, cs[b.vivId]) + '</span></button>').join('') + '</div>';
  }
  if (datos.generado) cuerpo += '<div class="nota" style="text-align:center">Citas actualizadas: ' + esc(String(datos.generado).replace('T', ' ').slice(0, 16)) + '</div>';

  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Mi día · ' + (usuario.nombre || ''), {
    botones: [{ acc: 'actualizar', txt: '⟳' }, { acc: 'ajustes', txt: '⚙' }], extra: tabs
  }) + '<div class="cuerpo">' + cuerpo + '</div>';

  enlazar(r, {
    dia: el => { diaSel = el.getAttribute('data-k'); ir('dia', {}, false); },
    abrir: el => abrirDesdeLista(el.getAttribute('data-v')),
    abrirB: el => abrirDesdeLista(el.getAttribute('data-v')),
    ajustes: () => ir('ajustes'),
    actualizar: async () => {
      if (!navigator.onLine) { toast('Sin cobertura: se actualizará sola al volver la señal.'); return; }
      toast('Actualizando…');
      const ok = await bajar(true);
      toast(ok ? 'Citas y listas actualizadas' : 'No se pudo actualizar', ok ? 'ok' : 'error');
      ir('dia', {}, true);
    }
  });
});
