'use strict';
/* Prueba del flujo completo del servidor con un Firebase de mentira (sin internet):
   quién recibe, quién no, no repetir el aviso del día, dar de baja celulares muertos, cuentas vencidas. */
const assert = require('assert');
const A = require('./aviso');
const ahora = A.ahoraAR();
const hoy = ahora.fecha;
const dia = n => new Date(Date.parse(hoy) + n * 864e5).toISOString().slice(0, 10);
const hh = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

function clima() {
  const h = { time: [], temperature_2m: [], apparent_temperature: [], relative_humidity_2m: [], uv_index: [], shortwave_radiation: [], precipitation_probability: [], precipitation: [], weather_code: [], wind_speed_10m: [], wind_gusts_10m: [] };
  for (let d = 0; d < 3; d++) for (let x = 0; x < 24; x++) {
    h.time.push(dia(d) + 'T' + String(x).padStart(2, '0') + ':00');
    [21, 21, 50, 2, 200, 5, 0, 1, 10, 20].forEach((v, i) => h[Object.keys(h)[i + 1]].push(v));
  }
  return { utc_offset_seconds: -10800, hourly: h };
}
global.fetch = async url => ({ ok: true, status: 200, json: async () => { const n = (new URL(url).searchParams.get('latitude').split(',')).length; return n === 1 ? clima() : Array.from({ length: n }, clima); } });

/* Firestore de mentira */
const db = { avisos: {}, usuarios: {}, admins: {}, avisosEnvios: {} };
const log = { enviados: [], updates: [], sets: [] };
const snapDoc = (col, id) => ({ id, exists: id in db[col], data: () => db[col][id] });
const adminFalso = {
  credential: { cert: x => x }, initializeApp() {},
  firestore: Object.assign(() => ({
    collection: col => ({
      where: (campo, op, v) => ({ get: async () => ({ docs: Object.keys(db[col]).filter(id => db[col][id][campo] === v).map(id => snapDoc(col, id)) }) }),
      doc: id => ({
        get: async () => snapDoc(col, id),
        set: async d => { db[col][id] = d; log.sets.push([col, id]); },
        update: async d => { log.updates.push([col, id, d]); if (d.tokens && d.tokens.__quitar) db[col][id].tokens = db[col][id].tokens.filter(t => !d.tokens.__quitar.includes(t)); }
      })
    })
  }), { FieldValue: { serverTimestamp: () => 'TS', arrayRemove: (...a) => ({ __quitar: a }) } }),
  messaging: () => ({
    sendEachForMulticast: async m => {
      log.enviados.push(m);
      const responses = m.tokens.map(t => t === 'MUERTO'
        ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true });
      return { responses, successCount: responses.filter(r => r.success).length, failureCount: responses.filter(r => !r.success).length };
    }
  })
};
const futuro = { toMillis: () => Date.now() + 5 * 864e5 }, pasado = { toMillis: () => Date.now() - 864e5 };
const aviso = (extra = {}) => ({ activo: true, hora: hh(Math.max(0, ahora.min - 5)), dias: [0, 1, 2, 3, 4, 5, 6], tarea: 'sol', perfil: 'normal', llegada: '08:30', duracion: 3, fin: '18:00',
  lugares: [{ n: 'Morón', la: -34.65, lo: -58.62 }], tokens: ['T1'], ...extra });

(async () => {
  process.env.FIREBASE_SERVICE_ACCOUNT = '{"project_id":"x"}';
  // ahora=min del día: la hora de cada aviso es 5 min antes, así que "toca" salvo que se pase de las 23:59
  if (ahora.min < 5 || ahora.min > 23 * 60 + 50) { console.log('Prueba del servidor omitida por la hora del día (cerca de medianoche).'); return; }
  db.avisos = {
    ok1: aviso(), ok2: aviso({ tokens: ['MUERTO', 'T2'] }), cli: aviso(), adm: aviso(),
    vencida: aviso(), sinProbar: aviso(), yaEnviado: aviso(), inactivo: aviso({ activo: false }), sinCelular: aviso({ tokens: [] }),
    tarde: aviso({ hora: hh(Math.min(23 * 60 + 30, ahora.min + 40)) }), soloMuertos: aviso({ tokens: ['MUERTO'] })
  };
  db.usuarios = { ok1: { demoHasta: futuro }, ok2: { demoHasta: futuro }, cli: { demoHasta: null }, adm: {}, vencida: { demoHasta: pasado }, sinProbar: {}, yaEnviado: { demoHasta: futuro }, soloMuertos: { demoHasta: futuro } };
  db.admins = { adm: {} };
  db.avisosEnvios = { yaEnviado: { fecha: hoy } };

  await A.main(adminFalso);
  const quienes = log.enviados.map(m => m.tokens.join('+'));
  console.log('Envíos:', quienes);
  assert.strictEqual(log.enviados.length, 5, 'esperaba 5 envíos: ok1, ok2, cli, adm y soloMuertos');
  assert(log.enviados.every(m => m.data.title.startsWith('Mañana') && m.data.body && m.data.url === './'), 'forma del mensaje');
  assert(log.enviados.every(m => m.webpush.headers.TTL === '43200'));
  assert(!log.sets.some(([c, id]) => id === 'vencida' || id === 'sinProbar' || id === 'yaEnviado' || id === 'tarde' || id === 'inactivo' || id === 'sinCelular'), 'no debía enviar a esos');
  assert.deepStrictEqual(db.avisos.ok2.tokens, ['T2'], 'el celular muerto se da de baja');
  assert(db.avisosEnvios.ok1.fecha === hoy && db.avisosEnvios.soloMuertos.fecha === hoy, 'anota el envío del día');
  assert(!('vencida' in db.avisosEnvios), 'la cuenta vencida no se anota como enviada');

  // Segunda corrida el mismo día: no repite
  log.enviados.length = 0; await A.main(adminFalso);
  assert.strictEqual(log.enviados.length, 0, 'no debe repetir el aviso del mismo día');

  // Aviso forzado de prueba: ignora hora y envío previo
  process.env.FORZAR_UID = 'tarde'; db.usuarios.tarde = { demoHasta: futuro }; await A.main(adminFalso);
  assert.strictEqual(log.enviados.length, 1, 'el aviso forzado debe enviarse');
  console.log('Prueba del servidor: OK');
})().catch(e => { console.error('FALLÓ:', e.message); process.exit(1); });
