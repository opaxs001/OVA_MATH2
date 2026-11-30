import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body><canvas id="escena"></canvas><div id="ui"></div></body>', { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Event: dom.window.Event, MutationObserver: dom.window.MutationObserver });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

test('el narrador no superpone locuciones: una línea nueva cancela la anterior y «cancelar» resuelve todas', async () => {
  const { Voces } = await import('../src/engine/Voces');
  const v = new Voces(); const subs: string[] = [];
  v.onSub = (c, _q, t) => { if (t) subs.push(`${c}:${t}`); };
  const p1 = v.decirNarrador('Primera línea del prólogo. Otra frase.');
  const p2 = v.decirNarrador('Segunda línea que sustituye a la primera.');
  assert.equal(await p1, false, 'la locución anterior se canceló');
  assert.equal(v.ocupadoNarrador, true, 'solo la nueva sigue activa');
  v.cancelar();
  assert.equal(await p2, false, 'saltar/cancelar resuelve sin bloquear');
  assert.equal(v.ocupadoNarrador, false);
  assert.ok(subs.some((s) => s.startsWith('narrador:Segunda')), 'subtítulo de la línea vigente');
});

test('el asistente no se cuela durante la narración y los subtítulos se ocultan por canal', async () => {
  const { Voces } = await import('../src/engine/Voces');
  const v = new Voces(); const visibles: Record<string, boolean> = { narrador: false, asistente: false };
  v.onSub = (c, _q, t) => { visibles[c] = t !== null; };
  const p = v.decirNarrador('El CES-07 lleva años en silencio.');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(await v.decirAsistente('Ve a la consola.'), false, 'prioridad del narrador');
  assert.equal(visibles.narrador, true);
  v.cancelar('asistente');
  assert.equal(visibles.narrador, true, 'cancelar el asistente no borra el subtítulo del narrador');
  assert.equal(visibles.asistente, false);
  v.cancelar('narrador');
  assert.equal(visibles.narrador, false);
  assert.equal(await p, false);
});

test('una frase bloqueada por falta de gesto NO se repite después de saltar la escena', async () => {
  const { Voces } = await import('../src/engine/Voces');
  const habladas: string[] = [];
  const utterances: Array<{ text: string; onerror?: (e: { error: string }) => void; onend?: () => void }> = [];
  class U { text: string; voice: unknown = null; lang = 'es-ES'; pitch = 1; rate = 1; volume = 1; onend: (() => void) | null = null; onerror: ((e: { error: string }) => void) | null = null; constructor(t: string) { this.text = t; } }
  Object.assign(globalThis, {
    SpeechSynthesisUtterance: U,
    speechSynthesis: {
      getVoices: () => [{ name: 'Jorge', lang: 'es-ES', localService: true }, { name: 'María', lang: 'es-ES', localService: true }],
      speak: (u: U) => { habladas.push(u.text); utterances.push(u as never); if (u.text !== ' ') setTimeout(() => u.onerror?.({ error: 'not-allowed' }), 0); },
      cancel: () => { /* el motor se detiene */ }, resume: () => {}, pause: () => {}, addEventListener: () => {},
    },
  });
  const v = new Voces();
  assert.equal(v.hayVoz, true);
  const p = v.decirNarrador('Frase que el navegador bloqueó.');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(v.bloqueado, true, 'quedó pendiente de un gesto');
  const iniciales = habladas.filter((t) => t === 'Frase que el navegador bloqueó.').length;
  v.cancelar();                                  // «Saltar cinemática»
  assert.equal(await p, false);
  document.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(habladas.filter((t) => t === 'Frase que el navegador bloqueó.').length, iniciales, 'la locución saltada no se reintenta');
  delete (globalThis as unknown as Record<string, unknown>).speechSynthesis;
  delete (globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance;
});

test('el asistente respeta la preferencia de voz, no repite avisos y da direcciones relativas a la cámara', async () => {
  const { Voces } = await import('../src/engine/Voces');
  const { AsistenteVoz, direccionRelativa } = await import('../src/interface/AsistenteVoz');
  const { Estado } = await import('../src/core/Estado');
  const { SaveStore } = await import('../src/storage/SaveStore');
  const { generarPlano } = await import('../src/world/Plano');
  // Dirección: con la cámara mirando a -z, +x queda a la derecha y -x a la izquierda.
  assert.equal(direccionRelativa({ x: 0, z: 0 }, 0, { x: 5, z: 0 }), 'a tu derecha');
  assert.equal(direccionRelativa({ x: 0, z: 0 }, 0, { x: 0, z: -5 }), 'frente a ti');
  assert.equal(direccionRelativa({ x: 0, z: 0 }, Math.PI, { x: 5, z: 0 }), 'a tu izquierda');
  const est = new Estado(new SaveStore(mem()));
  const v = new Voces(); let dichos = 0; const original = v.decirAsistente.bind(v);
  (v as unknown as { decirAsistente: typeof v.decirAsistente }).decirAsistente = (t, op) => { dichos++; return original(t, op); };
  const textos: string[] = []; const av = new AsistenteVoz(est, generarPlano(), v, (t) => textos.push(t));
  est.p.ajustes.vozAsistente = false;
  av.alDesbloquear('Se ha desbloqueado el laboratorio.');
  assert.equal(dichos, 0, 'sin voz del asistente no hay locución');
  assert.equal(textos.length, 1, 'pero sí la alternativa escrita');
  est.p.ajustes.vozAsistente = true;
  av.alDesbloquear('Se ha desbloqueado el laboratorio.');
  av.alDesbloquear('Se ha desbloqueado el laboratorio.');
  assert.equal(dichos, 1, 'el mismo aviso no se repite');
  av.reiniciar();
  av.alCompletarActividad(1, () => ({ modo: 'explorar', zonaId: 'atrio', pos: { x: 0, y: 0, z: 8, camYaw: 0 }, guia: { indicacion: null, bloqueada: false, puntoAdelante: () => null, restante: 10, llegado: false } as never }));
  await new Promise((r) => setTimeout(r, 950));
  assert.equal(dichos, 2, 'el aviso de desbloqueo sí llega tras completar un capítulo');
});

test('las cinemáticas cuentan la historia: ningún plano del narrador/NODO-7 da instrucciones de juego', async () => {
  const { ESCENAS } = await import('../src/narrative/Escenas');
  const { objetivoActual } = await import('../src/narrative/Historia');
  const { Estado } = await import('../src/core/Estado');
  const { SaveStore } = await import('../src/storage/SaveStore');
  for (const [nombre, planos] of Object.entries(ESCENAS)) {
    for (const s of planos) {
      assert.ok(s.texto && s.dur > 0, `${nombre}: plano sin texto o duración`);
      assert.ok(s.from.every(Number.isFinite) && s.to.every(Number.isFinite) && s.look.every(Number.isFinite), `${nombre}: cámara no finita`);
      if (s.voz !== 'mudo') assert.ok(s.quien, `${nombre}: plano hablado sin locutor`);
      assert.ok(!/(Inicie el diagnóstico|Acceda a la plataforma|Aquí empieza la investigación|Pulsa Interactuar|Sigue la ruta iluminada)/i.test(s.texto), `${nombre}: el narrador no debe dar instrucciones (eso es del asistente)`);
    }
  }
  // El asistente sigue teniendo la orientación del objetivo, independiente de la narración.
  const e = new Estado(new SaveStore(mem()));
  assert.match(objetivoActual(e).texto, /diagnóstico/i);
});
