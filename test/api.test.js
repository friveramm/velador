const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const TOKEN = 'x'.repeat(40);
function montar(hoja, filas) {
  const celdas = filas.map(f => [...f]);
  const sheet = {
    getLastRow: () => 4 + celdas.length,
    getRange: () => ({ getValues: () => celdas.map(f => [...f]) }),
    getRangeList: refs => ({ setValue: v => refs.forEach(r => {
      celdas[+r.slice(1) - 5][r[0] === 'A' ? 0 : 4] = v;
    }) }),
  };
  const ctx = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => k === 'TOKEN' ? TOKEN : 'id' }) },
    SpreadsheetApp: { flush() {}, openById: () => ({ getSheetByName: n => n === hoja ? sheet : null }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: t => ({ t, setMimeType() { return this; } }) },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../api/Codigo.js'), 'utf8'), ctx);
  // las fechas del mock deben ser del mismo realm que el script
  const D = vm.runInContext('Date', ctx);
  celdas.forEach(f => { if (f[4] instanceof Date) f[4] = new D(f[4].getTime()); });
  const llamar = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(
    { token: TOKEN, fuente: hoja === 'libros' ? 'libros' : 'peliculas', ...body }) } }).t);
  return { celdas, llamar };
}
const marcar = (s, clave, visto, extra = {}) => s.llamar({ accion: 'marcar', clave, visto, ...extra });
const pelis = () => montar('películas', [
  ['', 'Terror', '0 de 2', '', ''],
  [false, 'The Shining', 'Stanley Kubrick', 1980, ''],
  [false, 'Don’t Look Now', 'Nicolas Roeg', 1973, ''],
  ['', '', '', '', ''],
  ['', 'Stanley Kubrick', '0 de 2', '', ''],
  [false, 'The Shining', 'Kubrick', 1980, ''],
  [false, 'The Shining', 'Otro', 1997, ''],
]);

test('sin token correcto no entra', () => {
  const s = pelis();
  assert.equal(s.llamar({ accion: 'listar', token: 'malo' }).error, 'no autorizado');
  assert.equal(marcar(s, 'the shining|1980', true, { token: undefined }).ok, false);
  assert.equal(s.celdas[1][0], false);
});
test('listar devuelve las categorías con sus títulos en el orden de la hoja', () => {
  const { secciones } = pelis().llamar({ accion: 'listar' });
  assert.deepEqual(secciones, [
    { nombre: 'Terror', claves: ['the shining|1980', 'don\'t look now|1973'] },
    { nombre: 'Stanley Kubrick', claves: ['the shining|1980', 'the shining|1997'] },
  ]);
});
test('listar agrupa repetidas y junta categorías', () => {
  const { items } = pelis().llamar({ accion: 'listar' });
  assert.equal(items.length, 3);
  assert.deepEqual(items[0].categorias, ['Terror', 'Stanley Kubrick']);
});
test('marcar replica check y fecha en todas las copias, no en el remake', () => {
  const s = pelis();
  assert.equal(marcar(s, 'the shining|1980', true).filas, 2);
  assert.deepEqual([s.celdas[1][0], s.celdas[5][0], s.celdas[6][0]], [true, true, false]);
  assert.ok(s.celdas[1][4] && s.celdas[5][4]);
  assert.equal(s.celdas[6][4], '');
});
test('desmarcar borra check y fecha en todas', () => {
  const s = pelis();
  marcar(s, 'the shining|1980', true);
  marcar(s, 'the shining|1980', false);
  assert.deepEqual([s.celdas[1][0], s.celdas[1][4], s.celdas[5][0], s.celdas[5][4]], [false, '', false, '']);
});
test('apóstrofe curvo', () => {
  const s = pelis();
  assert.equal(marcar(s, "don't look now|1973", true).filas, 1);
});
test('algo ya visto sin fecha no recibe la de hoy', () => {
  const s = montar('películas', [[true, 'M', 'Lang', 1931, '']]);
  marcar(s, 'm|1931', true);
  assert.equal(s.celdas[0][4], '');
});
test('deshacer un desmarcado sin fecha la deja sin fecha', () => {
  const s = montar('películas', [[true, 'M', 'Lang', 1931, '']]);
  const r = marcar(s, 'm|1931', false);
  marcar(s, 'm|1931', r.antes.visto, { fecha: r.antes.fecha });
  assert.deepEqual([s.celdas[0][0], s.celdas[0][4]], [true, '']);
});
test('deshacer un desmarcado con fecha recupera la original', () => {
  const s = montar('películas', [[true, 'M', 'Lang', 1931, new Date('2025-03-04T12:00:00Z')]]);
  const r = marcar(s, 'm|1931', false);
  marcar(s, 'm|1931', r.antes.visto, { fecha: r.antes.fecha });
  assert.equal(s.celdas[0][4].toISOString(), '2025-03-04T12:00:00.000Z');
});
test('una copia nueva hereda la fecha existente', () => {
  const vieja = new Date('2025-03-04T12:00:00Z');
  const s = montar('películas', [[true, 'M', 'Lang', 1931, vieja], [false, 'M', 'Lang', 1931, '']]);
  marcar(s, 'm|1931', true);
  assert.equal(s.celdas[1][4].toISOString(), vieja.toISOString());
});
test('libros: la clave es título + autor', () => {
  const s = montar('libros', [
    [false, 'Poemas', 'Safo', '', ''], [false, 'Poemas', 'Catulo', '', ''],
  ]);
  assert.equal(marcar(s, 'poemas|safo', true).filas, 1);
  assert.equal(s.celdas[1][0], false);
});
test('clave inexistente o parámetros malos no escriben nada', () => {
  const s = pelis(), antes = JSON.stringify(s.celdas);
  assert.equal(marcar(s, 'no existe|2000', true).ok, false);
  assert.equal(marcar(s, 'the shining|1980', 'si').ok, false);
  assert.equal(marcar(s, 'the shining|1980', true, { fecha: 'ayer' }).ok, false);
  assert.equal(s.llamar({ accion: 'borrar' }).ok, false);
  assert.equal(s.llamar({ accion: 'listar', fuente: '__proto__' }).ok, false);
  assert.equal(JSON.stringify(s.celdas), antes);
});

test('marcado sin conexión: usa el momento en que se marcó', () => {
  const s = pelis();
  marcar(s, 'the shining|1980', true, { momento: '2026-01-10T15:00:00.000Z' });
  assert.equal(s.celdas[1][4].toISOString(), '2026-01-10T15:00:00.000Z');
  assert.equal(s.celdas[5][4].toISOString(), '2026-01-10T15:00:00.000Z');
});
test('momento no le inventa fecha a algo que ya estaba visto sin fecha', () => {
  const s = montar('películas', [[true, 'M', 'Lang', 1931, '']]);
  marcar(s, 'm|1931', true, { momento: '2026-01-10T15:00:00.000Z' });
  assert.equal(s.celdas[0][4], '');
});
test('reintentar el mismo envío no cambia la fecha', () => {
  const s = pelis(), p = { momento: '2026-01-10T15:00:00.000Z' };
  marcar(s, 'the shining|1980', true, p);
  const antes = JSON.stringify(s.celdas);
  marcar(s, 'the shining|1980', true, p);
  assert.equal(JSON.stringify(s.celdas), antes);
});
test('un momento futuro se acota a ahora', () => {
  const s = pelis();
  marcar(s, 'the shining|1980', true, { momento: '2999-01-01T00:00:00.000Z' });
  assert.ok(s.celdas[1][4] <= new Date());
});
test('un momento inválido no escribe nada', () => {
  const s = pelis(), antes = JSON.stringify(s.celdas);
  assert.equal(marcar(s, 'the shining|1980', true, { momento: 'ayer' }).ok, false);
  assert.equal(marcar(s, 'the shining|1980', true, { momento: 5 }).ok, false);
  assert.equal(JSON.stringify(s.celdas), antes);
});
