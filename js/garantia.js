/* Garantía Zehnder: datos obligatorios para cerrar una visita en garantía (Reparación, Diagnóstico, Reparar ahora) */
import { registrar, ir, cabecera, nuevaRaiz, enlazar, visitaAbierta, guardar, guardarYa, confirmar } from './ui.js';
import { esc } from './util.js';
import { elegirFotos, guardarArchivo, pintarImagenes } from './fotos.js';

const FOTOS = [['placa', 'Placa equipo'], ['retirada', 'Pieza retirada'], ['nueva', 'Pieza nueva']];

export function asegurarGarantia(b) {
  b.garantiaDatos = b.garantiaDatos || { ots: (b.ctx || {}).num || '', piezas: [], devolucion: 'Se lleva el técnico', fotos: {} };
  const g = b.garantiaDatos;
  if (!g.piezas.length) {
    ((b.val || {}).lineas || []).filter(l => l.cat === 'pieza' && !l.quitada).forEach(l => g.piezas.push({ ref: l.ref || '', desc: l.desc || '', retirada: '', nueva: '' }));
    if (!g.piezas.length) g.piezas.push({ ref: '', desc: '', retirada: '', nueva: '' });
  }
  return g;
}

export function faltaGarantia(b) {
  const g = b.garantiaDatos;
  if (!g) return 'Faltan los datos de garantía Zehnder.';
  if (!String(g.ots || '').trim()) return 'Garantía: falta el nº de OT / S de Zehnder.';
  if (!g.piezas.some(p => String(p.desc || p.ref).trim())) return 'Garantía: falta la pieza sustituida.';
  const nf = FOTOS.filter(f => !(g.fotos || {})[f[0]]).length;
  if (nf) return 'Garantía: faltan ' + nf + ' foto(s) obligatoria(s).';
  return '';
}

registrar('garantia', async (app, params) => {
  const b = visitaAbierta();
  const g = asegurarGarantia(b);
  const nf = FOTOS.filter(f => g.fotos[f[0]]).length;
  let h = '<div class="nota">La visita está marcada <b style="color:#6a1b9a">En garantía</b>. No se puede cerrar sin rellenar esto.</div>' +
    '<div class="card"><label class="campo">Nº OT / S de Zehnder<input data-b="garantiaDatos.ots" value="' + esc(g.ots) + '"></label></div>' +
    '<div class="card"><h3>Pieza sustituida</h3>';
  g.piezas.forEach((p, i) => {
    h += '<div style="display:flex;flex-direction:column;gap:6px;padding-bottom:8px;border-bottom:1px solid #eef1f4">' +
      '<div class="fila"><label class="campo" style="flex:.6">Referencia<input data-b="garantiaDatos.piezas.' + i + '.ref" value="' + esc(p.ref) + '"></label>' +
      '<label class="campo">Descripción<input data-b="garantiaDatos.piezas.' + i + '.desc" value="' + esc(p.desc) + '"></label></div>' +
      '<div class="fila"><label class="campo">Nº serie pieza retirada<input data-b="garantiaDatos.piezas.' + i + '.retirada" value="' + esc(p.retirada) + '"></label>' +
      '<label class="campo">Nº serie pieza nueva<input data-b="garantiaDatos.piezas.' + i + '.nueva" value="' + esc(p.nueva) + '"></label></div>' +
      (g.piezas.length > 1 ? '<button class="btn-txt" data-acc="quitarP" data-i="' + i + '" style="color:#c5221f">Quitar pieza</button>' : '') + '</div>';
  });
  h += '<button class="btn-txt" data-acc="addP">+ otra pieza</button></div>' +
    '<div class="card"><h3>Devolución de la pieza defectuosa</h3><div class="pills">' +
    ['Se lleva el técnico', 'Queda en obra'].map(x => '<button class="pill' + (g.devolucion === x ? ' act' : '') + '" data-acc="dev" data-v="' + x + '" ' +
      (g.devolucion === x ? 'style="background:#6a1b9a;border-color:#6a1b9a"' : '') + '>' + x + '</button>').join('') + '</div>' +
    '<div class="nota">Queda pendiente de devolver a Zehnder hasta que administración la marque como enviada.</div></div>' +
    '<div class="card"><h3>Fotos obligatorias <span class="' + (nf < 3 ? 'mal' : 'bien') + '">· ' + nf + ' de 3</span></h3><div class="fotos">' +
    FOTOS.map(f => g.fotos[f[0]]
      ? '<span class="foto-caja" style="text-align:center;font-size:10px"><img class="foto" data-arch="' + esc(g.fotos[f[0]]) + '"><br>' + f[1] + '<button class="foto-x" data-acc="quitarF" data-k="' + f[0] + '">×</button></span>'
      : '<button class="foto-falta" style="background:#fff" data-acc="foto" data-k="' + f[0] + '">' + f[1] + '</button>').join('') + '</div></div>' +
    '<div class="aviso morado">Cliente: 0 €. Se envía a administración el informe con los datos de garantía para reclamarlo a Zehnder.</div>';
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Garantía Zehnder · datos obligatorios', { color: 'morado', atras: 'volver' }) + '<div class="cuerpo">' + h + '</div>' +
    '<div class="pie"><button class="btn" style="background:#6a1b9a" data-acc="volver">Hecho</button></div>';
  pintarImagenes(r);
  const repintar = () => ir('garantia', params, true);
  enlazar(r, {
    volver: async () => { await guardarYa(); const v = (params || {}).volver; if (v && v.indexOf(':') > 0) { const [pa, paso] = v.split(':'); b.paso = paso; ir(pa); } else ir(v || 'dia'); },
    addP: () => { g.piezas.push({ ref: '', desc: '', retirada: '', nueva: '' }); guardar(); repintar(); },
    quitarP: el => { g.piezas.splice(+el.getAttribute('data-i'), 1); guardar(); repintar(); },
    dev: el => { g.devolucion = el.getAttribute('data-v'); guardar(); repintar(); },
    foto: async el => {
      const bl = await elegirFotos(false);
      if (bl[0]) { g.fotos[el.getAttribute('data-k')] = await guardarArchivo(b, bl[0], 'foto', 'garantia_' + el.getAttribute('data-k')); await guardarYa(); repintar(); }
    },
    quitarF: async el => { if (await confirmar('¿Quitar esta foto?', 'Quitar')) { delete g.fotos[el.getAttribute('data-k')]; await guardarYa(); repintar(); } }
  });
});
