import test from 'node:test';
import assert from 'node:assert/strict';
import { Estado, AJUSTES_BASE, nuevoProgreso, clonarProgreso } from '../src/core/Estado';
import { SaveStore, type StorageLike } from '../src/storage/SaveStore';
import { ACTIVIDADES_PRUEBA, prepararActividad, prepararPrueba, completarCapituloActual } from '../src/engine/Pruebas';

const fake = (): StorageLike & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const guardado = (be: { m: Map<string, string> }) => JSON.parse(be.m.get('sinuquest.save') ?? 'null')?.progress;

test('nuevoProgreso no comparte los objetos anidados de AJUSTES_BASE', () => {
  const a = nuevoProgreso(), b = nuevoProgreso();
  a.ajustes.audio.narrador.vol = 0.12; a.ajustes.grafico.dist = 3; a.ajustes.volumen = 0.3;
  assert.equal(b.ajustes.audio.narrador.vol, 1);
  assert.equal(AJUSTES_BASE.audio.narrador.vol, 1);
  assert.equal(b.ajustes.grafico.dist, 1);
  assert.equal(b.ajustes.volumen, 0.8);
  assert.equal(clonarProgreso(a).ajustes.audio.narrador.vol, 0.12);
});

test('los ajustes del modo de pruebas están aislados por copia profunda y la partida se restaura EXACTAMENTE', () => {
  const be = fake(), e = new Estado(new SaveStore(be)), real = e.p;
  e.p.iniciado = true; e.p.ajustes.calidad = 'alta'; e.p.ajustes.audio.asistente.vol = 0.42; e.p.ajustes.grafico.res = 1.4;
  e.p.marcadores.push(3); e.setFlag('diag'); e.guardar(true);
  const antes = clonarProgreso(real);

  e.entrarPruebas();
  assert.equal(e.enPruebas, true);
  assert.equal(e.p.iniciado, true, 'el progreso temporal empieza como partida iniciada');
  // El sandbox conserva los ajustes elegidos, pero nunca comparte memoria con la partida real.
  assert.equal(e.p.ajustes.calidad, 'alta'); assert.equal(e.p.ajustes.audio.asistente.vol, 0.42);
  e.p.ajustes.volumen = 0.05; e.p.ajustes.audio.asistente.vol = 0.01; e.p.ajustes.audio.asistente.mute = true;
  e.p.ajustes.grafico.dist = 3; e.p.ajustes.grafico.res = 0.5; e.p.ajustes.teclado = 'nativo';
  e.p.ajustes.calidad = 'baja'; e.p.marcadores.push(99);
  prepararPrueba(e, 'cap4'); prepararActividad(e, 'hid_1'); e.completar('hid_1'); e.evidencia('hid_1', 'nota', 'solo pruebas');
  assert.equal(e.hecha('hid_1'), true, 'las herramientas de diagnóstico siguen funcionando');
  assert.equal(real.ajustes.volumen, 0.8, 'la partida real no se modificó');
  assert.equal(real.ajustes.audio.asistente.vol, 0.42);
  assert.equal(real.ajustes.audio.asistente.mute, false);
  assert.equal(real.ajustes.grafico.dist, antes.ajustes.grafico.dist);
  assert.equal(real.ajustes.calidad, 'alta');
  assert.equal(AJUSTES_BASE.audio.asistente.vol, 1, 'tampoco se contaminó la plantilla global');

  e.salirPruebas();
  assert.equal(e.enPruebas, false);
  assert.equal(e.p, real, 'se conserva la identidad del objeto de la partida real');
  assert.deepEqual(e.p, antes, 'estado anterior restaurado exactamente (incluidos ajustes anidados)');
  assert.equal(e.hecha('hid_1'), false);
  assert.equal(JSON.stringify(e.p), JSON.stringify(antes));
});

test('los guardados pendientes se resuelven al entrar; ningún guardado de pruebas se ejecuta después de salir', async () => {
  const be = fake(), e = new Estado(new SaveStore(be));
  e.p.iniciado = true; e.guardar(true);
  e.setFlag('pendiente_real');          // guardado diferido (400 ms) sin ejecutar todavía
  e.entrarPruebas();
  assert.equal(guardado(be).flags.pendiente_real, true, 'el estado real pendiente se escribió antes de cambiar de modo');
  e.setFlag('solo_pruebas'); e.completar('ar_org'); e.guardar();
  prepararActividad(e, 'nuc_final'); completarCapituloActual(e);
  await esperar(700);
  assert.equal(guardado(be).flags.solo_pruebas, undefined, 'nada del sandbox se persistió');
  assert.equal(guardado(be).act?.ar_org, undefined);
  e.salirPruebas();
  await esperar(600);
  assert.equal(guardado(be).flags.solo_pruebas, undefined, 'los guardados diferidos del sandbox quedaron invalidados');
  assert.equal(guardado(be).flags.pendiente_real, true);
  assert.equal(e.hecha('ar_org'), false);
});

test('incluso una referencia antigua que mutara la partida real se corrige al salir', () => {
  const be = fake(), e = new Estado(new SaveStore(be)), real = e.p;
  e.p.iniciado = true; e.p.docs.push('vest_credencial'); e.guardar(true);
  const antes = clonarProgreso(real);
  e.entrarPruebas();
  real.ajustes.volumen = 0; real.docs.push('ar_doc1'); real.flags['diag'] = true; // manipulación externa inesperada
  e.salirPruebas();
  assert.deepEqual(e.p, antes);
  assert.equal(e.p.docs.includes('ar_doc1'), false);
  assert.equal(e.flag('diag'), false);
  assert.equal(e.p.ajustes.volumen, 0.8);
});

test('en pruebas no se pueden exportar, importar ni reiniciar resultados educativos', () => {
  const be = fake(), e = new Estado(new SaveStore(be));
  e.p.iniciado = true; e.guardar(true);
  const respaldoReal = e.store.exportJson()!;
  e.entrarPruebas();
  prepararActividad(e, 'nuc_val'); e.completar('nuc_val'); e.evidencia('nuc_val', 'conclusion', 'RESULTADO DE PRUEBAS');
  assert.equal(e.exportable, false);
  assert.match(e.importar(respaldoReal) ?? '', /modo de pruebas/i);
  e.reiniciar();
  assert.equal(e.hecha('nuc_val'), true, 'reiniciar no borra el sandbox (ni toca la partida real)');
  assert.ok(!(e.store.exportJson() ?? '').includes('RESULTADO DE PRUEBAS'), 'el respaldo sigue siendo el de la partida real');
  e.salirPruebas();
  assert.equal(e.exportable, true);
  assert.ok(!(e.store.exportJson() ?? '').includes('RESULTADO DE PRUEBAS'));
  assert.equal(e.hecha('nuc_val'), false);
});

test('el selector de capítulos y actividades de pruebas sigue preparando estados coherentes', () => {
  const e = new Estado(new SaveStore(fake())); e.entrarPruebas();
  for (const a of ACTIVIDADES_PRUEBA) {
    const d = prepararActividad(e, a.id);
    assert.ok(d.objetivoId, `${a.id} tiene objetivo`);
    if (a.id !== 'historial') assert.equal(e.hecha(a.id), false);
    assert.equal(e.enPruebas, true);
  }
  e.salirPruebas(); assert.equal(e.enPruebas, false);
});
