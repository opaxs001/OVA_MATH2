import type { Dataset } from '../coaster/Dataset';
import { pchipEvaluar, pchipPendientes } from '../coaster/Pchip';
import { formatear } from '../pedagogy/MathEngine';
import { esc } from './Dom';

/** Gráficas SVG de líneas reutilizables (consolas, bitácora, HUD). Siempre derivadas de un Dataset o de valores explícitos. */
export interface GOpts {
  ds: Dataset;
  valores?: (number | null)[];          // sustituye los valores (p. ej. puntos del estudiante o gráfica antigua)
  dias?: string[];
  w?: number; h?: number; yMin?: number; yMax?: number; paso?: number;
  linea?: number[] | boolean;           // orden de unión de puntos (índices) o true = todos
  curva?: boolean;                      // dibuja la interpolación (PCHIP) como estimación punteada
  resaltar?: number[]; error?: number[]; seleccion?: number | null;
  sonda?: { t: number; nivel: number; registrado: boolean } | null;
  posicion?: number | null;             // parámetro de tiempo (HUD del recorrido)
  clicable?: boolean; ejes?: boolean; titulo?: string; compacta?: boolean; sinEscala?: boolean; etiquetasValor?: boolean; aviso?: boolean;
}

/**
 * Pasa un punto de pantalla a coordenadas del viewBox de un SVG con preserveAspectRatio="xMidYMid meet".
 * En móvil el SVG puede tener `max-height`: aparecen bandas laterales y dividir por el ancho del elemento
 * desplaza el punto arrastrado (pérdida de precisión). Aquí se descuenta el letterboxing.
 */
export function aViewBox(rect: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number, w: number, h: number): { vx: number; vy: number } {
  const escala = Math.min(rect.width / w, rect.height / h) || 1;
  const ox = rect.left + (rect.width - w * escala) / 2;
  const oy = rect.top + (rect.height - h * escala) / 2;
  return { vx: (clientX - ox) / escala, vy: (clientY - oy) / escala };
}

export function geometria(o: GOpts) {
  const w = o.w ?? 560, h = o.h ?? 320;
  const M = o.compacta ? { l: 34, r: 8, t: 8, b: 22 } : { l: 62, r: 18, t: 22, b: o.ejes === false ? 34 : 58 };
  const vals = (o.valores ?? o.ds.registros.map((r) => r.nivel)).filter((v): v is number => v !== null);
  const yMin = o.yMin ?? Math.floor(Math.min(...vals)), yMax = o.yMax ?? Math.ceil(Math.max(...vals));
  const iw = w - M.l - M.r, ih = h - M.t - M.b, n = o.ds.registros.length;
  return { w, h, M, yMin, yMax, iw, ih, n, sx: (i: number) => M.l + (iw * i) / (n - 1), sy: (v: number) => M.t + ih - ((v - yMin) / (yMax - yMin)) * ih, inv: (py: number) => yMin + ((M.t + ih - py) / ih) * (yMax - yMin) };
}

export function svgGrafica(o: GOpts): string {
  const g = geometria(o), { w, h, M, yMin, yMax, n, sx, sy } = g;
  const paso = o.paso ?? (o.compacta ? 0.5 : 0.5);
  const valores = o.valores ?? o.ds.registros.map((r) => r.nivel);
  const dias = o.dias ?? o.ds.registros.map((r) => r.dia);
  const p: string[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += paso) {
    const y = sy(v).toFixed(1);
    p.push(`<line x1="${M.l}" x2="${w - M.r}" y1="${y}" y2="${y}" stroke="#B9C6C1" stroke-opacity=".22"/>`);
    if (!o.sinEscala) p.push(`<text x="${M.l - 7}" y="${(sy(v) + 4).toFixed(1)}" text-anchor="end" fill="#B9C6C1" font-size="${o.compacta ? 10 : 13}">${formatear(v)}</text>`);
  }
  for (let i = 0; i < n; i++) p.push(`<line x1="${sx(i).toFixed(1)}" x2="${sx(i).toFixed(1)}" y1="${M.t}" y2="${h - M.b}" stroke="#B9C6C1" stroke-opacity=".1"/>`);
  p.push(`<line x1="${M.l}" x2="${M.l}" y1="${M.t}" y2="${h - M.b}" stroke="#F0F0E8" stroke-width="1.6"/><line x1="${M.l}" x2="${w - M.r}" y1="${h - M.b}" y2="${h - M.b}" stroke="#F0F0E8" stroke-width="1.6"/>`);
  // curva interpolada (estimación visual, punteada)
  if (o.curva) {
    const xs = valores.map((_, i) => i), ys = valores.map((v) => v ?? 0), d = pchipPendientes(xs, ys);
    const pts: string[] = [];
    for (let t = 0; t <= n - 1 + 1e-9; t += 0.1) pts.push(`${sx(t).toFixed(1)},${sy(pchipEvaluar(xs, ys, d, t)).toFixed(1)}`);
    p.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="#35c7cc" stroke-width="2.4" stroke-dasharray="5 4" opacity=".9"/>`);
  }
  // unión de puntos
  const orden = o.linea === true ? valores.map((_, i) => i) : Array.isArray(o.linea) ? o.linea : [];
  const seg = orden.filter((i) => valores[i] !== null && valores[i] !== undefined);
  if (seg.length > 1) p.push(`<polyline points="${seg.map((i) => `${sx(i).toFixed(1)},${sy(valores[i]!).toFixed(1)}`).join(' ')}" fill="none" stroke="#176C70" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>`);
  valores.forEach((v, i) => {
    if (v === null || v === undefined) return;
    const x = sx(i).toFixed(1), y = sy(v).toFixed(1);
    const err = o.error?.includes(i), sel = o.seleccion === i, res = o.resaltar?.includes(i);
    const fill = err ? '#d04a3c' : sel ? '#F0F0E8' : '#E5A84B';
    p.push(`<circle cx="${x}" cy="${y}" r="${o.compacta ? 4 : res || sel ? 9 : 7}" fill="${fill}" stroke="#123B43" stroke-width="2.2" data-i="${i}"/>`);
    if (o.clicable) p.push(`<circle cx="${x}" cy="${y}" r="20" fill="transparent" data-i="${i}" style="cursor:pointer"/>`);
    if (o.etiquetasValor) p.push(`<text x="${x}" y="${(+y - 12).toFixed(1)}" text-anchor="middle" fill="#F0F0E8" font-size="12" font-weight="700">${formatear(v)}</text>`);
  });
  dias.forEach((d, i) => p.push(`<text x="${sx(i).toFixed(1)}" y="${h - M.b + 17}" text-anchor="middle" fill="#F0F0E8" font-size="${o.compacta ? 10 : 13}">${esc(d.slice(0, 3))}</text>`));
  if (o.sonda) {
    const x = sx(o.sonda.t).toFixed(1), y = sy(o.sonda.nivel).toFixed(1);
    p.push(`<line x1="${x}" x2="${x}" y1="${M.t}" y2="${h - M.b}" stroke="#F0F0E8" stroke-dasharray="3 3" opacity=".7"/>`);
    p.push(`<circle cx="${x}" cy="${y}" r="9" fill="${o.sonda.registrado ? '#E5A84B' : 'none'}" stroke="${o.sonda.registrado ? '#F0F0E8' : '#35c7cc'}" stroke-width="3"/>`);
  }
  if (o.posicion !== undefined && o.posicion !== null) {
    const xs = o.ds.registros.map((_, i) => i), ys = valores.map((v) => v ?? 0), d = pchipPendientes(xs, ys);
    const t = Math.min(Math.max(o.posicion, 0), n - 1), x = sx(t).toFixed(1), y = sy(pchipEvaluar(xs, ys, d, t)).toFixed(1);
    p.push(`<circle cx="${x}" cy="${y}" r="${o.compacta ? 5 : 8}" fill="#F0F0E8" stroke="#176C70" stroke-width="3"/>`);
  }
  if (o.ejes !== false && !o.compacta) {
    p.push(`<text x="${(M.l + w - M.r) / 2}" y="${h - 6}" text-anchor="middle" fill="#B9C6C1" font-size="12">Día de la semana (tiempo)</text>`);
    p.push(`<text transform="translate(14 ${(M.t + h - M.b) / 2}) rotate(-90)" text-anchor="middle" fill="#B9C6C1" font-size="12">Nivel simulado (m)</text>`);
  }
  const titulo = o.titulo ?? 'Gráfica de líneas del nivel simulado por día';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(titulo)}" font-family="system-ui,sans-serif" class="grafica"><title>${esc(titulo)}</title>${p.join('')}</svg>`;
}

/** Tabla HTML día/valor/unidad. */
export function tablaHtml(ds: Dataset, valores?: (number | null)[], marcar: number[] = []): string {
  const f = (v: number | null | undefined) => (v === null || v === undefined ? '—' : formatear(v));
  return `<table class="tabla"><thead><tr><th>Día</th><th>Nivel</th><th>Unidad</th></tr></thead><tbody>${ds.registros.map((r, i) => `<tr class="${marcar.includes(i) ? 'marca' : ''}"><td>${esc(r.dia)}</td><td>${f(valores ? valores[i] : r.nivel)}</td><td>m</td></tr>`).join('')}</tbody></table>`;
}
