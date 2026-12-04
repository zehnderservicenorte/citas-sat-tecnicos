/* Informes en PDF generados en el propio móvil (sin cobertura), con la estética de los certificados */
import { archivos } from './db.js';
import { blobADataURL, fechaTexto, fechaCorta, aFecha, fmtNum, eur } from './util.js';
const low = x => String(x || '').toLowerCase();
import { caudales, totales, importeLinea } from './calc.js';
import { certificadoPM, informeNula } from './pdf_pm.js';
import { informeReparacion, informeDiagnostico, informeAsistencia } from './pdf_rep.js';

const W = 595.28, H = 841.89, M = 45;
const TEAL = [0, 71, 79], GRIS_CL = [238, 243, 244], LINEA = [201, 214, 216], ROJO = [197, 34, 31], VERDE = [19, 115, 51], GRIS = [123, 135, 148];
const ARRIBA = 120, ABAJO = H - 78;
const _img = {};

export async function imagen(url) {
  if (_img[url]) return _img[url];
  const r = await fetch(url);
  _img[url] = await blobADataURL(await r.blob());
  return _img[url];
}

export async function dataArchivo(id) {
  if (!id) return null;
  const a = await archivos.get(id);
  if (!a) return null;
  const d = await blobADataURL(a.blob);
  const dim = await new Promise(ok => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => ok({ w: 4, h: 3 }); i.src = d; });
  return { d: d, w: dim.w, h: dim.h, tipo: a.blob.type === 'image/png' ? 'PNG' : 'JPEG' };
}

/** Caracteres que las fuentes estándar del PDF no tienen */
export function t(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/³/g, '3').replace(/²/g, '2').replace(/−/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/→/g, '->').replace(/✓/g, 'OK').replace(/✗/g, 'X')
    .replace(/[←-⇿☀-➿\uD800-\uDFFF]/g, '');
}

export class Doc {
  constructor(titulo, subtitulo, logos, color) {
    this.color = color || TEAL;
    const { jsPDF } = window.jspdf;
    this.pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
    this.titulo = titulo; this.sub = subtitulo; this.logos = logos;
    this.y = ARRIBA;
    this.fondo();
  }
  fondo() {
    const p = this.pdf;
    p.setFillColor(...this.color); p.rect(M, 23, W - 2 * M, 72, 'F');
    p.setTextColor(255, 255, 255); p.setFont('helvetica', 'normal'); p.setFontSize(20); p.text(t(this.titulo), M + 16, 58);
    p.setFontSize(9); p.text(t(this.sub), M + 16, 76);
    if (this.logos.z) p.addImage(this.logos.z, 'PNG', W - M - 70, 28, 62, 57);
    p.setTextColor(0, 0, 0);
  }
  nuevaPagina() { this.pdf.addPage(); this.fondo(); this.y = ARRIBA; }
  sitio(h) { if (this.y + h > ABAJO) this.nuevaPagina(); }
  parrafo(txt, o) {
    const op = o || {};
    const p = this.pdf;
    p.setFont('helvetica', op.bold ? 'bold' : (op.italic ? 'italic' : 'normal'));
    p.setFontSize(op.size || 9.5);
    p.setTextColor(...(op.color || [0, 0, 0]));
    const lh = (op.size || 9.5) * 1.42;
    const lineas = p.splitTextToSize(t(txt), op.ancho || (W - 2 * M));
    lineas.forEach(l => { this.sitio(lh); p.text(l, op.x || M, this.y + lh * 0.75); this.y += lh; });
    this.y += op.despues === undefined ? 5 : op.despues;
    p.setTextColor(0, 0, 0);
  }
  seccion(txt) {
    this.sitio(80);
    this.y += 8;
    this.parrafo(txt.toUpperCase(), { bold: true, size: 10, color: TEAL, despues: 4 });
  }
  /** Tabla: cab = ['A','B'], filas = [[..]], anchos en pt, op = { alinear:{i:'center'}, color:(fila,col)=>[r,g,b], negrita:(f,c)=>bool, sinCab, colFondo } */
  tabla(cab, filas, anchos, op) {
    const o = op || {};
    const p = this.pdf;
    const fs = o.size || 8.3, pad = 3, lh = fs * 1.3;
    const dibCab = () => {
      if (o.sinCab) return;
      this.sitio(lh + 2 * pad + 40);
      p.setFillColor(...TEAL); p.rect(M, this.y, anchos.reduce((a, x) => a + x, 0), lh + 2 * pad, 'F');
      p.setFont('helvetica', 'bold'); p.setFontSize(fs); p.setTextColor(255, 255, 255);
      let x = M;
      cab.forEach((c, i) => { this.celda(c, x, this.y + pad, anchos[i], (o.alinear || {})[i]); x += anchos[i]; });
      p.setTextColor(0, 0, 0);
      this.y += lh + 2 * pad;
    };
    dibCab();
    filas.forEach((f, fi) => {
      p.setFont('helvetica', 'normal'); p.setFontSize(fs);
      const ls = f.map((c, i) => p.splitTextToSize(t(c), anchos[i] - 2 * pad));
      const hh = Math.max(...ls.map(l => l.length)) * lh + 2 * pad;
      if (this.y + hh > ABAJO) { this.nuevaPagina(); dibCab(); }
      let x = M;
      f.forEach((c, i) => {
        if (o.colFondo && o.colFondo(fi, i)) { p.setFillColor(...o.colFondo(fi, i)); p.rect(x, this.y, anchos[i], hh, 'F'); }
        const col = o.color ? o.color(fi, i) : null;
        p.setTextColor(...(col || [0, 0, 0]));
        p.setFont('helvetica', (o.negrita && o.negrita(fi, i)) ? 'bold' : 'normal');
        this.celda(ls[i], x, this.y + pad, anchos[i], (o.alinear || {})[i], true);
        x += anchos[i];
      });
      p.setTextColor(0, 0, 0);
      p.setDrawColor(...LINEA); p.setLineWidth(0.4);
      p.line(M, this.y + hh, M + anchos.reduce((a, x2) => a + x2, 0), this.y + hh);
      this.y += hh;
    });
    this.y += 6;
  }
  celda(txt, x, y, w, al, yaPartido) {
    const p = this.pdf;
    const fs = p.getFontSize(), lh = fs * 1.3;
    const ls = yaPartido ? txt : p.splitTextToSize(t(txt), w - 6);
    ls.forEach((l, k) => {
      const yy = y + lh * 0.78 + k * lh;
      if (al === 'center') p.text(l, x + w / 2, yy, { align: 'center' });
      else if (al === 'right') p.text(l, x + w - 3, yy, { align: 'right' });
      else p.text(l, x + 3, yy);
    });
  }
  datos(pares) {
    const anch = [120, W - 2 * M - 120];
    this.tabla(['', ''], pares.filter(x => x[1] !== '' && x[1] !== undefined && x[1] !== null).map(x => [x[0], String(x[1])]), anch,
      { sinCab: true, size: 8.5, negrita: (f, c) => c === 0, colFondo: (f, c) => c === 0 ? GRIS_CL : null });
  }
  nota(txt) { this.parrafo(txt, { size: 7.5, color: GRIS, despues: 4 }); }
  async fotos(lista) {
    const cw = (W - 2 * M - 14) / 2;
    for (let i = 0; i < lista.length; i += 2) {
      const par = [];
      for (const f of lista.slice(i, i + 2)) { const d = await dataArchivo(f.id); if (d) par.push(Object.assign(d, { pie: f.pie })); }
      if (!par.length) continue;
      this.pdf.setFontSize(8); this.pdf.setFont('helvetica', 'normal');
      par.forEach(d => { d.lineas = this.pdf.splitTextToSize(t(d.pie || ''), cw).slice(0, 5); });
      const nl = Math.max(...par.map(d => d.lineas.length));
      const alto = Math.max(...par.map(d => Math.min(cw * 0.8 * d.h / d.w, 200)));
      this.sitio(alto + 14 + nl * 10);
      par.forEach((d, k) => {
        let w = cw * 0.8, h = w * d.h / d.w;
        if (h > 200) { h = 200; w = h * d.w / d.h; }
        const x = M + k * (cw + 14);
        this.pdf.addImage(d.d, d.tipo, x, this.y, w, h);
        this.pdf.setFontSize(8); this.pdf.setFont('helvetica', 'normal');
        d.lineas.forEach((l, k) => this.pdf.text(l, x, this.y + alto + 11 + k * 10));
      });
      this.y += alto + 14 + nl * 10;
    }
  }
  async firmas(cli, cliNombre, tec, tecNombre) {
    this.sitio(110);
    const p = this.pdf, cw = (W - 2 * M - 20) / 2;
    p.setFont('helvetica', 'bold'); p.setFontSize(8.5);
    p.text('Firma del cliente', M, this.y + 9); p.text('Firma del técnico', M + cw + 20, this.y + 9);
    const y0 = this.y + 16;
    const pon = (d, x) => {
      if (!d) return;
      let h = 52, w = h * d.w / d.h;
      if (w > cw) { w = cw; h = w * d.h / d.w; }
      p.addImage(d.d, d.tipo, x, y0 + 52 - h, w, h);
    };
    pon(cli, M); pon(tec, M + cw + 20);
    p.setDrawColor(150, 150, 150); p.setLineWidth(0.5);
    p.line(M, y0 + 56, M + cw, y0 + 56); p.line(M + cw + 20, y0 + 56, W - M, y0 + 56);
    p.setFont('helvetica', 'normal'); p.setFontSize(8.5);
    p.text(t(cliNombre || ''), M, y0 + 68); p.text(t(tecNombre || ''), M + cw + 20, y0 + 68);
    this.y = y0 + 80;
  }
  pies(empresaLinea) {
    const p = this.pdf;
    const n = p.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      p.setPage(i);
      p.setFont('helvetica', 'normal'); p.setFontSize(7); p.setTextColor(0, 0, 0);
      p.text(t(empresaLinea[0]), M, H - 44);
      p.text(t(empresaLinea[1]), M, H - 35);
      if (this.logos.s) p.addImage(this.logos.s, 'PNG', W - M - 40, H - 61, 40, 37);
      p.text('Página ' + i + ' de ' + n, W - M - 50, H - 35, { align: 'right' });
    }
  }
  blob() { return this.pdf.output('blob'); }
}

export const PIE_ZEHNDER = ['Zehnder Group Ibérica Indoor Climate, S.A.U. · Raimon Casellas, 131 · 08205 · Sabadell · Barcelona',
  'España T +34 900 700 110 · info@zehnder.es · www.zehnder.es · CIF ESA-59069922'];

function frasesResultado(tipoTxt) {
  return {
    'Conforme': 'El ' + tipoTxt + ' ha sido realizado conforme a los parámetros y exigencias Zehnder Service.',
    'Con observaciones': 'El ' + tipoTxt + ' ha sido realizado conforme a los parámetros y exigencias Zehnder Service, con las observaciones indicadas en el apartado anterior.',
    'No conforme': 'El ' + tipoTxt + ' se ha realizado, pero el resultado es NO CONFORME con los parámetros y exigencias Zehnder Service por los motivos indicados en el apartado de observaciones. Se recomienda subsanarlos para garantizar el correcto funcionamiento de la instalación.'
  };
}

export async function generarPdf(b, m, firmaTecnico, usuario) {
  const logos = { z: await imagen('img/logo_zehnder.png'), s: await imagen('img/logo_service.png') };
  const ft = firmaTecnico ? await dataArchivoBlob(firmaTecnico) : null;
  const fc = await dataArchivo(b.firmaCliente);
  if (b.tipo === 'Puesta en marcha') return b.nula ? informeNula(b, m, logos, ft, usuario) : certificadoPM(b, m, ft, usuario);
  if (b.tipo === 'Reparación') return informeReparacion(b, m, logos, fc, ft, usuario);
  if (b.tipo === 'Diagnóstico') return informeDiagnostico(b, m, logos, fc, ft, usuario);
  if (b.tipo === 'Asistencia') return informeAsistencia(b, m, logos, fc, ft, usuario);
  return b.tipo === 'Mantenimiento' ? informeMant(b, m, logos, fc, ft, usuario) : parteGenerico(b, m, logos, fc, ft, usuario);
}

export async function dataArchivoBlob(blob) {
  const d = await blobADataURL(blob);
  const dim = await new Promise(ok => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => ok({ w: 3, h: 1 }); i.src = d; });
  return { d: d, w: dim.w, h: dim.h, tipo: 'PNG' };
}

export function cabeceraComun(doc, b, m, refTxt, intro) {
  const v = b.ctx || {}, pp = v.persona || {};
  const lugar = (m.norte && m.norte.poblacion) || 'Morga';
  const fin = aFecha(b.cerradaEn) || new Date();
  doc.parrafo(lugar + ', ' + fechaTexto(fin), { despues: 8 });
  doc.parrafo('Ref.: ' + refTxt + ' en ' + [pp.direccion, pp.poblacion].filter(Boolean).join(', ') + '.', { bold: true });
  doc.parrafo(intro);
}

async function informeMant(b, m, logos, fc, ft, u) {
  const v = b.ctx || {}, pp = v.persona || {}, e = b.equipo || {}, p = b.persona || {};
  const anio5 = b.subtipo === 'Limpieza de conductos' || (b.subtipo === 'Periódico' && Number(b.anio) === 5);
  const sub = [b.subtipo + (b.subtipo === 'Periódico' && b.anio ? ' · año ' + b.anio + ' de 5' : ''), v.num].filter(Boolean).join(' · ');
  const doc = new Doc('Informe de mantenimiento', sub, logos);
  cabeceraComun(doc, b, m, 'Mantenimiento ' + low(b.subtipo === 'Limpieza de conductos' ? 'con limpieza de conductos' : b.subtipo) + ' de la instalación de ventilación de vivienda',
    'En el presente informe, Zehnder Service certifica que se ha realizado el mantenimiento de la instalación de ventilación de confort con recuperación de calor Zehnder indicada, con el resultado y las observaciones que se detallan a continuación.');
  const fin = aFecha(b.cerradaEn) || new Date();
  doc.datos([
    ['Cliente:', [p.nombre, p.telefono].filter(Boolean).join(' · ')],
    ['Dirección:', [pp.direccion, [pp.cp, pp.poblacion].filter(Boolean).join(' '), pp.provincia ? '(' + pp.provincia + ')' : ''].filter(Boolean).join(', ')],
    ['Fecha de la visita:', fechaCorta(fin)],
    ['Tipo:', 'Mantenimiento ' + low(b.subtipo) + (b.subtipo === 'Periódico' && b.anio ? ' · año ' + b.anio + ' de 5' : '') +
      ((v.mantenimientos || []).length ? ' (anteriores: ' + v.mantenimientos.map(f => fechaCorta(aFecha(f))).join(', ') + ')' : '')],
    ['Equipo:', ['Zehnder ' + (e.Modelo || ''), e.Intercambiador, e.Version ? 'versión ' + e.Version : '', e.AnioFabricacion ? 'fabricación ' + e.AnioFabricacion : ''].filter(Boolean).join(' · ')],
    ['Número de serie:', e.NumSerie || 'No accesible'],
    ['Control:', [e.Control, e.BasicLuxe].filter(Boolean).join(' · ')],
    ['Garantía:', e.GarantiaHasta ? 'Hasta ' + fechaCorta(aFecha(e.GarantiaHasta)) : ''],
    ['Técnico:', u.nombre || '']
  ]);

  // Revisión
  doc.seccion('Revisión realizada');
  const filas = [], estCol = [];
  let blAnt = null;
  Object.keys(b.revision || {}).forEach(k => {
    const [bl, pu] = k.split('|');
    if (/postratamiento/i.test(bl) && !b.postratamiento) return;
    const st = b.revision[k].e;
    filas.push([bl === blAnt ? '' : bl, pu, st === 'KO' ? 'Incidencia' : (st === 'NA' ? 'N/A' : 'OK')]);
    estCol.push(st);
    blAnt = bl;
  });
  doc.tabla(['Bloque', 'Punto revisado', 'Estado'], filas, [150, W - 2 * M - 220, 70], {
    alinear: { 2: 'center' }, negrita: (f, c) => c === 2,
    color: (f, c) => c === 2 ? (estCol[f] === 'KO' ? ROJO : (estCol[f] === 'NA' ? GRIS : VERDE)) : null,
    colFondo: (f, c) => c === 0 ? GRIS_CL : null
  });

  // Rendimiento
  doc.seccion('Certificado de rendimiento de la unidad');
  const r = b.rend || {};
  if (r.certificado) {
    const lt = (b.lect || {}).t || {}, lh = (b.lect || {}).h || {};
    doc.parrafo('Lecturas tomadas del propio equipo con el bypass cerrado y tras 15 minutos a velocidad constante. Diferencia de temperatura interior-exterior: ' + fmtNum(Math.abs(r.dif), 1) + ' ºC.', { size: 8.5 });
    const conH = r.humedades;
    doc.tabla(['Punto de medida', 'Temperatura ºC'].concat(conH ? ['Humedad relativa %'] : []),
      [['Exterior (ODA)', 'oda'], ['Impulsión (SUP)', 'sup'], ['Extracción (ETA)', 'eta'], ['Expulsión (EHA)', 'eha']].map(x => [x[0], String(lt[x[1]] || '')].concat(conH ? [String(lh[x[1]] || '')] : [])),
      conH ? [170, (W - 2 * M - 170) / 2, (W - 2 * M - 170) / 2] : [170, W - 2 * M - 170], { alinear: { 1: 'center', 2: 'center' } });
    const res = [['Rendimiento térmico medido', fmtNum(r.eta, 1) + ' %']];
    if (!isNaN(r.catalogo)) res.push(['Rendimiento de catálogo', fmtNum(r.catalogo, 0) + ' %']);
    if (!isNaN(r.minimo)) res.push(['Mínimo aceptable', fmtNum(r.minimo, 0) + ' %']);
    res.push(['Recuperación de humedad', r.humTexto || '-']);
    if (!isNaN(r.minimo)) res.push(['Resultado', r.conforme ? 'RENDIMIENTO CONFORME' : 'RENDIMIENTO NO CONFORME']);
    doc.tabla(['', ''], res, [170, W - 2 * M - 170], { sinCab: true, size: 8.5, negrita: (f, c) => c === 0 || f === res.length - 1,
      colFondo: (f, c) => c === 0 ? GRIS_CL : null, color: (f, c) => (c === 1 && f === res.length - 1 && !isNaN(r.minimo)) ? (r.conforme ? VERDE : ROJO) : null });
    doc.parrafo('Rendimiento térmico = (T impulsión - T exterior) / (T extracción - T exterior) = (' + lt.sup + ' - ' + lt.oda + ') / (' + lt.eta + ' - ' + lt.oda + ').', { size: 8 });
  } else {
    doc.parrafo(r.texto || 'No se han tomado lecturas para certificar el rendimiento.');
  }

  // Software y datos
  const sw = (b.lect || {}).sw || {}, ot = (b.lect || {}).otros || {};
  const sd = [];
  if (sw.antes || sw.despues) sd.push(['Versión de software', (sw.antes || '-') + (sw.despues && sw.despues !== sw.antes ? ' -> ' + sw.despues : '') + (sw.actualizado ? ' (actualizado en esta visita)' : '')]);
  if (ot.horas) sd.push(['Horas de funcionamiento', ot.horas + ' h']);
  if (ot.filtro) sd.push(['Contador de filtro', ot.filtro + ' días']);
  sd.push(['Códigos de error', ot.errores || 'Ninguno']);
  doc.seccion('Software y datos del equipo');
  doc.tabla(['Dato', 'Valor'], sd, [170, W - 2 * M - 170]);

  if (anio5) {
    const tol = (m.ajustes || {}).tolerancia || 15;
    const cs = caudales(b.caudales, tol).filter(c => c.pm !== '' || c.hoy !== '');
    doc.seccion('Comprobación de caudales');
    if (cs.length) {
      doc.tabla(['Velocidad', 'Puesta en marcha m³/h', 'Medido hoy m³/h', 'Diferencia'],
        cs.map(c => [c.vel + ' ' + c.lado.toLowerCase(), String(c.pm), String(c.hoy), c.delta !== undefined ? (c.delta > 0 ? '+' : '') + c.delta + ' %' : '-']),
        [130, (W - 2 * M - 130) / 3, (W - 2 * M - 130) / 3, (W - 2 * M - 130) / 3],
        { alinear: { 1: 'center', 2: 'center', 3: 'center' }, color: (f, c) => (c === 3 && cs[f].fuera) ? ROJO : null, negrita: (f, c) => c === 3 && cs[f].fuera });
      doc.parrafo('Tolerancia +/- ' + tol + ' % respecto al certificado de puesta en marcha.', { size: 8 });
    } else doc.parrafo('Sin mediciones anotadas.', { size: 8.5 });
    doc.seccion('Limpieza exhaustiva');
    doc.tabla(['Trabajo', 'Estado'], Object.keys(b.limpieza || {}).map(k => [k.split('|')[1], b.limpieza[k].e === 'KO' ? 'No realizado' : (b.limpieza[k].e === 'NA' ? 'N/A' : 'Realizado')]),
      [W - 2 * M - 110, 110], { alinear: { 1: 'center' } });
  }

  if ((b.material || []).length) {
    doc.seccion('Material utilizado');
    doc.tabla(['Referencia', 'Descripción', 'Ud.'], b.material.map(x => [x.ref || '', x.desc, String(x.cant)]), [90, W - 2 * M - 130, 40], { alinear: { 2: 'center' } });
  }

  doc.seccion('Observaciones');
  doc.parrafo(b.obsTexto || 'Sin observaciones.');
  const fotos = [];
  Object.keys(b.revision || {}).forEach(k => { const st = b.revision[k]; if (st.e === 'KO') (st.fotos || []).forEach(id => fotos.push({ id: id, pie: k.split('|')[1] })); });
  (b.fotosLimpieza || []).forEach(id => fotos.push({ id: id, pie: 'Limpieza' }));
  if (fotos.length) await doc.fotos(fotos.map((f, i) => ({ id: f.id, pie: 'Img.' + (i + 1) + ': ' + f.pie })));

  if (b.val && (b.val.lineas || []).length) {
    const tt = totales(b.val.lineas, b.val.iva);
    doc.seccion('Reparación realizada en la visita');
    doc.tabla(['Referencia', 'Descripción', 'Ud.'], b.val.lineas.map(l => [l.ref || '', l.desc, String(l.cant)]), [90, W - 2 * M - 130, 40], { alinear: { 2: 'center' } });
    const cob = ['Zehnder', 'Norte'].map(em => (b.cobros || {})[em]).filter(c => c && c.forma).map(c => c.forma + (c.operacion ? ' · op. ' + c.operacion : '')).join(' · ');
    doc.tabla(['Concepto', 'Importe'], [['Total reparación (IVA incluido)', eur(tt.total)]].concat(cob ? [['Forma de pago', cob]] : []), [W - 2 * M - 200, 200]);
  }

  doc.seccion('Resultado');
  doc.sitio(150);
  doc.parrafo(frasesResultado('mantenimiento')[b.resultado] || frasesResultado('mantenimiento')['Conforme']);
  const finTxt = fechaCorta(aFecha(b.cerradaEn)) + ' ' + String(b.cerradaEn || '').slice(11, 16);
  await doc.firmas(fc, (b.firmaClienteNombre || p.nombre || '') + (fc ? ' · ' + finTxt : ''), ft, (u.nombre || '') + ' · Zehnder Service');
  doc.pies(PIE_ZEHNDER);
  return doc.blob();
}

async function parteGenerico(b, m, logos, fc, ft, u) {
  const v = b.ctx || {}, pp = v.persona || {}, e = b.equipo || {}, p = b.persona || {};
  const doc = new Doc('Parte de visita', [v.tipoSolicitud, v.num].filter(Boolean).join(' · '), logos);
  cabeceraComun(doc, b, m, (v.tipoSolicitud || 'Visita') + ' de la instalación de ventilación de vivienda',
    'En el presente parte, Zehnder Service deja constancia de la visita realizada a la instalación de ventilación indicada.');
  const fin = aFecha(b.cerradaEn) || new Date();
  doc.datos([
    ['Cliente:', [p.nombre, p.telefono].filter(Boolean).join(' · ')],
    ['Dirección:', [pp.direccion, [pp.cp, pp.poblacion].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
    ['Fecha de la visita:', fechaCorta(fin)],
    ['Equipo:', ['Zehnder ' + (e.Modelo || ''), e.AnioFabricacion ? 'fabricación ' + e.AnioFabricacion : ''].filter(Boolean).join(' · ')],
    ['Número de serie:', e.NumSerie || ''],
    ['Técnico:', u.nombre || '']
  ]);
  if (v.trabajo) { doc.seccion('Trabajo solicitado'); doc.parrafo(v.trabajo); }
  doc.seccion('Trabajo realizado y observaciones');
  doc.parrafo(b.obsTexto || '-');
  if ((b.fotos || []).length) { doc.seccion('Fotos'); await doc.fotos(b.fotos.map((id, i) => ({ id: id, pie: 'Img.' + (i + 1) }))); }
  doc.sitio(130);
  await doc.firmas(fc, b.firmaClienteNombre || p.nombre || '', ft, (u.nombre || '') + ' · Zehnder Service');
  doc.pies(PIE_ZEHNDER);
  return doc.blob();
}
