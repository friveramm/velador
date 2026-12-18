const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sugerencias, historial } = require('../docs/logica.js');

const it = (clave, visto, fecha = null, extra = {}) => ({ clave, titulo: clave.toUpperCase(), visto, fecha, ...extra });
const f = (a, m, d) => new Date(a, m - 1, d, 12).toISOString();
const claves = r => r.map(x => x.item.clave);

test('sugerencias: parte de la categoría con lo terminado más reciente', () => {
  const items = [
    it('a1', true, f(2026, 12, 1)), it('a2', false),
    it('b1', true, f(2026, 12, 10)), it('b2', true, f(2026, 11, 1)), it('b3', false), it('b4', false),
    it('c1', false),
  ];
  const secciones = [
    { nombre: 'A', claves: ['a1', 'a2'] },
    { nombre: 'B', claves: ['b2', 'b1', 'b3', 'b4'] }, // el último terminado (10 dic) es b1: sigue b3
    { nombre: 'C', claves: ['c1'] },
  ];
  const r = sugerencias(items, secciones);
  assert.deepEqual(claves(r), ['b3', 'b4', 'c1', 'a2']); // tras B sigue C y luego vuelve A
  assert.deepEqual(r[0].seccion, { nombre: 'B', hechos: 2, total: 4 });
});
test('sugerencias: si la categoría más reciente no tiene pendientes, sigue la siguiente en la hoja', () => {
  const items = [
    it('a1', false), it('b1', true, f(2026, 11, 1)), it('c1', true, f(2026, 12, 10)),
    it('d1', false), it('d2', false), it('e1', false),
  ];
  const secciones = [
    { nombre: 'A', claves: ['a1'] }, { nombre: 'B', claves: ['b1'] }, { nombre: 'C', claves: ['c1'] },
    { nombre: 'D', claves: ['d1', 'd2'] }, { nombre: 'E', claves: ['e1'] },
  ];
  assert.deepEqual(claves(sugerencias(items, secciones)), ['d1', 'd2', 'e1', 'a1']);
});
test('sugerencias: sin fechas parte de la primera categoría de la hoja', () => {
  const items = [it('a1', true), it('a2', false), it('b1', false)];
  assert.deepEqual(claves(sugerencias(items, [{ nombre: 'A', claves: ['a1', 'a2'] }, { nombre: 'B', claves: ['b1'] }])), ['a2', 'b1']);
});
test('sugerencias: un título saltado al marcar otro más adelante sigue siendo el siguiente', () => {
  const items = [it('a1', true, f(2026, 12, 1)), it('a2', false), it('a3', true, f(2026, 12, 5)), it('a4', false), it('a5', false)];
  assert.deepEqual(claves(sugerencias(items, [{ nombre: 'A', claves: ['a1', 'a2', 'a3', 'a4', 'a5'] }])), ['a2', 'a4', 'a5']);
});
test('sugerencias: si lo último terminado está al final de la categoría, vuelve a los pendientes del principio', () => {
  const items = [it('a1', false), it('a2', true, f(2026, 12, 1)), it('a3', true, f(2026, 12, 5))];
  assert.deepEqual(claves(sugerencias(items, [{ nombre: 'A', claves: ['a1', 'a2', 'a3'] }])), ['a1']);
});
test('sugerencias: una categoría completa no aparece y un título repetido sale una vez', () => {
  const items = [it('x', true), it('y', false), it('z', false)];
  const secciones = [{ nombre: 'Hecha', claves: ['x'] }, { nombre: 'P', claves: ['y', 'z'] }, { nombre: 'Q', claves: ['z'] }];
  assert.deepEqual(claves(sugerencias(items, secciones)), ['y', 'z']);
});
test('sugerencias: el filtro recorta candidatos sin cambiar el avance de la categoría', () => {
  const items = [it('a1', true), it('a2', false, null, { autor: 'k' }), it('a3', false, null, { autor: 'j' })];
  const r = sugerencias(items, [{ nombre: 'A', claves: ['a1', 'a2', 'a3'] }], i => i.autor === 'j');
  assert.deepEqual(claves(r), ['a3']);
  assert.equal(r[0].seccion.hechos, 1);
});
test('sugerencias: sin secciones ordena los pendientes por título', () => {
  const items = [it('b', false), it('a', false), it('c', true)];
  assert.deepEqual(claves(sugerencias(items, [])), ['a', 'b']);
  assert.equal(sugerencias(items, [])[0].seccion, null);
});

test('historial cuenta por mes y año, ordena los recientes y separa lo que no tiene fecha', () => {
  const ahora = new Date(2026, 11, 18, 12);
  const items = [
    it('a', true, f(2026, 12, 16)), it('b', true, f(2026, 12, 1)), it('c', true, f(2026, 10, 5)),
    it('d', true, f(2025, 12, 20)), it('e', true, f(2025, 12, 1)), it('f', true, null), it('g', false, f(2026, 12, 2)),
  ];
  const h = historial(items, ahora, 3);
  assert.equal(h.esteAnio, 3);
  assert.equal(h.total, 6);
  assert.equal(h.sinFecha, 1);
  assert.equal(h.meses.length, 12);
  assert.deepEqual(h.meses.slice(-3).map(m => [m.etiqueta, m.n]), [['oct', 1], ['nov', 0], ['dic', 2]]);
  assert.equal(h.meses[0].etiqueta, 'ene'); // ene 2026 .. dic 2026 incluye enero
  assert.equal(h.meses[0].anio, 2026);
  assert.equal(h.ultimos12, 3); // d (20 dic 2025) queda fuera de la ventana ene-dic 2026
  assert.deepEqual(h.recientes.map(i => i.clave), ['a', 'b', 'c']);
});
test('historial: el ritmo usa los meses desde el primer terminado, con tope de 12', () => {
  const ahora = new Date(2026, 11, 18, 12);
  const reciente = historial([it('a', true, f(2026, 10, 1)), it('b', true, f(2026, 12, 3))], ahora);
  assert.equal(reciente.ritmo, 2 / 3); // oct, nov, dic
  const vacio = historial([it('a', false)], ahora);
  assert.deepEqual([vacio.ritmo, vacio.esteAnio, vacio.recientes.length], [0, 0, 0]);
});
