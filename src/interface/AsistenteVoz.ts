import type { Estado } from '../core/Estado';
import type { Plano } from '../world/Plano';
import type { LineaGuia } from '../world/LineaGuia';
import type { Voces } from '../engine/Voces';
import { objetivoActual } from '../narrative/Historia';

/**
 * Asistente de voz contextual (independiente del narrador y de NODO-7). Dice QUÉ hacer, A DÓNDE ir, con QUÉ objeto interactuar,
 * cómo usar un mecanismo nuevo, cuándo se desbloquea una zona y cómo continuar. Las indicaciones espaciales usan la posición y la
 * orientación REALES de la cámara y el siguiente punto de la ruta (no la línea recta a través de las paredes).
 * No resuelve las actividades matemáticas: solo orienta. Evita repetir instrucciones y hace recordatorios espaciados.
 */
export interface PoseVoz { x: number; y: number; z: number; camYaw: number }
export interface CtxVoz { modo: string; zonaId: string | null; pos: PoseVoz; guia: LineaGuia }

const COMO_USAR: Record<string, string> = {
  diag: 'El diagnóstico es tu punto de partida: no ofrece pistas, responde con calma.',
  ar_org: 'Toca una tarjeta y luego su posición: cada acierto restaura un espacio del tablero. Mover tarjetas no cuenta como error.',
  ar_cmp: 'Práctica opcional: compara cada valor de la tabla con su punto en la gráfica antigua.',
  ar_est: 'Práctica opcional: mueve la sonda por la gráfica y observa cuándo coincide con un registro medido.',
  lab_mesa: 'Arrastra cada punto hasta la altura de su registro: el brazo robótico lo marcará en el tablero. Afinar con los botones más y menos.',
  lab_extra: 'Práctica opcional: elige la escala y compara tu gráfica con la antigua.',
  hid_1: 'Mueve las válvulas de los depósitos: la gráfica y los tanques responden al instante. La lista de condiciones muestra lo que falta.',
  hid_2: 'Práctica opcional: iguala dos depósitos vecinos y observa el tramo horizontal.', hid_3: 'Práctica opcional: deja el primer y el último depósito con el mismo valor.',
  mt_mod: 'Coloca los módulos de variación en el orden de la serie: el mecanismo responde mientras trabajas. Al final calibra el medidor.',
  mt_clas: 'Práctica opcional: clasifica cada intervalo como aumento, disminución o sin cambio.',
  rec_guiado: 'Sube al carrito desde la plataforma de salida. Durante el recorrido puedes pausar, cambiar de cámara y responder a los avisos del riel.',
  rec_refl: 'Práctica opcional: piensa en lo que viste en los tramos que suben y bajan.',
  nuc_val: 'Compara las dos restauraciones con la tabla, marca los puntos desplazados y evalúa la afirmación del historial con evidencias.',
  nuc_practica: 'Práctica opcional: extremos, tasa media y conclusión escrita para tu docente.',
  nuc_final: 'Es la verificación final: sin pistas, pero la bitácora sigue disponible.',
  historial: 'El historial restringido está en el pedestal central del núcleo.',
};
const ZONA_TIP: Record<string, string> = {
  atrio: 'Atrio central. Desde aquí se llega a todas las áreas. El tablero muestra los registros recuperados.',
  archivo: 'Archivo subterráneo. Las terminales están en la pared norte; los indicadores superiores se encienden con cada registro recuperado.',
  laboratorio: 'Laboratorio de calibración. La mesa de trazado está en el centro; el tablero tridimensional reflejará los puntos que coloques.',
  camara: 'Cámara hidráulica. La consola controla los depósitos: cada cambio de nivel se verá en el agua y en la gráfica.',
  mantenimiento: 'Zona de mantenimiento. El panel eléctrico responde a tu progreso con interruptores, pistones y engranajes.',
  hangar: 'Hangar experimental. El carrito espera en la plataforma de salida; los sensores muestran la altura de cada registro.',
  nucleo: 'Núcleo de control. El holograma central se ilumina con los registros que has recuperado.',
};
const DESBLOQUEO: Record<number, string> = {
  1: 'Los siete registros están organizados. Sube al atrio: se ha desbloqueado el laboratorio de calibración.',
  2: 'Gráfica reconstruida. Se ha desbloqueado la cámara hidráulica: sigue el pasillo técnico.',
  3: 'Tendencias producidas. Se ha desbloqueado la zona de mantenimiento, al fondo de la cámara hidráulica.',
  4: 'Alimentación restaurada. Se han desbloqueado el hangar y el acceso industrial: el circuito ya puede usarse.',
  5: 'Recorrido completado. Se ha desbloqueado el núcleo de control, en la galería superior del atrio.',
  6: 'Verificación completada. El historial restringido ya está disponible en el núcleo.',
};
const mdl = (d: number) => (d < 10 ? Math.max(1, Math.round(d)) : Math.round(d / 5) * 5);

/** Dirección de un punto respecto a la cámara (frente, derecha, izquierda o detrás). */
export function direccionRelativa(pos: { x: number; z: number }, camYaw: number, obj: { x: number; z: number }): string {
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
  const dx = obj.x - pos.x, dz = obj.z - pos.z, l = Math.hypot(dx, dz) || 1;
  const a = Math.atan2((rx * dx + rz * dz) / l, (fx * dx + fz * dz) / l); // 0 = frente, + = derecha
  if (Math.abs(a) < 0.6) return 'frente a ti'; if (a >= 0.6 && a <= 2.3) return 'a tu derecha'; if (a <= -0.6 && a >= -2.3) return 'a tu izquierda'; return 'detrás de ti';
}

export class AsistenteVoz {
  private t = 0; private tUlt = -99; private tProg = 0; private recordados = 0; private ultClave = ''; private mejor = 1e9; private tObjetivo = -1;
  private dichos = new Map<string, number>(); private zonasVistas = new Set<string>(); private ultima = '';
  private intro = new Set<string>(); private pendiente: ReturnType<typeof setTimeout> | null = null; private generacion = 0;
  private ultimaEscrita = ''; private tEscrita = -99;

  constructor(private estado: Estado, private plano: Plano, private voces: Voces, private mostrar: (t: string) => void) {}
  private get aj() { return this.estado.p.ajustes; }
  reiniciar(): void { if (this.pendiente) { clearTimeout(this.pendiente); this.pendiente = null; } this.generacion++; this.dichos.clear(); this.zonasVistas.clear(); this.intro.clear(); this.ultClave = ''; this.recordados = 0; this.mejor = 1e9; this.tUlt = -99; this.tEscrita = -99; this.ultimaEscrita = ''; this.tProg = this.t; this.tObjetivo = -1; }

  private nombreZona(id: string): string { return this.plano.zonas.find((z) => z.id === id)?.nombre ?? id; }

  /** Instrucción actual, calculada con la posición y la orientación reales. */
  texto(c: CtxVoz): string {
    const e = this.estado; if (e.flag('epilogo')) return 'Has completado la investigación. Explora libremente o revisa tu informe en el menú de pausa.';
    const o = objetivoActual(e), it = this.plano.interactivos.find((i) => i.id === o.objetivoId), nombre = it?.nombre ?? 'el objetivo';
    const p = c.pos, g = c.guia, dist = it ? Math.hypot(it.x - p.x, it.z - p.z) : 99, dy = it ? it.y - p.y : 0;
    if (it && dist < it.r && Math.abs(dy) < 2.4) return `Estás junto a ${nombre}. Pulsa Interactuar. ${COMO_USAR[o.clave] ?? ''}`.trim();
    const guiaOn = this.aj.guiaNavegacion;
    const destino = this.nombreZona(o.zona);
    if (!guiaOn) return `Dirígete a ${destino}. La línea guía está desactivada: puedes activarla en Configuración o consultar el mapa con la tecla M.`;
    if (g.bloqueada) return `Ahora mismo no encuentro una ruta abierta hacia ${destino}. Consulta el mapa con la tecla M o la bitácora.`;
    // La dirección se calcula sobre el SIGUIENTE punto de la ruta transitable, nunca con la línea recta hacia el objeto
    // (que atravesaría paredes o puertas bloqueadas). Si aún no hay ruta calculada, se da una indicación sin dirección.
    const sig = g.puntoAdelante();
    const ind = g.indicacion === 'ascensor' ? ' Toma el ascensor panorámico del atrio.' : g.indicacion === 'escalera-sube' ? ' Sube por la escalera.' : g.indicacion === 'escalera-baja' ? ' Baja por la escalera.' : '';
    if (c.zonaId === o.zona && it && sig && !g.llegado) {
      const dir = direccionRelativa(p, p.camYaw, sig);
      const nivel = Math.abs(dy) > 1.8 ? (dy > 0 ? ' Debes subir de nivel.' : ' Debes bajar de nivel.') : '';
      return `${nombre} está a unos ${mdl(dist)} metros. La ruta continúa ${dir}.${nivel}${ind}`.trim();
    }
    const dir = sig ? ` La ruta continúa ${direccionRelativa(p, p.camYaw, sig)}.` : '';
    return `Sigue la ruta iluminada hasta ${destino}, donde está ${nombre}.${ind}${dir}`;
  }

  /** ¿Este mensaje acaba de decirse? Controla la voz y, por separado, la alternativa escrita (nada de avisos repetitivos). */
  private reciente(texto: string, forzar: boolean): boolean {
    if (!this.aj.vozAsistente) {
      if (forzar) return texto === this.ultimaEscrita && this.t - this.tEscrita < 8;
      return this.t - this.tEscrita < 12 || (texto === this.ultimaEscrita && this.t - this.tEscrita < 90);
    }
    if (texto === this.ultima && this.t - this.tUlt < 8) return true; // ni un aviso forzado se repite dos veces seguido
    if (forzar) return false;
    if (this.t - this.tUlt < 12) return true;
    const prev = this.dichos.get(texto); return prev !== undefined && this.t - prev < 90;
  }
  private decir(texto: string, forzar = false): boolean {
    if (!texto || this.reciente(texto, forzar)) return false;
    if (!this.aj.vozAsistente) { this.tEscrita = this.t; this.ultimaEscrita = texto; this.mostrar(texto); return false; } // alternativa escrita, sin locución
    this.tUlt = this.t; this.dichos.set(texto, this.t); this.ultima = texto;
    void this.voces.decirAsistente(texto, { forzar }); return true;
  }
  /** Botón «¿Qué debo hacer?»: repite (recalculada) la indicación actual; siempre muestra el texto, aunque la voz esté desactivada. */
  repetir(c: CtxVoz): void {
    const t = this.texto(c); this.ultima = t; this.tProg = this.t;
    if (this.aj.vozAsistente && !this.voces.ocupadoNarrador) { this.tUlt = this.t; void this.voces.decirAsistente(t, { forzar: true }); } else this.mostrar(t);
  }
  get ultimaIndicacion(): string { return this.ultima; }

  /** Cuándo se completó una actividad: cómo continuar o qué se desbloqueó. */
  alCompletarActividad(capNuevo: number | null, c: () => CtxVoz): void {
    this.tProg = this.t; this.recordados = 0; this.mejor = 1e9;
    if (this.pendiente) clearTimeout(this.pendiente);
    const gen = this.generacion; // un salto de capítulo o un reinicio descarta el mensaje atrasado
    this.pendiente = setTimeout(() => {
      this.pendiente = null;
      if (gen !== this.generacion || this.voces.ocupadoNarrador) return;
      if (capNuevo && DESBLOQUEO[capNuevo]) { this.decir(DESBLOQUEO[capNuevo]!, true); return; }
      const o = objetivoActual(this.estado), cx = c(), sigue = o.zona === cx.zonaId;
      this.decir(sigue ? `Bien hecho. Ahora, ${o.texto.charAt(0).toLowerCase()}${o.texto.slice(1)}` : `Actividad completada. Siguiente: ${o.texto.charAt(0).toLowerCase()}${o.texto.slice(1)}`, true);
    }, 900);
  }
  alDesbloquear(texto: string): void { if (this.pendiente) { clearTimeout(this.pendiente); this.pendiente = null; } this.generacion++; this.decir(texto, true); }
  alEntrarZona(id: string): void {
    if (this.zonasVistas.has(id)) return; this.zonasVistas.add(id);
    const tip = ZONA_TIP[id]; if (tip && this.t > 4) this.decir(tip);
  }

  actualizar(dt: number, c: CtxVoz): void {
    this.t += dt;
    if (c.modo !== 'explorar') { this.tProg = this.t; return; }
    const o = objetivoActual(this.estado);
    if (o.clave !== this.ultClave) { // el objetivo cambió: indicación nueva (y cómo usar el mecanismo la primera vez)
      this.ultClave = o.clave; this.tProg = this.t; this.recordados = 0; this.mejor = 1e9; this.tObjetivo = this.t;
    }
    // indicación inicial del objetivo (1,8 s después de cambiar, sin pisar mensajes recientes)
    if (this.tObjetivo >= 0 && this.t - this.tObjetivo > 1.8 && this.t - this.tUlt > 8) {
      this.tObjetivo = -1; const t = this.texto(c); this.decir(t);
    }
    // cómo usar un mecanismo nuevo: al llegar a él por primera vez
    const it = this.plano.interactivos.find((i) => i.id === o.objetivoId);
    if (it && Math.hypot(it.x - c.pos.x, it.z - c.pos.z) < it.r + 1 && !this.intro.has(o.clave) && COMO_USAR[o.clave]) { this.intro.add(o.clave); this.decir(`Has llegado a ${it.nombre}. ${COMO_USAR[o.clave]}`); }
    // progreso = acercarse al objetivo (ruta restante si hay guía; distancia directa si no)
    const d = c.guia.restante > 0 ? c.guia.restante : (it ? Math.hypot(it.x - c.pos.x, it.z - c.pos.z) : 0);
    if (d < this.mejor - 3) { this.mejor = d; this.tProg = this.t; }
    // recordatorios espaciados: máximo 3 por objetivo, cada vez más tarde
    if (this.aj.recordatorios && this.recordados < 3 && this.t - this.tProg > 50 + 30 * this.recordados) {
      this.recordados++; this.tProg = this.t;
      const base = this.texto(c);
      this.decir(this.recordados === 3 ? 'Si necesitas ayuda, abre la bitácora, el mapa con la tecla M, o pulsa el botón «¿Qué debo hacer?».' : base, false);
    }
  }
}
