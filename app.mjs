// Página del tiempo en los destinos. Solo lee datos.json y dibuja; nada de innerHTML con datos.
import {
  NIVELES, diaLima, textoFecha, etiquetaDia, proyectar, caminoSvg, colorMostrado, nivelDe,
  diaDe, ordenarDestinos, contarColores, validarDatos, enlaceSeguro, separar, textoSimbolo,
  leerZona, guardarZona, trazoForma, cajaRecuadro, etiquetaMapa, fraseGeneral, agruparCausas, otrosPeligros,
  gotasLluvia, encuadrar, escalonar,
  quitarNumeroAviso, fuentesParaTitular, animacionActiva, estadoDatos, decidirRecarga, textoVias,
  textoPrincipal as textoPrincipalPuro, notaCalor, FUENTES_OFICIALES,
  esMedioPlazo, cifraLluviaLista, fraseProbabilidad, filasProbabilidad, colorCeldaProbabilidad,
  sinFuenteProbabilidad, gotasProbabilidad,
} from './vista.mjs';
import { OPERACIONES, afectaOperacion, destinosDeOperacion, verDesde } from './operaciones.mjs';
import { crearVistas } from './vistas.mjs';
import { crearMapas, ESCALAS, textoPunto, textoSinMapa } from './mapas.mjs';

const SVG = 'http://www.w3.org/2000/svg';
const ZONA_CUSCO = ['cusco', 'valle-sagrado', 'machu-picchu', 'vinicunca'];
const PRINCIPALES = ['senamhi', 'mtc', 'metno'];
const QUE_LEE = { senamhi: 'avisos del tiempo', mtc: 'carreteras, trenes, puertos y aeropuertos', metno: 'pronóstico',
  dhn: 'oleaje', aviacion: 'aeropuertos', igp: 'sismos', ecmwf: 'datos abiertos' };
// Caja del relieve: se usa aunque la imagen no cargue, para que todo calce igual.
const CAJA_RELIEVE = { oeste: -112, este: -50, sur: -28, norte: 6, ancho: 3800, alto: 2113 };
// Tamaño del marcador en píxeles de pantalla, por nivel: los de más riesgo, más grandes.
const TAM_BASE = { rojo: 12, naranja: 11.5, amarillo: 10, verde: 8, gris: 8, ninguno: 6 };
const tam = (k, movil, modo) => TAM_BASE[k] * (movil ? 0.82 : 1) * (modo && modo !== 'riesgo' ? 0.62 : 1);

const reducido = window.matchMedia('(prefers-reduced-motion: reduce)');
const $ = (id) => document.getElementById(id);

const estado = {
  datos: null, vigente: 'actual', motivo: null, hoy: diaLima(new Date()), dias: [], dia: 0, modo: 'riesgo',
  elegido: null, vista: 'lista', zona: { ids: [], guardable: true }, geo: null, caja: CAJA_RELIEVE,
  relieve: null, vb: null, s: 1, capa: null, motivosAbiertos: false,
  operacion: null, pantalla: 'mapa',
};
let vistas = null;
let mapas = null;

let almacen = null;
try { almacen = window.localStorage; } catch { almacen = null; }

// ---------- utilidades DOM ----------
function el(tag, attrs = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const h of hijos) if (h !== null && h !== undefined) n.append(h);
  return n;
}
function sv(tag, attrs = {}, ...hijos) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (k === 'text') n.textContent = v;
    else n.setAttribute(k, String(v));
  }
  for (const h of hijos) if (h) n.append(h);
  return n;
}
function enlace(url, texto) {
  const u = enlaceSeguro(url);
  if (!u) return el('span', { text: texto });
  return el('a', { href: u, rel: 'noopener noreferrer', target: '_blank', text: texto });
}
const claveColor = (c) => (c === null ? 'ninguno' : c);
// «N.° 516» no se corta entre el punto y el símbolo, ni antes del número.
const sinCorte = (t) => (typeof t === 'string' ? t.replace(/N\.\s?°\s?/g, 'N.\u2060°\u00a0') : t);

function senal(color, tam = 16) {
  const forma = nivelDe(color).forma;
  const t = tam * 0.55;
  const m = tam;
  return sv('svg', { class: 'senal', viewBox: `${-m} ${-m} ${2 * m} ${2 * m}`, width: 2 * m, height: 2 * m, 'aria-hidden': 'true' },
    sv('path', { class: `forma forma-${claveColor(color)}`, d: trazoForma(forma, t) }));
}

// ---------- carga ----------
async function leerJson(url, obligatorio) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) return { error: r.status === 404 ? 'ausente' : 'red' };
    const texto = await r.text();
    try { return { valor: JSON.parse(texto) }; } catch { return { error: 'dañado' }; }
  } catch {
    return { error: obligatorio ? 'red' : 'ausente' };
  }
}

async function iniciar() {
  estado.zona = leerZona(almacen);
  // Al recargar sobre una entrada de ficha, la página empieza en la lista: esa entrada ya no vale.
  if (history.state?.ficha) history.replaceState(null, '');
  const [datos, geo, relieve] = await Promise.all([
    leerJson('datos.json', true), leerJson('mapa-peru.json'), leerJson('relieve.json'),
  ]);
  if (relieve.valor && ['oeste', 'este', 'sur', 'norte', 'ancho', 'alto'].every((k) => Number.isFinite(relieve.valor[k]))) {
    estado.relieve = relieve.valor;
    estado.caja = { ...CAJA_RELIEVE, ...relieve.valor };
    if (typeof relieve.valor.credito === 'string') $('credito').textContent = relieve.valor.credito;
  }
  if (geo.valor && Array.isArray(geo.valor.features)) estado.geo = geo.valor;

  construirMapaBase();
  mapas = crearMapas({ estado, $, reducido });
  cargarMapas();

  if (datos.error || validarDatos(datos.valor)) {
    mostrarError(datos.error, datos.valor ? validarDatos(datos.valor) : null);
    programarRecarga();
    return;
  }
  const est = estadoDatos(datos.valor, new Date());
  if (est.vigente === 'dañado') {
    mostrarError('dañado', 'La hora de actualización del archivo está en el futuro: no se puede confiar en él.');
    programarRecarga();
    return;
  }
  aplicarEstado(datos.valor, est);
  estado.dia = 0;

  pintarCabecera();
  pintarDias();
  pintarNino();
  pintarFuentes();
  $('modos').hidden = false;
  $('leyenda').hidden = false;
  $('dias-nav').hidden = false;
  vistas = crearVistas({ estado, el, sv, senal, $, abrirFicha, elegirDia, alCambiarOperacion: () => actualizarTodo(true) });
  enlazarControles();
  encuadrarMapa();
  actualizarTodo(false);
  new ResizeObserver(() => { encuadrarMapa(); actualizarCapa(false); }).observe($('mapa'));
  // La letra puede llegar después del primer dibujo y mover el mapa: se vuelve a encuadrar.
  document.fonts?.ready.then(() => encuadrarMapa());
  programarRecarga();
}

function aplicarEstado(datos, est) {
  // Sin la fuente de probabilidad leída, no se muestra ninguna probabilidad (nunca milímetros en su lugar).
  estado.datos = sinFuenteProbabilidad(datos);
  estado.vigente = est.vigente;
  estado.motivo = est.motivo;
  estado.hoy = est.hoy;
  // Los días ya pasados no van al selector. Si todos pasaron, queda el último (en gris).
  estado.dias = est.dias.length ? est.dias : datos.dias.slice(-1);
}

// ---------- página abierta: relectura cada 5 minutos y al volver a la pestaña ----------
let releyendo = false;
async function recargar() {
  if (releyendo) return;
  releyendo = true;
  try {
    const lectura = await leerJson('datos.json', true);
    if (!estado.datos) {
      // Sin datos en pantalla no hay nada que conservar: si ya hay un archivo bueno, se carga de nuevo.
      if (lectura.valor && !validarDatos(lectura.valor) && estadoDatos(lectura.valor, new Date()).vigente !== 'dañado') window.location.reload();
      return;
    }
    const previo = { datos: estado.datos, vigente: estado.vigente, motivo: estado.motivo, hoy: estado.hoy, dias: estado.dias };
    const r = decidirRecarga(previo, lectura, new Date());
    if (!r.repintar) return;
    const elegida = fecha();
    const posicion = { y: window.scrollY, hoja: $('hoja').scrollTop };
    aplicarEstado(r.datos, r);
    // Datos nuevos: los mapas de color se leen otra vez, para no mezclar mapas viejos con datos nuevos.
    if (r.datos.generado !== previo.datos.generado) cargarMapas();
    const i = estado.dias.indexOf(elegida);
    estado.dia = i >= 0 ? i : 0;
    pintarCabecera();
    pintarDias();
    pintarNino();
    pintarFuentes();
    encuadrarMapa();
    actualizarTodo(false);
    window.scrollTo(0, posicion.y);
    $('hoja').scrollTop = posicion.hoja;
  } finally {
    releyendo = false;
  }
}
// Si mapas.json falta o no carga, la página sigue igual y la leyenda lo dice.
function cargarMapas() {
  const despues = () => { if (estado.datos) { mapas.actualizar(fecha()); pintarLeyenda(); lluvia.reiniciar(); } };
  mapas.cargar().then(despues, despues);
}

function programarRecarga() {
  setInterval(recargar, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recargar(); });
}

function mostrarError(tipo, detalle) {
  $('actualizado').textContent = 'Sin datos';
  $('frase').textContent = tipo === 'dañado' || detalle
    ? 'El archivo de datos está dañado y no se puede leer.'
    : 'Todavía no hay datos para mostrar.';
  const caja = $('error');
  caja.replaceChildren(
    el('p', { text: detalle ?? (tipo === 'dañado'
      ? 'Por eso no se muestra ningún color.'
      : 'El archivo de datos no está en el servidor o no respondió. Por eso no se muestra ningún color.') }),
    el('p', { text: 'Vuelve a cargar la página más tarde. Mientras tanto, abajo están las fuentes oficiales.' }),
  );
  caja.hidden = false;
  $('panel').hidden = true;
  pintarFuentes();
  encuadrarMapa();
  new ResizeObserver(() => encuadrarMapa()).observe($('mapa'));
}

// ---------- cabecera y avisos ----------
function pintarCabecera() {
  const d = estado.datos;
  const cuando = textoFecha(d.generado);
  // El mismo día basta con «hoy» y la hora.
  const deHoy = estado.vigente === 'actual' && cuando ? `hoy, ${cuando.split(', ').pop()}` : null;
  $('actualizado').replaceChildren(cuando
    ? document.createTextNode(`Actualizado ${deHoy ?? `el ${cuando}`}`) : document.createTextNode('Sin hora de actualización'),
  cuando ? el('span', { class: 'hora-lima', text: ', hora de Lima' }) : '');
  $('franja-muestra').hidden = d.muestra !== true;
  $('aviso-antiguo').hidden = true;
  $('aviso-fuentes').hidden = true;
  if (estado.vigente === 'antiguo') {
    const a = $('aviso-antiguo');
    if (estado.motivo === 'vispera') {
      a.replaceChildren(el('strong', { text: 'Todavía no se cargan los datos de hoy.' }),
        document.createTextNode(` La última actualización es del ${cuando || 'día anterior'}. Todos los destinos se muestran como «Sin datos» hasta la próxima actualización.`));
    } else {
      a.replaceChildren(el('strong', { text: 'Estos datos no son de hoy.' }),
        document.createTextNode(` Tienen más de 20 horas${cuando ? ` (${cuando})` : ''}. Todos los destinos se muestran como «Sin datos» hasta la próxima actualización.`));
    }
    a.hidden = false;
  }
  const fuentes = Array.isArray(d.fuentes) ? d.fuentes : [];
  // Bajo el titular solo van fuentes caídas y principales incompletas; lo demás, en «Fuentes de los datos».
  const malas = fuentesParaTitular(fuentes);
  if (malas.length) {
    const prin = malas.filter((f) => PRINCIPALES.includes(f.id));
    const otras = malas.filter((f) => !PRINCIPALES.includes(f.id));
    const frases = [];
    if (prin.length) {
      frases.push(`${prin.map((f) => `${f.nombre} (${QUE_LEE[f.id] ?? 'datos'})${f.estado === 'parcial' ? ', solo en parte' : ''}`).join('; ')}: faltan datos. Donde no hay otro motivo, el destino sale como «Sin datos»; donde hay color, podría ser más alto.`);
    }
    if (otras.length) {
      frases.push(`Sin datos de ${otras.map((f) => `${QUE_LEE[f.id] ?? f.nombre}`).join(' ni de ')}.`);
    }
    const a = $('aviso-fuentes');
    a.replaceChildren(...frases.map((t) => el('p', { text: t })));
    a.hidden = false;
  }
}

// ---------- selector de días ----------
function pintarDias() {
  const caja = $('dias');
  caja.replaceChildren();
  const dias = estado.dias;
  // Plazos de la OMM: corto plazo, hasta 3 días; medio plazo, del cuarto al séptimo.
  const nCorto = dias.filter((f) => !esMedioPlazo(f, estado.hoy)).length;
  if (nCorto) caja.append(el('span', { class: 'plazo plazo-corto', text: 'Corto plazo' }));
  if (nCorto < dias.length) caja.append(el('span', { class: 'plazo plazo-medio', text: 'Medio plazo' }));
  caja.style.setProperty('--corte', String(nCorto + 1));
  dias.forEach((f, i) => {
    const e = etiquetaDia(f, estado.hoy);
    const nombre = e.corto === 'Hoy' || e.corto === 'Mañana' ? e.corto : e.corto.slice(0, 3);
    const sinColor = esMedioPlazo(f, estado.hoy);
    const c = contarColores(estado.datos.destinos, f, estado.vigente);
    // Barra proporcional a todos los destinos; la parte sin color va punteada.
    const barra = el('span', { class: 'dia-barra', 'aria-hidden': 'true' });
    for (const k of ['rojo', 'naranja', 'amarillo', 'gris', 'verde', 'ninguno']) {
      if (!c[k]) continue;
      const seg = el('span', { class: `seg seg-${k}` });
      seg.style.flexGrow = String(c[k]);
      barra.append(seg);
    }
    const b = el('button', {
      type: 'button', class: `dia${sinColor ? ' dia-sin-color' : ''}`, 'aria-pressed': String(i === estado.dia),
      'aria-label': `${textoFecha(f)}, ${sinColor ? 'medio' : 'corto'} plazo`,
    }, el('span', { class: 'dia-nombre', text: nombre }), el('span', { class: 'dia-numero', text: String(e.numero) }), barra);
    b.addEventListener('click', () => elegirDia(i));
    b.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const j = Math.min(dias.length - 1, Math.max(0, i + (ev.key === 'ArrowRight' ? 1 : -1)));
        elegirDia(j);
        caja.querySelectorAll('button.dia')[j].focus();
      }
    });
    caja.append(b);
  });
}

function elegirDia(i) {
  if (i === estado.dia) return;
  estado.dia = i;
  $('dias').querySelectorAll('button.dia').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  actualizarTodo(true);
}

function enlazarControles() {
  document.querySelectorAll('button.modo').forEach((b) => {
    b.addEventListener('click', () => {
      estado.modo = b.dataset.modo;
      document.querySelectorAll('button.modo').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      actualizarCapa(true);
      mapas.actualizar(fecha());
      pintarLeyenda();
      lluvia.reiniciar();
    });
  });
  const senalar = (e) => {
    const c = $('mapa').getBoundingClientRect();
    const t = $('punto');
    if (t) t.textContent = textoPunto(mapas.leer(e.clientX - c.left, e.clientY - c.top));
  };
  $('mapa').addEventListener('pointermove', senalar);
  $('mapa').addEventListener('pointerdown', senalar);
  document.querySelectorAll('button.vista').forEach((b) => b.addEventListener('click', () => elegirPantalla(b.dataset.vista)));
  $('reproducir').addEventListener('click', alternarRecorrido);
  document.addEventListener('visibilitychange', () => lluvia.reiniciar());
  reducido.addEventListener?.('change', () => { pararRecorrido(); lluvia.reiniciar(); });
}

function fecha() { return estado.dias[estado.dia]; }
const visto = (d, f) => verDesde(diaDe(d, f), estado.operacion);

const ETIQUETA_NIVEL = { rojo: 'Riesgo muy alto', naranja: 'Riesgo alto', amarillo: 'Atención' };
/** Debajo del titular: cada nivel, con su causa y todos los destinos que la tienen. Los nombres abren la ficha. */
function pintarCausas() {
  const caja = $('causas');
  caja.replaceChildren();
  if (estado.vigente !== 'actual') return;
  const { niveles, resto } = agruparCausas(estado.datos.destinos, fecha(), estado.vigente, visto);
  for (const { nivel, cuantos, causas } of niveles) {
    const dl = el('dl', {});
    for (const { causa, color, destinos } of causas) {
      const dd = el('dd', {});
      destinos.forEach((d, i, l) => {
        const b = el('button', { type: 'button', text: d.nombre });
        b.addEventListener('click', () => abrirFicha(d.id, true));
        dd.append(i ? (i === l.length - 1 ? (/^i/i.test(d.nombre) ? ' e ' : ' y ') : ', ') : '', b);
      });
      // Un peligro de menor nivel que el del grupo lo dice también con palabras.
      const menor = color === nivel ? '' : ` (${ETIQUETA_NIVEL[color].toLowerCase()})`;
      dl.append(el('div', {}, senal(color, 5), el('dt', { text: `${causa}${menor}: ` }), dd));
    }
    const titulo = el('h2', { text: `${ETIQUETA_NIVEL[nivel]}: ${cuantos} ${cuantos === 1 ? 'destino' : 'destinos'}` });
    // Atención va plegada: lo más grave queda siempre a la vista.
    caja.append(nivel === 'amarillo'
      ? el('details', { class: 'causa-pliegue' }, el('summary', { class: 'causa' }, senal(nivel, 10), titulo), dl)
      : el('section', { class: 'causa' }, senal(nivel, 10), titulo, dl));
  }
  const c = resto;
  for (const [k, n, texto] of [['verde', c.verde, 'Sin avisos importantes'], ['gris', c.gris, 'Sin datos'], [null, c.ninguno, 'Sin avisos publicados todavía']]) {
    if (n) caja.append(el('section', { class: 'causa causa-resto' }, senal(k, 10), el('h2', { text: `${texto}: ${n} ${n === 1 ? 'destino' : 'destinos'}` })));
  }
}

function fraseOperacion() {
  const o = OPERACIONES.find((x) => x.id === estado.operacion);
  const n = destinosDeOperacion(estado.datos.destinos, fecha(), o.id).length;
  const e = etiquetaDia(fecha(), estado.hoy);
  const cuando = e.corto === 'Hoy' || e.corto === 'Mañana' ? e.corto : `El ${textoFecha(fecha()).split(' de ')[0]}`;
  const que = o.nombre.toLowerCase();
  if (!n) return `${cuando} no hay avisos que afecten ${que}.`;
  return `${cuando}, ${que} con posible afectación en ${n} ${n === 1 ? 'destino' : 'destinos'}.`;
}

function elegirPantalla(p) {
  estado.pantalla = p;
  pararRecorrido();
  document.body.dataset.pantalla = p;
  document.querySelectorAll('button.vista').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === p)));
  $('semana').hidden = p !== 'semana';
  $('itinerario').hidden = p !== 'itinerario';
  if (p !== 'mapa') window.scrollTo(0, 0);
  else { encuadrarMapa(); }
  actualizarTodo(false);
}

let recorrido = null;
function pararRecorrido() {
  clearInterval(recorrido);
  recorrido = null;
  $('reproducir').setAttribute('aria-pressed', 'false');
}
function alternarRecorrido() {
  // Con movimiento reducido no hay recorrido automático: el botón se oculta y los días se eligen a mano.
  if (recorrido || reducido.matches) { pararRecorrido(); return; }
  $('reproducir').setAttribute('aria-pressed', 'true');
  if (estado.dia === estado.dias.length - 1) elegirDia(0);
  recorrido = setInterval(() => {
    if (estado.dia >= estado.dias.length - 1) pararRecorrido();
    else elegirDia(estado.dia + 1);
  }, 1500);
}

function actualizarTodo(animar) {
  $('frase').textContent = estado.operacion ? fraseOperacion() : fraseGeneral(estado.datos.destinos, fecha(), estado.hoy, estado.vigente);
  pintarCausas();
  vistas.pintarFiltroMapa();
  if (estado.pantalla === 'semana') vistas.pintarSemana();
  if (estado.pantalla === 'itinerario') vistas.pintarItinerario();
  actualizarCapa(animar);
  mapas.actualizar(fecha());
  pintarLeyenda();
  pintarPanel();
  lluvia.reiniciar();
}

// ---------- mapa base ----------
function construirMapaBase() {
  const c = estado.caja;
  const mapa = $('mapa');
  const svg = sv('svg', { class: 'mapa-svg', id: 'mapa-svg', viewBox: `0 0 ${c.ancho} ${c.alto}`, preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': 'false', role: 'presentation' });
  const base = sv('g', { class: 'base', 'aria-hidden': 'true' });
  base.append(sv('rect', { class: 'mar', x: -5000, y: -5000, width: c.ancho + 10000, height: c.alto + 10000 }));
  if (estado.relieve) {
    const img = sv('image', { href: 'relieve.webp', x: 0, y: 0, width: c.ancho, height: c.alto, preserveAspectRatio: 'none' });
    img.addEventListener('error', () => { mapa.classList.add('sin-relieve'); img.remove(); });
    base.append(img);
  } else {
    mapa.classList.add('sin-relieve');
  }
  if (estado.geo) {
    const g = sv('g', { class: 'departamentos' });
    for (const f of estado.geo.features) {
      const d = caminoSvg(f.geometry, c);
      if (d) g.append(sv('path', { d }));
    }
    base.append(g);
  }
  svg.append(base);
  // Los destinos van en otro dibujo, encima de la lluvia animada.
  const arriba = sv('svg', { class: 'mapa-svg mapa-capa', id: 'mapa-capa', viewBox: `0 0 ${c.ancho} ${c.alto}`, preserveAspectRatio: 'xMidYMid meet' });
  const capa = sv('g', { class: 'capa' });
  arriba.append(capa);
  estado.capa = capa;
  mapa.prepend(svg);
  mapa.append(arriba);
}

// Perú y el recuadro de Cusco, en unidades del mapa.
function focoPeru(movil) {
  // En celular sobra ancho: se suma océano al oeste para el recuadro del Cusco.
  const a = proyectar(movil ? -85.2 : -81.5, 0.2, estado.caja);
  const b = proyectar(-68.5, movil ? -18.6 : -18.5, estado.caja);
  return { x: a.x, y: a.y, ancho: b.x - a.x, alto: b.y - a.y };
}

function esInmersivo() { return window.matchMedia('(min-width: 1100px)').matches; }

function encuadrarMapa() {
  const mapa = $('mapa');
  const W = mapa.clientWidth;
  const H = mapa.clientHeight;
  if (!W || !H) return;
  let libre;
  if (esInmersivo()) {
    const hoja = $('hoja').getBoundingClientRect();
    const izq = Math.max(W * 0.34, 400);
    const der = hoja.left - 32;
    libre = { x: izq, y: 66, ancho: Math.max(200, der - izq), alto: H - 66 - 40 };
  } else {
    libre = { x: 6, y: 6, ancho: W - 12, alto: H - 12 };
  }
  $('modos').style.setProperty('--modos-top', `${mapa.offsetTop + 8}px`);
  if (!esInmersivo()) libre = { x: 6, y: 48, ancho: W - 12, alto: H - 54 }; // deja sitio al selector de vista
  const vb = encuadrar(focoPeru(!esInmersivo()), { ancho: W, alto: H }, libre);
  estado.vb = vb;
  estado.s = W / vb.ancho;
  $('mapa-svg').setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.ancho} ${vb.alto}`);
  $('mapa-capa').setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.ancho} ${vb.alto}`);
  if (estado.datos) { construirCapa(); mapas?.actualizar(fecha()); }
}

// Unidades del mapa a píxeles de pantalla.
function aPx(lon, lat) {
  const p = proyectar(lon, lat, estado.caja);
  return { x: (p.x - estado.vb.x) * estado.s, y: (p.y - estado.vb.y) * estado.s };
}

// ---------- capa de destinos (en píxeles) ----------
const marcadores = new Map();

function construirCapa() {
  const capa = estado.capa;
  capa.replaceChildren();
  estado.recuadro = null;
  capa.setAttribute('transform', `translate(${estado.vb.x} ${estado.vb.y}) scale(${1 / estado.s})`);
  marcadores.clear();
  const W = $('mapa').clientWidth;
  const movil = W < 700;
  const defs = sv('defs');
  capa.append(defs);
  const guias = sv('g', { class: 'guias' });
  const recuadroG = sv('g', { class: 'recuadro' });
  const marcas = sv('g', { class: 'marcas' });
  const etiquetas = sv('g', { class: 'etiquetas' });
  const toques = sv('g', { class: 'toques' });
  capa.append(guias, recuadroG, marcas, etiquetas, toques);

  const destinos = estado.datos.destinos;
  const enCusco = destinos.filter((d) => ZONA_CUSCO.includes(d.id));
  const resto = destinos.filter((d) => !ZONA_CUSCO.includes(d.id));

  // Mapa general: apartar marcadores muy juntos.
  const minimo = movil ? 34 : 30;
  const reales = resto.map((d) => ({ id: d.id, ...aPx(d.lon, d.lat) }));
  const puestos = separar(reales, minimo);
  const posiciones = new Map();
  puestos.forEach((p, i) => posiciones.set(p.id, { x: p.x, y: p.y, rx: reales[i].x, ry: reales[i].y }));

  // Recuadro de Cusco, sobre el océano al suroeste.
  if (enCusco.length) {
    // Esquina superior derecha frente a la costa sur; se achica si no cabe en el océano.
    const H = $('mapa').clientHeight;
    const inmersivo = esInmersivo();
    // En computadora no debe quedar bajo la tira de días (abajo a la izquierda).
    const piso = inmersivo
      ? Math.min(H - 6, $('dias-nav').getBoundingClientRect().top - $('mapa').getBoundingClientRect().top - 12)
      : H - 6;
    // Alto necesario para filas de toque de 40 px o más; si falta, sube sin pasar sobre Trujillo o Lima.
    const necesario = 4 * 40 + 52;
    // En computadora, si frente a Ica no hay alto suficiente, sube frente a Lima y se corre al oeste.
    const sube = inmersivo && piso - aPx(-77.3, -12.6).y < necesario;
    const derecha = inmersivo ? aPx(sube ? -78.4 : -77.3, -13.4) : aPx(-78.7, -9.3);
    const ancho = Math.round(Math.min(inmersivo ? 200 : 176, derecha.x - 6));
    const tope = (inmersivo ? aPx(-77.3, sube ? -10.1 : -12.6) : aPx(-78.7, -8.6)).y;
    const y0 = Math.max(tope, Math.min(derecha.y, piso - necesario));
    const alto = Math.round(Math.min(necesario + 8, piso - y0));
    const rec = { x: derecha.x - ancho, y: y0, ancho, alto };
    const zonaReal = enCusco.map((d) => aPx(d.lon, d.lat));
    const xs = zonaReal.map((p) => p.x);
    const ys = zonaReal.map((p) => p.y);
    const marco = { x: Math.min(...xs) - 9, y: Math.min(...ys) - 9, ancho: Math.max(...xs) - Math.min(...xs) + 18, alto: Math.max(...ys) - Math.min(...ys) + 18 };
    guias.append(
      sv('rect', { class: 'zona-marco', x: marco.x, y: marco.y, width: marco.ancho, height: marco.alto }),
      sv('line', { class: 'zona-linea', x1: marco.x, y1: marco.y + marco.alto, x2: rec.x + rec.ancho, y2: rec.y }),
    );
    const clip = sv('clipPath', { id: 'clip-cusco' }, sv('rect', { x: rec.x, y: rec.y, width: rec.ancho, height: rec.alto }));
    defs.append(clip);
    recuadroG.append(sv('rect', { class: 'recuadro-fondo', x: rec.x, y: rec.y, width: rec.ancho, height: rec.alto }));
    const k = (estado.caja.ancho / (estado.caja.este - estado.caja.oeste)) / (estado.caja.alto / (estado.caja.norte - estado.caja.sur));
    const margen = movil ? 26 : 34;
    const cajaZ = cajaRecuadro(enCusco, { x: 0, y: 0, ancho: rec.ancho, alto: rec.alto }, margen, k);
    estado.cajaZ = cajaZ;
    if (estado.relieve && !$('mapa').classList.contains('sin-relieve') && Math.min(rec.ancho, rec.alto) > 2 * margen + 10) {
      const a = proyectar(estado.caja.oeste, estado.caja.norte, cajaZ);
      const b = proyectar(estado.caja.este, estado.caja.sur, cajaZ);
      recuadroG.append(sv('image', { href: 'relieve.webp', x: rec.x + a.x, y: rec.y + a.y, width: b.x - a.x, height: b.y - a.y, preserveAspectRatio: 'none', 'clip-path': 'url(#clip-cusco)' }));
    }
    recuadroG.append(
      sv('rect', { class: 'recuadro-borde', x: rec.x, y: rec.y, width: rec.ancho, height: rec.alto }),
      sv('text', { class: 'recuadro-titulo', x: rec.x + 8, y: rec.y + 16, text: 'Zona del Cusco' }),
    );
    // Escalera de norte a sur, cada nombre a la derecha en su propia línea: nada se encima.
    let ubicados;
    {
      ubicados = escalonar(enCusco, rec, { arriba: 46, abajo: 20, izquierda: 4, etiqueta: movil ? 96 : 104 }).map((p) => {
        const d = enCusco.find((x) => x.id === p.id);
        const r = proyectar(d.lon, d.lat, cajaZ);
        return { ...p, xReal: rec.x + r.x, yReal: rec.y + r.y };
      });
      rec.escalera = true;
    }
    for (const p of ubicados) posiciones.set(p.id, { x: p.x, y: p.y, rx: p.xReal, ry: p.yReal, recuadro: rec });
    const ys2 = ubicados.map((p) => p.y).sort((a, b) => a - b);
    estado.pasoRecuadro = ys2.length > 1 ? Math.min(...ys2.slice(1).map((y, i) => y - ys2[i])) : 44;
    estado.recuadro = rec;
    // En computadora, la leyenda (abajo a la izquierda) no debe pasar por debajo del recuadro.
    $('leyenda').style.setProperty('max-width', inmersivo ? `${Math.max(240, Math.round(rec.x - 36 - 14))}px` : 'none');
    // Puntos reales pequeños en el mapa general.
    for (const p of zonaReal) guias.append(sv('circle', { class: 'punto-real', cx: p.x, cy: p.y, r: 2 }));
  }

  for (const d of destinos) {
    const pos = posiciones.get(d.id);
    if (!pos) continue;
    if (Math.hypot(pos.x - pos.rx, pos.y - pos.ry) > 5 && !pos.recuadro?.escalera) {
      guias.append(sv('line', { class: 'guia', x1: pos.rx, y1: pos.ry, x2: pos.x, y2: pos.y }));
      if (!pos.recuadro) guias.append(sv('circle', { class: 'punto-real', cx: pos.rx, cy: pos.ry, r: 2 }));
    }
    // Dibujo (abajo) y zona de toque (arriba) van separados: el dibujo apila los de más riesgo
    // encima, y las zonas de toque siguen el orden de la lista para el teclado.
    const visual = sv('g', { class: 'senal-mapa', transform: `translate(${pos.x} ${pos.y})`, 'aria-hidden': 'true' });
    const forma = sv('path', { class: 'forma' });
    visual.append(forma);
    marcas.append(visual);
    const g = sv('g', { class: 'marcador', tabindex: '0', role: 'button', transform: `translate(${pos.x} ${pos.y})` });
    if (pos.recuadro?.escalera) {
      // Fila completa (señal y nombre) como zona de toque, sin pisar a las vecinas.
      const fin = pos.recuadro.x + pos.recuadro.ancho - 3;
      const paso = estado.pasoRecuadro ?? 40;
      const alto = Math.max(30, Math.min(44, paso - 1));
      g.append(sv('rect', { class: 'toque', x: -17, y: -alto / 2, width: fin - pos.x + 17, height: alto, rx: 4 }));
    } else {
      g.append(sv('circle', { class: 'toque', r: movil ? 20 : 16 })); // 40 px de toque en celular
    }
    g.addEventListener('click', () => abrirFicha(d.id, true));
    g.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrirFicha(d.id, true); }
    });
    toques.append(g);
    const etiqueta = sv('text', { class: 'etiqueta' });
    etiquetas.append(etiqueta);
    marcadores.set(d.id, { d, g, visual, forma, etiqueta, pos, rango: 0 });
  }
  actualizarCapa(false);
}

function actualizarCapa(animar) {
  if (!estado.datos || !marcadores.size) return;
  const f = fecha();
  const movil = $('mapa').clientWidth < 700;
  const modo = estado.modo;
  $('mapa').dataset.modo = modo;
  $('mapa').classList.toggle('animar', Boolean(animar) && !reducido.matches);
  const orden = [];
  for (const m of marcadores.values()) {
    const dia = visto(m.d, f);
    const color = colorMostrado(dia, estado.vigente);
    const k = claveColor(color);
    const nivel = nivelDe(color);
    m.rango = nivel.rango;
    m.color = color;
    m.forma.setAttribute('d', trazoForma(nivel.forma, tam(k, movil, modo)));
    m.forma.setAttribute('class', `forma forma-${k}`);
    const fuera = estado.operacion && !afectaOperacion(dia, estado.operacion);
    m.g.classList.toggle('atenuado', Boolean(fuera));
    m.visual.classList.toggle('atenuado', Boolean(fuera));
    m.visual.classList.toggle('elegido', estado.elegido === m.d.id);
    m.g.classList.toggle('elegido', estado.elegido === m.d.id);
    const motivo = [dia?.motivos?.[0]?.texto, tambien(dia)].filter(Boolean).join('. ');
    let extra = null;
    if (estado.vigente === 'actual' && modo === 'lluvia') {
      const c = cifraLluviaLista(dia, esMedioPlazo(f, estado.hoy));
      extra = c ? c.largo : null;
      if (extra && !esMedioPlazo(f, estado.hoy) && Number.isFinite(dia?.probLluvia)) extra += `; probabilidad de lluvia: ${dia.probLluvia} %`;
    } else if (estado.vigente === 'actual' && modo === 'temperatura') {
      const t = etiquetaMapa(dia, modo);
      extra = t ? `Temperatura máxima: ${t}` : null;
    }
    m.g.setAttribute('aria-label', `${m.d.nombre}: ${nivel.palabra}${motivo && estado.vigente === 'actual' ? `. ${motivo}` : ''}${extra ? `. ${extra}` : ''}`);
    orden.push(m);
  }
  // Dibujo: los de más riesgo, por encima.
  orden.sort((a, b) => a.rango - b.rango);
  const marcas = orden[0]?.visual.parentNode;
  for (const m of orden) marcas.append(m.visual);
  // Teclado: de más a menos riesgo, igual que la lista.
  const toques = orden[0]?.g.parentNode;
  for (const d of ordenarDestinos(estado.datos.destinos, [], f, estado.vigente)) {
    const m = marcadores.get(d.id);
    if (m) toques.append(m.g);
  }
  colocarEtiquetas(orden, movil, modo, f);
}

function limiteDerecho() {
  const W = $('mapa').clientWidth;
  return esInmersivo() ? Math.min(W, $('hoja').getBoundingClientRect().left - 8) : W;
}

function colocarEtiquetas(orden, movil, modo, f) {
  const W = limiteDerecho();
  const ocupado = [];
  const choca = (r, dentro) => ocupado.some((o) => !(dentro && o.recuadro) && r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y);
  const r0 = modo === 'riesgo' ? 10 : 6;
  for (const m of orden) ocupado.push({ x: m.pos.x - r0, y: m.pos.y - r0, w: 2 * r0, h: 2 * r0 });
  const rec = estado.recuadro;
  if (rec) ocupado.push({ x: rec.x, y: rec.y, w: rec.ancho, h: rec.alto, recuadro: true });
  const tam = modo === 'riesgo' ? (movil ? 12.5 : 14) : (movil ? 13 : 14);
  const prioridad = [...orden].reverse();
  for (const m of prioridad) {
    const dia = diaDe(m.d, f);
    let texto;
    let obligado;
    let soloLados = false;
    let largo = null;
    if (modo === 'riesgo') {
      texto = m.d.nombre;
      obligado = m.color === 'rojo' || m.color === 'naranja' || estado.elegido === m.d.id || Boolean(m.pos.recuadro);
      // En celular, los amarillos llevan nombre solo si cabe a un lado sin chocar.
      if (movil && !obligado && m.color !== 'amarillo') { m.etiqueta.textContent = ''; continue; }
      soloLados = movil && !obligado;
    } else {
      // Desde 700 px, nombre y cifra («Máncora 6,4 mm»); en celular, solo la cifra.
      // Con datos antiguos, las vistas de cifras no muestran cifras.
      // Lluvia en corto plazo: los milímetros y, si cabe sin encimar, la probabilidad de lluvia (no en celular).
      const medio = esMedioPlazo(f, estado.hoy);
      const cifra = estado.vigente === 'actual' ? etiquetaMapa(dia, modo, { medio }) : null;
      if (!cifra) { m.etiqueta.textContent = ''; continue; }
      // Con el mapa de probabilidad, solo el nombre: la cifra de la lista usa otro límite y no debe leerse contra el color.
      const soloNombre = modo === 'lluvia' && medio && mapas.tipoPara(f) === 'probabilidad';
      texto = soloNombre ? m.d.nombre : movil ? cifra : `${m.d.nombre} ${cifra}`;
      obligado = !soloNombre || !movil || Boolean(m.pos.recuadro);
      if (modo === 'lluvia' && !medio && !movil && !mapas.tipoPara(f)) {
        const conP = etiquetaMapa(dia, modo, { medio, conProbabilidad: true });
        if (conP !== cifra) largo = `${m.d.nombre} ${conP}`;
      }
    }
    const t = m.pos.recuadro ? Math.min(tam, 12) : tam;
    const ubicar = (texto, obligado) => {
      const w = texto.length * t * 0.56;
      const h = t;
      const dx = modo === 'riesgo' ? 13 : 9;
      let lado = null;
      const lim = m.pos.recuadro;
      const cabe = (r) => !lim || (r.x >= lim.x + 2 && r.x + r.w <= lim.x + lim.ancho - 2 && r.y >= lim.y + 18 && r.y + r.h <= lim.y + lim.alto - 2);
      const derecha = { x: m.pos.x + dx, y: m.pos.y - h / 2, ancla: 'start' };
      const izquierda = { x: m.pos.x - dx - w, y: m.pos.y - h / 2, ancla: 'end' };
      const abajo = { x: m.pos.x - w / 2, y: m.pos.y + 11, ancla: 'middle' };
      const arriba = { x: m.pos.x - w / 2, y: m.pos.y - 11 - h, ancla: 'middle' };
      // Junto al borde derecho (panel), debajo o encima alineado hacia la izquierda.
      const abajoIzq = { x: m.pos.x + 8 - w, y: m.pos.y + 11, ancla: 'end' };
      const arribaIzq = { x: m.pos.x + 8 - w, y: m.pos.y - 11 - h, ancla: 'end' };
      const opciones = soloLados ? [derecha, izquierda] : [derecha, izquierda, abajo, arriba, abajoIzq, arribaIzq];
      const solape = (r) => ocupado.reduce((a, o) => {
        if (lim && o.recuadro) return a;
        const ox = Math.max(0, Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x));
        const oy = Math.max(0, Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y));
        return a + ox * oy;
      }, 0);
      for (const o of opciones) {
        const r = { x: o.x, y: o.y, w, h };
        if (r.x < 2 || r.x + w > W - 2) continue;
        if (!choca(r, Boolean(lim)) && cabe(r)) { lado = o; break; }
      }
      if (!lado && obligado) {
        const validas = opciones.filter((o) => cabe({ x: o.x, y: o.y, w, h }) && o.x >= 2 && o.x + w <= W - 2);
        lado = (validas.length ? validas : opciones)
          .map((o) => ({ o, v: solape({ x: o.x, y: o.y, w, h }) }))
          .sort((a, b) => a.v - b.v)[0].o;
      }
      return lado ? { lado, w, h } : null;
    };
    let res = largo ? ubicar(largo, false) : null;
    if (res) texto = largo;
    else res = ubicar(texto, obligado);
    if (!res) { m.etiqueta.textContent = ''; continue; }
    const { lado, w, h } = res;
    ocupado.push({ x: lado.x, y: lado.y, w, h });
    m.etiqueta.textContent = texto;
    const x = lado.ancla === 'start' ? lado.x : lado.ancla === 'end' ? lado.x + w : lado.x + w / 2;
    m.etiqueta.setAttribute('x', String(x));
    m.etiqueta.setAttribute('y', String(lado.y + h * 0.82));
    m.etiqueta.setAttribute('text-anchor', lado.ancla);
    m.etiqueta.setAttribute('class', `etiqueta etiqueta-${modo}${m.pos.recuadro ? ' etiqueta-recuadro' : ''}`);
    m.etiqueta.setAttribute('font-size', String(t));
  }
}

// ---------- leyenda ----------
function pintarLeyenda() {
  const caja = $('leyenda');
  caja.replaceChildren();
  $('mapa').dataset.modo = estado.modo;
  caja.dataset.modo = estado.modo;
  const f = fecha();
  if (estado.modo === 'riesgo') {
    const vistosHoy = estado.datos.destinos.map((d) => ({ ...d, dias: [visto(d, f)] }));
    const c = contarColores(vistosHoy, f, estado.vigente);
    const ul = el('ul', { class: 'conteo' });
    for (const k of ['rojo', 'naranja', 'amarillo', 'verde', 'gris']) {
      if (!c[k]) continue;
      ul.append(el('li', {}, senal(k, 9), el('span', { class: 'conteo-n', text: String(c[k]) }), el('span', { text: NIVELES[k].palabra })));
    }
    if (c.ninguno) ul.append(el('li', {}, senal(null, 9), el('span', { class: 'conteo-n', text: String(c.ninguno) }), el('span', { text: 'Sin color todavía' })));
    caja.append(ul);
  } else if (estado.vigente !== 'actual') {
    caja.append(el('p', { text: 'Los datos no son de hoy: no se muestran cifras.' }));
  } else {
    const tipo = mapas.tipoPara(f);
    if (!tipo) {
      caja.append(el('p', { text: textoSinMapa(estado.modo, { medio: esMedioPlazo(f, estado.hoy), carga: mapas.carga() }) }));
      return;
    }
    const e = ESCALAS[tipo];
    const svg = sv('svg', { class: 'escala', viewBox: '0 0 360 40', role: 'img', 'aria-label': e.descripcion });
    const grad = sv('linearGradient', { id: 'escala-color' });
    for (let i = 0; i <= 60; i++) grad.append(sv('stop', { offset: `${(i / 60) * 100}%`, 'stop-color': `rgb(${e.color(e.inversa(i / 60)).join(',')})` }));
    svg.append(sv('defs', {}, grad), sv('rect', { x: 0, y: 2, width: 360, height: 16, rx: 3, fill: 'url(#escala-color)' }));
    for (const v of e.marcas) {
      const x = e.posicion(v) * 360;
      svg.append(sv('text', { x, y: 35, 'text-anchor': x < 8 ? 'start' : x > 345 ? 'end' : 'middle', class: 'escala-n', text: `${v}${e.unidad}` }));
    }
    caja.append(el('p', { class: 'leyenda-titulo', text: tipo === 'lluvia' && f === estado.hoy ? 'Lluvia prevista para lo que queda del día, en mm' : e.titulo }), svg,
      el('p', { text: extremosDelDia(tipo, f) }), el('p', { id: 'punto', text: textoPunto(null) }));
  }
}

function extremosDelDia(tipo, f) {
  if (tipo === 'probabilidad') return 'La lista usa el límite de cada destino: 1, 10 o 20 mm, según la zona.';
  const clave = tipo === 'temperatura' ? 'tmax' : 'lluviaMm';
  const l = estado.datos.destinos.map((d) => ({ n: d.nombre, v: diaDe(d, f)?.[clave] })).filter((o) => Number.isFinite(o.v)).sort((a, b) => b.v - a.v);
  if (!l.length) return '';
  if (tipo === 'temperatura') return `De ${Math.round(l.at(-1).v)}° en ${l.at(-1).n} a ${Math.round(l[0].v)}° en ${l[0].n}.`;
  const con = l.filter((o) => o.v >= 1).slice(0, 3);
  return con.length ? `Donde más llueve: ${con.map((o) => `${o.n}, ${String(o.v).replace('.', ',')} mm`).join('; ')}.` : 'Ningún destino llega a 1 mm.';
}

// ---------- lluvia animada ----------
const lluvia = (() => {
  const lienzo = $('lluvia');
  const ctx = lienzo.getContext('2d');
  let gotas = [];
  let pedido = 0;
  let ultimo = 0;
  let semilla = 7;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };

  function medir() {
    const r = { width: $('mapa').clientWidth, height: $('mapa').clientHeight };
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (lienzo.width !== Math.round(r.width * dpr) || lienzo.height !== Math.round(r.height * dpr)) {
      lienzo.width = Math.round(r.width * dpr);
      lienzo.height = Math.round(r.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return r;
  }
  /** Las gotas caen donde el mapa dice que llueve: más milímetros o más probabilidad, más gotas. */
  function nueva(r) {
    for (let i = 0; i < 14; i++) {
      const x = azar() * r.width;
      const y = azar() * r.height;
      const p = mapas.leer(x, y);
      if (!p) continue;
      const fuerza = (p.tipo === 'lluvia' ? gotasLluvia(p.valor) : gotasProbabilidad(p.valor)) / 90;
      if (azar() < fuerza) return { x, y, cae: 0, hasta: 14 + azar() * 16, v: 46 + azar() * 34, largo: 5 + azar() * 4 };
    }
    return null;
  }
  function dibujar(dt) {
    const r = medir();
    ctx.clearRect(0, 0, r.width, r.height);
    const total = Math.min(240, Math.round((r.width * r.height) / 4200));
    while (gotas.length < total) { const g = nueva(r); gotas.push(g ?? { espera: 0.4 + azar() }); if (!g && !dt) break; }
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < gotas.length; i++) {
      const g = gotas[i];
      if (g.espera) { g.espera = Math.max(0, g.espera - dt); if (!g.espera) gotas[i] = nueva(r) ?? { espera: 0.4 + azar() }; continue; }
      g.cae += g.v * dt;
      if (g.cae > g.hasta) { gotas[i] = nueva(r) ?? { espera: 0.4 + azar() }; continue; }
      const a = dt ? Math.sin(Math.PI * Math.min(1, g.cae / g.hasta)) : 0.8;
      const x = g.x - g.cae * 0.18;
      const y = g.y + g.cae;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.85 * a).toFixed(2)})`;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - g.largo * 0.18, y + g.largo); ctx.stroke();
    }
  }
  function cuadro(t) {
    pedido = 0;
    if (!activo()) return;
    const dt = ultimo ? Math.min(0.1, (t - ultimo) / 1000) : 0;
    if (t - ultimo >= 33 || !ultimo) { // unos 30 cuadros por segundo
      dibujar(dt);
      ultimo = t;
    }
    pedido = requestAnimationFrame(cuadro);
  }
  function activo() {
    return animacionActiva({ modo: estado.modo, oculto: document.hidden, reducido: reducido.matches, hayDatos: Boolean(estado.datos), vigente: estado.vigente });
  }
  function reiniciar() {
    if (pedido) cancelAnimationFrame(pedido);
    pedido = 0;
    ultimo = 0;
    const r = medir();
    if (!['lluvia', 'probabilidad'].includes(mapas?.tipoPara(fecha()))) { ctx.clearRect(0, 0, r.width, r.height); gotas = []; return; }
    gotas = [];
    if (reducido.matches) { semilla = 7; dibujar(0); return; } // versión fija
    if (!document.hidden) pedido = requestAnimationFrame(cuadro);
  }
  return { reiniciar };
})();

// ---------- panel: lista o ficha ----------
function pintarPanel() {
  if (estado.vista === 'ficha' && estado.elegido) pintarFicha();
  else pintarLista();
}

function textoPrincipal(dia, color) {
  return textoPrincipalPuro(dia, color, { vigente: estado.vigente, esHoy: fecha() === estado.hoy });
}

function cifra(n, sufijo) {
  return Number.isFinite(n) ? `${String(Math.round(n * 10) / 10).replace('.', ',')}${sufijo}` : 'sin dato';
}

function pintarLista() {
  const panel = $('panel');
  panel.replaceChildren();
  const f = fecha();
  const zona = estado.zona.ids.filter((id) => estado.datos.destinos.some((d) => d.id === id));
  let destinos = ordenarDestinos(estado.datos.destinos, zona, f, estado.vigente);
  const op = OPERACIONES.find((o) => o.id === estado.operacion);
  if (op) {
    const rango = (d) => nivelDe(visto(d, f).color).rango;
    destinos = destinosDeOperacion(destinos, f, op.id).sort((a, b) => rango(b) - rango(a) || a.nombre.localeCompare(b.nombre, 'es'));
  }
  const titulo = op ? op.nombre : 'Destinos';
  const cab = el('div', { class: 'panel-cabeza' }, el('h2', { text: titulo }),
    el('p', { class: 'panel-dia', text: textoFecha(f) }));
  if (op) {
    const b = el('button', { type: 'button', class: 'boton-texto', text: 'Ver todos los destinos' });
    b.addEventListener('click', () => { estado.operacion = null; actualizarTodo(true); });
    cab.append(b);
  }
  panel.append(cab);
  if (estado.vigente === 'actual' && esMedioPlazo(f, estado.hoy)) {
    panel.append(el('p', { class: 'vacio', text: 'En azul: probabilidad de que la lluvia llegue al límite del destino (1, 10 o 20 mm, según la zona).' }));
  }

  const enZona = destinos.filter((d) => zona.includes(d.id));
  const otros = destinos.filter((d) => !zona.includes(d.id));
  if (op && !destinos.length) panel.append(el('p', { class: 'vacio', text: 'Ningún destino tiene avisos que afecten esta operación ese día.' }));
  if (enZona.length) panel.append(el('div', { class: 'grupo' }, el('h3', { text: 'Mi zona' }), filas(enZona, f)));
  if (otros.length) panel.append(el('div', { class: 'grupo' }, enZona.length ? el('h3', { text: 'Otros destinos' }) : null, filas(otros, f)));
}

/** «También: lluvia, huaicos»: los demás peligros del destino. */
function tambien(dia) {
  const o = estado.vigente === 'actual' ? otrosPeligros(dia) : [];
  return o.length ? `También: ${o.join(', ').toLowerCase()}` : '';
}

function filas(destinos, f) {
  const ul = el('ul', { class: 'filas' });
  for (const d of destinos) {
    const dia = visto(d, f);
    const color = colorMostrado(dia, estado.vigente);
    const ll = cifraLluviaLista(dia, esMedioPlazo(f, estado.hoy));
    const b = el('button', { type: 'button', class: 'fila', 'aria-label': `${d.nombre}: ${nivelDe(color).palabra}. ${textoPrincipal(dia, color)}${tambien(dia) ? `. ${tambien(dia)}` : ''}${ll ? `. ${ll.largo}` : ''}` },
      senal(color, 12),
      el('span', { class: 'fila-texto' }, el('span', { class: 'fila-nombre', text: d.nombre }),
        el('span', { class: 'fila-motivo', text: quitarNumeroAviso(textoPrincipal(dia, color)) }),
        tambien(dia) ? el('span', { class: 'fila-tambien', text: tambien(dia) }) : null),
      el('span', { class: 'fila-cifras', 'aria-hidden': 'true' },
        el('span', { class: 'fila-max', text: Number.isFinite(dia?.tmax) ? `${Math.round(dia.tmax)}°` : '' }),
        el('span', { class: `fila-lluvia${ll && esMedioPlazo(f, estado.hoy) ? ' fila-prob' : ''}`, text: ll ? ll.texto : '' })));
    b.addEventListener('click', () => abrirFicha(d.id, true));
    ul.append(el('li', {}, b));
  }
  return ul;
}

// Abrir una ficha agrega una entrada al historial; «atrás» y Escape vuelven a la lista en la misma posición.
function abrirFicha(id, enfocar, desdeHistorial = false) {
  if (estado.vista !== 'ficha') estado.posLista = { y: window.scrollY, hoja: $('hoja').scrollTop };
  if (!desdeHistorial) history.pushState({ ficha: id }, '');
  estado.elegido = id;
  estado.vista = 'ficha';
  estado.motivosAbiertos = false;
  actualizarCapa(false);
  pintarFicha();
  if (enfocar) {
    const panel = $('panel');
    if (!esInmersivo()) panel.scrollIntoView({ behavior: reducido.matches ? 'auto' : 'smooth', block: 'start' });
    else $('hoja').scrollTo({ top: panel.offsetTop - 16, behavior: reducido.matches ? 'auto' : 'smooth' });
    panel.focus({ preventScroll: true });
  }
}

function pedirVolver() {
  if (history.state?.ficha) history.back(); // popstate vuelve a la lista
  else volverALista();
}

function volverALista() {
  const id = estado.elegido;
  estado.vista = 'lista';
  estado.elegido = null;
  actualizarCapa(false);
  pintarLista();
  const b = [...$('panel').querySelectorAll('button.fila')].find((x) => x.getAttribute('aria-label')?.startsWith(
    estado.datos.destinos.find((d) => d.id === id)?.nombre ?? '\u0000'));
  (b ?? $('panel')).focus({ preventScroll: true });
  const pos = estado.posLista;
  if (pos) {
    window.scrollTo(0, pos.y);
    $('hoja').scrollTop = pos.hoja;
  }
}

window.addEventListener('popstate', (ev) => {
  if (!estado.datos) return;
  const id = ev.state?.ficha;
  if (id && estado.datos.destinos.some((d) => d.id === id)) abrirFicha(id, true, true);
  else if (estado.vista === 'ficha') volverALista();
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && estado.vista === 'ficha' && estado.datos) { ev.preventDefault(); pedirVolver(); }
});

function pintarFicha() {
  const d = estado.datos.destinos.find((x) => x.id === estado.elegido);
  if (!d) { estado.vista = 'lista'; pintarLista(); return; }
  const f = fecha();
  const dia = diaDe(d, f);
  const color = colorMostrado(dia, estado.vigente);
  const nivel = nivelDe(color);
  const panel = $('panel');
  panel.replaceChildren();

  const volver = el('button', { type: 'button', class: 'boton-texto volver', text: 'Volver a la lista' });
  volver.addEventListener('click', pedirVolver);
  panel.append(volver);

  const enZona = estado.zona.ids.includes(d.id);
  const zonaB = el('button', { type: 'button', class: 'boton-zona', 'aria-pressed': String(enZona), text: enZona ? 'Quitar de Mi zona' : 'Agregar a Mi zona' });
  zonaB.addEventListener('click', () => {
    const ids = enZona ? estado.zona.ids.filter((x) => x !== d.id) : [...estado.zona.ids, d.id];
    const ok = guardarZona(almacen, ids);
    estado.zona = { ids, guardable: ok };
    pintarFicha();
    $('panel').querySelector('.boton-zona')?.focus();
  });

  panel.append(el('div', { class: `ficha-cabeza ficha-${claveColor(color)}` },
    senal(color, 30),
    el('div', {},
      el('h2', { class: 'ficha-nombre', text: d.nombre }),
      el('p', { class: 'ficha-nivel' }, el('strong', { text: nivel.palabra }), document.createTextNode(` el ${textoFecha(f)}`)),
      el('p', { class: 'ficha-region', text: d.region }))));
  panel.append(el('p', { class: 'ficha-principal', text: sinCorte(textoPrincipal(dia, color)) }));
  const calor = estado.vigente === 'actual' ? notaCalor(dia?.motivos?.[0]) : null;
  if (calor) panel.append(el('p', { class: 'chico', text: calor }));
  if (!estado.zona.guardable) panel.append(el('p', { class: 'vacio', text: 'Este navegador no deja guardar Mi zona: la elección se perderá al cerrar la página.' }));
  if (d.nota) panel.append(el('p', { class: 'nota', text: d.nota }));
  if (estado.vigente === 'antiguo') panel.append(el('p', { class: 'nota', text: 'Lo que sigue es de la última actualización y puede haber cambiado.' }));

  if (dia?.afecta?.length) {
    panel.append(el('section', { class: 'bloque' }, el('h3', { text: 'Qué puede afectar' }),
      el('ul', { class: 'afecta' }, ...dia.afecta.map((x) => el('li', { text: x })))));
  }

  // Motivos
  // El primer motivo ya está arriba; aquí van los demás.
  const motivos = (dia?.motivos ?? []).slice(1);
  if (motivos.length) {
    const sec = el('section', { class: 'bloque' }, el('h3', { text: motivos.length === 1 ? 'Otro motivo' : `Otros ${motivos.length} motivos` }));
    const ul = el('ul', { class: 'motivos' });
    const tope = 5;
    const ver = estado.motivosAbiertos ? motivos : motivos.slice(0, tope);
    for (const m of ver) {
      const c = estado.vigente === 'actual' ? m.color : 'gris';
      const nc = estado.vigente === 'actual' ? notaCalor(m) : null;
      ul.append(el('li', {}, senal(Object.hasOwn(NIVELES, c) ? c : 'gris', 8), el('span', { text: sinCorte(m.texto) },
        nc ? el('span', { class: 'chico bloque-linea', text: nc }) : null)));
    }
    sec.append(ul);
    if (motivos.length > tope && !estado.motivosAbiertos) {
      const mas = el('button', { type: 'button', class: 'boton-texto', text: `Ver los otros ${motivos.length - tope} motivos` });
      mas.addEventListener('click', () => { estado.motivosAbiertos = true; pintarFicha(); });
      sec.append(mas);
    }
    panel.append(sec);
  }
  if (dia?.informativos?.length) {
    panel.append(el('section', { class: 'bloque' }, el('h3', { text: 'También se informa' }),
      el('ul', { class: 'informativos' }, ...dia.informativos.map((x) => el('li', { text: sinCorte(x.texto) })))));
  }

  // Vías y trenes: estado de hoy
  const vias = Array.isArray(d.vias) ? d.vias : [];
  const secV = el('section', { class: 'bloque' }, el('h3', { text: 'Vías y trenes cercanos, hoy' }));
  // Sin el MTC leído hoy, la ficha no afirma que no hay tramos cortados.
  const tv = textoVias(estado.datos.fuentes, estado.vigente, vias);
  if (tv.mostrar) {
    const ul = el('ul', { class: 'vias' });
    for (const v of vias) {
      const tipo = { carretera: 'Carretera', tren: 'Tren', puerto: 'Puerto', aeropuerto: 'Aeropuerto' }[v.tipo] ?? 'Vía';
      const est = v.estado === 'interrumpido' ? (v.tipo === 'puerto' || v.tipo === 'aeropuerto' ? 'cerrado' : 'interrumpido') : 'con tránsito restringido';
      const dist = Number.isFinite(v.distanciaKm) ? `, a ${Math.round(v.distanciaKm)} km` : '';
      const linea = [el('strong', { text: `${tipo} ${est}` }), document.createTextNode(dist)];
      ul.append(el('li', { class: `via via-${v.estado}` }, v.detalle
        ? el('details', {}, el('summary', {}, el('span', {}, ...linea)), el('span', { class: 'via-detalle', text: v.detalle })) : el('span', {}, ...linea)));
    }
    secV.append(ul);
  }
  for (const t of tv.textos) secV.append(el('p', { class: 'vacio', text: t }));
  secV.append(el('p', { class: 'chico' }, document.createTextNode('Más tramos en las '), enlace('https://alertasviales.sutran.gob.pe/', 'alertas viales de SUTRAN'), document.createTextNode('.')));
  panel.append(secV);

  panel.append(graficoSieteDias(d));
  if (estado.vigente === 'actual' && estado.dias[0] === estado.hoy) {
    panel.lastChild.append(el('p', { class: 'chico', text: 'La lluvia de hoy cuenta desde la hora de actualización.' }));
  }
  panel.append(zonaB);
}

function abreviar(f) {
  const n = textoFecha(f).split(' ')[0] ?? '';
  return n.charAt(0).toUpperCase() + n.slice(1, 3);
}

function graficoSieteDias(d) {
  const frag = document.createDocumentFragment();
  const sec = el('section', { class: 'bloque' }, el('h3', { text: 'Temperatura, próximos 7 días' }));
  const dias = estado.dias.map((f) => ({ f, dia: diaDe(d, f) }));
  // Medidas en píxeles reales: las cifras se leen igual en celular y en computadora.
  const W = Math.max(300, Math.round($('panel').clientWidth || 380));
  const col = W / dias.length;
  const HG = 160;
  const svg = sv('svg', { class: 'grafico', viewBox: `0 0 ${W} ${HG}`, width: W, height: HG, role: 'img', 'aria-label': `Temperatura máxima y mínima de ${d.nombre} en los próximos 7 días. Las cifras están en la tabla siguiente.` });
  const tmax = dias.map((x) => x.dia?.tmax).filter(Number.isFinite);
  const tmin = dias.map((x) => x.dia?.tmin).filter(Number.isFinite);
  // Escala ajustada a las cifras del destino, con un margen mínimo de 10 grados.
  const centro = (Math.max(...tmax, ...tmin, 0) + Math.min(...tmax, ...tmin, 0)) / 2;
  const rango = Math.max(10, Math.max(...tmax, -99) - Math.min(...tmin, 99));
  const bajo = tmax.length && tmin.length ? Math.min(...tmin) - (rango - (Math.max(...tmax) - Math.min(...tmin))) / 2 : centro - 5;
  const yT = (t) => 112 - ((t - bajo) / rango) * 78;

  dias.forEach((x, i) => {
    if (i === estado.dia) svg.append(sv('rect', { class: 'graf-elegido', x: i * col + 1, y: 0, width: col - 2, height: HG, rx: 4 }));
  });
  const linea = (clave, cls) => {
    let dd = '';
    dias.forEach((x, i) => {
      const v = x.dia?.[clave];
      if (!Number.isFinite(v)) return;
      dd += `${dd ? 'L' : 'M'}${i * col + col / 2} ${yT(v)}`;
    });
    if (dd) svg.append(sv('path', { class: cls, d: dd }));
  };
  linea('tmax', 'graf-max');
  linea('tmin', 'graf-min');
  dias.forEach((x, i) => {
    const cx = i * col + col / 2;
    const v = x.dia;
    if (Number.isFinite(v?.tmax)) {
      svg.append(sv('circle', { class: 'graf-punto-max', cx, cy: yT(v.tmax), r: 4.5 }));
      svg.append(sv('text', { class: 'graf-tmax', x: cx, y: yT(v.tmax) - 10, 'text-anchor': 'middle', text: `${Math.round(v.tmax)}°` }));
    }
    if (Number.isFinite(v?.tmin)) {
      svg.append(sv('circle', { class: 'graf-punto-min', cx, cy: yT(v.tmin), r: 4 }));
      svg.append(sv('text', { class: 'graf-tmin', x: cx, y: yT(v.tmin) + 20, 'text-anchor': 'middle', text: `${Math.round(v.tmin)}°` }));
    }
    const e = etiquetaDia(x.f, estado.hoy);
    svg.append(sv('text', { class: 'graf-dia', x: cx, y: 152, 'text-anchor': 'middle', text: e.corto === 'Hoy' ? 'Hoy' : `${abreviar(x.f)} ${e.numero}` }));
    svg.append(sv('rect', { class: 'graf-toque', x: i * col, y: 0, width: col, height: HG },
      sv('title', { text: `${textoFecha(x.f)}: máxima ${cifra(v?.tmax, '°')}, mínima ${cifra(v?.tmin, '°')}` })));
  });
  sec.append(el('p', { class: 'leyenda-graf' }, el('span', { class: 'ley-max', text: 'Máxima' }), el('span', { class: 'ley-min', text: 'Mínima' })));
  sec.append(svg);
  const cielo = textoSimbolo(diaDe(d, fecha())?.simbolo).texto;
  if (cielo !== 'Sin descripción') sec.append(el('p', { class: 'chico', text: `Cielo previsto el ${textoFecha(fecha())}: ${cielo.toLowerCase()}.` }));
  frag.append(sec);

  // Lluvia: cuadrícula alineada a los mismos días, con un solo tono azul según el porcentaje.
  const secL = el('section', { class: 'bloque' }, el('h3', { text: 'Lluvia, próximos 7 días' }));
  secL.append(el('p', { class: 'frase-prob', text: fraseProbabilidad(diaDe(d, fecha())) }));
  const filasL = filasProbabilidad(dias.map((x) => ({ fecha: x.f, ...(x.dia ?? {}) })), estado.hoy);
  const grilla = el('div', { class: 'grilla-lluvia', 'aria-hidden': 'true' });
  grilla.style.setProperty('--columnas', String(dias.length));
  grilla.style.setProperty('--ancho', `${W}px`);
  for (const fila of filasL) {
    // Las filas de probabilidad llevan «en %» en el nombre: las celdas solo la cifra, para que quepan.
    const enPct = fila.clave !== 'mm';
    grilla.append(el('span', { class: 'grilla-titulo', text: enPct ? `${fila.titulo}, en %` : fila.titulo }));
    fila.celdas.forEach((c, i) => {
      const color = colorCeldaProbabilidad(c.pct);
      const visible = enPct && Number.isFinite(c.pct) ? String(c.pct) : c.texto;
      const celda = el('span', { class: `grilla-celda${i === estado.dia && c.texto ? ' grilla-elegida' : ''}${fila.clave === 'mm' ? ' grilla-mm' : ''}`, text: visible,
        title: `${textoFecha(dias[i].f)}: ${fila.titulo.toLowerCase()}, ${c.texto || 'no se muestra en medio plazo'}${c.palabra ? `, ${c.palabra}` : ''}` });
      if (color) { celda.style.setProperty('background-color', color.fondo); celda.style.setProperty('color', color.texto); }
      grilla.append(celda);
    });
  }
  secL.append(grilla);

  const tabla = el('table', {}, el('caption', { text: `Pronóstico de ${d.nombre}` }),
    el('thead', {}, el('tr', {}, el('th', { text: 'Día' }), el('th', { text: 'Cielo' }), el('th', { text: 'Máxima' }), el('th', { text: 'Mínima' }),
      ...filasL.map((x) => el('th', { text: x.titulo })))));
  const tb = el('tbody');
  dias.forEach((x, i) => {
    tb.append(el('tr', {}, el('td', { text: textoFecha(x.f) }), el('td', { text: textoSimbolo(x.dia?.simbolo).texto }),
      el('td', { text: cifra(x.dia?.tmax, '°') }), el('td', { text: cifra(x.dia?.tmin, '°') }),
      ...filasL.map((fl) => el('td', { text: fl.celdas[i].texto ? `${fl.celdas[i].texto}${fl.celdas[i].palabra ? `, ${fl.celdas[i].palabra}` : ''}` : 'no se muestra en medio plazo' }))));
  });
  tabla.append(tb);
  secL.append(el('div', { class: 'oculto' }, tabla));
  frag.append(secL);
  return frag;
}

// ---------- El Niño y fuentes ----------
function pintarNino() {
  const n = estado.datos.elNino;
  if (!n || typeof n.titulo !== 'string') return;
  $('nino-titulo').textContent = n.titulo;
  $('nino-fuente').textContent = [n.comunicado, n.fecha ? `del ${textoFecha(n.fecha)}` : ''].filter(Boolean).join(', ');
  $('nino-resumen').replaceChildren(...(Array.isArray(n.resumen) ? n.resumen : []).map((t) => el('li', { text: String(t) })));
  const u = enlaceSeguro(n.url);
  if (u) $('nino-enlace').setAttribute('href', u); else $('nino-enlace').remove();
  $('nino').hidden = false;
}

function pintarFuentes() {
  const ul = $('fuentes');
  ul.replaceChildren();
  const fuentes = estado.datos?.fuentes ?? [];
  if (!fuentes.length) {
    // Sin datos: las direcciones oficiales fijas, a la vista.
    $('plegable-fuentes').open = true;
    for (const f of FUENTES_OFICIALES) {
      ul.append(el('li', { class: 'fuente' }, el('span', { class: 'fuente-nombre' }, enlace(f.url, f.nombre), document.createTextNode(` (${f.que})`))));
    }
    return;
  }
  const palabra = { ok: 'Leída', parcial: 'Leída solo en parte', falla: 'No se pudo leer' };
  for (const f of fuentes) {
    const est = palabra[f.estado] ?? 'Sin dato';
    ul.append(el('li', { class: `fuente fuente-${f.estado}` },
      el('span', { class: 'fuente-estado', text: est }),
      el('span', { class: 'fuente-nombre' }, enlace(f.url, f.nombre), document.createTextNode(` (${QUE_LEE[f.id] ?? 'datos'})`)),
      f.consultado ? el('span', { class: 'chico', text: `Consultada el ${textoFecha(f.consultado)}` }) : null,
      f.mensaje ? el('span', { class: 'chico', text: f.mensaje }) : null,
      f.id === 'senamhi' ? avisosLeidos() : null));
  }
}

// Los avisos del SENAMHI en uso, cada uno con su enlace. Es el único lugar de la página donde se listan.
function avisosLeidos() {
  const avisos = (estado.datos?.avisos ?? []).filter((a) => a.destinos?.length && enlaceSeguro(a.url));
  if (!avisos.length) return null;
  return el('ul', { class: 'enlaces' }, ...avisos.map((a) => el('li', {}, enlace(a.url, `N.° ${a.numero}: ${a.titulo}`))));
}

iniciar();
