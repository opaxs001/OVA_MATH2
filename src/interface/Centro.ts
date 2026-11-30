import type { Estado } from '../core/Estado';
import type { Dataset } from '../coaster/Dataset';
import { DATASET_DISENO } from '../coaster/Dataset';
import { calcular, formatear } from '../pedagogy/MathEngine';
import { GLOSARIO, TEMAS, type Tema } from '../contenido/Temas';
import { EXTERNOS, LECTURAS_EXT, VERIFICACION_PENDIENTE, VIDEOS, embedVideo, urlVideo, type Externo } from '../contenido/Recursos';
import { h, esc, mezclar } from './Dom';
import { aViewBox, svgGrafica } from './Graficas';

/**
 * Centro de conocimiento del CES-07: portada, biblioteca temática, índice, lecciones, bitácora, vídeos, lecturas, simuladores,
 * actividades complementarias, glosario y ejemplos resueltos. No necesita WebGL. Lo esencial (lecciones, glosario, ejemplos,
 * simuladores internos, lecturas propias) funciona sin internet; vídeos, H5P, Educaplay, GeoGebra y PhET requieren conexión y se
 * cargan SOLO cuando la persona los pide. Abrir un recurso externo no marca nada como superado ni toca el progreso del OVA.
 */
type Seccion = 'portada' | 'biblioteca' | 'indice' | 'leccion' | 'bitacora' | 'videos' | 'lecturas' | 'simuladores' | 'actividades' | 'glosario' | 'ejemplos';
const NAV: Array<[Seccion, string, string]> = [['portada', '◈', 'Portada'], ['biblioteca', '▤', 'Biblioteca'], ['indice', '☰', 'Índice'], ['leccion', '✎', 'Lecciones'], ['bitacora', '📖', 'Bitácora'], ['videos', '▶', 'Vídeos'], ['lecturas', '❡', 'Lecturas'], ['simuladores', '⚙', 'Simuladores'], ['actividades', '✦', 'Actividades'], ['glosario', 'Aa', 'Glosario'], ['ejemplos', '✔', 'Ejemplos']];
const EJ: Dataset = { id: 'ejemplo-centro', unidad: 'm', simulado: true, aviso: 'Serie de ejemplo del Centro de conocimiento (no es la serie del juego).', registros: [{ dia: 'Lun', nivel: 2.0 }, { dia: 'Mar', nivel: 2.6 }, { dia: 'Mié', nivel: 2.6 }, { dia: 'Jue', nivel: 3.4 }, { dia: 'Vie', nivel: 3.0 }] };
const f = (n: number, s = false) => formatear(n, 1, s);
const CLAVE = 'sq_centro_v1';
const leerVistos = (): string[] => { try { return JSON.parse(localStorage.getItem(CLAVE) ?? '{}').vistos ?? []; } catch { return []; } };
const guardarVistos = (v: string[]) => { try { localStorage.setItem(CLAVE, JSON.stringify({ vistos: v })); } catch { /* sin almacenamiento */ } };

/** Ilustraciones SVG propias (iconos de tema, emblema). */
export function icono(k: string, c = '#E5A84B'): string {
  const base = (b: string) => `<svg viewBox="0 0 64 64" width="100%" height="100%" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${b}</svg>`;
  switch (k) {
    case 'datos': return base('<rect x="8" y="10" width="48" height="44" rx="3"/><path d="M8 24h48M8 38h48M28 10v44"/><path d="M14 17h8M34 17h14M14 31h8M34 31h10M14 45h8M34 45h12" stroke-width="2" opacity=".7"/>');
    case 'coord': return base('<path d="M10 54V8M10 54h46"/><path d="M6 14l4-6 4 6M50 50l6 4-6 4" stroke-width="2"/><circle cx="30" cy="32" r="4" fill="' + c + '"/><path d="M30 32V54M10 32h20" stroke-dasharray="3 4" stroke-width="2"/>');
    case 'construir': return base('<path d="M8 56V8M8 56h50"/><path d="M14 44l12-10 10 4 14-22" /><circle cx="14" cy="44" r="3" fill="' + c + '"/><circle cx="26" cy="34" r="3" fill="' + c + '"/><circle cx="36" cy="38" r="3" fill="' + c + '"/><circle cx="50" cy="16" r="3" fill="' + c + '"/>');
    case 'escala': return base('<rect x="6" y="22" width="52" height="20" rx="3"/><path d="M14 22v8M22 22v12M30 22v8M38 22v12M46 22v8M54 22v6" stroke-width="2"/><path d="M12 10l-6 6 6 6M52 10l6 6-6 6" stroke-width="2" opacity=".7"/>');
    case 'variacion': return base('<path d="M12 50V18M6 26l6-8 6 8"/><path d="M34 14v32M28 38l6 8 6-8"/><path d="M48 32h10M54 28l4 4-4 4" stroke-width="2"/>');
    case 'extremos': return base('<path d="M6 46c8 0 8-30 16-30s6 34 16 34 8-24 20-26"/><circle cx="22" cy="16" r="3.5" fill="' + c + '"/><circle cx="38" cy="50" r="3.5" fill="' + c + '"/><path d="M6 16h16M6 50h32" stroke-dasharray="3 4" stroke-width="2"/>');
    case 'neta': return base('<path d="M8 50h48M8 50V14"/><path d="M12 46l10-4 8 2 12-14 10-4"/><path d="M52 50v-24M48 30l4-4 4 4M48 46l4 4 4-4" stroke-width="2"/>');
    case 'tasa': return base('<path d="M8 56V8M8 56h50"/><path d="M12 50L54 14"/><path d="M26 38h14v-12" stroke-dasharray="3 3" stroke-width="2"/><circle cx="26" cy="38" r="3" fill="' + c + '"/><circle cx="40" cy="26" r="3" fill="' + c + '"/>');
    case 'interpretar': return base('<path d="M6 44c10-4 12-22 22-22s10 14 22 10"/><circle cx="40" cy="26" r="13"/><path d="M50 36l10 12" stroke-width="4"/>');
    case 'interpolar': return base('<circle cx="10" cy="46" r="3.5" fill="' + c + '"/><circle cx="54" cy="16" r="3.5" fill="' + c + '"/><path d="M10 46L54 16" stroke-dasharray="4 4"/><circle cx="32" cy="31" r="4" stroke="#2ab7bd"/><path d="M32 31V54" stroke-width="2" stroke="#2ab7bd" stroke-dasharray="3 3"/>');
    default: return base('<circle cx="32" cy="32" r="20"/>');
  }
}
function emblema(): string {
  return `<svg viewBox="0 0 320 320" class="emb" role="img" aria-label="Emblema del CES-07"><defs><radialGradient id="eg" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#2ab7bd" stop-opacity=".35"/><stop offset="1" stop-color="#123B43" stop-opacity="0"/></radialGradient></defs>
  <circle cx="160" cy="160" r="150" fill="url(#eg)"/><circle cx="160" cy="160" r="128" fill="none" stroke="#B9C6C1" stroke-opacity=".35" stroke-width="1.5"/><circle cx="160" cy="160" r="96" fill="none" stroke="#2ab7bd" stroke-width="2" stroke-dasharray="3 7"/>
  <path d="M60 220c30 0 30-110 60-110s30 80 60 80 30-90 80-90" fill="none" stroke="#E5A84B" stroke-width="4" stroke-linecap="round"/>
  ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<circle cx="${60 + i * 36.7}" cy="${[220, 150, 110, 150, 190, 150, 100][i]}" r="5.5" fill="#E5A84B" stroke="#07161b" stroke-width="2"/>`).join('')}
  <g font-family="ui-monospace,Consolas,monospace" fill="#F0F0E8" text-anchor="middle"><text x="160" y="58" font-size="15" letter-spacing="5">CES-07</text><text x="160" y="276" font-size="11" letter-spacing="3" fill="#B9C6C1">CENTRO DE CONOCIMIENTO</text></g></svg>`;
}

/** Gráfica SVG pequeña e interactiva para las demostraciones (reutiliza datos de EJ). */
interface OG { w?: number; h?: number; yMin?: number; yMax?: number; ds?: Dataset; hasta?: number; unir?: boolean; marcar?: number[]; color?: (i: number) => string; extra?: (x: (i: number) => number, y: (v: number) => number) => string; etiquetas?: boolean; clic?: boolean }
function chart(o: OG): string {
  const ds = o.ds ?? EJ, w = o.w ?? 460, hh = o.h ?? 250, L = 48, B = 34, T = 14, R = 14, yMin = o.yMin ?? 1.5, yMax = o.yMax ?? 3.8, n = ds.registros.length;
  const x = (i: number) => L + ((w - L - R) * i) / (n - 1), y = (v: number) => T + (hh - T - B) * (1 - (v - yMin) / (yMax - yMin)), k = o.hasta ?? n - 1;
  const ticks: string[] = []; const paso = (yMax - yMin) > 3 ? 1 : 0.5;
  for (let v = Math.ceil(yMin / paso) * paso; v <= yMax + 1e-6; v += paso) ticks.push(`<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}" stroke="#B9C6C1" stroke-opacity=".18"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#B9C6C1">${f(v)}</text>`);
  const dias = ds.registros.map((r, i) => `<text x="${x(i)}" y="${hh - 14}" text-anchor="middle" font-size="11" fill="#B9C6C1">${r.dia}</text>`);
  let seg = ''; if (o.unir !== false) for (let i = 1; i <= k; i++) { seg += `<line x1="${x(i - 1)}" y1="${y(ds.registros[i - 1]!.nivel)}" x2="${x(i)}" y2="${y(ds.registros[i]!.nivel)}" stroke="${o.color ? o.color(i - 1) : '#2ab7bd'}" stroke-width="3.2" stroke-linecap="round"/>`; }
  const pts = ds.registros.map((r, i) => (i <= k ? `<circle cx="${x(i)}" cy="${y(r.nivel)}" r="${o.marcar?.includes(i) ? 8 : 5.5}" fill="${o.marcar?.includes(i) ? '#E5A84B' : '#F0F0E8'}" stroke="#07161b" stroke-width="2" ${o.clic ? `data-i="${i}" style="cursor:pointer"` : ''}/>${o.etiquetas ? `<text x="${x(i)}" y="${y(r.nivel) - 11}" text-anchor="middle" font-size="11" fill="#F0F0E8">${f(r.nivel)}</text>` : ''}` : '')).join('');
  return `<svg viewBox="0 0 ${w} ${hh}" class="demo-svg" role="img" aria-label="Gráfica de la serie de ejemplo"><rect width="${w}" height="${hh}" rx="10" fill="#0b1f26"/>${ticks.join('')}<line x1="${L}" y1="${T}" x2="${L}" y2="${hh - B}" stroke="#B9C6C1"/><line x1="${L}" y1="${hh - B}" x2="${w - R}" y2="${hh - B}" stroke="#B9C6C1"/>${dias.join('')}<text x="12" y="${T + 8}" font-size="11" fill="#E5A84B">m</text>${o.extra ? o.extra(x, y) : ''}${seg}${pts}</svg>`;
}

export interface OpcionesCentro { alCerrar?: () => void; seccion?: Seccion; tema?: string }
export class Centro {
  abierto = false;
  private el: HTMLElement; private cont: HTMLElement; private nav: HTMLElement;
  private sec: Seccion = 'portada'; private tema = TEMAS[0]!.id; private pestana = 'explicacion'; private op: OpcionesCentro = {};
  private vistos: string[] = leerVistos(); private lecturaSel = ''; private tFiltro = 'todos';
  constructor(private estado: Estado, private ui: { toast: (t: string, ms?: number) => void; pantallaCompleta: () => void; pantallaCompletaDisponible: boolean }, private abrirBitacora: (s?: string) => void) {
    this.cont = h('div', { class: 'ct-main', tabindex: '-1' }); this.nav = h('nav', { class: 'ct-nav', 'aria-label': 'Secciones del centro de conocimiento' });
    this.el = h('div', { id: 'centro', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Centro de conocimiento del CES-07' },
      h('header', { class: 'ct-top' }, h('div', { class: 'ct-marca' }, h('small', null, 'CES-07 · ARCHIVO DE CONOCIMIENTO'), h('b', null, 'Centro de conocimiento')),
        h('span', { class: 'ct-estado', title: 'Estado de la conexión' }, ''),
        this.ui.pantallaCompletaDisponible ? h('button', { class: 'ib', type: 'button', 'aria-label': 'Pantalla completa', onclick: () => this.ui.pantallaCompleta() }, '⛶') : null,
        h('button', { class: 'ib', type: 'button', 'aria-label': 'Cerrar el centro de conocimiento', onclick: () => this.cerrar() }, '✕')),
      h('div', { class: 'ct-cuerpo' }, this.nav, this.cont));
    document.getElementById('ui')!.append(this.el);
    const act = () => { const e = this.el.querySelector('.ct-estado'); if (e) { e.textContent = navigator.onLine ? '● En línea' : '○ Sin conexión (lo esencial funciona)'; e.classList.toggle('off', !navigator.onLine); } };
    window.addEventListener('online', act); window.addEventListener('offline', act); act();
    window.addEventListener('keydown', (ev) => { if (this.abierto && ev.key === 'Escape' && !document.querySelector('.capa')) this.cerrar(); });
  }
  abrir(op: OpcionesCentro = {}): void {
    this.op = op; this.abierto = true; this.el.hidden = false; if (op.tema) this.tema = op.tema; this.ir(op.seccion ?? this.sec);
    (this.el.querySelector('.ib') as HTMLElement | null)?.focus?.();
  }
  cerrar(): void { this.abierto = false; this.el.hidden = true; this.cont.innerHTML = ''; this.op.alCerrar?.(); }

  ir(s: Seccion, tema?: string): void {
    if (tema) this.tema = tema; this.sec = s; this.pintarNav(); this.cont.innerHTML = '';
    const v = ({ portada: () => this.portada(), biblioteca: () => this.biblioteca(), indice: () => this.indice(), leccion: () => this.leccion(), bitacora: () => this.bitacora(), videos: () => this.videos(), lecturas: () => this.lecturas(), simuladores: () => this.simuladores(), actividades: () => this.actividades(), glosario: () => this.glosario(), ejemplos: () => this.ejemplos() } as Record<Seccion, () => HTMLElement>)[s]();
    this.cont.append(v); this.cont.scrollTop = 0; this.cont.classList.remove('ct-in'); void this.cont.offsetWidth; this.cont.classList.add('ct-in');
  }
  private pintarNav(): void {
    this.nav.innerHTML = ''; for (const [id, ic, t] of NAV) this.nav.append(h('button', { type: 'button', class: `ct-nb ${id === this.sec ? 'sel' : ''}`, 'aria-current': id === this.sec ? 'page' : null, onclick: () => this.ir(id) }, h('span', { class: 'ico' }, ic), h('span', { class: 'et' }, t)));
  }
  private tema_(id: string): Tema { return TEMAS.find((t) => t.id === id) ?? TEMAS[0]!; }
  private marcarVisto(id: string): void { if (!this.vistos.includes(id)) { this.vistos.push(id); guardarVistos(this.vistos); } }
  private offline(): HTMLElement {
    return h('div', null,
      h('p', { class: 'ct-nota' }, '🌐 Requiere internet: se carga solo cuando lo seleccionas. Lo esencial del OVA (historia, actividades, bitácora, lecciones y simuladores internos) funciona sin conexión.'),
      h('p', { class: 'ct-nota' }, `⏳ Verificación de enlaces PENDIENTE en esta compilación (${VERIFICACION_PENDIENTE.length} recursos): el entorno de compilación no pudo consultar los proveedores. Se conservan los enlaces directos y, si alguno falla, usa «Abrir en una pestaña nueva» o las actividades internas.`));
  }
  private etiq(t: string, cls = ''): HTMLElement { return h('span', { class: `ct-tag ${cls}` }, t); }

  /* ------------------------------------------------------------------ Portada */
  private portada(): HTMLElement {
    const prog = Math.round((this.vistos.length / TEMAS.length) * 100), c = 2 * Math.PI * 34;
    return h('section', { class: 'ct-portada' },
      h('div', { class: 'ct-hero' }, h('div', { class: 'ct-emb', html: emblema() }),
        h('div', { class: 'ct-tit' }, h('small', null, 'EXPEDIENTE ABIERTO · SESIÓN 07'), h('h1', null, 'Aprende a leer los datos antes de que ellos te lean a ti'),
          h('p', null, 'Diez temas para interpretar gráficas: desde ubicar un punto hasta argumentar con evidencias. Cada uno tiene explicación, ejemplo resuelto, demostración interactiva, práctica y recursos.'),
          h('div', { class: 'ct-cta' }, h('button', { class: 'btn pri', type: 'button', onclick: () => this.ir('biblioteca') }, '▤ Entrar a la biblioteca'), h('button', { class: 'btn sec', type: 'button', onclick: () => this.ir('indice') }, '☰ Ver el índice'), h('button', { class: 'btn sec', type: 'button', onclick: () => this.abrirBitacora() }, '📖 Abrir la bitácora')))),
      h('div', { class: 'ct-fila' },
        h('div', { class: 'ct-anillo', html: `<svg viewBox="0 0 80 80" width="92" height="92"><circle cx="40" cy="40" r="34" fill="none" stroke="#24363c" stroke-width="8"/><circle cx="40" cy="40" r="34" fill="none" stroke="#2ab7bd" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(c * prog) / 100} ${c}" transform="rotate(-90 40 40)"/><text x="40" y="45" text-anchor="middle" fill="#F0F0E8" font-size="16" font-weight="700">${prog}%</text></svg><small>lecciones vistas<br>(solo en este navegador)</small>` }),
        h('div', { class: 'ct-acc' }, ...([['▶ Vídeos', 'videos'], ['❡ Lecturas', 'lecturas'], ['⚙ Simuladores', 'simuladores'], ['✦ Actividades', 'actividades'], ['Aa Glosario', 'glosario'], ['✔ Ejemplos resueltos', 'ejemplos']] as Array<[string, Seccion]>).map(([t, s]) => h('button', { class: 'btn sec', type: 'button', onclick: () => this.ir(s) }, t)))),
      h('div', { class: 'ct-aviso' }, h('b', null, 'Funcionamiento híbrido. '), 'Sin internet funcionan: lecciones, ejemplos, glosario, simuladores internos y lecturas propias. Vídeos de YouTube, actividades H5P/Educaplay y simulaciones de PhET/GeoGebra son complementos que requieren conexión; no se cargan hasta que los pides y nunca se cuentan como actividad superada en el OVA.'));
  }

  /* ------------------------------------------------------------------ Biblioteca e índice */
  private biblioteca(): HTMLElement {
    const hijos = TEMAS.map((t) => {
      const nV = VIDEOS.filter((v) => v.tema === t.id).length, nE = EXTERNOS.filter((e) => e.tema === t.id).length, visto = this.vistos.includes(t.id);
      return h('button', { type: 'button', class: `ct-lomo ${visto ? 'visto' : ''}`, onclick: () => { this.pestana = 'explicacion'; this.ir('leccion', t.id); } },
        h('span', { class: 'ct-num' }, String(t.n).padStart(2, '0')), h('span', { class: 'ct-ic', html: icono(t.icono) }),
        h('span', { class: 'ct-lt' }, h('b', null, t.titulo), h('small', null, t.resumen), h('span', { class: 'ct-tags' }, this.etiq(t.capitulo), nV ? this.etiq(`▶ ${nV}`) : null, nE ? this.etiq(`✦ ${nE}`) : null, t.profundizacion ? this.etiq('profundización', 'am') : null)),
        h('span', { class: 'ct-visto', title: visto ? 'Lección vista' : 'Sin ver' }, visto ? '✔' : '○'));
    });
    return h('section', null, h('h2', { class: 'ct-h' }, 'Biblioteca temática'), h('p', { class: 'ct-sub' }, 'Cada volumen es un tema del CES-07. Elige uno para abrir su lección.'), h('div', { class: 'ct-estante' }, ...hijos));
  }
  private indice(): HTMLElement {
    return h('section', { class: 'ct-indice' }, h('h2', { class: 'ct-h' }, 'Índice'), h('ol', { class: 'ct-toc' }, ...TEMAS.map((t) => h('li', null, h('button', { type: 'button', onclick: () => { this.pestana = 'explicacion'; this.ir('leccion', t.id); } }, h('span', { class: 'n' }, String(t.n).padStart(2, '0')), h('span', { class: 't' }, t.titulo), h('span', { class: 'p' }), h('span', { class: 'c' }, t.capitulo))))),
      h('p', { class: 'ct-sub' }, 'Además: ', h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); this.ir('glosario'); } }, 'glosario'), ' · ', h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); this.ir('ejemplos'); } }, 'ejemplos resueltos'), ' · ', h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); this.ir('videos'); } }, 'vídeos'), ' · ', h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); this.ir('lecturas'); } }, 'lecturas')));
  }

  /* ------------------------------------------------------------------ Lecciones */
  private leccion(): HTMLElement {
    const t = this.tema_(this.tema), i = TEMAS.indexOf(t); this.marcarVisto(t.id);
    const tabs: Array<[string, string]> = [['explicacion', '1 · Explicación'], ['ejemplo', '2 · Ejemplo'], ['demo', '3 · Demostración'], ['practica', '4 · Práctica'], ['recursos', '5 · Recursos']];
    const cuerpo = h('div', { class: 'ct-lec-c' });
    const pintar = () => {
      cuerpo.innerHTML = ''; this.el.querySelectorAll('.ct-tab').forEach((b) => b.classList.toggle('sel', (b as HTMLElement).dataset.k === this.pestana));
      if (this.pestana === 'explicacion') cuerpo.append(...t.explicacion.map((p) => h('p', { html: p })), h('div', { class: 'ct-llam' }, h('b', null, 'Idea clave: '), t.resumen), h('button', { class: 'btn sec', type: 'button', onclick: () => this.abrirBitacora(t.seccion) }, '📖 Ver en la bitácora'));
      else if (this.pestana === 'ejemplo') cuerpo.append(this.ejemploHtml(t));
      else if (this.pestana === 'demo') cuerpo.append(this.demo(t));
      else if (this.pestana === 'practica') cuerpo.append(this.practica(t));
      else cuerpo.append(this.recursosTema(t));
    };
    const barra = h('div', { class: 'ct-tabs', role: 'tablist' }, ...tabs.map(([k, n]) => h('button', { type: 'button', role: 'tab', class: 'ct-tab', 'data-k': k, onclick: () => { this.pestana = k; pintar(); } }, n)));
    const prev = TEMAS[i - 1], sig = TEMAS[i + 1];
    const el = h('section', { class: 'ct-lec' },
      h('div', { class: 'ct-lec-cab' }, h('span', { class: 'ct-ic grande', html: icono(t.icono) }), h('div', null, h('small', null, `TEMA ${String(t.n).padStart(2, '0')} · ${t.capitulo}`), h('h2', { class: 'ct-h' }, t.titulo))),
      barra, cuerpo,
      h('div', { class: 'ct-pie' }, prev ? h('button', { class: 'btn sec', type: 'button', onclick: () => { this.pestana = 'explicacion'; this.ir('leccion', prev.id); } }, `‹ ${prev.corto}`) : h('span'), h('button', { class: 'btn sec', type: 'button', onclick: () => this.ir('biblioteca') }, '▤ Biblioteca'), sig ? h('button', { class: 'btn pri', type: 'button', onclick: () => { this.pestana = 'explicacion'; this.ir('leccion', sig.id); } }, `${sig.corto} ›`) : h('span')));
    pintar(); return el;
  }
  private ejemploHtml(t: Tema): HTMLElement {
    const pasos = h('ol', { class: 'ct-pasos' }); const res = h('div', { class: 'ct-res', hidden: true }, h('b', null, 'Resultado: '), t.ejemplo.resultado); let k = 0;
    const b = h('button', { class: 'btn pri', type: 'button' }, 'Mostrar el primer paso') as HTMLButtonElement;
    b.onclick = () => { if (k < t.ejemplo.pasos.length) { pasos.append(h('li', { html: t.ejemplo.pasos[k++]! })); b.textContent = k < t.ejemplo.pasos.length ? 'Siguiente paso' : 'Mostrar el resultado'; } else { res.hidden = false; b.disabled = true; } };
    return h('div', null, h('div', { class: 'ct-enun' }, h('small', null, 'EJEMPLO RESUELTO'), h('p', { html: t.ejemplo.enunciado })), pasos, res, b);
  }
  private practica(t: Tema): HTMLElement {
    const fb = h('div', { class: 'ct-fb', role: 'status' }); const p = t.practica;
    return h('div', null, h('p', { class: 'ct-q' }, p.pregunta), h('div', { class: 'opciones' }, ...p.opciones.map((o, k) => h('button', { type: 'button', class: 'opcion', onclick: (e: Event) => { const ok = k === p.correcta; (e.currentTarget as HTMLElement).classList.add(ok ? 'ok' : 'mal'); fb.className = `ct-fb ${ok ? 'ok' : 'mal'}`; fb.textContent = (ok ? '✔ Correcto. ' : '✖ Aún no. ') + p.explica; } }, h('span', { class: 'marca' }), h('span', null, o)))), fb,
      h('p', { class: 'ct-nota' }, 'Autoevaluación del centro de conocimiento: no se registra en el progreso ni en las calificaciones del OVA.'));
  }
  private recursosTema(t: Tema): HTMLElement {
    const vs = VIDEOS.filter((v) => v.tema === t.id), es = EXTERNOS.filter((e) => e.tema === t.id), ls = LECTURAS_EXT.filter((l) => l.tema === t.id);
    const li = (txt: string, f: () => void) => h('button', { type: 'button', class: 'ct-enl', onclick: f }, txt);
    return h('div', { class: 'ct-rec' }, vs.length ? h('h4', null, '▶ Vídeos (requieren internet)') : null, ...vs.map((v) => li(`${v.titulo} — ${v.canal}`, () => this.ir('videos', t.id))),
      es.length ? h('h4', null, '✦ Actividades y simuladores externos (requieren internet)') : null, ...es.map((e) => li(`${e.plataforma} · ${e.nombre}`, () => this.ir('actividades', t.id))),
      h('h4', null, '❡ Lecturas'), li('Lectura del OVA: explicación completa (sin conexión)', () => { this.lecturaSel = 'local:' + t.id; this.ir('lecturas'); }), ...ls.map((l) => li(`${l.fuente} · ${l.titulo}`, () => { this.lecturaSel = l.id; this.ir('lecturas'); })),
      h('h4', null, '⚙ Simulador'), li('Demostración interactiva de este tema (sin conexión)', () => { this.pestana = 'demo'; this.ir('leccion', t.id); }));
  }

  /* ------------------------------------------------------------------ Demostraciones interactivas */
  private demo(t: Tema): HTMLElement {
    const host = h('div', { class: 'ct-demo' }), lect = h('div', { class: 'ct-lectura', 'aria-live': 'polite' }), plot = h('div', { class: 'ct-plot' });
    const ctl = h('div', { class: 'ct-ctl' }); host.append(plot, lect, ctl);
    const rng = (txt: string, min: number, max: number, step: number, val: number, f: (v: number) => void, unidad = '') => { const i = h('input', { type: 'range', min, max, step, value: val, 'aria-label': txt, 'data-unidad': unidad }) as HTMLInputElement; i.addEventListener('input', () => f(Number(i.value))); ctl.append(h('label', { class: 'ct-rg' }, h('span', null, txt), i)); return i; };
    const r = EJ.registros, res = calcular(EJ);
    switch (t.demo) {
      case 'datos': {
        let ord = false; const base = mezclar(r.map((_, i) => i), 5);
        const pintar = () => { const idx = ord ? r.map((_, i) => i) : base; plot.innerHTML = `<table class="tabla"><thead><tr><th>Día <small>(independiente)</small></th><th>Nivel (m) <small>(dependiente)</small></th></tr></thead><tbody>${idx.map((i) => `<tr><td>${r[i]!.dia}</td><td>${f(r[i]!.nivel)}</td></tr>`).join('')}</tbody></table>`; lect.textContent = ord ? 'Ordenada por tiempo: lista para graficar.' : 'Hoja de campo desordenada: no se puede graficar tal cual.'; };
        ctl.append(h('button', { class: 'btn pri', type: 'button', onclick: () => { ord = !ord; pintar(); } }, 'Ordenar / desordenar')); pintar(); break;
      }
      case 'coord': {
        let px = 3, py = 2.6; const pintar = () => { plot.innerHTML = chart({ ds: { ...EJ, registros: [{ dia: '0', nivel: 1.5 }, { dia: '1', nivel: 1.5 }, { dia: '2', nivel: 1.5 }, { dia: '3', nivel: 1.5 }, { dia: '4', nivel: 1.5 }, { dia: '5', nivel: 1.5 }] }, unir: false, yMin: 1.5, yMax: 3.8, etiquetas: false, extra: (x, y) => `<line x1="${x(px)}" y1="${y(py)}" x2="${x(px)}" y2="${y(1.5)}" stroke="#E5A84B" stroke-dasharray="4 4"/><line x1="${x(px)}" y1="${y(py)}" x2="${x(0)}" y2="${y(py)}" stroke="#E5A84B" stroke-dasharray="4 4"/><circle cx="${x(px)}" cy="${y(py)}" r="8" fill="#E5A84B" stroke="#07161b" stroke-width="2"/>` }); lect.innerHTML = `Punto <b>(${px}; ${f(py)})</b>: día <b>${px}</b> en el eje x y nivel <b>${f(py)} m</b> en el eje y.`; };
        plot.addEventListener('click', (e) => { const sv = plot.querySelector('svg'); if (!sv) return; const { vx, vy } = aViewBox(sv.getBoundingClientRect(), e.clientX, e.clientY, 460, 250); px = Math.max(0, Math.min(5, Math.round(((vx - 48) / (460 - 62)) * 5))); py = Math.max(1.5, Math.min(3.8, Math.round((1.5 + (1 - (vy - 14) / (250 - 48)) * 2.3) * 10) / 10)); sx.value = String(px); sy.value = String(py); pintar(); });
        const sx = rng('Día (x)', 0, 5, 1, px, (v) => { px = v; pintar(); }), sy = rng('Nivel (y)', 1.5, 3.8, 0.1, py, (v) => { py = v; pintar(); }, 'm'); pintar(); lect.append(h('small', null, ' Toca el plano o usa los reguladores.')); break;
      }
      case 'construir': { let k = 0, unir = true; const pintar = () => { plot.innerHTML = chart({ hasta: k - 1 < 0 ? -1 : k - 1, unir, etiquetas: true }); lect.textContent = k === 0 ? 'Aún no hay puntos: ubica el primero.' : `Puntos ubicados: ${k}/5. ${unir ? 'Unidos en orden cronológico.' : 'Sin unir: son solo registros aislados.'}`; }; rng('Puntos ubicados', 0, 5, 1, 0, (v) => { k = v; pintar(); }); ctl.append(h('label', { class: 'fila-cfg' }, h('input', { type: 'checkbox', checked: true, onchange: (e: Event) => { unir = (e.target as HTMLInputElement).checked; pintar(); } }), h('span', null, 'Unir los puntos'))); pintar(); break; }
      case 'escala': { let y0 = 1.5; const pintar = () => { plot.innerHTML = chart({ yMin: y0, yMax: 3.6, etiquetas: false }); const pierde = y0 > 2.0; lect.innerHTML = pierde ? `⚠ El eje empieza en ${f(y0)} m: <b>quedan datos fuera</b> de la gráfica y las diferencias parecen exageradas.` : y0 <= 0.01 ? 'Con el eje desde 0 las diferencias se ven pequeñas, pero no se pierde ningún dato.' : 'La escala incluye todos los datos: lectura fiel.'; }; rng('Inicio del eje vertical', 0, 3, 0.5, 1.5, (v) => { y0 = v; pintar(); }, 'm'); pintar(); break; }
      case 'variacion': {
        const col = (i: number) => (res.variaciones[i]!.delta > 0 ? '#37c28a' : res.variaciones[i]!.delta < 0 ? '#d04a3c' : '#B9C6C1'); let i0 = 0;
        const pintar = () => { plot.innerHTML = chart({ color: col, marcar: [i0, i0 + 1], etiquetas: true }); const v = res.variaciones[i0]!; lect.innerHTML = `${v.desde} → ${v.hasta}: <b>${f(v.delta, true)} m</b> · ${v.delta > 0 ? '<span class="ok">aumenta</span>' : v.delta < 0 ? '<span class="mal">disminuye</span>' : 'no cambia'}`; };
        rng('Intervalo', 0, 3, 1, 0, (v) => { i0 = v; pintar(); }); pintar(); break;
      }
      case 'extremos': {
        const sel = { max: false, min: false, rango: false }; const pintar = () => { plot.innerHTML = chart({ etiquetas: true, marcar: [sel.max ? r.indexOf(res.maximo) : -1, sel.min ? r.indexOf(res.minimo) : -1].filter((x) => x >= 0), extra: (x, y) => (sel.rango ? `<line x1="48" x2="446" y1="${y(res.maximo.nivel)}" y2="${y(res.maximo.nivel)}" stroke="#E5A84B" stroke-dasharray="5 4"/><line x1="48" x2="446" y1="${y(res.minimo.nivel)}" y2="${y(res.minimo.nivel)}" stroke="#E5A84B" stroke-dasharray="5 4"/>` : '') }); lect.innerHTML = [sel.max ? `Máximo: <b>${f(res.maximo.nivel)} m</b> (${res.maximo.dia})` : '', sel.min ? `Mínimo: <b>${f(res.minimo.nivel)} m</b> (${res.minimo.dia})` : '', sel.rango ? `Rango: <b>${f(res.rango)} m</b>` : ''].filter(Boolean).join(' · ') || 'Activa los botones para señalar cada elemento.'; };
        for (const [k, n] of [['max', 'Máximo'], ['min', 'Mínimo'], ['rango', 'Rango']] as const) ctl.append(h('button', { class: 'btn sec', type: 'button', onclick: () => { sel[k] = !sel[k]; pintar(); } }, n)); pintar(); break;
      }
      case 'neta': case 'tasa': {
        let a = 0, b = 4; const tasa = t.demo === 'tasa';
        const pintar = () => { const sub: Dataset = { ...EJ, registros: r.slice(a, b + 1) }, rs = calcular(sub); plot.innerHTML = chart({ marcar: [a, b], etiquetas: true, extra: (x, y) => `<line x1="${x(a)}" y1="${y(r[a]!.nivel)}" x2="${x(b)}" y2="${y(r[b]!.nivel)}" stroke="#E5A84B" stroke-width="2" stroke-dasharray="6 4"/>` });
          lect.innerHTML = tasa ? `De ${r[a]!.dia} a ${r[b]!.dia}: variación ${f(rs.variacionNeta, true)} m en ${b - a} días → tasa media <b>${formatear(rs.tasaMedia, 2, true)} m/día</b>.` : `De ${r[a]!.dia} (${f(r[a]!.nivel)} m) a ${r[b]!.dia} (${f(r[b]!.nivel)} m): variación neta <b>${f(rs.variacionNeta, true)} m</b>.`; };
        const sa = rng('Registro inicial', 0, 3, 1, 0, (v) => { a = v; if (b <= a) { b = a + 1; sb.value = String(b); } pintar(); }), sb = rng('Registro final', 1, 4, 1, 4, (v) => { b = v; if (a >= b) { a = b - 1; sa.value = String(a); } pintar(); }); pintar(); break;
      }
      case 'interpretar': {
        const afirm: Array<{ t: string; ok: boolean; why: string }> = [
          { t: 'El nivel aumentó todos los días.', ok: res.variaciones.every((v) => v.delta > 0), why: 'Hubo un tramo sin cambio y un descenso: la afirmación es falsa.' },
          { t: `El máximo fue ${f(res.maximo.nivel)} m el ${res.maximo.dia}.`, ok: true, why: 'Se apoya directamente en un registro de la serie.' },
          { t: 'La próxima semana el nivel será mayor.', ok: false, why: 'Es un pronóstico: una sola serie no lo garantiza.' },
          { t: 'Entre martes y miércoles el nivel no cambió.', ok: res.variaciones[1]!.delta === 0, why: 'La variación Mar → Mié es 0: línea horizontal.' }];
        plot.innerHTML = chart({ etiquetas: true }); lect.textContent = 'Decide si los datos de la gráfica sustentan cada afirmación.';
        afirm.forEach((a) => { const fb = h('small', { class: 'ct-fb-i' }); ctl.append(h('div', { class: 'ct-afirm' }, h('span', null, a.t), h('div', { class: 'fila' }, ...[true, false].map((v) => h('button', { class: 'btn sec', type: 'button', onclick: () => { const acierto = v === a.ok; fb.className = `ct-fb-i ${acierto ? 'ok' : 'mal'}`; fb.textContent = `${acierto ? '✔' : '✖'} ${a.why}`; } }, v ? 'Se sustenta' : 'No se sustenta')), fb))); }); break;
      }
      case 'interpolar': {
        let tt = 0.5; const pintar = () => { const i = Math.min(3, Math.floor(tt)), u = tt - i, y = r[i]!.nivel + (r[i + 1]!.nivel - r[i]!.nivel) * u, reg = Math.abs(tt - Math.round(tt)) < 0.001; plot.innerHTML = chart({ etiquetas: true, extra: (x, yy) => `<circle cx="${x(tt)}" cy="${yy(y)}" r="8" fill="none" stroke="${reg ? '#37c28a' : '#2ab7bd'}" stroke-width="3"/><line x1="${x(tt)}" y1="${yy(y)}" x2="${x(tt)}" y2="${yy(1.5)}" stroke="#2ab7bd" stroke-dasharray="3 4"/>` }); lect.innerHTML = reg ? `Posición ${formatear(tt, 1)}: <b>registro medido</b> (${f(y)} m).` : `Entre ${r[i]!.dia} y ${r[i + 1]!.dia}: <b>estimación</b> ≈ ${formatear(y, 2)} m (no fue medida).`; };
        rng('Posición entre registros', 0, 4, 0.1, 0.5, (v) => { tt = v; pintar(); }); pintar(); break;
      }
    }
    return h('div', null, host, h('p', { class: 'ct-nota' }, 'Serie de ejemplo propia del centro (no es la serie del juego). Funciona sin conexión.'));
  }

  /* ------------------------------------------------------------------ Bitácora */
  private bitacora(): HTMLElement {
    const sec: Array<[string, string, string]> = [['plano', 'El plano cartesiano', 'Ejes, origen y pares ordenados.'], ['graficas', 'Graficar y escalas', 'Construcción, escalas y unidades.'], ['variaciones', 'Variaciones', 'Aumento, disminución y sin cambio.'], ['extremos', 'Máximos, mínimos y rango', 'Valores extremos y cómo describirlos.'], ['tasa', 'Tasa media de cambio', 'Variación neta ÷ tiempo.'], ['argumentar', 'Argumentar con datos', 'Conclusiones válidas y pronósticos.']];
    return h('section', null, h('h2', { class: 'ct-h' }, 'Bitácora del investigador'), h('p', { class: 'ct-sub' }, 'Tu libro interactivo con conceptos, fórmulas, ejemplos resueltos y gráficas. Funciona sin conexión.'),
      h('div', { class: 'ct-libro' }, h('div', { class: 'ct-tapa' }, h('b', null, 'BITÁCORA'), h('small', null, 'CES-07'), h('button', { class: 'btn pri', type: 'button', onclick: () => this.abrirBitacora() }, 'Abrir el libro')),
        h('div', { class: 'ct-pags' }, ...sec.map(([k, t, d]) => h('button', { type: 'button', class: 'ct-pag', onclick: () => this.abrirBitacora(k) }, h('b', null, t), h('small', null, d))))));
  }

  /* ------------------------------------------------------------------ Vídeos (reproductor bajo demanda) */
  private cargarExterno(host: HTMLElement, url: string, titulo: string, enlace: string, alto = 'ct-iframe', permiso = 'fullscreen; picture-in-picture; clipboard-write'): void {
    host.innerHTML = '';
    const fallo = (motivo: string) => { host.innerHTML = ''; host.append(h('div', { class: 'ct-error' }, h('b', null, 'No se pudo cargar el recurso externo.'), h('p', null, motivo), h('div', { class: 'fila' }, h('button', { class: 'btn pri', type: 'button', onclick: () => this.cargarExterno(host, url, titulo, enlace, alto, permiso) }, '↻ Reintentar'), h('a', { class: 'btn sec', href: enlace, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir en una pestaña nueva ↗'), h('button', { class: 'btn sec', type: 'button', onclick: () => this.ir('indice') }, '☰ Volver a los contenidos')), h('p', { class: 'ct-nota' }, 'Mientras tanto puedes repasar el tema con la explicación y las demostraciones internas: no necesitan conexión.'))); };
    if (!navigator.onLine) { fallo('No hay conexión a internet. Este recurso es complementario: la historia, las actividades y la bitácora funcionan sin conexión.'); return; }
    const cargando = h('div', { class: 'ct-cargando' }, 'Cargando recurso externo…'); const ifr = h('iframe', { class: alto, title: titulo, src: url, allow: permiso, allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', loading: 'lazy' }) as HTMLIFrameElement;
    let listo = false; const tm = window.setTimeout(() => { if (!listo) { cargando.textContent = 'Está tardando… Si no aparece, el proveedor puede impedir la incrustación: usa «Abrir en una pestaña nueva».'; } }, 9000);
    ifr.addEventListener('load', () => { listo = true; clearTimeout(tm); cargando.remove(); });
    ifr.addEventListener('error', () => { clearTimeout(tm); fallo('El proveedor no respondió.'); });
    host.append(cargando, ifr, h('div', { class: 'fila ct-em' }, h('a', { class: 'btn sec', href: enlace, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir en una pestaña nueva ↗'), h('button', { class: 'btn sec', type: 'button', onclick: () => { host.innerHTML = ''; } }, '✕ Cerrar reproductor')));
  }
  private filtroTemas(): HTMLElement {
    const ops: Array<[string, string]> = [['todos', 'Todos los temas'], ...TEMAS.map((t): [string, string] => [t.id, t.corto])];
    return h('div', { class: 'ct-filtro' }, ...ops.map(([k, n]) => h('button', { type: 'button', class: `chip ${this.tFiltro === k ? 'sel' : ''}`, onclick: () => { this.tFiltro = k; this.ir(this.sec); } }, n)));
  }
  private videos(): HTMLElement {
    const lista = VIDEOS.filter((v) => this.tFiltro === 'todos' || v.tema === this.tFiltro);
    return h('section', null, h('h2', { class: 'ct-h' }, 'Vídeos'), h('p', { class: 'ct-sub' }, 'Vídeos educativos reales de YouTube. El reproductor se carga solo cuando pulsas «Reproducir aquí».'), this.offline(), this.filtroTemas(),
      h('div', { class: 'ct-grid' }, ...lista.map((v) => { const host = h('div', { class: 'ct-slot' }), tema = TEMAS.find((t) => t.id === v.tema);
        return h('article', { class: 'ct-card' }, h('div', { class: 'ct-thumb' }, h('span', { class: 'play' }, '▶'), h('small', null, 'YouTube')), h('h3', null, v.titulo), h('p', { class: 'ct-meta' }, h('b', null, v.canal), ' · ', tema?.corto ?? v.tema, ' · ', v.nivel), h('p', null, v.desc), h('p', { class: 'ct-prop' }, h('b', null, 'Para qué sirve: '), v.proposito),
          h('div', { class: 'ct-tags' }, this.etiq('🌐 Requiere internet', 'am'), this.etiq('no cuenta como actividad superada')), host,
          h('div', { class: 'fila' }, h('button', { class: 'btn pri', type: 'button', onclick: () => this.cargarExterno(host, embedVideo(v.id), v.titulo, urlVideo(v.id)) }, '▶ Reproducir aquí'), h('a', { class: 'btn sec', href: urlVideo(v.id), target: '_blank', rel: 'noopener noreferrer' }, 'Ver en YouTube ↗'))); })));
  }

  /* ------------------------------------------------------------------ Lecturas */
  private textoLocal(t: Tema): HTMLElement {
    return h('article', { class: 'ct-lectura-int' }, h('small', null, `LECTURA DEL OVA · TEMA ${String(t.n).padStart(2, '0')}`), h('h3', null, t.titulo), ...t.explicacion.map((p) => h('p', { html: p })), h('h4', null, 'Ejemplo resuelto'), h('p', { html: t.ejemplo.enunciado }), h('ol', { class: 'ct-pasos' }, ...t.ejemplo.pasos.map((p) => h('li', { html: p }))), h('p', { html: `<b>Resultado:</b> ${t.ejemplo.resultado}` }),
      h('p', { class: 'ct-nota' }, 'Referencia: texto original del OVA Sinú Quest (explicación propia, disponible sin conexión). Los datos de los ejemplos son simulados.'));
  }
  private lecturas(): HTMLElement {
    const visor = h('div', { class: 'ct-visor' }, h('p', { class: 'ct-sub' }, 'Elige una lectura de la lista. Las lecturas del OVA se abren aquí, sin conexión; las externas se cargan solo al seleccionarlas.'));
    const abrir = (id: string) => {
      this.lecturaSel = id; visor.innerHTML = '';
      if (id.startsWith('local:')) { visor.append(this.textoLocal(this.tema_(id.slice(6)))); }
      else { const l = LECTURAS_EXT.find((x) => x.id === id)!, host = h('div', { class: 'ct-slot' });
        visor.append(h('article', { class: 'ct-lectura-ext' }, h('small', null, `LECTURA EXTERNA · ${l.fuente.toUpperCase()}`), h('h3', null, l.titulo), h('p', { class: 'ct-meta' }, h('b', null, l.autor), ' · ', l.fuente), h('p', null, l.desc), h('p', { class: 'ct-ref' }, h('b', null, 'Referencia: '), l.referencia), h('p', { class: 'ct-nota' }, `Licencia: ${l.licencia}. 🌐 Requiere internet. Se muestra una síntesis propia; el documento original se abre bajo demanda.`), h('div', { class: 'fila' }, h('button', { class: 'btn pri', type: 'button', onclick: () => this.cargarExterno(host, l.url, l.titulo, l.url, 'ct-iframe alto', 'fullscreen') }, 'Leer aquí'), h('a', { class: 'btn sec', href: l.url, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir el original ↗')), host)); }
      this.cont.scrollTop = 0; lista.querySelectorAll('.ct-li').forEach((b) => b.classList.toggle('sel', (b as HTMLElement).dataset.id === id));
    };
    const lista = h('div', { class: 'ct-lista' }, h('h4', null, 'Del OVA (sin conexión)'), ...TEMAS.map((t) => h('button', { type: 'button', class: 'ct-li', 'data-id': 'local:' + t.id, onclick: () => abrir('local:' + t.id) }, h('b', null, `${String(t.n).padStart(2, '0')} · ${t.titulo}`), h('small', null, 'Lectura integrada'))),
      h('h4', null, 'Externas (requieren internet)'), ...LECTURAS_EXT.map((l) => h('button', { type: 'button', class: 'ct-li', 'data-id': l.id, onclick: () => abrir(l.id) }, h('b', null, l.titulo), h('small', null, `${l.autor} · ${l.fuente}`))));
    const el = h('section', null, h('h2', { class: 'ct-h' }, 'Lecturas'), h('div', { class: 'ct-dos' }, lista, visor));
    if (this.lecturaSel) abrir(this.lecturaSel); return el;
  }

  /* ------------------------------------------------------------------ Simuladores y actividades externas */
  private tarjetaExterna(e: Externo): HTMLElement {
    const host = h('div', { class: 'ct-slot' }), tema = TEMAS.find((t) => t.id === e.tema);
    return h('article', { class: `ct-card ext ${e.plataforma.toLowerCase()}` }, h('div', { class: 'ct-tags' }, this.etiq(e.plataforma, 'pl'), this.etiq('🌐 Requiere internet', 'am')), h('h3', null, e.nombre), h('p', { class: 'ct-meta' }, 'Autor: ', h('b', null, e.autor)), h('p', { class: 'ct-meta' }, 'Tema: ', h('b', null, tema?.titulo ?? e.tema)),
      h('p', null, h('b', null, 'Cómo usarla: '), e.instrucciones), h('p', { class: 'ct-prop' }, h('b', null, 'Propósito pedagógico: '), e.proposito), e.nota ? h('p', { class: 'ct-nota' }, e.nota) : null, h('p', { class: 'ct-nota' }, 'Abrirla no cuenta como actividad superada ni modifica tus calificaciones del OVA. No necesita cuenta de pago ni registro.'), host,
      h('div', { class: 'fila' }, e.embed ? h('button', { class: 'btn pri', type: 'button', onclick: () => this.cargarExterno(host, e.embed!, e.nombre, e.url, 'ct-iframe alto', 'fullscreen; clipboard-write') }, 'Abrir aquí') : null, h('a', { class: `btn ${e.embed ? 'sec' : 'pri'}`, href: e.url, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir el recurso original ↗'), tema ? h('button', { class: 'btn sec', type: 'button', onclick: () => { this.pestana = 'demo'; this.ir('leccion', tema.id); } }, 'Alternativa sin conexión') : null));
  }
  private simuladores(): HTMLElement {
    const ext = EXTERNOS.filter((e) => e.plataforma === 'PhET' || e.id === 'gg-calc');
    return h('section', null, h('h2', { class: 'ct-h' }, 'Simuladores'), h('h3', { class: 'ct-h3' }, 'Internos (sin conexión)'), h('p', { class: 'ct-sub' }, 'Cada tema tiene una demostración interactiva con la misma lógica matemática del OVA.'),
      h('div', { class: 'ct-estante' }, ...TEMAS.map((t) => h('button', { type: 'button', class: 'ct-lomo', onclick: () => { this.pestana = 'demo'; this.ir('leccion', t.id); } }, h('span', { class: 'ct-num' }, String(t.n).padStart(2, '0')), h('span', { class: 'ct-ic', html: icono(t.icono) }), h('span', { class: 'ct-lt' }, h('b', null, t.corto), h('small', null, `Simulador · ${t.titulo}`)), h('span', { class: 'ct-visto' }, '⚙')))),
      h('h3', { class: 'ct-h3' }, 'Externos (requieren internet)'), this.offline(), h('div', { class: 'ct-grid' }, ...ext.map((e) => this.tarjetaExterna(e))));
  }
  private actividades(): HTMLElement {
    const lista = EXTERNOS.filter((e) => this.tFiltro === 'todos' || e.tema === this.tFiltro);
    return h('section', null, h('h2', { class: 'ct-h' }, 'Actividades complementarias'), h('p', { class: 'ct-sub' }, 'Actividades de H5P, Educaplay, GeoGebra y PhET. Son prácticas extra: sus resultados no se mezclan con las calificaciones del OVA.'), this.offline(), this.filtroTemas(), h('div', { class: 'ct-grid' }, ...lista.map((e) => this.tarjetaExterna(e))), lista.length ? null : h('p', { class: 'ct-nota' }, 'No hay actividades externas para este tema. Practica con la lección y su simulador.'));
  }

  /* ------------------------------------------------------------------ Glosario y ejemplos */
  private glosario(): HTMLElement {
    const lista = h('dl', { class: 'ct-glos' }); const q = h('input', { type: 'text', class: 'campo', placeholder: 'Buscar término…', 'aria-label': 'Buscar en el glosario' }) as HTMLInputElement;
    const pintar = () => { const t = q.value.trim().toLowerCase(); lista.innerHTML = ''; for (const g of GLOSARIO.filter((x) => !t || x.t.toLowerCase().includes(t) || x.d.toLowerCase().includes(t)).sort((a, b) => a.t.localeCompare(b.t, 'es'))) lista.append(h('div', { class: 'ct-term' }, h('dt', null, g.t), h('dd', null, g.d))); if (!lista.children.length) lista.append(h('p', { class: 'ct-nota' }, 'Sin resultados.')); };
    q.addEventListener('input', pintar); pintar(); return h('section', null, h('h2', { class: 'ct-h' }, 'Glosario'), q, lista);
  }
  private ejemplos(): HTMLElement {
    return h('section', null, h('h2', { class: 'ct-h' }, 'Ejemplos resueltos'), h('p', { class: 'ct-sub' }, 'Cada ejemplo usa una serie distinta de la del juego. Despliega y sigue los pasos.'),
      ...TEMAS.map((t) => h('details', { class: 'ct-det' }, h('summary', null, h('span', { class: 'n' }, String(t.n).padStart(2, '0')), h('b', null, t.titulo)), this.ejemploHtml(t))));
  }
}
void esc; void svgGrafica; void DATASET_DISENO;
