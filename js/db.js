/* Base de datos del móvil (IndexedDB). Todo lo que hace el técnico se guarda aquí al instante.
   Almacenes:
   - kv:         ajustes y datos bajados (token, usuario, visitas, maestros, firma del técnico…)
   - borradores: una visita en curso o cerrada por vivienda (clave vivId)
   - archivos:   fotos, firmas, tickets y PDFs (Blob) con su estado de subida
   - cola:       envíos pendientes al servidor, en orden */

const NOMBRE = 'citas-sat-tecnicos';
const VERSION_DB = 1;
let _db = null;

function abrir() {
  if (_db) return Promise.resolve(_db);
  return new Promise((ok, ko) => {
    const r = indexedDB.open(NOMBRE, VERSION_DB);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('borradores')) db.createObjectStore('borradores', { keyPath: 'vivId' });
      if (!db.objectStoreNames.contains('archivos')) {
        const a = db.createObjectStore('archivos', { keyPath: 'id' });
        a.createIndex('uuid', 'uuid');
      }
      if (!db.objectStoreNames.contains('cola')) db.createObjectStore('cola', { keyPath: 'id', autoIncrement: true });
    };
    r.onsuccess = () => { _db = r.result; ok(_db); };
    r.onerror = () => ko(r.error);
  });
}

function tx(almacen, modo, fn) {
  return abrir().then(db => new Promise((ok, ko) => {
    const t = db.transaction(almacen, modo);
    const st = t.objectStore(almacen);
    let res;
    Promise.resolve(fn(st)).then(v => { res = v; });
    t.oncomplete = () => ok(res);
    t.onerror = () => ko(t.error);
    t.onabort = () => ko(t.error || new Error('Transacción cancelada'));
  }));
}

function req(r) {
  return new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
}

export const kv = {
  get: k => tx('kv', 'readonly', st => req(st.get(k))),
  set: (k, v) => tx('kv', 'readwrite', st => req(st.put(v, k))),
  del: k => tx('kv', 'readwrite', st => req(st.delete(k)))
};

export const borradores = {
  get: id => tx('borradores', 'readonly', st => req(st.get(id))),
  put: b => tx('borradores', 'readwrite', st => req(st.put(b))),
  del: id => tx('borradores', 'readwrite', st => req(st.delete(id))),
  todos: () => tx('borradores', 'readonly', st => req(st.getAll()))
};

export const archivos = {
  get: id => tx('archivos', 'readonly', st => req(st.get(id))),
  put: a => tx('archivos', 'readwrite', st => req(st.put(a))),
  del: id => tx('archivos', 'readwrite', st => req(st.delete(id))),
  deVisita: uuid => tx('archivos', 'readonly', st => req(st.index('uuid').getAll(uuid))),
  todos: () => tx('archivos', 'readonly', st => req(st.getAll()))
};

export const cola = {
  add: item => tx('cola', 'readwrite', st => req(st.add(Object.assign({ creado: Date.now(), intentos: 0 }, item)))),
  put: item => tx('cola', 'readwrite', st => req(st.put(item))),
  del: id => tx('cola', 'readwrite', st => req(st.delete(id))),
  todos: () => tx('cola', 'readonly', st => req(st.getAll()))
};

/** Pide al navegador que no borre nunca estos datos aunque falte espacio */
export async function pedirPersistencia() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const ya = await navigator.storage.persisted();
      return ya || await navigator.storage.persist();
    }
  } catch (e) { /* sin soporte */ }
  return false;
}
