'use strict';
/* Carga el semáforo REAL de la app (index.html) para que el aviso de la noche y la pantalla
   digan siempre lo mismo. Toma el código de la app hasta el bloque del mapa y lo ejecuta aislado,
   con el mínimo de piezas simuladas (sin pantalla, sin datos del dispositivo). */
const fs = require('fs'), path = require('path'), vm = require('vm');

function cargarNucleo(rutaHtml) {
  const html = fs.readFileSync(rutaHtml || path.join(__dirname, '..', 'index.html'), 'utf8');
  const cfg = /<script type="application\/json" id="appConfig">([\s\S]*?)<\/script>/.exec(html);
  const ini = html.indexOf("<script>\n'use strict';");
  const fin = html.indexOf('/* ============ MAPA ============ */');
  if (!cfg || ini < 0 || fin < 0 || fin < ini) throw new Error('No se pudo leer el semáforo de index.html (cambió la estructura).');
  const mem = {};
  const ctx = {
    console, Date, Math, JSON, URLSearchParams, setTimeout, clearTimeout, AbortController,
    document: { getElementById: id => (id === 'appConfig' ? { textContent: cfg[1] } : {}) },
    localStorage: { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } },
    addEventListener() {}, navigator: { onLine: true }
  };
  vm.createContext(ctx);
  vm.runInContext(
    html.slice(ini + 9, fin) +
    `;globalThis.__n={analyze,defaults,wkey,nowAt,reasonText,hm,mins,fnum,isNum,PRESETS,CONFIG,HOURLY,ST,WXC,setS(v){S=v}}`,
    ctx, { filename: 'index.html(semaforo)' });
  return ctx.__n;
}
module.exports = { cargarNucleo };
