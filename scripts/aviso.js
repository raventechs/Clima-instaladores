'use strict';
/* ============================================================================
   Aviso de la noche anterior · Clima para Instaladores
   Corre en GitHub Actions cada 15 minutos entre las 17:00 y las 23:59 (hora Argentina).
   - Lee avisos/{uid} (activos), decide quién toca hoy, pide el pronóstico a Open-Meteo,
     calcula el semáforo con el MISMO código de la app y manda la notificación push (FCM).
   - Nunca modifica ni borra datos de las personas: solo quita tokens de celulares que
     ya no existen y anota el envío en avisosEnvios/{uid} (colección que solo ve el servidor).
   - La clave de servicio llega por el secreto FIREBASE_SERVICE_ACCOUNT de GitHub. No está en el código.
   ============================================================================ */
const { cargarNucleo } = require('./nucleo');
const { armarMensaje } = require('./mensaje');

const VENTANA_MIN = 120;          // se puede mandar hasta 2 h después de la hora elegida (tolera demoras de GitHub)
const DIAS_DEFECTO = [1, 2, 3, 4, 5];
const TOKENS_MUERTOS = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'];

/* Argentina no usa horario de verano: siempre UTC-3 */
function ahoraAR(ms = Date.now()) {
  const d = new Date(ms - 3 * 3600 * 1000);
  return { fecha: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay() };
}
const HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;
const aMin = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };

/* ¿Le toca recibir el aviso ahora? (sin mirar la cuenta ni el envío previo) */
function leToca(doc, ahora) {
  if (!doc || doc.activo !== true || !HORA_OK.test(String(doc.hora || ''))) return false;
  if (!Array.isArray(doc.tokens) || !doc.tokens.length) return false;
  if (!Array.isArray(doc.lugares) || !doc.lugares.length) return false;
  const dias = Array.isArray(doc.dias) ? doc.dias : DIAS_DEFECTO;
  if (!dias.includes((ahora.dow + 1) % 7)) return false;           // dias = días que trabaja (el de mañana)
  const h = aMin(doc.hora);
  return ahora.min >= h && ahora.min < h + VENTANA_MIN;
}

function limpiarLugares(arr) {
  return (Array.isArray(arr) ? arr : []).slice(0, 20).map((p, i) => {
    const la = Number(p && p.la), lo = Number(p && p.lo);
    if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
    return { id: 'p' + i, nombre: String((p && p.n) || 'Localidad').slice(0, 60), region: '', lat: la, lon: lo };
  }).filter(Boolean);
}

/* Estado de la app para esta persona (mismas reglas que sanitize() de la app) */
function estadoDe(N, doc) {
  const s = N.defaults();
  if (HORA_OK.test(doc.llegada)) s.llegada = doc.llegada;
  if (/^([01]\d|2[0-4]):[0-5]\d$/.test(doc.fin)) s.fin = doc.fin;
  if ([2, 3, 4, 5].includes(Number(doc.duracion))) s.duracion = Number(doc.duracion);
  if (['sol', 'sombra', 'int'].includes(doc.tarea)) s.tarea = doc.tarea;
  if (['normal', 'altura', 'propio'].includes(doc.perfil)) s.perfil = doc.perfil;
  if (N.PRESETS[s.perfil]) s.limites = { ...N.PRESETS[s.perfil] };
  else if (doc.limites && typeof doc.limites === 'object') {
    for (const k in s.limites) { const v = doc.limites[k]; if (N.isNum(v) && v >= -30 && v <= 200) s.limites[k] = v; }
  }
  s.lugares = limpiarLugares(doc.lugares);
  s.zonas = []; s.filtro = 'all';
  return s;
}

const clave2 = p => p.lat.toFixed(2) + ',' + p.lon.toFixed(2);

/* Analiza mañana para una persona. datos: Map(clave2 -> respuesta de Open-Meteo) */
function analizarPersona(N, doc, datos) {
  const s = estadoDe(N, doc);
  if (!s.lugares.length) return null;
  N.setS(s);
  for (const k in N.WXC) delete N.WXC[k];
  let primera = null;
  s.lugares.forEach(p => { const d = datos.get(clave2(p)); if (d) { N.WXC[N.wkey(p)] = { at: Date.now(), data: d }; primera = primera || d; } });
  if (!primera) return null;
  const hoy = N.nowAt(primera).date;
  const manana = new Date(Date.parse(hoy) + 864e5).toISOString().slice(0, 10);
  const an = N.analyze(manana);
  return armarMensaje(N, an, manana, s.tarea !== 'int');
}

async function getJSON(url, intentos = 3) {
  let ult;
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      ult = new Error('Open-Meteo respondió HTTP ' + r.status);
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) { ult = e; }
    await new Promise(ok => setTimeout(ok, 2000 * (i + 1)));
  }
  throw ult;
}

async function pedirClima(N, puntos) {
  const salida = new Map();
  for (let i = 0; i < puntos.length; i += 40) {
    const lote = puntos.slice(i, i + 40);
    const q = new URLSearchParams({
      latitude: lote.map(p => p.lat.toFixed(2)).join(','), longitude: lote.map(p => p.lon.toFixed(2)).join(','),
      timezone: 'auto', forecast_days: '3', hourly: N.HOURLY
    });
    const j = await getJSON(N.CONFIG.apiClima + '?' + q.toString().replace(/%2C/g, ','));
    const arr = Array.isArray(j) ? j : [j];
    if (arr.length !== lote.length || arr.some(d => !d || !d.hourly || !Array.isArray(d.hourly.time))) throw new Error('Open-Meteo devolvió datos incompletos.');
    lote.forEach((p, k) => salida.set(clave2(p), arr[k]));
  }
  return salida;
}

async function main(adminInyectado) {
  const crudo = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!crudo || !crudo.trim()) { console.log('Falta el secreto FIREBASE_SERVICE_ACCOUNT: todavía no hay nada que hacer.'); return; }
  const admin = adminInyectado || require('firebase-admin');
  let cred;
  try { cred = JSON.parse(crudo); } catch (e) { throw new Error('FIREBASE_SERVICE_ACCOUNT no es un JSON válido.'); }
  admin.initializeApp({ credential: admin.credential.cert(cred) });
  const db = admin.firestore(), FV = admin.firestore.FieldValue;
  const N = cargarNucleo();
  const forzar = (process.env.FORZAR_UID || '').trim();
  const ahora = ahoraAR();
  console.log('Ahora (Argentina): ' + ahora.fecha + ' ' + String(Math.floor(ahora.min / 60)).padStart(2, '0') + ':' + String(ahora.min % 60).padStart(2, '0') + (forzar ? ' · prueba forzada' : ''));

  const snap = forzar ? [await db.collection('avisos').doc(forzar).get()].filter(d => d.exists) : (await db.collection('avisos').where('activo', '==', true).get()).docs;
  const candidatos = [];
  for (const d of snap) {
    const a = d.data();
    if (!forzar && !leToca(a, ahora)) continue;
    if (forzar && (!Array.isArray(a.tokens) || !a.tokens.length || !Array.isArray(a.lugares) || !a.lugares.length)) { console.log('El aviso de esa cuenta no tiene celular registrado o localidades.'); continue; }
    if (!forzar) {
      const env = await db.collection('avisosEnvios').doc(d.id).get();
      if (env.exists && env.data().fecha === ahora.fecha) continue;
    }
    // Solo cuentas con prueba vigente, clientes (demoHasta = null) o administrador
    const [u, adm] = await Promise.all([db.collection('usuarios').doc(d.id).get(), db.collection('admins').doc(d.id).get()]);
    const dh = u.exists ? u.data().demoHasta : undefined;
    const vigente = adm.exists || dh === null || (dh && typeof dh.toMillis === 'function' && dh.toMillis() > Date.now());
    if (!vigente) { console.log('Cuenta sin prueba vigente ni activación: no se envía (' + d.id.slice(0, 6) + ').'); continue; }
    candidatos.push({ uid: d.id, aviso: a });
  }
  console.log('Personas a avisar ahora: ' + candidatos.length + ' de ' + snap.length + ' avisos activos.');
  if (!candidatos.length) return;

  const unicos = new Map();
  candidatos.forEach(c => limpiarLugares(c.aviso.lugares).forEach(p => unicos.set(clave2(p), p)));
  const datos = await pedirClima(N, Array.from(unicos.values()));

  let enviados = 0, fallidos = 0;
  for (const c of candidatos) {
    try {
      const m = analizarPersona(N, c.aviso, datos);
      if (!m) { console.log('Sin datos para ' + c.uid.slice(0, 6) + ': se reintenta en la próxima corrida.'); continue; }
      const r = await admin.messaging().sendEachForMulticast({
        tokens: c.aviso.tokens.slice(0, 10),
        data: { title: m.titulo, body: m.cuerpo, url: './', tag: 'clima-' + ahora.fecha },
        webpush: { headers: { Urgency: 'high', TTL: '43200' } }
      });
      const muertos = [];
      r.responses.forEach((x, i) => { if (!x.success && x.error && TOKENS_MUERTOS.includes(x.error.code)) muertos.push(c.aviso.tokens[i]); });
      if (muertos.length) await db.collection('avisos').doc(c.uid).update({ tokens: FV.arrayRemove(...muertos) });
      if (r.successCount > 0 || muertos.length === r.responses.length) {
        await db.collection('avisosEnvios').doc(c.uid).set({ fecha: ahora.fecha, ts: FV.serverTimestamp(), ok: r.successCount, titulo: m.titulo });
      }
      enviados += r.successCount; fallidos += r.failureCount;
      console.log('Aviso ' + c.uid.slice(0, 6) + ': ' + r.successCount + ' enviado(s), ' + r.failureCount + ' fallido(s), ' + muertos.length + ' celular(es) dados de baja.');
    } catch (e) { fallidos++; console.error('Error con ' + c.uid.slice(0, 6) + ': ' + e.message); }
  }
  console.log('Listo. Enviados: ' + enviados + ' · fallidos: ' + fallidos);
  if (!enviados && fallidos) process.exitCode = 1;
}

module.exports = { ahoraAR, leToca, estadoDe, analizarPersona, limpiarLugares, clave2, main };
if (require.main === module) main().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
