/* Datos que se envían al servidor al subir una visita cerrada */
import { caudales, totales, importeLinea } from './calc.js';
import { n0 } from './util.js';
import { tipologiaTexto } from './calc_pm.js';

/** Campos editables por el técnico (destino en el Sheet y etiqueta para el historial) */
export const CAMPOS = [
  { d: 'persona', k: 'nombre', et: 'Nombre' },
  { d: 'persona', k: 'telefono', et: 'Teléfono', tipo: 'tel' },
  { d: 'persona', k: 'telefono2', et: 'Teléfono 2', tipo: 'tel' },
  { d: 'persona', k: 'email', et: 'Email', tipo: 'email' },
  { d: 'equipo', k: 'Modelo', et: 'Modelo' },
  { d: 'equipo', k: 'NumSerie', et: 'Nº de serie' },
  { d: 'equipo', k: 'AnioFabricacion', et: 'Año fabricación', tipo: 'num' },
  { d: 'equipo', k: 'Version', et: 'Versión', opciones: ['', 'R (derecha)', 'L (izquierda)'] },
  { d: 'equipo', k: 'Intercambiador', et: 'Sensible / Entálpico', opciones: ['', 'Sensible', 'Entálpico'] },
  { d: 'equipo', k: 'Control', et: 'Control' },
  { d: 'equipo', k: 'BasicLuxe', et: 'Basic / Luxe', opciones: ['', 'Basic', 'Luxe'] },
  { d: 'equipo', k: 'GarantiaHasta', et: 'Garantía hasta', tipo: 'date' },
  { d: 'instalacion', k: 'Contrato', et: 'Contrato', opciones: ['Ninguno', 'Comfort antiguo', 'Basic', 'Comfort', 'Premium'] },
  { d: 'instalacion', k: 'ContratoFecha', et: 'Fecha del contrato', tipo: 'date' },
  { d: 'instalacion', k: 'ContratoAnio', et: 'Año de mantenimiento', tipo: 'num' },
  { d: 'instalacion', k: 'RejillasIMP', et: 'Nº rejillas impulsión', tipo: 'num' },
  { d: 'instalacion', k: 'RejillasEXT', et: 'Nº rejillas extracción', tipo: 'num' },
  { d: 'instalacion', k: 'RejillasExteriores', et: 'Rejillas exteriores' }
];

const v = x => (x === null || x === undefined) ? '' : String(x).trim();

export function cambiosDe(b) {
  const out = [];
  CAMPOS.forEach(c => {
    const antes = v(((b.orig || {})[c.d] || {})[c.k]);
    const despues = v(((b[c.d]) || {})[c.k]);
    if (antes !== despues) out.push({ destino: c.d, campo: c.k, etiqueta: c.et, antes: antes, despues: despues });
  });
  return out;
}

export function payloadDe(b, mapa) {
  const ref = id => (id && mapa[id] && mapa[id].fileId) ? { fileId: mapa[id].fileId, nombre: mapa[id].nombre } : null;
  const p = {
    uuid: b.uuid, vivId: b.vivId, otId: (b.ctx || {}).otId || '', num: (b.ctx || {}).num || '',
    tipo: b.tipo, subtipo: b.subtipo || '', anio: b.anio || '',
    fechaInicio: b.creado, fechaFin: b.cerradaEn,
    persona: b.persona, equipo: b.equipo, instalacion: b.instalacion,
    cambios: cambiosDe(b),
    observaciones: b.obsTexto || '', resultado: b.resultado || '',
    envio: b.envio || {},
    pdf: ref(b.pdf),
    firmaCliente: ref(b.firmaCliente), firmaClienteNombre: b.firmaClienteNombre || ''
  };
  if (b.tipo === 'Mantenimiento') {
    p.revision = Object.keys(b.revision || {}).map(k => {
      const r = b.revision[k]; const [bloque, punto] = k.split('|');
      return { bloque: bloque, punto: punto, estado: r.e, nota: r.nota || '', fotos: (r.fotos || []).map(ref).filter(Boolean) };
    });
    p.lecturas = b.lect || {};
    p.rendimiento = b.rend || null;
    p.caudales = caudales(b.caudales, 15);
    p.limpieza = b.limpieza || {};
    p.material = b.material || [];
  } else if (b.tipo === 'Puesta en marcha') {
    const pm = b.pm || {};
    p.tipo = b.nula ? 'Puesta en marcha nula' : 'Puesta en marcha';
    p.resultado = b.nula ? 'Nula' : (pm.resultado || '');
    p.observaciones = b.nula ? [(b.nulaDatos || {}).visita, (b.nulaDatos || {}).conclusiones].filter(Boolean).join('\n\n')
      : (pm.obs || []).map(o => o.texto).join('\n') + (pm.recomendaciones ? '\nRecomendaciones: ' + pm.recomendaciones : '');
    p.pm = Object.assign({}, pm, { tipologia: tipologiaTexto((pm.recs || [])[0] || {}) });
    p.recuperadores = (pm.recs || []).map(r => ({ modelo: r.modelo, numSerie: r.numSerie, intercambiador: r.intercambiador, regulacion: r.regulacion }));
    p.albaran = { llegada: pm.llegada || '', salida: pm.salida || '', lineas: (b.albaran || []).map(l => ({ ref: l.ref || '', desc: l.desc || '', cant: n0(l.cant) })) };
    p.fotosInternas = (b.fotosInt || []).map(f => Object.assign({ etiqueta: f.etiqueta || '', nota: f.nota || '' }, ref(f.id) || {})).filter(x => x.fileId);
    if (b.nula) p.nula = Object.assign({}, b.nulaDatos, { fotos: ((b.nulaDatos || {}).fotos || []).map(f => Object.assign({ desc: f.desc || '' }, ref(f.id) || {})) });
    p.envio = { email: false, whatsapp: false };
  } else {
    p.fotos = (b.fotos || []).map(ref).filter(Boolean);
  }
  if (b.tipo === 'Reparación' || b.tipo === 'Diagnóstico') {
    p.averia = b.averia || '';
    p.trabajo = { texto: (b.trabajo || {}).texto || '', prueba: (b.trabajo || {}).prueba || {}, fotos: ((b.trabajo || {}).fotos || []).map(f => Object.assign({ etq: f.etq }, ref(f.id) || {})) };
    if (b.tipo === 'Diagnóstico') {
      const d = b.diag || {};
      p.diag = { sintomas: d.sintomas || [], checks: d.checks || {}, texto: d.texto || '', resultado: d.resultado || '',
        fotos: (d.fotos || []).map(ref).filter(Boolean), videos: (d.videos || []).map(ref).filter(Boolean) };
      p.subtipo = { solo: 'Solo diagnóstico', pendiente: 'Pendiente de piezas', reparar: 'Reparado en la visita' }[d.resultado] || '';
      p.resultado = p.subtipo;
      p.pendiente = d.resultado === 'pendiente';
      if (p.pendiente && b.presNumero) {
        p.presupuesto = { numero: b.presNumero, acepta: b.presAcepta || '', totales: b.presTotales || null, pdf: ref(b.presPdf), firma: ref((b.pres || {}).firma),
          lineas: (b.pres.lineas || []).filter(l => !l.quitada).map(l => ({ ref: l.ref, desc: l.desc, cant: n0(l.cant), pvp: n0(l.pvp), dto: n0(l.dto), emisor: l.emisor, importe: importeLinea(l) })) };
        p.pdfsExtra = [ref(b.presPdf)].filter(Boolean);
      }
    } else {
      p.resultado = Object.values((b.trabajo || {}).prueba || {}).some(x => x === 'KO') ? 'Con incidencias' : 'Reparado';
      p.presupuestoOrigen = b.presOrigen || null;
    }
    p.fotos = [];
  }
  if (b.tipo === 'Asistencia') {
    const a = b.asis || {};
    p.asis = { tipo: a.tipo, solicitante: a.solicitante, contacto: a.contacto, ots: a.ots, temas: a.temas, llegada: a.llegada, salida: a.salida, km: a.km,
      obsInternas: a.obsInternas, fotos: (a.fotos || []).map(ref).filter(Boolean) };
    p.subtipo = { obra: 'A instalador en obra', telefonica: 'Telefónica', am: 'A area manager' }[a.tipo] || '';
    p.resultado = 'Realizada';
    p.observaciones = a.descripcion || '';
    p.envio = { email: false, whatsapp: false };
    p.fotos = [];
  }
  if (b.diagPrevio) p.diagPrevio = { texto: b.diagPrevio.texto || '', sintomas: b.diagPrevio.sintomas || [] };
  p.garantia = !!b.garantia;
  if (b.garantia && b.garantiaDatos) {
    const g = b.garantiaDatos;
    p.garantiaDatos = { ots: g.ots || '', piezas: g.piezas || [], devolucion: g.devolucion || '', fotos: Object.keys(g.fotos || {}).map(k => Object.assign({ tipo: k }, ref(g.fotos[k]) || {})) };
  }
  if (b.val && (b.val.lineas || []).some(l => !l.quitada) && b.tipo !== 'Puesta en marcha') {
    p.albaran = { lineas: b.val.lineas.filter(l => !l.quitada).map(l => ({ ref: l.ref || '', desc: l.desc || '', cant: n0(l.cant), pvp: n0(l.pvp), dto: n0(l.dto), emisor: l.emisor, precioMovil: true })),
      garantia: !!b.garantia, albaranCliente: !!(b.envio || {}).albaranCliente };
  }
  if (b.val && (b.val.lineas || []).length) {
    const ls = b.val.lineas.filter(l => !l.quitada).map(l => Object.assign({}, l, { importe: importeLinea(l) }));
    p.valoracion = { lineas: ls, totales: totales(ls, b.val.iva), dtoTexto: b.val.dtoTexto || '', aceptada: !!b.val.firma,
      firma: ref(b.val.firma) };
  }
  p.cobros = ['Zehnder', 'Norte'].map(em => {
    const c = (b.cobros || {})[em];
    if (!c || !c.forma || !n0(c.importe)) return null;
    return { emisor: em, forma: c.forma || '', operacion: c.operacion || '', importe: n0(c.importe), ticket: ref(c.ticket) };
  }).filter(Boolean);
  return p;
}
