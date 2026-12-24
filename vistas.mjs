// Vistas «Semana» y «Revisar viaje», filtro por operación y resumen para compartir.
import { nivelDe, textoFecha, etiquetaDia, esMedioPlazo, colorMostrado, textoPrincipal, quitarNumeroAviso, diaDe, otrosPeligros } from './vista.mjs';
import { OPERACIONES, operacionDe, afectaOperacion, destinosDeOperacion, palabraMotivo, verDesde, peorColor } from './operaciones.mjs';

const REGIONES = ['Costa', 'Sierra', 'Selva'];
const EJEMPLOS = [
  ['Cusco y Machu Picchu', ['lima', 'cusco', 'valle-sagrado', 'machu-picchu', 'cusco']],
  ['Costa sur y Arequipa', ['lima', 'paracas-ica', 'nasca', 'arequipa', 'colca', 'colca']],
  ['Norte', ['trujillo', 'trujillo', 'chiclayo', 'chiclayo', 'mancora', 'mancora']],
];

// ---------- revisar un viaje: partes sin documento ----------
const RIESGO = ['rojo', 'naranja', 'amarillo'];
const colorDe = (dia, vigente) => (dia ? colorMostrado(dia, vigente) : null);
/** Un lugar por día desde la salida. Los días que pasan del séptimo quedan sin fecha ni día. */
export function diasDelViaje({ lugares, salida, destinos, dias }) {
  return lugares.map((id, i) => {
    const destino = destinos.find((x) => x.id === id);
    const fecha = dias[salida + i] ?? null;
    return { destino, fecha, dia: fecha ? diaDe(destino, fecha) ?? null : null };
  });
}
const nombrarDia = (f, hoy) => { const e = etiquetaDia(f, hoy); return e.corto === 'Hoy' ? 'hoy' : e.corto === 'Mañana' ? 'mañana' : `el ${e.corto.toLowerCase()} ${e.numero}`; };
/** Frase del resultado, días con aviso, si hay días aún sin color y la nota de los días fuera del pronóstico. */
export function resumenViaje(lista, { vigente, hoy }) {
  const con = lista.filter((x) => RIESGO.includes(colorDe(x.dia, vigente)));
  const vacios = lista.some((x) => x.fecha && colorDe(x.dia, vigente) === null);
  const n = lista.filter((x) => !x.fecha).length;
  const donde = con.slice(0, 3).map((x) => `${nombrarDia(x.fecha, hoy)} en ${x.destino.nombre}`).join('; ');
  const resultado = !con.length ? (vacios ? 'Todavía no hay avisos publicados para este viaje.' : `Ningún aviso en los ${lista.length} días del viaje.`)
    : `${con.length} de ${lista.length} ${lista.length === 1 ? 'día' : 'días'} con aviso: ${donde}${con.length > 3 ? ` y ${con.length - 3} más` : ''}.`;
  const fuera = n ? `${n === 1 ? 'Un día queda' : `${n} días quedan`} fuera de los 7 que cubre el pronóstico.` : '';
  return { resultado, conAvisos: con.length, vacios, fuera };
}
/** Cuántos avisos tendría el viaje si sale ese día. */
export function textoSalida(lista, { vigente, hoy }) {
  const k = resumenViaje(lista, { vigente, hoy }).conAvisos;
  if (k === 0) return lista.some((x) => colorDe(x.dia, vigente) === null) ? 'aún sin avisos' : 'sin avisos';
  return k === 1 ? '1 aviso' : `${k} avisos`;
}

export function crearVistas({ estado, el, sv, senal, $, abrirFicha, elegirDia, alCambiarOperacion }) {
  const viaje = { salida: 0, lugares: [...EJEMPLOS[0][1]] }; // un lugar por cada día
  const color = (dia) => (dia ? colorMostrado(dia, estado.vigente) : null);
  const diaCorto = (f) => { const e = etiquetaDia(f, estado.hoy); return `${e.corto === 'Hoy' || e.corto === 'Mañana' ? e.corto : e.corto.slice(0, 3)} ${e.numero}`; };
  /** «. También: lluvia, huaicos»: los demás peligros del destino ese día. */
  const tambien = (dia) => { const o = estado.vigente === 'actual' ? otrosPeligros(dia) : []; return o.length ? `. También: ${o.join(', ').toLowerCase()}` : ''; };
  const diaSemana = (f) => { if (f === estado.hoy) return diaCorto(f); const t = textoFecha(f); return `${t[0].toUpperCase()}${t.slice(1, 3)} ${etiquetaDia(f, estado.hoy).numero}`; };
  const icono = (o) => sv('svg', { viewBox: '0 0 40 40', class: 'op-icono', 'aria-hidden': 'true' }, sv('path', { d: o.icono }));

  // ---------- filtro por operación ----------
  function filtro(caja, contar, fechas) {
    caja.replaceChildren(...OPERACIONES.map((o) => {
      const n = contar(o.id);
      const b = el('button', { type: 'button', class: `op${n ? '' : ' op-cero'}`, 'aria-pressed': String(estado.operacion === o.id),
        'aria-label': `${o.nombre}: ${n} ${n === 1 ? 'destino' : 'destinos'} con posible afectación` },
      icono(o), el('span', { class: 'op-nombre', text: o.nombre }),
        n ? senal(estado.vigente === 'actual' ? peorColor(estado.datos.destinos, fechas, o.id) : 'gris', 9) : null, el('span', { class: 'op-n', text: String(n) }));
      b.addEventListener('click', () => { estado.operacion = estado.operacion === o.id ? null : o.id; alCambiarOperacion(); });
      return b;
    }));
  }
  function pintarFiltroMapa() {
    const f = estado.dias[estado.dia];
    filtro($('operaciones'), (id) => destinosDeOperacion(estado.datos.destinos, f, id).length, [f]);
  }

  // ---------- semana: destinos por días ----------
  function pintarSemana() {
    const caja = $('semana');
    const ops = el('div', { class: 'ops ops-fila', role: 'group', 'aria-label': 'Filtrar por operación' });
    filtro(ops, (id) => estado.datos.destinos.filter((d) => estado.dias.some((f) => afectaOperacion(diaDe(d, f), id))).length, estado.dias);
    const nCorto = estado.dias.filter((f) => !esMedioPlazo(f, estado.hoy)).length;
    const tabla = el('table', { class: 'tabla-semana' });
    tabla.append(el('thead', {},
      el('tr', { class: 'plazos' }, el('td', {}), el('th', { colspan: nCorto, scope: 'colgroup', text: 'Corto plazo' }), el('th', { class: 'medio', colspan: estado.dias.length - nCorto, scope: 'colgroup', text: 'Medio plazo' })),
      el('tr', {}, el('td', {}), ...estado.dias.map((f) => el('th', { scope: 'col', text: diaSemana(f) })))));
    for (const r of REGIONES) {
      const cuerpo = el('tbody', {}, el('tr', { class: 'region-fila' }, el('th', { colspan: estado.dias.length + 1, scope: 'rowgroup', text: r })));
      for (const d of estado.datos.destinos.filter((x) => x.region === r)) {
        cuerpo.append(el('tr', {}, el('th', { scope: 'row', text: d.nombre }), ...estado.dias.map((f, i) => {
          const dia = verDesde(diaDe(d, f), estado.operacion);
          const c = color(dia);
          const apagado = estado.operacion && !afectaOperacion(dia, estado.operacion);
          const elegido = estado.vista === 'ficha' && estado.elegido === d.id && estado.dia === i;
          const b = el('button', { type: 'button', class: `celda celda-${c ?? 'ninguno'}${apagado ? ' apagada' : ''}`, 'aria-pressed': String(elegido),
            'aria-label': `${d.nombre}, ${textoFecha(f)}: ${nivelDe(c).palabra}. ${textoPrincipal(dia, c, { vigente: estado.vigente, esHoy: f === estado.hoy })}${tambien(dia)}` },
          senal(c, 8), el('span', { class: 'celda-texto', text: ['rojo', 'naranja', 'amarillo'].includes(c) ? palabraMotivo(dia.motivos[0]) + (otrosPeligros(dia).length ? ` +${otrosPeligros(dia).length}` : '') : '' }));
          b.addEventListener('click', () => { elegirDia(i); abrirFicha(d.id, true); pintarSemana(); });
          return el('td', {}, b);
        })));
      }
      tabla.append(cuerpo);
    }
    const o = OPERACIONES.find((x) => x.id === estado.operacion);
    caja.replaceChildren(
      el('div', { class: 'tablero-cabeza' }, el('h1', { text: 'La semana en todos los destinos' }),
        el('p', { text: o ? `Solo cuenta lo que puede afectar ${o.nombre.toLowerCase()}.` : 'Toca un cuadro para ver el detalle de ese día.' })),
      ops, tabla);
  }

  // ---------- revisar un viaje ----------
  const dias = (salida) => diasDelViaje({ lugares: viaje.lugares, salida, destinos: estado.datos.destinos, dias: estado.dias });
  const opciones = () => ({ vigente: estado.vigente, hoy: estado.hoy });

  function pintarItinerario() {
    const caja = $('itinerario');
    const lista = dias(viaje.salida);
    const r = resumenViaje(lista, opciones());
    const cambiar = (fn) => { fn(); pintarItinerario(); };

    const salidas = el('div', { class: 'salidas', role: 'group', 'aria-labelledby': 'viaje-1' }, ...estado.dias.map((f, i) => {
      const b = el('button', { type: 'button', class: 'salida', 'aria-pressed': String(i === viaje.salida) },
        el('span', { class: 'salida-dia', text: diaSemana(f) }), el('span', { class: 'salida-n', text: textoSalida(dias(i), opciones()) }));
      b.addEventListener('click', () => cambiar(() => { viaje.salida = i; }));
      return b;
    }));

    const nombresOrden = [...estado.datos.destinos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const filas = el('ol', { class: 'viaje' }, ...lista.map((x, i) => {
      const c = color(x.dia);
      const sel = el('select', { 'aria-label': `Lugar del día ${i + 1}` }, ...nombresOrden.map((d) => el('option', { value: d.id, text: d.nombre })));
      sel.value = x.destino.id;
      sel.addEventListener('change', () => cambiar(() => { viaje.lugares[i] = sel.value; }));
      const texto = x.fecha ? quitarNumeroAviso(textoPrincipal(x.dia, c, { vigente: estado.vigente, esHoy: x.fecha === estado.hoy })) : 'Fuera de los 7 días del pronóstico';
      const que = el('button', { type: 'button', class: 'viaje-que', disabled: !x.fecha }, el('span', { class: 'viaje-motivo', text: texto + (x.fecha ? tambien(x.dia) : '') }),
        x.dia?.afecta?.length ? el('span', { class: 'viaje-afecta', text: `Puede afectar: ${x.dia.afecta.join(', ').toLowerCase()}` }) : null);
      if (x.fecha) que.addEventListener('click', () => { elegirDia(estado.dias.indexOf(x.fecha)); abrirFicha(x.destino.id, true); });
      const quitar = el('button', { type: 'button', class: 'viaje-quitar', 'aria-label': `Quitar el día ${i + 1}, ${x.destino.nombre}`, disabled: lista.length === 1, text: 'Quitar' });
      quitar.addEventListener('click', () => cambiar(() => { viaje.lugares.splice(i, 1); }));
      return el('li', { class: `viaje-dia viaje-${x.fecha ? c ?? 'ninguno' : 'fuera'}` },
        el('span', { class: 'viaje-fecha' }, el('strong', { text: `Día ${i + 1}` }), el('span', { text: x.fecha ? diaSemana(x.fecha) : '' })),
        el('span', { class: 'viaje-marca' }, senal(x.fecha ? c : null, 15)), sel, que, quitar);
    }));
    const agregar = el('button', { type: 'button', class: 'viaje-agregar', disabled: lista.length >= 10, text: 'Agregar un día' });
    agregar.addEventListener('click', () => cambiar(() => { viaje.lugares.push(viaje.lugares.at(-1)); }));

    const ejemplos = el('p', { class: 'ejemplos' }, 'Viajes de ejemplo: ', ...EJEMPLOS.map(([nombre, ls]) => {
      const b = el('button', { type: 'button', class: 'enlace-claro', text: nombre });
      b.addEventListener('click', () => cambiar(() => { viaje.lugares = [...ls]; }));
      return b;
    }));

    caja.replaceChildren(
      el('div', { class: 'tablero-cabeza' }, el('h1', { text: '¿Qué avisos hay en el viaje de un grupo?' }),
        el('p', { text: 'Indica qué día sale el grupo y en qué lugar estará cada día. Verás los avisos de cada lugar en esa fecha.' })),
      ejemplos,
      el('h2', { id: 'viaje-1', text: '¿Qué día sale?' }), salidas,
      el('h2', { text: '¿Dónde estará cada día?' }), filas, agregar,
      el('p', { class: `viaje-resultado${r.conAvisos ? '' : ' sin-avisos'}`, role: 'status', text: r.resultado }),
      r.vacios ? el('p', { class: 'aclara', text: 'El círculo vacío marca los días en que todavía pueden publicarse avisos.' }) : '',
      r.fuera ? el('p', { class: 'aclara', text: r.fuera }) : '');
  }

  // ---------- resumen para compartir ----------
  function textoResumen() {
    const f = estado.dias[estado.dia];
    const l = [`VIPAC, clima y operaciones: ${textoFecha(f)}`, `Actualizado: ${textoFecha(estado.datos.generado)}`, ''];
    for (const [k, t] of [['rojo', 'Riesgo muy alto'], ['naranja', 'Riesgo alto'], ['amarillo', 'Atención']]) {
      const ds = estado.datos.destinos.filter((d) => color(diaDe(d, f)) === k);
      if (!ds.length) continue;
      l.push(`${t}:`, ...ds.map((d) => `- ${d.nombre}: ${quitarNumeroAviso(diaDe(d, f).motivos[0].texto)}${tambien(diaDe(d, f))}`), '');
    }
    const ops = OPERACIONES.map((o) => [o.nombre, destinosDeOperacion(estado.datos.destinos, f, o.id)]).filter(([, ds]) => ds.length);
    if (ops.length) l.push('Operaciones que pueden verse afectadas:', ...ops.map(([nombre, ds]) => `- ${nombre}: ${ds.map((d) => d.nombre).join(', ')}`), '');
    l.push('Fuentes: SENAMHI, MTC, Marina, ECMWF y otras oficiales.');
    return l.join('\n');
  }
  function abrirResumen() {
    const dialogo = $('resumen');
    $('resumen-texto').value = textoResumen();
    $('resumen-copiar').textContent = 'Copiar texto';
    dialogo.showModal();
  }
  $('resumen-boton').addEventListener('click', abrirResumen);
  $('resumen-cerrar').addEventListener('click', () => $('resumen').close());
  $('resumen-copiar').addEventListener('click', async () => {
    const t = $('resumen-texto');
    try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand('copy'); }
    $('resumen-copiar').textContent = 'Texto copiado';
  });

  return { pintarFiltroMapa, pintarSemana, pintarItinerario, operacionDe };
}
