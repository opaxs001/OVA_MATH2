import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body><canvas id="escena"></canvas><div id="ui"></div></body>', { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, NodeFilter: dom.window.NodeFilter, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Event: dom.window.Event, MutationObserver: dom.window.MutationObserver, confirm: () => true });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

test('el modo de pruebas NO puede exportar resultados como informe educativo ni usar «Datos y respaldo»', async () => {
  const { Estado } = await import('../src/core/Estado');
  const { SaveStore } = await import('../src/storage/SaveStore');
  const { generarPlano } = await import('../src/world/Plano');
  const { UI } = await import('../src/interface/UI');
  const { prepararActividad } = await import('../src/engine/Pruebas');
  const acc = { nueva() {}, continuar() {}, bitacora() {}, reanudar() {}, volverMenu() {}, aplicarAjustes() {}, leerDoc() {}, clic() {}, importar: () => null, reiniciar() {}, guardar: () => true, nodoNivel: () => '', salirRide() {}, modo2d() {}, guia() {}, camara() {} };
  const est = new Estado(new SaveStore(mem()));
  const ui = new UI(est, generarPlano(), acc);
  est.entrarPruebas(); prepararActividad(est, 'nuc_val'); est.completar('nuc_val');
  assert.equal(est.exportable, false);

  ui.informe();
  const botones = () => [...document.querySelectorAll('.capa .pie .btn')].map((b) => b.textContent ?? '');
  assert.ok(!botones().some((t) => /Exportar/i.test(t)), 'sin botón de exportación en pruebas');
  assert.match(document.body.textContent ?? '', /DIAGNÓSTICO TÉCNICO/i, 'el informe se identifica como técnico');
  assert.match(document.body.textContent ?? '', /exportación está desactivada/i);
  ui.cerrarPaneles();

  ui.datos();
  assert.match(document.body.textContent ?? '', /deshabilitados para proteger la partida real/i, 'respaldo e importación bloqueados');
  ui.cerrarPaneles();

  est.salirPruebas();
  assert.equal(est.exportable, true);
  ui.informe();
  assert.ok(botones().some((t) => /Exportar informe/i.test(t)), 'la partida real sí puede exportar su informe');
  ui.cerrarPaneles();
});
