const { test } = require('node:test');
const assert = require('node:assert/strict');
const { esperar, trayecto } = require('../docs/bichos.js');

test('el primer cruce sale pronto y los siguientes quedan entre el mínimo y el máximo', () => {
  assert.equal(esperar(() => 0.5, true), 15000);
  assert.equal(esperar(() => 0), 45000);
  assert.equal(esperar(() => 1), 150000);
  for (const a of [0.1, 0.5, 0.9]) {
    const e = esperar(() => a);
    assert.ok(e >= 45000 && e <= 150000);
  }
});

test('trayecto va de borde a borde en ambas direcciones con duración proporcional', () => {
  assert.deepEqual(trayecto(400, 64, 100, true), { desde: -64, hasta: 400, duracion: 4640 });
  assert.deepEqual(trayecto(400, 64, 100, false), { desde: 400, hasta: -64, duracion: 4640 });
});
