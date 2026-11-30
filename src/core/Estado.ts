import { SaveStore } from '../storage/SaveStore';
import { grafico, type Grafico } from '../engine/Perfiles';

/** Estado del juego: progreso, actividades, evidencias y ajustes. Separado de los objetos visuales (Doc. 4 §7). */
export interface Ajustes {
  calidad: 'baja' | 'media' | 'alta'; sensCamara: number; sensJoystick: number; tamBotones: number;
  musica: boolean; efectos: boolean; subtitulos: boolean; movReducido: boolean; contraste: boolean; textoGrande: boolean;
  nodoAyuda: boolean; camaraPrimeraPersona: boolean;
  /** Línea guía hacia el objetivo actual (desactivable). */ guiaNavegacion: boolean;
  /** Disposición de controles táctiles para zurdos (intercambia lados). */ zurdo: boolean;
  /** Vibración háptica breve en botones (si el dispositivo la ofrece). */ vibracion: boolean;
  /** Volumen general 0–1. */ volumen: number;
  /** Ajustes gráficos individuales (se inicializan con el perfil elegido y pueden afinarse uno a uno). */ grafico: Grafico;
  /** Canales de audio independientes. */ audio: Record<CanalAudio, { vol: number; mute: boolean }>;
  /** Asistente de voz contextual (independiente de NODO-7). */ vozAsistente: boolean; recordatorios: boolean;
  /** Teclados propios: auto (solo táctil) · siempre · nativo (accesibilidad, a petición expresa). */ teclado: 'auto' | 'siempre' | 'nativo';
}
export type CanalAudio = 'narrador' | 'asistente' | 'musica' | 'ambiente' | 'efectos' | 'maquinaria';
export const CANALES_AUDIO: CanalAudio[] = ['narrador', 'asistente', 'musica', 'ambiente', 'efectos', 'maquinaria'];
const audioBase = (): Record<CanalAudio, { vol: number; mute: boolean }> => ({ narrador: { vol: 1, mute: false }, asistente: { vol: 1, mute: false }, musica: { vol: 1, mute: false }, ambiente: { vol: 1, mute: false }, efectos: { vol: 1, mute: false }, maquinaria: { vol: 1, mute: false } });
/** Copia profunda de datos serializables (disponible también sin DOM). */
const clon = <T>(x: T): T => (typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x)) as T);
export interface RegPaso { intentos: number; ok: boolean; primero: boolean | null; pistas: number }
export interface RegAct { pasos: Record<string, RegPaso>; completa: boolean; evidencias: Record<string, unknown>; t?: string }
export interface Progreso {
  v: 1; creado: string; iniciado: boolean; registros: boolean[]; docs: string[]; act: Record<string, RegAct>; flags: Record<string, boolean>;
  pos?: { x: number; y: number; z: number; yaw: number }; ajustes: Ajustes; marcadores: number[]; lectura: number; pistasVistas: string[];
  nodoUsos: number; diag: Record<string, boolean | null>; final: Record<string, boolean | null>;
}

export const AJUSTES_BASE: Ajustes = {
  calidad: 'media', sensCamara: 1, sensJoystick: 1, tamBotones: 1, musica: true, efectos: true, subtitulos: true,
  movReducido: false, contraste: false, textoGrande: false, nodoAyuda: false, camaraPrimeraPersona: false, guiaNavegacion: true, zurdo: false, vibracion: true, volumen: 0.8,
  grafico: grafico('media'), audio: audioBase(), vozAsistente: true, recordatorios: true, teclado: 'auto',
};
/** Ajustes nuevos y SIN referencias compartidas con AJUSTES_BASE (audio/gráfico son objetos anidados). */
export const ajustesBase = (): Ajustes => clon(AJUSTES_BASE);

/** Misión principal de cada capítulo (una por habitación) + comprobación breve solo cuando aporta.
 *  Los ejercicios adicionales son prácticas opcionales (terminales de cada sala y Centro de conocimiento) y NO bloquean. */
export const CAPITULOS: Record<number, { titulo: string; acts: string[] }> = {
  1: { titulo: 'Los archivos perdidos', acts: ['ar_org'] },
  2: { titulo: 'El laboratorio de calibración', acts: ['lab_mesa'] },
  3: { titulo: 'La cámara hidráulica', acts: ['hid_1'] },
  4: { titulo: 'El sistema de mantenimiento', acts: ['mt_mod'] },
  5: { titulo: 'El circuito experimental', acts: ['rec_guiado'] },
  6: { titulo: 'El núcleo de control', acts: ['nuc_val', 'nuc_final'] },
};

export const nuevoProgreso = (): Progreso => ({
  v: 1, creado: new Date().toISOString(), iniciado: false, registros: new Array(7).fill(false), docs: [], act: {}, flags: {},
  ajustes: ajustesBase(), marcadores: [], lectura: 0, pistasVistas: [], nodoUsos: 0, diag: {}, final: {},
});

type Oyente = () => void;

/** Copia profunda y serializable del progreso: evita CUALQUIER referencia compartida (ajustes, audio, gráfico, arrays). */
export function clonarProgreso(p: Progreso): Progreso { return clon(p); }
/** Restaura el contenido de la partida real SIN cambiar la identidad del objeto que otras capas pueden estar usando. */
function restaurarProgreso(destino: Progreso, instantanea: Progreso): void {
  const d = destino as unknown as Record<string, unknown>;
  for (const k of Object.keys(d)) delete d[k];
  Object.assign(destino, clonarProgreso(instantanea));
}

export class Estado {
  p: Progreso;
  private oyentes: Oyente[] = [];
  guardadoOk: boolean | null = null;
  /** Modo de pruebas: progreso INDEPENDIENTE + instantánea exacta de la partida real. No se guarda nada mientras esté activo. */
  sandbox: { real: Progreso; instantanea: Progreso } | null = null;
  get enPruebas(): boolean { return this.sandbox !== null; }
  /** Los resultados de pruebas NUNCA pueden exportarse como informe/respaldo educativo. */
  get exportable(): boolean { return !this.enPruebas; }
  entrarPruebas(): void {
    if (this.sandbox) return;
    this.guardar(true);            // resuelve (escribe) el guardado real pendiente ANTES de cambiar de época
    this.cancelarGuardadoPendiente();
    const real = this.p;
    // El progreso temporal es una copia profunda: ni los ajustes anidados ni los arrays comparten memoria con la partida real.
    const np = clonarProgreso(nuevoProgreso());
    np.ajustes = clonarProgreso(real).ajustes;
    np.iniciado = true;
    this.sandbox = { real, instantanea: clonarProgreso(real) };
    this.p = np; this.notificar();
  }
  salirPruebas(): void {
    if (!this.sandbox) return;
    this.cancelarGuardadoPendiente();                    // ningún guardado diferido de pruebas puede ejecutarse después
    const { real, instantanea } = this.sandbox;
    restaurarProgreso(real, instantanea);               // estado anterior EXACTO, conservando la identidad del objeto
    this.p = real; this.sandbox = null;
    this.guardar(true); this.notificar();
  }
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly store: SaveStore) {
    const s = store.load();
    this.p = s ? this.fusionar(s.progress as unknown as Progreso) : nuevoProgreso();
  }
  private fusionar(x: Progreso): Progreso {
    const b = nuevoProgreso();
    return { ...b, ...x, ajustes: { ...b.ajustes, ...(x.ajustes ?? {}), audio: { ...audioBase(), ...(x.ajustes?.audio ?? {}) }, grafico: { ...grafico(x.ajustes?.calidad ?? 'media'), ...(x.ajustes?.grafico ?? {}) } }, registros: Array.isArray(x.registros) && x.registros.length === 7 ? x.registros : b.registros };
  }
  get hayProgreso(): boolean { return this.p.iniciado; }
  reiniciar(): void { if (this.sandbox) return; const aj = this.p.ajustes; this.p = nuevoProgreso(); this.p.ajustes = aj; this.p.iniciado = true; this.guardar(true); this.notificar(); }
  importar(json: string): string | null { if (this.sandbox) return 'Sal del modo de pruebas para importar.'; const e = this.store.importJson(json); if (!e) { const s = this.store.load(); if (s) this.p = this.fusionar(s.progress as unknown as Progreso); this.notificar(); } return e; }
  suscribir(f: Oyente): void { this.oyentes.push(f); }
  notificar(): void { this.oyentes.forEach((f) => f()); }

  /** Cada entrada/salida del modo de pruebas invalida los guardados diferidos: uno pendiente jamás puede escribir datos de otra «época». */
  private epoca = 0;
  private cancelarGuardadoPendiente(): void { if (this.timer) { clearTimeout(this.timer); this.timer = null; } this.epoca++; }
  guardar(ya = false): void {
    if (this.sandbox) { this.cancelarGuardadoPendiente(); return; } // en pruebas NUNCA se escribe en el almacenamiento
    const ep = this.epoca;
    const hacer = () => { if (this.sandbox || ep !== this.epoca) return; this.timer = null; this.guardadoOk = this.store.save(this.p as unknown as Record<string, unknown>); };
    if (ya) { if (this.timer) { clearTimeout(this.timer); this.timer = null; } hacer(); return; }
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(hacer, 400);
  }

  flag(k: string): boolean { return !!this.p.flags[k]; }
  setFlag(k: string, v = true): void { if (this.p.flags[k] === v) return; this.p.flags[k] = v; this.guardar(); this.notificar(); }

  act(id: string): RegAct { return (this.p.act[id] ??= { pasos: {}, completa: false, evidencias: {} }); }
  paso(id: string, paso: string): RegPaso { return (this.act(id).pasos[paso] ??= { intentos: 0, ok: false, primero: null, pistas: 0 }); }
  /** Registra un intento de un paso. Devuelve el registro. */
  intento(id: string, paso: string, ok: boolean): RegPaso {
    const r = this.paso(id, paso);
    if (r.ok) return r;
    r.intentos++; if (r.primero === null) r.primero = ok && r.intentos === 1; if (ok) r.ok = true;
    this.guardar(); return r;
  }
  pista(id: string, paso: string): void { this.paso(id, paso).pistas++; this.guardar(); }
  evidencia(id: string, clave: string, valor: unknown): void { this.act(id).evidencias[clave] = valor; this.guardar(); }
  completar(id: string): void {
    const a = this.act(id); if (!a.completa) { a.completa = true; a.t = new Date().toISOString(); }
    for (const [n, c] of Object.entries(CAPITULOS)) if (c.acts.every((x) => this.p.act[x]?.completa)) this.setFlag('ch' + n);
    this.guardar(); this.notificar();
  }
  hecha(id: string): boolean { return !!this.p.act[id]?.completa; }
  documento(id: string): boolean { if (this.p.docs.includes(id)) return false; this.p.docs.push(id); this.guardar(); this.notificar(); return true; }

  get capitulo(): number { for (let n = 1; n <= 6; n++) if (!this.flag('ch' + n)) return this.flag('diag') ? n : 0; return 7; }
  get recuperados(): number { return this.p.registros.filter(Boolean).length; }
  get terminado(): boolean { return this.flag('epilogo'); }

  /** Resumen de desempeño (Doc. 2 §7): no equipara porcentaje completado con aprendizaje. */
  informe() {
    let primero = 0, pasos = 0, corregidas = 0, pistas = 0, intentos = 0;
    for (const [id, a] of Object.entries(this.p.act)) { if (id === 'diag' || id === 'nuc_final') continue; for (const s of Object.values(a.pasos)) { pasos++; intentos += s.intentos; pistas += s.pistas; if (s.primero) primero++; else if (s.ok) corregidas++; } }
    const acts = Object.values(CAPITULOS).flatMap((c) => c.acts);
    const comp = acts.filter((a) => this.hecha(a)).length;
    return { primero, pasos, corregidas, pistas, intentos, completadas: comp, totalActs: acts.length, registros: this.recuperados };
  }
}
