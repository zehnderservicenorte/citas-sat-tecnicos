/* Firma en pantalla: devuelve un PNG (Blob) o null si se cancela */
import { esc } from './util.js';

export function pedirFirma(titulo, subtitulo) {
  return new Promise(ok => {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = '<div class="modal-caja">' +
      '<b>' + esc(titulo || 'Firma') + '</b>' + (subtitulo ? '<div class="nota">' + esc(subtitulo) + '</div>' : '') +
      '<canvas class="lienzo"></canvas>' +
      '<div class="fila"><button class="btn sec" data-f="borrar">Borrar</button><button class="btn sec" data-f="cancelar">Cancelar</button>' +
      '<button class="btn" data-f="ok">Guardar firma</button></div></div>';
    document.body.appendChild(m);
    const cv = m.querySelector('canvas');
    const r = window.devicePixelRatio || 1;
    const ajustar = () => {
      const bb = cv.getBoundingClientRect();
      cv.width = Math.round(bb.width * r); cv.height = Math.round(bb.height * r);
      const c = cv.getContext('2d');
      c.scale(r, r); c.lineWidth = 2.4; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#1f2933';
    };
    ajustar();
    const ctx = cv.getContext('2d');
    let pintando = false, hay = false, ult = null;
    const pos = e => { const bb = cv.getBoundingClientRect(); return { x: e.clientX - bb.left, y: e.clientY - bb.top }; };
    cv.addEventListener('pointerdown', e => { pintando = true; ult = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
    cv.addEventListener('pointermove', e => {
      if (!pintando) return;
      const p = pos(e);
      ctx.beginPath(); ctx.moveTo(ult.x, ult.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      ult = p; hay = true; e.preventDefault();
    });
    const fin = () => { pintando = false; };
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
    const cerrar = v => { m.remove(); ok(v); };
    m.addEventListener('click', e => {
      const f = e.target.getAttribute && e.target.getAttribute('data-f');
      if (f === 'borrar') { ctx.clearRect(0, 0, cv.width, cv.height); hay = false; }
      if (f === 'cancelar') cerrar(null);
      if (f === 'ok') {
        if (!hay) { cerrar(null); return; }
        cv.toBlob(b => cerrar(b), 'image/png');
      }
    });
  });
}
