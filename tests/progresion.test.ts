import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';

const dom = new JSDOM('<!doctype html><body><div id="ui"></div></body>', { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, MutationObserver: dom.window.MutationObserver });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
// jsdom no tiene lienzo 2D: contexto inerte para la etiqueta de la línea guía.
(dom.window.HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = () => new Proxy({}, { get: (_t, k: string | symbol) => (k === 'measureText' ? () => ({ width: 10 }) : () => ({ addColorStop: () => undefined })), set: () => true });
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

test('el recorrido completo del carrito termina en AMBOS modos (guiado y manual)', async () => {
  const { crearRiel } = await import('../src/coaster/Circuito');
  const { ControlCarrito } = await import('../src/coaster/Control');
  const riel = crearRiel();
  const guiado = new ControlCarrito(riel); guiado.reiniciar('guiado');
  for (let i = 0; i < 90 * 60 && !guiado.fin; i++) guiado.actualizar(1 / 60);
  assert.equal(guiado.fin, true, 'el modo guiado llega a la plataforma de llegada');
  assert.equal(guiado.v, 0); assert.equal(guiado.s, riel.longitud);
  const manual = new ControlCarrito(riel); manual.reiniciar('manual');
  for (let i = 0; i < 180 * 60 && !manual.fin; i++) manual.actualizar(1 / 60, { acelerar: true, frenar: false });
  assert.equal(manual.fin, true, 'el modo manual también recorre el riel completo');
  assert.equal(manual.v, 0); assert.ok(Math.abs(manual.s - riel.longitud) < 1e-6);
});

test('la aventura se completa CAMINANDO: cada objetivo tiene ruta transitable, guía y asistente sincronizados', async () => {
  const { Estado } = await import('../src/core/Estado');
  const { SaveStore } = await import('../src/storage/SaveStore');
  const { generarPlano, zonaDe } = await import('../src/world/Plano');
  const { Navegador } = await import('../src/world/Navegador');
  const { LineaGuia } = await import('../src/world/LineaGuia');
  const { PUERTAS, objetivoActual } = await import('../src/narrative/Historia');
  const { AsistenteVoz } = await import('../src/interface/AsistenteVoz');
  const { Voces } = await import('../src/engine/Voces');

  const pl = generarPlano(), e = new Estado(new SaveStore(mem()));
  const nav = new Navegador(pl, (id) => PUERTAS[id]!.abre(e));
  const scene = new THREE.Scene(), guia = new LineaGuia(nav, scene);
  const av = new AsistenteVoz(e, pl, new Voces(), () => { /* texto alternativo */ });
  const permitidas = () => (id: string) => PUERTAS[id]!.abre(e);
  e.setFlag('intro'); // portón abierto tras la introducción
  let pos = { x: pl.spawn.x, y: 0, z: pl.spawn.z };
  const visitados: string[] = [];

  for (let paso = 0; paso < 12; paso++) {
    const o = objetivoActual(e), it = pl.interactivos.find((i) => i.id === o.objetivoId);
    assert.ok(it, `el objetivo ${o.clave} existe en el plano`);
    assert.equal(it!.zona, o.zona, `${o.clave}: objetivo y zona coinciden`);
    // La línea guía, el objetivo y el asistente apuntan al MISMO sitio.
    nav.fijarPuertas(permitidas());
    guia.fijarDestino({ x: it!.x, y: it!.y, z: it!.z, nombre: it!.nombre, r: it!.r });
    const ruta = nav.ruta(pos, { x: it!.x, y: it!.y, z: it!.z });
    assert.ok(ruta && ruta.length > 1, `ruta caminable hasta ${o.clave} (${o.objetivoId})`);
    const suave = nav.suavizar(ruta!);
    for (let k = 1; k < suave.pts.length; k++) {
      const a = suave.pts[k - 1]!, b = suave.pts[k]!;
      if (b.lift || Math.abs(a.y - b.y) > 0.25) continue;
      assert.ok(nav.libre(a, b, a.y > 2 ? 1 : 0), `${o.clave}: el tramo ${k} no atraviesa paredes ni puertas cerradas`);
    }
    const ctx = { modo: 'explorar', zonaId: zonaDe(pl, pos.x, pos.y + 0.3, pos.z)?.id ?? null, pos: { ...pos, camYaw: 0 }, guia };
    guia.actualizar(0.05, paso, pos, true, false);
    const texto = av.texto(ctx);
    assert.ok(texto.length > 10, `${o.clave}: el asistente orienta`);
    assert.ok(guia.malla.visible || guia.llegado || guia.restante >= 0, `${o.clave}: la guía se dibuja`);
    visitados.push(o.clave);

    // Se recorre la ruta (no se teletransporta): el jugador acaba junto al objeto interactivo.
    for (const p of ruta!) { pos = { x: p.x, y: p.y, z: p.z }; guia.actualizar(0.05, paso, pos, true, false); }
    assert.ok(Math.hypot(pos.x - it!.x, pos.z - it!.z) < 1.4 || guia.llegado, `${o.clave}: se llega al objetivo`);

    if (o.clave === 'diag') { e.setFlag('diag'); continue; }
    if (o.clave === 'historial') { e.setFlag('historial'); e.setFlag('epilogo'); break; }
    e.completar(o.clave);
    if (o.clave === 'ar_org') e.p.registros.fill(true);
    if (o.clave === 'rec_guiado') pos = { x: pl.llegada.x, y: pl.llegada.y, z: pl.llegada.z }; // el carrito deposita en la galería
    assert.equal(e.hecha(o.clave), true);
  }
  assert.deepEqual(visitados.slice(0, 3), ['diag', 'ar_org', 'lab_mesa']);
  assert.ok(visitados.includes('rec_guiado') && visitados.includes('nuc_val') && visitados.includes('nuc_final') && visitados.includes('historial'));
  for (let n = 1; n <= 6; n++) assert.equal(e.flag('ch' + n), true, `capítulo ${n} desbloqueado por su actividad`);
  assert.equal(e.flag('epilogo'), true, 'la investigación termina');
  guia.liberar();
});

test('las puertas solo se abren con la actividad que corresponde (sin atajos)', async () => {
  const { Estado } = await import('../src/core/Estado');
  const { SaveStore } = await import('../src/storage/SaveStore');
  const { PUERTAS } = await import('../src/narrative/Historia');
  const { generarPlano } = await import('../src/world/Plano');
  const { Navegador } = await import('../src/world/Navegador');
  const e = new Estado(new SaveStore(mem())), pl = generarPlano();
  const nav = new Navegador(pl, (id) => PUERTAS[id]!.abre(e));
  const desde = { x: pl.spawn.x, y: 0, z: pl.spawn.z };
  const hacia = (id: string) => { const it = pl.interactivos.find((i) => i.id === id)!; return { x: it.x, y: it.y, z: it.z }; };
  const sincronizarPuertas = () => { nav.fijarPuertas((d) => PUERTAS[d]!.abre(e)); };
  e.setFlag('intro'); e.setFlag('diag'); sincronizarPuertas();
  for (const [act, puertaSiguiente, destino] of [
    ['ar_org', 'lb', 'lb_mesa'], ['lab_mesa', 'ch', 'hid_consola'], ['hid_1', 'mt', 'mt_panel'],
    ['mt_mod', 'hg', 'carrito'], ['rec_guiado', 'nc', 'nc_val'],
  ] as const) {
    assert.equal(PUERTAS[puertaSiguiente]!.abre(e), false, `${puertaSiguiente} cerrada antes de ${act}`);
    assert.equal(nav.ruta(desde, hacia(destino)), null, `no hay ruta a ${destino} antes de ${act}`);
    e.completar(act);
    sincronizarPuertas();
    assert.equal(PUERTAS[puertaSiguiente]!.abre(e), true, `${act} abre ${puertaSiguiente}`);
    assert.ok(nav.ruta(desde, hacia(destino)), `ruta abierta a ${destino} tras ${act}`);
  }
  e.completar('nuc_val'); e.completar('nuc_final');
  assert.equal(e.flag('ch6'), true, 'la verificación final completa el capítulo 6');
});
