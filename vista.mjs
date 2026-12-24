// Funciones puras de la página: no tocan el navegador, se prueban con node --test.

export const NIVELES = {
  rojo: { rango: 5, palabra: 'Riesgo muy alto', forma: 'octogono' },
  naranja: { rango: 4, palabra: 'Riesgo alto', forma: 'triangulo' },
  amarillo: { rango: 3, palabra: 'Atención', forma: 'rombo' },
  gris: { rango: 2, palabra: 'Sin datos', forma: 'anillo' },
  verde: { rango: 1, palabra: 'Sin avisos importantes', forma: 'circulo' },
};
export const SIN_COLOR = { rango: 0, palabra: 'Sin color todavía', forma: 'punto' };

const HORA = 3600 * 1000;
const LIMA = -5 * HORA;
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

function ms(fecha) {
  if (fecha instanceof Date) return fecha.getTime();
  if (typeof fecha === 'number') return fecha;
  if (typeof fecha !== 'string') return NaN;
  return Date.parse(fecha);
}

/** "actual" si los datos tienen 20 horas o menos; si no, o si la fecha no se entiende, "antiguo". */
export function vigencia(generadoIso, ahora) {
  const g = ms(generadoIso);
  const a = ms(ahora);
  if (!Number.isFinite(g) || !Number.isFinite(a)) return 'antiguo';
  return a - g > 20 * HORA ? 'antiguo' : 'actual';
}

/** Día "YYYY-MM-DD" en Lima (UTC-5, sin horario de verano), sin depender del equipo. */
export function diaLima(fecha) {
  const t = ms(fecha);
  if (!Number.isFinite(t)) return '';
  return new Date(t + LIMA).toISOString().slice(0, 10);
}

/** "martes 15 de diciembre" para un día; con hora, "martes 15 de diciembre, 11:30" en hora de Lima. */
export function textoFecha(iso) {
  if (typeof iso !== 'string') return '';
  const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const t = soloDia ? Date.parse(`${iso}T00:00:00Z`) : Date.parse(iso) + LIMA;
  if (!Number.isFinite(t)) return '';
  const f = new Date(t);
  const base = `${DIAS[f.getUTCDay()]} ${f.getUTCDate()} de ${MESES[f.getUTCMonth()]}`;
  if (soloDia) return base;
  const hh = String(f.getUTCHours()).padStart(2, '0');
  const mm = String(f.getUTCMinutes()).padStart(2, '0');
  return `${base}, ${hh}:${mm}`;
}

/** Etiqueta corta del selector de días. */
export function etiquetaDia(fecha, hoy) {
  const t = Date.parse(`${fecha}T00:00:00Z`);
  const h = Date.parse(`${hoy}T00:00:00Z`);
  const f = new Date(t);
  const diferencia = Math.round((t - h) / (24 * HORA));
  let corto;
  if (diferencia === 0) corto = 'Hoy';
  else if (diferencia === 1) corto = 'Mañana';
  else {
    const n = DIAS[f.getUTCDay()] ?? '';
    corto = n.charAt(0).toUpperCase() + n.slice(1);
  }
  return { corto, numero: f.getUTCDate() };
}

/** Lon/lat a coordenadas del dibujo. caja = { oeste, este, norte, sur, ancho, alto }. */
export function proyectar(lon, lat, caja) {
  return {
    x: ((lon - caja.oeste) / (caja.este - caja.oeste)) * caja.ancho,
    y: ((caja.norte - lat) / (caja.norte - caja.sur)) * caja.alto,
  };
}

/** Caja de dibujo a partir de [oeste, sur, este, norte], con la proporción corregida por la latitud. */
export function crearCaja([oeste, sur, este, norte], ancho) {
  const latMedia = ((norte + sur) / 2) * (Math.PI / 180);
  const alto = Math.round((ancho * (norte - sur)) / ((este - oeste) * Math.cos(latMedia)));
  return { oeste, este, norte, sur, ancho, alto };
}

function redondo(n) {
  return Math.round(n * 10) / 10;
}

/** Trazo SVG ("d") de un Polygon o MultiPolygon de GeoJSON. */
export function caminoSvg(geometria, caja) {
  if (!geometria || !Array.isArray(geometria.coordinates)) return '';
  const poligonos = geometria.type === 'Polygon' ? [geometria.coordinates]
    : geometria.type === 'MultiPolygon' ? geometria.coordinates : [];
  let d = '';
  for (const poligono of poligonos) {
    for (const anillo of poligono) {
      const puntos = anillo.slice();
      const [a, b] = [puntos[0], puntos[puntos.length - 1]];
      if (puntos.length > 1 && a[0] === b[0] && a[1] === b[1]) puntos.pop();
      puntos.forEach(([lon, lat], i) => {
        const p = proyectar(lon, lat, caja);
        d += `${i ? 'L' : 'M'}${redondo(p.x)} ${redondo(p.y)}`;
      });
      d += 'Z';
    }
  }
  return d;
}

/** Color que se muestra: con datos antiguos todo es gris; un color desconocido nunca pasa por verde. */
export function colorMostrado(dia, vigente) {
  if (vigente !== 'actual') return 'gris';
  if (!dia) return 'gris';
  if (dia.color === null) return null;
  return Object.hasOwn(NIVELES, dia.color) ? dia.color : 'gris';
}

export function nivelDe(color) {
  return color === null ? SIN_COLOR : NIVELES[color] ?? NIVELES.gris;
}

export function diaDe(destino, fecha) {
  return (destino?.dias ?? []).find((x) => x.fecha === fecha);
}

/** Destinos de más a menos riesgo. Mi zona va primero. No cambia la lista original. */
export function ordenarDestinos(destinos, zona, fecha, vigente = 'actual') {
  const enZona = new Set(Array.isArray(zona) ? zona : []);
  const rango = (d) => {
    const dia = diaDe(d, fecha);
    if (!dia) return -1;
    return nivelDe(colorMostrado(dia, vigente)).rango;
  };
  return destinos
    .map((d) => ({ d, z: enZona.has(d.id) ? 1 : 0, r: rango(d) }))
    .sort((a, b) => b.z - a.z || b.r - a.r || String(a.d.nombre).localeCompare(String(b.d.nombre), 'es'))
    .map((x) => x.d);
}

/** Cantidad de destinos por color en un día. "ninguno" = sin color (solo pronóstico). */
export function contarColores(destinos, fecha, vigente) {
  const c = { rojo: 0, naranja: 0, amarillo: 0, gris: 0, verde: 0, ninguno: 0 };
  for (const d of destinos) {
    const color = colorMostrado(diaDe(d, fecha), vigente);
    if (color === null) c.ninguno++;
    else c[color]++;
  }
  return c;
}

/** null si el archivo sirve; si no, una frase que explica el problema. */
export function validarDatos(d) {
  if (!d || typeof d !== 'object') return 'El archivo de datos está vacío.';
  if (!Array.isArray(d.dias) || d.dias.length === 0) return 'El archivo de datos no trae los días.';
  if (!Array.isArray(d.destinos) || d.destinos.length === 0) return 'El archivo de datos no trae destinos.';
  for (const x of d.destinos) {
    if (!x || typeof x.id !== 'string' || typeof x.nombre !== 'string') return 'Hay un destino sin nombre.';
    if (!Number.isFinite(x.lat) || !Number.isFinite(x.lon)) return `Falta la ubicación de ${x.nombre}.`;
    if (!Array.isArray(x.dias)) return `Faltan los días de ${x.nombre}.`;
  }
  return null;
}

/** Solo enlaces https. */
export function enlaceSeguro(url) {
  if (typeof url !== 'string') return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' ? url.trim() : null;
  } catch {
    return null;
  }
}

/** Aparta puntos que quedan muy juntos hasta que estén a distMin o más. Devuelve copias. */
export function separar(puntos, distMin, vueltas = 200) {
  const p = puntos.map((q) => ({ ...q }));
  for (let v = 0; v < vueltas; v++) {
    let movido = false;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        let dx = p[j].x - p[i].x;
        let dy = p[j].y - p[i].y;
        let d = Math.hypot(dx, dy);
        if (d >= distMin) continue;
        if (d < 1e-6) {
          const ang = (i * 2.399963 + j) % (2 * Math.PI); // ángulo fijo, no azar: el resultado se repite
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          d = 1;
        }
        const empuje = (distMin - d) / 2 + 0.01;
        const ux = dx / d;
        const uy = dy / d;
        p[i].x -= ux * empuje;
        p[i].y -= uy * empuje;
        p[j].x += ux * empuje;
        p[j].y += uy * empuje;
        movido = true;
      }
    }
    if (!movido) break;
  }
  return p;
}

const SIMBOLOS = [
  [/thunder/, 'Tormenta', 'tormenta'],
  [/heavyrainshowers/, 'Chubascos fuertes', 'lluvia'],
  [/lightrainshowers/, 'Chubascos ligeros', 'lluvia'],
  [/rainshowers/, 'Chubascos', 'lluvia'],
  [/heavyrain/, 'Lluvia fuerte', 'lluvia'],
  [/lightrain/, 'Lluvia ligera', 'lluvia'],
  [/rain/, 'Lluvia', 'lluvia'],
  [/sleet/, 'Aguanieve', 'nieve'],
  [/snow/, 'Nieve', 'nieve'],
  [/fog/, 'Niebla', 'niebla'],
  [/clearsky/, 'Despejado', 'sol'],
  [/fair/, 'Poco nublado', 'sol-nube'],
  [/partlycloudy/, 'Parcialmente nublado', 'sol-nube'],
  [/cloudy/, 'Nublado', 'nube'],
];

/** Descripción en español del símbolo del pronóstico y el dibujo que le toca. */
export function textoSimbolo(codigo) {
  if (typeof codigo === 'string') {
    for (const [re, texto, dibujo] of SIMBOLOS) if (re.test(codigo)) return { texto, dibujo };
  }
  return { texto: 'Sin descripción', dibujo: 'nada' };
}

const CLAVE_ZONA = 'vipac-mi-zona';

/** Lee Mi zona. Si el navegador no deja guardar, guardable = false y no lanza errores. */
export function leerZona(almacen) {
  try {
    if (!almacen) return { ids: [], guardable: false };
    const crudo = almacen.getItem(CLAVE_ZONA);
    if (crudo === null) return { ids: [], guardable: true };
    let lista;
    try {
      lista = JSON.parse(crudo);
    } catch {
      return { ids: [], guardable: true };
    }
    const ids = Array.isArray(lista) ? lista.filter((x) => typeof x === 'string') : [];
    return { ids, guardable: true };
  } catch {
    return { ids: [], guardable: false };
  }
}

export function guardarZona(almacen, ids) {
  try {
    if (!almacen) return false;
    almacen.setItem(CLAVE_ZONA, JSON.stringify(ids));
    return true;
  } catch {
    return false;
  }
}

function poligono(lados, radio, giro) {
  let d = '';
  for (let i = 0; i < lados; i++) {
    const a = giro + (i * 2 * Math.PI) / lados;
    d += `${i ? 'L' : 'M'}${redondo(radio * Math.cos(a))} ${redondo(radio * Math.sin(a))}`;
  }
  return `${d}Z`;
}

function circulo(r) {
  return `M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`;
}

/** Trazo del marcador, centrado en 0,0. Cada nivel tiene una forma distinta. */
export function trazoForma(forma, t) {
  switch (forma) {
    case 'circulo': return circulo(t);
    case 'triangulo': return poligono(3, t * 1.35, -Math.PI / 2);
    case 'rombo': return poligono(4, t * 1.3, -Math.PI / 2);
    case 'octogono': return poligono(8, t * 1.2, Math.PI / 8);
    case 'punto': return circulo(t * 0.6);
    default: return circulo(t * 1.001);
  }
}

/**
 * Caja geográfica para un recuadro ampliado: misma escala en ambos ejes (k corrige la longitud)
 * y los destinos dentro del área interior (recuadro menos el margen). Coordenadas relativas al recuadro.
 */
export function cajaRecuadro(destinos, recuadro, margen = 40, k = 0.97) {
  const lons = destinos.map((d) => d.lon);
  const lats = destinos.map((d) => d.lat);
  const dlon = Math.max(Math.max(...lons) - Math.min(...lons), 0.01);
  const dlat = Math.max(Math.max(...lats) - Math.min(...lats), 0.01);
  const s = Math.min((recuadro.ancho - 2 * margen) / (dlon * k), (recuadro.alto - 2 * margen) / dlat);
  const cx = (Math.max(...lons) + Math.min(...lons)) / 2;
  const cy = (Math.max(...lats) + Math.min(...lats)) / 2;
  return {
    oeste: cx - recuadro.ancho / 2 / (s * k), este: cx + recuadro.ancho / 2 / (s * k),
    norte: cy + recuadro.alto / 2 / s, sur: cy - recuadro.alto / 2 / s,
    ancho: recuadro.ancho, alto: recuadro.alto,
  };
}

function numero(n) {
  const r = Math.round(n * 10) / 10;
  return String(r).replace('.', ',');
}

/** Cifra del destino sobre el mapa, como en una carta del tiempo. null si no hay dato o el modo es riesgo. */
export function etiquetaMapa(dia, modo, { medio = false, conProbabilidad = false } = {}) {
  if (!dia) return null;
  if (modo === 'lluvia') {
    // Medio plazo: solo el porcentaje de llegar al límite; nunca milímetros.
    if (medio) return Number.isFinite(dia.probLimite?.pct) ? `${dia.probLimite.pct} %` : null;
    if (!Number.isFinite(dia.lluviaMm)) return null;
    const mm = `${numero(dia.lluviaMm)} mm`;
    return conProbabilidad && Number.isFinite(dia.probLluvia) ? `${mm} (${dia.probLluvia} %)` : mm;
  }
  if (modo === 'temperatura') {
    if (!Number.isFinite(dia.tmax) || !Number.isFinite(dia.tmin)) return null;
    return `${Math.round(dia.tmax)}°`;
  }
  return null;
}

function nombres(lista) {
  if (lista.length === 1) return lista[0];
  return `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
}

function sujeto(lista) {
  // Hasta 2 nombres se dicen; más, se cuentan.
  if (lista.length <= 2) return { texto: nombres(lista), plural: lista.length > 1 };
  return { texto: `${lista.length} destinos`, plural: true };
}

/** Cómo llamar al día en la frase: Hoy, Mañana o «El jueves 17». */
function cabezaDia(fecha, hoy) {
  const e = etiquetaDia(fecha, hoy);
  if (e.corto === 'Hoy' || e.corto === 'Mañana') return e.corto;
  return `El ${e.corto.toLowerCase()} ${e.numero}`;
}

function diasEntre(desde, hasta) {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / (24 * HORA));
}

function cuenta(n, uno = 'un destino') {
  return n === 1 ? uno : `${n} destinos`;
}

/**
 * Oración que resume el día, para el titular. Desde el cuarto día (hoy + 3) todavía pueden
 * publicarse avisos: la frase no suena definitiva. Nunca deja dos cifras seguidas.
 */
export function fraseDelDia(destinos, fecha, hoy, vigente = 'actual') {
  const dia = cabezaDia(fecha, hoy);
  const terminaEnCifra = /\d$/.test(dia);
  const provisional = diasEntre(hoy, fecha) >= 3;
  const por = { rojo: [], naranja: [], amarillo: [], gris: [], verde: [], ninguno: [] };
  for (const d of destinos) {
    const c = colorMostrado(diaDe(d, fecha), vigente);
    por[c === null ? 'ninguno' : c].push(d.nombre);
  }
  const conColor = destinos.length - por.ninguno.length;
  if (conColor > 0 && por.gris.length === conColor) return `${dia} faltan datos de todos los destinos.`;
  const r = por.rojo.length;
  const n = por.naranja.length;

  let frase;
  if (provisional) {
    // Medio plazo: «Para el viernes 18…». Nunca dos cifras seguidas.
    const para = dia.replace(/^El /, 'Para el ');
    const a = por.amarillo.length;
    if (r) {
      frase = `${para} hay ${cuenta(r)} con riesgo muy alto`;
      if (n === 1) frase += ' y otro con riesgo alto';
      else if (n > 1) frase += ` y otros ${n} con riesgo alto`;
      frase += '.';
    } else if (n) {
      frase = `${para} hay ${cuenta(n)} con riesgo alto.`;
    } else if (a === 1) {
      frase = `${para}, un destino pide atención.`;
    } else if (a > 1) {
      frase = `${para} piden atención ${a} destinos.`;
    } else {
      frase = `${para} todavía no hay avisos de riesgo.`;
    }
  } else if (destinos.length > 0 && conColor === 0) {
    return `${dia} solo hay pronóstico del tiempo, sin colores de riesgo.`;
  } else if (r || n) {
    const lista = r ? por.rojo : por.naranja;
    const nivel = r ? 'riesgo muy alto' : 'riesgo alto';
    const s = sujeto(lista);
    if (!s.plural || lista.length <= 2 || !terminaEnCifra) {
      frase = `${dia}, ${s.texto} ${s.plural ? 'tienen' : 'tiene'} ${nivel}`;
      if (r && n === 1) frase += ' y otro destino, riesgo alto';
      else if (r && n > 1) frase += ` y otros ${n} destinos, riesgo alto`;
    } else {
      // «El jueves 17, 4 destinos» juntaría dos cifras: se dice «El jueves 17 hay 4 destinos».
      frase = `${dia} hay ${lista.length} destinos con ${nivel}`;
      if (r && n === 1) frase += ' y otro con riesgo alto';
      else if (r && n > 1) frase += ` y otros ${n} con riesgo alto`;
    }
    frase += '.';
  } else if (por.amarillo.length) {
    const a = por.amarillo.length;
    // Con destinos sin datos no se puede decir «ningún destino»: solo de los que tienen datos.
    frase = por.gris.length
      ? `${dia}, entre los destinos con datos, ninguno tiene riesgo; ${a} ${a === 1 ? 'pide' : 'piden'} atención.`
      : `${dia} ningún destino tiene riesgo; ${a} ${a === 1 ? 'pide' : 'piden'} atención.`;
  } else {
    frase = por.gris.length
      ? `${dia}, entre los destinos con datos, ninguno tiene avisos importantes.`
      : `${dia} ningún destino tiene avisos importantes.`;
  }
  if (por.gris.length) {
    const g = por.gris.length;
    frase += g === 1 ? ' De un destino faltan datos.' : ` De ${g} destinos faltan datos.`;
  }
  return frase;
}

// Sin uso en la página desde la propuesta aprobada (15/12/2026); se conserva porque tiene prueba.
/** Por región: cuántos destinos hay y cuántos tienen riesgo alto o muy alto ese día. */
export function contarRegiones(destinos, fecha, vigente) {
  const r = {};
  for (const d of destinos) {
    const k = d.region;
    r[k] ??= { total: 0, riesgo: 0 };
    r[k].total++;
    const c = colorMostrado(diaDe(d, fecha), vigente);
    if (c === 'rojo' || c === 'naranja') r[k].riesgo++;
  }
  return r;
}

// Escala de temperatura: azul (frío), celeste, claro, arena y magenta (calor). No usa colores de riesgo.
const ESCALA_T = [[-5, [53, 64, 143]], [5, [59, 127, 192]], [14, [98, 184, 201]], [22, [232, 237, 220]],
  [29, [235, 201, 154]], [36, [196, 71, 127]]];

// Sin uso en la página desde la propuesta aprobada (15/12/2026); se conserva porque tiene prueba.
export function colorTemperatura(t) {
  if (!Number.isFinite(t)) return null;
  const v = Math.min(ESCALA_T[ESCALA_T.length - 1][0], Math.max(ESCALA_T[0][0], t));
  let i = 0;
  while (i < ESCALA_T.length - 2 && v > ESCALA_T[i + 1][0]) i++;
  const [t0, c0] = ESCALA_T[i];
  const [t1, c1] = ESCALA_T[i + 1];
  const f = (v - t0) / (t1 - t0);
  return `#${c0.map((c, j) => Math.round(c + (c1[j] - c) * f).toString(16).padStart(2, '0')).join('')}`;
}

/** Cantidad de gotas animadas alrededor de un destino según los milímetros del día. */
export function gotasLluvia(mm) {
  if (!Number.isFinite(mm) || mm < 0.1) return 0;
  return Math.min(90, Math.round(8 + 18 * Math.log2(1 + mm)));
}

// Sin uso en la página desde la propuesta aprobada (15/12/2026); se conserva porque tiene prueba.
/** Mar bajo el nivel del mar; costa hasta que el relieve pasa de 1000 m; sierra mientras siga alto; selva después. */
export function regionesPerfil(puntos) {
  if (!Array.isArray(puntos) || puntos.length < 2) return null;
  const altos = puntos.map(([, m], i) => (m > 1000 ? i : -1)).filter((i) => i >= 0);
  if (!altos.length) return null;
  const i0 = Math.max(0, puntos.findIndex(([, m]) => m >= 0));
  const i1 = altos[0];
  const i2 = Math.min(altos[altos.length - 1] + 1, puntos.length - 1);
  const lon = (i) => puntos[i][0];
  const r = {
    Costa: { desde: lon(i0), hasta: lon(i1) },
    Sierra: { desde: lon(i1), hasta: lon(i2) },
    Selva: { desde: lon(i2), hasta: lon(puntos.length - 1) },
  };
  if (i0 > 0) r.Mar = { desde: lon(0), hasta: lon(i0) };
  return r;
}

// Sin uso en la página desde la propuesta aprobada (15/12/2026); se conserva porque tiene prueba.
/** Trazo del perfil del relieve: { linea, relleno, nivelMar, x(lon) }. Incluye el fondo marino si lo hay. */
export function trazoPerfil(puntos, ancho, alto) {
  if (!Array.isArray(puntos) || puntos.length < 2) return null;
  const lon0 = puntos[0][0];
  const lon1 = puntos[puntos.length - 1][0];
  const max = Math.max(...puntos.map(([, m]) => m), 1);
  const min = Math.min(...puntos.map(([, m]) => m), 0);
  const x = (lon) => redondo(((lon - lon0) / (lon1 - lon0)) * ancho);
  const y = (m) => redondo(alto - 4 - ((m - min) / (max - min)) * (alto - 12));
  const linea = puntos.map(([lon, m], i) => `${i ? 'L' : 'M'}${x(lon)} ${y(m)}`).join('');
  return { linea, relleno: `${linea}L${ancho} ${alto}L0 ${alto}Z`, nivelMar: y(0), x };
}

/**
 * Vista (viewBox) que llena el contenedor y deja el foco entero y centrado en la zona libre.
 * foco en unidades del mapa; contenedor y libre en píxeles.
 */
export function encuadrar(foco, contenedor, libre) {
  const s = Math.min(libre.ancho / foco.ancho, libre.alto / foco.alto);
  const esc = Number.isFinite(s) && s > 0 ? s : 1;
  const ancho = Math.max(contenedor.ancho, 1) / esc;
  const alto = Math.max(contenedor.alto, 1) / esc;
  const cx = foco.x + foco.ancho / 2;
  const cy = foco.y + foco.alto / 2;
  return { x: cx - (libre.x + libre.ancho / 2) / esc, y: cy - (libre.y + libre.alto / 2) / esc, ancho, alto };
}

/**
 * Recuadro chico (celular): destinos en escalera de norte a sur, cada uno en su propia línea
 * para que el nombre vaya a la derecha sin tapar a otro. Conserva el orden de oeste a este.
 */
export function escalonar(destinos, recuadro, { arriba = 20, abajo = 10, izquierda = 12, etiqueta = 80 } = {}) {
  if (!destinos.length) return [];
  const porLat = [...destinos].sort((a, b) => b.lat - a.lat);
  const lons = destinos.map((d) => d.lon);
  const oeste = Math.min(...lons);
  const este = Math.max(...lons);
  const x0 = recuadro.x + izquierda + 10;
  const x1 = recuadro.x + recuadro.ancho - etiqueta;
  const y0 = recuadro.y + arriba;
  const y1 = recuadro.y + recuadro.alto - abajo;
  const n = porLat.length;
  return porLat.map((d, i) => ({
    id: d.id,
    x: este > oeste ? x0 + ((d.lon - oeste) / (este - oeste)) * Math.max(0, x1 - x0) : (x0 + x1) / 2,
    y: n > 1 ? y0 + (i * (y1 - y0)) / (n - 1) : (y0 + y1) / 2,
  }));
}

/** En la lista: el motivo sin «(N.° 516)», para que quepa en una línea. La ficha conserva el número. */
export function quitarNumeroAviso(texto) {
  if (typeof texto !== 'string') return '';
  return texto.replace(/\s*\(N\.?\s*[°º]\s*\d+\)/g, '').replace(/\s{2,}/g, ' ').trim();
}

const FUENTES_PRINCIPALES = ['senamhi', 'mtc', 'metno'];

/** Bajo el titular: solo fuentes caídas y fuentes principales incompletas. */
export function fuentesParaTitular(fuentes) {
  if (!Array.isArray(fuentes)) return [];
  return fuentes.filter((f) => f && (f.estado === 'falla' || (FUENTES_PRINCIPALES.includes(f.id) && f.estado !== 'ok')));
}

/** La lluvia se anima solo en la vista Lluvia, con la pestaña visible, con datos y sin movimiento reducido. */
export function animacionActiva({ modo, oculto, reducido, hayDatos, vigente = 'actual' }) {
  return modo === 'lluvia' && !oculto && !reducido && Boolean(hayDatos) && vigente === 'actual';
}

/**
 * Estado de los datos frente a la hora actual:
 * - «dañado» si se generaron más de 10 minutos en el futuro;
 * - «antiguo» (motivo «viejo») si tienen más de 20 horas;
 * - «antiguo» (motivo «vispera») si su primer día no es hoy en Lima;
 * - «actual» en otro caso.
 * `dias` son los días que todavía no pasaron (los que van en el selector).
 */
export function estadoDatos(datos, ahora) {
  const hoy = diaLima(ahora);
  const todos = Array.isArray(datos?.dias) ? datos.dias : [];
  const dias = todos.filter((f) => typeof f === 'string' && f >= hoy);
  const g = ms(datos?.generado);
  const a = ms(ahora);
  let vigente = 'actual';
  let motivo = null;
  if (Number.isFinite(g) && Number.isFinite(a) && g - a > 10 * 60 * 1000) {
    vigente = 'dañado';
    motivo = 'futuro';
  } else if (vigencia(datos?.generado, ahora) === 'antiguo') {
    vigente = 'antiguo';
    motivo = 'viejo';
  } else if (todos[0] !== hoy) {
    vigente = 'antiguo';
    motivo = 'vispera';
  }
  return { vigente, motivo, hoy, dias };
}

/**
 * Decisión para la página abierta tras una nueva lectura de datos.json (cada 5 minutos o al volver
 * a la pestaña). `previo` trae { datos, vigente, motivo, hoy, dias }; `lectura` trae { valor } o { error }.
 * Si la lectura falla o el archivo no sirve, se quedan los datos que había y solo se recalcula la vigencia.
 */
export function decidirRecarga(previo, lectura, ahora) {
  const nuevo = lectura?.valor;
  let datos = previo.datos;
  if (nuevo && !lectura.error && !validarDatos(nuevo) && estadoDatos(nuevo, ahora).vigente !== 'dañado') {
    datos = nuevo;
  }
  const est = estadoDatos(datos, ahora);
  const cambio = datos.generado !== previo.datos.generado || est.vigente !== previo.vigente
    || est.motivo !== previo.motivo || est.hoy !== previo.hoy || est.dias.join() !== previo.dias.join();
  return { repintar: cambio, datos, ...est };
}

/** Texto de la sección de vías de la ficha. Sin el MTC leído hoy, nunca afirma que no hay tramos cortados. */
export function textoVias(fuentes, vigente, vias) {
  const mtc = Array.isArray(fuentes) ? fuentes.find((f) => f && f.id === 'mtc') : null;
  const hay = Array.isArray(vias) && vias.length > 0;
  if (vigente !== 'actual' || !mtc || (mtc.estado !== 'ok' && mtc.estado !== 'parcial')) {
    return { mostrar: false, textos: ['No se pudo saber el estado de las vías hoy.'] };
  }
  if (mtc.estado === 'parcial') {
    return hay
      ? { mostrar: true, textos: ['La información de vías está incompleta.'] }
      : { mostrar: false, textos: ['No se leyó ningún tramo interrumpido ni restringido cerca.', 'La información de vías está incompleta.'] };
  }
  return hay ? { mostrar: true, textos: [] } : { mostrar: false, textos: ['No hay tramos interrumpidos ni restringidos cerca.'] };
}

/** Línea principal de un destino en la lista y en la ficha. Los cierres de vías solo se evalúan hoy. */
export function textoPrincipal(dia, color, { vigente = 'actual', esHoy = true } = {}) {
  if (vigente === 'antiguo') return 'Datos de hace más de 20 horas';
  if (!dia) return 'Sin datos para este día';
  if (dia.motivos?.length) return dia.motivos[0].texto;
  if (color === null) return 'Sin avisos publicados todavía';
  if (color === 'gris') return 'Faltan datos de una fuente principal';
  return esHoy ? 'Sin avisos ni cierres' : 'Sin avisos';
}

/** En la ficha: cuando un motivo de calor tiene un color menor que el de su aviso. */
export function notaCalor(motivo) {
  if (!motivo || motivo.fenomeno !== 'calor' || typeof motivo.texto !== 'string') return null;
  const m = /aviso (rojo|naranja|amarillo)/i.exec(motivo.texto);
  if (!m) return null;
  const delAviso = NIVELES[m[1].toLowerCase()]?.rango ?? 0;
  const propio = NIVELES[motivo.color]?.rango ?? 0;
  return propio < delAviso ? 'El calor cuenta un nivel menos en esta herramienta.' : null;
}

/** Direcciones oficiales fijas, para cuando no hay datos que leer. */
export const FUENTES_OFICIALES = [
  { nombre: 'SENAMHI', que: 'avisos del tiempo', url: 'https://observatorio.senamhi.gob.pe/gestion-riesgo-desastres/avisos-meteorologicos' },
  { nombre: 'Ministerio de Transportes y Comunicaciones', que: 'carreteras, trenes, puertos y aeropuertos', url: 'https://saecoe.mtc.gob.pe/visor' },
  { nombre: 'SUTRAN', que: 'alertas viales', url: 'https://alertasviales.sutran.gob.pe/' },
  { nombre: 'Marina de Guerra del Perú', que: 'oleaje', url: 'https://www.dhn.mil.pe/portal/avisos-especiales' },
  { nombre: 'Instituto Geofísico del Perú', que: 'sismos', url: 'https://ultimosismo.igp.gob.pe/' },
  { nombre: 'Aviation Weather', que: 'aeropuertos', url: 'https://aviationweather.gov/' },
];

/** Corto plazo: días 1 a 3. Medio plazo: días 4 a 7 (Manual OMM-N.º 485). */
export function esMedioPlazo(fecha, hoy) {
  return diasEntre(hoy, fecha) >= 3;
}

/** Palabra de la escala de la OMM (guía PWS 1) para un porcentaje. */
export function palabraProbabilidad(pct) {
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
  if (pct > 99) return 'sumamente probable';
  if (pct >= 90) return 'muy probable';
  if (pct >= 70) return 'probable';
  if (pct >= 55) return 'más probable que improbable';
  if (pct >= 45) return 'tan probable como improbable';
  if (pct >= 30) return 'más improbable que probable';
  if (pct >= 10) return 'poco probable';
  if (pct >= 1) return 'muy poco probable';
  return 'sumamente improbable';
}

const SIN_PROB = 'Sin dato de probabilidad';
const limiteValido = (l) => l && Number.isFinite(l.mm) && Number.isFinite(l.pct);

/** Cifra de lluvia a la derecha de la lista: corto plazo en mm; medio plazo, porcentaje del límite. */
export function cifraLluviaLista(dia, medio) {
  if (medio) {
    const l = dia?.probLimite;
    if (!limiteValido(l)) return { texto: SIN_PROB, largo: SIN_PROB };
    return { texto: `${l.pct} %`,
      largo: `Probabilidad de lluvia de ${numero(l.mm)} mm o más: ${l.pct} %, ${palabraProbabilidad(l.pct)}` };
  }
  if (!Number.isFinite(dia?.lluviaMm)) return null;
  return { texto: `${numero(dia.lluviaMm)} mm`, largo: `Lluvia prevista: ${numero(dia.lluviaMm)} mm` };
}

/** Frase de la ficha para el día elegido. */
export function fraseProbabilidad(dia) {
  const l = dia?.probLimite;
  if (!limiteValido(l)) return `${SIN_PROB}.`;
  return `Lluvia de ${numero(l.mm)} mm o más: ${l.pct} %, ${palabraProbabilidad(l.pct)}.`;
}

/**
 * Filas de la cuadrícula de lluvia de la ficha, alineadas a los días. Los milímetros solo en corto plazo.
 * Si el límite del destino es 1 mm, la probabilidad de lluvia y la del límite son la misma: una sola fila.
 */
export function filasProbabilidad(dias, hoy) {
  const celdaPct = (pct) => (Number.isFinite(pct)
    ? { texto: `${pct} %`, pct, palabra: palabraProbabilidad(pct) }
    : { texto: 'sin dato', pct: null, palabra: null });
  const filas = [{
    titulo: 'Lluvia prevista (mm)', clave: 'mm',
    celdas: dias.map((d) => ({ texto: !esMedioPlazo(d.fecha, hoy) && Number.isFinite(d.lluviaMm) ? numero(d.lluviaMm) : '', pct: null })),
  }, { titulo: 'Probabilidad de lluvia', clave: 'prob', celdas: dias.map((d) => celdaPct(d.probLluvia)) }];
  const mm = dias.map((d) => d.probLimite?.mm).find(Number.isFinite);
  if (Number.isFinite(mm) && mm !== 1) {
    filas.push({ titulo: `Probabilidad de ${numero(mm)} mm o más`, clave: 'limite', celdas: dias.map((d) => celdaPct(d.probLimite?.pct)) });
  }
  return filas;
}

/** Contraste WCAG entre dos colores #rrggbb. */
export function contraste(a, b) {
  const lum = (h) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Un solo tono azul, de claro a oscuro, en los tramos de la escala; nunca colores de riesgo.
const TRAMOS_AZUL = [
  { desde: 90, fondo: '#0d3f66', texto: '#ffffff' },
  { desde: 55, fondo: '#2f6f9e', texto: '#ffffff' },
  { desde: 30, fondo: '#a9cbe3', texto: '#0c2b33' },
  { desde: 10, fondo: '#d6e6f2', texto: '#0c2b33' },
  { desde: 0, fondo: '#f1f6fa', texto: '#0c2b33' },
];
export function colorCeldaProbabilidad(pct) {
  if (!Number.isFinite(pct)) return null;
  const t = TRAMOS_AZUL.find((x) => pct >= x.desde) ?? TRAMOS_AZUL[TRAMOS_AZUL.length - 1];
  return { fondo: t.fondo, texto: t.texto };
}

/** Sin la fuente de probabilidad (ecmwf) leída, ninguna probabilidad se muestra. Devuelve una copia. */
export function sinFuenteProbabilidad(datos) {
  const f = Array.isArray(datos?.fuentes) ? datos.fuentes.find((x) => x?.id === 'ecmwf') : null;
  if (f && (f.estado === 'ok' || f.estado === 'parcial')) return datos;
  return {
    ...datos,
    destinos: (datos?.destinos ?? []).map((d) => ({
      ...d, dias: Array.isArray(d.dias) ? d.dias.map((x) => ({ ...x, probLluvia: null, probLimite: null })) : d.dias,
    })),
  };
}

/** Gotas de la animación en medio plazo: salen del porcentaje, no de los milímetros. */
export function gotasProbabilidad(pct) {
  if (!Number.isFinite(pct) || pct <= 0) return 0;
  return Math.round(Math.min(100, pct) * 0.9);
}

// ---------- titular: el total primero y, debajo, cada nivel con sus causas ----------
/** Cuántos destinos tienen riesgo alto o muy alto. Sin ellos, en medio plazo o con datos antiguos, la frase de siempre. */
export function fraseGeneral(destinos, fecha, hoy, vigente = 'actual') {
  const c = contarColores(destinos, fecha, vigente);
  const n = c.rojo + c.naranja;
  if (!n || esMedioPlazo(fecha, hoy)) return fraseDelDia(destinos, fecha, hoy, vigente);
  const nivel = c.rojo && c.naranja ? 'riesgo alto o muy alto' : c.rojo ? 'riesgo muy alto' : 'riesgo alto';
  const e = etiquetaDia(fecha, hoy);
  if (e.corto !== 'Hoy' && e.corto !== 'Mañana') return `El ${e.corto.toLowerCase()} ${e.numero} hay ${n === 1 ? 'un destino' : `${n} destinos`} con ${nivel}.`;
  return `${e.corto}, ${n} de ${destinos.length} destinos ${n === 1 ? 'tiene' : 'tienen'} ${nivel}.`;
}

const CAUSA = { lluvia: 'Lluvia', calor: 'Calor', viento: 'Viento', oleaje: 'Oleaje', nieve: 'Nieve', frio: 'Frío', 'calor-nocturno': 'Calor nocturno',
  huaico: 'Huaicos', rio: 'Ríos en alerta', aeropuerto: 'Aeropuerto' };
/** Nombre corto de la causa de un motivo. Una vía se nombra por su texto, sin la distancia. */
function causaDe(m) {
  if (m.fenomeno === 'via') return m.texto.replace(/ a \d.*$/, '');
  if (/niebla/i.test(m.texto)) return 'Niebla';
  if (/tormenta/i.test(m.texto)) return 'Tormenta';
  return CAUSA[m.fenomeno] ?? 'Otro aviso';
}

const GRAVEDAD = ['rojo', 'naranja', 'amarillo'];

/** Los demás peligros de un destino, además del principal, por su nombre corto y sin repetir. */
export function otrosPeligros(dia) {
  const [primero, ...resto] = (dia?.motivos ?? []).map(causaDe);
  return [...new Set(resto)].filter((x) => x !== primero);
}

/**
 * Cada nivel (rojo, naranja, amarillo) con todos los peligros de sus destinos, cada uno con su propio color:
 * el más grave no oculta a los demás. Un destino con dos causas sale en las dos y se cuenta una vez. `ver` da el día de cada destino
 * (por ejemplo, visto desde una operación). El resto se cuenta aparte. Con datos no actuales no se agrupa nada.
 */
export function agruparCausas(destinos, fecha, vigente, ver = diaDe) {
  const vistos = destinos.map((d) => ({ d, dia: ver(d, fecha) }));
  const niveles = [];
  if (vigente === 'actual') {
    for (const nivel of ['rojo', 'naranja', 'amarillo']) {
      const causas = new Map();
      for (const { d, dia } of vistos) {
        if (colorMostrado(dia, vigente) !== nivel) continue;
        const suyas = new Set(); // de cada peligro, solo el motivo más grave del destino
        for (const m of [...dia.motivos].sort((a, b) => GRAVEDAD.indexOf(a.color) - GRAVEDAD.indexOf(b.color))) {
          const causa = causaDe(m);
          if (suyas.has(causa)) continue;
          suyas.add(causa);
          const clave = `${m.color}|${causa}`;
          if (!causas.has(clave)) causas.set(clave, { causa, color: m.color, destinos: [] });
          causas.get(clave).destinos.push(d);
        }
      }
      if (!causas.size) continue;
      const lista = [...causas.values()].sort((a, b) => GRAVEDAD.indexOf(a.color) - GRAVEDAD.indexOf(b.color) || b.destinos.length - a.destinos.length);
      for (const c of lista) c.destinos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      niveles.push({ nivel, cuantos: new Set(lista.flatMap((c) => c.destinos.map((d) => d.id))).size, causas: lista });
    }
  }
  const c = contarColores(vistos.map(({ d, dia }) => ({ ...d, dias: dia ? [dia] : [] })), fecha, vigente);
  return { niveles, resto: { verde: c.verde, gris: c.gris, ninguno: c.ninguno } };
}
