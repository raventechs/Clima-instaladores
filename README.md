# Clima para Instaladores (beta) · RavenTechs

App web (PWA) que convierte el pronóstico en decisiones para instaladores independientes.

- `index.html`: la aplicación completa, con su configuración en un bloque JSON interno (`appConfig`).
- `manifest.webmanifest`, `sw.js`, `icons/`: instalación en Android y recepción del aviso (push).
- `ayuda/`: instructivo en pantalla y en PDF.
- `qa/rules/clima.rules`: reglas de Firestore (proyecto propio de esta app).
- `scripts/` y `.github/workflows/aviso.yml`: servidor del **aviso de la noche anterior** (GitHub Actions).

Semáforo: lluvia, ráfagas, sensación térmica / índice de calor e índice UV, según el modo
Pleno sol, Sombra o Interior. Los valores de fábrica están en `appConfig.perfiles`.

Publicación: GitHub Pages, rama `main`, carpeta raíz. En cada cambio subir la versión
en `index.html` (comentario y bloque `appConfig`) y en `sw.js`.

## Aviso de la noche anterior (v3.0.0)
1. El celular se registra en Firebase Cloud Messaging con la clave pública `appConfig.aviso.vapid`
   y guarda su configuración en `avisos/{uid}` (hora, días, localidades, límites, jornada, tokens).
2. Cada 15 minutos entre las 17:00 y las 23:59 (hora Argentina) corre `.github/workflows/aviso.yml`.
   `scripts/aviso.js` decide a quién le toca (hora elegida + hasta 2 h de margen, día de trabajo,
   cuenta en prueba o activada, no repetir el mismo día), pide el pronóstico a Open-Meteo, calcula el
   semáforo con **el mismo código de `index.html`** (`scripts/nucleo.js`) y envía la notificación.
3. El servidor nunca modifica ni borra datos de las personas: solo quita tokens de celulares que ya
   no existen y anota el envío en `avisosEnvios/{uid}` (colección cerrada a los clientes).
4. Pruebas: `node scripts/prueba.js` y `node scripts/prueba-servidor.js` (corren antes de cada envío;
   si fallan, no se manda nada).
5. Secreto necesario en GitHub (Settings → Secrets and variables → Actions): `FIREBASE_SERVICE_ACCOUNT`
   con el JSON de una cuenta de servicio del proyecto Firebase. Nunca va en el código.
6. Prueba manual: Actions → «Aviso de la noche anterior» → Run workflow, con el ID de cuenta en `uid`.
7. GitHub apaga los flujos programados tras 60 días sin actividad en el repositorio: cualquier cambio los reactiva.

## Pendiente antes de vender
- Licencia comercial de Open-Meteo (el plan gratuito es para uso no comercial): decidido empezar con un
  piloto de pocos instaladores y contratar la licencia cuando se justifique por volumen.
- Encender la prueba de 14 días y el aviso: completar `licencia.firebase` y `aviso.vapid` en `appConfig`,
  activar el ingreso con Google, autorizar el dominio, publicar las reglas, crear el documento
  `admins/{ID de cuenta}` del administrador y cargar el secreto `FIREBASE_SERVICE_ACCOUNT`.
- Proveedor de mapas con acuerdo comercial si crece el uso.
