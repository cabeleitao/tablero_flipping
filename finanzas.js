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


  // Saldo de la cuenta corriente al cierre de cada fecha (un movimiento sin fecha cuenta como el más antiguo).
  function saldoAlCierreDe(movs, fecha) {
    var t = 0;
    (movs || []).forEach(function (m) {
      var f = m.fecha ? String(m.fecha).slice(0, 10) : '';
      if (f <= fecha) t += signoCuentaCorriente(m.tipo_movimiento) * num(m.monto);
    });
    return t;
  }

  // Controla un cambio sobre la cuenta corriente de UN actor: quitar un movimiento (por mov_id)
  // y/o agregar movimientos nuevos. Falla si el cambio deja la cuenta en negativo en alguna fecha
  // por debajo de lo que ya estaba (los negativos históricos preexistentes no se empeoran).
  //  - aporte a proyecto: tiene que haber fondos A LA FECHA del aporte
  //  - eliminar/bajar un aporte externo o devolución: no se puede si esos fondos ya se aplicaron a un proyecto o retiro
  function dma(f) { return f ? String(f).slice(0, 10).split('-').reverse().join('/') : 'sin fecha'; }
  function plata(n) { return (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-AR'); }

  // Primera violación (o null) de un cambio, comparando la cuenta antes y después, fecha por fecha.
  function primeraViolacion(antes, despues) {
    var fechas = {};
    antes.concat(despues).forEach(function (m) { fechas[m.fecha ? String(m.fecha).slice(0, 10) : ''] = 1; });
    var lista = Object.keys(fechas).sort();
    for (var i = 0; i < lista.length; i++) {
      var d = lista[i], a = saldoAlCierreDe(antes, d), b = saldoAlCierreDe(despues, d);
      if (b < -TOL && b < a - TOL) return { fecha: d, antes: a, despues: b, lista: lista };
    }
    return null;
  }

  function validarCambioCuenta(movsActor, quitarId, agregar) {
    var antes = movsActor || [];
    agregar = agregar || [];
    var despues = antes.filter(function (m) { return !(quitarId && m.mov_id === quitarId); }).concat(agregar);
    var v = primeraViolacion(antes, despues);
    if (!v) return { ok: true };
    var error;
    if (agregar.length && !quitarId) {
      // Movimiento nuevo: explicar qué falta a esa fecha y desde cuándo alcanza.
      error = 'Al ' + dma(v.fecha) + ' la cuenta tiene ' + plata(v.antes) + ' disponibles y este movimiento la dejaría en ' + plata(v.despues) + '.';
      if (agregar.length === 1) {
        var cands = v.lista.filter(function (d) { return d > v.fecha; });
        for (var i = 0; i < cands.length; i++) {
          var prueba = Object.assign({}, agregar[0], { fecha: cands[i] });
          if (!primeraViolacion(antes, antes.concat([prueba]))) { error += ' Alcanza a partir del ' + dma(cands[i]) + '.'; break; }
        }
      }
    } else if (agregar.length) {
      error = 'Con este cambio la cuenta quedaría en ' + plata(v.despues) + ' al ' + dma(v.fecha) + '. Revisá el monto o la fecha.';
    } else {
      error = 'Esos fondos ya se aplicaron a un proyecto o retiro: la cuenta quedaría en ' + plata(v.despues) + ' al ' + dma(v.fecha) + '.';
    }
    return { ok: false, fecha: v.fecha, saldoDespues: v.despues, error: error };
  }


  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  // Un proyecto sólo se puede eliminar si está vacío (sin gastos, fondos ni venta).
  function bloqueoEliminarProyecto(c) {
    var partes = [];
    if (c.gastos) partes.push(plural(c.gastos, 'gasto', 'gastos'));
    if (c.movimientos) partes.push(plural(c.movimientos, 'movimiento de fondos', 'movimientos de fondos'));
    if (c.venta) partes.push('una venta cargada');
    if (!partes.length) return null;
    return 'No se puede eliminar el proyecto: tiene ' + partes.join(', ') + '. Eliminá primero esos registros, uno por uno y con sus controles, para no perder el rastro contable.';
  }

  // Un socio, inversor o préstamo sólo se puede eliminar sin movimientos.
  function bloqueoEliminarActor(actor, movs) {
    movs = movs || [];
    if (!movs.length) return null;
    var enProyectos = movs.filter(function (m) { return m.id_proyecto; }).length;
    var externos = movs.filter(function (m) { return !m.id_proyecto && m.tipo_movimiento === 'aporte_externo'; }).length;
    var retiros = movs.filter(function (m) { return !m.id_proyecto && m.tipo_movimiento === 'retiro'; }).length;
    var partes = [];
    if (externos) partes.push(plural(externos, 'aporte externo', 'aportes externos'));
    if (retiros) partes.push(plural(retiros, 'retiro', 'retiros'));
    if (enProyectos) partes.push(plural(enProyectos, 'movimiento en proyectos', 'movimientos en proyectos'));
    return 'No se puede eliminar a ' + actor + ': tiene ' + plural(movs.length, 'movimiento', 'movimientos') + ' (' + partes.join(', ') + '). Eliminá primero sus movimientos.';
  }

  // Con el recupero ya hecho, los gastos anteriores a ese cierre no se tocan (están dentro del reparto).
  function bloqueoGastoCerrado(recuperoCompletado, fechasGasto, marcador) {
    if (!recuperoCompletado || !marcador) return null;
    var cerrado = (fechasGasto || []).some(function (f) { return !f || String(f).slice(0, 10) <= String(marcador).slice(0, 10); });
    return cerrado ? 'No se puede modificar este gasto: es anterior al cierre (' + dma(marcador) + ') y el recupero ya se repartió. Si hay que corregirlo, eliminá primero los movimientos de recupero.' : null;
  }

  // Un movimiento sin fecha se considera anterior al marcador de cierre (nunca "post-cierre" por error).
  function esPostMarcador(fecha, marcador) {
    return !!(marcador && fecha && String(fecha) > String(marcador));
  }

  root.Finanzas = {
    TOL: TOL, signoCuentaCorriente: signoCuentaCorriente, signoProyecto: signoProyecto,
    saldoPorActor: saldoPorActor, netoPorActorEnProyecto: netoPorActorEnProyecto, netoFinanciado: netoFinanciado,
    validarRefinanciacion: validarRefinanciacion, estadoFinanciamiento: estadoFinanciamiento,
    controles: controles, bloqueoEliminarProyecto: bloqueoEliminarProyecto, bloqueoEliminarActor: bloqueoEliminarActor, bloqueoGastoCerrado: bloqueoGastoCerrado, validarCambioCuenta: validarCambioCuenta, saldoAlCierreDe: saldoAlCierreDe, esPostMarcador: esPostMarcador
  };
  if (typeof module !== 'undefined') module.exports = root.Finanzas;
})(typeof window !== 'undefined' ? window : globalThis);
