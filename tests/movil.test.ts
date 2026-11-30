import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

const dom = new JSDOM('<!doctype html><body><div id="ui"></div></body>', { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Element: dom.window.Element, Event: dom.window.Event, MutationObserver: dom.window.MutationObserver, confirm: () => true });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
(dom.window.HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = () => new Proxy({}, { get: (_t, k: string | symbol) => (k === 'measureText' ? () => ({ width: 10 }) : () => ({ addColorStop: () => undefined })), set: () => true });
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

test('el arrastre de puntos conserva la precisión aunque el SVG esté letterbox en móvil', async () => {
  const { aViewBox, geometria } = await import('../src/interface/Graficas');
  const { DATASET_DISENO } = await import('../src/coaster/Dataset');
  const g = geometria({ ds: DATASET_DISENO, w: 560, h: 320, yMin: 2, yMax: 4 });
  // SVG a escala exacta: sin bandas.
  const exacto = aViewBox({ left: 20, top: 10, width: 280, height: 160 }, 20 + 280 / 2, 10 + 160 / 2, g.w, g.h);
  assert.ok(Math.abs(exacto.vx - g.w / 2) < 1e-9 && Math.abs(exacto.vy - g.h / 2) < 1e-9);
  // SVG con max-height: sobra ancho a los lados (letterboxing horizontal).
  const ancho = 400, alto = 100, escala = Math.min(ancho / g.w, alto / g.h);
  const box = { left: 0, top: 0, width: ancho, height: alto };
  const centro = aViewBox(box, (ancho - g.w * escala) / 2 + (g.w / 2) * escala, (g.h / 2) * escala, g.w, g.h);
  assert.ok(Math.abs(centro.vx - g.w / 2) < 1e-6, `x: ${centro.vx}`);
  assert.ok(Math.abs(centro.vy - g.h / 2) < 1e-6, `y: ${centro.vy}`);
  const punto = g.sx(3), altura = g.sy(3.2);
  const leido = aViewBox(box, (ancho - g.w * escala) / 2 + punto * escala, altura * escala, g.w, g.h);
  assert.ok(Math.abs(leido.vx - punto) < 1e-6 && Math.abs(leido.vy - altura) < 1e-6);
  assert.ok(Math.abs(g.inv(leido.vy) - 3.2) < 1e-6, 'el nivel leído coincide con el dedo');
});

test('mover reguladores y arrastrar puntos NO cuenta como intento; solo «Comprobar» lo hace', async () => {
  const { Estado } = await import('../src/core/Estado');
  const { SaveStore } = await import('../src/storage/SaveStore');
  const { Controles } = await import('../src/interface/Controles');
  const A = await import('../src/interface/Actividades');
  const { abrirAsistente } = await import('../src/interface/Asistente');
  const est = new Estado(new SaveStore(mem()));
  const capas = document.createElement('div'); capas.className = 'capas'; document.body.append(capas);
  const ctx = { estado: est, abrirBitacora() {}, sonido() {}, capas };
  const ctl = new Controles(est, true, document.getElementById('ui')!); void ctl;
  const hk = { registro() {}, tanques() {} };
  const fin = abrirAsistente(ctx, 'hid_1', 'Consola hidráulica', A.hidMision(ctx, hk), {});
  await new Promise((r) => setTimeout(r, 30));
  const rangos = [...capas.querySelectorAll('input[type=range]')] as HTMLInputElement[];
  assert.ok(rangos.length >= 5, 'cinco válvulas con regulador');
  for (const r of rangos) { r.value = '3.5'; r.dispatchEvent(new dom.window.Event('input', { bubbles: true })); }
  assert.equal(est.paso('hid_1', 'demo').intentos, 0, 'mover válvulas es solo una vista previa');
  assert.ok([...capas.querySelectorAll('.reg-b')].length >= 10, 'botones de ajuste fino por válvula');
  const comprobar = capas.querySelector('.panel.act .pie .btn.pri') as HTMLElement;
  comprobar.click();
  assert.equal(est.paso('hid_1', 'demo').intentos, 1, 'el intento se registra al confirmar');
  assert.equal(comprobar.textContent?.includes('Siguiente'), true, 'se puede corregir y avanzar tras comprobar');
  (capas.querySelector('.cerrar') as HTMLElement).click();
  await fin;
  capas.remove();
});

test('teclados propios: sin teclado nativo, con coma decimal, texto y corrección antes de confirmar', async () => {
  const { Estado } = await import('../src/core/Estado');
  const { SaveStore } = await import('../src/storage/SaveStore');
  const { Controles } = await import('../src/interface/Controles');
  const est = new Estado(new SaveStore(mem()));
  const raiz = document.getElementById('ui')!;
  const ctl = new Controles(est, true, raiz);
  const capa = document.createElement('div'); capa.className = 'capa';
  capa.innerHTML = '<section class="panel"><input class="campo" type="text" inputmode="decimal" aria-label="Valor"><textarea class="campo texto" aria-label="Conclusión"></textarea></section>';
  document.body.append(capa);
  await new Promise((r) => setTimeout(r, 20));
  const num = capa.querySelector('input') as HTMLInputElement, txt = capa.querySelector('textarea') as HTMLTextAreaElement;
  assert.equal(num.readOnly, true); assert.equal(num.getAttribute('inputmode'), 'none'); assert.equal(txt.readOnly, true);
  ctl.abrir(num);
  const tecla = (t: string) => ([...document.querySelectorAll('.vk .vk-k')] as HTMLElement[]).find((b) => b.textContent === t)?.click();
  tecla('2'); tecla(','); tecla('7'); assert.equal(num.value, '2,7');
  tecla('⌫'); assert.equal(num.value, '2,'); // se puede corregir antes de aceptar
  tecla('5'); tecla('✓'); assert.equal(num.value, '2,5');
  ctl.abrir(txt);
  assert.ok(document.querySelector('.vk-editor'), 'editor propio de texto largo');
  const letra = ([...document.querySelectorAll('.vk .vk-k')] as HTMLElement[]).find((b) => /ñ/i.test(b.textContent ?? ''));
  assert.ok(letra, 'teclado alfanumérico propio con Ñ');
  letra!.click(); assert.equal(txt.value.toLowerCase(), 'ñ');
  (document.querySelector('.vk-ed-pie .btn.pri') as HTMLElement).click();
  assert.equal((document.getElementById('vk') as HTMLElement).hidden, true);
  capa.remove();
});

test('CSS móvil: controles amplios, modo vertical y sin superposición de subtítulos', () => {
  const css = readFileSync(new URL('../src/interface/style.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(pointer:coarse\)/);
  assert.match(css, /@media \(orientation:portrait\)/);
  assert.match(css, /body\.tactil #sub\{/);
  assert.match(css, /\.titulo h1\{white-space:normal\}/);
  assert.ok(!/url\(\s*["']?https?:/i.test(css), 'el CSS no carga recursos externos');
});
