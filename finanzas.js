/* finanzas.js — reglas de doble partida del tablero (módulo compartido).
   Se carga con <script src="finanzas.js"></script> ANTES del script de cada página.
   Funciones puras: no tocan DOM ni base de datos. */
(function (root) {
  var TOL = 0.5;

  function num(x) { return parseFloat(x) || 0; }

  // Efecto de un movimiento sobre la CUENTA CORRIENTE del actor (billetera fuera de proyectos).
  function signoCuentaCorriente(tipo) {
    if (tipo === 'aporte_externo' || tipo === 'devolucion_proyecto') return 1;
    if (tipo === 'aporte_proyecto' || tipo === 'retiro') return -1;
    return 0;
  }

  // Efecto de un movimiento sobre lo INVERTIDO NETO en un proyecto.
  function signoProyecto(tipo) {
    if (tipo === 'aporte_proyecto') return 1;
    if (tipo === 'devolucion_proyecto') return -1;
    return 0;
  }

  function saldoPorActor(movs) {
    var s = {};
    (movs || []).forEach(function (m) {
      if (!m.actor) return;
      s[m.actor] = (s[m.actor] || 0) + signoCuentaCorriente(m.tipo_movimiento) * num(m.monto);
    });
    return s;
  }

  function netoPorActorEnProyecto(movsProyecto) {
    var s = {};
    (movsProyecto || []).forEach(function (m) {
      var sg = signoProyecto(m.tipo_movimiento);
      if (!sg) return;
      s[m.actor] = (s[m.actor] || 0) + sg * num(m.monto);
    });
    return s;
  }

  function netoFinanciado(movsProyecto) {
    var t = 0;
    (movsProyecto || []).forEach(function (m) { t += signoProyecto(m.tipo_movimiento) * num(m.monto); });
    return t;
  }

  // Doble partida de una refinanciación: lo que entra (fuentes nuevas) = lo que sale (devoluciones).
  // Excepción: se puede devolver SIN fuente nueva sólo hasta lo financiado de más.
  function validarRefinanciacion(devoluciones, fuentesNuevas, excedente) {
    var d = 0, f = 0;
    (devoluciones || []).forEach(function (x) { d += num(x); });
    (fuentesNuevas || []).forEach(function (x) { f += num(x); });
    if (d <= TOL && f <= TOL) return { ok: false, error: 'Marcá a quién devolverle y cargá la fuente nueva.', devuelto: d, fuentes: f };
    if (Math.abs(d - f) <= TOL) return { ok: true, devuelto: d, fuentes: f };
    if (f <= TOL) {
      if (d <= Math.max(0, num(excedente)) + TOL) return { ok: true, devuelto: d, fuentes: f };
      return { ok: false, devuelto: d, fuentes: f,
        error: 'Devolvés ' + d.toFixed(2) + ' sin fuente nueva, pero el proyecto sólo está financiado de más por ' + Math.max(0, num(excedente)).toFixed(2) + '. Cargá quién pone esa plata.' };
    }
    if (d <= TOL) return { ok: false, devuelto: d, fuentes: f, error: 'Cargás una fuente nueva por ' + f.toFixed(2) + ' pero no marcaste a quién devolverle. Falta la otra mitad de la operación.' };
    return { ok: false, devuelto: d, fuentes: f,
      error: 'No cuadra: fuentes nuevas ' + f.toFixed(2) + ' vs devoluciones ' + d.toFixed(2) + '. Tienen que ser iguales.' };
  }

  // Estado de financiamiento de un proyecto vs lo ejecutado (compra + remodelación).
  function estadoFinanciamiento(financiado, necesario) {
    var dif = financiado - necesario;
    if (necesario <= 0) return { estado: 'sin_gastos', dif: dif };
    if (dif < -TOL) return { estado: 'falta', dif: dif };
    if (dif > TOL) return { estado: 'sobra', dif: dif };
    return { estado: 'ok', dif: dif };
  }

  // Controles de coherencia (lista de textos; vacía = todo bien).
  function controles(movsTodos) {
    var out = [];
    var s = saldoPorActor(movsTodos);
    Object.keys(s).forEach(function (a) {
      if (s[a] < -TOL) out.push('Cuenta corriente negativa: ' + a + ' (' + s[a].toFixed(2) + ')');
    });
    (movsTodos || []).forEach(function (m) {
      if (!m.fecha && m.tipo_movimiento !== 'aporte_externo') out.push('Movimiento sin fecha: ' + m.actor + ' ' + m.tipo_movimiento + ' ' + num(m.monto).toFixed(2));
    });
    return out;
  }

  // Un movimiento sin fecha se considera anterior al marcador de cierre (nunca "post-cierre" por error).
  function esPostMarcador(fecha, marcador) {
    return !!(marcador && fecha && String(fecha) > String(marcador));
  }

  root.Finanzas = {
    TOL: TOL, signoCuentaCorriente: signoCuentaCorriente, signoProyecto: signoProyecto,
    saldoPorActor: saldoPorActor, netoPorActorEnProyecto: netoPorActorEnProyecto, netoFinanciado: netoFinanciado,
    validarRefinanciacion: validarRefinanciacion, estadoFinanciamiento: estadoFinanciamiento,
    controles: controles, esPostMarcador: esPostMarcador
  };
  if (typeof module !== 'undefined') module.exports = root.Finanzas;
})(typeof window !== 'undefined' ? window : globalThis);
