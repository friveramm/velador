const $ = s => document.querySelector(s);
const TEXTOS = {
  peliculas: { vistos: 'vistas', marcado: 'vista', desmarcado: 'por ver' },
  libros:    { vistos: 'leídos', marcado: 'leído', desmarcado: 'por leer' },
};
const leerJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
let cfg = leerJSON('velador:config');
let fuente = localStorage.getItem('velador:fuente') === 'libros' ? 'libros' : 'peliculas';
let filtro = 'todos';
let items = [];
let ocupado = false;
let deshacer = null, relojAviso;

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

const plano = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'");

function pintar() {
  document.body.dataset.fuente = fuente;
  $('#filtro-vistos').textContent = TEXTOS[fuente].vistos;
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('activo', b.dataset.tab === fuente));
  document.querySelectorAll('[data-filtro]').forEach(b => b.classList.toggle('activo', b.dataset.filtro === filtro));
  const hechos = items.filter(i => i.visto).length;
  $('#avance').textContent = items.length ? `${hechos} de ${items.length}` : '';

  const palabras = plano($('#buscar').value).split(/\s+/).filter(Boolean);
  const visibles = items.filter(i =>
    (filtro === 'todos' || i.visto === (filtro === 'vistos')) &&
    palabras.every(p => plano([i.titulo, i.autor, i.anio, ...i.categorias].join(' ')).includes(p)));

  const lista = $('#lista');
  lista.replaceChildren(...visibles.map(i => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.setAttribute('aria-pressed', i.visto);
    b.disabled = ocupado;
    b.innerHTML = '<span class="check"></span><span class="info"><span class="titulo"></span><span class="meta"></span></span>';
    b.querySelector('.titulo').textContent = i.titulo;
    b.querySelector('.meta').textContent = [i.autor, i.anio,
      i.fecha && new Date(i.fecha).toLocaleDateString('es-CL')].filter(Boolean).join(' · ');
    b.onclick = () => cambiar(i, !i.visto);
    li.append(b);
    return li;
  }));
  if (!visibles.length && items.length) {
    const li = document.createElement('li');
    li.className = 'vacio'; li.textContent = 'nada por aquí';
    lista.append(li);
  }
}

async function cargar() {
  const f = fuente;
  items = leerJSON('velador:items:' + f) || [];
  $('#estado').textContent = items.length ? 'actualizando…' : 'cargando…';
  pintar();
  try {
    const r = await api({ accion: 'listar' }, cfg, f);
    if (f !== fuente || ocupado) return;
    items = r.items;
    localStorage.setItem('velador:items:' + f, JSON.stringify(items));
    $('#estado').textContent = '';
  } catch (e) {
    if (f !== fuente) return;
    $('#estado').textContent = e.message;
  }
  pintar();
}

async function cambiar(item, visto, fecha) {
  if (ocupado) return;
  ocupado = true;
  $('#aviso').hidden = true;
  $('#estado').textContent = 'guardando…';
  pintar();
  const f = fuente;
  try {
    const r = await api({ accion: 'marcar', clave: item.clave, visto, fecha }, cfg, f);
    item.visto = r.visto; item.fecha = r.fecha;
    localStorage.setItem('velador:items:' + f, JSON.stringify(items));
    $('#estado').textContent = '';
    if (fecha === undefined) {
      deshacer = () => cambiar(item, r.antes.visto, r.antes.fecha);
      $('#aviso span').textContent = `${item.titulo}: ${TEXTOS[f][visto ? 'marcado' : 'desmarcado']}`;
      $('#aviso').hidden = false;
      clearTimeout(relojAviso);
      relojAviso = setTimeout(() => $('#aviso').hidden = true, 6000);
    }
  } catch (e) {
    $('#estado').textContent = 'no se guardó: ' + e.message;
  }
  ocupado = false;
  pintar();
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
  if (!urlValida(nueva.url)) { err.textContent = 'esa no parece la URL /exec de Apps Script'; return; }
  err.textContent = 'probando…';
  try { await api({ accion: 'listar' }, nueva); } catch (x) { err.textContent = x.message; return; }
  err.textContent = '';
  cfg = nueva;
  localStorage.setItem('velador:config', JSON.stringify(cfg));
  $('#token').value = '';
  mostrar();
};
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
  if (ocupado || b.dataset.tab === fuente) return;
  fuente = b.dataset.tab;
  localStorage.setItem('velador:fuente', fuente);
  $('#buscar').value = ''; $('#aviso').hidden = true;
  cargar();
});
document.querySelectorAll('[data-filtro]').forEach(b => b.onclick = () => { filtro = b.dataset.filtro; pintar(); });
$('#buscar').oninput = pintar;
$('#actualizar').onclick = () => { if (!ocupado) cargar(); };
$('#aviso button').onclick = () => deshacer && deshacer();
$('#salir').onclick = () => {
  if (!confirm('¿Borrar la URL y el token de este dispositivo?')) return;
  Object.keys(localStorage).filter(k => k.startsWith('velador:')).forEach(k => localStorage.removeItem(k));
  location.reload();
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
mostrar();
