/* Mantenimiento: M1 Inicio · M2 Revisión · M3 Lecturas y rendimiento · Año 5 · M4 Fin · M5 Reparar ahora */
import { registrar, ir, cabecera, nuevaRaiz, enlazar, visitaAbierta, guardar, guardarYa, confirmar, cerrarVisita } from './ui.js';
import { kv } from './db.js';
import { esc, norm, num, n0, eur, fmtNum, toast, telLimpio, aFecha, fechaCorta } from './util.js';
import { elegirFotos, guardarArchivo, pintarImagenes, urlArchivo } from './fotos.js';
import { pedirFirma } from './firma.js';
import { CAMPOS } from './payload.js';
import { modeloInfo, infoDaTemps, infoDaHum, rendimiento, caudales, categoria, descuentoPara, importeLinea, totales,
  textoObservaciones, resultadoPropuesto, incidencias } from './calc.js';
import { maestros, campoHtml, refrescarCampo, htmlEnvio, cerrarYEnviar } from './visita.js';

const SUBTIPOS = ['Puntual', 'Periódico', 'Limpieza de conductos'];
const BLOQUE_LIMPIEZA = 'Limpieza exhaustiva';
const BLOQUE_POST = 'Postratamiento';
const abiertos = new Set();

const claveItem = (bl, pu) => (String(bl) + '|' + String(pu)).replace(/\./g, '·');

/* ---------------- Alta de una visita de mantenimiento ---------------- */

export function nuevoMantenimiento(b, v, m) {
  const txt = norm([v.tipoSolicitud, v.trabajo, v.indicaciones].join(' '));
  b.subtipo = /limpieza de conductos/.test(txt) ? 'Limpieza de conductos' : (/puntual/.test(txt) ? 'Puntual' : 'Periódico');
  const ult = parseInt(b.instalacion.ContratoAnio, 10);
  b.anio = !isNaN(ult) && ult > 0 ? (ult >= 5 ? 1 : ult + 1) : Math.min(5, ((v.mantenimientos || []).length % 5) + 1);
  if (b.subtipo === 'Periódico') b.instalacion.ContratoAnio = String(b.anio);
  b.postratamiento = (v.accesorios || []).some(a => /comfoclime|comfofond|bater/i.test([a.Tipo, a.Modelo].join(' ')));
  b.paso = 'inicio';
  b.revision = {};
  (m.revision || []).forEach(r => {
    if (norm(r.Bloque) === norm(BLOQUE_LIMPIEZA) || /ano 5|limpieza/.test(norm(r['Cuándo']))) return;
    b.revision[claveItem(r.Bloque, r.Punto)] = { e: 'OK' };
  });
  b.limpieza = {};
  (m.revision || []).filter(r => norm(r.Bloque) === norm(BLOQUE_LIMPIEZA) || /ano 5|limpieza/.test(norm(r['Cuándo'])))
    .forEach(r => { b.limpieza[claveItem(r.Bloque, r.Punto)] = { e: 'OK' }; });
  b.lect = { t: {}, h: {}, cond: { bypass: false, estable: false }, sw: {}, otros: {} };
  b.caudales = [];
  ['V1', 'V2', 'V3'].forEach(vel => ['Impulsión', 'Extracción'].forEach(lado => b.caudales.push({ vel: vel, lado: lado, pm: '', hoy: '' })));
  b.fotosLimpieza = [];
  b.material = [];
  b.val = { lineas: [], iva: (m.ajustes || {}).iva || 21 };
  b.cobros = {};
}

function pasosDe(b) {
  const p = [['inicio', 'Inicio'], ['revision', 'Revisión'], ['lecturas', 'Lecturas']];
  if (necesitaAno5(b)) p.push(['ano5', 'Año 5']);
  p.push(['fin', 'Fin']);
  return p;
}
function necesitaAno5(b) { return b.subtipo === 'Limpieza de conductos' || (b.subtipo === 'Periódico' && Number(b.anio) === 5); }

function marcaHtml(e, acc, k) {
  const t = e === 'KO' ? '✗' : (e === 'NA' ? 'N/A' : '✓');
  return '<button class="marca ' + (e || 'OK') + '" data-acc="' + acc + '" data-k="' + esc(k) + '">' + t + '</button>';
}

function fotosHtml(ids, accQuitar, extraAttr) {
  return (ids || []).map(id => '<span class="foto-caja"><img class="foto" data-arch="' + esc(id) + '"><button class="foto-x" data-acc="' + accQuitar + '" data-id="' + esc(id) + '"' + (extraAttr || '') + '>×</button></span>').join('');
}

function actualizarRend(b, m) {
  const info = modeloInfo(m, b.equipo.Modelo);
  b.rend = rendimiento(b, info, m.ajustes || {});
  return info;
}

/* ---------------- Pantalla principal (por pasos) ---------------- */

registrar('mant', async (app) => {
  const b = visitaAbierta();
  const m = await maestros();
  const pasos = pasosDe(b);
  if (!pasos.some(p => p[0] === b.paso)) b.paso = 'inicio';
  const iPaso = pasos.findIndex(p => p[0] === b.paso);
  const titulo = 'Mantenimiento · ' + ((b.persona || {}).nombre || '');
  let cuerpo = '';
  if (b.paso === 'inicio') cuerpo = pasoInicio(b, m);
  if (b.paso === 'revision') cuerpo = pasoRevision(b, m);
  if (b.paso === 'lecturas') cuerpo = pasoLecturas(b, m);
  if (b.paso === 'ano5') cuerpo = pasoAno5(b, m);
  if (b.paso === 'fin') cuerpo = await pasoFin(b, m);
  const ultimo = iPaso === pasos.length - 1;
  const pie = ultimo
    ? '<div class="pie"><button class="btn rojo sec" data-acc="reparar">🔧 Reparar ahora</button><button class="btn" data-acc="cerrar">Finalizar y enviar</button></div>'
    : '<div class="pie">' + (iPaso > 0 ? '<button class="btn sec" data-acc="ant" style="flex:.6">Atrás</button>' : '') +
      '<button class="btn" data-acc="sig">' + (b.paso === 'revision' ? 'Siguiente · ' + nKO(b) + ' incidencia' + (nKO(b) === 1 ? '' : 's') : 'Siguiente') + '</button></div>';
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera(titulo, { atras: 'volver', pasos: pasos.map((p, i) => (i + 1) + ' ' + p[1]), paso: iPaso }) +
    '<div class="cuerpo">' + cuerpo + '</div>' + pie;
  pintarImagenes(r);
  enlazar(r, acciones(b, m, pasos), (ruta, val, el) => alCambiar(r, b, m, ruta, val, el));
});

function nKO(b) { return Object.values(b.revision || {}).filter(x => x.e === 'KO').length; }

/* ---------------- M1 Inicio ---------------- */

function pasoInicio(b, m) {
  const v = b.ctx || {};
  const C = k => CAMPOS.find(c => c.k === k);
  const p = b.persona || {};
  const hechos = Number(b.anio) - 1;
  let h = '<div class="card"><h3>Tipo de visita</h3><div class="pills">' +
    SUBTIPOS.map(s => '<button class="pill' + (b.subtipo === s ? ' act' : '') + '" data-acc="subtipo" data-v="' + esc(s) + '">' + esc(s === 'Limpieza de conductos' ? 'Limp. conductos' : s) + '</button>').join('') + '</div>';
  if (b.subtipo === 'Periódico') {
    h += '<div style="display:flex;align-items:center;gap:6px;font-size:12px"><span class="nota">Año</span><div class="anios">' +
      [1, 2, 3, 4, 5].map(i => '<button data-acc="anio" data-v="' + i + '" class="' + (i === Number(b.anio) ? 'act' : (i <= hechos ? 'hecho' : '')) + '">' + i + (i <= hechos ? '✓' : '') + '</button>').join('') +
      '</div></div><div class="nota">Toca el año para corregirlo.' + ((v.mantenimientos || []).length ? ' Mantenimientos anteriores: ' +
        v.mantenimientos.map(f => fechaCorta(aFecha(f))).join(', ') + '.' : '') + (Number(b.anio) === 5 ? ' <b>Año 5: se añade limpieza exhaustiva y comprobación de caudales.</b>' : '') + '</div>';
  }
  if (b.subtipo === 'Limpieza de conductos') h += '<div class="nota"><b>Incluye limpieza exhaustiva y comprobación de caudales (como el año 5).</b></div>';
  h += '<div class="fila">' + campoHtml(b, C('Contrato')) + campoHtml(b, C('ContratoFecha')) + '</div></div>';

  h += '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h3>Datos del equipo</h3>' +
    '<span class="leyenda"><span class="f">■ falta</span><span class="c">■ corregido</span></span></div>' +
    campoHtml(b, C('Modelo'), ' list="lmodelos"') + '<datalist id="lmodelos">' + (m.lecturas || []).map(x => '<option value="' + esc(x.Modelo) + '">').join('') + '</datalist>' +
    '<div class="fila">' + campoHtml(b, C('NumSerie')) + '<button class="btn sec peq" style="flex:0 0 auto;align-self:flex-end" data-acc="noAccesible">No accesible</button></div>' +
    '<div class="fila">' + campoHtml(b, C('AnioFabricacion')) + campoHtml(b, C('Version')) + '</div>' +
    '<div class="fila">' + campoHtml(b, C('Intercambiador')) + campoHtml(b, C('BasicLuxe')) + '</div>' +
    '<div class="fila">' + campoHtml(b, C('Control')) + campoHtml(b, C('GarantiaHasta')) + '</div>' +
    '<div class="fila">' + campoHtml(b, C('RejillasIMP')) + campoHtml(b, C('RejillasEXT')) + '</div>' +
    campoHtml(b, C('RejillasExteriores')) +
    ((v.accesorios || []).length ? '<div class="nota">Accesorios: ' + esc(v.accesorios.map(a => [a.Tipo, a.Modelo].filter(Boolean).join(' ')).join(' · ')) + '</div>' : '') +
    '</div>';

  h += '<div class="card"><h3>Cliente</h3>' + campoHtml(b, C('nombre')) + '<div class="fila">' + campoHtml(b, C('telefono')) + campoHtml(b, C('telefono2')) + '</div>' +
    (!p.email ? '<div class="aviso naranja"><b>Pide el email al cliente para enviarle el certificado</b></div>' : '') + campoHtml(b, C('email')) +
    '<div class="fila">' + (p.telefono ? '<a class="btn sec peq" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="tel:' + esc(telLimpio(p.telefono)) + '">📞 Llamar</a>' : '') +
    '<a class="btn sec peq" style="display:flex;align-items:center;justify-content:center;text-decoration:none" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent([v.persona && v.persona.direccion, v.persona && v.persona.poblacion].filter(Boolean).join(', ')) + '">🗺 Cómo llegar</a></div>' +
    '<div class="nota">' + esc([v.persona && v.persona.direccion, v.persona && v.persona.cp, v.persona && v.persona.poblacion].filter(Boolean).join(', ')) + '</div></div>';

  if (v.trabajo || v.indicaciones || v.obsInternas) {
    h += '<div class="card"><h3>De la OT ' + esc(v.num || '') + '</h3>' +
      (v.trabajo ? '<div class="nota"><b>Trabajo:</b> ' + esc(v.trabajo) + '</div>' : '') +
      (v.indicaciones ? '<div class="nota"><b>Cliente:</b> ' + esc(v.indicaciones) + '</div>' : '') +
      (v.obsInternas ? '<div class="nota av"><b>Interno:</b> ' + esc(v.obsInternas) + '</div>' : '') + '</div>';
  }
  h += '<div class="nota">Lo que corrijas aquí actualiza la ficha del Sheet al subir la visita y queda anotado en el historial.</div>';
  return h;
}

/* ---------------- M2 Revisión por bloques ---------------- */

function pasoRevision(b, m) {
  let h = '<div class="nota">Todo viene en <b style="color:#137333">✓ OK</b>. Toca un punto para cambiarlo: ✓ → ✗ → N/A. Cada ✗ pide nota y foto opcional.</div>' +
    '<div class="pills"><button class="pill' + (b.postratamiento ? ' act' : '') + '" data-acc="post">' + (b.postratamiento ? '✓ ' : '') + 'Tiene postratamiento (ComfoClime, batería…)</button></div>';
  const bloques = [];
  (m.revision || []).forEach(r => {
    const k = claveItem(r.Bloque, r.Punto);
    if (!b.revision[k]) return;
    if (norm(r.Bloque) === norm(BLOQUE_POST) && !b.postratamiento) return;
    let bl = bloques.find(x => x.n === r.Bloque);
    if (!bl) { bl = { n: r.Bloque, items: [] }; bloques.push(bl); }
    bl.items.push({ k: k, punto: r.Punto });
  });
  // Puntos que ya no están en la hoja (por si se cambió la lista con la visita a medias)
  Object.keys(b.revision).forEach(k => {
    if (bloques.some(bl => bl.items.some(i => i.k === k))) return;
    const [bn, pu] = k.split('|');
    if (norm(bn) === norm(BLOQUE_POST) && !b.postratamiento) return;
    let bl = bloques.find(x => x.n === bn);
    if (!bl) { bl = { n: bn, items: [] }; bloques.push(bl); }
    bl.items.push({ k: k, punto: pu });
  });
  if (!bloques.length) h += '<div class="aviso naranja">No hay puntos de revisión: actualiza las listas en Ajustes (hoja "Revisión mantenimiento").</div>';
  bloques.forEach((bl, i) => {
    const ko = bl.items.filter(x => b.revision[x.k].e === 'KO').length;
    const abierto = abiertos.has(bl.n) || ko > 0;
    h += '<div class="card" style="gap:0"><button class="bloque-cab" data-acc="bloque" data-n="' + esc(bl.n) + '"><span>' + String.fromCharCode(65 + i) + ' · ' + esc(bl.n) + '</span>' +
      '<span style="display:flex;gap:6px;align-items:center">' + (ko ? '<span class="badge ko">' + ko + ' ✗</span>' : '<span class="badge ok">' + bl.items.filter(x => b.revision[x.k].e === 'OK').length + '/' + bl.items.length + ' OK</span>') +
      '<span style="color:#7b8794">' + (abierto ? '▾' : '▸') + '</span></span></button>';
    if (abierto) {
      bl.items.forEach(it => {
        const st = b.revision[it.k];
        h += '<div class="item">' + marcaHtml(st.e, 'marca', it.k) + '<div class="item-cuerpo"><span>' + esc(it.punto) + '</span>';
        if (st.e === 'KO') {
          h += '<div class="item-nota"><textarea data-b="revision.' + esc(it.k) + '.nota" placeholder="Qué pasa (escribe o dicta)…">' + esc(st.nota || '') + '</textarea>' +
            '<div class="fotos">' + fotosHtml(st.fotos, 'quitarFotoItem', ' data-k="' + esc(it.k) + '"') + '<button class="btn-txt" data-acc="fotoItem" data-k="' + esc(it.k) + '">+ foto</button></div></div>';
        }
        h += '</div></div>';
      });
    }
    h += '</div>';
  });
  return h;
}

/* ---------------- M3 Rendimiento, software y lecturas ---------------- */

function htmlRend(b, info) {
  const r = b.rend || {};
  if (!r.aplica) return '<div class="resultado na"><b>Sin certificado de rendimiento</b><span style="font-size:12px">' + esc(r.texto || '') + '</span></div>';
  if (r.pendiente) return '<div class="resultado na"><b>Rendimiento</b><span style="font-size:12px">Anota las 4 temperaturas.</span></div>';
  if (!r.certificado) return '<div class="resultado ko"><b>No se puede certificar hoy</b><span style="font-size:12px">' + esc(r.texto) + '</span></div>';
  const cls = r.estado === 'ko' ? 'ko' : 'ok';
  return '<div class="resultado ' + cls + '"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>Rendimiento térmico</b><span class="grande">' + fmtNum(r.eta, 1) + ' %</span></div>' +
    '<span style="font-size:12px">(Impulsión − Exterior) ÷ (Extracción − Exterior)' + (!isNaN(r.catalogo) ? ' · Catálogo ' + fmtNum(r.catalogo, 0) + ' %' : '') +
    (!isNaN(r.minimo) ? ' · Mínimo ' + fmtNum(r.minimo, 0) + ' %' : '') + '</span>' +
    '<span style="font-size:12px">Recuperación de humedad: ' + esc(r.humTexto || '—') + '</span>' +
    (!isNaN(r.minimo) ? '<b>' + (r.conforme ? '✓ Rendimiento conforme' : '✗ Rendimiento por debajo del mínimo') + '</b>' : '<span style="font-size:12px">Sin mínimo en la hoja: rellénalo en "Lecturas por modelo".</span>') + '</div>';
}

function pasoLecturas(b, m) {
  const info = actualizarRend(b, m);
  let h = '';
  if (info) {
    h += '<div class="aviso azul"><b>Dónde se ven en ' + esc(info.Modelo) + '</b><br>' + esc(info['Dónde se ven'] || '—') + '</div>';
  } else {
    h += '<div class="aviso naranja">El modelo «' + esc(b.equipo.Modelo || 'sin indicar') + '» no está en la hoja «Lecturas por modelo». Corrígelo en Inicio o pide que lo añadan.</div>';
  }
  if (infoDaTemps(info)) {
    const c = b.lect.cond || {};
    const ck = (k, t) => '<label class="item" style="align-items:center"><input type="checkbox" data-b="lect.cond.' + k + '"' + (c[k] ? ' checked' : '') + ' style="width:22px;height:22px"><span>' + t + '</span></label>';
    h += '<div class="card" style="gap:0"><h3 style="padding-bottom:4px">Condiciones para medir</h3>' + ck('bypass', 'Bypass cerrado (0 %)') + ck('estable', '15 minutos a velocidad fija') +
      '<div class="nota" id="difTxt" style="padding-top:4px"></div></div>';
    const hum = infoDaHum(info);
    h += '<div class="card"><h3>Lecturas del equipo</h3><div class="tabla"><div class="tr cab-t"><span></span><span>Tª ºC</span>' + (hum ? '<span>HR %</span>' : '') + '</div>';
    [['oda', 'Exterior (ODA)'], ['sup', 'Impulsión (SUP)'], ['eta', 'Extracción (ETA)'], ['eha', 'Expulsión (EHA)']].forEach(x => {
      h += '<div class="tr"><span>' + x[1] + '</span><span><input inputmode="decimal" data-b="lect.t.' + x[0] + '" value="' + esc((b.lect.t || {})[x[0]] || '') + '"></span>' +
        (hum ? '<span><input inputmode="decimal" data-b="lect.h.' + x[0] + '" value="' + esc((b.lect.h || {})[x[0]] || '') + '"></span>' : '') + '</div>';
    });
    h += '</div></div><div id="rendBox">' + htmlRend(b, info) + '</div>';
  } else {
    h += '<div id="rendBox">' + htmlRend(b, info) + '</div>';
  }
  const sw = b.lect.sw || {}, ot = b.lect.otros || {};
  h += '<div class="card"><h3>Software</h3><div class="fila"><label class="campo">Antes<input data-b="lect.sw.antes" value="' + esc(sw.antes || '') + '"></label>' +
    '<label class="campo">Después<input data-b="lect.sw.despues" value="' + esc(sw.despues || '') + '"></label></div>' +
    '<label class="item" style="align-items:center"><input type="checkbox" data-b="lect.sw.actualizado"' + (sw.actualizado ? ' checked' : '') + ' style="width:22px;height:22px"><span>Software actualizado en esta visita</span></label></div>';
  h += '<div class="card"><h3>Otros datos</h3><div class="fila"><label class="campo">Horas funcionamiento<input inputmode="numeric" data-b="lect.otros.horas" value="' + esc(ot.horas || '') + '"></label>' +
    '<label class="campo">Días de filtro<input inputmode="numeric" data-b="lect.otros.filtro" value="' + esc(ot.filtro || '') + '"></label></div>' +
    '<label class="campo">Códigos de error<input data-b="lect.otros.errores" value="' + esc(ot.errores || '') + '" placeholder="Ninguno"></label>' +
    (info && info['Otros datos'] ? '<div class="nota">Este modelo también da: ' + esc(info['Otros datos']) + '</div>' : '') + '</div>';
  return h;
}

/* ---------------- Año 5 / limpieza de conductos ---------------- */

function pasoAno5(b, m) {
  const tol = (m.ajustes || {}).tolerancia || 15;
  const cs = caudales(b.caudales, tol);
  let h = '<div class="nota">Solo en el <b>año 5</b> y en la <b>limpieza de conductos</b>.</div>' +
    '<div class="card"><h3>Comprobación de caudales</h3><div class="nota">Con el valor del certificado de puesta en marcha (± ' + tol + ' %).</div>' +
    '<div class="tabla"><div class="tr cab-t"><span>Velocidad</span><span>PM m³/h</span><span>Hoy</span><span>Δ</span></div>';
  cs.forEach((c, i) => {
    h += '<div class="tr"><span>' + c.vel + ' ' + (c.lado === 'Impulsión' ? 'imp' : 'ext') + '</span><span><input inputmode="decimal" data-b="caudales.' + i + '.pm" value="' + esc(c.pm) + '"></span>' +
      '<span><input inputmode="decimal" data-b="caudales.' + i + '.hoy" value="' + esc(c.hoy) + '"></span><span id="dq' + i + '" class="' + (c.fuera ? 'mal' : '') + '">' +
      (c.delta !== undefined ? (c.delta > 0 ? '+' : '') + c.delta + ' %' : '—') + '</span></div>';
  });
  h += '</div><div class="nota ko" id="caudAviso">' + (cs.some(c => c.fuera) ? 'Hay caudales fuera de tolerancia: se añaden a observaciones.' : '') + '</div></div>';
  h += '<div class="card" style="gap:0"><h3 style="padding-bottom:4px">Limpieza exhaustiva</h3>';
  Object.keys(b.limpieza || {}).forEach(k => {
    h += '<div class="item">' + marcaHtml(b.limpieza[k].e, 'marcaL', k) + '<div class="item-cuerpo"><span>' + esc(k.split('|')[1]) + '</span></div></div>';
  });
  h += '</div><div class="card"><h3>Fotos antes / después</h3><div class="fotos">' + fotosHtml(b.fotosLimpieza, 'quitarFotoL') +
    '<button class="btn-txt" data-acc="fotoL">+ fotos</button></div></div>';
  return h;
}

/* ---------------- M4 Fin ---------------- */

function kitFiltros(b, m) {
  const info = modeloInfo(m, b.equipo.Modelo);
  const ref = info ? String(info['Kit filtros (referencia)'] || '').trim() : '';
  if (ref) {
    const t = (m.tarifas || []).find(x => norm(x.ref) === norm(ref));
    return { ref: ref, desc: t ? t.desc : 'Kit de filtros ' + (b.equipo.Modelo || ''), cant: 1 };
  }
  const mod = norm(b.equipo.Modelo).replace(/comfoair\s*/, '');
  if (!mod) return null;
  const t = (m.tarifas || []).find(x => /filtro/.test(norm(x.sub + ' ' + x.fam)) && /kit|set/.test(norm(x.desc)) && norm(x.desc + ' ' + x.mod).indexOf(mod) >= 0);
  return t ? { ref: t.ref, desc: t.desc, cant: 1 } : null;
}

async function pasoFin(b, m) {
  actualizarRend(b, m);
  if (!b.materialTocado && !(b.material || []).length) {
    const k = kitFiltros(b, m);
    if (k) b.material = [k];
  }
  if (!b.obsEditada) b.obsTexto = textoObservaciones(b, m);
  if (!b.resultadoManual) b.resultado = resultadoPropuesto(b, m);
  const prop = resultadoPropuesto(b, m);
  const nInc = incidencias(b, m).length;
  let h = '<div class="card"><h3>Material utilizado</h3>';
  (b.material || []).forEach((x, i) => {
    h += '<div class="linea-v"><div class="a"><span class="d">' + esc(x.desc) + (x.ref ? ' <span class="nota">' + esc(x.ref) + '</span>' : '') + '</span>' +
      '<input inputmode="decimal" data-b="material.' + i + '.cant" value="' + esc(x.cant) + '"><button class="btn-txt" data-acc="quitarMat" data-i="' + i + '" style="color:#c5221f">✕</button></div></div>';
  });
  h += '<input class="txt" id="buscaMat" placeholder="+ Buscar material en la tarifa (p. ej. «filtro f7 q350»)"><div id="resMat"></div>' +
    '<div class="nota">El kit de filtros se añade solo según el modelo.</div></div>';

  h += '<div class="card"><h3>Observaciones <span class="nota" style="font-weight:400">(se rellenan con los ✗)</span></h3>' +
    '<textarea class="txt" data-b="obsTexto" style="min-height:110px">' + esc(b.obsTexto || '') + '</textarea>' +
    '<input class="txt" id="buscaObs" placeholder="Buscar observación de la lista…"><div id="resObs"></div>' +
    (b.obsEditada ? '<button class="btn-txt" data-acc="regenerar">Volver a generar desde las incidencias</button>' : '') + '</div>';

  h += '<div class="aviso naranja" style="display:flex;flex-direction:column;gap:6px"><span>Resultado propuesto (' + nInc + ' incidencia' + (nInc === 1 ? '' : 's') + '): <b>' + esc(prop) + '</b></span><div class="pills">' +
    ['Conforme', 'Con observaciones', 'No conforme'].map(x => '<button class="pill' + (b.resultado === x ? ' act ' + (x === 'Conforme' ? 'verde' : (x === 'No conforme' ? 'rojo' : 'naranja')) : '') +
      '" data-acc="resultado" data-v="' + x + '">' + x + '</button>').join('') + '</div><span style="font-size:11px">Puedes cambiarlo con un toque.</span></div>';

  const fc = b.firmaCliente ? await urlArchivo(b.firmaCliente) : '';
  const ft = await kv.get('firmaTecnico');
  const ftu = ft ? URL.createObjectURL(ft) : '';
  const u = (await kv.get('usuario')) || {};
  h += '<div class="fila"><div class="card firma-caja"><span class="nota">Firma cliente</span>' +
    (fc ? '<img class="firma-img" src="' + fc + '" data-acc="firmar">' : '<div class="firma-vacia" data-acc="firmar">Toca para firmar</div>') +
    '<input class="txt" data-b="firmaClienteNombre" value="' + esc(b.firmaClienteNombre || b.persona.nombre || '') + '" placeholder="Nombre"></div>' +
    '<div class="card firma-caja"><span class="nota">Firma técnico</span>' + (ftu ? '<img class="firma-img" src="' + ftu + '">' : '<div class="firma-vacia" data-acc="miFirma">Dibujar mi firma</div>') +
    '<span class="nota" style="padding:9px 0">' + esc(u.nombre || '') + '</span></div></div>';

  if (b.val && (b.val.lineas || []).length) {
    const t = totales(b.val.lineas, b.val.iva);
    h += '<div class="card"><h3>Reparación en esta visita</h3><div class="kv"><span>Total cliente</span><b>' + eur(t.total) + '</b></div>' +
      ['Zehnder', 'Norte'].filter(em => t[em].n).map(em => '<div class="kv"><span>Cobro ' + em + '</span><span>' +
        (((b.cobros || {})[em] || {}).importe ? esc(b.cobros[em].forma || '') + ' · ' + eur(n0(b.cobros[em].importe)) : '<span class="mal">pendiente</span>') + '</span></div>').join('') +
      '<button class="btn-txt" data-acc="reparar">Ver / cambiar la valoración</button></div>';
  }
  h += htmlEnvio(b);
  return h;
}

/* ---------------- Acciones ---------------- */

function acciones(b, m, pasos) {
  const repintar = () => ir('mant', {}, true);
  const ir2 = id => { b.paso = id; guardar(); ir('mant'); };
  const idx = () => pasos.findIndex(p => p[0] === b.paso);
  return {
    volver: async () => { await guardarYa(); cerrarVisita(); ir('dia'); },
    paso: el => ir2(pasos[Number(el.getAttribute('data-i'))][0]),
    sig: () => ir2(pasos[Math.min(pasos.length - 1, idx() + 1)][0]),
    ant: () => ir2(pasos[Math.max(0, idx() - 1)][0]),
    subtipo: el => {
      b.subtipo = el.getAttribute('data-v');
      b.instalacion.ContratoAnio = b.subtipo === 'Periódico' ? String(b.anio) : (b.orig.instalacion.ContratoAnio || '');
      guardar(); repintar();
    },
    anio: el => { b.anio = Number(el.getAttribute('data-v')); if (b.subtipo === 'Periódico') b.instalacion.ContratoAnio = String(b.anio); guardar(); repintar(); },
    noAccesible: () => { b.equipo.NumSerie = 'No accesible'; guardar(); repintar(); },
    post: () => {
      b.postratamiento = !b.postratamiento;
      (m.revision || []).filter(r => norm(r.Bloque) === norm(BLOQUE_POST)).forEach(r => {
        const k = claveItem(r.Bloque, r.Punto);
        if (!b.revision[k]) b.revision[k] = { e: 'OK' };
      });
      guardar(); repintar();
    },
    bloque: el => { const n = el.getAttribute('data-n'); if (abiertos.has(n)) abiertos.delete(n); else abiertos.add(n); repintar(); },
    marca: el => {
      const k = el.getAttribute('data-k'); const st = b.revision[k];
      st.e = st.e === 'OK' ? 'KO' : (st.e === 'KO' ? 'NA' : 'OK');
      const bl = k.split('|')[0]; abiertos.add(bl);
      b.obsEditada = b.obsEditada && true;
      guardar(); repintar();
    },
    fotoItem: async el => {
      const k = el.getAttribute('data-k');
      const bl = await elegirFotos(true);
      const st = b.revision[k]; st.fotos = st.fotos || [];
      for (const x of bl) st.fotos.push(await guardarArchivo(b, x, 'foto', 'incidencia'));
      await guardarYa(); repintar();
    },
    quitarFotoItem: async el => {
      if (!(await confirmar('¿Quitar esta foto?', 'Quitar'))) return;
      const st = b.revision[el.getAttribute('data-k')];
      st.fotos = (st.fotos || []).filter(x => x !== el.getAttribute('data-id'));
      await guardarYa(); repintar();
    },
    marcaL: el => {
      const k = el.getAttribute('data-k'); const st = b.limpieza[k];
      st.e = st.e === 'OK' ? 'KO' : (st.e === 'KO' ? 'NA' : 'OK');
      guardar(); repintar();
    },
    fotoL: async () => {
      const bl = await elegirFotos(true);
      b.fotosLimpieza = b.fotosLimpieza || [];
      for (const x of bl) b.fotosLimpieza.push(await guardarArchivo(b, x, 'foto', 'limpieza'));
      await guardarYa(); repintar();
    },
    quitarFotoL: async el => {
      if (!(await confirmar('¿Quitar esta foto?', 'Quitar'))) return;
      b.fotosLimpieza = (b.fotosLimpieza || []).filter(x => x !== el.getAttribute('data-id'));
      await guardarYa(); repintar();
    },
    quitarMat: el => { b.material.splice(Number(el.getAttribute('data-i')), 1); b.materialTocado = true; guardar(); repintar(); },
    addMat: el => {
      const t = (m.tarifas || [])[Number(el.getAttribute('data-t'))];
      if (t) { b.material.push({ ref: t.ref, desc: t.desc, cant: 1 }); b.materialTocado = true; guardar(); repintar(); }
    },
    addObs: el => {
      const t = el.getAttribute('data-t');
      b.obsTexto = (b.obsTexto ? b.obsTexto.replace(/\s+$/, '') + '\n' : '') + t;
      b.obsEditada = true; guardar(); repintar();
    },
    regenerar: () => { b.obsEditada = false; guardar(); repintar(); },
    resultado: el => { b.resultado = el.getAttribute('data-v'); b.resultadoManual = true; guardar(); repintar(); },
    firmar: async () => {
      const bl = await pedirFirma('Firma del cliente', b.firmaClienteNombre || b.persona.nombre || '');
      if (bl) { b.firmaCliente = await guardarArchivo(b, bl, 'firma', 'firma_cliente'); await guardarYa(); repintar(); }
    },
    miFirma: async () => {
      const bl = await pedirFirma('Mi firma', 'Se guarda para todos tus informes');
      if (bl) { await kv.set('firmaTecnico', bl); repintar(); }
    },
    envio: el => { const k = el.getAttribute('data-k'); b.envio[k] = !b.envio[k]; b.envio[k + 'Manual'] = true; guardar(); repintar(); },
    reparar: async () => { await guardarYa(); ir('reparar'); },
    cerrar: async () => {
      if (!(await kv.get('firmaTecnico'))) { toast('Dibuja tu firma antes de finalizar (toca «Dibujar mi firma»).', 'error'); return; }
      actualizarRend(b, m);
      cerrarYEnviar(b, x => {
        if (x.val && (x.val.lineas || []).length) {
          const t = totales(x.val.lineas, x.val.iva);
          const falta = ['Zehnder', 'Norte'].filter(em => t[em].total > 0 && !((x.cobros || {})[em] || {}).forma);
          if (falta.length) return 'Falta indicar el cobro de ' + falta.join(' y ') + ' en «Reparar ahora».';
        }
        return '';
      });
    }
  };
}

/* ---------------- Cambios en campos (sin repintar: no se pierde el foco) ---------------- */

function alCambiar(r, b, m, ruta, val, el) {
  if (/^(persona|equipo|instalacion)\./.test(ruta)) {
    refrescarCampo(r, b, ruta);
    return;
  }
  if (ruta === 'obsTexto') { b.obsEditada = true; return; }
  if (/^revision\./.test(ruta)) { b.obsEditada = b.obsEditada || false; return; }
  if (/^lect\./.test(ruta)) {
    const info = actualizarRend(b, m);
    const box = r.querySelector('#rendBox');
    if (box) box.innerHTML = htmlRend(b, info);
    const d = r.querySelector('#difTxt');
    if (d) {
      const oda = num(b.lect.t.oda), eta = num(b.lect.t.eta);
      d.textContent = (!isNaN(oda) && !isNaN(eta)) ? 'Diferencia interior − exterior: ' + fmtNum(Math.abs(eta - oda), 1) + ' ºC (mínimo ' + ((m.ajustes || {}).difTempMin || 8) + ' ºC)' : '';
    }
    return;
  }
  if (/^caudales\./.test(ruta)) {
    const cs = caudales(b.caudales, (m.ajustes || {}).tolerancia || 15);
    cs.forEach((c, i) => {
      const x = r.querySelector('#dq' + i);
      if (x) { x.textContent = c.delta !== undefined ? (c.delta > 0 ? '+' : '') + c.delta + ' %' : '—'; x.className = c.fuera ? 'mal' : ''; }
    });
    const av = r.querySelector('#caudAviso');
    if (av) av.textContent = cs.some(c => c.fuera) ? 'Hay caudales fuera de tolerancia: se añaden a observaciones.' : '';
    return;
  }
  if (/^material\./.test(ruta)) { b.materialTocado = true; }
}

/* Buscadores de la pantalla Fin (material y observaciones) */
document.addEventListener('input', async e => {
  const id = e.target && e.target.id;
  if (id !== 'buscaMat' && id !== 'buscaObs') return;
  const m = await maestros();
  const q = norm(e.target.value).split(/\s+/).filter(Boolean);
  if (id === 'buscaMat') {
    const box = document.getElementById('resMat');
    if (!q.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="res-lista">' + buscarTarifa(m, q).map(x => '<button data-acc="addMat" data-t="' + x.i + '"><span>' + esc(x.t.desc) +
      ' <span class="nota">' + esc(x.t.ref) + '</span></span><b>' + (x.t.pvp !== '' ? eur(x.t.pvp) : '') + '</b></button>').join('') + '</div>';
  } else {
    const box = document.getElementById('resObs');
    if (!q.length) { box.innerHTML = ''; return; }
    const lista = (m.observaciones || []).filter(o => { const s = norm(o.Texto); return q.every(w => s.indexOf(w) >= 0); }).slice(0, 12);
    const libre = e.target.value.trim();
    box.innerHTML = '<div class="res-lista">' + lista.map(o => '<button data-acc="addObs" data-t="' + esc(o.Texto) + '"><span>' + esc(o.Texto) + '</span><span class="nota">' + esc(o.Gravedad || '') + '</span></button>').join('') +
      '<button data-acc="addObs" data-t="' + esc(libre) + '" style="color:#0b5394;font-weight:600">+ Usar «' + esc(libre) + '» como texto libre</button></div>';
  }
});

export function buscarTarifa(m, palabras) {
  const out = [];
  (m.tarifas || []).forEach((t, i) => {
    const s = norm([t.ref, t.desc, t.mod, t.sub, t.fam, t.tam].join(' '));
    const ws = s.split(/[\s,;/()-]+/);
    const ok = palabras.every(w => w.length <= 2 ? ws.some(x => x.indexOf(w) === 0) : s.indexOf(w) >= 0);
    if (ok) out.push({ t: t, i: i, p: palabras.reduce((a, w) => a + (norm(t.desc).indexOf(w) >= 0 ? 2 : 0) + (norm(t.ref) === w ? 5 : 0), 0) });
  });
  return out.sort((a, b) => b.p - a.p).slice(0, 30);
}

/* ---------------- M5 Reparar ahora: valoración, aceptación y cobros ---------------- */

registrar('reparar', async (app) => {
  const b = visitaAbierta();
  const m = await maestros();
  b.val = b.val || { lineas: [], iva: (m.ajustes || {}).iva || 21 };
  b.cobros = b.cobros || {};
  const dto = descuentoPara(b, m);
  b.val.dtoTexto = dto.texto;
  const t = totales(b.val.lineas, b.val.iva);
  const inc = incidencias(b, m);
  const lineaHtml = (l, i) => '<div class="linea-v"><div class="a"><span class="d">' + esc(l.desc) + '</span>' +
    '<input inputmode="decimal" data-b="val.lineas.' + i + '.cant" value="' + esc(l.cant) + '"><span class="p" id="imp' + i + '">' + eur(importeLinea(l)) + '</span>' +
    '<button class="btn-txt" data-acc="quitarL" data-i="' + i + '" style="color:#c5221f">✕</button></div>' +
    '<div class="b"><span>' + esc(l.ref || '') + ' · PVP ' + (l.manual ? '<input inputmode="decimal" data-b="val.lineas.' + i + '.pvp" value="' + esc(l.pvp) + '" style="width:70px">' : eur(l.pvp)) +
    ' · Dto <input inputmode="decimal" data-b="val.lineas.' + i + '.dto" value="' + esc(l.dto) + '" style="width:44px;text-align:center"> %</span>' +
    (l.cat === 'servicio' ? '<span>Factura: <button class="btn-txt" data-acc="emisor" data-i="' + i + '">' + esc(l.emisor) + ' ▾</button></span>' : '<span>' + esc(l.emisor) + '</span>') + '</div></div>';
  const bloque = em => {
    const ls = b.val.lineas.map((l, i) => [l, i]).filter(x => x[0].emisor === em);
    return '<div class="card' + (em === 'Norte' ? ' borde-teal' : '') + '"><h3 style="color:' + (em === 'Norte' ? '#00474f' : '#0b5394') + '">Factura ' +
      (em === 'Norte' ? 'Zehnder Service Norte · filtros' : 'Zehnder') + '</h3>' +
      (ls.length ? ls.map(x => lineaHtml(x[0], x[1])).join('') : '<div class="nota">' + (em === 'Norte' ? 'Sin filtros vendidos.' : 'Sin líneas.') + '</div>') +
      '<div class="tot"><span>Base · IVA ' + b.val.iva + '%</span><span id="bi' + em + '">' + eur(t[em].base) + ' · ' + eur(t[em].iva) + '</span></div>' +
      '<div class="tot g"><span>Subtotal</span><span id="st' + em + '">' + eur(t[em].total) + '</span></div></div>';
  };
  const firmaA = b.val.firma ? await urlArchivo(b.val.firma) : '';
  const cobro = em => {
    if (!t[em].total) return '';
    const c = b.cobros[em] = b.cobros[em] || {};
    if (!c.importeEditado) c.importe = fmtNum(t[em].total, 2);
    const formas = em === 'Zehnder' ? ['Datáfono Zehnder', 'Ya pagado', 'Transferencia'] : ['TPV La Caixa', 'Ya pagado'];
    return '<div class="card' + (em === 'Norte' ? ' borde-teal' : '') + '"><div style="display:flex;justify-content:space-between"><h3 style="color:' + (em === 'Norte' ? '#00474f' : '#0b5394') + '">Cobro ' + em +
      ' · <span id="cob' + em + '">' + eur(t[em].total) + '</span></h3></div><div class="pills">' +
      formas.map(f => '<button class="pill' + (c.forma === f ? ' act' + (em === 'Norte' ? ' teal' : '') : '') + '" data-acc="forma" data-em="' + em + '" data-v="' + esc(f) + '">' + esc(f) + '</button>').join('') + '</div>' +
      '<div class="fila"><label class="campo">Importe cobrado<input inputmode="decimal" data-b="cobros.' + em + '.importe" value="' + esc(c.importe) + '"></label>' +
      '<label class="campo">Nº operación<input inputmode="numeric" data-b="cobros.' + em + '.operacion" value="' + esc(c.operacion || '') + '"></label></div>' +
      '<div class="fotos">' + (c.ticket ? '<span class="foto-caja"><img class="foto" data-arch="' + esc(c.ticket) + '"><button class="foto-x" data-acc="quitarTicket" data-em="' + em + '">×</button></span>' : '') +
      '<button class="btn-txt" data-acc="ticket" data-em="' + em + '">' + (c.ticket ? 'Repetir foto del ticket' : '+ Foto del ticket') + '</button></div>' +
      '<div class="nota">El ticket va en el email a administración.</div></div>';
  };
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Reparar ahora · valoración y cobro', { color: 'rojo', atras: 'volverFin' }) + '<div class="cuerpo">' +
    (inc.length ? '<div class="nota">Incidencias: <b style="color:#1f2933">' + esc(inc.map(x => x.texto).join(' · ').slice(0, 200)) + '</b></div>' : '') +
    '<div class="aviso verde">Descuento aplicado: <b>' + esc(dto.texto) + '</b></div>' +
    '<input class="txt" id="buscaVal" placeholder="Buscar en la tarifa (p. ej. «ventilador q350»)"><div id="resVal"></div>' +
    '<div class="pills"><button class="pill" data-acc="servicio" data-v="mano de obra">+ Mano de obra</button><button class="pill" data-acc="servicio" data-v="desplazamiento">+ Desplazamiento</button></div>' +
    bloque('Zehnder') + bloque('Norte') +
    '<div class="tot g" style="padding:0 4px"><span>Total cliente</span><span id="totT">' + eur(t.total) + '</span></div>' +
    (t.total ? '<div class="card"><h3>Aceptación del cliente · <span id="totA">' + eur(t.total) + '</span></h3>' +
      (firmaA ? '<img class="firma-img" src="' + firmaA + '" data-acc="firmaA">' : '<div class="firma-vacia" data-acc="firmaA">Toca para que firme el cliente</div>') + '</div>' : '') +
    cobro('Zehnder') + cobro('Norte') +
    '</div><div class="pie"><button class="btn rojo" data-acc="volverFin">Hecho · volver al cierre</button></div>';
  pintarImagenes(r);
  const repintar = () => ir('reparar', {}, true);
  const anadir = tt => {
    const cat = categoria(tt);
    const d = cat === 'filtro' ? dto.filtros : (cat === 'pieza' ? dto.piezas : 0);
    b.val.lineas.push({ ref: tt.ref, desc: tt.desc, cant: 1, pvp: tt.pvp === '' ? 0 : tt.pvp, manual: tt.pvp === '', cat: cat, emisor: cat === 'filtro' ? 'Norte' : 'Zehnder', dto: d });
    guardar(); repintar();
  };
  enlazar(r, {
    volverFin: async () => { await guardarYa(); b.paso = 'fin'; ir('mant'); },
    addVal: el => { const tt = (m.tarifas || [])[Number(el.getAttribute('data-t'))]; if (tt) anadir(tt); },
    servicio: el => {
      const w = el.getAttribute('data-v');
      const tt = (m.tarifas || []).find(x => norm(x.desc + ' ' + x.sub).indexOf(w) >= 0);
      if (tt) anadir(tt);
      else { b.val.lineas.push({ ref: '', desc: w === 'mano de obra' ? 'Mano de obra (h)' : 'Desplazamiento', cant: 1, pvp: 0, manual: true, cat: 'servicio', emisor: 'Zehnder', dto: 0 }); guardar(); repintar(); }
    },
    quitarL: el => { b.val.lineas.splice(Number(el.getAttribute('data-i')), 1); b.val.firma = ''; guardar(); repintar(); },
    emisor: el => { const l = b.val.lineas[Number(el.getAttribute('data-i'))]; l.emisor = l.emisor === 'Zehnder' ? 'Norte' : 'Zehnder'; guardar(); repintar(); },
    firmaA: async () => {
      const bl = await pedirFirma('Aceptación · ' + eur(totales(b.val.lineas, b.val.iva).total), (b.persona || {}).nombre || '');
      if (bl) { b.val.firma = await guardarArchivo(b, bl, 'firma', 'aceptacion'); await guardarYa(); repintar(); }
    },
    forma: el => {
      const em = el.getAttribute('data-em'); const c = b.cobros[em] = b.cobros[em] || {};
      c.forma = el.getAttribute('data-v'); guardar(); repintar();
    },
    ticket: async el => {
      const em = el.getAttribute('data-em');
      const bl = await elegirFotos(false);
      if (bl[0]) { b.cobros[em].ticket = await guardarArchivo(b, bl[0], 'ticket', 'ticket_' + em); await guardarYa(); repintar(); }
    },
    quitarTicket: async el => { if (await confirmar('¿Quitar la foto del ticket?', 'Quitar')) { b.cobros[el.getAttribute('data-em')].ticket = ''; await guardarYa(); repintar(); } }
  }, (ruta) => {
    const mc = ruta.match(/^cobros\.(\w+)\.importe$/);
    if (mc) { b.cobros[mc[1]].importeEditado = true; return; }
    if (!/^val\.lineas\./.test(ruta)) return;
    const tt = totales(b.val.lineas, b.val.iva);
    b.val.lineas.forEach((l, i) => { const x = r.querySelector('#imp' + i); if (x) x.textContent = eur(importeLinea(l)); });
    ['Zehnder', 'Norte'].forEach(em => {
      const bi = r.querySelector('#bi' + em); if (bi) bi.textContent = eur(tt[em].base) + ' · ' + eur(tt[em].iva);
      const st = r.querySelector('#st' + em); if (st) st.textContent = eur(tt[em].total);
      const cb = r.querySelector('#cob' + em); if (cb) cb.textContent = eur(tt[em].total);
    });
    ['#totT', '#totA'].forEach(s => { const x = r.querySelector(s); if (x) x.textContent = eur(tt.total); });
    ['Zehnder', 'Norte'].forEach(em => {
      const c = b.cobros[em];
      if (c && !c.importeEditado) { c.importe = fmtNum(tt[em].total, 2); const x = r.querySelector('[data-b="cobros.' + em + '.importe"]'); if (x) x.value = c.importe; }
    });
  });
  r.querySelector('#buscaVal').addEventListener('input', e => {
    const q = norm(e.target.value).split(/\s+/).filter(Boolean);
    const box = r.querySelector('#resVal');
    if (!q.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="res-lista">' + buscarTarifa(m, q).map(x => '<button data-acc="addVal" data-t="' + x.i + '"><span>' + esc(x.t.desc) +
      ' <span class="nota">' + esc(x.t.ref) + '</span></span><b>' + (x.t.pvp !== '' ? eur(x.t.pvp) : 'sin precio') + '</b></button>').join('') + '</div>';
  });
});
