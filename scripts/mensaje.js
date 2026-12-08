'use strict';
/* Arma el texto del aviso de mañana a partir del análisis de la app. */
const WD = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function nombreDia(fecha) {
  const d = new Date(fecha + 'T12:00:00Z');
  return WD[d.getUTCDay()] + ' ' + d.getUTCDate();
}

/* an = resultado de analyze(fecha); ext = true si el trabajo es exterior (sol/sombra) */
function armarMensaje(N, an, fecha, ext) {
  const lista = an.ranked;
  const est = r => (ext ? r.st : (r.intSt || 'u'));
  const cuenta = { g: 0, y: 0, r: 0, u: 0 };
  lista.forEach(r => { cuenta[est(r)]++; });
  const total = lista.length;
  const dia = nombreDia(fecha);
  const top = lista[0];
  if (!top) return null;
  const ventana = r => (r.win ? N.hm(r.win.s) + ' a ' + N.hm(r.win.end) : '');
  const motivo = r => {
    const rz = ext ? (r.sum && r.sum.reasons[0]) : (r.trip && r.trip.reasons[0]);
    return rz ? N.reasonText(rz) : '';
  };
  const conteo = total > 1
    ? [cuenta.g ? cuenta.g + ' en verde' : '', cuenta.y ? cuenta.y + ' condicionada' + (cuenta.y > 1 ? 's' : '') : '',
       cuenta.r ? cuenta.r + ' a evitar' : '', cuenta.u ? cuenta.u + ' sin datos' : ''].filter(Boolean).join(' · ')
    : '';
  const es = est(top);
  let titulo, cuerpo;
  if (ext) {
    if (es === 'g') {
      titulo = 'Mañana ' + dia + ': día favorable ✓';
      cuerpo = 'Mejor: ' + top.p.nombre + (top.win ? ', de ' + ventana(top) : '') + '.';
    } else if (es === 'y') {
      titulo = 'Mañana ' + dia + ': condicionado !';
      cuerpo = 'Mejor opción: ' + top.p.nombre + (top.win ? ', de ' + ventana(top) : '') + '. ' + motivo(top);
    } else if (es === 'r') {
      titulo = 'Mañana ' + dia + ': evitar exteriores ✕';
      cuerpo = top.p.nombre + ': ' + motivo(top);
    } else {
      titulo = 'Mañana ' + dia + ': sin datos suficientes';
      cuerpo = 'No pudimos confirmar el pronóstico. Revisalo en la app antes de salir.';
    }
  } else {
    if (es === 'g') { titulo = 'Mañana ' + dia + ': traslado tranquilo ✓'; cuerpo = 'Sin inconvenientes previstos para llegar a ' + top.p.nombre + '.'; }
    else if (es === 'y') { titulo = 'Mañana ' + dia + ': ojo con el traslado !'; cuerpo = top.p.nombre + ': ' + motivo(top); }
    else { titulo = 'Mañana ' + dia + ': sin datos suficientes'; cuerpo = 'Revisalo en la app antes de salir.'; }
  }
  if (conteo) cuerpo += ' (' + conteo + ')';
  return { titulo: titulo.slice(0, 80), cuerpo: cuerpo.replace(/\s+/g, ' ').trim().slice(0, 220) };
}
module.exports = { armarMensaje, nombreDia };
