import type { Estado } from '../core/Estado';
import { DATASET_DISENO, SERIE_DIAGNOSTICO, SERIE_FINAL, SERIE_MANTENIMIENTO, type Dataset } from '../coaster/Dataset';
import { pchipEvaluar, pchipPendientes } from '../coaster/Pchip';
import { calcular, formatear } from '../pedagogy/MathEngine';
import { generarRetos, verificarReto, type Reto, type Habilidad } from '../pedagogy/Retos';
import { Bus } from '../core/Bus';
import { abrirAsistente, campoNumero, multiple, opciones, ordenar, selector, textoLibre, type CtxAsistente, type Paso } from './Asistente';
export type { Paso, CtxAsistente };
import { h, esc } from './Dom';
import { aViewBox, geometria, svgGrafica, tablaHtml } from './Graficas';
import { DOCUMENTOS, type Doc } from '../narrative/Historia';

/**
 * Actividades del CES-07. Desde la revisión pedagógica, cada habitación tiene UNA MISIÓN principal interactiva
 * (jugar ES la actividad: manipular, ordenar, construir, experimentar) y las comprobaciones breves aparecen solo
 * cuando aportan. Los ejercicios adicionales quedaron como PRÁCTICAS OPCIONALES (en los terminales de cada sala,
 * en la consola de cada máquina y en el Centro de conocimiento / modo 2D).
 */
export interface Hooks { registro: (i: number) => void; tanques: (v: number[]) => void }
type Ctx = CtxAsistente;

const ds = DATASET_DISENO, R = ds.registros, res = calcular(ds);
const f = (n: number) => formatear(n), fs = (n: number) => formatear(n, 1, true);
const dias = R.map((r) => r.dia);
const vistaDatos = () => `<div class="datos-ref"><b>Tabla de registros</b>${tablaHtml(ds)}<small>${esc(ds.aviso)}</small></div>`;
const clicSvg = (el: HTMLElement, fn: (i: number) => void) => el.addEventListener('click', (e) => { const t = (e.target as Element).closest('[data-i]'); if (t) fn(Number(t.getAttribute('data-i'))); });
const intentosPrevios = (ctx: Ctx, act: string, paso: string) => ctx.estado.paso(act, paso).intentos;

/** Modal simple de lectura (documentos, resúmenes). */
export function modal(ctx: Ctx, titulo: string, contenido: HTMLElement | string, boton = 'Cerrar', extra?: HTMLElement[]): Promise<void> {
  return new Promise((resolve) => {
    const cuerpo = h('div', { class: 'cuerpo' }); if (typeof contenido === 'string') cuerpo.innerHTML = contenido; else cuerpo.append(contenido);
    const cerrar = () => { capa.remove(); resolve(); };
    const capa = h('div', { class: 'capa' }, h('section', { class: 'panel doc', role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo },
      h('header', { class: 'cab' }, h('div', null, h('h2', null, titulo)), h('button', { class: 'cerrar', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '✕')),
      cuerpo, h('footer', { class: 'pie' }, ...(extra ?? []), h('button', { class: 'btn pri', type: 'button', onclick: cerrar }, boton))));
    ctx.capas.appendChild(capa); (capa.querySelector('.btn.pri') as HTMLElement).focus();
  });
}
export function mostrarDoc(ctx: Ctx, id: string): Promise<void> {
  const d: Doc = DOCUMENTOS[id]!;
  ctx.estado.documento(id);
  if (d.pista && !ctx.estado.p.pistasVistas.includes(d.pista)) { ctx.estado.p.pistasVistas.push(d.pista); ctx.estado.guardar(); }
  const html = `<div class="documento">${d.sello ? `<div class="sello">${esc(d.sello)}</div>` : ''}<p class="origen">${esc(d.origen)}</p>${d.parrafos.map((p) => `<p>${p}</p>`).join('')}</div>`;
  return modal(ctx, d.titulo, html, 'Guardar en la bitácora de documentos');
}

/* ======================= CAPÍTULO 1 · ARCHIVO — Misión: recuperar y organizar los módulos de datos ======================= */
export function arOrganizar(ctx: Ctx, hk: Hooks): Paso[] {
  let ord: ReturnType<typeof ordenar>;
  return [
    {
      id: 'demo', titulo: 'Cómo se lee un módulo de datos', seccion: 'datos', boton: 'Comenzar ▶',
      intro: 'Los siete módulos de datos llegaron desordenados por el cierre. Cada uno guarda <b>dos variables</b>: el <b>día</b> (el tiempo avanza solo: variable independiente) y el <b>nivel del agua</b> en <b>metros</b> (lo que se mide: variable dependiente).',
      render: (host) => {
        host.innerHTML = `<div class="datos-ref"><b>Un módulo organizado</b><table class="tabla"><thead><tr><th>Día</th><th>Nivel</th><th>Unidad</th></tr></thead><tbody><tr><td>${dias[0]}</td><td>${f(R[0]!.nivel)}</td><td>m</td></tr><tr><td>…</td><td>…</td><td>m</td></tr></tbody></table></div>`;
        host.append(h('div', { class: 'pool', html: `<span class="tarjeta sel">${dias[0]}<br><b>${f(R[0]!.nivel)} m</b></span>` }),
          h('p', { class: 'nota' }, `Ejemplo: el módulo de ${dias[0].toLowerCase()} va primero, en la posición «Día 1». La semana corre de lunes a domingo.`));
      },
      verificar: () => ({ ok: true, msg: 'Coloca el resto de los módulos: cada acierto restaura un espacio del tablero del atrio.' }),
    },
    {
      id: 'orden', titulo: 'Recuperar y organizar los siete registros', seccion: 'datos',
      intro: 'Toca una tarjeta y luego la posición donde va. Mover tarjetas es libre: nada se cuenta como error; solo se comprueba al final.',
      render: (host) => { ord = ordenar(host, R.map((r) => `${r.dia}<br><b>${f(r.nivel)} m</b>`), R.map((_, i) => `Día ${i + 1}`), 5); },
      verificar: () => {
        const c = ord.colocadas(); let bien = 0; const mal: number[] = [];
        c.forEach((v, i) => { if (v === i) { bien++; if (!ctx.estado.p.registros[i]) { ctx.estado.p.registros[i] = true; hk.registro(i); } } else if (v !== null) mal.push(i + 1); });
        ctx.estado.guardar();
        if (c.some((v) => v === null)) return { ok: false, msg: `Hay posiciones vacías. Registros restaurados: ${bien}/7.` };
        if (bien < 7) return { ok: false, msg: `Registros restaurados: ${bien}/7. Revisa las posiciones ${mal.join(', ')}: el orden debe seguir la semana, de lunes a domingo.` };
        return { ok: true, msg: `Los siete módulos quedaron organizados por día, valor y unidad (m). ${tablaHtml(ds)}` };
      },
      pistas: ['Cada tarjeta indica su día. La primera posición es el lunes.', 'Si dudas del orden de los días, consúltalo en la bitácora (sección «Lectura de tablas y datos»).'],
    },
  ];
}

/* ---------- Prácticas opcionales del archivo (terminales 2 y 3) ---------- */
export function arComparar(ctx: Ctx): Paso[] {
  const bad = 3, desv = 0.5;
  const vals = R.map((r, i) => (i === bad ? Math.round((r.nivel + desv) * 10) / 10 : r.nivel));
  let elegido: number | null = null, num: ReturnType<typeof campoNumero>;
  return [
    {
      id: 'punto', titulo: 'Encontrar el punto mal ubicado', seccion: 'plano',
      intro: 'Compara la <b>tabla</b> con la <b>representación antigua</b>. Un punto no coincide con su registro. Tócalo en la gráfica.',
      render: (host) => {
        const fila = h('div', { class: 'dos' }); const g = h('div', { class: 'plot' });
        const pintar = () => { g.innerHTML = svgGrafica({ ds, valores: vals, linea: true, clicable: true, seleccion: elegido, yMin: 2, yMax: 4, titulo: 'Representación antigua con un punto desplazado' }); };
        pintar(); clicSvg(g, (i) => { elegido = i; pintar(); });
        fila.innerHTML = vistaDatos(); fila.append(g); host.append(fila);
      },
      verificar: () => {
        if (elegido === null) return { ok: false, msg: 'Toca el punto que crees que no coincide con la tabla.' };
        if (elegido === bad) return { ok: true, msg: `El punto de <b>${dias[bad]}</b> está más alto de lo que indica la tabla (${f(R[bad]!.nivel)} m).` };
        return { ok: false, msg: `El punto de ${dias[elegido]} sí coincide con la tabla (${f(R[elegido]!.nivel)} m). Revisa cada día: lee la altura del punto en el eje vertical y compárala con su fila.` };
      },
      pistas: ['Recorre los días uno por uno: lee su altura en el eje vertical.', 'El punto sospechoso está entre miércoles y viernes.'],
    },
    {
      id: 'valor', titulo: 'Corregir con la tabla', seccion: 'datos',
      intro: `Según la <b>tabla</b>, ¿qué nivel corresponde al día <b>${dias[bad]}</b>? Escríbelo para corregir la representación.`,
      render: (host) => { host.innerHTML = vistaDatos(); num = campoNumero(host, `Nivel registrado el ${dias[bad]}`, 'm', 'Usa el regulador (de 2,0 a 4,0 m) o escribe el valor con coma decimal.', { min: 2, max: 4, paso: 0.1 }); },
      verificar: () => {
        const v = num.valor(); if (v === null) return { ok: false, msg: 'Escribe un número, por ejemplo 3,5.' };
        if (Math.abs(v - R[bad]!.nivel) < 0.051) { ctx.estado.evidencia('ar_cmp', 'discrepancia', `${dias[bad]}: gráfica ${f(vals[bad]!)} m, tabla ${f(R[bad]!.nivel)} m`); return { ok: true, msg: `La tabla manda: el punto debía estar en ${f(R[bad]!.nivel)} m, no en ${f(vals[bad]!)} m. Discrepancia registrada: la gráfica antigua no era fiable.` }; }
        return { ok: false, msg: 'Ese no es el valor de esa fila de la tabla. Busca la fila del día indicado.' };
      },
      pistas: ['Ubica la fila del día y lee la columna «Nivel».'],
    },
  ];
}

export function arEstimacion(ctx: Ctx): Paso[] {
  const xs = R.map((_, i) => i), ys = R.map((r) => r.nivel), d = pchipPendientes(xs, ys);
  let visReg = false, visEst = false;
  const aEst = (t: number) => pchipEvaluar(xs, ys, d, t);
  const frases = [
    { t: `El nivel del ${R[4]!.dia.toLowerCase()} fue ${f(R[4]!.nivel)} m.`, reg: true },
    { t: `A medio camino entre ${R[1]!.dia.toLowerCase()} y ${R[2]!.dia.toLowerCase()} el nivel fue ${f(aEst(1.5))} m.`, reg: false },
    { t: `El ${R[6]!.dia.toLowerCase()} el nivel fue ${f(R[6]!.nivel)} m.`, reg: true },
    { t: `A medio camino entre ${R[3]!.dia.toLowerCase()} y ${R[4]!.dia.toLowerCase()} el nivel fue ${f(aEst(3.5))} m.`, reg: false },
  ];
  let sels: ReturnType<typeof opciones>[] = [];
  return [
    {
      id: 'sonda', titulo: 'Explorar con la sonda', seccion: 'ejemplos',
      intro: 'Mueve la sonda por la gráfica. Los círculos ámbar son <b>registros medidos</b>; la línea punteada turquesa es una <b>estimación</b> entre registros.',
      render: (host) => {
        const g = h('div', { class: 'plot' }), lec = h('div', { class: 'lectura' }), rng = h('input', { type: 'range', min: '0', max: '6', step: '0.05', value: '0', 'aria-label': 'Posición de la sonda', class: 'rango' }) as HTMLInputElement;
        const act = () => {
          const t = Number(rng.value), k = Math.round(t), reg = Math.abs(t - k) < 0.026, nivel = reg ? R[k]!.nivel : aEst(t);
          if (reg) visReg = true; else visEst = true;
          g.innerHTML = svgGrafica({ ds, valores: ys, curva: true, sonda: { t: reg ? k : t, nivel, registrado: reg }, yMin: 2, yMax: 4 });
          lec.innerHTML = reg ? `<b class="tag reg">● REGISTRADO</b> ${dias[k]} · <b>${f(nivel)} m</b> (valor medido)` : `<b class="tag est">◌ ESTIMADO</b> posición ${t.toFixed(2).replace('.', ',')} · ≈ <b>${f(nivel)} m</b> (no se midió)`;
        };
        rng.addEventListener('input', act); act(); host.append(g, lec, rng, h('p', { class: 'nota' }, 'Detén la sonda sobre un registro y también entre dos registros.'));
      },
      verificar: () => (visReg && visEst ? { ok: true, msg: 'Solo existen siete valores medidos. Entre dos registros la línea es una <b>interpolación</b>: una estimación visual, no una medición.' } : { ok: false, msg: `Falta ${!visReg ? 'detener la sonda exactamente sobre un registro (círculo ámbar)' : 'colocar la sonda entre dos registros'}.` }),
      pistas: ['Los registros están sobre los nombres de los días del eje horizontal.'],
    },
    {
      id: 'clasif', titulo: 'Registrado o estimado', seccion: 'datos',
      intro: 'Clasifica cada afirmación: ¿se apoya en un valor <b>registrado</b> o en una <b>estimación</b>?',
      render: (host) => { sels = frases.map((fr, k) => { host.append(h('p', { class: 'enun' }, `${k + 1}. ${fr.t}`)); return opciones(host, `Afirmación ${k + 1}`, ['Registrado (medido)', 'Estimado (interpolado)']); }); },
      verificar: () => {
        if (sels.some((s) => s.valor() === null)) return { ok: false, msg: 'Clasifica las cuatro afirmaciones.' };
        const mal = frases.map((fr, k) => ((sels[k]!.valor() === 0) === fr.reg ? -1 : k + 1)).filter((x) => x > 0);
        ctx.estado.evidencia('ar_est', 'clasificacion', sels.map((s) => s.valor()));
        return mal.length ? { ok: false, msg: `Revisa la(s) afirmación(es) ${mal.join(', ')}: un valor medido corresponde a uno de los siete días; un instante «entre» dos días nunca se midió.` } : { ok: true, msg: 'Los días señalados tienen registro; los puntos intermedios son estimaciones que ayudan a leer la tendencia, no mediciones.' };
      },
      pistas: ['Pregúntate: ¿existe un registro exactamente en ese momento?'],
    },
  ];
}

/* ======================= CAPÍTULO 2 · LABORATORIO — Misión: construir la gráfica punto por punto ======================= */
export function labMesa(ctx: Ctx): Paso[] {
  const mia: (number | null)[] = new Array(7).fill(null);
  const orden: number[] = [];
  const g0 = geometria({ ds, yMin: 2, yMax: 4 });
  /** Los controles de la mesa: se reutilizan en la demostración y en el trazado. */
  const mesa = (host: HTMLElement, diaRef: { v: number }, fijar: (v: number) => void, pintar: () => void) => {
    const plot = h('div', { class: 'plot' }), chips = h('div', { class: 'chips' }), tab = h('div', { class: 'datos-ref' });
    const num = h('input', { class: 'campo corto', type: 'text', inputmode: 'decimal', 'aria-label': 'Valor del día seleccionado', placeholder: '0,0' }) as HTMLInputElement;
    const repintarChips = () => { chips.innerHTML = ''; dias.forEach((dd, i) => chips.append(h('button', { type: 'button', class: `chip ${i === diaRef.v ? 'sel' : ''} ${mia[i] !== null ? 'hecho' : ''}`, onclick: () => { diaRef.v = i; pintar(); } }, dd.slice(0, 3)))); };
    // Arrastre directo: se toca/arrastra el punto del día más cercano en X y la altura sigue al dedo con ajuste a la cuadrícula de 0,1 m
    // (el ajuste es solo de rejilla: nunca se acerca a la respuesta correcta). Mover no cuenta como intento; solo «Comprobar».
    plot.style.touchAction = 'none'; plot.style.cursor = 'ns-resize'; let arrastra = false;
    const coord = (e: PointerEvent) => { const sv = plot.querySelector('svg'); if (!sv) return null; const r = sv.getBoundingClientRect(); return aViewBox(r, e.clientX, e.clientY, g0.w, g0.h); };
    plot.addEventListener('pointerdown', (e) => { const c = coord(e); if (!c) return; arrastra = true; try { plot.setPointerCapture(e.pointerId); } catch { /* sin captura */ } diaRef.v = Math.max(0, Math.min(dias.length - 1, Math.round(((c.vx - g0.M.l) / g0.iw) * (dias.length - 1)))); fijar(g0.inv(c.vy)); });
    plot.addEventListener('pointermove', (e) => { if (!arrastra) return; const c = coord(e); if (c) fijar(g0.inv(c.vy)); });
    const soltar = () => { if (!arrastra) return; arrastra = false; const sig = mia.findIndex((v, i) => v === null && i > diaRef.v); if (sig >= 0) diaRef.v = sig; pintar(); };
    plot.addEventListener('pointerup', soltar); plot.addEventListener('pointercancel', soltar);
    plot.tabIndex = 0; plot.setAttribute('aria-label', 'Plano de calibración: arrastra el punto del día seleccionado o usa las flechas ↑ ↓');
    plot.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); fijar((mia[diaRef.v] ?? 3) + (e.key === 'ArrowUp' ? 0.1 : -0.1)); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); diaRef.v = Math.max(0, Math.min(dias.length - 1, diaRef.v + (e.key === 'ArrowRight' ? 1 : -1))); pintar(); } });
    num.addEventListener('change', () => { const t = num.value.replace(',', '.'); const v = Number(t); if (!Number.isNaN(v)) fijar(v); });
    const stp = h('div', { class: 'stepper' }, h('button', { class: 'btn sec', type: 'button', onclick: () => fijar((mia[diaRef.v] ?? 3) - 0.1) }, '− 0,1'), num, h('span', null, 'm'), h('button', { class: 'btn sec', type: 'button', onclick: () => fijar((mia[diaRef.v] ?? 3) + 0.1) }, '+ 0,1'));
    const base = () => { plot.innerHTML = svgGrafica({ ds, valores: mia, yMin: 2, yMax: 4, resaltar: [diaRef.v], sonda: { t: diaRef.v, nivel: mia[diaRef.v] ?? 2, registrado: mia[diaRef.v] !== null }, titulo: 'Plano de calibración' }); repintarChips(); tab.innerHTML = `<b>Tabla</b>${tablaHtml(ds)}`; num.value = mia[diaRef.v] === null ? '' : f(mia[diaRef.v]!); };
    host.append(chips, h('div', { class: 'dos' }, tab, h('div', null, plot, stp)));
    return { base };
  };
  return [
    {
      id: 'demo', titulo: 'Los ejes del plano', seccion: 'plano', boton: 'Ver la demostración ▶',
      intro: 'En la mesa de trazado, el <b>eje horizontal (x)</b> es el día —el tiempo avanza solo— y el <b>eje vertical (y)</b> es el <b>nivel</b> en metros, con la misma escala para toda la gráfica (de 2,0 a 4,0 m).',
      render: (host) => {
        mia[0] = R[0]!.nivel; // demostración: el brazo coloca el primer punto como ejemplo
        Bus.emit({ t: 'punto', dia: 0, nivel: mia[0]! });
        const diaRef = { v: 0 };
        const paso = mesa(host, diaRef, (v) => { mia[diaRef.v] = Math.max(2, Math.min(4, Math.round(v * 10) / 10)); Bus.emit({ t: 'punto', dia: diaRef.v, nivel: mia[diaRef.v]! }); }, () => { /* la demo se pinta una vez */ });
        host.append(h('p', { class: 'nota' }, `Demostración: el punto del ${R[0]!.dia.toLowerCase()} quedó en ${f(mia[0]!)} m, exactamente donde lo indica la tabla, y el brazo robótico lo marcó en el tablero 3D. Continúa con los otros seis días.`));
        paso.base();
      },
      verificar: () => ({ ok: true, msg: 'Ahora traza tú la serie completa: arrastra cada punto hasta la altura de su registro (la cuadrícula marca saltos de 0,1 m; también puedes usar los botones ± o escribir el valor).' }),
    },
    {
      id: 'puntos', titulo: 'Ubicar los siete puntos', seccion: 'plano',
      intro: 'Arrastra el punto de cada día hasta la altura de su registro de la tabla. El brazo robótico marca cada punto en el tablero 3D.',
      render: (host) => {
        const diaRef = { v: 0 };
        let base: () => void = () => { /* se asigna a continuación */ };
        ({ base } = mesa(host, diaRef, (v) => { mia[diaRef.v] = Math.max(2, Math.min(4, Math.round(v * 10) / 10)); Bus.emit({ t: 'punto', dia: diaRef.v, nivel: mia[diaRef.v]! }); base(); }, base));
        base();
      },
      verificar: () => {
        const falta = mia.map((v, i) => (v === null ? dias[i]!.slice(0, 3) : '')).filter(Boolean);
        if (falta.length) return { ok: false, msg: `Faltan puntos: ${falta.join(', ')}.` };
        const mal = mia.map((v, i) => ({ i, d: v! - R[i]!.nivel })).filter((x) => Math.abs(x.d) > 0.051);
        const prev = intentosPrevios(ctx, 'lab_mesa', 'puntos');
        if (mal.length) return { ok: false, msg: mal.map((x) => `${dias[x.i]} está ${x.d > 0 ? 'más alto' : 'más bajo'} que su registro${prev >= 2 ? ` (la tabla indica ${f(R[x.i]!.nivel)} m)` : ''}`).join('; ') + '. Compara con la tabla.' };
        ctx.estado.evidencia('lab_mesa', 'puntos', mia.slice());
        return { ok: true, msg: 'Los siete puntos coinciden con sus registros.' };
      },
      pistas: ['Usa la tabla: cada fila es un punto (día, nivel).', 'Si tocar el plano es poco preciso, usa los botones ±0,1 o escribe el valor.', 'Revisa primero los días marcados como más altos/bajos.'],
    },
    {
      id: 'unir', titulo: 'Unir en orden cronológico', seccion: 'graficas',
      intro: 'Toca los puntos en orden, de lunes a domingo, para trazar la línea de la serie.',
      render: (host) => {
        orden.length = 0; const plot = h('div', { class: 'plot' }), msg = h('p', { class: 'nota' });
        const pintar = () => { plot.innerHTML = svgGrafica({ ds, valores: R.map((r) => r.nivel), clicable: true, linea: orden.slice(), yMin: 2, yMax: 4, resaltar: orden.slice() }); };
        clicSvg(plot, (i) => { if (orden.includes(i)) return; if (i === orden.length) { orden.push(i); msg.textContent = ''; } else msg.textContent = `Ese no es el siguiente: la línea sigue el orden del tiempo. Toca ${dias[orden.length]}.`; pintar(); });
        host.append(plot, msg, h('button', { class: 'btn sec', type: 'button', onclick: () => { orden.length = 0; msg.textContent = ''; pintar(); } }, 'Reiniciar unión')); pintar();
      },
      verificar: () => (orden.length === 7 ? { ok: true, msg: 'Unir los puntos en orden cronológico muestra cómo cambia el nivel a lo largo de la semana. La gráfica del laboratorio quedó calibrada.' } : { ok: false, msg: `Has unido ${orden.length}/7 puntos. Continúa con ${dias[orden.length]}.` }),
      pistas: ['Empieza por el punto más a la izquierda.'],
    },
  ];
}

/** Práctica opcional del laboratorio: elegir escala y explicar la inconsistencia de la gráfica antigua. */
export function labPractica(ctx: Ctx): Paso[] {
  const antiguos = (): number[] => R.map((r, i) => (i < 3 ? r.nivel : Math.round((2.6 + (r.nivel - 2.6) * 0.55 + (i === 3 ? 0.5 : 0)) * 10) / 10));
  let esc_: ReturnType<typeof opciones>, rz: ReturnType<typeof opciones>;
  return [
    {
      id: 'escala', titulo: 'Elegir la escala', seccion: 'graficas',
      intro: `Los niveles van de ${f(res.minimo.nivel)} m a ${f(res.maximo.nivel)} m. ¿Qué escala vertical representa la serie sin distorsión?`,
      render: (host) => {
        const opts = [
          { t: 'De 0 a 10 m, marcas cada 2 m', prev: [0, 10, 2] }, { t: 'De 2,0 a 4,0 m, marcas cada 0,5 m (igualmente espaciadas)', prev: [2, 4, 0.5] },
          { t: 'Marcas en 2,4 · 2,8 · 3,0 · 3,6 (separaciones desiguales)', prev: [2.4, 3.6, 0] }, { t: 'De 3,0 a 3,6 m, marcas cada 0,2 m', prev: [3, 3.6, 0.2] },
        ];
        host.append(h('div', { class: 'tarjetas-escala' }, ...opts.map((o) => { const [a, b, p] = o.prev as [number, number, number]; const marcas = p ? Array.from({ length: Math.round((b - a) / p) + 1 }, (_, k) => formatear(a + k * p, p < 1 ? 1 : 0)) : ['2,4', '2,8', '3,0', '3,6']; return h('div', { class: 'mini-escala', html: `<small>${marcas.join(' · ')}</small>` }); })));
        esc_ = opciones(host, 'Escala vertical', opts.map((o) => o.t));
      },
      verificar: () => {
        const v = esc_.valor(); if (v === null) return { ok: false, msg: 'Elige una escala.' };
        const m = ['Con 0–10 m los siete puntos quedarían casi en una línea plana: las diferencias de 0,1 m serían difíciles de leer.', '', 'Con separaciones desiguales la distancia en el papel no representa la diferencia real: <b>se distorsiona la gráfica</b>.', 'Con 3,0–3,6 m los registros menores (2,4; 2,8) quedarían fuera: se perderían datos.'];
        return v === 1 ? { ok: true, msg: 'Una escala uniforme que incluye el mínimo y el máximo permite comparar todos los registros sin distorsión.' } : { ok: false, msg: m[v]! };
      },
      pistas: ['La escala debe incluir todos los valores y tener la misma separación entre marcas.'],
    },
    {
      id: 'comparar', titulo: 'Detectar la inconsistencia', seccion: 'graficas',
      intro: 'Compara tu gráfica con la representación antigua del laboratorio y explica por qué podía engañar.',
      render: (host) => {
        const plot = h('div', { class: 'plot' }); let ant = false;
        const pintar = () => { plot.innerHTML = ant ? svgGrafica({ ds, valores: antiguos(), linea: true, yMin: 2, yMax: 4, sinEscala: true, ejes: false, error: [3], titulo: 'Gráfica antigua (no válida)' }) : svgGrafica({ ds, valores: R.map((r) => r.nivel), linea: true, yMin: 2, yMax: 4, titulo: 'Tu gráfica validada' }); bt.textContent = ant ? 'Ver mi gráfica' : 'Ver gráfica antigua'; };
        const bt = h('button', { class: 'btn sec', type: 'button', onclick: () => { ant = !ant; pintar(); } });
        host.append(plot, bt);
        rz = opciones(host, '¿Por qué representaba mal los datos?', ['La escala vertical cambiaba entre tramos y un punto no coincidía con la tabla.', 'Tenía demasiados puntos.', 'El eje horizontal estaba expresado en metros.', 'La línea era de otro color.']); pintar();
      },
      verificar: () => {
        const v = rz.valor(); if (v === null) return { ok: false, msg: 'Elige una explicación.' };
        ctx.estado.evidencia('lab_extra', 'inconsistencia', v);
        return v === 0 ? { ok: true, msg: 'Una gráfica puede parecer correcta y aun así representar mal los datos: sin escala constante y sin verificar contra la tabla se distorsiona la historia que cuentan.' } : { ok: false, msg: 'Observa la gráfica antigua: ¿qué ocurre con las marcas del eje vertical y con el punto del jueves?' };
      },
      pistas: ['Fíjate en la distancia vertical entre miércoles–jueves–viernes en la gráfica antigua.'],
    },
  ];
}

/* ======================= CAPÍTULO 3 · CÁMARA HIDRÁULICA — Misión: controlar válvulas y producir tendencias ======================= */
const diasHip = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
const serieHip = (v: number[]): Dataset => ({ ...SERIE_MANTENIMIENTO, id: 'hipotetica', registros: v.map((nivel, i) => ({ dia: diasHip[i]!, nivel })) });

interface ExpDef { id: string; titulo: string; objetivo: string; opcional?: boolean; pred: string[]; cumple: (v: number[]) => boolean; criterios: (v: number[]) => string[]; explica: string[]; correcta: number; resultado: string; ayudas: string[] }
export const EXPERIMENTOS: ExpDef[] = [
  { id: 'hid_1', titulo: 'Serie creciente', objetivo: 'Construye una serie en la que el nivel SIEMPRE aumente de un día al siguiente.', pred: ['La línea sube de izquierda a derecha.', 'La línea baja.', 'La línea queda horizontal.'],
    cumple: (v) => v.every((x, i) => i === 0 || x > v[i - 1]!), criterios: (v) => v.slice(1).map((x, i) => `${x > v[i]! ? '✔' : '✖'} ${diasHip[i + 1]} > ${diasHip[i]}`),
    explica: ['Cada valor es mayor que el anterior.', 'Basta con que el último valor sea mayor que el primero.', 'Todos los valores son altos.'], correcta: 0, resultado: 'Una serie es creciente cuando cada valor supera al anterior: no basta comparar solo el inicio y el final.', ayudas: ['Empieza con el depósito del lunes en un valor bajo.', 'Sube cada depósito un poco más que el de su izquierda.'] },
  { id: 'hid_2', titulo: 'Tramo horizontal', objetivo: 'Iguala dos valores consecutivos (sin que toda la serie sea igual) y observa el tramo.', pred: ['Entre esos días la línea sube.', 'Entre esos días la línea baja.', 'Entre esos días la línea es horizontal.'],
    cumple: (v) => v.some((x, i) => i > 0 && x === v[i - 1]) && !v.every((x) => x === v[0]), criterios: (v) => [`${v.some((x, i) => i > 0 && x === v[i - 1]) ? '✔' : '✖'} hay dos valores consecutivos iguales`, `${!v.every((x) => x === v[0]) ? '✔' : '✖'} no todos los valores son iguales`],
    explica: ['Si dos valores consecutivos son iguales no hay variación y el tramo es horizontal.', 'Un tramo horizontal significa que no se midió ese intervalo.', 'La línea horizontal indica que el nivel es cero.'], correcta: 0, resultado: 'Variación nula = mismo valor al inicio y al final del intervalo: la gráfica muestra un tramo horizontal.', ayudas: ['Elige dos días vecinos y deja sus depósitos al mismo nivel.'] },
  { id: 'hid_3', titulo: 'Mismo inicio y fin', objetivo: 'Construye una serie cuyo primer y último valor sean iguales, aunque haya cambios en medio.', pred: ['Si empieza y termina igual, nunca cambió.', 'Puede haber subido y bajado entre medias.', 'Debe ser una línea horizontal.'],
    cumple: (v) => v[0] === v[4] && v.some((x) => x !== v[0]), criterios: (v) => [`${v[0] === v[4] ? '✔' : '✖'} Lunes = Viernes`, `${v.some((x) => x !== v[0]) ? '✔' : '✖'} hay cambios en los días intermedios`],
    explica: ['La variación neta es 0, pero hubo aumentos y disminuciones entre medias.', 'Si inicio y fin coinciden, todos los valores son iguales.', 'Es imposible: el nivel siempre cambia.'], correcta: 0, resultado: 'Un valor inicial y final iguales no dicen qué pasó entre medias: por eso se analiza la serie completa.', ayudas: ['Deja lunes y viernes iguales y mueve los depósitos de martes a jueves.'] },
  { id: 'hid_4', titulo: 'Dos máximos iguales (opcional)', opcional: true, objetivo: 'Construye una serie con dos días distintos que compartan el valor máximo.', pred: ['Solo puede haber un máximo.', 'Puede haber dos días con el mismo máximo.', 'El máximo siempre es el último día.'],
    cumple: (v) => v.filter((x) => x === Math.max(...v)).length >= 2 && !v.every((x) => x === v[0]), criterios: (v) => [`${v.filter((x) => x === Math.max(...v)).length >= 2 ? '✔' : '✖'} el máximo aparece al menos dos veces`, `${!v.every((x) => x === v[0]) ? '✔' : '✖'} no todos iguales`],
    explica: ['El máximo es un valor; puede alcanzarse en más de un día.', 'Un máximo no puede repetirse.', 'El máximo siempre ocurre al final.'], correcta: 0, resultado: 'El máximo es el mayor VALOR de la serie; el día en que ocurre puede repetirse.', ayudas: ['Haz que dos depósitos distintos lleguen al mismo nivel más alto.'] },
];

/** Controles de válvulas + gráfica sincronizada (se reutilizan en la misión y en los experimentos opcionales). */
function consolaHid(host: HTMLElement, v: number[], hk: Hooks, crit?: (v: number[]) => string[]): void {
  const plot = h('div', { class: 'plot' }), lista = h('ul', { class: 'criterios' }), tab = h('div', { class: 'datos-ref' }), ctl = h('div', { class: 'controles' });
  const pintar = () => {
    plot.innerHTML = svgGrafica({ ds: serieHip(v), valores: v, linea: true, yMin: 0, yMax: 5, paso: 1, etiquetasValor: true, titulo: 'Serie hipotética', ejes: true });
    if (crit) lista.innerHTML = crit(v).map((c) => `<li class="${c.startsWith('✔') ? 'si' : 'no'}">${c}</li>`).join('');
    tab.innerHTML = `<b>Tabla (hipotética)</b>${tablaHtml(serieHip(v), v)}`; hk.tanques(v.map((x) => x / 5));
  };
  v.forEach((val, i) => { const r = h('input', { type: 'range', min: '0', max: '5', step: '0.5', value: String(val), class: 'rango', 'aria-label': `Válvula del depósito de ${diasHip[i]}` }) as HTMLInputElement; const lab = h('output', null, f(val)); r.addEventListener('input', () => { v[i] = Number(r.value); lab.textContent = f(v[i]!); pintar(); }); ctl.append(h('label', { class: 'dep' }, h('span', null, diasHip[i]!.slice(0, 3)), r, lab, h('small', null, 'm'))); });
  host.append(ctl, h('div', { class: 'dos' }, tab, plot));
  if (crit) { host.append(h('p', { class: 'enun' }, 'Condiciones del experimento:')); host.append(lista); }
  pintar();
}

/** Misión principal de la cámara hidráulica: una sola consola con tres tendencias progresivas. */
export function hidMision(ctx: Ctx, hk: Hooks): Paso[] {
  const v = [2, 2, 2, 2, 2];
  const retos = [EXPERIMENTOS[0]!, EXPERIMENTOS[1]!, EXPERIMENTOS[2]!];
  const pasos: Paso[] = [{
    id: 'demo', titulo: 'La consola de válvulas', seccion: 'graficas', boton: 'Abrir válvulas ▶',
    intro: `Cada válvula controla el nivel de un depósito (de 0 a 5 m). La tabla, la gráfica y los <b>depósitos 3D</b> de la cámara se actualizan juntos. 🔒 Los registros originales están protegidos: aquí solo se usan series <b>hipotéticas</b>.`,
    render: (host) => { consolaHid(host, v, hk); host.append(h('p', { class: 'nota' }, 'Mueve las válvulas con libertad y observa cómo responde la línea: eso es lo que hará la serie real del circuito.')); },
    verificar: () => ({ ok: true, msg: 'Ahora reproduce tres tendencias concretas. La lista de condiciones te dirá lo que falta; nada de lo que muevas cuenta como error.' }),
  }];
  retos.forEach((e, k) => pasos.push({
    id: `reto${k}`, titulo: `Tendencia ${k + 1}: ${e.titulo}`, seccion: 'variaciones',
    intro: `<b>Objetivo:</b> ${e.objetivo}`,
    render: (host) => consolaHid(host, v, hk, e.criterios),
    verificar: () => {
      if (!e.cumple(v)) return { ok: false, msg: 'Todavía no cumple todas las condiciones (revisa la lista con ✖).' };
      ctx.estado.evidencia('hid_1', `serie${k}`, v.slice());
      return { ok: true, msg: e.resultado };
    },
    pistas: e.ayudas,
  }));
  return pasos;
}

/** Experimento opcional (ciclo completo predicción → modificación → observación → explicación). */
export function hidExperimento(ctx: Ctx, hk: Hooks, n: number): Paso[] {
  const e = EXPERIMENTOS[n]!, v = [2, 2, 2, 2, 2];
  let pred: ReturnType<typeof opciones>, expl: ReturnType<typeof opciones>;
  return [
    {
      id: 'predice', titulo: 'Predicción', seccion: 'variaciones',
      intro: `<b>${e.titulo}.</b> ${e.objetivo}<div class="candado">🔒 Registros originales protegidos: aquí solo se usa una <b>serie hipotética</b>.</div><b>Antes de tocar los depósitos:</b> ¿qué crees que mostrará la gráfica?`,
      render: (host) => { pred = opciones(host, 'Predicción', e.pred); },
      verificar: () => { const p = pred.valor(); if (p === null) return { ok: false, msg: 'Elige una predicción para continuar.' }; ctx.estado.evidencia(e.id, 'prediccion', e.pred[p]); return { ok: true, msg: 'Predicción registrada. Ahora modifica la serie y observa.' }; },
    },
    {
      id: 'modifica', titulo: 'Modificar y observar', seccion: 'graficas',
      intro: 'Mueve los controles de cada depósito (0 a 5 m). La tabla, la gráfica y los depósitos 3D de la cámara se actualizan juntos.',
      render: (host) => consolaHid(host, v, hk, e.criterios),
      verificar: () => e.cumple(v) ? (ctx.estado.evidencia(e.id, 'serie', v.slice()), { ok: true, msg: 'La configuración cumple las condiciones. Observa cómo quedó la línea y compárala con tu predicción.' }) : { ok: false, msg: 'Todavía no cumple todas las condiciones (revisa la lista con ✖).' },
      pistas: e.ayudas,
    },
    {
      id: 'explica', titulo: 'Comparar y explicar', seccion: 'variaciones',
      intro: 'Compara tu predicción con lo que observaste y elige la explicación correcta.',
      render: (host) => { const p = ctx.estado.act(e.id).evidencias.prediccion as string | undefined; const intro = host.parentElement?.querySelector('.intro') as HTMLElement | null; if (intro) intro.innerHTML = `Tu predicción fue: «<i>${esc(p ?? '—')}</i>». Compárala con lo que observaste y elige la explicación que describe el resultado.`; expl = opciones(host, 'Explicación', e.explica); },
      verificar: () => { const x = expl.valor(); if (x === null) return { ok: false, msg: 'Elige una explicación.' }; ctx.estado.evidencia(e.id, 'explicacion', e.explica[x]); return x === e.correcta ? { ok: true, msg: e.resultado } : { ok: false, msg: 'Esa explicación no coincide con lo que mostró la gráfica. Piensa en la condición que acabas de construir.' }; },
      pistas: ['Vuelve a mirar la tabla hipotética: ¿qué relación hay entre valores consecutivos?'],
    },
  ];
}

/* ======================= CAPÍTULO 4 · MANTENIMIENTO — Misión: reparar el mecanismo con los módulos de variación ======================= */
const clase = (d: number) => (d > 0.0001 ? 0 : d < -0.0001 ? 1 : 2);
const nomClase = ['aumenta ↑', 'disminuye ↓', 'no cambia ＝'];

export function mtMision(ctx: Ctx): Paso[] {
  let ord: ReturnType<typeof ordenar>, o: ReturnType<typeof opciones>;
  const idx = res.variaciones.indexOf(res.mayorAumento);
  return [
    {
      id: 'demo', titulo: 'El mecanismo y sus módulos', seccion: 'variaciones', boton: 'Comenzar reparación ▶',
      intro: 'La alimentación del circuito fue cortada a mano. Cada módulo del mecanismo codifica la <b>variación</b> de un intervalo de la serie: <b>valor final − valor inicial</b> (positivo = sube ↑ · negativo = baja ↓).',
      render: (host) => {
        const v0 = res.variaciones[0]!;
        host.append(h('div', { class: 'pool', html: `<span class="tarjeta sel">Módulo ${String.fromCharCode(65 + res.variaciones.indexOf(v0))}<br><b>${fs(v0.delta)} m</b><br>${v0.delta > 0 ? '↑' : '↓'}</span>` }),
          h('p', { class: 'nota' }, `Ejemplo: el primer intervalo es ${v0.desde} → ${v0.hasta} (${f(R[0]!.nivel)} → ${f(R[1]!.nivel)} m) y su variación es ${fs(v0.delta)} m.`));
      },
      verificar: () => ({ ok: true, msg: 'Coloca los seis módulos en el orden de la serie: cada acierto enciende interruptores, pistones y engranajes del panel 3D.' }),
    },
    {
      id: 'modulos', titulo: 'Reconstruir la secuencia de módulos', seccion: 'variaciones',
      intro: 'Toca un módulo y luego su posición. Mover módulos es libre; el mecanismo responde mientras trabajas.',
      render: (host) => {
        host.innerHTML = vistaDatos();
        ord = ordenar(host, res.variaciones.map((v, k) => `Módulo ${String.fromCharCode(65 + k)}<br><b>${fs(v.delta)} m</b><br>${v.delta > 0 ? '↑' : '↓'}`), res.variaciones.map((v) => `${v.desde.slice(0, 3)} → ${v.hasta.slice(0, 3)}`), 11, () => { const n = ord.colocadas().filter((x) => x !== null).length; Bus.emit({ t: 'mt', n }); });
      },
      verificar: () => {
        const c = ord.colocadas(); if (c.some((x) => x === null)) return { ok: false, msg: 'Faltan módulos por colocar.' };
        const mal = c.map((x, i) => (x === i ? -1 : i)).filter((x) => x >= 0);
        const prev = intentosPrevios(ctx, 'mt_mod', 'modulos');
        if (mal.length) return { ok: false, msg: `${mal.length} módulo(s) no están en su posición. Calcula la diferencia de cada intervalo con la tabla (valor final − valor inicial) y busca el módulo con ese valor.${prev >= 2 ? ' Pista extra: el primer módulo es Lunes → Martes.' : ''}` };
        Bus.emit({ t: 'mt', n: res.variaciones.length });
        return { ok: true, msg: `Mecanismo restaurado: la secuencia de variaciones (${res.variaciones.map((v) => fs(v.delta)).join('; ')}) reproduce la serie completa.` };
      },
      pistas: ['El primer intervalo es Lunes → Martes: 2,8 − 2,4 = +0,4 m.', 'Los módulos con ↓ son los intervalos donde el nivel baja.'],
    },
    {
      id: 'calibrar', titulo: 'Calibrar el medidor (comprobación breve)', seccion: 'extremos',
      intro: 'El mecanismo arranca. Para fijar la aguja del medidor en su tope, indica el intervalo de <b>mayor aumento</b> de la serie.',
      render: (host) => { host.innerHTML = vistaDatos(); o = opciones(host, 'Intervalo de mayor aumento', res.variaciones.map((v) => `${v.desde} → ${v.hasta}`)); },
      verificar: () => {
        const s = o.valor(); if (s === null) return { ok: false, msg: 'Elige un intervalo.' };
        if (s !== idx) return { ok: false, msg: `Entre «${res.variaciones[s]!.desde} → ${res.variaciones[s]!.hasta}» hay ${fs(res.variaciones[s]!.delta)} m. Compara con las demás variaciones positivas.` };
        ctx.estado.evidencia('mt_mod', 'mayor', `${res.mayorAumento.desde}→${res.mayorAumento.hasta}: ${fs(res.mayorAumento.delta)} m`);
        return { ok: true, msg: `${res.mayorAumento.desde} → ${res.mayorAumento.hasta} (${fs(res.mayorAumento.delta)} m) es la mayor de las variaciones positivas: la aguja queda calibrada.` };
      },
      pistas: ['Descarta primero los intervalos en los que el nivel baja.', 'Compara solo las diferencias positivas.'],
    },
  ];
}

/** Práctica opcional de mantenimiento: clasificar variaciones (incluye intervalos «sin cambio»). */
export function mtClasificar(ctx: Ctx): Paso[] {
  const filas = [
    ...res.variaciones.map((v, i) => ({ t: `${v.desde} → ${v.hasta}`, a: R[i]!.nivel, b: R[i + 1]!.nivel, d: v.delta })),
    { t: 'Prueba B · Lunes → Martes', a: SERIE_MANTENIMIENTO.registros[0]!.nivel, b: SERIE_MANTENIMIENTO.registros[1]!.nivel, d: 0 },
    { t: 'Prueba B · Miércoles → Jueves', a: SERIE_MANTENIMIENTO.registros[2]!.nivel, b: SERIE_MANTENIMIENTO.registros[3]!.nivel, d: 0 },
  ];
  let sel: ReturnType<typeof opciones>[] = [];
  return [{
    id: 'clasificar', titulo: 'Clasificar las variaciones', seccion: 'variaciones',
    intro: 'El panel necesita saber qué hizo el nivel en cada intervalo. Calcula <b>valor final − valor inicial</b> y clasifica. (Las dos filas «Prueba B» vienen de una serie de calibración.)',
    render: (host) => { sel = filas.map((fl) => { host.append(h('p', { class: 'enun' }, `${fl.t}: ${f(fl.a)} → ${f(fl.b)} m`)); return opciones(host, fl.t, nomClase); }); },
    verificar: () => {
      if (sel.some((s) => s.valor() === null)) return { ok: false, msg: 'Clasifica todos los intervalos.' };
      const mal = filas.map((fl, i) => (sel[i]!.valor() === clase(fl.d) ? -1 : i)).filter((x) => x >= 0);
      const prev = intentosPrevios(ctx, 'mt_clas', 'clasificar');
      if (mal.length) return { ok: false, msg: `Revisa ${mal.map((i) => `«${filas[i]!.t}»`).join(', ')}. Resta final − inicial: positivo = aumenta, negativo = disminuye, cero = no cambia.${prev >= 2 ? ' Ej.: ' + mal.slice(0, 2).map((i) => `${f(filas[i]!.b)} − ${f(filas[i]!.a)} = ${fs(filas[i]!.d)}`).join('; ') : ''}` };
      return { ok: true, msg: `Clasificación correcta: ${res.variaciones.map((v) => fs(v.delta)).join('; ')} m.` };
    },
    pistas: ['Una disminución se reconoce porque el valor final es menor que el inicial.', 'Si los dos valores son iguales la variación es 0 (tramo horizontal).'],
  }];
}

/** Práctica opcional: identificar el mayor aumento con su justificación numérica. */
export function mtMayor(ctx: Ctx): Paso[] {
  let o: ReturnType<typeof opciones>, num: ReturnType<typeof campoNumero>;
  const idx = res.variaciones.indexOf(res.mayorAumento);
  return [{
    id: 'mayor', titulo: 'El mayor aumento', seccion: 'extremos',
    intro: 'Identifica el intervalo del <b>mayor aumento</b> y justifícalo con su diferencia numérica.',
    render: (host) => { host.innerHTML = vistaDatos(); o = opciones(host, 'Intervalo', res.variaciones.map((v) => `${v.desde} → ${v.hasta}`)); num = campoNumero(host, 'Diferencia de ese intervalo (valor final − inicial)', 'm', 'Usa signo si quieres: +0,5'); },
    verificar: () => {
      const s = o.valor(), d = num.valor(); if (s === null || d === null) return { ok: false, msg: 'Elige el intervalo y escribe su diferencia.' };
      if (s !== idx) return { ok: false, msg: `Entre «${res.variaciones[s]!.desde} → ${res.variaciones[s]!.hasta}» hay ${fs(res.variaciones[s]!.delta)} m. Compara con las demás variaciones positivas.` };
      if (Math.abs(d - res.mayorAumento.delta) > 0.011) return { ok: false, msg: 'El intervalo es correcto, pero la diferencia no. Calcula valor final − valor inicial.' };
      ctx.estado.evidencia('mt_may', 'justificacion', `${res.mayorAumento.desde}→${res.mayorAumento.hasta}: ${fs(res.mayorAumento.delta)} m`);
      return { ok: true, msg: `${res.mayorAumento.desde} → ${res.mayorAumento.hasta} (${fs(res.mayorAumento.delta)} m) es la mayor de las variaciones positivas.` };
    },
    pistas: ['Descarta primero los intervalos en los que el nivel baja.', 'Compara solo las diferencias positivas.'],
  }];
}

/* ======================= CAPÍTULO 5 · HANGAR — la misión ES el recorrido (Juego.ts). Práctica opcional: ======================= */
export function recReflexion(ctx: Ctx): Paso[] {
  let m: ReturnType<typeof multiple>, t1: ReturnType<typeof textoLibre>, o2: ReturnType<typeof opciones>, t2: ReturnType<typeof textoLibre>;
  const mA = res.variaciones.indexOf(res.mayorAumento);
  const enun = [
    'En los tramos ASCENDENTES el riel sube porque el nivel registrado aumenta.',
    'En los tramos DESCENDENTES el riel baja porque el nivel registrado disminuye.',
    'La inclinación fue igual en todos los tramos.',
    `El tramo más empinado hacia arriba fue ${res.mayorAumento.desde} → ${res.mayorAumento.hasta} (${fs(res.mayorAumento.delta)} m).`,
    'La altura del riel cambia al azar para hacerlo más divertido.',
  ];
  const ok = [0, 1, 3];
  void mA;
  return [
    {
      id: 'tramos', titulo: 'Tramos ascendentes y descendentes', seccion: 'variaciones',
      intro: '<b>Pregunta 1.</b> ¿Qué diferencias observaste entre los tramos ascendentes y descendentes? Marca las afirmaciones verdaderas y explica con tus palabras.',
      render: (host) => { m = multiple(host, 'Afirmaciones', enun); t1 = textoLibre(host, 'Tu explicación', 25, (ctx.estado.act('rec_refl').evidencias.tramos as string) ?? ''); },
      verificar: () => {
        const v = m.valores(); if (!t1.ok()) return { ok: false, msg: 'Escribe una explicación de al menos 25 caracteres.' };
        ctx.estado.evidencia('rec_refl', 'tramos', t1.valor());
        return v.join() === ok.join() ? { ok: true, msg: 'La altura del riel es el nivel: sube cuando el nivel aumenta y baja cuando disminuye. Tu explicación quedó guardada para revisión docente.' } : { ok: false, msg: 'Alguna afirmación no es correcta o falta una. Recuerda que el riel conserva la misma escala en todo el recorrido y que las diferencias entre registros se ven en la inclinación.' };
      },
      pistas: ['Piensa en la altura del riel como el valor de la serie en ese momento.'],
    },
    {
      id: 'interp', titulo: 'Límites de la interpolación', seccion: 'ejemplos',
      intro: '<b>Pregunta 2.</b> ¿Por qué el recorrido NO permite afirmar que se midieron todos los valores intermedios?',
      render: (host) => { o2 = opciones(host, 'Respuesta', ['Porque el riel entre dos registros es una estimación visual: solo hay siete valores medidos.', 'Porque el carrito iba demasiado rápido.', 'Porque la gráfica no tiene escala.', 'Porque los registros originales se perdieron.']); t2 = textoLibre(host, 'Explica con tus palabras', 25, (ctx.estado.act('rec_refl').evidencias.interpolacion as string) ?? ''); },
      verificar: () => {
        if (o2.valor() === null) return { ok: false, msg: 'Elige una respuesta.' }; if (!t2.ok()) return { ok: false, msg: 'Escribe una explicación de al menos 25 caracteres.' };
        ctx.estado.evidencia('rec_refl', 'interpolacion', t2.valor());
        return o2.valor() === 0 ? { ok: true, msg: 'Exacto: los tramos entre registros son interpolaciones; sirven para leer la tendencia, no son mediciones.' } : { ok: false, msg: 'Recuerda los aros ámbar (registros originales) y los tramos turquesa (estimaciones).' };
      },
      pistas: ['¿Cuántos aros ámbar tiene el riel? ¿Y qué hay entre ellos?'],
    },
  ];
}

/* ======================= CAPÍTULO 6 · NÚCLEO — Misión: comparar evidencias y resolver el misterio ======================= */
/** Restauración B: dos puntos desplazados respecto de la tabla (evidencia inconsistente). */
const restauracionB = (): number[] => { const v = R.map((r) => r.nivel); v[1] = Math.round((v[1]! + 0.7) * 10) / 10; v[5] = Math.round((v[5]! - 0.7) * 10) / 10; return v; };

export function nucValidacion(ctx: Ctx): Paso[] {
  let sel = new Set<number>(), ver: ReturnType<typeof opciones>, n1: ReturnType<typeof campoNumero>, n2: ReturnType<typeof campoNumero>, evRef: ReturnType<typeof multiple> | null = null;
  const B = restauracionB();
  const alterados = [1, 5];
  const serieB: Dataset = { ...SERIE_MANTENIMIENTO, id: 'restauracion-b', registros: dias.map((d, i) => ({ dia: d, nivel: B[i]! })) };
  return [
    {
      id: 'comparar', titulo: 'Comparar las dos restauraciones', seccion: 'datos',
      intro: 'El núcleo conserva <b>dos restauraciones</b> de la serie. La tabla de registros es la evidencia confiable. En la <b>Restauración B</b>, toca <b>todos los puntos</b> que NO coinciden con la tabla.',
      render: (host) => {
        const fila = h('div', { class: 'dos' }), g = h('div', { class: 'plot' }), lec = h('div', { class: 'lectura' });
        const pintar = () => {
          g.innerHTML = svgGrafica({ ds: serieB, valores: B, linea: true, clicable: true, resaltar: [...sel], yMin: 2, yMax: 4, titulo: 'Restauración B (toca los puntos que no coinciden)' });
          lec.innerHTML = sel.size ? `Puntos marcados: ${[...sel].sort((a, b) => a - b).map((i) => dias[i]).join(', ')}.` : 'Compara cada punto con su fila de la tabla y tócalo si no coincide.';
        };
        clicSvg(g, (i) => { if (sel.has(i)) sel.delete(i); else sel.add(i); pintar(); });
        pintar(); fila.innerHTML = vistaDatos(); fila.append(h('div', null, g, lec)); host.append(fila);
      },
      verificar: () => {
        if (sel.size < alterados.length) return { ok: false, msg: `Has marcado ${sel.size} punto(s). Compara punto por punto: son dos.` };
        const faltan = alterados.filter((i) => !sel.has(i)), sobran = [...sel].filter((i) => !alterados.includes(i));
        if (faltan.length || sobran.length) return { ok: false, msg: `Revisa tu selección${sobran.length ? `: ${sobran.map((i) => dias[i]).join(', ')} sí coincide con la tabla` : ''}${faltan.length ? `; falta un punto que está desplazado` : ''}. Lee la altura de cada punto en el eje vertical y compárala con su fila.` };
        ctx.estado.evidencia('nuc_val', 'inconsistencias', [...sel].sort((a, b) => a - b).map((i) => `${dias[i]}: restauración ${f(B[i]!)} m vs tabla ${f(R[i]!.nivel)} m`));
        return { ok: true, msg: `Detectaste las dos inconsistencias: ${dias[1]} y ${dias[5]} fueron desplazados en la Restauración B. La evidencia queda registrada para el historial.` };
      },
      pistas: ['Fíjate en los puntos que quedan más arriba o más abajo que el valor de su fila en la tabla.', 'Uno de los puntos desplazados está al inicio de la semana y el otro cerca del final.'],
    },
    {
      id: 'calculo', titulo: 'Comprobación breve: rango y variación neta', seccion: 'extremos',
      intro: 'Para sellar la validación, confirma dos valores de la <b>serie original</b> (la de la tabla): el <b>rango</b> (máximo − mínimo) y la <b>variación neta</b> (domingo − lunes).',
      render: (host) => { host.innerHTML = vistaDatos(); n1 = campoNumero(host, 'Rango (máximo − mínimo)', 'm', 'Regulador o coma decimal.'); n2 = campoNumero(host, 'Variación neta (domingo − lunes)', 'm', 'Incluye el signo.'); },
      verificar: () => {
        const a = n1.valor(), b = n2.valor(); if (a === null || b === null) return { ok: false, msg: 'Escribe ambos valores.' };
        const m: string[] = [];
        if (Math.abs(a - res.rango) > 0.011) m.push('El rango es la diferencia entre el valor máximo y el mínimo de la serie.');
        if (Math.abs(b - res.variacionNeta) > 0.011) m.push(Math.abs(b + res.variacionNeta) < 0.011 ? 'La variación neta se resta como valor final − valor inicial (revisa el signo).' : 'La variación neta usa solo el primer y el último registro: domingo − lunes.');
        return m.length ? { ok: false, msg: m.join(' ') } : { ok: true, msg: `Rango = ${f(res.rango)} m · variación neta = ${fs(res.variacionNeta)} m. La serie está validada.` };
      },
      pistas: ['Máximo: viernes (3,6 m). Mínimo: lunes (2,4 m).', 'Variación neta = último valor − primer valor.'],
    },
    {
      id: 'veredicto', titulo: 'Evaluar la afirmación del historial', seccion: 'argumentar',
      intro: 'El historial afirma: <b>«El nivel aumentó todos los días»</b>. Marca los intervalos que la <b>contradicen</b> y emite tu veredicto: es la evidencia que cierra la investigación.',
      render: (host) => { evRef = multiple(host, 'Intervalos que contradicen', res.variaciones.map((v) => `${v.desde} → ${v.hasta}: <b>${fs(v.delta)} m</b>`)); ver = opciones(host, 'Veredicto', ['La afirmación es verdadera', 'La afirmación es falsa']); },
      verificar: () => {
        const ok = res.variaciones.map((v, i) => (v.delta < 0 ? i : -1)).filter((i) => i >= 0);
        if (ver.valor() === null) return { ok: false, msg: 'Elige un veredicto.' };
        const marcados = evRef?.valores() ?? [];
        ctx.estado.evidencia('nuc_val', 'evidencias', marcados);
        return marcados.join() === ok.join() && ver.valor() === 1 ? { ok: true, msg: 'Basta un intervalo con disminución para refutarla; aquí hay tres: la evidencia numérica respalda tu veredicto. Validación del núcleo completada.' } : { ok: false, msg: 'Busca los intervalos con diferencia NEGATIVA: son los que contradicen un aumento diario.' };
      },
      pistas: ['Los intervalos con signo menos son disminuciones.'],
    },
  ];
}

/** Práctica opcional del núcleo: extremos, tasa media y conclusión escrita para el docente. */
export function nucPractica(ctx: Ctx): Paso[] {
  let mx: ReturnType<typeof selector>, mn: ReturnType<typeof selector>, n3: ReturnType<typeof campoNumero>, conc: ReturnType<typeof textoLibre>;
  const dI = (d: string) => dias.indexOf(d);
  return [
    { id: 'extremos', titulo: 'Máximo y mínimo', seccion: 'extremos', intro: 'Identifica los extremos de la serie original.', render: (host) => { host.innerHTML = vistaDatos(); mx = selector(host, 'Día del nivel MÁXIMO', dias); mn = selector(host, 'Día del nivel MÍNIMO', dias); },
      verificar: () => { if (mx.valor() < 0 || mn.valor() < 0) return { ok: false, msg: 'Elige ambos días.' }; const m: string[] = []; if (mx.valor() !== dI(res.maximo.dia)) m.push('El máximo es el valor MÁS ALTO de la serie.'); if (mn.valor() !== dI(res.minimo.dia)) m.push('El mínimo es el valor MÁS BAJO de la serie.'); return m.length ? { ok: false, msg: m.join(' ') + ' Recorre la columna «Nivel».' } : { ok: true, msg: `Máximo: ${res.maximo.dia} (${f(res.maximo.nivel)} m). Mínimo: ${res.minimo.dia} (${f(res.minimo.nivel)} m).` }; },
      pistas: ['Busca el número mayor y el menor de la columna, luego mira su día.'] },
    { id: 'tasa', titulo: 'Tasa media de variación', seccion: 'tasa', intro: 'Calcula la <b>tasa media</b> de lunes a domingo: la variación neta repartida entre los días transcurridos.', render: (host) => { host.innerHTML = vistaDatos(); n3 = campoNumero(host, 'Tasa media', 'm/día', 'Pregúntate cuántos intervalos hay entre lunes y domingo.'); },
      verificar: () => { const v = n3.valor(); if (v === null) return { ok: false, msg: 'Escribe un número.' }; if (Math.abs(v - res.tasaMedia) < 0.0061) return { ok: true, msg: `Tasa media = (${f(R[6]!.nivel)} − ${f(R[0]!.nivel)}) ÷ 6 = ${formatear(res.tasaMedia, 2, true)} m/día.` }; return { ok: false, msg: Math.abs(v - res.variacionNeta / 7) < 0.006 ? 'Entre lunes y domingo hay 6 intervalos (días transcurridos), no 7 registros.' : 'Divide la variación neta entre el número de días transcurridos.' }; },
      pistas: ['De lunes a domingo transcurren 6 días.', 'Tasa media = variación neta ÷ días transcurridos.'] },
    { id: 'conclusion', titulo: 'Tu conclusión', seccion: 'argumentar', intro: 'Escribe tu <b>conclusión</b> sobre la serie, citando evidencias (valores, máximo/mínimo, variaciones). Recuerda: son datos <b>simulados</b>; no sirven para pronosticar. La aplicación no califica tu texto; se conserva para revisión docente.', render: (host) => { conc = textoLibre(host, 'Conclusión', 60, (ctx.estado.act('nuc_val').evidencias.conclusion as string) ?? ''); },
      verificar: () => { if (!conc.ok()) return { ok: false, msg: 'Desarrolla un poco más tu conclusión (mínimo 60 caracteres) e incluye al menos un dato numérico.' }; if (!/\d/.test(conc.valor())) return { ok: false, msg: 'Incluye al menos un dato numérico como evidencia.' }; ctx.estado.evidencia('nuc_val', 'conclusion', conc.valor()); return { ok: true, msg: 'Conclusión guardada para revisión docente.' }; },
      pistas: ['Ejemplo de estructura: «El nivel máximo fue … el … porque …; en la semana varió … m».'] },
  ];
}

/* ======================= EVALUACIÓN: diagnóstico y verificación final ======================= */
const HAB: Record<Habilidad, string> = { comparar: 'Comparar valores', ubicar: 'Ubicar puntos en la gráfica', intervalo: 'Identificar intervalos de disminución', tasa: 'Calcular tasas medias', argumentar: 'Argumentar con evidencias' };

export function evaluacion(ctx: Ctx, momento: 'diag' | 'final'): { pasos: Paso[]; retos: Reto[]; ds: Dataset } {
  const serie = momento === 'diag' ? SERIE_DIAGNOSTICO : SERIE_FINAL, retos = generarRetos(serie, momento);
  const guardar = momento === 'diag' ? ctx.estado.p.diag : ctx.estado.p.final;
  const pasos = retos.map((r, k): Paso => {
    let resp: unknown = null, getter: () => unknown = () => resp;
    return {
      id: r.id, titulo: `Reto ${k + 1} de ${retos.length} · ${HAB[r.habilidad]}`, seccion: undefined,
      intro: `<span class="tag-ser">Serie ${momento === 'diag' ? 'de diagnóstico' : 'de verificación'} (simulada)</span> ${r.enunciado}`,
      render: (host) => {
        const tabla = `<div class="datos-ref">${tablaHtml(serie)}</div>`;
        if (r.tipo === 'opcion') { host.innerHTML = tabla; const o = opciones(host, 'Respuesta', r.opciones); getter = () => o.valor(); }
        else if (r.tipo === 'punto') { const g = h('div', { class: 'plot' }); let s: number | null = null; const p = () => { g.innerHTML = svgGrafica({ ds: serie, clicable: true, seleccion: s, valores: serie.registros.map((x) => x.nivel), linea: true, yMin: Math.floor(Math.min(...serie.registros.map((x) => x.nivel))), yMax: Math.ceil(Math.max(...serie.registros.map((x) => x.nivel))) }); }; p(); clicSvg(g, (i) => { s = i; p(); }); host.append(g); getter = () => s; }
        else if (r.tipo === 'numero') { host.innerHTML = tabla; const n = campoNumero(host, 'Tu respuesta', r.unidad); getter = () => n.valor(); }
        else { const g = h('div', { class: 'plot', html: svgGrafica({ ds: serie, valores: serie.registros.map((x) => x.nivel), linea: true, yMin: Math.floor(Math.min(...serie.registros.map((x) => x.nivel))), yMax: Math.ceil(Math.max(...serie.registros.map((x) => x.nivel))) }) }); host.append(g); const o = opciones(host, 'Conclusión', r.opciones); host.append(h('p', { class: 'enun' }, r.evidenciaTexto)); const m = multiple(host, 'Registros', r.dias.map((d, i) => `${d}: <b>${f(serie.registros[i]!.nivel)} m</b>`)); getter = () => (o.valor() === null || !m.valores().length ? null : { op: o.valor(), ev: m.valores() }); }
      },
      verificar: () => {
        resp = getter(); if (resp === null || (typeof resp === 'number' && Number.isNaN(resp))) return { ok: false, msg: 'Responde para continuar.' };
        guardar[r.id] = verificarReto(r, resp); ctx.estado.evidencia(momento === 'diag' ? 'diag' : 'nuc_final', r.id, resp); ctx.estado.guardar();
        return { ok: true, msg: 'Respuesta registrada. No hay pistas ni calificación inmediata en este momento.' };
      },
    };
  });
  return { pasos, retos, ds: serie };
}

export async function resumenEvaluacion(ctx: Ctx, momento: 'diag' | 'final'): Promise<void> {
  const retos = generarRetos(momento === 'diag' ? SERIE_DIAGNOSTICO : SERIE_FINAL, momento);
  const est = ctx.estado.p;
  if (momento === 'diag') {
    await modal(ctx, 'Diagnóstico registrado', `<p>Tus respuestas quedaron guardadas como <b>referencia inicial</b>. No tienen nota ni afectan el avance.</p><p>El sistema te reconoce como <i>investigador</i>: el archivo subterráneo ya puede abrirse. Baja por la escalera del sector técnico (AR-01).</p>`, 'Continuar');
    return;
  }
  const filas = retos.map((r) => { const d = est.diag[`diag_${r.id.split('_')[1]}`], fi = est.final[r.id]; return { r, d, fi }; });
  const html = `<p>Comparación entre el <b>diagnóstico</b> y la <b>verificación final</b> (series distintas con propiedades comparables). Son evidencias de desempeño dentro del OVA, no una medida suficiente de aprendizaje general.</p>
  <table class="tabla"><thead><tr><th>Habilidad</th><th>Diagnóstico</th><th>Final</th></tr></thead><tbody>${filas.map((x) => `<tr><td>${HAB[x.r.habilidad]}</td><td>${x.d === undefined ? '—' : x.d ? '✔' : '✖'}</td><td>${x.fi ? '✔' : '✖'}</td></tr>`).join('')}</tbody></table>
  ${filas.filter((x) => !x.fi).length ? `<h3>Para reforzar</h3><ul>${filas.filter((x) => !x.fi).map((x) => `<li><b>${HAB[x.r.habilidad]}.</b> ${x.r.explica}</li>`).join('')}</ul>` : '<p class="ok-txt">¡Todos los retos de la verificación fueron correctos!</p>'}`;
  await modal(ctx, 'Verificación final · resultados', html, 'Continuar');
}

export { abrirAsistente };
