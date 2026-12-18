// Lógica pura de velador (sin DOM) para sugerir qué sigue y resumir el historial.
(function (raiz) {
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  // Orden de sugerencias: se parte de la categoría donde se marcó algo más recientemente (según la fecha de lo
  // terminado) y se sigue por las categorías siguientes en el orden de la hoja, volviendo al principio al llegar
  // al final. Sin fechas, se parte de la primera categoría. En la categoría de partida se propone el pendiente que
  // sigue al último terminado (con vuelta al principio); en las demás, los pendientes desde el principio.
  // `sirve` filtra los candidatos. Sin secciones (API sin actualizar) se ordenan por título.
  function sugerencias(items, secciones, sirve = () => true) {
    const pendientes = items.filter(i => !i.visto && sirve(i));
    if (!secciones || !secciones.length) {
      return pendientes.map(i => ({ item: i, seccion: null })).sort((a, b) => a.item.titulo.localeCompare(b.item.titulo, 'es'));
    }
    const porClave = new Map(items.map(i => [i.clave, i]));
    const tiempo = i => i.visto && i.fecha ? new Date(i.fecha).getTime() : NaN;
    const datos = secciones.map(s => {
      const propios = s.claves.map(c => porClave.get(c)).filter(Boolean);
      return { nombre: s.nombre, propios, hechos: propios.filter(i => i.visto).length, total: propios.length, ultimo: -1, reciente: -Infinity };
    }).filter(d => d.total);
    let inicio = 0, mejor = -Infinity;
    datos.forEach((d, n) => d.propios.forEach((i, k) => {
      if (tiempo(i) > d.reciente) { d.reciente = tiempo(i); d.ultimo = k; }
      if (d.reciente > mejor) { mejor = d.reciente; inicio = n; }
    }));
    const vistas = new Set(), salida = [];
    for (let k = 0; k < datos.length; k++) {
      const d = datos[(inicio + k) % datos.length];
      const desde = k === 0 ? d.ultimo + 1 : 0;
      for (const i of [...d.propios.slice(desde), ...d.propios.slice(0, desde)]) {
        if (i.visto || !sirve(i) || vistas.has(i.clave)) continue;
        vistas.add(i.clave);
        salida.push({ item: i, seccion: { nombre: d.nombre, hechos: d.hechos, total: d.total } });
      }
    }
    return salida;
  }

  // Resumen de lo terminado según su fecha (hora local). Los marcados sin fecha solo se cuentan aparte.
  function historial(items, ahora = new Date(), maxRecientes = 8) {
    const hechos = items.filter(i => i.visto);
    const fechados = hechos.filter(i => i.fecha && !isNaN(new Date(i.fecha)))
      .map(i => ({ item: i, d: new Date(i.fecha) })).sort((a, b) => b.d - a.d);
    const meses = [];
    for (let k = 11; k >= 0; k--) {
      const m = new Date(ahora.getFullYear(), ahora.getMonth() - k, 1);
      meses.push({ anio: m.getFullYear(), mes: m.getMonth(), etiqueta: MESES[m.getMonth()], n: 0 });
    }
    for (const { d } of fechados) {
      const m = meses.find(x => x.anio === d.getFullYear() && x.mes === d.getMonth());
      if (m) m.n++;
    }
    const ultimos12 = meses.reduce((s, m) => s + m.n, 0);
    const primero = fechados.length ? fechados[fechados.length - 1].d : null;
    // meses transcurridos desde el primer terminado (hasta 12), para no subestimar a quien empezó hace poco
    const ventana = primero ? Math.min(12, (ahora.getFullYear() - primero.getFullYear()) * 12 + ahora.getMonth() - primero.getMonth() + 1) : 0;
    return {
      anio: ahora.getFullYear(),
      esteAnio: fechados.filter(x => x.d.getFullYear() === ahora.getFullYear()).length,
      total: hechos.length,
      sinFecha: hechos.length - fechados.length,
      meses, ultimos12,
      ritmo: ventana ? ultimos12 / ventana : 0,
      recientes: fechados.slice(0, maxRecientes).map(x => x.item),
    };
  }

  const api = { sugerencias, historial };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.logica = api;
})(globalThis);
