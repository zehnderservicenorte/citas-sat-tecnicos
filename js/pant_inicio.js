/* Primera vez: enlace del servidor e inicio de sesión del técnico */
import { registrar, ir, cabecera, nuevaRaiz } from './ui.js';
import { guardarUrlApi, urlApi, llamar, guardarToken } from './api.js';
import { kv } from './db.js';
import { bajar } from './sync.js';
import { esc, toast } from './util.js';

registrar('config', async (app) => {
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Configurar la app') +
    '<div class="cuerpo"><div class="card"><h3>Enlace del servidor</h3>' +
    '<div class="nota">Pega el enlace de la WebApp de Citas SAT (termina en <b>/exec</b>). Solo se hace una vez en cada móvil.</div>' +
    '<input class="txt" id="url" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(await urlApi()) + '">' +
    '<button class="btn" id="ok">Guardar</button></div></div>';
  r.querySelector('#ok').onclick = async () => {
    const u = r.querySelector('#url').value.trim();
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(u)) { toast('El enlace debe empezar por https://script.google.com y terminar en /exec', 'error'); return; }
    await guardarUrlApi(u);
    ir('login');
  };
});

registrar('login', async (app) => {
  const r = nuevaRaiz(app);
  r.innerHTML = cabecera('Entrar') + '<div class="cuerpo"><div class="card" id="caja"><div class="nota">Cargando técnicos…</div></div></div>';
  const caja = r.querySelector('#caja');
  if (!navigator.onLine) {
    caja.innerHTML = '<div class="aviso naranja">Para entrar la primera vez hace falta cobertura. Después, la app funciona sin ella.</div>' +
      '<button class="btn" id="re">Reintentar</button>';
    caja.querySelector('#re').onclick = () => ir('login');
    return;
  }
  let lista = [];
  try {
    const d = await llamar('usuarios', {});
    lista = (d.usuarios || []).filter(u => u.rol === 'TECNICO' || u.rol === 'AMBOS');
  } catch (e) {
    caja.innerHTML = '<div class="aviso rojo">' + esc(e.message) + '</div><button class="btn sec" id="cfg">Cambiar enlace del servidor</button>' +
      '<button class="btn" id="re">Reintentar</button>';
    caja.querySelector('#re').onclick = () => ir('login');
    caja.querySelector('#cfg').onclick = () => ir('config');
    return;
  }
  caja.innerHTML = '<h3>¿Quién eres?</h3><select class="txt" id="u">' + lista.map(u => '<option value="' + esc(u.email) + '">' + esc(u.nombre) + '</option>').join('') +
    '</select><input class="txt" id="p" type="password" placeholder="Contraseña" autocomplete="current-password">' +
    '<button class="btn" id="ok">Entrar</button><div class="nota">La sesión dura semanas en este móvil, aunque no haya cobertura.</div>';
  const entrar = async () => {
    const b = caja.querySelector('#ok');
    b.disabled = true; b.textContent = 'Entrando…';
    try {
      const d = await llamar('login', { email: caja.querySelector('#u').value, clave: caja.querySelector('#p').value });
      await guardarToken(d.token);
      await kv.set('usuario', d.usuario);
      toast('Bajando tus citas y listas…');
      await bajar(true);
      ir('dia');
    } catch (e) {
      toast(e.message, 'error');
      b.disabled = false; b.textContent = 'Entrar';
    }
  };
  caja.querySelector('#ok').onclick = entrar;
  caja.querySelector('#p').addEventListener('keydown', e => { if (e.key === 'Enter') entrar(); });
});
