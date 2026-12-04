/* Asistencia: A1 Tipo y datos · A2 Parte de trabajo · A3 Cierre (documento interno para administración) */
import { registrar, ir, cabecera, nuevaRaiz, enlazar, visitaAbierta, guardar, guardarYa, confirmar, cerrarVisita } from './ui.js';
import { kv } from './db.js';
import { esc, norm, toast, hhmm } from './util.js';
import { elegirFotos, guardarArchivo, pintarImagenes, urlArchivo } from './fotos.js';
import { pedirFirma } from './firma.js';
import { maestros, cerrarYEnviar } from './visita.js';
import { htmlValoracion, accionesValoracion, alCambiarValoracion, lineaDeTarifa } from './valoracion.js';

const TIPOS = [
  ['obra', 'A instalador en obra', 'Dudas de instalación, conexionado… Precio fijo de tarifa (desplazamiento + hasta 3 h).'],
  ['telefonica', 'Telefónica', '1 hora. Precio fijo de tarifa. Sin desplazamiento.'],
  ['am', 'A area manager', 'Visita de apoyo comercial. Sin cargo al cliente: se apuntan horas y km.']
];
const TEMAS_DEF = ['Trazado de conductos', 'Conexionado eléctrico', 'Desagüe / sifón', 'Control / ComfoSense', 'Rejillas / bocas', 'Otro'];
const PASOS = [['tipo', 'Tipo'], ['parte', 'Parte'], ['cierre', 'Cierre']];

export function nuevaAsistencia(b, v, m) {
  const sol = v.solicitante || {};
  b.paso = 'tipo';
  b.asis = { tipo: '', solicitante: sol.nombre || '', contacto: [(b.persona || {}).nombre, (b.persona || {}).telefono].filter(Boolean).join(' · '),
    ots: v.num || '', temas: [], descripcion: '', fotos: [], llegada: hhmm(new Date()), salida: '', km: '', obsInternas: '', firmaNombre: '' };
  b.val = { lineas: [], iva: (m.ajustes || {}).iva || 21 };
  b.envio = { whatsapp: false, email: false };
}

function horas(a, b) {
  const p = s => { const x = String(s || '').match(/^(\d{1,2}):(\d{2})/); return x ? +x[1] * 60 + +x[2] : NaN; };
  const d = p(b) - p(a);
  return isNaN(d) || d <= 0 ? NaN : Math.round(d / 60 * 100) / 100;
}

/** Línea de precio fijo de la tarifa para el tipo de asistencia (si existe en la tarifa) */
function lineaPrecioFijo(b, m) {
  const t = b.asis.tipo;
  if (t === 'am') return null;
  const quiere = t === 'telefonica' ? /telef|llamada/ : /instalador|obra|asistencia/;
  const tt = (m.tarifas || []).find(x => /asistencia/.test(norm(x.desc + ' ' + x.sub)) && quiere.test(norm(x.desc + ' ' + x.sub)));
  if (tt) return Object.assign(lineaDeTarifa(b, m, tt), { cat: 'servicio', emisor: 'Zehnder', dto: 0 });
  return { ref: '', desc: t === 'telefonica' ? 'Asistencia técnica telefónica (1 h)' : 'Asistencia técnica a instalador en obra (desplazamiento + hasta 3 h)',
    cant: 1, pvp: 0, manual: true, cat: 'servicio', emisor: 'Zehnder', dto: 0 };
}

registrar('asis', async (app) => {
  const b = visitaAbierta();
  const m = await maestros();
  const a = b.asis;
  if (!PASOS.some(p => p[0] === b.paso)) b.paso = 'tipo';
  const i = PASOS.findIndex(p => p[0] === b.paso);
  let h = '';
  if (b.paso === 'tipo') {
    h += '<div style="font-weight:700">Tipo de asistencia</div>' + TIPOS.map(t => '<button class="card" data-acc="tipo" data-v="' + t[0] + '" style="text-align:left;border:0;' +
      (a.tipo === t[0] ? 'background:#0b5394;color:#fff' : '') + '"><b>' + t[1] + '</b><span style="font-size:12px;' + (a.tipo === t[0] ? 'color:#dbe7f5' : 'color:#52606d') + '">' + t[2] + '</span></button>').join('');
    h += '<div class="card"><h3>Datos</h3>' +
      '<label class="campo">' + (a.tipo === 'am' ? 'Area manager / motivo comercial' : 'Solicitante (instalador)') + '<input data-b="asis.solicitante" value="' + esc(a.solicitante) + '"></label>' +
      '<label class="campo">Persona de contacto · teléfono<input data-b="asis.contacto" value="' + esc(a.contacto) + '"></label>' +
      '<label class="campo">Nº OT / S de Zehnder<input data-b="asis.ots" value="' + esc(a.ots) + '"></label><div class="nota">Todo editable; se rellena desde la cita.</div></div>';
  }
  if (b.paso === 'parte') {
    const temas = (m.temasAsistencia && m.temasAsistencia.length) ? m.temasAsistencia : TEMAS_DEF;
    const hh = horas(a.llegada, a.salida);
    h += '<div class="card"><h3>Temas tratados</h3><div class="pills" style="gap:5px">' + temas.map(t => '<button class="chip' + (a.temas.indexOf(t) >= 0 ? ' act' : '') + '" data-acc="tema" data-v="' + esc(t) + '">' + esc(t) + '</button>').join('') +
      '</div><div class="nota">Lista editable en el Sheet (hoja «Temas asistencia»).</div></div>' +
      '<div class="card"><h3>Descripción</h3><textarea class="txt" data-b="asis.descripcion" style="min-height:120px" placeholder="Qué se ha revisado y explicado (escribe o dicta)…">' + esc(a.descripcion) + '</textarea>' +
      '<div class="fotos">' + a.fotos.map(id => '<span class="foto-caja"><img class="foto" data-arch="' + esc(id) + '"><button class="foto-x" data-acc="quitarFoto" data-id="' + esc(id) + '">×</button></span>').join('') +
      '<button class="btn-txt" data-acc="foto">+ foto</button></div></div>' +
      '<div class="card"><h3>Tiempo</h3><div class="fila"><label class="campo">' + (a.tipo === 'telefonica' ? 'Inicio' : 'Llegada') + '<input type="time" data-b="asis.llegada" value="' + esc(a.llegada) + '"></label>' +
      '<label class="campo">' + (a.tipo === 'telefonica' ? 'Fin' : 'Salida') + '<input type="time" data-b="asis.salida" value="' + esc(a.salida) + '"></label>' +
      '<label class="campo">Horas<input value="' + (isNaN(hh) ? '' : String(hh).replace('.', ',')) + '" disabled id="horasA"></label></div>' +
      (a.tipo === 'am' ? '<label class="campo">Km recorridos<input inputmode="numeric" data-b="asis.km" value="' + esc(a.km) + '"></label>' : '') +
      '<div class="nota ' + (!isNaN(hh) && hh > (a.tipo === 'telefonica' ? 1 : 3) && a.tipo !== 'am' ? 'ko' : '') + '" id="avisoH">' +
      (a.tipo === 'telefonica' ? '1 hora incluida en el precio fijo.' : (a.tipo === 'am' ? 'Sin cargo: se registran horas y km.' : 'Máx. 3 h incluidas en el precio fijo; si se pasa, avisa a administración.')) + '</div></div>';
  }
  if (b.paso === 'cierre') {
    if (a.tipo === 'am') {
      h += '<div class="aviso azul">Asistencia a area manager: <b>sin cargo</b>. Se registran ' + (isNaN(horas(a.llegada, a.salida)) ? '—' : String(horas(a.llegada, a.salida)).replace('.', ',')) + ' h y ' + (a.km || '—') + ' km.</div>';
    } else {
      h += '<h3 style="margin:0">Importe (precio fijo de tarifa)</h3>' + htmlValoracion(b, m, 'val', { tituloTotal: 'Total' });
    }
    h += '<div class="card"><h3>Observaciones internas</h3><textarea class="txt" data-b="asis.obsInternas">' + esc(a.obsInternas) + '</textarea></div>';
    const f = b.firmaCliente ? await urlArchivo(b.firmaCliente) : '';
    h += '<div class="card"><h3>Firma de quien recibe <span class="nota" style="font-weight:400">(opcional)</span></h3>' +
      (f ? '<img class="firma-img" src="' + f + '" data-acc="firmar">' : '<div class="firma-vacia" data-acc="firmar">Toca para firmar</div>') +
      '<input class="txt" data-b="firmaClienteNombre" value="' + esc(b.firmaClienteNombre || '') + '" placeholder="Nombre de quien firma"></div>' +
      '<div class="card"><h3>Enviar</h3><span class="chip act" style="background:#e3ecf6;color:#0b5394;border-color:#e3ecf6;align-self:flex-start">✓ Parte de asistencia → administración</span>' +
      '<div class="nota">Documento interno: no se envía al cliente ni al instalador.</div></div>';
  }
  const pie = '<div class="pie">' + (i > 0 ? '<button class="btn sec" data-acc="ant" style="flex:.6">Atrás</button>' : '') +
    (i === PASOS.length - 1 ? '<button class="btn" data-acc="cerrar">Finalizar y enviar</button>' : '<button class="btn" data-acc="sig">Siguiente</button>') + '</div>';
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Asistencia · ' + (a.solicitante || (b.persona || {}).nombre || ''), { atras: 'volver', pasos: PASOS.map((p, k) => (k + 1) + ' ' + p[1]), paso: i }) +
    '<div class="cuerpo">' + h + '</div>' + pie;
  pintarImagenes(r);
  const repintar = () => ir('asis', {}, true);
  const irPaso = id => { b.paso = id; guardar(); ir('asis'); };
  enlazar(r, Object.assign(accionesValoracion(b, m, repintar), {
    volver: async () => { await guardarYa(); cerrarVisita(); ir('dia'); },
    paso: el => irPaso(PASOS[+el.getAttribute('data-i')][0]),
    sig: () => {
      if (b.paso === 'tipo' && !a.tipo) { toast('Elige el tipo de asistencia.', 'error'); return; }
      if (b.paso === 'parte' && !a.salida) a.salida = hhmm(new Date());
      irPaso(PASOS[Math.min(PASOS.length - 1, i + 1)][0]);
    },
    ant: () => irPaso(PASOS[Math.max(0, i - 1)][0]),
    tipo: el => {
      a.tipo = el.getAttribute('data-v');
      b.val.lineas = [];
      const l = lineaPrecioFijo(b, m);
      if (l) b.val.lineas.push(l);
      guardar(); repintar();
    },
    tema: el => { const t = el.getAttribute('data-v'); const k = a.temas.indexOf(t); if (k >= 0) a.temas.splice(k, 1); else a.temas.push(t); guardar(); repintar(); },
    foto: async () => { const bl = await elegirFotos(true); for (const x of bl) a.fotos.push(await guardarArchivo(b, x, 'foto', 'asistencia')); await guardarYa(); repintar(); },
    quitarFoto: async el => { if (await confirmar('¿Quitar esta foto?', 'Quitar')) { a.fotos = a.fotos.filter(x => x !== el.getAttribute('data-id')); await guardarYa(); repintar(); } },
    firmar: async () => {
      const bl = await pedirFirma('Firma de quien recibe', b.firmaClienteNombre || '');
      if (bl) { b.firmaCliente = await guardarArchivo(b, bl, 'firma', 'firma_recibe'); await guardarYa(); repintar(); }
    },
    cerrar: async () => {
      if (!(await kv.get('firmaTecnico'))) { toast('Dibuja tu firma en ⚙ Ajustes antes de enviar.', 'error'); return; }
      if (!a.salida) a.salida = hhmm(new Date());
      cerrarYEnviar(b, x => (String(x.asis.descripcion || '').trim() ? '' : 'Escribe la descripción (paso 2).'), { sinFirmaCliente: true });
    }
  }), (ruta) => {
    if (/^asis\.(llegada|salida)$/.test(ruta)) {
      const hh = horas(a.llegada, a.salida);
      const x = r.querySelector('#horasA'); if (x) x.value = isNaN(hh) ? '' : String(hh).replace('.', ',');
      const av = r.querySelector('#avisoH'); if (av) av.classList.toggle('ko', !isNaN(hh) && a.tipo !== 'am' && hh > (a.tipo === 'telefonica' ? 1 : 3));
      return;
    }
    alCambiarValoracion(r, b, ruta);
  });
});
