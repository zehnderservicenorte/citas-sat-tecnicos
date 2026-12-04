/* Apertura de visitas, parte genérico (tipos aún sin pantallas propias) y cierre común */
import { registrar, ir, cabecera, nuevaRaiz, enlazar, abrirVisita, visitaAbierta, guardar, guardarYa, confirmar, cerrarVisita } from './ui.js';
import { kv, borradores, cola, archivos } from './db.js';
import { encolarVisita, contarPendientes } from './sync.js';
import { esc, uuid, isoLocal, aFecha, toast, telLimpio, fechaCorta } from './util.js';
import { elegirFotos, guardarArchivo, pintarImagenes, urlArchivo } from './fotos.js';
import { pedirFirma } from './firma.js';
import { CAMPOS } from './payload.js';
import { generarPdf } from './pdf.js';
import { nuevoMantenimiento } from './visita_mant.js';
import { nuevoPM } from './visita_pm.js';
import { nuevaReparacion, nuevoDiagnostico, numeroPresupuesto } from './visita_rep.js';
import { presupuestoPdf } from './pdf_pres.js';
import { nuevaAsistencia } from './visita_asis.js';

export async function maestros() { return (await kv.get('maestros')) || {}; }

function fechaInput(v) {
  if (!v) return '';
  const d = aFecha(v);
  if (!d || isNaN(d)) return '';
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function baseBorrador(v, tipo) {
  const inst = v.instalacion || {};
  const eq = v.equipo || {};
  const p = v.persona || {};
  const persona = { nombre: p.nombre || '', telefono: p.telefono || '', telefono2: p.telefono2 || '', email: p.email || '' };
  const equipo = {}, instalacion = {}, origEq = {}, origInst = {};
  CAMPOS.forEach(c => {
    if (c.d === 'equipo') {
      let x = eq[c.k];
      if (c.tipo === 'date') x = fechaInput(x);
      origEq[c.k] = x === undefined || x === null ? '' : String(x);
      equipo[c.k] = origEq[c.k];
    }
    if (c.d === 'instalacion') {
      let x = inst[c.k];
      if (c.tipo === 'date') x = fechaInput(x);
      origInst[c.k] = x === undefined || x === null ? '' : String(x);
      instalacion[c.k] = origInst[c.k];
    }
  });
  if (!v.equipo) { equipo.Modelo = v.recuperadorOT || ''; equipo.NumSerie = v.serieOT || ''; }
  return {
    vivId: v.vivId, uuid: uuid(), tipo: tipo, estado: 'borrador', paso: 0, creado: isoLocal(new Date()), actualizado: Date.now(),
    ctx: v, cliente: v.cliente || {}, persona: persona, equipo: equipo, instalacion: instalacion,
    orig: { persona: Object.assign({}, persona), equipo: origEq, instalacion: origInst },
    envio: { whatsapp: !!persona.telefono, email: !!persona.email }, obsTexto: '', resultado: ''
  };
}

/** Abre (o crea) la visita de una vivienda */
export async function abrirDesdeLista(vivId) {
  let b = await borradores.get(vivId);
  if (!b) {
    const datos = (await kv.get('visitas')) || { visitas: [] };
    const v = (datos.visitas || []).find(x => x.vivId === vivId);
    if (!v) { toast('No encuentro esta visita en el móvil', 'error'); return; }
    if (v.recibida || v.estado === 'REALIZADA') {
      const sigue = await confirmar('Esta visita ya está realizada' + (v.recibida ? ' y su informe está en el servidor' : '') +
        '.\n¿Quieres abrirla de nuevo para hacer otro parte?', 'Abrir de nuevo', 'No');
      if (!sigue) return;
    }
    const esMant = /manten/i.test(v.tipoSolicitud || '') || /limpieza de conductos/i.test(v.trabajo || '');
    const ts = String(v.tipoSolicitud || '');
    const esPM = !esMant && /puesta en marcha/i.test(ts);
    const esRep = !esMant && !esPM && /reparaci/i.test(ts);
    const esDiag = !esMant && !esPM && !esRep && /diagn/i.test(ts);
    const esAsis = !esMant && !esPM && !esRep && !esDiag && /asisten|asesor/i.test(ts);
    b = baseBorrador(v, esMant ? 'Mantenimiento' : (esPM ? 'Puesta en marcha' : (esRep ? 'Reparación' : (esDiag ? 'Diagnóstico' : (esAsis ? 'Asistencia' : 'Parte')))));
    const mm = await maestros();
    if (esMant) nuevoMantenimiento(b, v, mm);
    if (esPM) nuevoPM(b, v, mm);
    if (esRep) nuevaReparacion(b, v, mm);
    if (esDiag) nuevoDiagnostico(b, v, mm);
    if (esAsis) nuevaAsistencia(b, v, mm);
    await borradores.put(b);
  }
  abrirVisita(b);
  if (b.estado !== 'borrador') return ir('cerrada');
  ir(pantallaDe(b));
}

export function pantallaDe(b) {
  if (b.tipo === 'Mantenimiento') return 'mant';
  if (b.tipo === 'Puesta en marcha') return b.nula ? 'pmnula' : 'pm';
  if (b.tipo === 'Reparación' || b.tipo === 'Diagnóstico') return 'rep';
  if (b.tipo === 'Asistencia') return 'asis';
  return 'parte';
}

/* ---------------- Ficha editable (común): persona, equipo, instalación ---------------- */

export function campoHtml(b, c, extra) {
  const val = ((b[c.d]) || {})[c.k];
  const orig = ((b.orig || {})[c.d] || {})[c.k];
  const v = val === undefined || val === null ? '' : String(val);
  const cls = v === '' ? ' falta' : (String(orig || '') !== v ? ' cambiado' : '');
  const ruta = c.d + '.' + c.k;
  let inp;
  if (c.opciones) {
    const ops = c.opciones.indexOf(v) < 0 && v ? c.opciones.concat([v]) : c.opciones;
    inp = '<select data-b="' + ruta + '">' + (ops.indexOf('') < 0 ? '<option value=""></option>' : '') +
      ops.map(o => '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>';
  } else {
    const t = c.tipo === 'num' ? 'text" inputmode="decimal' : (c.tipo === 'tel' ? 'tel' : (c.tipo === 'email' ? 'email' : (c.tipo === 'date' ? 'date' : 'text')));
    inp = '<input type="' + t + '" data-b="' + ruta + '" value="' + esc(v) + '"' + (extra || '') + '>';
  }
  return '<label class="campo' + cls + '" data-campo="' + ruta + '">' + esc(c.et) + inp + '</label>';
}

/** Repinta el color (falta / cambiado) de un campo tras escribir */
export function refrescarCampo(raiz, b, ruta) {
  const lab = raiz.querySelector('[data-campo="' + ruta + '"]');
  if (!lab) return;
  const [d, k] = ruta.split('.');
  const v = String(((b[d]) || {})[k] || '');
  const o = String((((b.orig || {})[d]) || {})[k] || '');
  lab.classList.toggle('falta', v === '');
  lab.classList.toggle('cambiado', v !== '' && v !== o);
}

/* ---------------- Parte genérico (Puesta en marcha, Reparación… hasta tener sus pantallas) ---------------- */

registrar('parte', async (app) => {
  const b = visitaAbierta();
  const v = b.ctx || {};
  const r = nuevaRaiz(app);
  const fotos = (b.fotos || []).map(id => '<span class="foto-caja"><img class="foto" data-arch="' + esc(id) + '"><button class="foto-x" data-acc="quitarFoto" data-id="' + esc(id) + '">×</button></span>').join('');
  const firmaC = b.firmaCliente ? await urlArchivo(b.firmaCliente) : '';
  r.innerHTML = cabecera((v.tipoSolicitud || 'Visita') + ' · ' + ((b.persona || {}).nombre || ''), { atras: 'volver' }) +
    '<div class="cuerpo">' +
    '<div class="aviso azul">Las pantallas propias de <b>' + esc(v.tipoSolicitud || 'este tipo de visita') + '</b> llegan en la siguiente fase. Mientras, haz aquí un parte sencillo: queda guardado en el móvil y se sube igual.</div>' +
    '<div class="card"><h3>Trabajo de la OT</h3><div class="nota">' + esc(v.trabajo || v.indicaciones || '—') + '</div></div>' +
    '<div class="card"><h3>Cliente</h3>' + CAMPOS.filter(c => c.d === 'persona').map(c => campoHtml(b, c)).join('') +
    (b.persona.telefono ? '<a class="btn sec peq" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="tel:' + esc(telLimpio(b.persona.telefono)) + '">📞 Llamar</a>' : '') + '</div>' +
    '<div class="card"><h3>Equipo</h3>' + CAMPOS.filter(c => c.d === 'equipo' && ['Modelo', 'NumSerie', 'AnioFabricacion'].indexOf(c.k) >= 0).map(c => campoHtml(b, c)).join('') + '</div>' +
    '<div class="card"><h3>Trabajo realizado / observaciones</h3><textarea class="txt" data-b="obsTexto" placeholder="Escribe o dicta con el micrófono del teclado…">' + esc(b.obsTexto || '') + '</textarea>' +
    '<div class="fotos">' + fotos + '<button class="btn-txt" data-acc="foto">+ foto</button></div></div>' +
    '<div class="card"><h3>Firma del cliente</h3>' + (firmaC ? '<img class="firma-img" src="' + firmaC + '">' : '<div class="firma-vacia" data-acc="firmar">Toca para firmar</div>') +
    '<input class="txt" data-b="firmaClienteNombre" placeholder="Nombre de quien firma" value="' + esc(b.firmaClienteNombre || b.persona.nombre || '') + '">' +
    (firmaC ? '<button class="btn-txt" data-acc="firmar">Repetir firma</button>' : '') + '</div>' +
    htmlEnvio(b) +
    '</div><div class="pie"><button class="btn" data-acc="cerrar">Finalizar y enviar</button></div>';
  pintarImagenes(r);
  enlazar(r, {
    volver: () => { cerrarVisita(); ir('dia'); },
    foto: async () => {
      const bl = await elegirFotos(true);
      b.fotos = b.fotos || [];
      for (const x of bl) b.fotos.push(await guardarArchivo(b, x, 'foto', 'foto'));
      await guardarYa(); ir('parte', {}, true);
    },
    quitarFoto: async el => {
      if (!(await confirmar('¿Quitar esta foto?', 'Quitar'))) return;
      b.fotos = (b.fotos || []).filter(x => x !== el.getAttribute('data-id'));
      await guardarYa(); ir('parte', {}, true);
    },
    firmar: async () => {
      const bl = await pedirFirma('Firma del cliente', b.persona.nombre || '');
      if (bl) { b.firmaCliente = await guardarArchivo(b, bl, 'firma', 'firma_cliente'); await guardarYa(); ir('parte', {}, true); }
    },
    envio: el => { const k = el.getAttribute('data-k'); b.envio[k] = !b.envio[k]; b.envio[k + 'Manual'] = true; guardar(); ir('parte', {}, true); },
    cerrar: () => cerrarYEnviar(b)
  }, (ruta) => { if (/^(persona|equipo)\./.test(ruta)) refrescarCampo(r, b, ruta); });
});

export function htmlEnvio(b) {
  const p = b.persona || {};
  if (p.email && !b.envio.emailManual && !b.envio.email) b.envio.email = true;
  if (!p.email) b.envio.email = false;
  const chip = (k, txt, ok, col) => '<button class="chip' + (b.envio[k] ? ' act' : '') + '" data-acc="envio" data-k="' + k + '"' +
    (b.envio[k] && col ? ' style="background:' + col + ';border-color:' + col + '"' : '') + (ok ? '' : ' disabled') + '>' + (b.envio[k] ? '✓ ' : '') + txt + '</button>';
  return '<div class="card"><h3>Enviar informe</h3><div class="pills" style="gap:6px">' +
    chip('whatsapp', 'WhatsApp cliente', !!p.telefono, '#25d366') + chip('email', 'Email cliente', !!p.email) +
    '<span class="chip act" style="background:#e3ecf6;color:#0b5394;border-color:#e3ecf6">✓ Administración</span></div>' +
    (!p.email ? '<div class="nota av">Sin email del cliente: pídeselo y escríbelo arriba para enviarle el informe.</div>' : '') +
    '<div class="nota">Sin cobertura queda en cola y se envía solo al recuperarla.</div></div>';
}

/* ---------------- Cierre común ---------------- */

export async function cerrarYEnviar(b, validar, opciones) {
  const op = opciones || {};
  if (validar) {
    const err = validar(b);
    if (err) { toast(err, 'error'); return; }
  }
  if (!op.sinFirmaCliente && !b.firmaCliente) {
    const sigue = await confirmar('Falta la firma del cliente. ¿Cerrar la visita sin firma?', 'Cerrar sin firma', 'Volver');
    if (!sigue) return;
  }
  if (!(await confirmar(op.sinFirmaCliente ? '¿Firmar y enviar a administración? Se generan los documentos y se envían en cuanto haya cobertura.'
    : '¿Finalizar la visita? Se generará el informe y se enviará en cuanto haya cobertura.', op.sinFirmaCliente ? 'Firmar y enviar' : 'Finalizar'))) return;
  toast('Generando el informe…');
  try {
    b.cerradaEn = isoLocal(new Date());
    const m = await maestros();
    const blob = await generarPdf(b, m, await kv.get('firmaTecnico'), (await kv.get('usuario')) || {});
    if (b.pdf) { const viejo = await archivos.get(b.pdf); if (viejo && !viejo.fileId) await archivos.del(b.pdf); }
    b.pdf = await guardarArchivo(b, blob, 'pdf', nombrePdf(b));
    // Diagnóstico pendiente de piezas: presupuesto P- del técnico (se genera en el móvil)
    if (b.tipo === 'Diagnóstico' && (b.diag || {}).resultado === 'pendiente' && (b.pres || {}).lineas && b.pres.lineas.some(l => !l.quitada)) {
      if (!b.presNumero) b.presNumero = await numeroPresupuesto(new Date());
      const pp = await presupuestoPdf(b, m);
      if (b.presPdf) { const viejo = await archivos.get(b.presPdf); if (viejo && !viejo.fileId) await archivos.del(b.presPdf); }
      b.presPdf = await guardarArchivo(b, pp.blob, 'pdf', b.presNumero);
      b.presTotales = { base: pp.base, iva: pp.iva, total: pp.total };
    } else if (b.presPdf) { b.presPdf = ''; }
    b.estado = 'cerrada';
    await guardarYa();
    await encolarVisita(b);
    ir('cerrada');
  } catch (e) {
    console.error(e);
    b.estado = 'borrador';
    await guardarYa();
    toast('No se pudo generar el informe: ' + e.message, 'error');
  }
}

export function nombrePdf(b) {
  const t = b.tipo === 'Mantenimiento' ? 'Informe_mantenimiento' : (b.tipo === 'Puesta en marcha' ? (b.nula ? 'Informe_PM_nula' : 'Certificado_PM')
    : (b.tipo === 'Reparación' ? 'Informe_reparacion' : (b.tipo === 'Diagnóstico' ? 'Informe_diagnostico' : (b.tipo === 'Asistencia' ? 'Parte_asistencia' : 'Parte_visita'))));
  if (b.tipo === 'Puesta en marcha') {
    const d = ((b.pm || {}).direccion || '').replace(/[^\wÁÉÍÓÚÑáéíóúñº ,.-]/g, '').trim().replace(/\s+/g, '_').slice(0, 50);
    return t + '_' + d + '_' + (b.cerradaEn || '').slice(0, 10);
  }
  const n = ((b.persona || {}).nombre || '').replace(/[^\wÁÉÍÓÚÑáéíóúñ ]/g, '').trim().replace(/\s+/g, '_').slice(0, 30);
  return t + '_' + ((b.ctx || {}).num || '') + '_' + n + '_' + (b.cerradaEn || '').slice(0, 10);
}

registrar('cerrada', async (app) => {
  const b = visitaAbierta();
  const enCola = (await cola.todos()).find(x => x.uuid === b.uuid);
  const p = b.persona || {};
  const r = nuevaRaiz(app);
  let estado;
  if (b.estado === 'subida') estado = '<div class="aviso verde"><b>Subida al servidor ✓</b>' + (b.envio.email && p.email ? '<br>Informe enviado por email a ' + esc(p.email) : '') + '<br>Administración ya lo tiene' + (b.pm ? ' (con el albarán valorado)' : '') + '.</div>';
  else if (enCola && enCola.error) estado = '<div class="aviso rojo"><b>Error al subir:</b> ' + esc(enCola.error) + '<br>Se reintentará. Si sigue, avisa a administración.</div>';
  else estado = '<div class="aviso naranja"><b>Guardada en el móvil.</b> Se subirá sola en cuanto haya cobertura. No hace falta hacer nada más.</div>';
  const waPend = b.envio.whatsapp && p.telefono && !b.waEnviado;
  const waHtml = (b.envio.whatsapp && p.telefono) ? (waPend
    ? '<div class="aviso naranja" style="display:flex;flex-direction:column;gap:8px"><b>Falta un paso: enviar el informe por WhatsApp</b>' +
      '<span>El email lo manda el servidor solo, pero el WhatsApp tiene que salir de tu móvil: pulsa el botón, elige <b>WhatsApp</b> y el contacto ' + esc(p.nombre || '') + ' (' + esc(p.telefono) + ').</span>' +
      '<button class="btn wa" data-acc="wa">📲 Enviar informe por WhatsApp</button><button class="btn-txt" data-acc="waHecho">Ya lo he enviado</button></div>'
    : '<div class="aviso verde">WhatsApp enviado ✓ <button class="btn-txt" data-acc="wa">Volver a enviar</button></div>') : '';
  r.innerHTML = cabecera('Visita finalizada', { atras: 'volver' }) + '<div class="cuerpo">' + waHtml + estado +
    '<div class="card"><div class="kv"><span>Cliente</span><span>' + esc(p.nombre || '') + '</span></div>' +
    '<div class="kv"><span>Tipo</span><span>' + esc(b.tipo + (b.subtipo ? ' · ' + b.subtipo : '') + (b.nula ? ' NULA' : '')) + '</span></div>' +
    ((b.pm ? (b.nula ? 'Nula' : b.pm.resultado) : b.resultado) ? '<div class="kv"><span>Resultado</span><span>' + esc(b.pm ? (b.nula ? 'Nula' : b.pm.resultado) : b.resultado) + '</span></div>' : '') +
    '<div class="kv"><span>Finalizada</span><span>' + esc(fechaCorta(aFecha(b.cerradaEn)) + ' ' + String(b.cerradaEn || '').slice(11, 16)) + '</span></div></div>' +
    '<button class="btn" data-acc="verPdf">Ver informe PDF</button>' +
    (b.presPdf ? '<button class="btn sec" data-acc="verPres">Ver presupuesto ' + esc(b.presNumero || '') + '</button>' : '') +
    '<button class="btn sec" data-acc="volver">Volver a Mi día</button>' +
    (b.estado !== 'subida' && b.estado !== 'subiendo' ? '<button class="btn-txt" data-acc="reabrir" style="color:#c5221f">Reabrir la visita para corregir algo</button>' : '') +
    '</div>';
  enlazar(r, {
    volver: () => { cerrarVisita(); ir('dia'); },
    verPdf: async () => { const u = await urlArchivo(b.pdf); if (u) window.open(u, '_blank'); },
    verPres: async () => { const u = await urlArchivo(b.presPdf); if (u) window.open(u, '_blank'); },
    wa: async () => {
      const ok = await compartirWhatsApp(b);
      if (ok) { b.waEnviado = true; await guardarYa(); ir('cerrada', {}, true); }
    },
    waHecho: async () => { b.waEnviado = true; await guardarYa(); ir('cerrada', {}, true); },
    reabrir: async () => {
      if (!(await confirmar('La visita vuelve a estar abierta y sale de la cola. Al finalizar de nuevo se genera otro informe.', 'Reabrir'))) return;
      const c = (await cola.todos()).find(x => x.uuid === b.uuid);
      if (c) await cola.del(c.id);
      b.estado = 'borrador';
      await guardarYa(); await contarPendientes();
      ir(pantallaDe(b));
    }
  });
});

export async function compartirWhatsApp(b) {
  const m = await maestros();
  const p = b.persona || {};
  const a = await archivos.get(b.pdf);
  const ap = b.presPdf ? await archivos.get(b.presPdf) : null;
  const txt = String((m.ajustes || {}).whatsappTexto || 'Le enviamos el informe de la visita.')
    .replace('{nombre}', p.nombre || '').replace('{tipo}', String(b.tipo || '').toLowerCase())
    .replace('{fecha}', fechaCorta(aFecha(b.cerradaEn))).replace('{empresa}', (m.norte || {}).nombre || 'Zehnder Service Norte');
  if (a && navigator.canShare) {
    const fs = [new File([a.blob], a.nombre, { type: 'application/pdf' })];
    if (ap) fs.push(new File([ap.blob], ap.nombre, { type: 'application/pdf' }));
    if (navigator.canShare({ files: fs })) {
      try { await navigator.share({ files: fs, text: txt, title: a.nombre }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
  }
  // Sin "compartir": se descarga el PDF y se abre el chat para adjuntarlo a mano
  if (a) { const u = URL.createObjectURL(a.blob); const l = document.createElement('a'); l.href = u; l.download = a.nombre; l.click(); }
  let tel = telLimpio(p.telefono).replace(/^\+/, '');
  if (tel.length === 9) tel = ((m.ajustes || {}).prefijoPais || '34') + tel;
  window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(txt), '_blank');
  return false;
}
