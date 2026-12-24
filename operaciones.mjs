// Agrupa los servicios que cada destino tiene en riesgo («afecta») en cinco operaciones de VIPAC.
export const OPERACIONES = [
  { id: 'trenes', nombre: 'Trenes', servicios: ['Tren'],
    icono: 'M11 6h18a3 3 0 0 1 3 3v16a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V9a3 3 0 0 1 3-3ZM8 18h24M20 6v12M13 35l3-6M27 35l-3-6M14 23.5h.1M26 23.5h.1' },
  { id: 'vuelos', nombre: 'Vuelos', servicios: ['Vuelos', 'Sobrevuelos'],
    icono: 'M20 4c2 0 3 2 3 4v9l12 7v4l-12-3v7l4 3v3l-7-2-7 2v-3l4-3v-7l-12 3v-4l12-7V8c0-2 1-4 3-4Z' },
  { id: 'carreteras', nombre: 'Carreteras y traslados', servicios: ['Traslados', 'Carretera', 'Carretera de altura', 'Buses de subida'],
    icono: 'M14 4L8 36M26 4l6 32M20 7v5M20 17v6M20 28v6' },
  { id: 'agua', nombre: 'Botes y playa', servicios: ['Paseos en bote', 'Playa', 'Navegación en el Titicaca', 'Botes a los albergues', 'Botes', 'Cruceros y botes'],
    icono: 'M5 25h30l-4 9H10ZM19 5v20M19 7l11 13H19M15 12l-7 8h7' },
  { id: 'visitas', nombre: 'Visitas y caminatas', servicios: null, icono: 'M3 33L15 12l7 11 4-6 11 16ZM12 17l3 3 3-3' },
];
export function operacionDe(servicio) {
  return (OPERACIONES.find((o) => o.servicios?.includes(servicio)) ?? OPERACIONES.at(-1)).id;
}
export function afectaOperacion(dia, id) {
  return (dia?.afecta ?? []).some((s) => operacionDe(s) === id);
}
export function destinosDeOperacion(destinos, fecha, id) {
  return destinos.filter((d) => afectaOperacion(d.dias.find((x) => x.fecha === fecha), id));
}
const PALABRA = { lluvia: 'Lluvia', calor: 'Calor', viento: 'Viento', oleaje: 'Oleaje', nieve: 'Nieve', frio: 'Frío',
  huaico: 'Huaicos', rio: 'Río', aeropuerto: 'Aeropuerto', niebla: 'Niebla', tormenta: 'Tormenta', puerto: 'Puerto' };
/** Palabra corta del motivo principal, para la tabla de la semana. */
export function palabraMotivo(motivo) {
  if (!motivo) return '';
  if (motivo.fenomeno === 'via') return /tren/i.test(motivo.texto) ? 'Tren' : 'Carretera';
  if (/niebla/i.test(motivo.texto)) return 'Niebla';
  if (/tormenta/i.test(motivo.texto)) return 'Tormenta';
  return PALABRA[motivo.fenomeno] ?? 'Aviso';
}
// ---------- el día visto desde una operación: solo cuentan los motivos que la afectan ----------
const RANGO = { verde: 0, amarillo: 1, naranja: 2, rojo: 3 };
/** Servicios de un motivo. Un motivo sin «afecta» (datos anteriores) toma los del día: así nunca se esconde un riesgo. */
const serviciosDe = (m, dia) => (Array.isArray(m.afecta) ? m.afecta : dia.afecta ?? []);
/** Devuelve el día con el color, los motivos y los servicios propios de esa operación. Sin operación, el día tal cual. */
export function verDesde(dia, id) {
  if (!id || !dia) return dia;
  const motivos = (dia.motivos ?? []).filter((m) => serviciosDe(m, dia).some((s) => operacionDe(s) === id));
  const conColor = ['rojo', 'naranja', 'amarillo'].includes(dia.color);
  const color = motivos.length ? motivos.reduce((a, m) => (RANGO[m.color] > RANGO[a] ? m.color : a), 'verde') : conColor ? 'verde' : dia.color;
  return { ...dia, color, motivos, afecta: (dia.afecta ?? []).filter((s) => operacionDe(s) === id) };
}
export function peorColor(destinos, fechas, id) {
  let peor = null;
  for (const d of destinos) for (const f of fechas) {
    const v = verDesde(d.dias.find((x) => x.fecha === f), id);
    if (v?.motivos.length && (peor === null || RANGO[v.color] > RANGO[peor])) peor = v.color;
  }
  return peor;
}
