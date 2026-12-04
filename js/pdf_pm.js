/* Certificado de puesta en marcha (estética del certificado actual) e informe de puesta en marcha nula */
import { imagen, dataArchivo, t, Doc, PIE_ZEHNDER } from './pdf.js';
import { fechaTexto, fechaCorta, aFecha, hhmm } from './util.js';
import { caudalVel, caudalEstancia, porcentajes, resultadoPM } from './calc_pm.js';

const W = 595.28, H = 841.89, M = 45;
const TEALC = [0, 71, 79], GR = [223, 232, 234], NEGRO = [0, 0, 0];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function fechaCert(d) { return String(d.getDate()).padStart(2, '0') + ' de ' + MESES[d.getMonth()] + ' ' + d.getFullYear(); }

const FRASES = {
  'Conforme': [['La Puesta en Marcha ha sido realizada conforme a los parámetros y exigencias Zehnder Service.', false]],
  'Con incidencia': [['La Puesta en Marcha ha sido realizada conforme a los parámetros y exigencias Zehnder Service, ', false],
    ['con las incidencias indicadas en el apartado de observaciones', true], ['.', false]],
  'No conforme': [['La Puesta en Marcha se ha realizado, pero el resultado es ', false], ['NO CONFORME', true],
    [' con los parámetros y exigencias Zehnder Service por los motivos indicados en el apartado de observaciones. Se recomienda subsanarlos para garantizar el correcto funcionamiento de la instalación.', false]]
};

/** Texto con trozos en negrita, con saltos de línea automáticos. Devuelve la y final */
function rico(p, trozos, x, y, w, size) {
  const fs = size || 9, lh = fs * 1.36;
  p.setFontSize(fs);
  const palabras = [];
  trozos.forEach(([txt, neg]) => t(txt).split(/(\s+)/).forEach(w2 => { if (w2) palabras.push([w2, neg]); }));
  let linea = [], ancho = 0, yy = y;
  const pinta = () => {
    let xx = x;
    linea.forEach(([w2, neg]) => { p.setFont('helvetica', neg ? 'bold' : 'normal'); p.text(w2, xx, yy + fs); xx += p.getTextWidth(w2); });
    yy += lh; linea = []; ancho = 0;
  };
  palabras.forEach(([w2, neg]) => {
    p.setFont('helvetica', neg ? 'bold' : 'normal');
    const aw = p.getTextWidth(w2);
    if (ancho + aw > w && /\S/.test(w2) && linea.length) { while (linea.length && !/\S/.test(linea[linea.length - 1][0])) linea.pop(); pinta(); }
    if (!linea.length && !/\S/.test(w2)) return;
    linea.push([w2, neg]); ancho += aw;
  });
  if (linea.length) pinta();
  return yy;
}

class Cert {
  constructor(img) { const { jsPDF } = window.jspdf; this.p = new jsPDF({ unit: 'pt', format: 'a4', compress: true }); this.img = img; this.primera = true; }
  pagina() {
    if (!this.primera) this.p.addPage();
    this.primera = false;
    const p = this.p, hh = (W - 2 * M) * 163 / 810;
    p.addImage(this.img.cab, 'PNG', M, 30, W - 2 * M, hh);
    p.setFont('helvetica', 'normal'); p.setFontSize(6.5); p.setTextColor(...NEGRO);
    let y = H - 50;
    PIE_ZEHNDER.concat(['Reg. Mer. Barcelona T.11.392 – L.10.173 Secc. 2ª – Folio 119 Hoja 130.518 Insc. 1']).forEach(l => { p.text(t(l), M, y); y += 8; });
    p.addImage(this.img.pie, 'PNG', W - M - 48, H - 83, 48, 55);
    this.y = 30 + hh + 30;
  }
  sitio(h) { if (this.y + h > H - 95) this.pagina(); }
  par(trozos, opts) {
    const o = opts || {};
    const fs = o.size || 9;
    const lineasAprox = Math.ceil(this.p.getTextWidth(t(trozos.map(x => x[0]).join(''))) / (W - 2 * M)) + 1;
    this.sitio(lineasAprox * fs * 1.36);
    this.y = rico(this.p, trozos, o.x || M, this.y, o.w || (W - 2 * M), fs) + (o.despues === undefined ? 8 : o.despues);
  }
  tablaVel(filas) {
    const p = this.p, cw = [110, 50, 70], rh = 13, x0 = (W - cw.reduce((a, b) => a + b, 0)) / 2;
    this.sitio(rh * (filas.length + 1) + 30);
    let y = this.y + 8;
    p.setFontSize(8);
    p.setFillColor(...TEALC); p.rect(x0, y, cw[0] + cw[1] + cw[2], rh, 'F');
    p.setTextColor(255, 255, 255); p.setFont('helvetica', 'normal');
    p.text('Velocidad', x0 + 4, y + 9); p.text(t('Caudal m³/h'), x0 + cw[0] + cw[1] + cw[2] / 2, y + 9, { align: 'center' });
    p.setTextColor(...NEGRO);
    y += rh;
    p.setFillColor(...GR); p.rect(x0, y, cw[0] + cw[1], rh * filas.length, 'F');
    filas.forEach((f, i) => {
      if (i % 2 === 0) p.text(t(f[0]), x0 + 4, y + 9 + rh / 2);
      p.text(t(f[1]), x0 + cw[0] + 4, y + 9);
      p.text(String(f[2]), x0 + cw[0] + cw[1] + cw[2] / 2, y + 9, { align: 'center' });
      p.setDrawColor(255, 255, 255); p.setLineWidth(0.5);
      p.line(x0 + cw[0], y + rh, x0 + cw[0] + cw[1] + cw[2], y + rh);
      if (i % 2 === 1) p.line(x0, y + rh, x0 + cw[0], y + rh);
      y += rh;
    });
    p.setDrawColor(0, 0, 0); p.setLineWidth(1); p.rect(x0, this.y + 8, cw[0] + cw[1] + cw[2], rh * (filas.length + 1));
    this.y = y + 20;
  }
  tablaEstancias(cab, filas, tot) {
    const p = this.p, ancho = W - 2 * M;
    const cw = [52, 117].concat(Array(6).fill((ancho - 169) / 6));
    const rh = 12;
    const cabecera = () => {
      let y = this.y;
      p.setFontSize(6.8); p.setFont('helvetica', 'normal');
      p.setFillColor(...TEALC);
      p.rect(M + 169, y, ancho - 169, rh * 2, 'F'); p.rect(M + 52, y + rh, 117, rh, 'F');
      p.setTextColor(255, 255, 255);
      ['Velocidad 1', 'Velocidad 2', 'Velocidad 3'].forEach((v, k) => p.text(v, M + 169 + cw[2] * (2 * k + 1), y + 8.5, { align: 'center' }));
      p.text('Estancias', M + 52 + 3, y + rh + 8.5);
      for (let k = 0; k < 6; k++) p.text(t(k % 2 ? 'Extracción m³/h' : 'Impulsión m³/h'), M + 169 + cw[2] * k + cw[2] / 2, y + rh + 8.5, { align: 'center' });
      p.setTextColor(...NEGRO);
      this.y = y + rh * 2;
    };
    this.sitio(rh * 4); cabecera();
    const fila = (f, fondo, blanco) => {
      if (this.y + rh > H - 95) { this.pagina(); cabecera(); }
      if (fondo) { p.setFillColor(...fondo); p.rect(M, this.y, fondo === GR ? 169 : ancho, rh, 'F'); }
      p.setTextColor(...(blanco ? [255, 255, 255] : NEGRO));
      let x = M;
      f.forEach((c, k) => {
        const s = t(c === '' || c === undefined || c === null ? '' : String(c));
        if (k < 2) p.text(p.splitTextToSize(s, cw[k] - 4)[0] || '', x + 2, this.y + 8.5);
        else p.text(s, x + cw[k] / 2, this.y + 8.5, { align: 'center' });
        x += cw[k];
      });
      p.setDrawColor(154, 170, 170); p.setLineWidth(0.4);
      p.line(M, this.y + rh, M + ancho, this.y + rh);
      p.setTextColor(...NEGRO);
      this.y += rh;
    };
    filas.forEach(f => fila(f, GR));
    fila(tot, TEALC, true);
    this.y += 10;
  }
}

/** Certificado de puesta en marcha: un certificado por recuperador, todos en el mismo PDF */
export async function certificadoPM(b, m, ft, u) {
  const img = { cab: await imagen('img/cert_cabecera.png'), pie: await imagen('img/cert_pie.png') };
  const pm = b.pm, v = b.ctx || {}, sol = v.solicitante || {}, aj = m.ajustes || {};
  const c = new Cert(img);
  const fin = aFecha(b.cerradaEn) || new Date();
  const resultado = pm.resultado || resultadoPM(pm.obs);
  const obsTxt = (pm.obs || []).map(o => o.texto.trim().replace(/\.?$/, '.')).join(' ');
  pm.recs.forEach((x, ri) => {
    const pc = porcentajes(x);
    const modelo = 'Zehnder ' + (x.modelo || '').replace(/^zehnder\s*/i, '');
    c.pagina();
    const p = c.p;
    p.setFont('helvetica', 'normal'); p.setFontSize(9);
    p.text(t((aj.certLugar || 'Sabadell') + ', ' + fechaCert(fin) + '.'), M, c.y);
    [sol.nombre || pm.instalador, sol.direccion, [sol.cp, sol.poblacion].filter(Boolean).join(' ') + (sol.provincia ? ' (' + sol.provincia + ')' : '')]
      .filter(Boolean).forEach((l, k) => p.text(t(l), W / 2 + 40, c.y + k * 12));
    c.y += 60;
    c.par([['Ref.: Puesta en Marcha y Equilibrado de la instalación de ventilación ' + (pm.tipoLocal === 'Local' ? 'del local ' : 'de vivienda ') + (pm.direccion || '') + '.', true]], { despues: 14 });
    c.par([['En el presente informe, Zehnder Group Ibérica IC, S.A.U. (Zehnder Service), certifica que se ha realizado la puesta en marcha y equilibrado de la instalación de ventilación de confort con recuperación de calor ' +
      modelo + (x.intercambiador ? ' (' + x.intercambiador.toLowerCase() + ')' : '') + '.', false]], { despues: 12 });
    const serie = !x.numSerie || /no accesible/i.test(x.numSerie) ? 'no accesible' : x.numSerie;
    c.par([['Se ha realizado el equilibrado del equipo ' + modelo + ', con número de serie ' + serie + '.', false]], { despues: 12 });
    c.par([['En la siguiente tabla se muestran las diferentes velocidades programadas en el recuperador de calor ' + modelo + ', con sus respectivos caudales:', false]], { despues: 4 });
    const filas = [];
    ['V1', 'V2', 'V3'].forEach((vel, k) => ['imp', 'ext'].forEach(l => {
      const cv = caudalVel(x, vel, l, pc).valor;
      filas.push(['Posición Velocidad ' + (k + 1), l === 'imp' ? 'Imp.' : 'Extr.', isNaN(cv) ? '-' : cv]);
    }));
    c.tablaVel(filas);
    c.y += 8;
    c.par(FRASES[resultado] || FRASES['Conforme']);
    // Página de distribución por estancias
    c.pagina();
    c.par([['Una vez realizado el equilibrado interno ' + (pm.tipoLocal === 'Local' ? 'del local' : 'de la vivienda') + ' entre impulsiones y extracciones de las diferentes estancias, la distribución del caudal de ventilación ha resultado como se muestra en la siguiente tabla:', false]], { despues: 8 });
    const est = x.estancias || [];
    const filasE = est.map((e, i) => [e.planta || '', e.nombre || ''].concat(['V1', 'V2', 'V3'].reduce((a, vel) => a.concat([caudalEstancia(x, i, vel, 'imp', pc), caudalEstancia(x, i, vel, 'ext', pc)]), [])));
    const tot = ['', ''].concat([2, 3, 4, 5, 6, 7].map(k => filasE.reduce((a, f) => a + (Number(f[k]) || 0), 0)));
    c.tablaEstancias(null, filasE, tot);
    c.par([['OBSERVACIONES: ', true], [obsTxt || 'Sin observaciones.', false]], { despues: 10 });
    c.par([['RECOMENDACIONES: ', true], [pm.recomendaciones || '', false]], { despues: 14 });
    c.par([['Los resultados expresados en las tablas corresponden a las mediciones realizadas con ' + (aj.anemometro || 'un anemómetro Testo, modelo 417') + '.', false]], { despues: 10 });
    c.par([['Atentamente,', false]], { despues: 4 });
    c.sitio(90);
    if (ft) {
      let h = 48, w = h * ft.w / ft.h; if (w > 150) { w = 150; h = w * ft.h / ft.w; }
      c.p.addImage(ft.d, 'PNG', M, c.y, w, h);
      c.y += h + 6;
    }
    c.par([[(u.nombre || '') + ' · Service Zehnder', false]], { despues: 0 });
    c.par([[aj.certFirmaEmail || 'aftersales.zges@zehndergroup.com', false]], { despues: 0 });
    if (pm.recs.length > 1) { c.p.setFontSize(7); c.p.text('Recuperador ' + (ri + 1) + ' de ' + pm.recs.length, W - M, H - 92, { align: 'right' }); }
  });
  return c.p.output('blob');
}

/** Informe de puesta en marcha nula (formato híbrido aprobado) */
export async function informeNula(b, m, logos, ft, u) {
  const pm = b.pm, v = b.ctx || {}, nd = b.nulaDatos || {}, sol = v.solicitante || {}, p = b.persona || {}, pp = v.persona || {};
  const doc = new Doc('Informe de puesta en marcha nula', [v.num, pm.direccion].filter(Boolean).join(' · '), logos, [12, 85, 86]);
  const fin = aFecha(b.cerradaEn) || new Date();
  const cita = aFecha(v.fechaCita);
  doc.parrafo(((m.ajustes || {}).certLugar || 'Sabadell') + ', ' + fechaTexto(fin), { despues: 8 });
  doc.parrafo('Ref.: Informe de puesta en marcha nula en ' + (pm.direccion || '') + '.', { bold: true });
  doc.parrafo('En el presente informe, Zehnder Group Ibérica IC, S.A.U. (Zehnder Service), certifica que se ha realizado una visita de puesta en marcha con el resultado de nula a la instalación de ventilación de confort con recuperación de calor Zehnder en ' +
    (pm.direccion || '') + ', por las deficiencias que se indican a continuación, las cuales impiden que el Servicio de Asistencia Técnica Oficial de Zehnder pueda realizar la correcta puesta en marcha y validación del sistema.');
  const eqs = pm.recs.map(x => 'Zehnder ' + (x.modelo || '') + (x.intercambiador ? ' (' + x.intercambiador.toLowerCase() + ')' : '')).join(' · ');
  const series = pm.recs.map(x => !x.numSerie || /no accesible/i.test(x.numSerie) ? 'No accesible' : x.numSerie).join(' · ');
  doc.datos([
    ['Solicitante:', (sol.nombre || pm.instalador || '') + (sol.nombre ? '' : '')],
    ['Cliente final:', [p.nombre, p.telefono].filter(Boolean).join(' · ')],
    ['Dirección de la instalación:', [pp.direccion, [pp.cp, pp.poblacion].filter(Boolean).join(' '), pp.provincia ? '(' + pp.provincia + ')' : ''].filter(Boolean).join(', ') || pm.direccion],
    ['Fecha de la visita:', fechaCorta(fin)],
    ['Equipo:', eqs + (pm.recs.length > 1 ? ' – ' + pm.recs.length + ' unidades' : ' – 1 unidad')],
    ['Número de serie:', series],
    ['Técnico:', u.nombre || '']
  ]);
  doc.seccion('Antecedentes');
  doc.parrafo('Desde Zehnder AfterSales se recibió solicitud de puesta en marcha con ' + (v.num || 'la OT indicada') + '.' +
    (cita ? '\nSe citó la puesta en marcha para el ' + fechaTexto(cita) + ' a las ' + hhmm(cita) + (pp.nombre ? ' con ' + pp.nombre : '') + '.' : ''));
  doc.seccion('Visita del ' + fechaCorta(fin));
  if (nd.visita) doc.parrafo(nd.visita);
  doc.parrafo('Antes de comenzar con la puesta en marcha, se realizó una inspección visual del sistema completo y se observaron las siguientes deficiencias:');
  if ((nd.fotos || []).length) await doc.fotos(nd.fotos.map((f, i) => ({ id: f.id, pie: 'Img.' + (i + 1) + ': ' + (f.desc || '').replace(/^img\.?\s*\d+\s*:\s*/i, '') })), true);
  doc.seccion('Conclusiones');
  doc.parrafo(nd.conclusiones || (nd.motivos || []).join('. '));
  doc.seccion('Acciones requeridas');
  doc.parrafo('Antes de realizar una nueva visita de puesta en marcha, deberán revisarse los siguientes puntos:');
  (nd.acciones || []).forEach(a => doc.parrafo('–  ' + a, { despues: 2 }));
  doc.y += 6;
  doc.parrafo('Será necesario subsanar todas las incidencias indicadas en este informe para garantizar que la instalación cumple los requisitos técnicos necesarios para la puesta en marcha del sistema.');
  doc.parrafo('Una vez corregidos todos los puntos mencionados, rogamos nos lo confirmen por correo electrónico, adjuntando en la medida de lo posible evidencias fotográficas de las correcciones realizadas, para poder coordinar una nueva visita técnica y proceder con la puesta en marcha definitiva.');
  doc.parrafo('Importante: hasta que no se complete satisfactoriamente la puesta en marcha oficial, Zehnder no podrá validar el correcto funcionamiento de la instalación ni de los equipos asociados.', { bold: true });
  doc.sitio(110);
  doc.parrafo('Atentamente,', { despues: 4 });
  if (ft) { let h = 52, w = h * ft.w / ft.h; if (w > 150) { w = 150; h = w * ft.h / ft.w; } doc.pdf.addImage(ft.d, 'PNG', M, doc.y, w, h); doc.y += h + 6; }
  doc.parrafo((u.nombre || '') + ' · Service Zehnder\n' + ((m.ajustes || {}).certFirmaEmail || 'aftersales.zges@zehndergroup.com'));
  doc.pies(PIE_ZEHNDER);
  return doc.blob();
}
