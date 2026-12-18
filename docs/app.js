const $ = s => document.querySelector(s);
const TEXTOS = {
  peliculas: { persona: 'director', todasPersonas: 'todos los directores', vistos: 'vistas', marcado: 'vista', desmarcado: 'por ver', preguntaSi: '¿ya la viste?', preguntaNo: '¿la devolvemos a por ver?', si: 'marcar vista' },
  libros:    { persona: 'autor', todasPersonas: 'todos los autores', vistos: 'leídos', marcado: 'leído', desmarcado: 'por leer', preguntaSi: '¿ya lo leíste?', preguntaNo: '¿lo devolvemos a por leer?', si: 'marcar leído' },
};
const leerJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
let cfg = leerJSON('velador:config');
let fuente = localStorage.getItem('velador:fuente') === 'libros' ? 'libros' : 'peliculas';
let filtro = 'todos';
let ordenHoja = localStorage.getItem('velador:orden') === 'hoja'; // false: alfabético
let elegido = { categoria: '', persona: '' };
let items = [], secciones = [];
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
  const lista = items.map(base => {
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
  });
  return lista.sort((a, b) => orden.compare(a.titulo, b.titulo));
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

// Cumple la categoría y el director o autor elegidos (si hay).
const cumpleSelectores = i => Object.entries(elegido).every(([t, v]) => !v || SELECTORES[t].valores(i).some(x => plano(x) === plano(v)));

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
  if (ordenHoja && items.length && !secciones.length) partes.push('la API no envía el orden de la hoja: redespliégala');
  if (errorSync || errorCarga) partes.push(errorSync || errorCarga);
  $('#estado').textContent = partes.join(' · ');
}

function pintar() {
  document.body.dataset.fuente = fuente;
  $('#filtro-vistos').textContent = TEXTOS[fuente].vistos;
  $('#orden').textContent = ordenHoja ? 'hoja' : 'A–Z';
  $('#orden').setAttribute('aria-label', ordenHoja ? 'orden como en la hoja; cambiar a alfabético' : 'orden alfabético; cambiar al orden de la hoja');
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('activo', b.dataset.tab === fuente));
  document.querySelectorAll('[data-filtro]').forEach(b => b.classList.toggle('activo', b.dataset.filtro === filtro));
  const todos = vista();
  const alcance = todos.filter(cumpleSelectores);   // el avance sigue la categoría y el director o autor elegidos
  const hechos = alcance.filter(i => i.visto).length;
  $('#avance').textContent = alcance.length ? `${hechos} de ${alcance.length}` : '';
  $('#barra').value = alcance.length ? hechos / alcance.length : 0;
  estado();
  pintarSelectores();

  const palabras = plano($('#buscar').value).split(/\s+/).filter(Boolean);
  const visibles = todos.filter(i =>
    (filtro === 'todos' || i.visto === (filtro === 'vistos')) &&
    cumpleSelectores(i) &&
    palabras.every(p => plano([i.titulo, i.autor, i.anio, ...i.categorias].join(' ')).includes(p)));

  const lista = $('#lista');
  const porSeccion = ordenHoja && secciones.length;
  const fila = i => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.setAttribute('aria-pressed', i.visto);
    b.innerHTML = '<span class="check"></span><span class="info"><span class="titulo"></span><span class="meta"></span><span class="categorias"></span></span>';
    b.querySelector('.titulo').textContent = i.titulo;
    b.querySelector('.meta').textContent = [i.autor, i.anio,
      i.fecha && new Date(i.fecha).toLocaleDateString('es-CL'),
      i.pendiente && 'pendiente de subir'].filter(Boolean).join(' · ');
    // La categoría se omite cuando repite al autor o director; en el orden de la hoja ya la da el encabezado.
    b.querySelector('.categorias').textContent = porSeccion ? '' : categoriasDe(i).join(' · ');
    b.onclick = () => confirmar(i);
    li.append(b);
    return li;
  };
  if (porSeccion) {
    const porClave = new Map(todos.map(i => [i.clave, i])), mostrados = new Set(visibles.map(i => i.clave));
    lista.replaceChildren(...secciones.flatMap(s => {
      const propios = s.claves.map(c => porClave.get(c)).filter(Boolean);
      const shown = propios.filter(i => mostrados.has(i.clave));
      if (!shown.length) return [];
      const h = document.createElement('li');
      h.className = 'seccion';
      h.textContent = s.nombre ? `${s.nombre} · ${propios.filter(i => i.visto).length} de ${propios.length}` : '';
      return [h, ...shown.map(fila)];
    }));
  } else lista.replaceChildren(...visibles.map(fila));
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
  secciones = leerJSON('velador:secciones:' + f) || [];
  pintar();
  await subir();
  for (const x of [f, f === 'libros' ? 'peliculas' : 'libros']) { // la otra también, para tenerla sin conexión
    try {
      const r = await api({ accion: 'listar' }, cfg, x);
      if (mio !== turno) return;
      localStorage.setItem('velador:items:' + x, JSON.stringify(r.items));
      localStorage.setItem('velador:secciones:' + x, JSON.stringify(r.secciones || []));
      if (x === fuente) { items = r.items; secciones = r.secciones || []; errorCarga = ''; }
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

let sugeridas = [], actual = 0;
function pintarSugerencia() {
  const d = $('#sugerencia'), s = sugeridas[actual], hay = !!s;
  d.querySelector('.pregunta').textContent = hay ? 'podría ser' : '';
  d.querySelector('h2').textContent = hay ? s.item.titulo : 'nada por sugerir';
  d.querySelector('.detalle').textContent = hay ? [s.item.autor, s.item.anio].filter(Boolean).join(' · ') : 'no quedan pendientes con estos filtros';
  d.querySelector('.seccion-sugerida').textContent = hay && s.seccion && s.seccion.nombre ? `${s.seccion.nombre} · ${s.seccion.hechos} de ${s.seccion.total}` : '';
  $('#sugerencia-marcar').hidden = !hay;
  $('#sugerencia-marcar').textContent = TEXTOS[fuente].si;
  $('#sugerencia-otra').hidden = sugeridas.length < 2;
}

// Sugiere el siguiente pendiente (ver `sugerencias` en logica.js) respetando la categoría y la persona elegidas.
function abrirSugerencia() {
  const d = $('#sugerencia');
  if (d.open) return;
  sugeridas = logica.sugerencias(vista(), secciones, cumpleSelectores);
  actual = 0;
  pintarSugerencia();
  d.returnValue = '';
  d.onclose = () => { if (d.returnValue === 'marcar' && sugeridas[actual]) confirmar(sugeridas[actual].item); };
  d.showModal();
}

function abrirHistorial() {
  const d = $('#historial');
  if (d.open) return;
  const h = logica.historial(vista()), t = TEXTOS[fuente];
  const fmt = n => n.toLocaleString('es-CL', { maximumFractionDigits: 1 });
  $('#historial-resumen').textContent = h.total
    ? [`${h.esteAnio} ${h.esteAnio === 1 ? t.marcado : t.vistos} en ${h.anio}`, `${h.total} en total`, h.ritmo && `${fmt(h.ritmo)} al mes`].filter(Boolean).join(' · ')
    : `todavía no has marcado nada como ${t.marcado}`;
  const tope = Math.max(1, ...h.meses.map(m => m.n));
  $('#historial-meses').replaceChildren(...h.meses.map(m => {
    const fila = document.createElement('div'), pista = document.createElement('span'), barra = document.createElement('i');
    fila.className = 'mes';
    pista.className = 'pista';
    barra.style.width = `${m.n / tope * 100}%`;
    pista.append(barra);
    const cuenta = document.createElement('b');
    cuenta.textContent = m.n;
    fila.append(Object.assign(document.createElement('span'), { textContent: `${m.etiqueta} ${String(m.anio).slice(2)}` }), pista, cuenta);
    return fila;
  }));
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
$('#orden').onclick = () => {
  ordenHoja = !ordenHoja;
  localStorage.setItem('velador:orden', ordenHoja ? 'hoja' : 'az');
  pintar();
};
$('#sugerir').onclick = abrirSugerencia;
$('#sugerencia-otra').onclick = () => { actual = (actual + 1) % sugeridas.length; pintarSugerencia(); };
$('#abrir-historial').onclick = abrirHistorial;
$('#buscar').oninput = pintar;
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
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
mostrar();
