// Bichos que cruzan la pantalla por abajo de vez en cuando: una cinta VHS (películas) o un libro (libros).
// El movimiento lo hace el navegador con una sola animación (Web Animations), sin trabajo por fotograma.
(function (raiz) {
  const ESPERA = { primero: 15000, min: 45000, max: 150000 }, VELOCIDAD = 110, ANCHO = 64;

  // Espera hasta el próximo cruce: aleatoria entre min y max, sesgada hacia valores cortos.
  const esperar = (azar, primero = false) =>
    primero ? ESPERA.primero : ESPERA.min + (ESPERA.max - ESPERA.min) * azar() ** (1 / 1.3);

  // Posición inicial y final (en px) y duración (en ms) de un cruce a velocidad constante.
  const trayecto = (ancho, bicho, velocidad, derecha) => ({
    desde: derecha ? -bicho : ancho,
    hasta: derecha ? ancho : -bicho,
    duracion: (ancho + bicho) / velocidad * 1000,
  });

  const api = { esperar, trayecto };
  if (typeof module !== 'undefined') { module.exports = api; return; }

  // Las patas nacen en la cadera, dentro del cuerpo, y se dibujan antes para que no se despeguen cuando este salta.
  const patas = '<path class="pata" d="M23 27v16h5"/><path class="pata" d="M41 27v16h5"/>';
  const cara = (y, ojo) => `<g class="ojos"><circle class="${ojo}" cx="26" cy="${y}" r="2.3"/><circle class="${ojo}" cx="38" cy="${y}" r="2.3"/></g><path class="boca ${ojo}" d="M29.5 ${y + 4.5}q2.5 2.5 5 0"/>`;
  const DIBUJOS = {
    peliculas: `<svg viewBox="0 0 64 48" aria-hidden="true">${patas}<g class="cuerpo"><rect class="relleno" x="6" y="5" width="52" height="31" rx="3.5"/><rect class="claro" x="11" y="9" width="42" height="14" rx="2"/>${cara(14, 'tinta')}<circle class="claro" cx="21" cy="29.5" r="3.6"/><circle class="claro" cx="43" cy="29.5" r="3.6"/><rect class="claro" x="27" y="27" width="10" height="5" rx="1.2"/></g></svg>`,
    libros: `<svg viewBox="0 0 64 48" aria-hidden="true">${patas}<g class="cuerpo"><rect class="pagina" x="14" y="7" width="42" height="31" rx="2"/><path class="hoja" d="M53 12v22M55.5 11v24M17 36.5h34"/><rect class="relleno" x="9" y="3" width="42" height="32" rx="3"/><rect x="9" y="3" width="7" height="32" rx="3" fill="#000" opacity=".22"/><path class="relleno" d="M42 35v8l3-2.5 3 2.5v-8z"/><rect class="claro" x="22" y="7" width="22" height="3" rx="1.5"/>${cara(21, 'claro')}</g></svg>`,
  };

  const reducido = matchMedia('(prefers-reduced-motion: reduce)');
  let reloj = 0, actual = null, primero = true;

  function programar() {
    clearTimeout(reloj);
    if (reducido.matches) return;
    reloj = setTimeout(cruzar, esperar(Math.random, primero));
    primero = false;
  }

  function cruzar() {
    if (document.hidden) { programar(); return; }
    const derecha = Math.random() < 0.5, t = trayecto(innerWidth, ANCHO, VELOCIDAD, derecha);
    const el = document.createElement('div');
    el.className = 'bicho';
    el.innerHTML = DIBUJOS[document.body.dataset.fuente] || DIBUJOS.peliculas;
    if (!derecha) el.firstElementChild.style.transform = 'scaleX(-1)';
    el.style.transform = `translateX(${t.desde}px)`;
    document.body.append(el);
    const mov = el.animate([{ transform: `translateX(${t.desde}px)` }, { transform: `translateX(${t.hasta}px)` }],
      { duration: t.duracion, easing: 'linear', fill: 'forwards' });
    actual = el;
    mov.onfinish = () => { el.remove(); actual = null; programar(); };
  }

  reducido.addEventListener('change', () => {
    clearTimeout(reloj);
    if (reducido.matches && actual) { actual.remove(); actual = null; }
    else if (!actual) programar();
  });
  programar();
})(globalThis);
