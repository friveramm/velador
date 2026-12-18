// Genera los íconos de docs/ a partir de un único dibujo: cada tamaño se renderiza con Chrome
// (sin escalar rasters) y el favicon pequeño usa una versión simplificada que se lee a 16 px.
// Uso: node dev/iconos.mjs   (requiere Google Chrome o Chromium; CHROME=ruta para indicar otro)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const BORDO = '#7a2a3e', LUNA = '#fbeef0', MEJILLA = '#eda5b3', ESTRELLA = '#a8e6da';

const luna = `<mask id="m"><rect width="256" height="256" fill="#fff"/><circle cx="180" cy="88" r="72" fill="#000"/></mask>
  <circle cx="120" cy="134" r="94" fill="${LUNA}" mask="url(#m)"/>`;
const estrella = `<path d="M186 48q7 29 36 36-29 7-36 36-7-29-36-36 29-7 36-36z" fill="${ESTRELLA}"/>`;
const cara = `<path d="M62 138q17 19 34 0" fill="none" stroke="${BORDO}" stroke-width="9" stroke-linecap="round"/>
  <ellipse cx="91" cy="176" rx="21" ry="12" fill="${MEJILLA}"/>`;
const svg = (fondo, dibujo) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">\n  ${fondo}\n  ${dibujo}\n</svg>\n`;
const redondo = `<rect width="256" height="256" rx="60" fill="${BORDO}"/>`;
const pleno = `<rect width="256" height="256" fill="${BORDO}"/>`;
const escalado = (k, dibujo) => `<g transform="translate(128 134) scale(${k}) translate(-128 -134)">\n  ${dibujo}\n  </g>`;

// Versión detallada (íconos grandes) y simplificada (favicon): sin cara y con la estrella más grande.
const detallado = `${luna}\n  ${cara}\n  ${estrella}`;
const simple = `${luna}\n  <g transform="translate(186 84) scale(1.25) translate(-186 -84)">${estrella}</g>`;

const fuentes = {
  'favicon.svg': svg(redondo, simple),
  'icon-luna.svg': svg(redondo, detallado),
  'maskable.svg': svg(pleno, escalado(0.74, detallado)),   // la zona segura es el 80 % central
  'apple.svg': svg(pleno, escalado(0.88, detallado)),      // iOS aplica su propio redondeo
};
const salidas = [   // [fuente, archivo, tamaño]
  ['icon-luna.svg', 'icon-luna-192.png', 192],
  ['icon-luna.svg', 'icon-luna-512.png', 512],
  ['maskable.svg', 'icon-luna-maskable.png', 512],
  ['apple.svg', 'apple-touch-icon.png', 180],
];
const tamanosIco = [16, 32, 48];

const dir = mkdtempSync(join(tmpdir(), 'velador-iconos-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const url = await new Promise((ok, fallo) => {
  let t = ''; chrome.on('error', fallo);
  chrome.stderr.on('data', d => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
});
const ws = new WebSocket(url);
await new Promise(r => ws.addEventListener('open', r));
let n = 0; const esperando = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); esperando.get(m.id)?.(m); });
const cmd = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; esperando.set(id, r); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { result: { targetId } } = await cmd('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await cmd('Target.attachToTarget', { targetId, flatten: true });
const c = (m, p) => cmd(m, p, sessionId);
await c('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });

// Renderiza el SVG exactamente a tamaño×tamaño píxeles, con fondo transparente.
async function png(fuente, tam) {
  const html = `<body style="margin:0"><img src="data:image/svg+xml;base64,${Buffer.from(fuentes[fuente]).toString('base64')}" width="${tam}" height="${tam}" style="display:block">`;
  await c('Emulation.setDeviceMetricsOverride', { width: Math.max(tam, 64), height: Math.max(tam, 64), deviceScaleFactor: 1, mobile: false });
  await c('Page.navigate', { url: 'data:text/html;base64,' + Buffer.from(html).toString('base64') });
  await new Promise(r => setTimeout(r, 400));
  const { result } = await c('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: tam, height: tam, scale: 1 } });
  return Buffer.from(result.data, 'base64');
}

writeFileSync(join(docs, 'favicon.svg'), fuentes['favicon.svg']);
for (const [fuente, archivo, tam] of salidas) writeFileSync(join(docs, archivo), await png(fuente, tam));

// favicon.ico: cada tamaño se renderiza por separado y se guarda como PNG dentro del contenedor.
const imagenes = []; for (const t of tamanosIco) imagenes.push(await png('favicon.svg', t));
const cabecera = Buffer.alloc(6); cabecera.writeUInt16LE(1, 2); cabecera.writeUInt16LE(imagenes.length, 4);
let desplazamiento = 6 + 16 * imagenes.length;
const entradas = imagenes.map((img, i) => { const e = Buffer.alloc(16); e[0] = e[1] = tamanosIco[i]; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(img.length, 8); e.writeUInt32LE(desplazamiento, 12); desplazamiento += img.length; return e; });
writeFileSync(join(docs, 'favicon.ico'), Buffer.concat([cabecera, ...entradas, ...imagenes]));

ws.close(); chrome.kill(); rmSync(dir, { recursive: true, force: true });
console.log('íconos generados en docs/');
