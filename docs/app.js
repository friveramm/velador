const $ = s => document.querySelector(s);
const TEXTOS = {
  peliculas: { persona: 'director', todasPersonas: 'todos los directores', vistos: 'vistas', ultimos: 'últimas vistas', marcado: 'vista', desmarcado: 'por ver', preguntaSi: '¿ya la viste?', preguntaNo: '¿la devolvemos a por ver?', si: 'marcar vista' },
  libros:    { persona: 'autor', todasPersonas: 'todos los autores', vistos: 'leídos', ultimos: 'últimos leídos', marcado: 'leído', desmarcado: 'por leer', preguntaSi: '¿ya lo leíste?', preguntaNo: '¿lo devolvemos a por leer?', si: 'marcar leído' },
};
const leerJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
let cfg = leerJSON('velador:config');
let fuente = localStorage.getItem('velador:fuente') === 'libros' ? 'libros' : 'peliculas';
let filtro = 'todos';
let ordenHoja = localStorage.getItem('velador:orden') === 'hoja'; // false: alfabético
let elegido = { categoria: '', persona: '' };
let items = [], secciones = [], base = [], derivados = new Map(), nombres = { categoria: [], persona: [] };
let cola = leerJSON('velador:cola') || [];   // cambios aún no confirmados por la API, en orden
let subiendo = false, errorSync = '', errorCarga = '';
let deshacer = null, relojAviso, opAviso = null;
let recien = null, relojRecien;
let recomendada = null;   // clave del último título sugerido, resaltado en la lista mientras siga pendiente   // clave recién marcada (unos instantes), para animar solo esa fila

function avisar(texto, conDeshacer) {
  const span = $('#aviso span'), visible = !$('#aviso').hidden && span.textContent !== texto;
  span.textContent = texto;
  if (visible && conMovimiento) span.animate({ opacity: [0, 1], transform: ['translateY(4px)', 'none'] }, { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' });
  $('#aviso button').hidden = !conDeshacer;
  $('#aviso').hidden = false;
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => $('#aviso').hidden = true, 6000);
}

function textoDe(op, situacion) {
  return `${op.titulo}: ${TEXTOS[op.fuente][op.visto ? 'marcado' : 'desmarcado']} · ${situacion}`;
}
const guardarCola = () => localStorage.setItem('velador:cola', JSON.stringify(cola));
// errores que no se arreglan reintentando
const DEFINITIVOS = ['no encontrado, actualiza la lista', 'parámetros inválidos', 'fecha inválida'];

function urlValida(u) {
  try {
    const x = new URL(u);
    if (x.origin === location.origin && ['localhost', '127.0.0.1'].includes(x.hostname)) return true;
    return x.origin === 'https://script.google.com' && /^\/macros\/s\/[\w-]+\/exec$/.test(x.pathname);
  } catch { return false; }
}

async function api(cuerpo, c = cfg, f = fuente) {
  let r;
  try {
    // text/plain evita el preflight CORS, que Apps Script no responde
    r = await fetch(c.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...cuerpo, token: c.token, fuente: f }),
      signal: AbortSignal.timeout(25000),
    });
  } catch { throw new Error('sin conexión con la API'); }
  if (!r.ok) throw new Error('la API respondió ' + r.status);
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j;
}

const orden = new Intl.Collator('es', { sensitivity: 'base', numeric: true, ignorePunctuation: true });

const plano = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'");

// lo que se ve = último estado conocido del Sheet + cambios en cola.
// O(n + q): las operaciones en cola se indexan por clave y el orden alfabético (`base`) se calcula al cargar.
function vista() {
  const ops = new Map();
  for (const op of cola) if (op.fuente === fuente) (ops.get(op.clave) || ops.set(op.clave, []).get(op.clave)).push(op);
  return base.map(b => {
    const propias = ops.get(b.clave);
    if (!propias) return b;
    const i = { ...b, pendiente: true };
    for (const op of propias) {
      if (!op.visto) i.fecha = null;
      else if (typeof op.fecha === 'string') i.fecha = op.fecha;
      else if (op.fecha === undefined && !i.visto) i.fecha = op.momento;
      i.visto = op.visto;
    }
    return i;
  });
}

// Las categorías que se muestran: todas menos la que repite al autor o director.
const categoriasDe = i => i.categorias.filter(c => c && plano(c.trim()) !== plano(i.autor.trim()));

// Separa codirecciones y coautorías, y quita las aclaraciones entre paréntesis.
const personasDe = i => i.autor.replace(/\s*\([^)]*\)/g, '')
  .split(/\s*&\s*|,\s+(?!Jr\b)/).map(x => x.trim()).filter(Boolean);

const SELECTORES = {
  categoria: { valores: categoriasDe, nombre: () => 'categoría', todas: () => 'todas las categorías' },
  persona:   { valores: personasDe, nombre: () => TEXTOS[fuente].persona, todas: () => TEXTOS[fuente].todasPersonas },
};

// Se llama cada vez que cambia la lista del Sheet (no en cada repintado). Calcula una sola vez, en O(n·L + m log m):
// el texto de búsqueda y los conjuntos de categorías y personas de cada título, el orden alfabético y los
// nombres de los selectores. Así filtrar y buscar quedan en O(1) por título, sin normalizar texto cada vez.
function fijarItems(lista, secc) {
  items = lista;
  secciones = secc;
  derivados = new Map();
  const unicos = { categoria: new Map(), persona: new Map() };
  for (const i of items) {
    const cats = categoriasDe(i), personas = personasDe(i);
    derivados.set(i.clave, {
      busca: plano([i.titulo, i.autor, i.anio, ...i.categorias].join(' ')),
      cats: new Set(cats.map(plano)),
      personas: new Set(personas.map(plano)),
    });
    for (const [t, valores] of [['categoria', cats], ['persona', personas]])
      for (const v of valores) if (!unicos[t].has(plano(v))) unicos[t].set(plano(v), v);
  }
  nombres = Object.fromEntries(Object.entries(unicos).map(([t, m]) =>
    [t, [...m].map(([p, nombre]) => ({ nombre, plano: p })).sort((a, b) => orden.compare(a.nombre, b.nombre))]));
  base = [...items].sort((a, b) => orden.compare(a.titulo, b.titulo));
}

// Predicado de la categoría y el director o autor elegidos (si hay), con O(1) por título.
function filtroSelectores() {
  const c = elegido.categoria && plano(elegido.categoria), p = elegido.persona && plano(elegido.persona);
  return i => {
    const d = derivados.get(i.clave);
    return (!c || d.cats.has(c)) && (!p || d.personas.has(p));
  };
}

function pintarSelectores() {
  for (const b of document.querySelectorAll('[data-selector]')) {
    const t = b.dataset.selector, lista = nombres[t];
    if (items.length && !lista.some(n => n.plano === plano(elegido[t]))) elegido[t] = '';
    b.textContent = elegido[t] || SELECTORES[t].nombre();
    b.classList.toggle('activo', !!elegido[t]);
    b.setAttribute('aria-label', `filtrar por ${SELECTORES[t].nombre()}` + (elegido[t] ? `: ${elegido[t]}` : ''));
    b.hidden = !lista.length;
  }
}

function abrirSelector(tipo) {
  const d = $('#selector'), campo = d.querySelector('input'), caja = d.querySelector('.opciones');
  const lista = nombres[tipo], s = SELECTORES[tipo];
  // En las categorías cada opción muestra cuánto va, para ver cuál está más cerca de completarse.
  const avance = new Map();
  if (tipo === 'categoria') for (const i of vista()) for (const v of s.valores(i)) {
    const a = avance.get(plano(v)) || avance.set(plano(v), { hechos: 0, total: 0 }).get(plano(v));
    a.total++;
    if (i.visto) a.hechos++;
  }
  const opcion = (texto, valor) => {
    const b = document.createElement('button'), a = avance.get(plano(valor));
    b.type = 'button';
    if (a) {
      const nombre = document.createElement('span'), cuenta = document.createElement('span'), pista = document.createElement('span'), barra = document.createElement('i');
      nombre.textContent = texto;
      cuenta.className = 'cuenta';
      cuenta.textContent = `${a.hechos} de ${a.total}`;
      pista.className = 'pista';
      barra.style.width = `${a.hechos / a.total * 100}%`;
      pista.append(barra);
      b.classList.add('con-avance');
      b.append(nombre, cuenta, pista);
    } else b.textContent = texto;
    b.classList.toggle('activo', valor === elegido[tipo]);
    b.onclick = () => { elegido[tipo] = valor; d.close(); reiniciar(); pintar(); scrollTo(0, 0); };
    return b;
  };
  const listar = () => {
    const q = plano(campo.value.trim());
    const hay = lista.filter(n => n.plano.includes(q)).map(n => opcion(n.nombre, n.nombre));
    if (!q) hay.unshift(opcion(s.todas(), ''));
    if (!hay.length) {
      const p = document.createElement('p');
      p.textContent = 'sin coincidencias';
      hay.push(p);
    }
    caja.replaceChildren(...hay);
  };
  d.querySelector('h2').textContent = s.nombre();
  campo.value = '';
  campo.placeholder = `escribir ${s.nombre()}…`;
  campo.setAttribute('aria-label', `buscar ${s.nombre()}`);
  campo.oninput = listar;
  listar();
  d.showModal();
  campo.focus();
  caja.scrollTop = 0;
}

function estado() {
  const n = cola.length, partes = [];
  if (n) partes.push(n === 1 ? '1 cambio por subir' : `${n} cambios por subir`);
  if (ordenHoja && items.length && !secciones.length) partes.push('la API no envía el orden de la hoja: redespliégala');
  if (errorSync || errorCarga) partes.push(errorSync || errorCarga);
  $('#estado').textContent = partes.join(' · ');
}

// Los repintados pedidos en la misma tarea se juntan en uno solo (una acción suele pedir varios).
let pintarPendiente = false;
function pintar() {
  if (pintarPendiente) return;
  pintarPendiente = true;
  queueMicrotask(() => { pintarPendiente = false; repintar(); });
}

// La lista se crea por tramos: al abrir solo las primeras filas y, al acercarse al final, las siguientes.
// Así crear y maquetar el DOM cuesta O(filas mostradas) y no O(n) en cada repintado.
const TRAMO = 30;
let cuantas = TRAMO;   // entradas de la lista que ya están creadas
let entradas = [];     // la lista completa tal como se vería: filas y encabezados de categoría
let porSeccion = false;
// Crea el tramo siguiente un poco antes de llegar al final, para que haya filas que revelar al bajar.
const observador = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) cargarMas(); }, { rootMargin: '800px 0px' });

// Revelado al bajar: cada fila nace invisible y sube con un rebote suave cuando entra en pantalla.
// Con movimiento reducido no se oculta nada. Una fila ya revelada no vuelve a animarse al repintar.
const conMovimiento = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const reveladas = new Set();
const revelador = new IntersectionObserver(es => {
  es.filter(e => e.isIntersecting).forEach((e, k) => {
    e.target.style.setProperty('--d', `${Math.min(k, 6) * 70}ms`);   // las que entran juntas, en cascada
    e.target.classList.add('visible');
    reveladas.add(e.target.dataset.k);
    revelador.unobserve(e.target);
  });
}, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

function prepararRevelado(li, k) {
  if (!conMovimiento) return;
  li.dataset.k = k;
  li.classList.add('revelar');
  if (reveladas.has(k)) li.classList.add('visible', 'ya');
  else revelador.observe(li);
}

const PLANTILLA_FILA = document.createElement('template');
PLANTILLA_FILA.innerHTML = '<li><button><span class="check"></span><span class="info"><span class="titulo"></span><span class="meta"></span><span class="categorias"></span></span></button></li>';

function fila(i) {
  const li = PLANTILLA_FILA.content.firstElementChild.cloneNode(true), b = li.firstElementChild;
  const [titulo, meta, categorias] = b.lastElementChild.children;
  li.dataset.c = i.clave;
  b.setAttribute('aria-pressed', i.visto);
  titulo.textContent = i.titulo;
  if (i.clave === recomendada && !i.visto) {
    b.classList.add('recomendada');
    const aviso = document.createElement('span');
    aviso.className = 'solo-lector';
    aviso.textContent = ', recomendada';
    titulo.append(aviso);
  }
  meta.textContent = [i.autor, i.anio,
    i.fecha && new Date(i.fecha).toLocaleDateString('es-CL'),
    i.pendiente && 'pendiente de subir'].filter(Boolean).join(' · ');
  // La categoría se omite cuando repite al autor o director; en el orden de la hoja ya la da el encabezado.
  categorias.textContent = porSeccion ? '' : categoriasDe(i).join(' · ');
  if (i.clave === recien) {
    b.classList.add('recien');
    // chispas que salen del círculo; solo existen en la fila recién marcada
    b.firstElementChild.append(...Array.from({ length: 8 }, (_, k) => {
      const c = document.createElement('i');
      c.className = k % 2 ? 'chispa punto' : 'chispa estrella';
      c.style.setProperty('--a', `${k * 45 + 20}deg`);
      c.style.setProperty('--r', `${30 + (k % 3) * 6}px`);
      c.addEventListener('animationend', () => c.remove(), { once: true });
      return c;
    }));
  }
  b.onclick = () => confirmar(i);
  return li;
}

function crear(e) {
  let li;
  if (e.item) li = fila(e.item);
  else {
    li = document.createElement('li');
    li.className = 'seccion';
    li.textContent = e.encabezado;
  }
  prepararRevelado(li, e.k);
  return li;
}

function centinela() {
  const s = document.createElement('li');
  s.className = 'centinela';
  s.setAttribute('aria-hidden', 'true');
  return s;
}

// Crea el tramo siguiente de la lista (se revela al entrar en pantalla, ver `prepararRevelado`).
function cargarMas() {
  const s = $('#lista .centinela');
  if (!s) return;
  const nodos = entradas.slice(cuantas, cuantas + TRAMO).map(crear);
  cuantas += nodos.length;
  s.before(...nodos);
  if (cuantas >= entradas.length) s.remove();
  else { observador.unobserve(s); observador.observe(s); }   // se vuelve a medir: puede seguir a la vista
}

function repintar() {
  document.body.dataset.fuente = fuente;
  $('#filtro-vistos').textContent = TEXTOS[fuente].vistos;
  $('#orden').textContent = ordenHoja ? 'hoja' : 'A–Z';
  $('#orden').setAttribute('aria-label', ordenHoja ? 'orden como en la hoja; cambiar a alfabético' : 'orden alfabético; cambiar al orden de la hoja');
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('activo', b.dataset.tab === fuente));
  document.querySelectorAll('[data-filtro]').forEach(b => b.classList.toggle('activo', b.dataset.filtro === filtro));
  const todos = vista();
  const cumple = filtroSelectores();
  const alcance = todos.filter(cumple);   // el avance sigue la categoría y el director o autor elegidos
  const hechos = alcance.filter(i => i.visto).length;
  $('#avance').textContent = alcance.length ? `${hechos} de ${alcance.length}` : '';
  $('#barra').value = alcance.length ? hechos / alcance.length : 0;
  estado();
  pintarSelectores();

  const palabras = plano($('#buscar').value).split(/\s+/).filter(Boolean);
  const visibles = alcance.filter(i =>
    (filtro === 'todos' || i.visto === (filtro === 'vistos')) &&
    palabras.every(p => derivados.get(i.clave).busca.includes(p)));

  porSeccion = !!(ordenHoja && secciones.length);
  if (porSeccion) {
    const porClave = new Map(todos.map(i => [i.clave, i])), mostrados = new Set(visibles.map(i => i.clave));
    entradas = secciones.flatMap(s => {
      const propios = s.claves.map(c => porClave.get(c)).filter(Boolean);
      const shown = propios.filter(i => mostrados.has(i.clave));
      if (!shown.length) return [];
      const titulo = s.nombre ? `${s.nombre} · ${propios.filter(i => i.visto).length} de ${propios.length}` : '';
      return [{ encabezado: titulo, k: 'h:' + s.nombre }, ...shown.map(item => ({ item, k: s.nombre + '|' + item.clave }))];
    });
  } else entradas = visibles.map(item => ({ item, k: item.clave }));

  observador.disconnect();
  const n = Math.min(Math.max(cuantas, TRAMO), entradas.length);   // un repintado conserva lo ya desplegado
  cuantas = n;
  const nodos = entradas.slice(0, n).map(crear);
  if (n < entradas.length) nodos.push(centinela());
  if (!visibles.length && todos.length) {
    const li = document.createElement('li');
    li.className = 'vacio'; li.textContent = 'nada por aquí';
    nodos.push(li);
  }
  $('#lista').replaceChildren(...nodos);
  const s = $('#lista .centinela');
  if (s) observador.observe(s);
}

let turno = 0;
async function cargar() {
  const f = fuente, mio = ++turno;
  recomendada = localStorage.getItem('velador:recomendada:' + f);
  fijarItems(leerJSON('velador:items:' + f) || [], leerJSON('velador:secciones:' + f) || []);
  pintar();
  await subir();
  // Las dos listas se piden a la vez (la otra, para tenerla sin conexión): tardan lo de la más lenta, no la suma.
  const pedidas = [f, f === 'libros' ? 'peliculas' : 'libros'].map(x => {
    const p = api({ accion: 'listar' }, cfg, x);
    p.catch(() => {});   // el error se atiende al esperarla, abajo
    return [x, p];
  });
  for (const [x, p] of pedidas) {
    try {
      const r = await p;
      if (mio !== turno) return;
      localStorage.setItem('velador:items:' + x, JSON.stringify(r.items));
      localStorage.setItem('velador:secciones:' + x, JSON.stringify(r.secciones || []));
      if (x === fuente) { fijarItems(r.items, r.secciones || []); errorCarga = ''; }
    } catch (e) {
      if (mio !== turno) return;
      errorCarga = e.message;
      break;
    }
    pintar();
  }
  pintar();
}

function aplicar(op, r) {
  const k = 'velador:items:' + op.fuente;
  const lista = op.fuente === fuente ? items : leerJSON(k) || [];
  const it = lista.find(i => i.clave === op.clave);
  if (it) { it.visto = r.visto; it.fecha = r.fecha; }
  localStorage.setItem(k, JSON.stringify(lista));
}

async function subir() {
  if (subiendo || !cfg) return;
  subiendo = true;
  let atrasados = 0;
  try {
    while (cola.length) {
      if (!navigator.onLine) break;
      const op = cola[0];
      op.intentado = true;   // desde aquí pudo haber llegado al Sheet aunque no veamos la respuesta
      guardarCola();
      turno++;               // una lista pedida antes de este cambio ya no sirve
      try {
        const r = await api({ accion: 'marcar', clave: op.clave, visto: op.visto, fecha: op.fecha, momento: op.momento }, cfg, op.fuente);
        aplicar(op, r);
        errorSync = '';
        if (op.id === opAviso) avisar(textoDe(op, 'guardado en tu Sheet'), !!deshacer);
        else atrasados++;
      } catch (e) {
        if (!DEFINITIVOS.includes(e.message)) {
          errorSync = e.message;
          if (cola.some(x => x.id === opAviso)) avisar(textoDe(cola.find(x => x.id === opAviso), 'aún no llega a tu Sheet, se va a reintentar'), !!deshacer);
          break;
        }
        errorSync = `no se pudo guardar "${op.titulo}": ${e.message}`;
        avisar(textoDe(op, 'no se guardó en tu Sheet'), false);
      }
      cola = cola.filter(x => x.id !== op.id);
      guardarCola();
      pintar();
    }
  } finally {
    subiendo = false;
    pintar();
  }
  if (atrasados && !cola.length) avisar(atrasados === 1 ? '1 cambio guardado en tu Sheet' : `${atrasados} cambios guardados en tu Sheet`, false);
}

function encolar(item, visto, fecha) {
  const op = { id: crypto.randomUUID(), fuente, clave: item.clave, titulo: item.titulo,
    visto, fecha, momento: new Date().toISOString() };
  cola.push(op);
  guardarCola();
  errorSync = '';
  opAviso = op.id;
  pintar();
  subir();
  return op;
}

function preguntar({ pregunta, titulo, detalle, accion }, alAceptar) {
  const d = $('#confirmar'), si = $('#confirmar-si');
  if (d.open) return;
  d.querySelector('.pregunta').textContent = pregunta;
  d.querySelector('h2').textContent = titulo;
  d.querySelector('.detalle').textContent = detalle;
  si.textContent = accion;
  si.disabled = true;   // evita que un doble toque accidental confirme
  setTimeout(() => si.disabled = false, 500);
  d.returnValue = '';
  d.onclose = () => { if (d.returnValue === 'si') alAceptar(); };
  d.showModal();
}

function confirmar(item) {
  const t = TEXTOS[fuente];
  preguntar({
    pregunta: item.visto ? t.preguntaNo : t.preguntaSi,
    titulo: item.titulo,
    detalle: item.visto && item.fecha
      ? 'se borrará la fecha ' + new Date(item.fecha).toLocaleDateString('es-CL')
      : [item.autor, item.anio].filter(Boolean).join(' · '),
    accion: item.visto ? 'desmarcar' : t.si,
  }, () => cambiar(item));
}

function cambiar(item) {
  const antes = { visto: item.visto, fecha: item.fecha };
  if (!item.visto) {
    recien = item.clave;
    clearTimeout(relojRecien);
    relojRecien = setTimeout(() => { recien = null; }, 700);
  }
  const eraRecomendada = !item.visto && item.clave === recomendada;
  const op = encolar(item, !item.visto);
  if (eraRecomendada) {   // al marcar la destacada, pasa a destacarse la siguiente sugerencia
    const sig = logica.sugerencias(vista(), secciones, filtroSelectores())[0];
    if (sig) recomendar(sig.item.clave);
  }
  deshacer = () => {
    deshacer = null;
    if (eraRecomendada) recomendar(item.clave);
    $('#aviso').hidden = true;
    const enCola = cola.find(x => x.id === op.id);
    if (enCola && !enCola.intentado) {   // nunca salió del teléfono: basta con quitarlo
      cola = cola.filter(x => x.id !== op.id);
      guardarCola();
      pintar();
    } else {
      encolar(item, antes.visto, antes.fecha);
      avisar(navigator.onLine ? 'guardando en tu Sheet…' : 'sin conexión, se subirá después', false);
    }
  };
  avisar(navigator.onLine ? 'guardando en tu Sheet…' : textoDe(op, 'sin conexión, se subirá después'), true);
}

let sugeridas = [], actual = 0;
// La sugerencia mostrada queda resaltada en la lista (y recordada) hasta que se marque o llegue otra.
function recomendar(clave) {
  if (recomendada === clave) return;
  recomendada = clave;
  localStorage.setItem('velador:recomendada:' + fuente, clave);
  pintar();
}

// Lleva a la tarjeta del título: quita la búsqueda y el filtro de estado, despliega la lista hasta ahí y se desplaza.
function verEnLista(clave) {
  filtro = 'todos';
  $('#buscar').value = '';
  cuantas = TRAMO;
  repintar();
  const k = entradas.findIndex(e => e.item && e.item.clave === clave);
  if (k < 0) return;
  cuantas = Math.max(cuantas, k + TRAMO);   // y un tramo más abajo, para poder centrar la tarjeta
  repintar();
  const fila = [...$('#lista').children].find(li => li.dataset.c === clave);
  if (!fila) return;
  // El desplazamiento suave se queda corto en distancias largas: solo se usa cuando la tarjeta está cerca.
  const cerca = Math.abs(fila.getBoundingClientRect().top - innerHeight / 2) < innerHeight * 3;
  fila.scrollIntoView({ block: 'center', behavior: conMovimiento && cerca ? 'smooth' : 'auto' });
}

function pintarSugerencia() {
  const d = $('#sugerencia'), s = sugeridas[actual], hay = !!s;
  d.querySelector('.pregunta').textContent = hay ? 'podría ser' : '';
  d.querySelector('h2').textContent = hay ? s.item.titulo : 'nada por sugerir';
  d.querySelector('.detalle').textContent = hay ? [s.item.autor, s.item.anio].filter(Boolean).join(' · ') : 'no quedan pendientes con estos filtros';
  d.querySelector('.seccion-sugerida').textContent = hay && s.seccion && s.seccion.nombre ? `${s.seccion.nombre} · ${s.seccion.hechos} de ${s.seccion.total}` : '';
  d.querySelector('.tarjeta-sugerida').classList.toggle('vacia', !hay);
  $('#sugerencia-ver').hidden = !hay;
  $('#sugerencia-otra').hidden = sugeridas.length < 2;
  if (hay) recomendar(s.item.clave);
}

// Sugiere el siguiente pendiente (ver `sugerencias` en logica.js) respetando la categoría y la persona elegidas.
function abrirSugerencia() {
  const d = $('#sugerencia');
  if (d.open) return;
  sugeridas = logica.sugerencias(vista(), secciones, filtroSelectores());
  actual = 0;
  pintarSugerencia();
  d.returnValue = '';
  d.onclose = () => { if (d.returnValue === 'ver' && sugeridas[actual]) verEnLista(sugeridas[actual].item.clave); };
  d.showModal();
}

function abrirHistorial() {
  const d = $('#historial');
  if (d.open) return;
  const h = logica.historial(vista().filter(filtroSelectores()), new Date(), 10), t = TEXTOS[fuente];   // solo lo elegido en categoría y director o autor
  const filtros = [elegido.categoria, elegido.persona].filter(Boolean);
  $('#historial-filtro').textContent = filtros.join(' · ');
  const fmt = n => n.toLocaleString('es-CL', { maximumFractionDigits: 1 });
  $('#historial-resumen').textContent = h.total
    ? [`${h.esteAnio} ${h.esteAnio === 1 ? t.marcado : t.vistos} en ${h.anio}`, `${h.total} en total`, h.ritmo && `${fmt(h.ritmo)} al mes`].filter(Boolean).join(' · ')
    : `todavía no has marcado nada como ${t.marcado}`;
  const tope = Math.max(1, ...h.meses.map(m => m.n));
  $('#historial-meses').replaceChildren(...h.meses.map(m => {
    const col = document.createElement('div'), cuenta = document.createElement('b'), pista = document.createElement('span'), barra = document.createElement('i'), mes = document.createElement('span');
    col.className = 'mes';
    cuenta.textContent = m.n;
    pista.className = 'pista';
    barra.style.height = `${m.n / tope * 100}%`;
    pista.append(barra);
    mes.textContent = m.etiqueta;
    col.append(cuenta, pista, mes);
    return col;
  }));
  $('#historial-lista').textContent = h.recientes.length ? t.ultimos : '';
  $('#historial-recientes').replaceChildren(...h.recientes.map(i => {
    const li = document.createElement('li'), titulo = document.createElement('span'), fecha = document.createElement('span');
    titulo.textContent = i.titulo;
    fecha.className = 'meta';
    fecha.textContent = new Date(i.fecha).toLocaleDateString('es-CL');
    li.append(titulo, fecha);
    return li;
  }));
  $('#historial-nota').textContent = h.sinFecha
    ? `${h.sinFecha} ${h.sinFecha === 1 ? 'marcado sin fecha no entra' : 'marcados sin fecha no entran'} en los meses ni en el ritmo`
    : '';
  d.showModal();
}

// Al cambiar de pestaña, de orden o de selección la lista empieza de nuevo: primer tramo y todo por revelar.
function reiniciar() {
  cuantas = TRAMO;
  reveladas.clear();
}

function mostrar() {
  $('#config').hidden = !!cfg;
  $('#app').hidden = !cfg;
  if (cfg) cargar();
}

$('#config form').onsubmit = async e => {
  e.preventDefault();
  const nueva = { url: $('#url').value.trim(), token: $('#token').value.trim() };
  const err = $('#config-error');
  if (!nueva.url) { err.textContent = 'pega la URL de la API'; $('#url').focus(); return; }
  if (!urlValida(nueva.url)) { err.textContent = 'esa no parece la URL /exec de Apps Script'; $('#url').focus(); return; }
  if (!nueva.token) { err.textContent = 'pega el token'; $('#token').focus(); return; }
  err.textContent = 'probando…';
  try { await api({ accion: 'listar' }, nueva); } catch (x) { err.textContent = x.message; return; }
  err.textContent = '';
  cfg = nueva;
  localStorage.setItem('velador:config', JSON.stringify(cfg));
  $('#token').value = '';
  mostrar();
};
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
  if (b.dataset.tab === fuente) return;
  fuente = b.dataset.tab;
  localStorage.setItem('velador:fuente', fuente);
  $('#buscar').value = ''; elegido = { categoria: '', persona: '' }; $('#aviso').hidden = true;
  cargar();
  reiniciar();
});
document.querySelectorAll('[data-filtro]').forEach(b => b.onclick = () => { filtro = b.dataset.filtro; cuantas = TRAMO; pintar(); });
$('#orden').onclick = () => {
  ordenHoja = !ordenHoja;
  localStorage.setItem('velador:orden', ordenHoja ? 'hoja' : 'az');
  pintar();
  reiniciar();
};
$('#sugerir').onclick = abrirSugerencia;
$('#sugerencia-otra').onclick = () => { actual = (actual + 1) % sugeridas.length; pintarSugerencia(); };
$('#abrir-historial').onclick = abrirHistorial;
$('#buscar').oninput = () => { cuantas = TRAMO; pintar(); };
// El menú se cierra al deslizar fuera de él (un popover solo se cierra al tocar fuera).
const cerrarMenu = () => { const m = $('#menu'); if (m.matches(':popover-open')) m.hidePopover(); };
addEventListener('touchmove', e => { if (!e.target.closest('#menu')) cerrarMenu(); }, { passive: true });

// El encabezado se oculta al bajar y reaparece al subir, para dejar sitio a la lista.
let ultimoY = 0;
addEventListener('scroll', () => {
  cerrarMenu();
  const h = $('header'), y = scrollY, baja = y > ultimoY + 6, sube = y < ultimoY - 6;
  if (baja && y > h.offsetHeight && document.activeElement !== $('#buscar')) { h.classList.add('oculto'); h.inert = true; }
  else if (sube || y <= 0) { h.classList.remove('oculto'); h.inert = false; }
  if (baja || sube) ultimoY = y;
}, { passive: true });
document.querySelectorAll('[data-selector]').forEach(b => b.onclick = () => abrirSelector(b.dataset.selector));
$('#actualizar').onclick = cargar;
addEventListener('online', () => cfg && cargar());
document.addEventListener('visibilitychange', () => { if (cfg && !document.hidden) cargar(); });
setInterval(() => { if (cola.length && !document.hidden) subir(); }, 30000);
$('#aviso button').onclick = () => deshacer && deshacer();
$('#salir').onclick = () => preguntar({
  pregunta: '¿desconectar este dispositivo?',
  titulo: 'se borrarán la URL y el token',
  detalle: cola.length ? `tienes ${cola.length === 1 ? '1 cambio sin subir, que se va' : cola.length + ' cambios sin subir, que se van'} a perder` : 'tus Sheets no se tocan',
  accion: 'desconectar',
}, () => {
  Object.keys(localStorage).filter(k => k.startsWith('velador:')).forEach(k => localStorage.removeItem(k));
  location.reload();
});
// La animación de la pestaña activa solo corre después del primer pintado.
requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('listo')));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
mostrar();
