// Mapas de temperatura y de lluvia (ECMWF) dentro del Perú. La temperatura se ajusta a la altura real del terreno.
import { proyectar, caminoSvg } from './vista.mjs';

const ALTURA = { oeste: -82, norte: 0.5, paso: 0.025, nx: 560, ny: 780, metros: 25 }; // altura.png
const PERU = { oeste: -81.5, este: -68.5, sur: -18.6, norte: 0.2 };
const TEMPERATURA = [[-5, [43, 58, 140]], [4, [46, 116, 189]], [11, [63, 176, 200]], [17, [134, 207, 160]], [22, [240, 232, 132]],
  [27, [247, 172, 66]], [31, [226, 90, 48]], [36, [150, 22, 50]]];
// Lluvia: celeste, azul y violeta. No usa los colores de riesgo.
const LLUVIA = [[0.2, [176, 222, 240]], [1, [150, 208, 238]], [5, [88, 163, 224]], [10, [44, 111, 206]], [20, [38, 66, 168]], [50, [92, 40, 150]], [100, [170, 44, 150]]];
const PROBABILIDAD = [[5, [176, 222, 240]], [20, [140, 200, 236]], [40, [84, 158, 222]], [60, [42, 104, 200]], [80, [40, 62, 164]], [100, [92, 40, 150]]];
export const SECO = [92, 104, 102]; // tierra sin lluvia
const mezclar = (a, b, u) => a.map((c, k) => Math.round(c + (b[k] - c) * u));
function enEscala(escala, v) {
  const x = Math.min(escala.at(-1)[0], Math.max(escala[0][0], v));
  let i = 0;
  while (i < escala.length - 2 && x > escala[i + 1][0]) i++;
  const [a, ca] = escala[i];
  const [b, cb] = escala[i + 1];
  return mezclar(ca, cb, (x - a) / (b - a));
}
export const colorTemperaturaMapa = (t) => enEscala(TEMPERATURA, t);
/** Por debajo de 0,2 mm no hay color de lluvia; entre 0,2 y 1 mm aparece poco a poco. */
export const colorLluviaMapa = (mm) => mezclar(SECO, enEscala(LLUVIA, mm), Math.min(1, Math.max(0, (mm - 0.2) / 0.8)));
export const colorProbabilidadMapa = (p) => mezclar(SECO, enEscala(PROBABILIDAD, p), Math.min(1, Math.max(0, (p - 5) / 15)));

// Cómo se lee cada byte de mapas.json y con qué paleta se pinta.
const TIPOS = {
  temperatura: { valor: (b) => b / 4 - 5 },
  lluvia: { valor: (b) => (b / 20) ** 2, paleta: Array.from({ length: 256 }, (_, b) => colorLluviaMapa((b / 20) ** 2)) },
  probabilidad: { valor: (b) => b, paleta: Array.from({ length: 256 }, (_, b) => colorProbabilidadMapa(b)) },
};
const PALETA_T = Array.from({ length: 256 }, (_, i) => colorTemperaturaMapa(i / 4 - 20));

// Cada mapa tiene su escala. La de lluvia se estira al inicio: cada milímetro entre 1 y 10 ocupa más que entre 10 y 50.
export const ESCALAS = {
  temperatura: { titulo: 'Temperatura máxima prevista para el día', descripcion: 'Escala de color: azul, frío; verde, templado; rojo, calor', color: colorTemperaturaMapa,
    posicion: (t) => (t + 5) / 41, inversa: (u) => u * 41 - 5, marcas: [0, 10, 20, 30], unidad: '°' },
  lluvia: { titulo: 'Lluvia prevista en el día, en mm', descripcion: 'Escala de color: gris, sin lluvia; celeste, poca; azul, más; violeta, mucha', color: colorLluviaMapa,
    posicion: (mm) => Math.sqrt(mm / 70), inversa: (u) => u * u * 70, marcas: [0, 1, 5, 10, 20, 50], unidad: '' },
  probabilidad: { titulo: 'Probabilidad de 10 mm o más de lluvia en el día', descripcion: 'Escala de color: gris, poco probable; celeste y azul, más probable; violeta, casi seguro', color: colorProbabilidadMapa,
    posicion: (p) => p / 100, inversa: (u) => u * 100, marcas: [0, 25, 50, 75, 100], unidad: ' %' },
};

const CORTES_MM = [0.2, 1, 5, 10, 20, 50];
/** Lectura del punto señalado. La lluvia va por rangos: el mapa no tiene precisión de un milímetro. */
export function textoPunto(p) {
  if (!p) return 'Toca o señala un lugar del mapa para ver su valor.';
  if (p.tipo === 'temperatura') return `En ese punto: ${Math.round(p.valor)}°, a ${String(p.metros).replace(/(\d)(\d{3})$/, '$1 $2')} m de altura.`;
  if (p.tipo === 'probabilidad') return `En ese punto: ${Math.round(p.valor)} % de probabilidad.`;
  const k = CORTES_MM.findLastIndex((x) => p.valor >= x);
  const que = k < 0 ? 'sin lluvia' : k === 0 ? 'menos de 1 mm' : k === 5 ? 'más de 50 mm' : `de ${CORTES_MM[k]} a ${CORTES_MM[k + 1]} mm`;
  return `En ese punto: ${que}.`;
}

/** Campos de mapas.json en números: un byte por cuadro. Lanza si el archivo no tiene la forma esperada. */
export function leerCampos(c) {
  if (!c || typeof c !== 'object' || !Number.isInteger(c.nx) || !Number.isInteger(c.ny)) throw new Error('mapas.json sin forma');
  const campos = {};
  for (const tipo of Object.keys(TIPOS)) {
    campos[tipo] = Object.fromEntries(Object.entries(c[tipo] ?? {}).map(([f, b]) => {
      const s = atob(b);
      if (s.length !== c.nx * c.ny) throw new Error('mapas.json incompleto');
      return [f, Float32Array.from(s, (x) => x.charCodeAt(0))];
    }));
  }
  return campos;
}

/** Qué mapa toca según la vista y el día: temperatura, milímetros o probabilidad. null si no hay. */
export function tipoDeMapa(campos, { modo, vigente, fecha }) {
  if (!campos || vigente !== 'actual') return null;
  if (modo === 'temperatura') return campos.temperatura?.[fecha] ? 'temperatura' : null;
  if (modo !== 'lluvia') return null;
  return campos.lluvia?.[fecha] ? 'lluvia' : campos.probabilidad?.[fecha] ? 'probabilidad' : null;
}

/** Texto de la leyenda cuando no hay mapa de color: falta ese día, todavía carga o no se pudo cargar. */
export function textoSinMapa(modo, { medio, carga }) {
  if (carga === 'cargando') return 'Cargando el mapa de color…';
  const cifras = modo === 'temperatura' ? ' Los números son la máxima de cada destino.' : medio ? '' : ' Los números son la lluvia prevista en cada destino.';
  if (carga === 'falla') return `No se pudieron cargar los mapas de color.${cifras}`;
  return `No hay mapa de ${modo === 'temperatura' ? 'temperatura' : 'lluvia'} para este día.${cifras}`;
}

export function crearMapas({ estado, $, reducido }) {
  const lienzo = $('mapa-color');
  const ctx = lienzo.getContext('2d');
  const N = ALTURA.nx * ALTURA.ny;
  let datos = null;
  let altura = null;
  let sombra = null;
  let actual = null; // { tipo, campo }: lo que se ve ahora, en bytes
  let silueta = null;
  let cuadro = 0;
  const dibujo = document.createElement('canvas');
  dibujo.width = ALTURA.nx;
  dibujo.height = ALTURA.ny;
  const dctx = dibujo.getContext('2d', { willReadFrequently: true });

  let carga = 'cargando'; // cargando, listo o falla: la leyenda lo dice
  function cargar() {
    return cargarTodo().then(() => { carga = 'listo'; }, (e) => { carga = 'falla'; datos = null; actual = null; throw e; });
  }
  async function cargarTodo() {
    const [r, img] = await Promise.all([fetch('mapas.json', { cache: 'no-cache' }), new Promise((ok, mal) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = 'altura.png';
    })]);
    if (!r.ok) throw new Error('sin mapas.json');
    const c = await r.json();
    c.campos = leerCampos(c);
    dctx.drawImage(img, 0, 0);
    const p = dctx.getImageData(0, 0, ALTURA.nx, ALTURA.ny).data;
    altura = new Float32Array(N);
    for (let k = 0; k < N; k++) altura[k] = p[k * 4] * ALTURA.metros;
    sombra = new Float32Array(N).fill(1);
    for (let y = 1; y < ALTURA.ny - 1; y++) for (let x = 1; x < ALTURA.nx - 1; x++) {
      const k = y * ALTURA.nx + x;
      const d = altura[k + ALTURA.nx + 1] - altura[k - ALTURA.nx - 1]; // luz desde el noroeste
      sombra[k] = Math.min(1.16, Math.max(0.74, 1 + d / 5200));
    }
    datos = c;
  }

  // Valor en un punto, entre los cuatro vecinos de la cuadrícula.
  function entre(campo, lon, lat) {
    const fx = (lon - datos.oeste) / datos.paso;
    const fy = (datos.norte - lat) / datos.paso;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const k = j * datos.nx + i;
    return (campo[k] * (1 - u) + campo[k + 1] * u) * (1 - v) + (campo[k + datos.nx] * (1 - u) + campo[k + datos.nx + 1] * u) * v;
  }

  function colorear({ tipo, campo }) {
    const { paleta } = TIPOS[tipo];
    const img = dctx.createImageData(ALTURA.nx, ALTURA.ny);
    const p = img.data;
    for (let y = 0; y < ALTURA.ny; y++) {
      const lat = ALTURA.norte - (y + 0.5) * ALTURA.paso;
      if (lat < PERU.sur || lat > PERU.norte) continue;
      for (let x = 0; x < ALTURA.nx; x++) {
        const lon = ALTURA.oeste + (x + 0.5) * ALTURA.paso;
        if (lon < PERU.oeste || lon > PERU.este) continue;
        const k = y * ALTURA.nx + x;
        const b = entre(campo, lon, lat);
        const c = paleta ? paleta[Math.round(b)]
          : PALETA_T[Math.min(255, Math.max(0, Math.round((b / 4 - 5 - altura[k] * datos.gradiente + 20) * 4)))];
        const s = sombra[k];
        p[k * 4] = c[0] * s; p[k * 4 + 1] = c[1] * s; p[k * 4 + 2] = c[2] * s; p[k * 4 + 3] = 255;
      }
    }
    dctx.putImageData(img, 0, 0);
  }

  function trazar(caja) {
    const a = proyectar(ALTURA.oeste, ALTURA.norte, caja);
    const b = proyectar(ALTURA.oeste + ALTURA.nx * ALTURA.paso, ALTURA.norte - ALTURA.ny * ALTURA.paso, caja);
    ctx.drawImage(dibujo, a.x, a.y, b.x - a.x, b.y - a.y);
  }

  function pintar() {
    const W = $('mapa').clientWidth;
    const H = $('mapa').clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    lienzo.width = Math.round(W * dpr);
    lienzo.height = Math.round(H * dpr);
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = 'rgba(6, 32, 42, 0.62)';
    ctx.fillRect(0, 0, W, H);
    silueta ??= estado.geo ? estado.geo.features.map((f) => new Path2D(caminoSvg(f.geometry, estado.caja))) : [];
    const todo = new Path2D();
    for (const s of silueta) todo.addPath(s);
    const e = estado.s;
    ctx.save();
    ctx.setTransform(dpr * e, 0, 0, dpr * e, -estado.vb.x * e * dpr, -estado.vb.y * e * dpr);
    ctx.save();
    ctx.clip(todo, 'nonzero');
    trazar(estado.caja);
    ctx.restore();
    ctx.lineWidth = 1 / e;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.stroke(todo);
    ctx.restore();
    const r = estado.recuadro;
    if (r && estado.cajaZ) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.ancho, r.alto);
      ctx.clip();
      ctx.translate(r.x, r.y);
      trazar(estado.cajaZ);
      ctx.restore();
    }
  }

  function tipoPara(fecha) {
    return tipoDeMapa(datos?.campos, { modo: estado.modo, vigente: estado.vigente, fecha });
  }

  function actualizar(fecha) {
    cancelAnimationFrame(cuadro);
    const tipo = estado.vb ? tipoPara(fecha) : null;
    lienzo.hidden = !tipo;
    if (!tipo) { actual = null; return; }
    const meta = datos.campos[tipo][fecha];
    const inicio = actual?.tipo === tipo ? actual.campo : null;
    if (!inicio || inicio === meta || reducido.matches) { actual = { tipo, campo: meta }; colorear(actual); pintar(); return; }
    // Al cambiar de día, un color pasa al otro poco a poco.
    const t0 = performance.now();
    const paso = (t) => {
      const u = Math.min(1, Math.max(0, (t - t0) / 420));
      actual = { tipo, campo: u === 1 ? meta : inicio.map((x, i) => x + (meta[i] - x) * u) };
      colorear(actual);
      pintar();
      if (u < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
  }

  /** Valor y altura del punto señalado en el mapa; null fuera del Perú. */
  function leer(px, py) {
    if (lienzo.hidden || !actual || !silueta) return null;
    const r = estado.recuadro;
    let caja = estado.caja;
    let x = px / estado.s + estado.vb.x;
    let y = py / estado.s + estado.vb.y;
    const dentro = r && estado.cajaZ && px >= r.x && px <= r.x + r.ancho && py >= r.y && py <= r.y + r.alto;
    if (dentro) { caja = estado.cajaZ; x = px - r.x; y = py - r.y; }
    const lon = caja.oeste + (x / caja.ancho) * (caja.este - caja.oeste);
    const lat = caja.norte - (y / caja.alto) * (caja.norte - caja.sur);
    if (!dentro) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const si = silueta.some((s) => ctx.isPointInPath(s, x, y));
      ctx.restore();
      if (!si) return null;
    }
    const i = Math.floor((lon - ALTURA.oeste) / ALTURA.paso);
    const j = Math.floor((ALTURA.norte - lat) / ALTURA.paso);
    if (i < 0 || j < 0 || i >= ALTURA.nx || j >= ALTURA.ny) return null;
    const z = altura[j * ALTURA.nx + i];
    const v = TIPOS[actual.tipo].valor(entre(actual.campo, lon, lat));
    return { tipo: actual.tipo, valor: actual.tipo === 'temperatura' ? v - z * datos.gradiente : v, metros: Math.round(z / 50) * 50 };
  }

  return { cargar, actualizar, leer, tipoPara, carga: () => carga };
}
