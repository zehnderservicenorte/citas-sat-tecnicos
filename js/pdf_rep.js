/* Informes de reparación y de diagnóstico (estética de los informes de mantenimiento) */
import { Doc, PIE_ZEHNDER, cabeceraComun } from './pdf.js';
import { fechaCorta, aFecha, eur } from './util.js';
import { totales } from './calc.js';

const W = 595.28, M = 45, ROJO = [197, 34, 31], VERDE = [19, 115, 51], GRIS_CL = [238, 243, 244];

function datosBase(doc, b, u) {
  const v = b.ctx || {}, pp = v.persona || {}, e = b.equipo || {}, p = b.persona || {};
  const fin = aFecha(b.cerradaEn) || new Date();
  doc.datos([
    ['Cliente:', [p.nombre, p.telefono].filter(Boolean).join(' · ')],
    ['Dirección:', [pp.direccion, [pp.cp, pp.poblacion].filter(Boolean).join(' '), pp.provincia ? '(' + pp.provincia + ')' : ''].filter(Boolean).join(', ')],
    ['Fecha de la visita:', fechaCorta(fin)],
    ['Equipo:', ['Zehnder ' + (e.Modelo || ''), e.AnioFabricacion ? 'fabricación ' + e.AnioFabricacion : ''].filter(Boolean).join(' · ')],
    ['Número de serie:', e.NumSerie || 'No accesible'],
    ['Garantía:', b.garantia ? 'Sí' + ((b.garantiaDatos || {}).ots ? ' · ' + b.garantiaDatos.ots : '') : 'No'],
    ['Técnico:', u.nombre || '']
  ]);
}

function material(doc, b) {
  const ls = ((b.val || {}).lineas || []).filter(l => !l.quitada && l.cat !== 'servicio');
  if (!ls.length) return;
  doc.seccion('Material utilizado');
  doc.tabla(['Referencia', 'Descripción', 'Ud.'], ls.map(l => [l.ref || '', l.desc, String(l.cant)]), [90, W - 2 * M - 130, 40], { alinear: { 2: 'center' } });
}

function prueba(doc, b) {
  const pr = (b.trabajo || {}).prueba || {};
  const ks = Object.keys(pr);
  if (!ks.length) return;
  doc.seccion('Prueba de funcionamiento');
  doc.tabla(['Comprobación', 'Resultado'], ks.map(k => [k, pr[k] === 'KO' ? 'Incorrecto' : (pr[k] === 'NA' ? 'N/A' : 'Correcto')]), [W - 2 * M - 120, 120],
    { alinear: { 1: 'center' }, negrita: (f, c) => c === 1, color: (f, c) => c === 1 ? (pr[ks[f]] === 'KO' ? ROJO : VERDE) : null });
}

function cobro(doc, b, titulo) {
  doc.seccion(titulo);
  if (b.garantia) {
    const g = b.garantiaDatos || {};
    doc.tabla(['Concepto', 'Detalle'], [['Importe para el cliente', 'Sin cargo (en garantía)'], ['Nº OT / S de Zehnder', g.ots || '']]
      .concat((g.piezas || []).filter(x => x.desc || x.ref).map(x => ['Pieza sustituida', [x.ref, x.desc].filter(Boolean).join(' · ') + (x.retirada ? ' · retirada s/n ' + x.retirada : '') + (x.nueva ? ' · nueva s/n ' + x.nueva : '')])),
      [170, W - 2 * M - 170]);
    return;
  }
  const t = totales((b.val || {}).lineas, (b.val || {}).iva);
  const cob = ['Zehnder', 'Norte'].map(em => (b.cobros || {})[em]).filter(c => c && c.forma).map(c => c.forma + (c.operacion ? ' · op. ' + c.operacion : '')).join(' · ');
  doc.tabla(['Concepto', 'Importe'], [['Total (IVA incluido)', eur(t.total)]].concat(cob ? [['Forma de pago', cob]] : []), [W - 2 * M - 200, 200]);
}

async function fotosTrabajo(doc, b, extra) {
  const fs = (extra || []).concat(((b.trabajo || {}).fotos || []).map(f => ({ id: f.id, pie: f.etq })));
  if (!fs.length) return;
  doc.seccion('Fotos');
  await doc.fotos(fs.map((f, i) => ({ id: f.id, pie: 'Img.' + (i + 1) + (f.pie ? ': ' + f.pie : '') })));
}

export async function informeReparacion(b, m, logos, fc, ft, u) {
  const v = b.ctx || {};
  const doc = new Doc('Informe de reparación', [v.num, b.garantia ? 'en garantía' : 'fuera de garantía'].filter(Boolean).join(' · '), logos);
  cabeceraComun(doc, b, m, 'Reparación de la instalación de ventilación de vivienda',
    'En el presente informe, Zehnder Service certifica que se ha realizado la reparación de la instalación de ventilación de confort con recuperación de calor Zehnder indicada, según se detalla a continuación.');
  datosBase(doc, b, u);
  if (b.averia) { doc.seccion('Avería'); doc.parrafo(b.averia); }
  doc.seccion('Trabajo realizado'); doc.parrafo((b.trabajo || {}).texto || '-');
  material(doc, b);
  prueba(doc, b);
  await fotosTrabajo(doc, b);
  if (b.obsTexto) { doc.seccion('Observaciones'); doc.parrafo(b.obsTexto); }
  cobro(doc, b, 'Importe y cobro');
  const ko = Object.values((b.trabajo || {}).prueba || {}).some(x => x === 'KO');
  doc.seccion('Resultado');
  doc.sitio(150);
  doc.parrafo(ko ? 'La reparación se ha realizado, con las incidencias indicadas en la prueba de funcionamiento.' : 'La reparación ha sido realizada y el equipo queda funcionando correctamente.');
  await firmas(doc, b, fc, ft, u);
  doc.pies(PIE_ZEHNDER);
  return doc.blob();
}

export async function informeDiagnostico(b, m, logos, fc, ft, u) {
  const v = b.ctx || {}, d = b.diag || {};
  const doc = new Doc('Informe de diagnóstico', [v.num, b.garantia ? 'en garantía' : 'fuera de garantía'].filter(Boolean).join(' · '), logos);
  cabeceraComun(doc, b, m, 'Diagnóstico de la instalación de ventilación de vivienda',
    'En el presente informe, Zehnder Service certifica que se ha realizado la visita de diagnóstico a la instalación de ventilación de confort con recuperación de calor Zehnder indicada, según se detalla a continuación.');
  datosBase(doc, b, u);
  if (b.averia) { doc.seccion('Avería comunicada'); doc.parrafo(b.averia); }
  doc.seccion('Diagnóstico'); doc.parrafo(d.texto || '-');
  const checks = Object.keys(d.checks || {}).filter(k => d.checks[k] !== 'Q');
  if (checks.length) {
    doc.seccion('Comprobaciones realizadas');
    doc.tabla(['Comprobación', 'Resultado'], checks.map(k => [k.split('|')[1], d.checks[k] === 'KO' ? 'Incorrecto' : 'Correcto']), [W - 2 * M - 120, 120],
      { alinear: { 1: 'center' }, negrita: (f, c) => c === 1, color: (f, c) => c === 1 ? (d.checks[checks[f]] === 'KO' ? ROJO : VERDE) : null });
  }
  if (d.resultado === 'reparar') {
    doc.seccion('Trabajo realizado'); doc.parrafo((b.trabajo || {}).texto || '-');
    material(doc, b);
    prueba(doc, b);
  }
  await fotosTrabajo(doc, b, (d.fotos || []).map(id => ({ id: id, pie: 'Diagnóstico' })));
  if (b.obsTexto) { doc.seccion('Observaciones'); doc.parrafo(b.obsTexto); }
  cobro(doc, b, d.resultado === 'reparar' ? 'Importe y cobro' : 'Importe y cobro de esta visita');
  if (d.resultado === 'pendiente' && b.presNumero) {
    const t = totales((b.pres || {}).lineas, (b.pres || {}).iva);
    doc.parrafo('Se entrega el presupuesto ' + b.presNumero + ' para la próxima visita (' + eur(t.total) + ' IVA incluido)' + (b.presAcepta ? ': el cliente ' + (b.presAcepta === 'Acepta' ? 'lo acepta' : 'lo pensará') : '') + '.');
  }
  doc.seccion('Resultado');
  doc.sitio(150);
  doc.parrafo({
    solo: 'Diagnóstico realizado.',
    pendiente: 'Diagnóstico realizado. Reparación pendiente de la aceptación del presupuesto y de la disponibilidad de piezas.',
    reparar: 'Diagnóstico y reparación realizados: el equipo queda funcionando correctamente.'
  }[d.resultado] || 'Diagnóstico realizado.');
  await firmas(doc, b, fc, ft, u);
  doc.pies(PIE_ZEHNDER);
  return doc.blob();
}

async function firmas(doc, b, fc, ft, u) {
  const fin = String(b.cerradaEn || '');
  await doc.firmas(fc, (b.firmaClienteNombre || (b.persona || {}).nombre || '') + (fc ? ' · ' + fechaCorta(aFecha(fin)) + ' ' + fin.slice(11, 16) : ''), ft, (u.nombre || '') + ' · Zehnder Service');
}

const TIPOS_ASIS = { obra: 'Asistencia a instalador en obra', telefonica: 'Asistencia telefónica', am: 'Asistencia a area manager' };

/** Parte de asistencia (documento interno para administración) */
export async function informeAsistencia(b, m, logos, fc, ft, u) {
  const v = b.ctx || {}, a = b.asis || {}, pp = v.persona || {};
  const doc = new Doc('Parte de asistencia', [TIPOS_ASIS[a.tipo] || 'Asistencia', a.ots || v.num].filter(Boolean).join(' · '), logos);
  const fin = aFecha(b.cerradaEn) || new Date();
  const h = (() => { const p = s => { const x = String(s || '').match(/^(\d{1,2}):(\d{2})/); return x ? +x[1] * 60 + +x[2] : NaN; }; const d = p(a.salida) - p(a.llegada); return isNaN(d) || d <= 0 ? '' : String(Math.round(d / 60 * 100) / 100).replace('.', ',') + ' h'; })();
  doc.datos([
    ['Tipo:', TIPOS_ASIS[a.tipo] || ''],
    [a.tipo === 'am' ? 'Area manager / motivo:' : 'Solicitante:', a.solicitante || ''],
    ['Contacto:', a.contacto || ''],
    ['Nº OT / S Zehnder:', a.ots || ''],
    ['Lugar:', [pp.direccion, pp.poblacion].filter(Boolean).join(', ')],
    ['Fecha:', fechaCorta(fin)],
    ['Horario:', [a.llegada, a.salida].filter(Boolean).join(' - ') + (h ? ' (' + h + ')' : '')],
    ['Km:', a.tipo === 'am' ? (a.km || '') : ''],
    ['Técnico:', u.nombre || '']
  ]);
  if ((a.temas || []).length) { doc.seccion('Temas tratados'); doc.parrafo(a.temas.join(' · ')); }
  doc.seccion('Descripción'); doc.parrafo(a.descripcion || '-');
  if ((a.fotos || []).length) { doc.seccion('Fotos'); await doc.fotos(a.fotos.map((id, i) => ({ id: id, pie: 'Img.' + (i + 1) }))); }
  doc.seccion('Importe');
  if (a.tipo === 'am') doc.parrafo('Sin cargo (apoyo comercial).');
  else {
    const t = totales((b.val || {}).lineas, (b.val || {}).iva);
    doc.tabla(['Concepto', 'Ud.', 'Factura', 'Importe'], ((b.val || {}).lineas || []).filter(l => !l.quitada).map(l => [l.desc, String(l.cant), l.emisor, eur(Number(l.cant || 0) * Number(l.pvp || 0) * (1 - Number(l.dto || 0) / 100))])
      .concat([['Total (IVA incluido)', '', '', eur(t.total)]]), [W - 2 * M - 210, 40, 70, 100], { alinear: { 1: 'center', 3: 'right' }, negrita: (f, c, n) => false });
  }
  if (a.obsInternas) { doc.seccion('Observaciones internas'); doc.parrafo(a.obsInternas); }
  doc.sitio(120);
  await doc.firmas(fc, b.firmaClienteNombre || '', ft, (u.nombre || '') + ' · Zehnder Service');
  doc.pies(PIE_ZEHNDER);
  return doc.blob();
}
