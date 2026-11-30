import { CAPITULOS, clonarProgreso, nuevoProgreso, type Estado } from '../core/Estado';
import { DATASET_DISENO } from '../coaster/Dataset';
import { DOCUMENTOS } from '../narrative/Historia';

/**
 * Modo de pruebas: prepara el estado (objetivos, puertas, eventos, documentos, objetos) de CADA capítulo sobre un progreso
 * independiente (Estado.sandbox). No genera calificaciones ni toca la partida real. Sin Three.js: se puede probar en Node.
 */
export interface DefPrueba { id: string; nombre: string; capitulo: number; objetivoId?: string; escena?: string; pos?: [number, number, number, number] }
export const PRUEBAS: DefPrueba[] = [
  { id: 'prologo', nombre: 'Prólogo', capitulo: 0, escena: 'intro' },
  { id: 'atrio', nombre: 'Atrio central', capitulo: 0, pos: [0, 0, 17, Math.PI] },
  { id: 'cap1', nombre: 'Capítulo 1: Archivo', capitulo: 1, objetivoId: 'ar_term1' },
  { id: 'cap2', nombre: 'Capítulo 2: Laboratorio de calibración', capitulo: 2, objetivoId: 'lb_mesa' },
  { id: 'cap3', nombre: 'Capítulo 3: Cámara hidráulica', capitulo: 3, objetivoId: 'hid_consola' },
  { id: 'cap4', nombre: 'Capítulo 4: Mantenimiento', capitulo: 4, objetivoId: 'mt_panel' },
  { id: 'cap5', nombre: 'Capítulo 5: Circuito experimental', capitulo: 5, objetivoId: 'carrito' },
  { id: 'cap6', nombre: 'Capítulo 6: Núcleo de control', capitulo: 6, objetivoId: 'nc_val' },
  { id: 'epilogo', nombre: 'Epílogo', capitulo: 7, objetivoId: 'nc_historial', escena: 'epilogo' },
];
const DOCS_HITO: Record<string, string[]> = { inicio: ['vest_credencial', 'gal_doc'], diag: ['ar_doc1', 'ar_doc2'], ch1: ['lb_doc1', 'lb_doc2', 'lb_pantalla'], ch2: ['hid_doc'], ch3: ['mt_doc'], ch4: ['hg_nota'], ch5: ['llegada'] };

/** Reinicia el progreso de PRUEBAS (no el real) y deja listo el estado necesario para entrar en `id`. */
export function prepararPrueba(e: Estado, id: string): DefPrueba {
  if (!e.enPruebas) throw new Error('El modo de pruebas no está activo.');
  const def = PRUEBAS.find((p) => p.id === id) ?? PRUEBAS[1]!;
  // Los ajustes del sandbox se conservan, pero como COPIA PROFUNDA: nada apunta a la partida real ni a AJUSTES_BASE.
  const aj = clonarProgreso(e.p).ajustes; e.p = nuevoProgreso(); e.p.ajustes = aj; e.p.iniciado = true;
  if (def.id === 'prologo') return def;
  e.setFlag('intro'); for (const d of DOCS_HITO.inicio!) if (DOCUMENTOS[d]) e.documento(d);
  if (def.id === 'atrio') return def;
  e.setFlag('nodoIntro'); e.setFlag('diag'); for (const d of DOCS_HITO.diag!) if (DOCUMENTOS[d]) e.documento(d);
  for (let n = 1; n < def.capitulo && n <= 6; n++) completarCapitulo(e, n);
  if (def.id === 'epilogo') { completarCapitulo(e, 6); e.setFlag('historial'); }
  return def;
}

/** Completa las actividades de un capítulo (solo en el progreso de pruebas) y entrega sus documentos y su estado. */
export function completarCapitulo(e: Estado, n: number): void {
  const c = CAPITULOS[n]; if (!c) return;
  if (n === 1) { e.p.registros = e.p.registros.map(() => true); }
  for (const a of c.acts) e.completar(a);
  if (n === 2) e.evidencia('lab_mesa', 'puntos', DATASET_DISENO.registros.map((r) => r.nivel));
  if (n === 4) e.setFlag('luces_hangar');
  for (const d of DOCS_HITO['ch' + n] ?? []) if (DOCUMENTOS[d]) e.documento(d);
}

/** Salta la siguiente actividad pendiente del objetivo actual (solo pruebas). Devuelve su id o null. */
export function saltarActividad(e: Estado): string | null {
  for (let n = 1; n <= 6; n++) { const a = CAPITULOS[n]!.acts.find((x) => !e.hecha(x)); if (a) { if (a === 'ar_org') e.p.registros = e.p.registros.map(() => true); e.completar(a); return a; } }
  return null;
}

/** Actividades individuales accesibles desde el modo de pruebas (cada una prepara capítulos previos, puertas y objetivo). */
export interface DefActividad { id: string; nombre: string; capitulo: number; objetivoId: string; previas?: string[]; todoCap6?: boolean }
export const ACTIVIDADES_PRUEBA: DefActividad[] = [
  { id: 'ar_org', nombre: 'Archivo · MISIÓN · organizar los módulos de datos', capitulo: 1, objetivoId: 'ar_term1' },
  { id: 'ar_cmp', nombre: 'Archivo · práctica opcional · tabla frente a gráfica', capitulo: 1, objetivoId: 'ar_term2' },
  { id: 'ar_est', nombre: 'Archivo · práctica opcional · sonda registrado/estimado', capitulo: 1, objetivoId: 'ar_term3' },
  { id: 'lab_mesa', nombre: 'Laboratorio · MISIÓN · construir la gráfica (puntos manipulables)', capitulo: 2, objetivoId: 'lb_mesa' },
  { id: 'lab_extra', nombre: 'Laboratorio · práctica opcional · escala e inconsistencia', capitulo: 2, objetivoId: 'lb_mesa', previas: ['lab_mesa'] },
  { id: 'hid_1', nombre: 'Cámara hidráulica · MISIÓN · válvulas y tendencias', capitulo: 3, objetivoId: 'hid_consola' },
  { id: 'hid_2', nombre: 'Cámara hidráulica · práctica opcional · tramo horizontal', capitulo: 3, objetivoId: 'hid_consola' },
  { id: 'hid_3', nombre: 'Cámara hidráulica · práctica opcional · inicio y fin iguales', capitulo: 3, objetivoId: 'hid_consola' },
  { id: 'mt_mod', nombre: 'Mantenimiento · MISIÓN · módulos de variación', capitulo: 4, objetivoId: 'mt_panel' },
  { id: 'mt_clas', nombre: 'Mantenimiento · práctica opcional · clasificar variaciones', capitulo: 4, objetivoId: 'mt_panel' },
  { id: 'rec_guiado', nombre: 'Circuito experimental · MISIÓN · recorrido guiado (montaña rusa)', capitulo: 5, objetivoId: 'carrito' },
  { id: 'rec_refl', nombre: 'Hangar · práctica opcional · interpretación del recorrido', capitulo: 5, objetivoId: 'hg_consola' },
  { id: 'nuc_val', nombre: 'Núcleo · MISIÓN · comparar evidencias', capitulo: 6, objetivoId: 'nc_val' },
  { id: 'nuc_practica', nombre: 'Núcleo · práctica opcional · cálculos y conclusión', capitulo: 6, objetivoId: 'nc_val' },
  { id: 'nuc_final', nombre: 'Núcleo · EVALUACIÓN FINAL', capitulo: 6, objetivoId: 'nc_final', previas: ['nuc_val'] },
  { id: 'historial', nombre: 'Núcleo · historial restringido (revelación)', capitulo: 6, objetivoId: 'nc_historial', todoCap6: true },
];

/** Prepara el progreso de PRUEBAS para una actividad concreta. Devuelve su definición. */
export function prepararActividad(e: Estado, id: string): DefActividad {
  const def = ACTIVIDADES_PRUEBA.find((a) => a.id === id) ?? ACTIVIDADES_PRUEBA[0]!;
  prepararPrueba(e, 'cap' + def.capitulo);
  for (const a of def.previas ?? []) { if (a === 'ar_org') e.p.registros = e.p.registros.map(() => true); e.completar(a); }
  if (def.todoCap6) { completarCapitulo(e, 6); e.setFlag('ch6'); }
  return def;
}

/** Completa TEMPORALMENTE el capítulo en curso (solo progreso de pruebas). Devuelve su número o 0. */
export function completarCapituloActual(e: Estado): number {
  if (!e.enPruebas) throw new Error('El modo de pruebas no está activo.');
  const n = e.capitulo; if (n < 1 || n > 6) return 0; completarCapitulo(e, n); return n;
}
