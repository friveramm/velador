const { test } = require('node:test');
const assert = require('node:assert/strict');
const { esperar, trayecto } = require('../docs/bichos.js');

test('el primer cruce sale a los 10 s y los siguientes cada 40 min', () => {
  assert.equal(esperar(true), 10000);
  assert.equal(esperar(false), 40 * 60 * 1000);
});

test('trayecto va de borde a borde en ambas direcciones con duración proporcional', () => {
  assert.deepEqual(trayecto(400, 64, 100, true), { desde: -64, hasta: 400, duracion: 4640 });
  assert.deepEqual(trayecto(400, 64, 100, false), { desde: 400, hasta: -64, duracion: 4640 });
});
