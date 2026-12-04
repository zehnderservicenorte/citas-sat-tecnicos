/* Reparación (R1 Inicio · R2 Valoración · R3 Trabajo · R4 Cierre) y Diagnóstico (D1 Inicio · D2 Diagnóstico · D3 Resultado ·
   [Presupuesto] · [Valoración · Trabajo] · Cierre). Garantía y cobros compartidos */
import { registrar, ir, cabecera, nuevaRaiz, enlazar, visitaAbierta, guardar, guardarYa, confirmar, cerrarVisita } from './ui.js';
import { kv } from './db.js';
import { esc, norm, eur, toast, telLimpio, aFecha, fechaCorta } from './util.js';
import { elegirFotos, guardarArchivo, pintarImagenes, urlArchivo } from './fotos.js';
import { pedirFirma } from './firma.js';
import { CAMPOS } from './payload.js';
import { categoria, totales } from './calc.js';
import { maestros, campoHtml, refrescarCampo, htmlEnvio, cerrarYEnviar } from './visita.js';
import { asegurarVal, lineaServicio, htmlValoracion, htmlAceptacion, htmlCobros, faltaCobro, accionesValoracion, alCambiarValoracion } from './valoracion.js';
import { asegurarGarantia, faltaGarantia } from './garantia.js';
import { nuevoMantenimiento } from './visita_mant.js';

const PRUEBAS = ['Arranca y funciona en V1, V2 y V3', 'Sin códigos de error', 'Bypass responde'];
const SINTOMAS_DEF = [
  { 'Síntoma': 'No impulsa', 'Comprobaciones': 'Ventilador de impulsión gira; Conexión del ventilador; Filtro de impulsión; Código de error' },
  { 'Síntoma': 'No extrae', 'Comprobaciones': 'Ventilador de extracción gira; Conexión del ventilador; Filtro de extracción; Código de error' },
  { 'Síntoma': 'Código de error', 'Comprobaciones': 'Código anotado; Sensores; Placa de control' },
  { 'Síntoma': 'Ruido', 'Comprobaciones': 'Filtros colmatados; Rodamientos del ventilador de impulsión; Rodamientos del ventilador de extracción; Antivibratorios / fijación; Conductos y silenciadores' },
  { 'Síntoma': 'Aire frío', 'Comprobaciones': 'Bypass abierto en invierno; Desequilibrio impulsión / extracción; Protección antihielo activa' },
  { 'Síntoma': 'Condensados / agua', 'Comprobaciones': 'Sifón con agua; Desagüe conectado y con pendiente; Bandeja limpia' },
  { 'Síntoma': 'Olores', 'Comprobaciones': 'Filtros; Toma de aire exterior; Conductos' },
  { 'Síntoma': 'Control no responde', 'Comprobaciones': 'Alimentación del control; Cableado; Placa de control' },
  { 'Síntoma': 'Otro', 'Comprobaciones': '' }
];
const OPCIONES_D = [
  ['solo', 'Solo diagnóstico', 'Se cobra desplazamiento + 1 h.'],
  ['pendiente', 'Pendiente de piezas / de tiempo', 'Se cobra desplazamiento + horas de hoy y se hace el presupuesto de la próxima visita (2º desplazamiento + mano de obra + piezas).'],
  ['reparar', 'Reparar ahora', 'Piezas en la furgoneta, hay tiempo y el cliente acepta y paga: desplazamiento + mano de obra + piezas con su descuento.'],
  ['mant', 'Hacer mantenimiento ahora', 'Precio cerrado, sin desplazamiento ni mano de obra: pasa a las pantallas de Mantenimiento.']
];
const garantiaOT = v => /s[ií]/i.test(String(v.garantia || ''));

/* ---------------- Alta ---------------- */

function lineasPresupuesto(b, m, pres) {
  return ((pres && pres.lineas) || []).map(l => {
    const t = (m.tarifas || []).find(x => x.ref && norm(x.ref) === norm(l.ref)) || { sub: l.sub || '', fam: '', cap: '', desc: l.desc };
    const cat = categoria(t);
    return { ref: l.ref || '', desc: l.desc || t.desc || '', cant: l.cant || 1, pvp: l.pvp === '' || l.pvp === undefined ? (t.pvp || 0) : l.pvp,
      dto: l.dto || 0, cat: cat, emisor: l.emisor || (cat === 'filtro' ? 'Norte' : 'Zehnder'), orig: true, manual: false };
  });
}

export function nuevaReparacion(b, v, m) {
  b.paso = 'inicio';
  b.garantia = garantiaOT(v);
  b.averia = [v.indicaciones, v.trabajo].filter(Boolean).join(' · ');
  b.val = { lineas: lineasPresupuesto(b, m, v.presupuesto), iva: (m.ajustes || {}).iva || 21 };
  b.presOrigen = v.presupuesto ? { numero: v.presupuesto.numero, estado: v.presupuesto.estado, total: v.presupuesto.total } : null;
  b.trabajo = { texto: '', fotos: [], prueba: {} };
  PRUEBAS.forEach(p => { b.trabajo.prueba[p] = 'OK'; });
  b.cobros = {};
  b.envio.albaranCliente = false;
}

export function nuevoDiagnostico(b, v, m) {
  b.paso = 'inicio';
  b.garantia = garantiaOT(v);
  b.averia = [v.indicaciones, v.trabajo].filter(Boolean).join(' · ');
  b.diag = { sintomas: [], checks: {}, texto: '', fotos: [], resultado: '' };
  b.val = { lineas: [lineaServicio(b, m, 'desplazamiento', 1), lineaServicio(b, m, 'mano de obra', 1)], iva: (m.ajustes || {}).iva || 21 };
  b.pres = { lineas: [], iva: (m.ajustes || {}).iva || 21 };
  b.trabajo = { texto: '', fotos: [], prueba: {} };
  PRUEBAS.forEach(p => { b.trabajo.prueba[p] = 'OK'; });
  b.cobros = {};
  b.envio.albaranCliente = false;
}

function pasosDe(b) {
  if (b.tipo === 'Reparación') return [['inicio', 'Inicio'], ['valoracion', 'Valoración'], ['trabajo', 'Trabajo'], ['cierre', 'Cierre']];
  const p = [['inicio', 'Inicio'], ['diagnostico', 'Diagnóstico'], ['resultado', 'Resultado']];
  const r = (b.diag || {}).resultado;
  if (r === 'pendiente') p.push(['presupuesto', 'Presup.']);
  if (r === 'reparar') { p.push(['valoracion', 'Valoración']); p.push(['trabajo', 'Trabajo']); }
  p.push(['cierre', 'Cierre']);
  return p;
}

/* ---------------- Pantalla ---------------- */

registrar('rep', async (app) => {
  const b = visitaAbierta();
  const m = await maestros();
  const pasos = pasosDe(b);
  if (!pasos.some(p => p[0] === b.paso)) b.paso = 'inicio';
  const i = pasos.findIndex(p => p[0] === b.paso);
  let cuerpo = '';
  if (b.paso === 'inicio') cuerpo = pasoInicio(b, m);
  if (b.paso === 'diagnostico') cuerpo = pasoDiag(b, m);
  if (b.paso === 'resultado') cuerpo = pasoResultado(b, m);
  if (b.paso === 'presupuesto') cuerpo = await pasoPresupuesto(b, m);
  if (b.paso === 'valoracion') cuerpo = pasoValoracion(b, m);
  if (b.paso === 'trabajo') cuerpo = pasoTrabajo(b);
  if (b.paso === 'cierre') cuerpo = await pasoCierre(b, m);
  const ultimo = i === pasos.length - 1;
  const pie = '<div class="pie">' + (i > 0 ? '<button class="btn sec" data-acc="ant" style="flex:.6">Atrás</button>' : '') +
    (ultimo ? '<button class="btn" data-acc="cerrar">Finalizar y enviar</button>' : '<button class="btn" data-acc="sig">Siguiente</button>') + '</div>';
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera(b.tipo + ' · ' + ((b.persona || {}).nombre || ''), {
    atras: 'volver', pasos: pasos.map((p, k) => (k + 1) + ' ' + p[1]), paso: i, color: b.garantia ? 'morado' : ''
  }) + '<div class="cuerpo">' + cuerpo + '</div>' + pie;
  pintarImagenes(r);
  enlazar(r, acciones(b, m, pasos), (ruta, val, el) => {
    if (/^(persona|equipo|instalacion)\./.test(ruta)) { refrescarCampo(r, b, ruta); return; }
    alCambiarValoracion(r, b, ruta);
  });
});

function pillsGarantia(b) {
  return '<div class="pills"><button class="pill' + (!b.garantia ? ' act' : '') + '" data-acc="garantia" data-v="0">Fuera de garantía</button>' +
    '<button class="pill' + (b.garantia ? ' act' : '') + '" data-acc="garantia" data-v="1"' + (b.garantia ? ' style="background:#6a1b9a;border-color:#6a1b9a"' : '') + '>En garantía</button></div>' +
    '<div class="nota">En garantía: el cliente no paga nada; las piezas quedan registradas para Zehnder.</div>';
}

function pasoInicio(b, m) {
  const v = b.ctx || {}, p = b.persona || {};
  const C = k => CAMPOS.find(c => c.k === k);
  let h = '<div class="card"><h3>' + (b.tipo === 'Diagnóstico' ? 'Avería que comunica el cliente' : 'Avería / motivo') + '</h3>' +
    '<textarea class="txt" data-b="averia" style="min-height:60px">' + esc(b.averia || '') + '</textarea>' + pillsGarantia(b) + '</div>';
  if (b.tipo === 'Diagnóstico') {
    const lista = (m.sintomas && m.sintomas.length) ? m.sintomas : SINTOMAS_DEF;
    h += '<div class="card"><h3>Síntoma <span class="nota" style="font-weight:400">(lista editable en el Sheet)</span></h3><div class="pills" style="gap:5px">' +
      lista.map(s => '<button class="chip' + (b.diag.sintomas.indexOf(s['Síntoma']) >= 0 ? ' act' : '') + '" data-acc="sintoma" data-v="' + esc(s['Síntoma']) + '">' + esc(s['Síntoma']) + '</button>').join('') + '</div></div>';
  }
  h += '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h3>Equipo</h3><span class="leyenda"><span class="f">■ falta</span><span class="c">■ corregido</span></span></div>' +
    campoHtml(b, C('Modelo'), ' list="lmodelos"') + '<datalist id="lmodelos">' + (m.lecturas || []).map(x => '<option value="' + esc(x.Modelo) + '">').join('') + '</datalist>' +
    '<div class="fila">' + campoHtml(b, C('NumSerie')) + campoHtml(b, C('AnioFabricacion')) + '</div>' +
    '<div class="fila">' + campoHtml(b, C('GarantiaHasta')) + campoHtml(b, C('Contrato')) + '</div></div>';
  h += '<div class="card"><h3>Cliente</h3>' + campoHtml(b, C('nombre')) + campoHtml(b, C('telefono')) +
    (!p.email ? '<div class="aviso naranja"><b>Pide el email al cliente para enviarle el informe</b></div>' : '') + campoHtml(b, C('email')) +
    (p.telefono ? '<a class="btn sec peq" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="tel:' + esc(telLimpio(p.telefono)) + '">📞 Llamar</a>' : '') + '</div>';
  if (b.tipo === 'Reparación') {
    h += b.presOrigen
      ? '<div class="aviso verde"><b>Presupuesto ' + esc(b.presOrigen.numero) + ' ' + esc(String(b.presOrigen.estado || '').toLowerCase()) + '</b><br>' + b.val.lineas.filter(l => l.orig).length +
        ' líneas · ' + eur(b.presOrigen.total || 0) + ' IVA incl. Se cargan en la valoración y puedes cambiarlas.</div>'
      : '<div class="nota">No hay presupuesto aceptado: crea la valoración en el paso 2.</div>';
  } else {
    h += '<div class="aviso naranja">Visita de diagnóstico: se cobra <b>desplazamiento + 1 hora</b> salvo que se haga mantenimiento (precio cerrado).</div>';
  }
  if (v.obsInternas) h += '<div class="nota av"><b>Interno:</b> ' + esc(v.obsInternas) + '</div>';
  return h;
}

function checksDe(b, m) {
  const lista = (m.sintomas && m.sintomas.length) ? m.sintomas : SINTOMAS_DEF;
  const out = [];
  b.diag.sintomas.forEach(s => {
    const r = lista.find(x => x['Síntoma'] === s);
    const cs = r ? String(r['Comprobaciones'] || '').split(/[;\n]/).map(x => x.trim()).filter(Boolean) : [];
    out.push({ s: s, cs: cs });
  });
  return out;
}

function pasoDiag(b, m) {
  const d = b.diag;
  const grupos = checksDe(b, m);
  let h = grupos.length ? '<div class="nota">Guía para <b style="color:#1f2933">' + esc(d.sintomas.join(' y ')) + '</b>. Toca: ? → ✓ → ✗. Es opcional.</div>' : '<div class="nota">Elige síntomas en el paso 1 para ver la guía (opcional).</div>';
  grupos.forEach(g => {
    if (!g.cs.length) return;
    h += '<div class="card" style="gap:0"><h3 style="padding-bottom:4px">' + esc(g.s) + '</h3>' + g.cs.map(c => {
      const k = g.s + '|' + c, e = d.checks[k] || 'Q';
      return '<div class="item"><button class="marca ' + e + '" data-acc="check" data-k="' + esc(k) + '">' + (e === 'OK' ? '✓' : (e === 'KO' ? '✗' : '?')) + '</button><div class="item-cuerpo"><span>' + esc(c) + '</span></div></div>';
    }).join('') + '</div>';
  });
  h += '<div class="card"><h3>Diagnóstico</h3><textarea class="txt" data-b="diag.texto" style="min-height:110px" placeholder="Qué le pasa al equipo (escribe o dicta)…">' + esc(d.texto) + '</textarea>' +
    '<div class="fotos">' + (d.fotos || []).map(id => '<span class="foto-caja"><img class="foto" data-arch="' + esc(id) + '"><button class="foto-x" data-acc="quitarFotoD" data-id="' + esc(id) + '">×</button></span>').join('') +
    '<button class="btn-txt" data-acc="fotoD">+ foto</button><button class="btn-txt" data-acc="videoD">+ vídeo con sonido</button></div>' +
    ((d.videos || []).length ? '<div class="nota">' + d.videos.length + ' vídeo(s) adjunto(s): van a la carpeta de la visita, no al PDF.</div>' : '') + '</div>';
  return h;
}

function pasoResultado(b, m) {
  const d = b.diag;
  let h = '<div style="font-weight:700">¿Qué se hace hoy?</div>' + OPCIONES_D.map(o =>
    '<button class="card" data-acc="resD" data-v="' + o[0] + '" style="text-align:left;border:0;' + (d.resultado === o[0] ? 'background:#0b5394;color:#fff' : '') + '"><b>' + o[1] + '</b><span style="font-size:12px;' +
    (d.resultado === o[0] ? 'color:#dbe7f5' : 'color:#52606d') + '">' + o[2] + '</span></button>').join('');
  if (d.resultado === 'solo' || d.resultado === 'pendiente') {
    h += '<h3 style="margin:6px 0 0">Cobro de hoy</h3>' + htmlValoracion(b, m, 'val', { tituloTotal: 'Cobro de hoy', garantia: b.garantia });
  }
  return h;
}

async function pasoPresupuesto(b, m) {
  const P = asegurarVal(b, m, 'pres');
  let h = '<div class="nota">Presupuesto para la <b>próxima visita</b>: incluye su desplazamiento y mano de obra. Número: <b>' + esc(b.presNumero || 'se asigna al finalizar') + '</b></div>' +
    htmlValoracion(b, m, 'pres', { tituloTotal: 'Total presupuesto' });
  h += '<div class="pills"><button class="pill' + (b.presAcepta === 'Acepta' ? ' act verde' : '') + '" data-acc="presAcepta" data-v="Acepta">Acepta presupuesto</button>' +
    '<button class="pill' + (b.presAcepta === 'Lo pensará' ? ' act naranja' : '') + '" data-acc="presAcepta" data-v="Lo pensará">Lo pensará</button></div>';
  if (b.presAcepta === 'Acepta') h += await htmlAceptacion(b, 'pres', 'Firma del cliente · acepta');
  h += '<div class="nota">Si acepta: administración pide las piezas y lo cita.</div>';
  return h;
}

function pasoValoracion(b, m) {
  const antes = b.presOrigen ? b.presOrigen.total : null;
  const t = totales(b.val.lineas, b.val.iva);
  const cambio = b.val.lineas.some(l => l.quitada || !l.orig) && b.presOrigen;
  return htmlValoracion(b, m, 'val', {
    marcarNuevas: !!b.presOrigen, origen: b.presOrigen ? b.presOrigen.numero : '', garantia: b.garantia,
    avisoCambio: cambio ? 'Cambiado respecto a lo aceptado (tachado / naranja): ' + (antes !== null ? (t.total - antes >= 0 ? '+' : '') + eur(t.total - antes) + ' sobre ' + eur(antes) + '. ' : '') +
      'Al cerrar se genera un presupuesto nuevo y el anterior queda «Sustituido». El cliente firma el total final en el cierre.' : ''
  });
}

function pasoTrabajo(b) {
  const tr = b.trabajo;
  return '<div class="card"><h3>Trabajo realizado</h3><textarea class="txt" data-b="trabajo.texto" style="min-height:110px" placeholder="Qué se ha hecho (escribe o dicta)…">' + esc(tr.texto) + '</textarea>' +
    '<div class="fotos">' + (tr.fotos || []).map((f, i) => '<span class="foto-caja" style="text-align:center;font-size:10px"><img class="foto" data-arch="' + esc(f.id) + '"><br>' + esc(f.etq) +
      '<button class="foto-x" data-acc="quitarFotoT" data-i="' + i + '">×</button></span>').join('') + '</div>' +
    '<div class="pills"><button class="pill" data-acc="fotoT" data-v="Antes">+ Antes</button><button class="pill" data-acc="fotoT" data-v="Después">+ Después</button><button class="pill" data-acc="fotoT" data-v="Pieza">+ Pieza</button></div></div>' +
    '<div class="card" style="gap:0"><h3 style="padding-bottom:4px">Prueba de funcionamiento</h3>' + Object.keys(tr.prueba).map(k =>
      '<div class="item"><button class="marca ' + tr.prueba[k] + '" data-acc="prueba" data-k="' + esc(k) + '">' + (tr.prueba[k] === 'KO' ? '✗' : (tr.prueba[k] === 'NA' ? 'N/A' : '✓')) + '</button><div class="item-cuerpo"><span>' + esc(k) + '</span></div></div>').join('') + '</div>';
}

async function pasoCierre(b, m) {
  const t = totales(b.val.lineas, b.val.iva);
  const fc = b.firmaCliente ? await urlArchivo(b.firmaCliente) : '';
  const ft = await kv.get('firmaTecnico');
  const u = (await kv.get('usuario')) || {};
  let h = '<div class="card"><h3>Observaciones</h3><textarea class="txt" data-b="obsTexto" placeholder="Recomendaciones para el cliente…">' + esc(b.obsTexto || '') + '</textarea></div>';
  h += '<div class="fila"><div class="card firma-caja"><span class="nota">Firma cliente' + (t.total && !b.garantia ? ' · acepta ' + eur(t.total) : '') + '</span>' +
    (fc ? '<img class="firma-img" src="' + fc + '" data-acc="firmar">' : '<div class="firma-vacia" data-acc="firmar">Toca para firmar</div>') +
    '<input class="txt" data-b="firmaClienteNombre" value="' + esc(b.firmaClienteNombre || b.persona.nombre || '') + '" placeholder="Nombre"></div>' +
    '<div class="card firma-caja"><span class="nota">Firma técnico</span>' + (ft ? '<img class="firma-img" src="' + URL.createObjectURL(ft) + '">' : '<div class="firma-vacia">Dibújala en ⚙ Ajustes</div>') +
    '<span class="nota" style="padding:9px 0">' + esc(u.nombre || '') + '</span></div></div>';
  if (b.garantia) {
    const g = faltaGarantia(b);
    h += '<div class="aviso morado" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span><b>Garantía Zehnder:</b> ' + (g ? esc(g) : 'datos completos ✓') + '</span>' +
      '<button class="btn peq" style="background:#6a1b9a" data-acc="irGarantia">' + (g ? 'Rellenar' : 'Ver') + '</button></div>';
  }
  h += htmlCobros(b, b.garantia);
  h += htmlEnvio(b);
  h += '<label class="card" style="flex-direction:row;align-items:center;gap:10px"><input type="checkbox" data-b="envio.albaranCliente"' + (b.envio.albaranCliente ? ' checked' : '') +
    ' style="width:22px;height:22px"><span>Enviar también el <b>albarán valorado</b> al cliente<br><span class="nota">Por defecto no: la factura le llega después desde administración.</span></span></label>';
  return h;
}

/* ---------------- Acciones ---------------- */

function acciones(b, m, pasos) {
  const repintar = () => ir('rep', {}, true);
  const idx = () => pasos.findIndex(p => p[0] === b.paso);
  const irPaso = id => { b.paso = id; guardar(); ir('rep'); };
  return Object.assign(accionesValoracion(b, m, repintar), {
    volver: async () => { await guardarYa(); cerrarVisita(); ir('dia'); },
    paso: el => irPaso(pasos[+el.getAttribute('data-i')][0]),
    sig: () => {
      if (b.paso === 'resultado' && !b.diag.resultado) { toast('Elige qué se hace hoy.', 'error'); return; }
      irPaso(pasos[Math.min(pasos.length - 1, idx() + 1)][0]);
    },
    ant: () => irPaso(pasos[Math.max(0, idx() - 1)][0]),
    garantia: el => { b.garantia = el.getAttribute('data-v') === '1'; guardar(); repintar(); },
    irGarantia: async () => { await guardarYa(); ir('garantia', { volver: 'rep:cierre' }); },
    sintoma: el => { const s = el.getAttribute('data-v'); const k = b.diag.sintomas.indexOf(s); if (k >= 0) b.diag.sintomas.splice(k, 1); else b.diag.sintomas.push(s); guardar(); repintar(); },
    check: el => { const k = el.getAttribute('data-k'); const e = b.diag.checks[k] || 'Q'; b.diag.checks[k] = e === 'Q' ? 'OK' : (e === 'OK' ? 'KO' : 'Q'); guardar(); repintar(); },
    fotoD: async () => { const bl = await elegirFotos(true); for (const x of bl) b.diag.fotos.push(await guardarArchivo(b, x, 'foto', 'diagnostico')); await guardarYa(); repintar(); },
    quitarFotoD: async el => { if (await confirmar('¿Quitar esta foto?', 'Quitar')) { b.diag.fotos = b.diag.fotos.filter(x => x !== el.getAttribute('data-id')); await guardarYa(); repintar(); } },
    videoD: async () => {
      const f = await elegirVideo();
      if (!f) return;
      if (f.size > 25 * 1024 * 1024) { toast('El vídeo pasa de 25 MB: grábalo más corto.', 'error'); return; }
      b.diag.videos = b.diag.videos || [];
      b.diag.videos.push(await guardarArchivo(b, f, 'video', 'video'));
      await guardarYa(); repintar();
    },
    resD: async el => {
      const v = el.getAttribute('data-v');
      if (v === 'mant') {
        if (!(await confirmar('Pasar a las pantallas de Mantenimiento (precio cerrado). El diagnóstico tomado se guarda y va en el informe.', 'Hacer mantenimiento'))) return;
        b.diagPrevio = b.diag; b.tipo = 'Mantenimiento'; b.val = { lineas: [], iva: (m.ajustes || {}).iva || 21 };
        nuevoMantenimiento(b, b.ctx || {}, m);
        b.subtipo = 'Puntual';
        const t = (m.tarifas || []).find(x => /mantenimiento/.test(norm(x.desc + ' ' + x.sub)) && (!b.equipo.Modelo || norm(x.desc + ' ' + x.mod).indexOf(norm(b.equipo.Modelo).replace(/comfoair\s*/, '')) >= 0));
        if (t) b.val.lineas.push({ ref: t.ref, desc: t.desc, cant: 1, pvp: t.pvp || 0, cat: 'servicio', emisor: 'Zehnder', dto: 0 });
        await guardarYa(); ir('mant'); return;
      }
      b.diag.resultado = v;
      if (v === 'pendiente' && !b.pres.lineas.length) {
        b.pres.lineas.push(Object.assign(lineaServicio(b, m, 'desplazamiento', 1), { desc: lineaServicio(b, m, 'desplazamiento', 1).desc + ' (2ª visita)' }));
        b.pres.lineas.push(lineaServicio(b, m, 'mano de obra', 1));
      }
      guardar(); repintar();
    },
    presAcepta: el => { b.presAcepta = el.getAttribute('data-v'); guardar(); repintar(); },
    fotoT: async el => {
      const bl = await elegirFotos(false);
      for (const x of bl) b.trabajo.fotos.push({ id: await guardarArchivo(b, x, 'foto', 'trabajo'), etq: el.getAttribute('data-v') });
      await guardarYa(); repintar();
    },
    quitarFotoT: async el => { if (await confirmar('¿Quitar esta foto?', 'Quitar')) { b.trabajo.fotos.splice(+el.getAttribute('data-i'), 1); await guardarYa(); repintar(); } },
    prueba: el => { const k = el.getAttribute('data-k'); const e = b.trabajo.prueba[k]; b.trabajo.prueba[k] = e === 'OK' ? 'KO' : (e === 'KO' ? 'NA' : 'OK'); guardar(); repintar(); },
    firmar: async () => {
      const bl = await pedirFirma('Firma del cliente', b.firmaClienteNombre || b.persona.nombre || '');
      if (bl) { b.firmaCliente = await guardarArchivo(b, bl, 'firma', 'firma_cliente'); await guardarYa(); repintar(); }
    },
    envio: el => { const k = el.getAttribute('data-k'); b.envio[k] = !b.envio[k]; b.envio[k + 'Manual'] = true; guardar(); repintar(); },
    cerrar: async () => {
      if (!(await kv.get('firmaTecnico'))) { toast('Dibuja tu firma en ⚙ Ajustes antes de finalizar.', 'error'); return; }
      cerrarYEnviar(b, x => {
        if (x.tipo === 'Diagnóstico' && !x.diag.resultado) return 'Elige el resultado en el paso 3.';
        if (x.tipo === 'Diagnóstico' && !String(x.diag.texto || '').trim()) return 'Escribe el diagnóstico (paso 2).';
        if (x.tipo === 'Reparación' && !String(x.trabajo.texto || '').trim()) return 'Escribe el trabajo realizado (paso 3).';
        if (x.garantia) { const g = faltaGarantia(x); if (g) return g; }
        return faltaCobro(x, x.garantia);
      });
    }
  });
}

function elegirVideo() {
  return new Promise(ok => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'video/*'; inp.capture = 'environment'; inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = () => { const f = (inp.files || [])[0] || null; inp.remove(); ok(f); };
    inp.click();
  });
}

/** Número de presupuesto del técnico: P-AAAAMMDD-T1-01 (contador del día en el móvil) */
export async function numeroPresupuesto(fecha) {
  const u = (await kv.get('maestros') || {}).tecnico || {};
  const cod = u.codigo || 'T';
  const d = fecha || new Date();
  const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const c = (await kv.get('presSeq')) || {};
  c[ymd] = (c[ymd] || 0) + 1;
  await kv.set('presSeq', c);
  return 'P-' + ymd + '-' + cod + '-' + String(c[ymd]).padStart(2, '0');
}
