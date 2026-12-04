/* Mi día: citas por día con trayectos (abren Google Maps), huecos libres y estado de cada visita */
import { registrar, ir, cabecera, nuevaRaiz, enlazar } from './ui.js';
import { kv, borradores, cola } from './db.js';
import { bajar, bajarMes } from './sync.js';
import { esc, aFecha, claveDia, hhmm, minAHhmm, fechaLarga, toast } from './util.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
import { abrirDesdeLista } from './visita.js';

let diaSel = null;

function etiquetaEstado(v, b, enCola) {
  if (b && b.estado === 'subida') return '<span class="etq subida">Subida ✓</span>' + (b.envio && b.envio.whatsapp && !b.waEnviado ? ' <span class="etq cola">WhatsApp pendiente</span>' : '');
  if (enCola && enCola.error) return '<span class="etq error">Error al subir</span>';
  if (b && (b.estado === 'cerrada' || b.estado === 'subiendo')) return '<span class="etq cola">Cerrada · pendiente de subir</span>' + (b.envio && b.envio.whatsapp && !b.waEnviado ? ' <span class="etq cola">WhatsApp pendiente</span>' : '');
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

/** Citas guardadas en el móvil: rango bajado + meses consultados en el calendario */
async function todasLasCitas() {
  const d = (await kv.get('visitas')) || { visitas: [], rutas: {} };
  const ex = (await kv.get('visitasExtra')) || { visitas: [], rutas: {}, meses: {} };
  const ids = new Set((d.visitas || []).map(v => v.vivId));
  return {
    visitas: (d.visitas || []).concat((ex.visitas || []).filter(v => !ids.has(v.vivId))),
    rutas: Object.assign({}, ex.rutas || {}, d.rutas || {}),
    generado: d.generado, rango: d.rango || null, meses: ex.meses || {}
  };
}

function diaTexto(k) {
  const hoy = claveDia(new Date());
  const man = claveDia(new Date(Date.now() + 86400000));
  const ay = claveDia(new Date(Date.now() - 86400000));
  const f = fechaLarga(aFecha(k));
  if (k === hoy) return 'Hoy · ' + f;
  if (k === man) return 'Mañana · ' + f;
  if (k === ay) return 'Ayer · ' + f;
  return f.charAt(0).toUpperCase() + f.slice(1) + ' ' + aFecha(k).getFullYear();
}

function moverDia(k, n) {
  const d = aFecha(k);
  return claveDia(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

/** Calendario desplegable: días con citas sombreados */
async function abrirCalendario() {
  let datos = await todasLasCitas();
  const sel = aFecha(diaSel);
  let anio = sel.getFullYear(), mes = sel.getMonth();
  const m = document.createElement('div');
  m.className = 'modal';
  document.body.appendChild(m);
  const pintarCal = async () => {
    const cuenta = {};
    datos.visitas.forEach(v => { const f = aFecha(v.fechaCita); if (f) { const k = claveDia(f); cuenta[k] = (cuenta[k] || 0) + 1; } });
    const clMes = anio + '-' + String(mes + 1).padStart(2, '0');
    const r = datos.rango;
    const dentro = r && clMes >= r.desde.slice(0, 7) && clMes <= r.hasta.slice(0, 7);
    const conDatos = dentro || datos.meses[clMes];
    const primero = new Date(anio, mes, 1);
    const huecos = (primero.getDay() + 6) % 7;
    const nd = new Date(anio, mes + 1, 0).getDate();
    const hoy = claveDia(new Date());
    let celdas = '';
    for (let i = 0; i < huecos; i++) celdas += '<span></span>';
    for (let d = 1; d <= nd; d++) {
      const k = claveDia(new Date(anio, mes, d));
      const n = cuenta[k] || 0;
      const fin = ((huecos + d - 1) % 7) >= 5;
      celdas += '<button data-k="' + k + '" class="cal-d' + (n ? ' con' : '') + (k === hoy ? ' hoy' : '') + (k === diaSel ? ' sel' : '') + (fin ? ' finde' : '') + '">' +
        d + (n ? '<small>' + n + '</small>' : '') + '</button>';
    }
    m.innerHTML = '<div class="modal-caja"><div class="cal-cab"><button class="btn sec peq" data-c="ant">‹</button><b>' + MESES[mes].charAt(0).toUpperCase() + MESES[mes].slice(1) + ' ' + anio +
      '</b><button class="btn sec peq" data-c="sig">›</button></div><div class="cal"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span class="finde">S</span><span class="finde">D</span>' + celdas + '</div>' +
      '<div class="nota">' + (conDatos ? '<span class="cal-muestra"></span> Días con citas (el número indica cuántas)' : (navigator.onLine ? 'Bajando las citas de este mes…' : 'Sin cobertura: este mes aún no está guardado en el móvil.')) + '</div>' +
      '<div class="fila"><button class="btn sec" data-c="cerrar">Cerrar</button><button class="btn" data-c="hoy">Ir a hoy</button></div></div>';
    if (!conDatos && navigator.onLine) {
      try { await bajarMes(anio, mes); datos = await todasLasCitas(); pintarCal(); } catch (e) { toast('No se pudo bajar ese mes', 'error'); datos.meses[clMes] = 1; }
    }
  };
  m.addEventListener('click', e => {
    const c = e.target.closest('[data-c]');
    const d = e.target.closest('[data-k]');
    if (d) { diaSel = d.getAttribute('data-k'); m.remove(); ir('dia', {}, false); return; }
    if (!c) { if (e.target === m) m.remove(); return; }
    const a = c.getAttribute('data-c');
    if (a === 'ant') { mes--; if (mes < 0) { mes = 11; anio--; } pintarCal(); }
    if (a === 'sig') { mes++; if (mes > 11) { mes = 0; anio++; } pintarCal(); }
    if (a === 'cerrar') m.remove();
    if (a === 'hoy') { diaSel = claveDia(new Date()); m.remove(); ir('dia', {}, false); }
  });
  pintarCal();
}

registrar('dia', async (app) => {
  const datos = await todasLasCitas();
  const usuario = (await kv.get('usuario')) || {};
  const bs = {};
  (await borradores.todos()).forEach(b => { bs[b.vivId] = b; });
  const cs = {};
  (await cola.todos()).forEach(c => { cs[c.vivId] = c; });

  const hoy = claveDia(new Date());
  if (!diaSel) diaSel = hoy;
  const tabs = '<div class="dias" style="align-items:center">' +
    '<button data-acc="diaAnt" style="font-size:16px;padding:4px 12px">‹</button>' +
    '<button data-acc="calendario" class="act" style="flex:1">📅 ' + esc(diaTexto(diaSel)) + ' ▾</button>' +
    '<button data-acc="diaSig" style="font-size:16px;padding:4px 12px">›</button>' +
    (diaSel !== hoy ? '<button data-acc="diaHoy">Hoy</button>' : '') + '</div>';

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
    diaAnt: () => { diaSel = moverDia(diaSel, -1); ir('dia', {}, false); },
    diaSig: () => { diaSel = moverDia(diaSel, 1); ir('dia', {}, false); },
    diaHoy: () => { diaSel = claveDia(new Date()); ir('dia', {}, false); },
    calendario: () => abrirCalendario(),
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
