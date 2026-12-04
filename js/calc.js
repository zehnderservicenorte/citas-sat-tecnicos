/* Cálculos puros (sin pantalla): rendimiento, caudales, descuentos, valoración y resultado */
import { num, n0, norm, red2, fmtNum } from './util.js';

const SI = v => ['si', 'sí', 'true', '1', 'x'].indexOf(norm(v)) >= 0 || v === true;

/** Fila de "Lecturas por modelo" que corresponde al modelo del equipo */
export function modeloInfo(maestros, modelo) {
  const m = norm(modelo);
  if (!m || !maestros) return null;
  let mejor = null, largo = 0;
  (maestros.lecturas || []).forEach(r => {
    const k = norm(r.Modelo);
    if (!k) return;
    if ((m.indexOf(k) >= 0 || k.indexOf(m) >= 0) && k.length > largo) { mejor = r; largo = k.length; }
  });
  return mejor;
}

export function infoDaTemps(info) { return !!info && SI(info['Temperaturas (4)']); }
export function infoDaHum(info) { return !!info && SI(info['Humedades (4)']); }

function humedadAbs(t, hr) {
  const ps = 6.112 * Math.exp(17.62 * t / (243.12 + t));   // hPa (Magnus)
  const pw = hr / 100 * ps;
  return 0.622 * pw / (1013.25 - pw);                         // kg/kg
}

/** Resultado del rendimiento de la unidad. b.lect = { t:{oda,sup,eta,eha}, h:{...}, cond:{bypass,estable} } */
export function rendimiento(b, info, ajustes) {
  const modelo = (b.equipo && b.equipo.Modelo) || 'instalado';
  const lect = b.lect || {};
  const t = lect.t || {}, h = lect.h || {}, cond = lect.cond || {};
  const difMin = n0(ajustes && ajustes.difTempMin) || 8;
  if (!infoDaTemps(info)) {
    return { aplica: false, certificado: false, estado: 'na',
      texto: 'El modelo ' + modelo + ' no dispone de lecturas suficientes para certificar su rendimiento.' };
  }
  const T = ['oda', 'sup', 'eta', 'eha'].map(k => num(t[k]));
  if (T.some(isNaN)) return { aplica: true, pendiente: true, certificado: false, estado: 'pend', texto: 'Faltan temperaturas por anotar.' };
  const [oda, sup, eta] = T;
  const dif = eta - oda;
  const motivos = [];
  if (!cond.bypass) motivos.push('bypass abierto');
  if (!cond.estable) motivos.push('sin 15 minutos a velocidad fija');
  if (Math.abs(dif) < difMin) motivos.push('diferencia de temperatura insuficiente (' + fmtNum(Math.abs(dif), 1) + ' ºC)');
  const r = { aplica: true, dif: red2(dif), difMin: difMin };
  if (motivos.length) {
    return Object.assign(r, { certificado: false, estado: 'na', motivos: motivos,
      texto: 'No ha sido posible certificar el rendimiento por las condiciones de la visita: ' + motivos.join(', ') + '.' });
  }
  const etaT = (sup - oda) / dif * 100;
  r.eta = Math.round(etaT * 10) / 10;
  r.catalogo = num(info['Rendimiento catálogo %']);
  r.minimo = num(info['Mínimo aceptable %']);
  // Humedad (solo entálpicos con 4 humedades)
  const H = ['oda', 'sup', 'eta', 'eha'].map(k => num(h[k]));
  const entalpico = /ental/.test(norm(b.equipo && b.equipo.Intercambiador));
  if (infoDaHum(info) && !H.some(isNaN)) {
    r.humedades = true;
    if (entalpico) {
      const xo = humedadAbs(T[0], H[0]), xs = humedadAbs(T[1], H[1]), xe = humedadAbs(T[2], H[2]);
      r.etaHum = Math.abs(xe - xo) > 1e-5 ? Math.round((xs - xo) / (xe - xo) * 1000) / 10 : null;
    }
  }
  r.humTexto = entalpico ? (r.etaHum !== undefined && r.etaHum !== null ? fmtNum(r.etaHum, 1) + ' %' : 'Sin datos suficientes')
    : 'No aplica (equipo sensible)';
  r.certificado = true;
  if (!isNaN(r.minimo)) {
    r.conforme = r.eta >= r.minimo;
    r.estado = r.conforme ? 'ok' : 'ko';
    r.texto = 'Rendimiento térmico ' + fmtNum(r.eta, 1) + ' % (' + (r.conforme ? 'conforme' : 'no conforme') + ')';
  } else {
    r.estado = 'ok';
    r.texto = 'Rendimiento térmico ' + fmtNum(r.eta, 1) + ' %';
  }
  return r;
}

/** Caudales: [{vel, lado, pm, hoy}] → con delta y fuera de tolerancia */
export function caudales(lista, tol) {
  return (lista || []).map(c => {
    const pm = num(c.pm), hoy = num(c.hoy);
    const x = Object.assign({}, c);
    if (!isNaN(pm) && !isNaN(hoy) && pm > 0) {
      x.delta = Math.round((hoy - pm) / pm * 100);
      x.fuera = Math.abs(x.delta) > (n0(tol) || 15);
    }
    return x;
  });
}

/* ---------------- Valoración (Reparar ahora) ---------------- */

export function categoria(t) {
  const s = norm([t.sub, t.fam, t.cap, t.desc].join(' '));
  if (/filtro/.test(norm([t.sub, t.fam].join(' ')))) return 'filtro';
  if (/mano de obra|desplazamiento|\bhora\b|asistencia tecnica/.test(s)) return 'servicio';
  return 'pieza';
}

/** Descuento que corresponde: uno solo. El comercial de Zehnder (DtoPct del cliente) sustituye al del contrato en piezas */
export function descuentoPara(b, maestros) {
  const inst = b.instalacion || {};
  const contrato = inst.Contrato || 'Ninguno';
  const f = inst.ContratoFecha ? new Date(inst.ContratoFecha) : null;
  const filas = ((maestros && maestros.descuentos) || []).filter(r => norm(r.Contrato) === norm(contrato));
  const enFecha = r => {
    if (!f || isNaN(f)) return true;
    const d = r.Desde ? new Date(r.Desde) : null, hs = r.Hasta ? new Date(r.Hasta) : null;
    return (!d || isNaN(d) || f >= d) && (!hs || isNaN(hs) || f <= hs);
  };
  const r = filas.find(enFecha) || filas[0] || null;
  let piezas = r ? n0(r['% piezas']) : 0;
  const filtros = r ? n0(r['% filtros']) : 0;
  let texto = 'Contrato ' + contrato + (inst.ContratoFecha ? ' (' + String(inst.ContratoFecha).slice(0, 10).split('-').reverse().join('/') + ')' : '') +
    ' · piezas ' + fmtNum(piezas, 0) + ' % · filtros ' + fmtNum(filtros, 0) + ' %';
  const com = n0(b.cliente && b.cliente.DtoPct);
  if (com > 0) { piezas = com; texto = 'Dto. comercial Zehnder ' + fmtNum(com, 0) + ' % en piezas (sustituye al del contrato) · filtros ' + fmtNum(filtros, 0) + ' %'; }
  return { piezas: piezas, filtros: filtros, texto: texto };
}

export function importeLinea(l) {
  return red2(n0(l.cant) * n0(l.pvp) * (1 - n0(l.dto) / 100));
}

export function totales(lineas, iva) {
  const out = {};
  ['Zehnder', 'Norte'].forEach(em => {
    const ls = (lineas || []).filter(l => l.emisor === em && !l.quitada);
    const base = red2(ls.reduce((a, l) => a + importeLinea(l), 0));
    const i = red2(base * (n0(iva) || 21) / 100);
    out[em] = { base: base, iva: i, total: red2(base + i), n: ls.length };
  });
  out.total = red2(out.Zehnder.total + out.Norte.total);
  return out;
}

/* ---------------- Incidencias y resultado ---------------- */

export function incidencias(b, maestros) {
  const out = [];
  Object.keys(b.revision || {}).forEach(k => {
    const r = b.revision[k];
    if (r && r.e === 'KO') out.push({ tipo: 'revision', clave: k, texto: (r.nota || k.split('|')[1] || '').trim(), fotos: r.fotos || [] });
  });
  const tol = maestros && maestros.ajustes ? maestros.ajustes.tolerancia : 15;
  caudales(b.caudales, tol).forEach(c => {
    if (c.fuera) out.push({ tipo: 'caudal', texto: 'Caudal ' + c.vel + ' ' + c.lado.toLowerCase() + ' ' + (c.delta > 0 ? '+' : '') + c.delta +
      ' % respecto al valor de la puesta en marcha.' });
  });
  if (b.rend && b.rend.estado === 'ko') out.push({ tipo: 'rendimiento', texto: b.rend.texto + ', por debajo del mínimo aceptable.' });
  return out;
}

export function textoObservaciones(b, maestros) {
  return incidencias(b, maestros).map((x, i) => (i + 1) + '. ' + x.texto.replace(/\.?$/, '.')).join('\n');
}

export function resultadoPropuesto(b, maestros) {
  return incidencias(b, maestros).length ? 'Con observaciones' : 'Conforme';
}
