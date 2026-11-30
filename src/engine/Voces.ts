/**
 * Voces del OVA con SpeechSynthesis, usando EXCLUSIVAMENTE voces locales en español (localService === true).
 * Dos canales independientes: «narrador» (cinemáticas, prioridad) y «asistente» (guía de exploración).
 *  - Nunca hablan a la vez: el narrador interrumpe y cancela al asistente.
 *  - Cada frase se pronuncia por separado y su subtítulo se muestra en sincronía.
 *  - Sin voz instalada (o canal silenciado) los subtítulos siguen avanzando con una duración estimada: jamás bloquea.
 *  - Con dos voces locales se usan voces distintas; con una sola se diferencian por tono y ritmo.
 *  - El síntesis se «despierta» DENTRO del gesto del usuario (botón Jugar/Continuar) para que el narrador comience
 *    sin una segunda interacción; si el navegador bloquea la voz, se reintenta automáticamente en el próximo toque/tecla.
 */
export type Canal = 'narrador' | 'asistente';
export type Tono = 'narrador' | 'nodo' | 'sistema' | 'grabacion' | 'asistente';
const TONOS: Record<Tono, { pitch: number; rate: number }> = {
  narrador: { pitch: 0.6, rate: 1.0 }, nodo: { pitch: 1.3, rate: 1.08 }, sistema: { pitch: 0.95, rate: 1.0 },
  grabacion: { pitch: 0.7, rate: 0.96 }, asistente: { pitch: 1.12, rate: 1.08 },
};
const HOMBRE = /jorge|diego|pablo|enrique|juan|carlos|ra[uú]l|miguel|antonio|male|hombre|[aá]lvaro|andr[eé]s|sergio|luis|david|alonso|tom[aá]s/i;
const MUJER = /m[oó]nica|paulina|helena|laura|sabina|luc[ií]a|elena|mar[ií]a|female|mujer|marisol|carmen|camila|valentina|esperanza|sof[ií]a|catalina|dalia|elvira|paloma|paola/i;

export type SubCb = (canal: Canal, quien: string, texto: string | null) => void;
export interface OpcionesDecir {
  quien?: string; tono?: Tono; forzar?: boolean;
  /** Corta cualquier narración pendiente y habla de inmediato (líneas cortas de exploración). */
  interrumpir?: boolean;
  /** Solo para casos excepcionales: permite ENCOLAR detrás de otra narración (por defecto nunca se superponen). */
  encolar?: boolean;
}

/** Divide en frases (sin lookbehind para ser compatible con Safari antiguo). */
export function frases(texto: string): string[] {
  const out: string[] = [];
  for (const linea of texto.replace(/[ \t]+/g, ' ').split('\n')) {
    const m = linea.match(/[^.!?…:;]+[.!?…:;]*/g);
    if (m) for (const f of m) { const t = f.trim(); if (t) out.push(t); }
  }
  return out.length ? out : [texto.trim()].filter(Boolean);
}
/** Estimación de duración (ms) sin voz: ~16 caracteres/s a ritmo 1.0. */
export const estimarMs = (texto: string, rate = 1): number => Math.max(900, (texto.replace(/\s+/g, ' ').length * 62) / Math.max(0.5, rate));

export class Voces {
  readonly soporte: boolean;
  private lista: SpeechSynthesisVoice[] = [];
  private vN: SpeechSynthesisVoice | null = null; private vA: SpeechSynthesisVoice | null = null;
  vol: Record<Canal, number> = { narrador: 1, asistente: 1 };
  mute: Record<Canal, boolean> = { narrador: false, asistente: false };
  onSub: SubCb = () => { /* sin subtítulos */ };
  hablandoN = false; hablandoA = false;
  /** true si el navegador rechazó la voz por falta de gesto/permiso: se reintenta en la próxima interacción. */
  bloqueado = false;
  /** Identificadores de las narraciones en curso: un cancelado nunca descuenta el contador de otra nueva. */
  private idN = 0;
  private narraciones = new Set<number>();
  private epoch: Record<Canal, number> = { narrador: 0, asistente: 0 };
  private activos = new Set<{ canal: Canal; fin: () => void }>();
  private actual: { canal: Canal; fin: () => void } | null = null;
  private colaN: Promise<unknown> = Promise.resolve();
  /** Secuencia de subtítulos POR CANAL: un canal nuevo no impide ocultar el subtítulo del otro. */
  private subSeq: Record<Canal, number> = { narrador: 0, asistente: 0 };
  private ultima: Record<Canal, { texto: string; op: OpcionesDecir }> = { narrador: { texto: '', op: {} }, asistente: { texto: '', op: {} } };
  private reintentar: (() => void) | null = null; private reintentarCanal: Canal | null = null;

  constructor() {
    this.soporte = typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
    if (this.soporte) {
      this.cargar();
      try { speechSynthesis.addEventListener('voiceschanged', () => this.cargar()); } catch { /* navegador sin eventos */ }
      // Si el navegador bloqueó la voz (p. ej. sin gesto previo), el próximo toque o tecla la desbloquea y repite la frase.
      const gesto = () => {
        if (!this.reintentar) return;
        const f = this.reintentar; this.reintentar = null; this.reintentarCanal = null; this.despertar();
        setTimeout(f, 90);
      };
      document.addEventListener('pointerdown', gesto, true);
      document.addEventListener('keydown', gesto, true);
    }
  }
  private cargar(): void {
    try {
      this.lista = speechSynthesis.getVoices().filter((v) => v.localService && /^es/i.test(v.lang));
      const hom = this.lista.filter((v) => HOMBRE.test(v.name)), muj = this.lista.filter((v) => MUJER.test(v.name));
      const otras = this.lista.filter((v) => !hom.includes(v) && !muj.includes(v));
      const n = hom[0] ?? otras[0] ?? this.lista[0] ?? null;
      this.vN = n; this.vA = muj.find((v) => v !== n) ?? otras.find((v) => v !== n) ?? this.lista.find((v) => v !== n) ?? n;
    } catch { this.lista = []; this.vN = this.vA = null; }
  }
  /** Descripción para Configuración (honesta: no se afirma voz si no hay). */
  get resumen(): string {
    if (!this.soporte) return 'Este navegador no ofrece síntesis de voz: se usarán solo subtítulos.';
    if (!this.lista.length) return 'No hay voces locales en español instaladas: se usarán solo subtítulos (el juego funciona igual).';
    return `Voces locales en español: ${this.lista.length}. Narrador: ${this.vN?.name ?? '—'} · Asistente: ${this.vA?.name ?? '—'}${this.vN === this.vA ? ' (misma voz, diferenciada por tono y ritmo)' : ''}.`;
  }
  get hayVoz(): boolean { return this.soporte && !!this.vN; }
  get ocupadoNarrador(): boolean { return this.hablandoN || this.narraciones.size > 0; }
  fijar(canal: Canal, vol: number, mute: boolean): void { this.vol[canal] = Math.max(0, Math.min(1, vol)); this.mute[canal] = mute; if (this.actual?.canal === canal && (mute || vol <= 0.01)) { try { speechSynthesis.cancel(); } catch { /* */ } } }

  /**
   * Desbloqueo del síntesis DEBE llamarse dentro de un gesto del usuario (clic en «Jugar»/«Continuar»):
   * limpia colas atascadas, pronuncia un utterance mudo y deja el motor en «reproduciendo».
   * Así la primera frase del narrador suena sin pedir una segunda interacción.
   */
  despertar(): void {
    if (!this.soporte) return;
    try {
      if (this.reintentar) return; // hay una frase esperando reintento: no se cancela
      speechSynthesis.cancel();
      if (!this.lista.length) this.cargar();
      const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.rate = 2;
      const v = this.vN ?? this.vA; if (v) u.voice = v; u.lang = v?.lang || 'es-ES';
      speechSynthesis.speak(u);
      speechSynthesis.resume();
    } catch { /* el juego sigue con subtítulos */ }
  }

  private pronunciar(frase: string, canal: Canal, tono: Tono): Promise<void> {
    return new Promise((res) => {
      const t = TONOS[tono], voz = canal === 'narrador' ? this.vN : this.vA, est = estimarMs(frase, t.rate);
      let hecho = false; let tm: ReturnType<typeof setTimeout> | undefined; let miReintento: (() => void) | null = null;
      const reg = { canal, fin: () => { /* se asigna abajo */ } };
      const fin = () => {
        if (hecho) return; hecho = true; if (tm) clearTimeout(tm);
        if (this.reintentar === miReintento) { this.reintentar = null; this.reintentarCanal = null; this.bloqueado = false; }
        this.activos.delete(reg); if (this.actual === reg) this.actual = null; res();
      };
      reg.fin = fin; this.activos.add(reg); this.actual = reg;
      const esperarReintento = () => {
        // El navegador pidió un gesto (típico tras recargar o en iOS/Android): la frase queda en pausa hasta el próximo toque/tecla.
        this.bloqueado = true; miReintento = () => {
          // La frase bloqueada se libera y se repite UNA vez; no queda ningún registro huérfano en `activos`.
          this.activos.delete(reg); if (this.actual === reg) this.actual = null;
          const p = this.pronunciar(frase, canal, tono);
          void p.then(() => { this.bloqueado = false; fin(); });
        };
        this.reintentar = miReintento; this.reintentarCanal = canal;
      };
      const audible = this.soporte && !!voz && !this.mute[canal] && this.vol[canal] > 0.01;
      if (audible) {
        try {
          const u = new SpeechSynthesisUtterance(frase); u.voice = voz; u.lang = voz!.lang || 'es-ES'; u.pitch = t.pitch; u.rate = t.rate; u.volume = this.vol[canal];
          u.onend = fin; u.onerror = (ev) => { const n = (ev as SpeechSynthesisErrorEvent).error; if (n === 'not-allowed' || n === 'synthesis-failed' || n === 'synthesis-unavailable') esperarReintento(); else fin(); };
          speechSynthesis.speak(u);
          try { speechSynthesis.resume(); } catch { /* */ }
          tm = setTimeout(() => { if (!hecho) { // el motor nunca respondió (bug conocido de algunos Android): seguir sin bloquear
            try { speechSynthesis.cancel(); } catch { /* */ } fin();
          } }, est * 2.2 + 2000);
        } catch { tm = setTimeout(fin, est); }
      } else tm = setTimeout(fin, est);
    });
  }
  private mostrar(canal: Canal, quien: string, texto: string | null): void { this.subSeq[canal]++; this.onSub(canal, quien, texto); }
  private ocultarTras(canal: Canal, quien: string, ms: number): void { const s = this.subSeq[canal]; setTimeout(() => { if (s === this.subSeq[canal]) this.onSub(canal, quien, null); }, ms); }

  /** Narrador: tiene prioridad, detiene al asistente y NUNCA deja una locución anterior hablando (ni en cola) detrás de la nueva. */
  decirNarrador(texto: string, op: OpcionesDecir = {}): Promise<boolean> {
    // Por defecto una línea nueva sustituye a la anterior: así las cinemáticas y los saltos no acumulan voces superpuestas.
    if (!op.encolar && this.ocupadoNarrador) this.cancelar('narrador');
    const tk = this.epoch.narrador, tono = op.tono ?? 'narrador', quien = op.quien ?? 'Narrador', id = ++this.idN;
    this.ultima.narrador = { texto, op }; this.narraciones.add(id); this.cancelar('asistente');
    const prev = this.colaN;
    const p = (async () => {
      await prev.catch(() => { /* */ });
      let ok = true;
      try {
        if (tk !== this.epoch.narrador) { ok = false; return false; }
        this.hablandoN = true;
        for (const f of frases(texto)) {
          if (tk !== this.epoch.narrador) { ok = false; break; }
          this.mostrar('narrador', quien, f); await this.pronunciar(f, 'narrador', tono);
        }
        if (tk !== this.epoch.narrador) ok = false;
        return ok;
      } finally {
        this.narraciones.delete(id);
        this.hablandoN = this.narraciones.size > 0 && ok;
        if (ok) this.ocultarTras('narrador', quien, 900);
      }
    })();
    this.colaN = p; return p;
  }

  /** Asistente: una sola voz a la vez; no habla si el narrador está activo o pendiente. */
  async decirAsistente(texto: string, op: OpcionesDecir = {}): Promise<boolean> {
    if (this.ocupadoNarrador) return false;
    if (this.hablandoA) { if (!op.forzar) return false; this.cancelar('asistente'); }
    const tk = ++this.epoch.asistente, quien = op.quien ?? 'Asistente'; this.ultima.asistente = { texto, op };
    this.hablandoA = true;
    try {
      for (const f of frases(texto)) {
        if (tk !== this.epoch.asistente || this.ocupadoNarrador) return false;
        this.mostrar('asistente', quien, f); await this.pronunciar(f, 'asistente', op.tono ?? 'asistente');
      }
      if (tk !== this.epoch.asistente) return false;
      this.ocultarTras('asistente', quien, 1600); return true;
    } finally { if (tk === this.epoch.asistente) this.hablandoA = false; }
  }

  repetir(canal: Canal): Promise<boolean> { const u = this.ultima[canal]; if (!u.texto) return Promise.resolve(false); return canal === 'narrador' ? this.decirNarrador(u.texto, u.op) : this.decirAsistente(u.texto, { ...u.op, forzar: true }); }

  /** Cancela narraciones pendientes (cambio de capítulo, omitir escena, abandonar actividad, volver al menú).
   *  Resuelve TODAS las locuciones vivas de los canales afectados: ninguna frase atrasada se cuela tras saltar una escena. */
  cancelar(canal?: Canal): void {
    const cs: Canal[] = canal ? [canal] : ['narrador', 'asistente'];
    for (const c of cs) {
      this.epoch[c]++;
      if (c === 'narrador') { this.narraciones.clear(); this.hablandoN = false; this.colaN = Promise.resolve(); }
      else this.hablandoA = false;
    }
    const vivos = [...this.activos].filter((a) => cs.includes(a.canal));
    if (vivos.length) { try { speechSynthesis.cancel(); } catch { /* navegador sin síntesis */ } vivos.forEach((a) => a.fin()); }
    // Una locución cancelada NUNCA se reintenta en el próximo toque/tecla (evita voces después de «Saltar cinemática»).
    if (this.reintentar && this.reintentarCanal && cs.includes(this.reintentarCanal)) { this.reintentar = null; this.reintentarCanal = null; this.bloqueado = false; }
    for (const c of cs) { this.subSeq[c]++; this.onSub(c, '', null); }
  }
  detener(): void { this.cancelar(); }
  pausar(v: boolean): void { if (!this.soporte) return; try { if (v) { if (document.hidden) speechSynthesis.pause(); } else speechSynthesis.resume(); } catch { /* */ } }
  probar(canal: Canal): Promise<boolean> {
    return canal === 'narrador'
      ? this.decirNarrador('Esto es una prueba de la voz del narrador. Los archivos del CES-07 guardan más de lo que parece.', { quien: 'Narrador (prueba)', interrumpir: true })
      : this.decirAsistente('Esto es una prueba de la voz del asistente. Sigue la ruta iluminada hasta el objetivo.', { quien: 'Asistente (prueba)', forzar: true });
  }
}
