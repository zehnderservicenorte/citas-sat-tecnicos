/* Puesta en marcha: 1 Datos · 2 Estancias · 3 Medidas (3a % fábrica, 3b finales) · 4 Observaciones · 5 Fin (albarán)
   + Fotos internas (desde cualquier paso) + Puesta en marcha nula (conserva todo lo tomado) */
import { registrar, ir, cabecera, nuevaRaiz, enlazar, visitaAbierta, guardar, guardarYa, confirmar, cerrarVisita } from './ui.js';
import { kv, borradores } from './db.js';
import { esc, norm, num, n0, toast, aFecha, claveDia, hhmm, fechaCorta } from './util.js';
import { elegirFotos, guardarArchivo, pintarImagenes } from './fotos.js';
import { CAMPOS } from './payload.js';
import { modeloInfo } from './calc.js';
import { VELS, minimos, sumaDiseno, objetivo, cumple, sumaMedIni, porcentajes, caudalVel, disenoEstancia, comprobaciones,
  resultadoPM, tipologiaTexto, PCT_MAX_REAL } from './calc_pm.js';
import { maestros, campoHtml, refrescarCampo, cerrarYEnviar } from './visita.js';
import { buscarTarifa } from './visita_mant.js';

const PASOS = [['datos', 'Datos'], ['estancias', 'Estancias'], ['medidas', 'Medidas'], ['observ', 'Observ.'], ['fin', 'Fin']];
const REGULACIONES = ['Porcentaje', 'Caudal', 'Potenciómetro'];
const GRAVEDADES = ['Leve', 'Importante', 'Grave', 'Info'];
const ESTANCIAS_INICIALES = ['Salón', 'Dormitorio principal', 'Dormitorio 2', 'Cocina', 'Baño'];

/* ---------------- Alta ---------------- */

function nuevoRec(m, modelo, serie) {
  const info = modeloInfo(m, modelo);
  const inter = info ? String(info.Intercambiador || '') : '';
  return {
    modelo: modelo || '', numSerie: serie || '', intercambiador: /^(sensible|ent[aá]lpico)$/i.test(inter) ? inter : '',
    regulacion: info && REGULACIONES.indexOf(info['Regulación']) >= 0 ? info['Regulación'] : 'Porcentaje',
    pctFabrica: 50, estancias: [], objetivos: {}, pedido: {}, medIni: [], pctReal: {}, programado: {}, fin: {}
  };
}

export function nuevoPM(b, v, m) {
  const p = v.persona || {};
  const eq = v.equipo || {};
  b.paso = 'datos';
  const f = aFecha(v.fechaCita) || new Date();
  const rec = nuevoRec(m, eq.Modelo || v.recuperadorOT || '', eq.NumSerie || v.serieOT || '');
  rec.estancias = ESTANCIAS_INICIALES.map(n => ({ planta: '', nombre: n, imp: '', ext: '' }));
  b.pm = {
    fechaPM: claveDia(f), direccion: [p.direccion, p.poblacion].filter(Boolean).join(', '),
    instalador: (v.solicitante || {}).nombre || '', passivhaus: false, tipoLocal: 'Vivienda', usoLocal: '', personas: '',
    recs: [rec], recSel: 0, obs: [], recomendaciones: '', resultado: '', resultadoManual: false,
    medTab: '3a', finVel: 'V2', llegada: hhmm(new Date()), salida: ''
  };
  b.albaran = [];
  b.fotosInt = [];
  b.nula = false;
  b.nulaDatos = { motivos: [], conclusiones: '', conclusionesEditadas: false, visita: '', fotos: [], acciones: [] };
  b.envio = { whatsapp: false, email: false };
}

const rec = b => b.pm.recs[Math.min(b.pm.recSel || 0, b.pm.recs.length - 1)];

/* ---------------- Pantalla por pasos ---------------- */

registrar('pm', async (app) => {
  const b = visitaAbierta();
  const m = await maestros();
  if (b.nula) return ir('pmnula');
  if (!PASOS.some(p => p[0] === b.paso)) b.paso = 'datos';
  const iPaso = PASOS.findIndex(p => p[0] === b.paso);
  let cuerpo = '';
  if (b.paso === 'datos') cuerpo = pasoDatos(b, m);
  if (b.paso === 'estancias') cuerpo = pasoEstancias(b, m);
  if (b.paso === 'medidas') cuerpo = pasoMedidas(b, m);
  if (b.paso === 'observ') cuerpo = pasoObserv(b, m);
  if (b.paso === 'fin') cuerpo = await pasoFin(b, m);
  const ultimo = iPaso === PASOS.length - 1;
  const pie = '<div class="pie">' + (iPaso > 0 ? '<button class="btn sec" data-acc="ant" style="flex:.6">Atrás</button>' : '') +
    (ultimo ? '<button class="btn" data-acc="cerrar">Firmar y enviar a administración</button>' : '<button class="btn" data-acc="sig">Siguiente</button>') + '</div>';
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Puesta en marcha · ' + (b.pm.direccion || ''), {
    atras: 'volver', botones: [{ acc: 'fotos', txt: '📷 ' + (b.fotosInt || []).length }],
    pasos: PASOS.map((p, i) => (i + 1) + ' ' + p[1]), paso: iPaso
  }) + '<div class="cuerpo">' + cuerpo + '</div>' + pie;
  pintarImagenes(r);
  enlazar(r, acciones(b, m), (ruta, val, el) => alCambiar(r, b, m, ruta, val, el));
});

function tabsRecs(b) {
  if (b.pm.recs.length < 2) return '';
  return '<div class="pills">' + b.pm.recs.map((x, i) => '<button class="pill' + (i === b.pm.recSel ? ' act' : '') + '" data-acc="recSel" data-i="' + i + '">Rec. ' + (i + 1) +
    (x.modelo ? ' · ' + esc(x.modelo.replace(/comfoair\s*/i, '')) : '') + '</button>').join('') + '</div>';
}

function campoPM(et, ruta, val, opts) {
  const o = opts || {};
  const v = val === undefined || val === null ? '' : String(val);
  return '<label class="campo' + (v === '' && !o.opcional ? ' falta' : '') + '">' + esc(et) +
    '<input data-b="' + ruta + '" value="' + esc(v) + '"' + (o.tipo ? ' type="' + o.tipo + '"' : '') + (o.extra || '') + '></label>';
}

/* ---------------- 1 Datos ---------------- */

function pasoDatos(b, m) {
  const v = b.ctx || {};
  const pm = b.pm;
  const C = k => CAMPOS.find(c => c.k === k);
  let h = '<div class="card"><div class="fila"><label class="campo">Fecha PM (fija)<input value="' + esc(fechaCorta(aFecha(pm.fechaPM))) + '" disabled></label>' +
    '<label class="campo">Nº OT<input value="' + esc(v.num || '') + '" disabled></label></div>' +
    campoPM('Dirección de la puesta en marcha (nombre del PDF)', 'pm.direccion', pm.direccion) +
    campoPM('Instalador / solicitante', 'pm.instalador', pm.instalador) +
    (v.solicitante && v.solicitante.direccion ? '<div class="nota">' + esc([v.solicitante.direccion, v.solicitante.cp, v.solicitante.poblacion].filter(Boolean).join(', ')) + '</div>' : '') +
    '<div class="pills"><button class="pill' + (pm.tipoLocal !== 'Local' ? ' act' : '') + '" data-acc="tipoLocal" data-v="Vivienda">Vivienda (CTE)</button>' +
    '<button class="pill' + (pm.tipoLocal === 'Local' ? ' act' : '') + '" data-acc="tipoLocal" data-v="Local">Local (RITE)</button></div>';
  if (pm.tipoLocal === 'Local') {
    h += '<div class="fila"><label class="campo">Uso del local<select data-b="pm.usoLocal"><option></option>' +
      (m.rite || []).map(x => '<option' + (x['Uso del local'] === pm.usoLocal ? ' selected' : '') + '>' + esc(x['Uso del local']) + '</option>').join('') +
      '</select></label>' + campoPM('Ocupación (personas)', 'pm.personas', pm.personas, { extra: ' inputmode="numeric"' }) + '</div>';
  }
  h += '</div>';
  pm.recs.forEach((x, i) => {
    h += '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h3>Recuperador ' + (i + 1) + '</h3>' +
      (i > 0 ? '<button class="btn-txt" data-acc="quitarRec" data-i="' + i + '" style="color:#c5221f">Quitar</button>' : '') + '</div>' +
      campoPM('Modelo', 'pm.recs.' + i + '.modelo', x.modelo, { extra: ' list="lmod"' }) +
      '<div class="pills">' + ['Sensible', 'Entálpico'].map(t => '<button class="pill' + (x.intercambiador === t ? ' act' : '') + '" data-acc="inter" data-i="' + i + '" data-v="' + t + '">' + t + '</button>').join('') + '</div>' +
      '<div class="nota">Regulación</div><div class="pills">' + REGULACIONES.map(t => '<button class="pill' + (x.regulacion === t ? ' act' : '') + '" data-acc="regul" data-i="' + i + '" data-v="' + t + '">' +
        (t === 'Porcentaje' ? 'Por %' : (t === 'Caudal' ? 'Por caudal' : 'Potenciómetro')) + '</button>').join('') + '</div>' +
      '<div class="fila">' + campoPM('Nº de serie', 'pm.recs.' + i + '.numSerie', x.numSerie) +
      '<button class="btn sec peq" style="flex:0 0 auto;align-self:flex-end" data-acc="serieNA" data-i="' + i + '">No accesible</button></div></div>';
  });
  h += '<datalist id="lmod">' + (m.lecturas || []).map(x => '<option value="' + esc(x.Modelo) + '">').join('') + '</datalist>' +
    '<button class="btn sec" data-acc="addRec">+ Añadir otro recuperador</button>' +
    '<div class="nota">Con varios recuperadores, cada uno lleva sus estancias y medidas y sale su propio certificado.</div>';
  h += '<div class="card"><h3>Cliente final <span class="nota" style="font-weight:400">(si está)</span></h3>' +
    campoHtml(b, C('nombre')) + campoHtml(b, C('telefono')) + '</div>';
  h += '<label class="card" style="flex-direction:row;align-items:center;gap:10px"><input type="checkbox" data-b="pm.passivhaus"' + (pm.passivhaus ? ' checked' : '') +
    ' style="width:22px;height:22px"><span><b>Certificación Passivhaus</b><br><span class="nota">Se miden también V1 y V3 en cada estancia.</span></span></label>';
  h += '<button class="btn rojo sec" data-acc="nula">Puesta en marcha nula</button>' +
    '<div class="nota">En naranja: lo que no ha llegado con la cita y falta rellenar.</div>';
  return h;
}

/* ---------------- 2 Estancias y objetivos ---------------- */

function pasoEstancias(b, m) {
  const x = rec(b);
  const pm = b.pm;
  const v = b.ctx || {};
  let h = tabsRecs(b);
  // Copiar de otra vivienda de la misma OT (promociones)
  const fuentes = (v.tipologias || []).map((t, i) => ({ id: 's' + i, nombre: t.vivienda || t.direccion || ('Vivienda ' + (i + 1)), recs: t.recs || [] }));
  (b._localesOT || []).forEach((t, i) => fuentes.push({ id: 'l' + i, nombre: t.nombre, recs: t.recs }));
  h += '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span><span class="nota">Tipología</span><br><b>' +
    esc(tipologiaTexto(x) || '—') + '</b></span><label class="campo" style="width:90px">% fábrica<input inputmode="numeric" data-b="pm.recs.' + pm.recSel + '.pctFabrica" value="' + esc(x.pctFabrica) + '"></label></div>' +
    (fuentes.length ? '<div class="pills" style="gap:6px">' + fuentes.map(f => '<button class="chip" data-acc="copiar" data-f="' + f.id + '">Copiar de ' + esc(f.nombre) + ' ›</button>').join('') + '</div>' : '') +
    '<button class="btn-txt" data-acc="buscarCopias">Buscar viviendas de esta OT ya hechas en el móvil</button></div>';
  const mins = minimos(m, pm, x);
  h += '<div class="card"><h3>Caudales de diseño en V2 (m³/h)</h3><div class="tabla"><div class="tr cab-t"><span style="flex:.7">Planta</span><span style="flex:1.8;text-align:left">Estancia</span><span>Impulsión</span><span>Extracción</span><span style="flex:.4"></span></div>';
  (x.estancias || []).forEach((e, i) => {
    const mn = mins.porEstancia[i];
    h += '<div class="tr"><span style="flex:.7"><input data-b="pm.recs.' + pm.recSel + '.estancias.' + i + '.planta" value="' + esc(e.planta) + '" style="text-align:left;font-size:13px"></span>' +
      '<span style="flex:1.8"><input data-b="pm.recs.' + pm.recSel + '.estancias.' + i + '.nombre" value="' + esc(e.nombre) + '" style="text-align:left;font-size:13px">' +
      (mn ? '<span class="nota" style="font-size:10px">CTE ≥ ' + String(mn.min).replace('.', ',') + '</span>' : '') + '</span>' +
      '<span><input inputmode="decimal" data-b="pm.recs.' + pm.recSel + '.estancias.' + i + '.imp" value="' + esc(e.imp) + '"></span>' +
      '<span><input inputmode="decimal" data-b="pm.recs.' + pm.recSel + '.estancias.' + i + '.ext" value="' + esc(e.ext) + '"></span>' +
      '<span style="flex:.4"><button class="btn-txt" data-acc="quitarEst" data-i="' + i + '" style="color:#c5221f">✕</button></span></div>';
  });
  const S = sumaDiseno(x);
  h += '</div><button class="btn-txt" data-acc="addEst">+ Añadir estancia</button>' +
    '<div class="kv" id="totEst"><span>Total ' + (S.imp === S.ext ? '<b class="bien">✓ cuadra</b>' : '<b class="mal">no cuadra</b>') + '</span><b>' + S.imp + ' | ' + S.ext + '</b></div></div>';

  h += '<div class="card" id="objCard">' + htmlObjetivos(b, m) + '</div>';
  return h;
}

function htmlObjetivos(b, m) {
  const x = rec(b), pm = b.pm, i = pm.recSel;
  const c = cumple(m, pm, x);
  const S = sumaDiseno(x);
  let h = '<h3>Caudales objetivo por velocidad (m³/h)</h3><div class="tabla"><div class="tr cab-t"><span></span>' + VELS.map(v => '<span>' + v + '</span>').join('') + '</div>';
  ['imp', 'ext'].forEach(l => {
    h += '<div class="tr"><span>' + (l === 'imp' ? 'Impulsión' : 'Extracción') + '</span>' + VELS.map(v => {
      const val = ((x.objetivos || {})[v] || {})[l];
      return '<span><input inputmode="decimal" data-b="pm.recs.' + i + '.objetivos.' + v + '.' + l + '" value="' + esc(val === undefined ? '' : val) + '"' +
        (v === 'V2' ? ' placeholder="' + S[l] + '"' : '') + '></span>';
    }).join('') + '</div>';
  });
  h += '</div><div class="nota">Va (ausencia) siempre activa. V2 propuesto = suma de estancias (' + S.imp + ' / ' + S.ext + '), editable.</div>';
  h += '<h3 style="margin-top:6px">Mínimos a cumplir</h3><div class="tabla"><div class="tr cab-t"><span></span>' + VELS.map(v => '<span>' + v + '</span>').join('') + '</div>' +
    '<div class="tr"><span>' + esc(c.mins.tipo) + '</span>' + VELS.map(v => {
      const a = (c.mins.imp || {})[v], e = (c.mins.ext || {})[v];
      return '<span style="font-size:11px">' + (a || e ? '≥ ' + [a, e].filter(Boolean).map(z => String(z).replace('.', ',')).filter((z, k, arr) => arr.indexOf(z) === k).join('/') : '—') + '</span>';
    }).join('') + '</div>' +
    '<div class="tr"><span>Pedido cliente</span>' + VELS.map(v => '<span><input inputmode="decimal" data-b="pm.recs.' + i + '.pedido.' + v + '.imp" value="' +
      esc(((x.pedido || {})[v] || {}).imp || '') + '" placeholder="—"></span>').join('') + '</div>' +
    '<div class="tr"><span>¿Cumple?</span>' + VELS.map(v => '<span class="' + (c.porVel[v] ? 'bien' : 'mal') + '">' + (c.porVel[v] ? '✓' : '✗') + '</span>').join('') + '</div></div>' +
    '<div class="nota">' + esc(c.mins.texto) + '. «Pedido cliente»: lo que pida el cliente o el certificador Passivhaus (se aplica a impulsión y extracción).</div>';
  return h;
}

/* ---------------- 3 Medidas ---------------- */

function pasoMedidas(b, m) {
  const pm = b.pm, x = rec(b), i = pm.recSel;
  let h = tabsRecs(b) + '<div class="pills"><button class="pill' + (pm.medTab !== '3b' ? ' act' : '') + '" data-acc="medTab" data-v="3a">3a · Medición a % fábrica</button>' +
    '<button class="pill' + (pm.medTab === '3b' ? ' act' : '') + '" data-acc="medTab" data-v="3b">3b · Medidas finales</button></div>';
  // Las medidas de V2 siempre; V1/V3 en Passivhaus: se igualan los vectores con las estancias
  if (pm.medTab !== '3b') {
    if (x.regulacion === 'Porcentaje') {
      const pf = n0(x.pctFabrica) || 50;
      h += '<div class="card"><h3>Caudal real de cada rejilla con el equipo al ' + pf + ' % (m³/h)</h3><div class="tabla"><div class="tr cab-t"><span>Estancia</span><span>Impulsión</span><span>Extracción</span></div>';
      (x.estancias || []).forEach((e, k) => {
        const mi = (x.medIni || [])[k] || {};
        h += '<div class="tr"><span>' + esc(e.nombre) + '</span><span>' + (n0(e.imp) ? '<input inputmode="decimal" data-b="pm.recs.' + i + '.medIni.' + k + '.imp" value="' + esc(mi.imp || '') + '">' : '—') + '</span>' +
          '<span>' + (n0(e.ext) ? '<input inputmode="decimal" data-b="pm.recs.' + i + '.medIni.' + k + '.ext" value="' + esc(mi.ext || '') + '">' : '—') + '</span></div>';
      });
      const S = sumaMedIni(x);
      h += '<div class="tr" style="font-weight:700"><span>Suma medida</span><span id="smI">' + S.imp + '</span><span id="smE">' + S.ext + '</span></div></div></div>';
      h += '<div class="card" id="pctCard">' + htmlPorcentajes(b) + '</div>';
    } else if (x.regulacion === 'Caudal') {
      h += '<div class="card"><h3>Caudales programados · ' + esc(x.modelo || '') + '</h3><div class="nota">Este equipo se regula por caudal: programa el objetivo y comprueba en medidas finales.</div>' +
        '<div class="tabla"><div class="tr cab-t"><span>Vel.</span><span>Objetivo</span><span>Programado</span></div>';
      VELS.forEach(v => ['imp', 'ext'].forEach(l => {
        const o = objetivo(x, v, l);
        h += '<div class="tr"><span>' + v + ' ' + (l === 'imp' ? 'imp' : 'ext') + '</span><span>' + (isNaN(o) ? '—' : o) + '</span><span><input inputmode="decimal" data-b="pm.recs.' + i + '.programado.' + v + '.' + l +
          '" value="' + esc(((x.programado || {})[v] || {})[l] || '') + '" placeholder="' + (isNaN(o) ? '' : o) + '"></span></div>';
      }));
      h += '</div></div>';
    } else {
      h += '<div class="aviso azul">Equipo con <b>potenciómetro</b>: ajústalo hasta llegar a los objetivos y anota las medidas en <b>3b · Medidas finales</b>.</div>';
    }
    h += '<button class="btn" data-acc="medTab" data-v="3b">Programado · ir a medidas finales</button>';
    return h;
  }
  // 3b
  const vels = ['V1', 'V2', 'V3'];
  const fv = pm.passivhaus ? (pm.finVel || 'V2') : 'V2';
  h += '<div class="pills">' + vels.map(v => '<button class="pill' + (v === fv ? ' act' : '') + '" data-acc="finVel" data-v="' + v + '"' + (!pm.passivhaus && v !== 'V2' ? ' disabled style="opacity:.45"' : '') + '>' + v + '</button>').join('') + '</div>' +
    (!pm.passivhaus ? '<div class="nota">V1 y V3 solo en Passivhaus.</div>' : '');
  h += '<div class="card"><h3>Caudal equilibrado en ' + fv + ' (diseño → medido)</h3><div class="tabla"><div class="tr cab-t"><span>Estancia</span><span>Impulsión</span><span>Extracción</span></div>';
  (x.estancias || []).forEach((e, k) => {
    const md = (((x.fin || {})[fv]) || [])[k] || {};
    const celda = l => {
      const d = disenoEstancia(x, k, fv, l);
      if (!d) return '<span>—</span>';
      return '<span style="display:flex;align-items:center;gap:3px"><span class="nota" style="width:30px;text-align:right">' + (isNaN(d) ? '?' : d) + '→</span><input inputmode="decimal" data-b="pm.recs.' + i + '.fin.' + fv + '.' + k + '.' + l + '" value="' + esc(md[l] || '') + '"></span>';
    };
    h += '<div class="tr"><span>' + esc(e.nombre) + '</span>' + celda('imp') + celda('ext') + '</div>';
  });
  const ci = caudalVel(x, fv, 'imp'), ce = caudalVel(x, fv, 'ext');
  h += '<div class="tr" style="font-weight:700"><span>Suma</span><span id="sfI">' + (ci.medido ? ci.valor : '—') + '</span><span id="sfE">' + (ce.medido ? ce.valor : '—') + '</span></div></div></div>';
  h += '<div id="avisosFin">' + htmlAvisos(b, m) + '</div>';
  return h;
}

function htmlPorcentajes(b) {
  const x = rec(b), i = b.pm.recSel;
  const pc = porcentajes(x);
  const S = sumaMedIni(x);
  if (!S.imp || !S.ext) return '<div class="nota">Anota las medidas de las rejillas para calcular los %.</div>';
  let h = '<h3>Velocidades · ' + esc(x.modelo || '') + ' <span class="nota" style="font-weight:400">por %</span></h3><div class="tabla"><div class="tr cab-t"><span>Vel.</span><span>Objetivo</span><span>% calc.</span><span>% real PM</span></div>';
  let nota = '';
  VELS.forEach(v => {
    const p = pc[v] || {};
    ['imp', 'ext'].forEach(l => {
      const o = objetivo(x, v, l);
      const lim = p.limitado && !isNaN(o) && p.alcanzable < o;
      h += '<div class="tr"><span>' + v + ' ' + (l === 'imp' ? 'Imp' : 'Ext') + '</span><span>' + (isNaN(o) ? '—' : o + (lim ? ' → ' + p.alcanzable : '')) + '</span><span' +
        (p[l] && p[l].calc >= 95 ? ' class="mal"' : '') + '>' + (p[l] && p[l].calc !== undefined ? p[l].calc + (p[l].calc >= 95 ? ' ▲' : '') : '—') + '</span>' +
        '<span><input inputmode="decimal" data-b="pm.recs.' + i + '.pctReal.' + v + '.' + l + '" value="' + esc(((x.pctReal || {})[v] || {})[l] || '') + '" placeholder="—"></span></div>';
    });
    if (p.limitado) nota += '<div class="nota av"><b>' + v + ' limitado al 95 %</b> en ' + (p.limitadoLado === 'imp' ? 'impulsión' : 'extracción') + ': se alcanzan ' + p.alcanzable +
      ' m³/h. El otro ventilador se recalcula para dar el mismo caudal.</div>';
  });
  h += '</div>' + nota + '<div class="nota">% calc. = objetivo × ' + (n0(x.pctFabrica) || 50) + ' ÷ suma medida, con un <b>máximo del 95 %</b>. ' +
    '<b>% real PM</b> admite hasta ' + PCT_MAX_REAL + ' % y, si existe, es el que sale en el certificado.</div>';
  return h;
}

function htmlAvisos(b, m) {
  const av = comprobaciones(m, b.pm, rec(b));
  if (!av.length) return '<div class="aviso verde">Equilibrado dentro de tolerancia y mínimos de la normativa cumplidos ✓</div>';
  return '<div class="card"><h3>Avisos</h3>' + av.map(a => '<div class="nota ' + (a.grav === 'Leve' ? 'av' : 'ko') + '">• ' + esc(a.texto) + '</div>').join('') +
    '<div class="nota">Se pueden añadir a observaciones en el paso 4.</div></div>';
}

/* ---------------- 4 Observaciones ---------------- */

function pasoObserv(b, m) {
  const pm = b.pm;
  let h = '<input class="txt" id="buscaObsPM" placeholder="Buscar observación (p. ej. «sifón»)…"><div id="resObsPM"></div>';
  // Avisos de las medidas, para añadirlos con un toque
  const av = [];
  pm.recs.forEach((x, k) => comprobaciones(m, pm, x).forEach(a => av.push((pm.recs.length > 1 ? 'Rec. ' + (k + 1) + ': ' : '') + a.texto + '||' + a.grav)));
  const ya = new Set((pm.obs || []).map(o => o.texto));
  const pend = av.filter(a => !ya.has(a.split('||')[0]));
  if (pend.length) h += '<div class="card"><h3>Avisos de las medidas</h3>' + pend.map(a => '<button class="chip" style="text-align:left" data-acc="addAviso" data-t="' + esc(a) + '">+ ' + esc(a.split('||')[0]) + '</button>').join('') + '</div>';
  h += '<div class="card"><h3>Observaciones de esta puesta en marcha</h3>';
  if (!(pm.obs || []).length) h += '<div class="nota">Sin observaciones.</div>';
  (pm.obs || []).forEach((o, i) => {
    h += '<div class="item-nota" style="background:#fff;border-color:#cbd2d9"><textarea data-b="pm.obs.' + i + '.texto">' + esc(o.texto) + '</textarea><div class="pills">' +
      GRAVEDADES.map(g => '<button class="pill' + (o.grav === g ? ' act' + (g === 'Grave' ? ' rojo' : (g === 'Leve' ? '' : (g === 'Info' ? ' teal' : ' naranja'))) : '') + '" data-acc="grav" data-i="' + i + '" data-v="' + g + '">' +
        (g === 'Info' ? 'Información' : g) + '</button>').join('') + '<button class="btn-txt" data-acc="quitarObs" data-i="' + i + '" style="color:#c5221f;flex:0">✕</button></div>' +
      (o.grav === 'Info' ? '<span class="nota">Información: no cuenta para el resultado.</span>' : '') + '</div>';
  });
  h += '</div><div class="card"><h3>Recomendaciones <span class="nota" style="font-weight:400">(opcional)</span></h3><textarea class="txt" data-b="pm.recomendaciones">' + esc(pm.recomendaciones || '') + '</textarea></div>';
  const prop = resultadoPM(pm.obs);
  if (!pm.resultadoManual) pm.resultado = prop;
  const n = g => (pm.obs || []).filter(o => o.grav === g).length;
  h += '<div class="aviso naranja" style="display:flex;flex-direction:column;gap:6px"><span>Resultado propuesto por la app (' + [n('Grave') && n('Grave') + ' grave', n('Importante') && n('Importante') + ' importante', n('Leve') && n('Leve') + ' leve'].filter(Boolean).join(', ') + (n('Grave') + n('Importante') + n('Leve') ? '' : 'sin incidencias') + '): <b>' + prop + '</b></span><div class="pills">' +
    ['Conforme', 'Con incidencia', 'No conforme'].map(x => '<button class="pill' + (pm.resultado === x ? ' act ' + (x === 'Conforme' ? 'verde' : (x === 'No conforme' ? 'rojo' : 'naranja')) : '') + '" data-acc="resultado" data-v="' + x + '">' + x + '</button>').join('') +
    '</div><span style="font-size:11px">El técnico puede cambiarlo con un toque.</span></div>';
  return h;
}

/* ---------------- 5 Fin: albarán ---------------- */

function horasEntre(a, b) {
  const p = s => { const m = String(s || '').match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : NaN; };
  const d = p(b) - p(a);
  return isNaN(d) || d <= 0 ? NaN : Math.ceil(d / 30) / 2;
}

function htmlAlbaran(b, rutaBase) {
  const pm = b.pm;
  let h = '<div class="card"><h3>Albarán · lo que ve el técnico</h3><div class="fila"><label class="campo">Llegada<input type="time" data-b="pm.llegada" value="' + esc(pm.llegada || '') + '"></label>' +
    '<label class="campo">Salida<input type="time" data-b="pm.salida" value="' + esc(pm.salida || '') + '"></label></div>';
  (b.albaran || []).forEach((l, i) => {
    h += '<div class="linea-v"><div class="a"><span class="d">' + esc(l.desc) + (l.ref ? ' <span class="nota">' + esc(l.ref) + '</span>' : '') + '</span>' +
      '<input inputmode="decimal" data-b="albaran.' + i + '.cant" value="' + esc(l.cant) + '"><button class="btn-txt" data-acc="quitarAlb" data-i="' + i + '" style="color:#c5221f">✕</button></div></div>';
  });
  h += '<div class="pills"><button class="pill" data-acc="albServ" data-v="desplazamiento">+ Desplazamiento</button><button class="pill" data-acc="albServ" data-v="mano de obra">+ Mano de obra (h)</button></div>' +
    '<input class="txt" id="buscaAlb" placeholder="+ Añadir material de la tarifa (buscador)"><div id="resAlb"></div>' +
    '<div class="nota">Los precios los ven administración e Iñaki. Las líneas pasan solas a la valoración de la OT.</div></div>';
  return h;
}

async function pasoFin(b, m) {
  const pm = b.pm;
  if (!pm.salida) pm.salida = hhmm(new Date());
  const ft = await kv.get('firmaTecnico');
  const u = (await kv.get('usuario')) || {};
  let h = htmlAlbaran(b);
  h += '<div class="card"><h3>Documentos de esta visita</h3>' +
    pm.recs.map((x, i) => '<div class="kv"><span>Certificado PM' + (pm.recs.length > 1 ? ' · rec. ' + (i + 1) : '') + ' · ' + esc((pm.resultado || resultadoPM(pm.obs)).toLowerCase()) + '</span><span>se genera al enviar</span></div>').join('') +
    '<div class="kv"><span>Albarán valorado</span><span>lo hace el servidor</span></div>' +
    '<div class="kv"><span>' + (b.fotosInt || []).length + ' fotos internas</span><button class="btn-txt" data-acc="fotos">ver / añadir</button></div></div>';
  h += '<div class="card"><h3>Firma del técnico</h3>' + (ft ? '<img class="firma-img" src="' + URL.createObjectURL(ft) + '">' : '<div class="firma-vacia">Sin firma: dibújala en ⚙ Ajustes</div>') +
    '<span class="nota">' + esc(u.nombre || '') + ' · la firma se guarda una vez. Sin cobertura, queda en cola y se envía sola.</span></div>';
  return h;
}

/* ---------------- Acciones ---------------- */

function acciones(b, m) {
  const repintar = () => ir('pm', {}, true);
  const pm = b.pm;
  const idx = () => PASOS.findIndex(p => p[0] === b.paso);
  const irPaso = id => { b.paso = id; guardar(); ir('pm'); };
  return Object.assign(accionesAlbaran(b, m, repintar), {
    volver: async () => { await guardarYa(); cerrarVisita(); ir('dia'); },
    paso: el => irPaso(PASOS[Number(el.getAttribute('data-i'))][0]),
    sig: () => irPaso(PASOS[Math.min(PASOS.length - 1, idx() + 1)][0]),
    ant: () => irPaso(PASOS[Math.max(0, idx() - 1)][0]),
    fotos: async () => { await guardarYa(); ir('pmfotos'); },
    nula: async () => {
      if (!(await confirmar('Pasar a puesta en marcha NULA. Los datos y medidas ya tomados se conservan y puedes volver atrás.', 'Pasar a nula'))) return;
      b.nula = true; await guardarYa(); ir('pmnula');
    },
    tipoLocal: el => { pm.tipoLocal = el.getAttribute('data-v'); guardar(); repintar(); },
    inter: el => { pm.recs[+el.getAttribute('data-i')].intercambiador = el.getAttribute('data-v'); guardar(); repintar(); },
    regul: el => { pm.recs[+el.getAttribute('data-i')].regulacion = el.getAttribute('data-v'); guardar(); repintar(); },
    serieNA: el => { pm.recs[+el.getAttribute('data-i')].numSerie = 'No accesible'; guardar(); repintar(); },
    addRec: () => {
      const n = nuevoRec(m, '', '');
      n.estancias = [{ planta: '', nombre: '', imp: '', ext: '' }];
      pm.recs.push(n); guardar(); repintar();
    },
    quitarRec: async el => {
      if (!(await confirmar('¿Quitar el recuperador ' + (+el.getAttribute('data-i') + 1) + ' con sus estancias y medidas?', 'Quitar'))) return;
      pm.recs.splice(+el.getAttribute('data-i'), 1); pm.recSel = 0; guardar(); repintar();
    },
    recSel: el => { pm.recSel = +el.getAttribute('data-i'); guardar(); repintar(); },
    addEst: () => { rec(b).estancias.push({ planta: (rec(b).estancias.slice(-1)[0] || {}).planta || '', nombre: '', imp: '', ext: '' }); guardar(); repintar(); },
    quitarEst: async el => {
      const k = +el.getAttribute('data-i'); const x = rec(b);
      if (!(await confirmar('¿Quitar «' + (x.estancias[k].nombre || 'estancia') + '» y sus medidas?', 'Quitar'))) return;
      x.estancias.splice(k, 1);
      (x.medIni || []).splice(k, 1);
      Object.keys(x.fin || {}).forEach(v => (x.fin[v] || []).splice(k, 1));
      guardar(); repintar();
    },
    buscarCopias: async () => {
      const v = b.ctx || {};
      const otras = (await borradores.todos()).filter(o => o.vivId !== b.vivId && o.pm && (o.ctx || {}).otId === v.otId);
      b._localesOT = otras.map(o => ({ nombre: (o.persona || {}).nombre || o.pm.direccion, recs: o.pm.recs }));
      toast(otras.length ? otras.length + ' vivienda(s) encontradas' : 'No hay otras viviendas de esta OT en el móvil');
      repintar();
    },
    copiar: async el => {
      const f = el.getAttribute('data-f');
      const v = b.ctx || {};
      const fuente = f[0] === 's' ? (v.tipologias || [])[+f.slice(1)] : (b._localesOT || [])[+f.slice(1)];
      const r0 = fuente && fuente.recs && fuente.recs[0];
      if (!r0) return;
      if (!(await confirmar('Copiar estancias, caudales de diseño y objetivos. Se sustituyen los de este recuperador (las medidas no se copian).', 'Copiar'))) return;
      const x = rec(b);
      x.estancias = JSON.parse(JSON.stringify(r0.estancias || []));
      x.objetivos = JSON.parse(JSON.stringify(r0.objetivos || {}));
      if (!x.modelo && r0.modelo) x.modelo = r0.modelo;
      x.medIni = []; x.fin = {};
      guardar(); repintar();
    },
    medTab: el => { pm.medTab = el.getAttribute('data-v'); guardar(); repintar(); },
    finVel: el => { pm.finVel = el.getAttribute('data-v'); guardar(); repintar(); },
    addObs: el => { const [t, g] = el.getAttribute('data-t').split('||'); pm.obs.push({ texto: t, grav: g || 'Leve' }); guardar(); repintar(); },
    addAviso: el => { const [t, g] = el.getAttribute('data-t').split('||'); pm.obs.push({ texto: t, grav: g || 'Leve' }); guardar(); repintar(); },
    grav: el => { pm.obs[+el.getAttribute('data-i')].grav = el.getAttribute('data-v'); guardar(); repintar(); },
    quitarObs: el => { pm.obs.splice(+el.getAttribute('data-i'), 1); guardar(); repintar(); },
    resultado: el => { pm.resultado = el.getAttribute('data-v'); pm.resultadoManual = true; guardar(); repintar(); },
    cerrar: async () => {
      if (!(await kv.get('firmaTecnico'))) { toast('Dibuja tu firma en ⚙ Ajustes antes de enviar.', 'error'); return; }
      if (!pm.resultadoManual) pm.resultado = resultadoPM(pm.obs);
      cerrarYEnviar(b, validarPM(m), { sinFirmaCliente: true });
    }
  });
}

function validarPM(m) {
  return b => {
    const pm = b.pm;
    for (let i = 0; i < pm.recs.length; i++) {
      const x = pm.recs[i];
      const pre = pm.recs.length > 1 ? 'Recuperador ' + (i + 1) + ': ' : '';
      if (!x.modelo) return pre + 'falta el modelo.';
      if (!(x.estancias || []).length) return pre + 'faltan las estancias.';
      const c2 = caudalVel(x, 'V2', 'imp');
      if (!c2.medido) return pre + 'faltan las medidas finales de V2 (paso 3b).';
    }
    return '';
  };
}

/** Acciones del albarán (comunes a la PM normal y a la nula) */
export function accionesAlbaran(b, m, repintar) {
  const pm = b.pm;
  return {
    quitarAlb: el => { b.albaran.splice(+el.getAttribute('data-i'), 1); guardar(); repintar(); },
    albServ: el => {
      const w = el.getAttribute('data-v');
      const opciones = (m.tarifas || []).map((t, i) => ({ t: t, i: i })).filter(x => norm(x.t.desc + ' ' + x.t.sub).indexOf(w) >= 0);
      const horas = horasEntre(pm.llegada, pm.salida);
      const cant = w === 'mano de obra' && !isNaN(horas) ? horas : 1;
      if (opciones.length === 1 || (opciones.length && w === 'mano de obra')) {
        const t = opciones[0].t; b.albaran.push({ ref: t.ref, desc: t.desc, cant: cant }); guardar(); repintar(); return;
      }
      if (!opciones.length) { b.albaran.push({ ref: '', desc: w === 'mano de obra' ? 'Mano de obra oficial (h)' : 'Desplazamiento', cant: cant }); guardar(); repintar(); return; }
      const box = document.getElementById('resAlb');
      if (box) box.innerHTML = '<div class="res-lista">' + opciones.slice(0, 20).map(x => '<button data-acc="addAlb" data-t="' + x.i + '"><span>' + esc(x.t.desc) + '</span></button>').join('') + '</div>';
    },
    addAlb: el => {
      const t = (m.tarifas || [])[+el.getAttribute('data-t')];
      if (!t) return;
      const esMO = /mano de obra/.test(norm(t.desc + ' ' + t.sub));
      const horas = horasEntre(pm.llegada, pm.salida);
      b.albaran.push({ ref: t.ref, desc: t.desc, cant: esMO && !isNaN(horas) ? horas : 1 });
      guardar(); repintar();
    }
  };
}

function alCambiar(r, b, m, ruta, val, el) {
  if (/^persona\./.test(ruta)) { refrescarCampo(r, b, ruta); return; }
  const lab = el && el.closest && el.closest('label.campo');
  if (lab && /^pm\.(direccion|instalador|personas|recs\.\d+\.(modelo|numSerie))$/.test(ruta)) lab.classList.toggle('falta', String(val || '').trim() === '');
  if (/^pm\.recs\.\d+\.(objetivos|pedido|estancias)/.test(ruta) || /^pm\.(usoLocal|personas)/.test(ruta)) {
    const oc = r.querySelector('#objCard');
    const act = document.activeElement && document.activeElement.getAttribute('data-b');
    if (oc && !(act && /objetivos|pedido/.test(act))) oc.innerHTML = htmlObjetivos(b, m);
    else if (oc) { const cc = cumple(m, b.pm, rec(b)); /* el resto se repinta al salir del campo */ }
    const t = r.querySelector('#totEst');
    if (t) { const S = sumaDiseno(rec(b)); t.innerHTML = '<span>Total ' + (S.imp === S.ext ? '<b class="bien">✓ cuadra</b>' : '<b class="mal">no cuadra</b>') + '</span><b>' + S.imp + ' | ' + S.ext + '</b>'; }
  }
  if (/^pm\.recs\.\d+\.(medIni|pctReal)/.test(ruta)) {
    const S = sumaMedIni(rec(b));
    const a = r.querySelector('#smI'), e = r.querySelector('#smE');
    if (a) a.textContent = S.imp; if (e) e.textContent = S.ext;
    if (/medIni/.test(ruta)) { const pc = r.querySelector('#pctCard'); if (pc) pc.innerHTML = htmlPorcentajes(b); }
  }
  if (/^pm\.recs\.\d+\.fin\./.test(ruta)) {
    const x = rec(b), fv = b.pm.passivhaus ? (b.pm.finVel || 'V2') : 'V2';
    const ci = caudalVel(x, fv, 'imp'), ce = caudalVel(x, fv, 'ext');
    const a = r.querySelector('#sfI'), e = r.querySelector('#sfE');
    if (a) a.textContent = ci.medido ? ci.valor : '—'; if (e) e.textContent = ce.medido ? ce.valor : '—';
    const av = r.querySelector('#avisosFin'); if (av) av.innerHTML = htmlAvisos(b, m);
  }
}

/* Repinta la tabla de objetivos al salir de un campo (para no perder el foco mientras se escribe) */
document.addEventListener('focusout', async e => {
  const ruta = e.target && e.target.getAttribute && e.target.getAttribute('data-b');
  if (!ruta || !/^pm\.recs\.\d+\.(objetivos|pedido)/.test(ruta)) return;
  const b = visitaAbierta(); if (!b || !b.pm) return;
  const oc = document.getElementById('objCard'); if (!oc) return;
  const m = await maestros();
  setTimeout(() => { if (!document.activeElement || !/objetivos|pedido/.test(document.activeElement.getAttribute('data-b') || '')) oc.innerHTML = htmlObjetivos(b, m); }, 50);
});

/* Buscadores (observaciones y material del albarán) */
document.addEventListener('input', async e => {
  const id = e.target && e.target.id;
  if (id !== 'buscaObsPM' && id !== 'buscaAlb') return;
  const m = await maestros();
  const txt = e.target.value.trim();
  const q = norm(txt).split(/\s+/).filter(Boolean);
  if (id === 'buscaAlb') {
    const box = document.getElementById('resAlb');
    if (!q.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="res-lista">' + buscarTarifa(m, q).map(x => '<button data-acc="addAlb" data-t="' + x.i + '"><span>' + esc(x.t.desc) +
      ' <span class="nota">' + esc(x.t.ref) + '</span></span></button>').join('') + '</div>';
    return;
  }
  const box = document.getElementById('resObsPM');
  if (!q.length) { box.innerHTML = ''; return; }
  const gravDe = g => /grave/i.test(g) ? 'Grave' : (/import/i.test(g) ? 'Importante' : (/info/i.test(g) ? 'Info' : 'Leve'));
  const lista = (m.observaciones || []).filter(o => /todas|puesta|^$/i.test(norm(o['Tipo visita'] || '')) || norm(o['Tipo visita']).indexOf('puesta') >= 0)
    .filter(o => { const s = norm(o.Texto); return q.every(w => s.indexOf(w) >= 0); }).slice(0, 12);
  box.innerHTML = '<div class="res-lista">' + lista.map(o => '<button data-acc="addObs" data-t="' + esc(o.Texto + '||' + gravDe(o.Gravedad)) + '"><span>' + esc(o.Texto) +
    '</span><span class="nota">' + esc(o.Gravedad || '') + '</span></button>').join('') +
    '<button data-acc="addObs" data-t="' + esc(txt + '||Leve') + '" style="color:#0b5394;font-weight:600">+ Usar «' + esc(txt) + '» como texto libre</button></div>';
});

/* ---------------- Fotos internas (no salen en el certificado) ---------------- */

registrar('pmfotos', async (app) => {
  const b = visitaAbierta();
  const m = await maestros();
  const etiquetas = (m.etiquetasFotos && m.etiquetasFotos.length) ? m.etiquetasFotos : ['Placa / nº serie', 'Equipo', 'Mando', 'Rejillas', 'Incidencia', 'Antes / después'];
  let h = '<div class="aviso azul">Internas: <b>NO</b> salen en el certificado. Quedan en la OT y en el historial de la instalación para administración y técnicos.</div>' +
    '<div class="fila"><button class="btn" data-acc="hacer">📷 Hacer foto</button><button class="btn sec" data-acc="galeria">De la galería</button></div>';
  (b.fotosInt || []).forEach((f, i) => {
    h += '<div class="card"><div style="display:flex;gap:10px"><img class="foto" style="width:96px;height:72px" data-arch="' + esc(f.id) + '"><div style="flex:1;display:flex;flex-direction:column;gap:6px">' +
      '<div class="pills" style="gap:4px">' + etiquetas.map(t => '<button class="chip' + (f.etiqueta === t ? ' act' : '') + '" data-acc="etq" data-i="' + i + '" data-v="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>' +
      '<input class="txt" data-b="fotosInt.' + i + '.nota" value="' + esc(f.nota || '') + '" placeholder="Nota (opcional)"></div></div>' +
      '<button class="btn-txt" data-acc="quitar" data-i="' + i + '" style="color:#c5221f">Quitar foto</button></div>';
  });
  h += '<div class="nota">Etiquetas editables en el Sheet (hoja «Etiquetas fotos»). Sin cobertura se suben solas al volver la señal.</div>';
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Fotos · ' + ((b.pm || {}).direccion || ''), { atras: 'volver' }) + '<div class="cuerpo">' + h + '</div>';
  pintarImagenes(r);
  const anadir = async multiple => {
    const bl = await elegirFotos(multiple);
    b.fotosInt = b.fotosInt || [];
    for (const x of bl) b.fotosInt.push({ id: await guardarArchivo(b, x, 'foto', 'interna'), etiqueta: '', nota: '' });
    await guardarYa(); ir('pmfotos', {}, true);
  };
  enlazar(r, {
    volver: async () => { await guardarYa(); ir(b.nula ? 'pmnula' : 'pm', {}, true); },
    hacer: () => anadir(false),
    galeria: () => anadir(true),
    etq: el => { b.fotosInt[+el.getAttribute('data-i')].etiqueta = el.getAttribute('data-v'); guardar(); ir('pmfotos', {}, true); },
    quitar: async el => { if (await confirmar('¿Quitar esta foto?', 'Quitar')) { b.fotosInt.splice(+el.getAttribute('data-i'), 1); await guardarYa(); ir('pmfotos', {}, true); } }
  });
});

/* ---------------- Puesta en marcha nula ---------------- */

export function conclusionesDe(b, m) {
  const nd = b.nulaDatos;
  return (nd.motivos || []).map((mo, i) => {
    const r = (m.motivosNula || []).find(x => x.Motivo === mo);
    return (i + 1) + ') ' + (r && r['Conclusión para el informe'] ? r['Conclusión para el informe'] : mo);
  }).join('\n');
}

registrar('pmnula', async (app) => {
  const b = visitaAbierta();
  const m = await maestros();
  const nd = b.nulaDatos;
  const C = k => CAMPOS.find(c => c.k === k);
  if (!nd.conclusionesEditadas) nd.conclusiones = conclusionesDe(b, m);
  if (!nd.acciones.length && !nd._accionesIniciadas) { nd.acciones = (m.accionesNula || []).map(x => x['Acción requerida']).filter(Boolean); nd._accionesIniciadas = true; }
  if (!nd.visita) nd.visita = '';
  let h = '<div class="aviso verde">Los datos y medidas ya tomados se conservan. <button class="btn-txt" data-acc="volverPM">Volver a la puesta en marcha normal</button></div>';
  h += '<div class="card"><h3>Motivos <span class="nota" style="font-weight:400">(lista editable en el Sheet)</span></h3><div class="pills" style="gap:6px">' +
    (m.motivosNula || []).map(x => '<button class="chip' + (nd.motivos.indexOf(x.Motivo) >= 0 ? ' act' : '') + '" data-acc="motivo" data-v="' + esc(x.Motivo) + '">' + esc(x.Motivo) + '</button>').join('') +
    nd.motivos.filter(x => !(m.motivosNula || []).some(y => y.Motivo === x)).map(x => '<button class="chip act" data-acc="motivo" data-v="' + esc(x) + '">' + esc(x) + '</button>').join('') +
    '</div><div class="fila"><input class="txt" id="motivoLibre" placeholder="Otro motivo…"><button class="btn sec peq" style="flex:0 0 auto" data-acc="motivoLibre">Añadir</button></div></div>';
  h += '<div class="card"><h3>Fotos con descripción <span class="nota" style="font-weight:400">(salen en el informe)</span></h3>';
  (nd.fotos || []).forEach((f, i) => {
    h += '<div style="display:flex;gap:8px;align-items:flex-start"><img class="foto" style="width:80px;height:60px" data-arch="' + esc(f.id) + '"><textarea class="txt" style="min-height:60px" data-b="nulaDatos.fotos.' + i + '.desc" placeholder="Img.' + (i + 1) + ': qué se ve…">' + esc(f.desc || '') + '</textarea>' +
      '<button class="btn-txt" data-acc="quitarFotoN" data-i="' + i + '" style="color:#c5221f">✕</button></div>';
  });
  h += '<button class="btn-txt" data-acc="fotoN">+ Hacer foto y escribir descripción</button></div>';
  h += '<div class="card"><h3>Visita (qué se encontró)</h3><textarea class="txt" data-b="nulaDatos.visita" placeholder="Al llegar a la vivienda…">' + esc(nd.visita) + '</textarea></div>';
  h += '<div class="card"><h3>Conclusiones</h3><textarea class="txt" style="min-height:120px" data-b="nulaDatos.conclusiones">' + esc(nd.conclusiones) + '</textarea>' +
    (nd.conclusionesEditadas ? '<button class="btn-txt" data-acc="regenConc">Volver a generar desde los motivos</button>' : '<span class="nota">Se rellenan solas con los motivos; puedes cambiarlas.</span>') + '</div>';
  h += '<div class="card" style="gap:0"><h3 style="padding-bottom:4px">Acciones requeridas antes de volver</h3>' +
    (m.accionesNula || []).map(x => x['Acción requerida']).filter(Boolean).concat(nd.acciones.filter(a => !(m.accionesNula || []).some(y => y['Acción requerida'] === a)))
      .map(a => '<label class="item" style="align-items:center"><input type="checkbox" data-acc="accion" data-v="' + esc(a) + '"' + (nd.acciones.indexOf(a) >= 0 ? ' checked' : '') + ' style="width:22px;height:22px;flex:0 0 auto"><span>' + esc(a) + '</span></label>').join('') + '</div>';
  h += '<div class="card"><h3>Cliente final</h3>' + campoHtml(b, C('nombre')) + campoHtml(b, C('telefono')) +
    '<div class="nota">El informe va a nombre del solicitante: ' + esc(b.pm.instalador || '—') + '.</div></div>';
  h += htmlAlbaran(b);
  h += '<div class="nota">Se avisa a administración: «Nula, pendiente de que Zehnder confirme la subsanación».</div>';
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Puesta en marcha nula · ' + (b.pm.direccion || ''), { atras: 'volver', color: 'rojo', botones: [{ acc: 'fotos', txt: '📷 ' + (b.fotosInt || []).length }] }) +
    '<div class="cuerpo">' + h + '</div><div class="pie"><button class="btn rojo" data-acc="cerrarNula">Generar informe de puesta en marcha nula</button></div>';
  pintarImagenes(r);
  const repintar = () => ir('pmnula', {}, true);
  enlazar(r, Object.assign(accionesAlbaran(b, m, repintar), {
    volver: async () => { await guardarYa(); cerrarVisita(); ir('dia'); },
    volverPM: async () => { b.nula = false; await guardarYa(); ir('pm'); },
    fotos: async () => { await guardarYa(); ir('pmfotos'); },
    motivo: el => { const v = el.getAttribute('data-v'); const k = nd.motivos.indexOf(v); if (k >= 0) nd.motivos.splice(k, 1); else nd.motivos.push(v); guardar(); repintar(); },
    motivoLibre: () => { const i = r.querySelector('#motivoLibre'); const v = i.value.trim(); if (v) { nd.motivos.push(v); guardar(); repintar(); } },
    fotoN: async () => {
      const bl = await elegirFotos(false);
      for (const x of bl) nd.fotos.push({ id: await guardarArchivo(b, x, 'foto', 'nula'), desc: '' });
      await guardarYa(); repintar();
    },
    quitarFotoN: async el => { if (await confirmar('¿Quitar esta foto?', 'Quitar')) { nd.fotos.splice(+el.getAttribute('data-i'), 1); await guardarYa(); repintar(); } },
    regenConc: () => { nd.conclusionesEditadas = false; guardar(); repintar(); },
    accion: el => {
      const v = el.getAttribute('data-v'); const k = nd.acciones.indexOf(v);
      setTimeout(() => { if (el.checked && k < 0) nd.acciones.push(v); if (!el.checked && k >= 0) nd.acciones.splice(k, 1); guardar(); }, 0);
    },
    cerrarNula: async () => {
      if (!(await kv.get('firmaTecnico'))) { toast('Dibuja tu firma en ⚙ Ajustes antes de enviar.', 'error'); return; }
      if (!b.pm.salida) b.pm.salida = hhmm(new Date());
      cerrarYEnviar(b, x => (x.nulaDatos.motivos.length ? '' : 'Marca al menos un motivo de la nula.'), { sinFirmaCliente: true });
    }
  }), (ruta) => {
    if (ruta === 'nulaDatos.conclusiones') nd.conclusionesEditadas = true;
    if (/^persona\./.test(ruta)) refrescarCampo(r, b, ruta);
  });
});
