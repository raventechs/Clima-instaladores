'use strict';
/* Prueba rápida del aviso con datos inventados (no usa internet ni Firebase).
   Corre en cada ejecución del flujo: si el semáforo o el mensaje se rompen, el aviso no sale. */
const assert = require('assert');
const { cargarNucleo } = require('./nucleo');
const A = require('./aviso');

const N = cargarNucleo();
const ahora = A.ahoraAR();
const hoy = ahora.fecha;
const dia = n => new Date(Date.parse(hoy) + n * 864e5).toISOString().slice(0, 10);

/* Respuesta tipo Open-Meteo: 3 días, hora local. mod(fecha,hora) puede cambiar valores. */
function clima(mod) {
  const h = { time: [], temperature_2m: [], apparent_temperature: [], relative_humidity_2m: [], uv_index: [], shortwave_radiation: [],
    precipitation_probability: [], precipitation: [], weather_code: [], wind_speed_10m: [], wind_gusts_10m: [] };
  for (let d = 0; d < 3; d++) for (let hh = 0; hh < 24; hh++) {
    const base = { t: 21, ap: 21, rh: 50, uv: 2, rad: 200, prob: 5, mm: 0, code: 1, w: 10, g: 20 };
    Object.assign(base, mod ? mod(dia(d), hh) || {} : {});
    h.time.push(dia(d) + 'T' + String(hh).padStart(2, '0') + ':00');
    h.temperature_2m.push(base.t); h.apparent_temperature.push(base.ap); h.relative_humidity_2m.push(base.rh); h.uv_index.push(base.uv);
    h.shortwave_radiation.push(base.rad); h.precipitation_probability.push(base.prob); h.precipitation.push(base.mm);
    h.weather_code.push(base.code); h.wind_speed_10m.push(base.w); h.wind_gusts_10m.push(base.g);
  }
  return { utc_offset_seconds: -10800, hourly: h };
}
const lugar = (n, la, lo) => ({ n, la, lo });
const datos = new Map();
datos.set('-34.65,-58.62', clima());                                                                        // Morón: todo verde
datos.set('-34.70,-58.50', clima(f => f === dia(1) ? { prob: 90, mm: 3, code: 65 } : null));                  // Lanús: lluvia fuerte todo mañana
datos.set('-34.60,-58.70', clima((f, h) => f === dia(1) && h >= 13 ? { g: 50 } : null));                    // Ituzaingó: ráfagas a la tarde

const base = { activo: true, hora: '21:00', dias: [0, 1, 2, 3, 4, 5, 6], tarea: 'sol', perfil: 'normal', llegada: '08:30', duracion: 3, fin: '18:00', tokens: ['x'] };

/* 1) Todo verde en el único lugar */
let m = A.analizarPersona(N, { ...base, lugares: [lugar('Morón', -34.65, -58.62)] }, datos);
assert(m && /favorable/.test(m.titulo), 'verde: ' + JSON.stringify(m));
assert(/Morón/.test(m.cuerpo) && /08:30 a 11:30/.test(m.cuerpo), 'ventana: ' + m.cuerpo);

/* 2) Lluvia fuerte todo el día en un lugar: el lugar verde gana en el ranking */
m = A.analizarPersona(N, { ...base, lugares: [lugar('Lanús', -34.70, -58.50), lugar('Morón', -34.65, -58.62)] }, datos);
assert(/Morón/.test(m.cuerpo) && /favorable/.test(m.titulo), 'ranking: ' + JSON.stringify(m));
assert(/en verde/.test(m.cuerpo) && /a evitar|condicionada/.test(m.cuerpo), 'conteo: ' + m.cuerpo);

/* 3) Solo el lugar con lluvia fuerte */
m = A.analizarPersona(N, { ...base, lugares: [lugar('Lanús', -34.70, -58.50)] }, datos);
assert(/Mañana/.test(m.titulo) && !/favorable/.test(m.titulo), 'lluvia: ' + JSON.stringify(m));
assert(/Lanús/.test(m.cuerpo), 'lluvia lugar: ' + m.cuerpo);

/* 4) Ráfagas por la tarde: la mañana sigue siendo posible */
m = A.analizarPersona(N, { ...base, lugares: [lugar('Ituzaingó', -34.60, -58.70)] }, datos);
assert(/Ituzaingó/.test(m.cuerpo), 'rafagas: ' + JSON.stringify(m));

/* 5) Trabajo en interior */
m = A.analizarPersona(N, { ...base, tarea: 'int', lugares: [lugar('Morón', -34.65, -58.62)] }, datos);
assert(/traslado/.test(m.titulo), 'interior: ' + JSON.stringify(m));

/* 6) Sin datos para ningún lugar */
assert.strictEqual(A.analizarPersona(N, { ...base, lugares: [lugar('Nada', -10, -10)] }, datos), null);

/* 7) Cuándo le toca: hora elegida, ventana de 2 h, días de trabajo */
const t = (dow, min) => ({ fecha: hoy, dow, min });
assert(A.leToca({ ...base, lugares: [1] }, t(1, 21 * 60)), 'a la hora');
assert(A.leToca({ ...base, lugares: [1] }, t(1, 21 * 60 + 90)), 'dentro de la ventana');
assert(!A.leToca({ ...base, lugares: [1] }, t(1, 20 * 60 + 59)), 'antes de la hora');
assert(!A.leToca({ ...base, lugares: [1] }, t(1, 23 * 60 + 30)), 'fuera de ventana');
const b2 = { ...base, lugares: [1], dias: [1, 2, 3, 4, 5] };
assert(A.leToca(b2, t(0, 21 * 60)), 'domingo avisa para el lunes');
assert(!A.leToca(b2, t(5, 21 * 60)), 'viernes no avisa para el sábado');
assert(!A.leToca({ ...b2, activo: false }, t(0, 21 * 60)), 'inactivo');
assert(!A.leToca({ ...b2, tokens: [] }, t(0, 21 * 60)), 'sin celular');
assert(!A.leToca({ ...b2, hora: '9:00' }, t(0, 21 * 60)), 'hora mal escrita');
assert.deepStrictEqual(A.ahoraAR(Date.UTC(2026, 11, 8, 0, 30)), { fecha: '2026-12-07', min: 21 * 60 + 30, dow: 1 }, 'zona horaria');

/* 8) Perfil de fábrica siempre vigente aunque lleguen límites viejos */
const e = A.estadoDe(N, { ...base, perfil: 'altura', limites: { heatY: 99 }, lugares: [lugar('a', -34, -58)] });
assert.strictEqual(e.limites.heatY, N.PRESETS.altura.heatY);

console.log('Prueba del aviso: OK (' + new Date().toISOString().slice(0, 10) + ')');
