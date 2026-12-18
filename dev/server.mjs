// Desarrollo local: sirve docs/ y corre api/Codigo.js contra datos de ejemplo en memoria.
import http from 'node:http';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { extname, join, basename } from 'node:path';

const raiz = join(import.meta.dirname, '..');
const TOKEN = 'token-de-desarrollo-solo-local-0000';
const hojas = {
  'películas': [
    ['', 'Terror', '', '', ''],
    [false, 'The Shining', 'Stanley Kubrick', 1980, ''],
    [true, 'Night of the Living Dead', 'George A. Romero', 1968, ''],
    [false, 'Hereditary', 'Ari Aster', 2018, ''],
    ['', '', '', '', ''],
    ['', 'Stanley Kubrick', '', '', ''],
    [false, 'The Shining', 'Stanley Kubrick', 1980, ''],
    [false, 'Barry Lyndon', 'Stanley Kubrick', 1975, ''],
  ],
  libros: [
    ['', 'Poesía', '', '', ''],
    [false, 'Desolación', 'Gabriela Mistral', 1922, ''],
    [true, 'Poemas y antipoemas', 'Nicanor Parra', 1954, ''],
    [false, 'Residencia en la tierra', 'Pablo Neruda', 1933, ''],
  ],
};
const hoja = filas => ({
  getLastRow: () => 4 + filas.length,
  getRange: () => ({ getValues: () => filas.map(f => [...f]) }),
  getRangeList: refs => ({ setValue: v => refs.forEach(r => { filas[+r.slice(1) - 5][r[0] === 'A' ? 0 : 4] = v; }) }),
});
const ctx = vm.createContext({
  Date,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => k === 'TOKEN' ? TOKEN : 'demo' }) },
  SpreadsheetApp: { flush() {}, openById: () => ({ getSheetByName: n => hojas[n] ? hoja(hojas[n]) : null }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: { MimeType: {}, createTextOutput: t => ({ t, setMimeType() { return this; } }) },
});
vm.runInContext(readFileSync(join(raiz, 'api/Codigo.js'), 'utf8'), ctx);
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const puerto = process.env.PORT || 5173;
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api') {
    let contents = '';
    req.on('data', c => contents += c).on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(ctx.doPost({ postData: { contents } }).t);
    });
    return;
  }
  const nombre = basename(new URL(req.url, 'http://x').pathname) || 'index.html';
  try {
    const b = readFileSync(join(raiz, 'docs', nombre));
    res.writeHead(200, { 'Content-Type': tipos[extname(nombre)] }); res.end(b);
  } catch { res.writeHead(404); res.end(); }
}).listen(puerto, '127.0.0.1', () =>
  console.log(`velador (demo): http://localhost:${puerto}\nURL de la API:  http://localhost:${puerto}/api\nToken:          ${TOKEN}`));
