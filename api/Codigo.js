// velador · API sobre los dos Sheets. Solo sabe listar y marcar/desmarcar.
// Script Properties requeridas: TOKEN, ID_PELICULAS, ID_LIBROS

const FUENTES = {
  peliculas: { prop: 'ID_PELICULAS', hoja: 'películas', clave: [1, 3] }, // título + año
  libros:    { prop: 'ID_LIBROS',    hoja: 'libros',    clave: [1, 2] }, // título + autor
};
const PRIMERA_FILA = 5;

function doPost(e) {
  let salida;
  try {
    const p = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const token = props.getProperty('TOKEN');
    if (!token || token.length < 32 || p.token !== token) throw new Error('no autorizado');
    if (!Object.prototype.hasOwnProperty.call(FUENTES, p.fuente)) throw new Error('fuente inválida');
    const f = FUENTES[p.fuente];
    const hoja = SpreadsheetApp.openById(props.getProperty(f.prop)).getSheetByName(f.hoja);
    if (!hoja) throw new Error('no encuentro la hoja ' + f.hoja);

    if (p.accion === 'listar') salida = listar(hoja, f);
    else if (p.accion === 'marcar') {
      const lock = LockService.getScriptLock();
      lock.waitLock(10000);
      try {
        salida = marcar(hoja, f, p);
        SpreadsheetApp.flush();
      } finally { lock.releaseLock(); }
    } else throw new Error('acción inválida');
    salida.ok = true;
  } catch (err) {
    salida = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(salida))
    .setMimeType(ContentService.MimeType.JSON);
}

// misma normalización que los onEdit de cada Sheet
function limpio(x, f) {
  const s = String(x).trim().toLowerCase().normalize('NFC');
  return f.hoja === 'películas' ? s.replace(/’/g, "'") : s;
}
function claveDe(fila, f) { return f.clave.map(c => limpio(fila[c], f)).join('|'); }
function esItem(fila) { return typeof fila[0] === 'boolean' && fila[1] !== ''; }
function leer(hoja) {
  const ultima = hoja.getLastRow();
  return ultima < PRIMERA_FILA ? [] : hoja.getRange(PRIMERA_FILA, 1, ultima - PRIMERA_FILA + 1, 5).getValues();
}
function iso(v) { return v instanceof Date ? v.toISOString() : null; }

function listar(hoja, f) {
  const items = new Map(), secciones = []; // secciones: las categorías con sus claves, en el orden de la hoja
  let categoria = '', seccion = null;
  for (const fila of leer(hoja)) {
    if (fila[0] === '' && fila[1] !== '') { categoria = String(fila[1]); seccion = { nombre: categoria, claves: [] }; secciones.push(seccion); continue; }
    if (!esItem(fila)) continue;
    const clave = claveDe(fila, f);
    if (!seccion) { seccion = { nombre: '', claves: [] }; secciones.push(seccion); }
    if (!seccion.claves.includes(clave)) seccion.claves.push(clave);
    if (!items.has(clave)) items.set(clave, {
      clave, titulo: String(fila[1]), autor: String(fila[2]), anio: String(fila[3]),
      visto: false, fecha: null, categorias: [],
    });
    const it = items.get(clave);
    if (fila[0]) { it.visto = true; it.fecha = it.fecha || iso(fila[4]); }
    if (!it.categorias.includes(categoria)) it.categorias.push(categoria);
  }
  return { items: [...items.values()], secciones };
}

// p.fecha ausente: se fecha solo si no estaba visto, con p.momento (cuándo se marcó, quizá sin conexión) o ahora.
// p.fecha null: sin fecha. p.fecha ISO: esa fecha (para deshacer).
function marcar(hoja, f, p) {
  if (typeof p.visto !== 'boolean' || typeof p.clave !== 'string') throw new Error('parámetros inválidos');
  let pedida;
  if (typeof p.fecha === 'string') {
    pedida = new Date(p.fecha);
    if (isNaN(pedida)) throw new Error('fecha inválida');
  }
  let momento = new Date();
  if (p.momento !== undefined) {
    const m = new Date(typeof p.momento === 'string' ? p.momento : NaN);
    if (isNaN(m)) throw new Error('fecha inválida');
    if (m < momento) momento = m; // un reloj adelantado no puede fechar en el futuro
  }
  const filas = [];
  leer(hoja).forEach((fila, i) => {
    if (esItem(fila) && claveDe(fila, f) === p.clave) filas.push({ n: i + PRIMERA_FILA, v: fila });
  });
  if (!filas.length) throw new Error('no encontrado, actualiza la lista');

  const marcadas = filas.filter(x => x.v[0]);
  const conFecha = marcadas.find(x => x.v[4] !== '');
  const antes = { visto: marcadas.length > 0, fecha: conFecha ? iso(conFecha.v[4]) : null };

  let fecha = '';
  if (p.visto) {
    if (conFecha) fecha = conFecha.v[4];
    else if (pedida) fecha = pedida;
    else if (p.fecha === null || antes.visto) fecha = ''; // nunca inventar fecha a algo ya visto
    else fecha = momento;
  }
  hoja.getRangeList(filas.map(x => 'A' + x.n)).setValue(p.visto);
  if (!p.visto) hoja.getRangeList(filas.map(x => 'E' + x.n)).setValue('');
  else if (fecha !== '') {
    const vacias = filas.filter(x => !x.v[0] || x.v[4] === '');
    if (vacias.length) hoja.getRangeList(vacias.map(x => 'E' + x.n)).setValue(fecha);
  }
  return { antes, visto: p.visto, fecha: fecha === '' ? null : iso(fecha), filas: filas.length };
}

// Correr a mano desde el editor: autoriza el script y revisa la configuración. Solo lee.
function probar() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('TOKEN');
  if (!token || token.length < 32) throw new Error('Falta TOKEN en Script Properties (mínimo 32 caracteres)');
  for (const nombre in FUENTES) {
    const f = FUENTES[nombre], id = props.getProperty(f.prop);
    if (!id) throw new Error('Falta ' + f.prop + ' en Script Properties');
    const hoja = SpreadsheetApp.openById(id).getSheetByName(f.hoja);
    if (!hoja) throw new Error('El Sheet de ' + f.prop + ' no tiene la hoja "' + f.hoja + '"');
    const items = listar(hoja, f).items;
    Logger.log(nombre + ': ' + items.length + ' únicos, ' + items.filter(i => i.visto).length + ' marcados');
  }
  Logger.log('todo bien');
}
