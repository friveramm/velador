const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cantidad, crearCopo, ajustar, empujar, avanzar } = require('../docs/nieve.js');

const fijo = v => () => v;

test('cantidad crece con el área y se limita a 50', () => {
  assert.equal(cantidad(390, 844), 8);
  assert.equal(cantidad(1920, 1080), 50);
  assert.equal(cantidad(0, 0), 0);
});

test('crearCopo queda dentro de la ventana y con radio y velocidad en rango', () => {
  const c = crearCopo(400, 800, fijo(0.5));
  assert.equal(c.x, 200); assert.equal(c.y, 400);
  assert.ok(c.r >= 0.6 && c.r <= 2.6 && c.v >= 0.15 && c.v <= 0.45);
});

test('ajustar conserva los copos existentes al cambiar de tamaño', () => {
  const copos = ajustar([], 1920, 1080, fijo(0.1));
  const primero = copos[0];
  assert.equal(copos.length, 50);
  ajustar(copos, 390, 844, fijo(0.1));
  assert.equal(copos.length, 8);
  assert.equal(copos[0], primero);
  ajustar(copos, 1920, 1080, fijo(0.1));
  assert.equal(copos.length, 50);
});

test('avanzar cae, y al pasar el borde inferior reaparece arriba sin velocidad', () => {
  const c = { x: 10, y: 100, vx: 0, vy: 0, r: 2, v: 0.3, fase: 0 };
  avanzar(c, 400, 800, fijo(0.5));
  assert.ok(c.y > 100 && c.y < 101);
  Object.assign(c, { y: 803, vx: 3, vy: 3 });
  avanzar(c, 400, 800, fijo(0.5));
  assert.equal(c.y, -2); assert.equal(c.x, 200); assert.equal(c.vx, 0); assert.equal(c.vy, 0);
});

test('avanzar da la vuelta por los lados', () => {
  const c = { x: -5, y: 10, vx: 0, vy: 0, r: 2, v: 0.3, fase: 0 };
  avanzar(c, 400, 800, fijo(0.5));
  assert.equal(c.x, 402);
});

test('empujar mueve los copos cercanos y no los lejanos', () => {
  const p = { x: 100, y: 100, vx: 10, vy: 0 };
  const cerca = { x: 120, y: 100, vx: 0, vy: 0 }, lejos = { x: 500, y: 500, vx: 0, vy: 0 };
  empujar(cerca, p); empujar(lejos, p);
  assert.ok(cerca.vx > 0);
  assert.equal(lejos.vx, 0); assert.equal(lejos.vy, 0);
});

test('empujar sin puntero (NaN) no altera los copos y limita la velocidad', () => {
  const c = { x: 5, y: 5, vx: 0, vy: 0 };
  empujar(c, { x: NaN, y: NaN, vx: 0, vy: 0 });
  assert.deepEqual([c.vx, c.vy], [0, 0]);
  const rapido = { x: 0, y: 0, vx: 100, vy: 0 };
  empujar(rapido, { x: 0, y: 0, vx: 0, vy: 0 });
  assert.ok(Math.hypot(rapido.vx, rapido.vy) <= 12 + 1e-9);
});
