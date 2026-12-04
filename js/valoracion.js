/* Valoración reutilizable (Reparar ahora, Reparación, Diagnóstico): líneas de tarifa con descuento,
   bloques Zehnder / Norte, aceptación con firma y cobros (datáfono Zehnder / TPV La Caixa) */
import { guardar, guardarYa, confirmar } from './ui.js';
import { esc, norm, n0, eur, fmtNum } from './util.js';
import { elegirFotos, guardarArchivo, urlArchivo } from './fotos.js';
import { pedirFirma } from './firma.js';
import { categoria, descuentoPara, importeLinea, totales } from './calc.js';
import { buscarTarifa } from './visita_mant.js';

export function asegurarVal(b, m, key) {
  b[key] = b[key] || { lineas: [], iva: (m.ajustes || {}).iva || 21 };
  return b[key];
}

export function lineaDeTarifa(b, m, t, extra) {
  const dto = descuentoPara(b, m);
  const cat = categoria(t);
  const d = cat === 'filtro' ? dto.filtros : (cat === 'pieza' ? dto.piezas : 0);
  return Object.assign({ ref: t.ref, desc: t.desc, cant: 1, pvp: t.pvp === '' ? 0 : t.pvp, manual: t.pvp === '', cat: cat,
    emisor: cat === 'filtro' ? 'Norte' : 'Zehnder', dto: d }, extra || {});
}

/** Busca un servicio en la tarifa (mano de obra / desplazamiento) o crea una línea manual */
export function lineaServicio(b, m, w, cant) {
  const t = (m.tarifas || []).find(x => norm(x.desc + ' ' + x.sub).indexOf(w) >= 0);
  if (t) return lineaDeTarifa(b, m, t, { cant: cant || 1 });
  return { ref: '', desc: w === 'mano de obra' ? 'Mano de obra (h)' : (w === 'desplazamiento' ? 'Desplazamiento' : w), cant: cant || 1, pvp: 0, manual: true, cat: 'servicio', emisor: 'Zehnder', dto: 0 };
}

/** Bloques de la valoración. key: 'val' (lo de hoy) o 'pres' (presupuesto próxima visita) */
export function htmlValoracion(b, m, key, opts) {
  const o = opts || {};
  const V = b[key];
  const dto = descuentoPara(b, m);
  V.dtoTexto = dto.texto;
  const t = totales(V.lineas, V.iva);
  const lineaHtml = (l, i) => {
    const tach = l.quitada ? ' style="text-decoration:line-through;color:#9aa5b1"' : '';
    const fondo = l.orig ? '' : (o.marcarNuevas ? ' style="background:#fff8f0"' : '');
    return '<div class="linea-v"' + fondo + '><div class="a"' + tach + '><span class="d">' + esc(l.desc) + '</span>' +
      (l.quitada ? '<span class="p">' + eur(importeLinea(l)) + '</span><button class="btn-txt" data-acc="v_rest" data-k="' + key + '" data-i="' + i + '">deshacer</button>'
        : '<input inputmode="decimal" data-b="' + key + '.lineas.' + i + '.cant" value="' + esc(l.cant) + '"><span class="p" id="' + key + 'imp' + i + '">' + eur(importeLinea(l)) + '</span>' +
          '<button class="btn-txt" data-acc="v_quitar" data-k="' + key + '" data-i="' + i + '" style="color:#c5221f">✕</button>') + '</div>' +
      (l.quitada ? '' : '<div class="b"><span>' + esc(l.ref || '') + ' · PVP ' + (l.manual ? '<input inputmode="decimal" data-b="' + key + '.lineas.' + i + '.pvp" value="' + esc(l.pvp) + '" style="width:70px">' : eur(l.pvp)) +
        ' · Dto <input inputmode="decimal" data-b="' + key + '.lineas.' + i + '.dto" value="' + esc(l.dto) + '" style="width:44px;text-align:center"> %</span>' +
        (l.cat === 'servicio' ? '<span>Factura: <button class="btn-txt" data-acc="v_emisor" data-k="' + key + '" data-i="' + i + '">' + esc(l.emisor) + ' ▾</button></span>' : '<span>' + esc(l.emisor) + '</span>') + '</div>') + '</div>';
  };
  const bloque = em => {
    const ls = V.lineas.map((l, i) => [l, i]).filter(x => x[0].emisor === em);
    return '<div class="card' + (em === 'Norte' ? ' borde-teal' : '') + '"><h3 style="color:' + (em === 'Norte' ? '#00474f' : '#0b5394') + '">Factura ' +
      (em === 'Norte' ? 'Zehnder Service Norte · filtros' : 'Zehnder') + (o.origen && em === 'Zehnder' ? ' <span class="nota" style="font-weight:400">' + esc(o.origen) + '</span>' : '') + '</h3>' +
      (ls.length ? ls.map(x => lineaHtml(x[0], x[1])).join('') : '<div class="nota">' + (em === 'Norte' ? 'Sin filtros.' : 'Sin líneas.') + '</div>') +
      '<div class="tot"><span>Base · IVA ' + V.iva + '%</span><span id="' + key + 'bi' + em + '">' + eur(t[em].base) + ' · ' + eur(t[em].iva) + '</span></div>' +
      '<div class="tot g"><span>Subtotal</span><span id="' + key + 'st' + em + '">' + eur(t[em].total) + '</span></div></div>';
  };
  return '<div class="aviso verde">Descuento aplicado: <b>' + esc(dto.texto) + '</b></div>' +
    '<input class="txt" data-buscaval="' + key + '" placeholder="Buscar en la tarifa (p. ej. «ventilador q350»)"><div id="res_' + key + '"></div>' +
    '<div class="pills"><button class="pill" data-acc="v_serv" data-k="' + key + '" data-v="mano de obra">+ Mano de obra</button>' +
    '<button class="pill" data-acc="v_serv" data-k="' + key + '" data-v="desplazamiento">+ Desplazamiento</button></div>' +
    bloque('Zehnder') + bloque('Norte') +
    '<div class="tot g" style="padding:0 4px"><span>' + (o.tituloTotal || 'Total cliente') + '</span><span id="' + key + 'tot">' + eur(t.total) + '</span></div>' +
    (o.garantia ? '<div class="aviso morado"><b>En garantía:</b> el cliente no paga nada (0 €). Los importes quedan para reclamar a Zehnder.</div>' : '') +
    (o.avisoCambio ? '<div class="nota av">' + o.avisoCambio + '</div>' : '');
}

export async function htmlAceptacion(b, key, titulo) {
  const V = b[key];
  const t = totales(V.lineas, V.iva);
  const f = V.firma ? await urlArchivo(V.firma) : '';
  return '<div class="card"><h3>' + esc(titulo || 'Aceptación del cliente') + ' · <span id="' + key + 'totA">' + eur(t.total) + '</span></h3>' +
    (f ? '<img class="firma-img" src="' + f + '" data-acc="v_firma" data-k="' + key + '">' : '<div class="firma-vacia" data-acc="v_firma" data-k="' + key + '">Toca para que firme el cliente</div>') + '</div>';
}

/** Cobros por emisor según los totales de b.val (en garantía no se cobra) */
export function htmlCobros(b, garantia) {
  const V = b.val || { lineas: [] };
  const t = totales(V.lineas, V.iva);
  b.cobros = b.cobros || {};
  if (garantia) return '<div class="aviso morado"><b>Cobro:</b> en garantía, 0 € para el cliente.</div>';
  let h = '';
  ['Zehnder', 'Norte'].forEach(em => {
    if (!t[em].total) return;
    const c = b.cobros[em] = b.cobros[em] || {};
    if (!c.importeEditado) c.importe = fmtNum(t[em].total, 2);
    const formas = em === 'Zehnder' ? ['Datáfono Zehnder', 'Ya pagado', 'Transferencia'] : ['TPV La Caixa', 'Ya pagado'];
    h += '<div class="card' + (em === 'Norte' ? ' borde-teal' : '') + '"><h3 style="color:' + (em === 'Norte' ? '#00474f' : '#0b5394') + '">Cobro ' + em +
      ' · <span id="cob' + em + '">' + eur(t[em].total) + '</span> <span class="nota" style="font-weight:400">' + (em === 'Norte' ? 'TPV virtual La Caixa' : 'datáfono Zehnder') + '</span></h3><div class="pills">' +
      formas.map(f => '<button class="pill' + (c.forma === f ? ' act' + (em === 'Norte' ? ' teal' : '') : '') + '" data-acc="v_forma" data-em="' + em + '" data-v="' + esc(f) + '">' + esc(f) + '</button>').join('') + '</div>' +
      '<div class="fila"><label class="campo">Importe cobrado<input inputmode="decimal" data-b="cobros.' + em + '.importe" value="' + esc(c.importe) + '"></label>' +
      '<label class="campo">Nº operación<input inputmode="numeric" data-b="cobros.' + em + '.operacion" value="' + esc(c.operacion || '') + '"></label></div>' +
      '<div class="fotos">' + (c.ticket ? '<span class="foto-caja"><img class="foto" data-arch="' + esc(c.ticket) + '"><button class="foto-x" data-acc="v_quitarTicket" data-em="' + em + '">×</button></span>' : '') +
      '<button class="btn-txt" data-acc="v_ticket" data-em="' + em + '">' + (c.ticket ? 'Repetir foto del ticket' : '+ Foto del ticket') + '</button></div>' +
      '<div class="nota">El ticket va en el email a administración.</div></div>';
  });
  return h || '<div class="nota">Sin importes que cobrar.</div>';
}

export function faltaCobro(b, garantia) {
  if (garantia || !b.val) return '';
  const t = totales(b.val.lineas, b.val.iva);
  const falta = ['Zehnder', 'Norte'].filter(em => t[em].total > 0 && !((b.cobros || {})[em] || {}).forma);
  return falta.length ? 'Falta indicar el cobro de ' + falta.join(' y ') + '.' : '';
}

/** Acciones de valoración, aceptación y cobros */
export function accionesValoracion(b, m, repintar) {
  return {
    v_add: el => { const k = el.getAttribute('data-k'); const tt = (m.tarifas || [])[+el.getAttribute('data-t')]; if (tt) { b[k].lineas.push(lineaDeTarifa(b, m, tt)); b[k].firma = ''; guardar(); repintar(); } },
    v_serv: el => { const k = el.getAttribute('data-k'); b[k].lineas.push(lineaServicio(b, m, el.getAttribute('data-v'))); b[k].firma = ''; guardar(); repintar(); },
    v_quitar: el => {
      const k = el.getAttribute('data-k'), i = +el.getAttribute('data-i');
      const l = b[k].lineas[i];
      if (l.orig) l.quitada = true; else b[k].lineas.splice(i, 1);
      b[k].firma = ''; guardar(); repintar();
    },
    v_rest: el => { const k = el.getAttribute('data-k'); b[k].lineas[+el.getAttribute('data-i')].quitada = false; guardar(); repintar(); },
    v_emisor: el => { const k = el.getAttribute('data-k'); const l = b[k].lineas[+el.getAttribute('data-i')]; l.emisor = l.emisor === 'Zehnder' ? 'Norte' : 'Zehnder'; guardar(); repintar(); },
    v_firma: async el => {
      const k = el.getAttribute('data-k');
      const bl = await pedirFirma('Aceptación · ' + eur(totales(b[k].lineas, b[k].iva).total), (b.persona || {}).nombre || '');
      if (bl) { b[k].firma = await guardarArchivo(b, bl, 'firma', 'aceptacion_' + k); await guardarYa(); repintar(); }
    },
    v_forma: el => { const em = el.getAttribute('data-em'); const c = b.cobros[em] = b.cobros[em] || {}; c.forma = el.getAttribute('data-v'); guardar(); repintar(); },
    v_ticket: async el => {
      const em = el.getAttribute('data-em');
      const bl = await elegirFotos(false);
      if (bl[0]) { b.cobros[em].ticket = await guardarArchivo(b, bl[0], 'ticket', 'ticket_' + em); await guardarYa(); repintar(); }
    },
    v_quitarTicket: async el => { if (await confirmar('¿Quitar la foto del ticket?', 'Quitar')) { b.cobros[el.getAttribute('data-em')].ticket = ''; await guardarYa(); repintar(); } }
  };
}

/** Recalcula importes sin repintar (para no perder el foco). Devuelve true si la ruta era de valoración */
export function alCambiarValoracion(r, b, ruta) {
  const mc = ruta.match(/^cobros\.(\w+)\.importe$/);
  if (mc) { b.cobros[mc[1]].importeEditado = true; return true; }
  const mv = ruta.match(/^(val|pres)\.lineas\./);
  if (!mv) return false;
  const key = mv[1];
  const V = b[key];
  const tt = totales(V.lineas, V.iva);
  V.lineas.forEach((l, i) => { const x = r.querySelector('#' + key + 'imp' + i); if (x) x.textContent = eur(importeLinea(l)); });
  ['Zehnder', 'Norte'].forEach(em => {
    const bi = r.querySelector('#' + key + 'bi' + em); if (bi) bi.textContent = eur(tt[em].base) + ' · ' + eur(tt[em].iva);
    const st = r.querySelector('#' + key + 'st' + em); if (st) st.textContent = eur(tt[em].total);
    if (key === 'val') {
      const cb = r.querySelector('#cob' + em); if (cb) cb.textContent = eur(tt[em].total);
      const c = (b.cobros || {})[em];
      if (c && !c.importeEditado) { c.importe = fmtNum(tt[em].total, 2); const x = r.querySelector('[data-b="cobros.' + em + '.importe"]'); if (x) x.value = c.importe; }
    }
  });
  ['tot', 'totA'].forEach(s => { const x = r.querySelector('#' + key + s); if (x) x.textContent = eur(tt.total); });
  return true;
}

/* Buscador de tarifa de las valoraciones */
document.addEventListener('input', async e => {
  const key = e.target && e.target.getAttribute && e.target.getAttribute('data-buscaval');
  if (!key) return;
  const { maestros } = await import('./visita.js');
  const m = await maestros();
  const q = norm(e.target.value).split(/\s+/).filter(Boolean);
  const box = document.getElementById('res_' + key);
  if (!box) return;
  if (!q.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="res-lista">' + buscarTarifa(m, q).map(x => '<button data-acc="v_add" data-k="' + key + '" data-t="' + x.i + '"><span>' + esc(x.t.desc) +
    ' <span class="nota">' + esc(x.t.ref) + '</span></span><b>' + (x.t.pvp !== '' ? eur(x.t.pvp) : 'sin precio') + '</b></button>').join('') + '</div>';
});
