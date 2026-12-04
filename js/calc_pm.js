/* Cálculos de la puesta en marcha: CTE/RITE, objetivos, % de los ventiladores, equilibrado y resultado */
import { num, n0, norm } from './util.js';

export const VELS = ['Va', 'V1', 'V2', 'V3'];
export const PCT_MAX_CALC = 95;
export const PCT_MAX_REAL = 99;
export const TOL_ESTANCIA = 15;
export const TOL_DESCUADRE = 10;
const LS = 3.6;   // 1 l/s = 3,6 m³/h
const r0 = x => Math.round(x);

/** Clave CTE de una estancia por su nombre (lista "Estancias CTE", la palabra más larga gana) */
export function claveCte(m, nombre) {
  const n = norm(nombre);
  let mejor = '', largo = 0;
  ((m && m.cteEstancias) || []).forEach(r => {
    const p = norm(r['Palabra en el nombre']);
    if (p && n.indexOf(p) >= 0 && p.length > largo) { mejor = String(r.Clave || '').trim(); largo = p.length; }
  });
  return mejor;
}

function valorCte(m, clave, nDorm) {
  const r = ((m && m.cte) || []).find(x => String(x.Clave).trim() === clave);
  if (!r) return 0;
  const col = nDorm <= 1 ? '0-1 dorm. (l/s)' : (nDorm === 2 ? '2 dorm. (l/s)' : '3+ dorm. (l/s)');
  return n0(r[col]) * LS;
}

/** Mínimos de la normativa para un recuperador. Devuelve { tipo, porEstancia:[{min, lado, clave}], imp:{Va,V3}, ext:{Va,V3}, texto } */
export function minimos(m, pm, rec) {
  const est = rec.estancias || [];
  if (pm.tipoLocal === 'Local') {
    const uso = ((m && m.rite) || []).find(x => x['Uso del local'] === pm.usoLocal);
    const lps = uso ? n0(uso['l/s por persona']) : 0;
    const v3 = r0(n0(pm.personas) * lps * LS * 10) / 10;
    return { tipo: 'RITE', porEstancia: est.map(() => null), imp: { V3: v3 }, ext: { V3: v3 },
      texto: uso ? 'RITE ' + uso['Categoría'] + ' (' + pm.usoLocal + '): ' + n0(pm.personas) + ' personas × ' + lps + ' l/s = ' + v3 + ' m³/h' : 'Elige el uso del local y la ocupación' };
  }
  const claves = est.map(e => claveCte(m, e.nombre));
  let nDorm = claves.filter(k => k === 'DORM_PPAL' || k === 'DORM').length;
  // Si no hay "principal", el primer dormitorio cuenta como principal
  if (claves.indexOf('DORM_PPAL') < 0) { const i = claves.indexOf('DORM'); if (i >= 0) claves[i] = 'DORM_PPAL'; }
  const porEstancia = claves.map(k => {
    if (!k) return null;
    if (k === 'HUMEDO_LOCAL') return { clave: k, lado: 'ext', min: r0(valorCte(m, k, nDorm) * 10) / 10 };
    return { clave: k, lado: 'imp', min: r0(valorCte(m, k, nDorm) * 10) / 10 };
  });
  const sumImp = porEstancia.filter(x => x && x.lado === 'imp').reduce((a, x) => a + x.min, 0);
  const sumExtLocal = porEstancia.filter(x => x && x.lado === 'ext').reduce((a, x) => a + x.min, 0);
  const extTotal = Math.max(sumExtLocal, valorCte(m, 'HUMEDO_TOTAL', nDorm));
  const habitables = porEstancia.filter(x => x).length;
  const va = r0(valorCte(m, 'NO_OCUP', nDorm) * habitables * 10) / 10;
  return {
    tipo: 'CTE', nDorm: nDorm, porEstancia: porEstancia,
    imp: { Va: va, V3: r0(sumImp * 10) / 10 }, ext: { Va: va, V3: r0(extTotal * 10) / 10 },
    texto: 'CTE HS3 (' + nDorm + ' dormitorio' + (nDorm === 1 ? '' : 's') + ')'
  };
}

export function sumaDiseno(rec) {
  const est = rec.estancias || [];
  return { imp: est.reduce((a, e) => a + n0(e.imp), 0), ext: est.reduce((a, e) => a + n0(e.ext), 0) };
}

/** Objetivo efectivo de una velocidad y lado (V2 por defecto = suma de estancias) */
export function objetivo(rec, vel, lado) {
  const o = ((rec.objetivos || {})[vel] || {})[lado];
  if (o !== undefined && o !== '' && !isNaN(num(o))) return num(o);
  if (vel === 'V2') return sumaDiseno(rec)[lado];
  return NaN;
}

/** ¿Cumple cada velocidad? (objetivo ≥ mínimo normativo y ≥ lo pedido por el cliente / certificador) */
export function cumple(m, pm, rec) {
  const mins = minimos(m, pm, rec);
  const out = {};
  VELS.forEach(v => {
    out[v] = ['imp', 'ext'].every(l => {
      const ob = objetivo(rec, v, l);
      const mn = (mins[l] || {})[v] || 0;
      const ped = num(((rec.pedido || {})[v] || {})[l]);
      if (isNaN(ob)) return !(mn || !isNaN(ped));
      return ob >= mn - 0.05 && (isNaN(ped) || ob >= ped - 0.05);
    });
  });
  return { mins: mins, porVel: out };
}

/* ---------------- Medición a % de fábrica y % de los ventiladores ---------------- */

export function sumaMedIni(rec) {
  const ms = rec.medIni || [];
  return {
    imp: (rec.estancias || []).reduce((a, e, i) => a + n0((ms[i] || {}).imp), 0),
    ext: (rec.estancias || []).reduce((a, e, i) => a + n0((ms[i] || {}).ext), 0)
  };
}

/** % calculados para cada velocidad: objetivo × % fábrica ÷ suma medida, con máximo del 95 % (el otro se recalcula) */
export function porcentajes(rec) {
  const pf = n0(rec.pctFabrica) || 50;
  const S = sumaMedIni(rec);
  const out = {};
  VELS.forEach(v => {
    const oi = objetivo(rec, v, 'imp'), oe = objetivo(rec, v, 'ext');
    const x = { imp: {}, ext: {} };
    if (S.imp > 0 && S.ext > 0 && !isNaN(oi) && !isNaN(oe)) {
      let pi = oi * pf / S.imp, pe = oe * pf / S.ext;
      x.imp.obj = oi; x.ext.obj = oe;
      if (pi > PCT_MAX_CALC || pe > PCT_MAX_CALC) {
        // El que se pasa queda en 95 %; los dos dan el mismo caudal alcanzable
        const cI = PCT_MAX_CALC * S.imp / pf, cE = PCT_MAX_CALC * S.ext / pf;
        const c = Math.min(pi > PCT_MAX_CALC ? cI : oi, pe > PCT_MAX_CALC ? cE : oe, Math.max(oi, oe));
        pi = c * pf / S.imp; pe = c * pf / S.ext;
        x.limitado = true; x.alcanzable = r0(c);
        x.limitadoLado = pi >= PCT_MAX_CALC - 0.01 ? 'imp' : 'ext';
      }
      x.imp.calc = Math.min(PCT_MAX_CALC, Math.round(pi));
      x.ext.calc = Math.min(PCT_MAX_CALC, Math.round(pe));
    }
    out[v] = x;
  });
  return out;
}

/** % que se usa (el real si lo hay, si no el calculado) */
export function pctUsado(rec, v, lado, pc) {
  const real = num(((rec.pctReal || {})[v] || {})[lado]);
  if (!isNaN(real)) return Math.min(PCT_MAX_REAL, real);
  const p = (pc || porcentajes(rec))[v];
  return p && p[lado] && p[lado].calc !== undefined ? p[lado].calc : NaN;
}

/** Caudal total de una velocidad y lado: medido (si se midió) o estimado con el % programado */
export function caudalVel(rec, v, lado, pc) {
  const fin = ((rec.fin || {})[v]) || [];
  const est = rec.estancias || [];
  const medidos = est.map((e, i) => num((fin[i] || {})[lado]));
  const necesarios = est.map(e => n0(e[lado]) > 0);
  const completos = est.length && necesarios.every((n, i) => !n || !isNaN(medidos[i])) && necesarios.some(Boolean);
  if (completos) return { valor: r0(medidos.reduce((a, x) => a + (isNaN(x) ? 0 : x), 0)), medido: true };
  if (rec.regulacion === 'Caudal') {
    const p = num(((rec.programado || {})[v] || {})[lado]);
    const o = isNaN(p) ? objetivo(rec, v, lado) : p;
    return { valor: isNaN(o) ? NaN : r0(o), medido: false };
  }
  if (rec.regulacion === 'Potenciómetro') { const o = objetivo(rec, v, lado); return { valor: isNaN(o) ? NaN : r0(o), medido: false }; }
  const pf = n0(rec.pctFabrica) || 50;
  const S = sumaMedIni(rec)[lado];
  const pct = pctUsado(rec, v, lado, pc);
  if (!S || isNaN(pct)) { const o = objetivo(rec, v, lado); return { valor: isNaN(o) ? NaN : r0(o), medido: false }; }
  return { valor: r0(pct * S / pf), medido: false };
}

/* ---------------- Medidas finales y comprobaciones ---------------- */

/** Diseño de una estancia en una velocidad (V2 = diseño; V1/V3 proporcionales al objetivo) */
export function disenoEstancia(rec, i, v, lado) {
  const e = (rec.estancias || [])[i] || {};
  const d2 = n0(e[lado]);
  if (v === 'V2' || !d2) return d2;
  const o = objetivo(rec, v, lado), o2 = objetivo(rec, 'V2', lado);
  return isNaN(o) || !o2 ? NaN : r0(d2 * o / o2);
}

/** Caudal por estancia para el certificado: medido o proporcional a V2 medido */
export function caudalEstancia(rec, i, v, lado, pc) {
  const m = num((((rec.fin || {})[v] || [])[i] || {})[lado]);
  if (!isNaN(m)) return r0(m);
  const e = (rec.estancias || [])[i] || {};
  if (!n0(e[lado])) return '';
  const m2 = num((((rec.fin || {}).V2 || [])[i] || {})[lado]);
  const base = isNaN(m2) ? n0(e[lado]) : m2;
  if (v === 'V2') return r0(base);
  const c = caudalVel(rec, v, lado, pc).valor, c2 = caudalVel(rec, 'V2', lado, pc).valor;
  return isNaN(c) || !c2 ? '' : r0(base * c / c2);
}

/** Avisos del equilibrado (estancias fuera de tolerancia, descuadre y CTE en V3) */
export function comprobaciones(m, pm, rec) {
  const av = [];
  const est = rec.estancias || [];
  const vels = pm.passivhaus ? ['V1', 'V2', 'V3'] : ['V2'];
  vels.forEach(v => {
    const fin = (rec.fin || {})[v] || [];
    est.forEach((e, i) => {
      ['imp', 'ext'].forEach(l => {
        const d = disenoEstancia(rec, i, v, l), med = num((fin[i] || {})[l]);
        if (!d || isNaN(med)) return;
        const dev = Math.round((med - d) / d * 100);
        if (Math.abs(dev) > TOL_ESTANCIA) av.push({ tipo: 'estancia', grav: 'Leve', texto: e.nombre + ' (' + (l === 'imp' ? 'impulsión' : 'extracción') + ', ' + v + '): ' + r0(med) + ' frente a ' + d + ' de diseño (' + (dev > 0 ? '+' : '') + dev + ' %, máx. ' + TOL_ESTANCIA + ' %).' });
      });
    });
    const ci = caudalVel(rec, v, 'imp'), ce = caudalVel(rec, v, 'ext');
    if (ci.medido && ce.medido && Math.max(ci.valor, ce.valor) > 0) {
      const des = Math.round(Math.abs(ci.valor - ce.valor) / Math.max(ci.valor, ce.valor) * 1000) / 10;
      if (des >= TOL_DESCUADRE) av.push({ tipo: 'descuadre', grav: 'Importante', texto: 'Descuadre entre impulsión y extracción en ' + v + ': ' + ci.valor + ' / ' + ce.valor + ' m³/h (' + String(des).replace('.', ',') + ' %, tiene que ser menor del ' + TOL_DESCUADRE + ' %).' });
    }
  });
  // Normativa en V3 (por estancia y total), con los caudales de V3 medidos o estimados
  const mins = minimos(m, pm, rec);
  const pc = porcentajes(rec);
  if (mins.tipo === 'CTE') {
    mins.porEstancia.forEach((x, i) => {
      if (!x || !x.min) return;
      const c = caudalEstancia(rec, i, 'V3', x.lado, pc);
      if (c !== '' && c < x.min - 0.05) av.push({ tipo: 'cte', grav: 'Importante', texto: 'CTE HS3 en V3: ' + est[i].nombre + ' da ' + c + ' m³/h y el mínimo es ' + String(x.min).replace('.', ',') + ' m³/h.' });
    });
  }
  ['imp', 'ext'].forEach(l => {
    const mn = (mins[l] || {}).V3;
    const c = caudalVel(rec, 'V3', l, pc).valor;
    if (mn && !isNaN(c) && c < mn - 0.05) av.push({ tipo: 'cte', grav: 'Importante', texto: mins.tipo + ' en V3 (' + (l === 'imp' ? 'impulsión' : 'extracción') + '): ' + c + ' m³/h y el mínimo total es ' + String(mn).replace('.', ',') + ' m³/h.' });
  });
  return av;
}

export function resultadoPM(obs) {
  const g = (obs || []).map(o => o.grav);
  if (g.indexOf('Grave') >= 0) return 'No conforme';
  if (g.indexOf('Importante') >= 0 || g.indexOf('Leve') >= 0) return 'Con incidencia';
  return 'Conforme';
}

export function tipologiaTexto(rec) {
  const ns = (rec.estancias || []).map(e => norm(e.nombre));
  const cuenta = re => ns.filter(n => re.test(n)).length;
  const p = [];
  const coc = cuenta(/cocina/), sal = cuenta(/salon|estar|comedor/);
  if (coc) p.push(cuenta(/cocina.*comedor|comedor.*cocina/) ? 'Cocina-comedor' : 'Cocina');
  if (sal) p.push('salón');
  const d = cuenta(/dormitorio|habitacion|suite/), b = cuenta(/bano|aseo/);
  if (d) p.push(d + 'D');
  if (b) p.push(b + 'B');
  return p.join(' · ');
}
