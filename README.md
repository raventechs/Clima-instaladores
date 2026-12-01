# Clima para Instaladores (beta) · RavenTechs

App web (PWA) que convierte el pronóstico en decisiones para instaladores independientes.

- `index.html`: la aplicación completa, con su configuración en un bloque JSON interno.
- `manifest.webmanifest`, `sw.js`, `icons/`: instalación en Android.
- `ayuda/`: instructivo en pantalla y en PDF.
- `qa/rules/clima.rules`: reglas de Firestore (proyecto propio de esta app).

Semáforo: lluvia, ráfagas, sensación térmica / índice de calor e índice UV, según el modo
Pleno sol, Sombra o Interior. Los valores de fábrica están en `appConfig.perfiles`.

Publicación: GitHub Pages, rama `main`, carpeta raíz. En cada cambio subir la versión
en `index.html` (comentario y bloque `appConfig`) y en `sw.js`.

## Pendiente antes de vender
- Licencia comercial de Open-Meteo (el plan gratuito es para uso no comercial).
- Encender la prueba de 14 días: completar `licencia.firebase` y `licencia.waVentas` en `appConfig`,
  activar el ingreso con Google, autorizar el dominio, publicar las reglas y crear el documento
  `admins/{ID de cuenta}` del administrador.
- Proveedor de mapas con acuerdo comercial si crece el uso.
