const $ = s => document.querySelector(s);
const TEXTOS = {
  peliculas: { persona: 'director', todasPersonas: 'todos los directores', vistos: 'vistas', marcado: 'vista', desmarcado: 'por ver', preguntaSi: '¿ya la viste?', preguntaNo: '¿la devolvemos a por ver?', si: 'marcar vista' },
  libros:    { persona: 'autor', todasPersonas: 'todos los autores', vistos: 'leídos', marcado: 'leído', desmarcado: 'por leer', preguntaSi: '¿ya lo leíste?', preguntaNo: '¿lo devolvemos a por leer?', si: 'marcar leído' },
};
const leerJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
let cfg = leerJSON('velador:config');
let fuente = localStorage.getItem('velador:fuente') === 'libros' ? 'libros' : 'peliculas';
let filtro = 'todos';
let elegido = { categoria: '', persona: '' };
let items = [];
let cola = leerJSON('velador:cola') || [];   // cambios aún no confirmados por la API, en orden
let subiendo = false, errorSync = '', errorCarga = '';
let deshacer = null, relojAviso, opAviso = null;

function avisar(texto, conDeshacer) {
  $('#aviso span').textContent = texto;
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

// lo que se ve = último estado conocido del Sheet + cambios en cola
function vista() {
  return items.map(base => {
    const i = { ...base, pendiente: false };
    for (const op of cola) {
      if (op.fuente !== fuente || op.clave !== i.clave) continue;
      i.pendiente = true;
      if (!op.visto) i.fecha = null;
      else if (typeof op.fecha === 'string') i.fecha = op.fecha;
      else if (op.fecha === undefined && !i.visto) i.fecha = op.momento;
      i.visto = op.visto;
    }
    return i;
  }).sort((a, b) => orden.compare(a.titulo, b.titulo));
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

function nombresDe(tipo) {
  const unicos = new Map();
  for (const i of items) for (const v of SELECTORES[tipo].valores(i)) if (!unicos.has(plano(v))) unicos.set(plano(v), v);
  return [...unicos.values()].sort(orden.compare);
}

function pintarSelectores() {
  for (const b of document.querySelectorAll('[data-selector]')) {
    const t = b.dataset.selector, nombres = nombresDe(t);
    if (items.length && !nombres.some(n => plano(n) === plano(elegido[t]))) elegido[t] = '';
    b.textContent = elegido[t] || SELECTORES[t].nombre();
    b.classList.toggle('activo', !!elegido[t]);
    b.setAttribute('aria-label', `filtrar por ${SELECTORES[t].nombre()}` + (elegido[t] ? `: ${elegido[t]}` : ''));
    b.hidden = !nombres.length;
  }
}

function abrirSelector(tipo) {
  const d = $('#selector'), campo = d.querySelector('input'), caja = d.querySelector('.opciones');
  const nombres = nombresDe(tipo), s = SELECTORES[tipo];
  const opcion = (texto, valor) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    b.classList.toggle('activo', valor === elegido[tipo]);
    b.onclick = () => { elegido[tipo] = valor; d.close(); pintar(); scrollTo(0, 0); };
    return b;
  };
  const listar = () => {
    const q = plano(campo.value.trim());
    const hay = nombres.filter(n => plano(n).includes(q)).map(n => opcion(n, n));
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
  if (errorSync || errorCarga) partes.push(errorSync || errorCarga);
  $('#estado').textContent = partes.join(' · ');
}

function pintar() {
  document.body.dataset.fuente = fuente;
  $('#filtro-vistos').textContent = TEXTOS[fuente].vistos;
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('activo', b.dataset.tab === fuente));
  document.querySelectorAll('[data-filtro]').forEach(b => b.classList.toggle('activo', b.dataset.filtro === filtro));
  const todos = vista();
  const hechos = todos.filter(i => i.visto).length;
  $('#avance').textContent = todos.length ? `${hechos} de ${todos.length}` : '';
  $('#barra').value = todos.length ? hechos / todos.length : 0;
  estado();
  pintarSelectores();

  const palabras = plano($('#buscar').value).split(/\s+/).filter(Boolean);
  const visibles = todos.filter(i =>
    (filtro === 'todos' || i.visto === (filtro === 'vistos')) &&
    Object.entries(elegido).every(([t, v]) => !v || SELECTORES[t].valores(i).some(x => plano(x) === plano(v))) &&
    palabras.every(p => plano([i.titulo, i.autor, i.anio, ...i.categorias].join(' ')).includes(p)));

  const lista = $('#lista');
  lista.replaceChildren(...visibles.map(i => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.setAttribute('aria-pressed', i.visto);
    b.innerHTML = '<span class="check"></span><span class="info"><span class="titulo"></span><span class="meta"></span><span class="categorias"></span></span>';
    b.querySelector('.titulo').textContent = i.titulo;
    b.querySelector('.meta').textContent = [i.autor, i.anio,
      i.fecha && new Date(i.fecha).toLocaleDateString('es-CL'),
      i.pendiente && 'pendiente de subir'].filter(Boolean).join(' · ');
    // La categoría se omite cuando repite al autor o director.
    b.querySelector('.categorias').textContent = categoriasDe(i).join(' · ');
    b.onclick = () => confirmar(i);
    li.append(b);
    return li;
  }));
  if (!visibles.length && todos.length) {
    const li = document.createElement('li');
    li.className = 'vacio'; li.textContent = 'nada por aquí';
    lista.append(li);
  }
}

let turno = 0;
async function cargar() {
  const f = fuente, mio = ++turno;
  items = leerJSON('velador:items:' + f) || [];
  pintar();
  await subir();
  for (const x of [f, f === 'libros' ? 'peliculas' : 'libros']) { // la otra también, para tenerla sin conexión
    try {
      const r = await api({ accion: 'listar' }, cfg, x);
      if (mio !== turno) return;
      localStorage.setItem('velador:items:' + x, JSON.stringify(r.items));
      if (x === fuente) { items = r.items; errorCarga = ''; }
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
        errorSync = `no se pudo marcar "${op.titulo}": ${e.message}`;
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
  const op = encolar(item, !item.visto);
  deshacer = () => {
    deshacer = null;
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
});
document.querySelectorAll('[data-filtro]').forEach(b => b.onclick = () => { filtro = b.dataset.filtro; pintar(); });
$('#buscar').oninput = pintar;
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
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
mostrar();
