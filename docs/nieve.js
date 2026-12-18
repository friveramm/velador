// Copos de nieve de fondo: un solo canvas, coste O(n) por fotograma con n ≤ 50, sin asignaciones en el bucle.
(function (raiz) {
  const MAX = 50, RADIO = [0.6, 2.6], VELOCIDAD = [0.15, 0.45], ALCANCE = 150, TOPE = 12;
  const entre = ([a, b], azar) => a + azar() * (b - a);

  // Cantidad de copos según el área de la ventana: pocos en pantallas pequeñas.
  const cantidad = (ancho, alto) => Math.min(MAX, Math.round(ancho * alto / 40000));

  const crearCopo = (ancho, alto, azar) => ({
    x: azar() * ancho, y: azar() * alto, vx: 0, vy: 0,
    r: entre(RADIO, azar), v: entre(VELOCIDAD, azar), fase: azar() * Math.PI * 2,
  });

  // Ajusta la lista a n copos conservando los existentes, para que un cambio de tamaño no los reinicie.
  function ajustar(copos, ancho, alto, azar) {
    const n = cantidad(ancho, alto);
    copos.length = Math.min(copos.length, n);
    while (copos.length < n) copos.push(crearCopo(ancho, alto, azar));
    return copos;
  }

  // El puntero arrastra los copos cercanos según su velocidad y los frena después (rozamiento).
  function empujar(c, p) {
    const rapidez = Math.hypot(p.vx, p.vy), dx = c.x - p.x, dy = c.y - p.y, dist = Math.hypot(dx, dy);
    if (rapidez > 0.05 && dist < ALCANCE) {
      const f = (1 - dist / ALCANCE) ** 2, nx = -p.vy / rapidez, ny = p.vx / rapidez;
      const giro = Math.sign(dx * nx + dy * ny) * 0.012 * rapidez * f;
      c.vx += 0.05 * p.vx * f - nx * giro;
      c.vy += 0.05 * p.vy * f - ny * giro;
    }
    c.vx *= 0.94; c.vy *= 0.94;
    const v = Math.hypot(c.vx, c.vy);
    if (v > TOPE) { c.vx *= TOPE / v; c.vy *= TOPE / v; }
  }

  // Cae con un vaivén lateral; al salir por abajo vuelve a entrar por arriba, y por los lados da la vuelta.
  function avanzar(c, ancho, alto, azar) {
    c.y += c.v + c.vy;
    c.fase += 0.01;
    c.x += 0.3 * Math.sin(c.fase) + c.vx;
    if (c.y > alto + c.r) { c.y = -c.r; c.x = azar() * ancho; c.vx = c.vy = 0; }
    if (c.x < -c.r) c.x = ancho + c.r;
    else if (c.x > ancho + c.r) c.x = -c.r;
  }

  const api = { cantidad, crearCopo, ajustar, empujar, avanzar };
  if (typeof module !== 'undefined') { module.exports = api; return; }
  raiz.nieve = api;

  const reducido = matchMedia('(prefers-reduced-motion: reduce)');
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d');
  lienzo.setAttribute('aria-hidden', 'true');
  lienzo.id = 'nieve';
  const copos = [], puntero = { x: NaN, y: NaN, dx: 0, dy: 0, vx: 0, vy: 0 };
  let ancho = 0, alto = 0, marco = 0, relleno = '';

  // Los copos toman la gama de la sección activa: disco macizo con --fuerte, para que se vea sobre el fondo claro.
  function colores() {
    const css = getComputedStyle(document.body);
    const rgba = (v, a) => {
      const h = css.getPropertyValue(v).trim().replace('#', '');
      return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
    };
    relleno = rgba('--fuerte', 0.55);
  }

  function medir() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    ancho = innerWidth; alto = innerHeight;
    lienzo.width = Math.round(ancho * dpr); lienzo.height = Math.round(alto * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ajustar(copos, ancho, alto, Math.random);
  }

  function fotograma() {
    ctx.clearRect(0, 0, ancho, alto);
    puntero.vx += (puntero.dx - puntero.vx) * 0.35; puntero.vy += (puntero.dy - puntero.vy) * 0.35;
    puntero.dx = puntero.dy = 0;
    ctx.beginPath();
    for (const c of copos) {
      empujar(c, puntero);
      avanzar(c, ancho, alto, Math.random);
      ctx.moveTo(c.x + c.r, c.y);
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    }
    ctx.fillStyle = relleno;
    ctx.fill();
    marco = requestAnimationFrame(fotograma);
  }

  const parar = () => { cancelAnimationFrame(marco); marco = 0; };
  const seguir = () => { parar(); if (!document.hidden && !reducido.matches) marco = requestAnimationFrame(fotograma); };

  function iniciar() {
    if (reducido.matches) { lienzo.remove(); parar(); return; }
    document.body.prepend(lienzo);
    colores(); medir(); seguir();
  }

  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    if (!Number.isNaN(puntero.x)) { puntero.dx += e.clientX - puntero.x; puntero.dy += e.clientY - puntero.y; }
    puntero.x = e.clientX; puntero.y = e.clientY;
  }, { passive: true });
  addEventListener('pointerout', e => {
    if (e.relatedTarget === null) { puntero.x = puntero.y = NaN; puntero.dx = puntero.dy = puntero.vx = puntero.vy = 0; }
  }, { passive: true });
  let pendiente = 0;
  addEventListener('resize', () => { cancelAnimationFrame(pendiente); pendiente = requestAnimationFrame(medir); });
  document.addEventListener('visibilitychange', seguir);
  reducido.addEventListener('change', iniciar);
  new MutationObserver(colores).observe(document.body, { attributes: true, attributeFilter: ['data-fuente'] });
  iniciar();
})(globalThis);
