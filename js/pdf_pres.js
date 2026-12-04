/* Presupuesto P- generado en el móvil (misma estética que el de administración, copiado de JsPresupuesto).
   Numeración propia del técnico: P-AAAAMMDD-T1-01 */
import { imagen } from './pdf.js';
import { totales, importeLinea } from './calc.js';
import { aFecha, fechaCorta } from './util.js';

function numPres(n) {
  const x = (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).split('.');
  return x[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + x[1];
}

export function dibujarPresupuesto(d, logo) {
  const JsPDF = window.jspdf.jsPDF;
  const doc = new JsPDF({ unit: 'pt', format: 'a4', compress: true });
  const W = 595.28, H = 841.89;
  const TEAL = [0, 71, 79], ROJO = [226, 0, 26], GRISF = [227, 234, 236], GRIS = [85, 85, 85], LINEA = [208, 215, 218], CEB = [244, 246, 247];
  const e = d.empresa;
  const color = function (c) { doc.setTextColor(c[0], c[1], c[2]); };
  const fill = function (c) { doc.setFillColor(c[0], c[1], c[2]); };
  const font = function (b, sz) { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(sz); };
  const txt = function (s, x, y, al) { doc.text(String(s), x, H - y, al ? { align: al } : undefined); };
  const box = function (x, y, w, h, c) { fill(c); doc.rect(x, H - y - h, w, h, 'F'); };
  const lin = function (x1, y1, x2, y2, c) { doc.setDrawColor(c[0], c[1], c[2]); doc.setLineWidth(0.6); doc.line(x1, H - y1, x2, H - y2); };
  const corta = function (s, ancho) { const l = doc.splitTextToSize(String(s || ''), ancho); return l.length ? l[0] : ''; };

  // Cabecera de todas las páginas
  const cabecera = function (cont) {
    font(false, 11); color([0, 0, 0]); txt('Póngase en contacto con nosotros', 26, H - 60);
    font(false, 8.5); txt(e.email, 26, H - 78); txt(e.telefono, 26, H - 94);
    try { doc.addImage(logo, 'JPEG', W - 136, 23, 72, 89); } catch (x) { /* sin logo */ }
    if (cont) {
      box(18, H - 140, 559, 22, TEAL); font(true, 12.5); color([255, 255, 255]);
      txt('PRESUPUESTO  ' + d.numero + '  (continuación)', W / 2, H - 140 + 6.5, 'center');
    }
  };
  const cabTabla = function (yt) {
    box(18, yt, 559, 18, ROJO); font(true, 8.5); color([255, 255, 255]);
    txt('Código', 36, yt + 5.5); txt('Concepto', 240, yt + 5.5, 'center');
    [[395, 'Cantidad'], [450, 'Precio'], [492, 'DTO'], [524, 'IVA'], [572, 'Total']].forEach(function (c) { txt(c[1], c[0], yt + 5.5, 'right'); });
  };
  const nuevaPagina = function () { doc.addPage(); cabecera(true); return H - 180; };

  // --- Página 1
  cabecera(false);
  let y = H - 140;
  box(18, y, 293, 22, TEAL); box(317, y, 260, 22, TEAL);
  font(true, 12.5); color([255, 255, 255]);
  txt('PRESUPUESTO  ' + d.numero, 18 + 293 / 2, y + 6.5, 'center'); txt('CLIENTE', 317 + 130, y + 6.5, 'center');
  font(false, 8.5); color([0, 0, 0]);
  [['Fecha', d.fecha], ['Nº OT / S Zehnder', d.numOT || '—'], ['Validez', d.validez + ' días'], ['A la atención de', d.atencion || '']]
    .forEach(function (r, i) { txt(r[0], 26, y - 16 - i * 14.5); txt(corta(r[1], 185), 122, y - 16 - i * 14.5); });
  const cl = d.cliente;
  [String(cl.nombre || '').toUpperCase(), cl.dni, cl.dir, cl.cpPob, cl.prov, d.contacto].filter(String).slice(0, 6)
    .forEach(function (t, i) { txt(corta(t, 252), 321, y - 13 - i * 13.5); });

  const yb = y - 100;
  if (d.instalacion) {
    box(18, yb, 559, 18, GRISF);
    font(true, 8.5); color(TEAL); txt('Instalación:', 26, yb + 5.5);
    font(false, 8.5); color([0, 0, 0]); txt(corta(d.instalacion, 480), 86, yb + 5.5);
  }
  let yt = yb - 30;
  cabTabla(yt);
  let yy = yt - 17;
  const FONDO = 95;            // límite inferior para líneas (pie de página)
  font(false, 8.5);
  d.lineas.forEach(function (l, k) {
    const texto = l.suma ? l.desc : l.desc + '  (opcional, no incluido)';
    const partes = doc.splitTextToSize(texto, 232);
    const alto = 17 + (partes.length - 1) * 10.5;
    if (yy - alto + 12 < FONDO) { yy = nuevaPagina(); cabTabla(yy); yy -= 17; font(false, 8.5); }
    if (k % 2) box(18, yy - 4.5 - (partes.length - 1) * 10.5, 559, alto, CEB);
    lin(18, yy - 4.5 - (partes.length - 1) * 10.5, 577, yy - 4.5 - (partes.length - 1) * 10.5, LINEA);
    color(l.suma ? [0, 0, 0] : GRIS); font(false, 8.5);
    txt(corta(l.ref, 74), 26, yy);
    partes.forEach(function (p, i) { txt(p, 104, yy - i * 10.5); });
    if (l.suma) {
      if (l.cant !== null) txt(numPres(l.cant), 395, yy, 'right');
      if (l.pvp !== null) txt(numPres(l.pvp), 450, yy, 'right');
      if (l.dto) txt(numPres(l.dto) + '%', 492, yy, 'right');
      txt('21%', 524, yy, 'right');
      if (l.imp !== null) txt(numPres(l.imp) + ' €', 572, yy, 'right');
    } else if (l.pvp !== null) txt(numPres(l.pvp), 450, yy, 'right');
    yy -= alto;
  });

  // Observaciones
  if (String(d.obs || '').trim()) {
    font(false, 8.2);
    const ob = doc.splitTextToSize(String(d.obs).trim(), 545);
    if (yy - 28 < FONDO) yy = nuevaPagina();
    font(true, 8.5); color(TEAL); txt('Observaciones', 26, yy - 14);
    font(false, 8.2); color([0, 0, 0]);
    let yo = yy - 28;
    ob.forEach(function (t) { if (yo < FONDO) { yo = nuevaPagina() - 10; font(false, 8.2); color([0, 0, 0]); } txt(t, 26, yo); yo -= 12; });
    yy = yo;
  }

  // Totales (abajo de la última página)
  const yf = 268;
  if (yy < yf + 40) nuevaPagina();
  lin(18, yf + 20, 577, yf + 20, LINEA);
  box(18, yf, 310, 15, GRISF);
  font(false, 8.5); color([0, 0, 0]);
  txt('Base', 40, yf + 4); txt('% IVA', 100, yf + 4); txt('IVA (21%)', 155, yf + 4);
  txt(numPres(d.tot.neto), 80, yf - 14, 'right'); txt('21,00', 102, yf - 14); txt(numPres(d.tot.iva), 205, yf - 14, 'right');
  box(420, yf - 130, 157, 150, GRISF); box(510, yf - 112, 67, 132, [255, 255, 255]);
  [['Bruto', d.tot.bruto], ['Descuentos', d.tot.desc], ['Neto', d.tot.neto], ['IVA (21%)', d.tot.iva]].forEach(function (r, i) {
    txt(r[0], 505, yf + 4 - i * 19, 'right'); txt(numPres(r[1]), 572, yf + 4 - i * 19, 'right');
  });
  font(true, 13); txt('TOTAL', 440, yf - 126); font(true, 10.5); txt(numPres(d.tot.total) + ' €', 572, yf - 126, 'right');
  font(false, 8.5); txt('Forma de pago', 18, yf - 72);
  font(true, 8.5); txt('Transferencia', 18, yf - 88);
  font(false, 8.5); txt(e.iban + '  ·  Concepto: ' + d.numero, 18, yf - 101);
  font(false, 8); color(GRIS);
  txt('¿Prefiere pagar con tarjeta, Bizum o PayPal? Solicítenos el enlace de pago', 18, yf - 119);
  txt('en el ' + e.telefono + ' o en ' + e.email + '.', 18, yf - 131);
  txt('Aceptación del cliente (fecha y firma):', 18, yf - 165); lin(170, yf - 167, 400, yf - 167, LINEA);

  // Pie de todas las páginas
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    lin(18, 70, 577, 70, LINEA);
    font(false, 7); color([0, 0, 0]);
    txt([e.nombre, 'NIF ' + e.nif, e.direccion, e.cp + ' ' + String(e.poblacion).toUpperCase(), String(e.provincia).toUpperCase(), e.telefono].join('   '), 18, 58);
    font(false, 9); txt('Página ' + i + ' de ' + n, 577, 58, 'right');
    font(false, 6.3); color(GRIS);
    txt('De acuerdo con el Reglamento (UE) 2016/679 (RGPD) y la Ley Orgánica 3/2018 (LOPDGDD), le informamos de que sus datos se tratarán para gestionar', 18, 46);
    txt('este presupuesto y el servicio técnico solicitado. No se cederán a terceros salvo obligación legal. Puede ejercer sus derechos escribiendo a ' + e.email + '.', 18, 38);
    doc.text(e.nombre + ' . ' + e.direccion + ' . ' + e.cp + ' ' + e.poblacion + ' (' + e.provincia + ') . España', 586, H - 520, { angle: -90 });
  }
  return doc;
}

/** Datos del presupuesto desde la visita (b.pres) */
export async function presupuestoPdf(b, m) {
  const v = b.ctx || {}, pp = v.persona || {}, p = b.persona || {}, n = m.norte || {}, cli = b.cliente || {};
  const L = (b.pres.lineas || []).filter(l => !l.quitada).map(l => ({ ref: l.ref || '', desc: l.desc || '', cant: Number(String(l.cant).replace(',', '.')) || 0,
    pvp: Number(l.pvp) || 0, dto: Number(String(l.dto).replace(',', '.')) || 0, suma: true, imp: importeLinea(l) }));
  let bruto = 0, neto = 0;
  L.forEach(l => { bruto += l.cant * l.pvp; neto += l.imp; });
  bruto = Math.round(bruto * 100) / 100; neto = Math.round(neto * 100) / 100;
  const iva = Math.round(neto * (b.pres.iva || 21)) / 100;
  const d = {
    numero: b.presNumero, fecha: fechaCorta(aFecha(b.cerradaEn) || new Date()), numOT: v.num || '', validez: (m.ajustes || {}).presValidez || 30,
    atencion: p.nombre || '', cliente: { nombre: cli.Nombre || p.nombre || '', dni: cli.DNI || '', dir: pp.direccion || '', cpPob: [pp.cp, String(pp.poblacion || '').toUpperCase()].filter(Boolean).join('  '),
      prov: String(pp.provincia || '').toUpperCase() },
    contacto: [p.telefono ? 'Tel. ' + p.telefono : '', p.email].filter(Boolean).join(' · '),
    instalacion: [[pp.direccion, pp.poblacion].filter(Boolean).join(' · '), (b.equipo || {}).Modelo ? 'Equipo: ' + b.equipo.Modelo : '', (b.equipo || {}).NumSerie ? 'Nº serie: ' + b.equipo.NumSerie : ''].filter(Boolean).join('    ·    '),
    lineas: L, obs: 'Presupuesto para la próxima visita tras el diagnóstico del ' + fechaCorta(aFecha(b.cerradaEn) || new Date()) + '.' + (b.presAcepta ? ' Cliente: ' + b.presAcepta.toLowerCase() + '.' : ''),
    empresa: { nombre: n.nombre || '', nif: n.nif || '', direccion: n.direccion || '', cp: n.cp || '', poblacion: n.poblacion || '', provincia: n.provincia || '', telefono: n.telefono || '', email: n.email || '', iban: n.iban || '' },
    tot: { bruto: bruto, desc: Math.round((bruto - neto) * 100) / 100, neto: neto, iva: iva, total: Math.round((neto + iva) * 100) / 100 }
  };
  const doc = dibujarPresupuesto(d, await imagen('img/logo_pres.jpg'));
  return { blob: doc.output('blob'), total: d.tot.total, base: neto, iva: iva };
}
