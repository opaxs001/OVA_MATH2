/**
 * Escenas cinematográficas del CES-07 (guion: Documentacion/01_Guion_Narrativo.md). Cada plano combina cámara, acción en el mundo
 * 3D y voz. `texto` es a la vez el subtítulo y lo que se narra; la duración efectiva del plano se ajusta a la voz (ritmo ≈ 1.0).
 * Pausas cortas y planos breves: la historia avanza con ritmo de aventura (el botón «Saltar cinemática» sigue disponible).
 * El giro final (la identidad del protagonista) solo se revela en «revelacion».
 */
export type V3 = [number, number, number];
export type VozEscena = 'narrador' | 'nodo' | 'sistema' | 'grabacion' | 'mudo';
export interface Plano3 {
  dur: number; from: V3; to: V3; look: V3; look2?: V3; texto?: string; quien?: string; voz?: VozEscena; titulo?: string; accion?: string; negro?: [number, number];
  /** Tipo de plano (lenguaje cinematográfico): general · medio · primer · detalle · cenital · seguimiento · picado · contrapicado. */
  plano?: 'general' | 'medio' | 'primer' | 'detalle' | 'cenital' | 'seguimiento' | 'picado' | 'contrapicado';
  /** Variación de campo de visión durante el plano (zoom óptico). */
  fov?: [number, number];
  /** Silencio narrativo (s) antes de que empiece la voz: deja respirar la imagen. */
  pausa?: number;
  /** Rótulo en la parte baja de la pantalla (lugar / objeto enfocado). */
  rotulo?: string;
  /** Animación del protagonista durante el plano. */
  anim?: string;
  /** Efecto sonoro al comenzar el plano. */
  sfx?: 'puerta' | 'notificar' | 'mal' | 'ok' | 'paso' | 'maq' | 'latido';
  /** Pieza musical/ambiental que empieza con el plano. */
  musica?: 'misterio' | 'esperanza' | 'tension' | 'revelacion' | 'calma' | 'activacion';
  /** Intensidad de la iluminación del complejo (0–1) a la que se llega durante el plano. */
  luz?: number;
  /** Temblor leve de cámara (amplitud en metros). */
  sacudida?: number;
}
const N = 'Narrador', S = 'Sistema', D = 'NODO-7', G = 'Grabación · su propia voz';

export const ESCENAS: Record<string, Plano3[]> = {
  /* Introducción y llegada al CES-07 */
  intro: [
    { dur: 4, from: [0, 3.2, 48], to: [0, 3.4, 44.5], look: [0, 4, 24], texto: 'SEÑAL RECIBIDA\nCES-07 · CENTRO EXPERIMENTAL SINÚ\nESTADO DEL ARCHIVO: SUSPENDIDO', quien: S, voz: 'sistema', negro: [1, 0], plano: 'general', musica: 'misterio', fov: [62, 56] },
    { dur: 6, from: [-34, 22, 74], to: [-10, 11, 55], look: [0, 4, 24], look2: [0, 5, 20], texto: 'Hay lugares que no se abandonan: se detienen. El Centro Experimental Sinú lleva años en silencio.', quien: N, voz: 'narrador', plano: 'cenital', pausa: 0.3, rotulo: 'CES-07 · Acceso exterior', fov: [64, 58] },
    { dur: 5, from: [-9, 5, 50], to: [6, 3.2, 41], look: [0, 3, 24], texto: 'Esta noche, una señal atraviesa la lluvia y llega a una credencial que todavía pertenece a uno de sus investigadores.', quien: N, voz: 'narrador', plano: 'medio', sacudida: 0.01 },
    { dur: 5, from: [0.7, 1.7, 35], to: [0.6, 1.68, 28], look: [0, 1.55, 37], look2: [0, 1.55, 30], texto: 'Usted no recuerda con claridad su última visita. Pero el edificio, de alguna manera, parece recordarle a usted.', quien: N, voz: 'narrador', accion: 'prota_camina', plano: 'seguimiento', fov: [52, 46] },
    // primer plano de la credencial: el dispositivo reacciona al acercarse al portón (enfoque sobre un objeto importante)
    { dur: 4.5, from: [0.85, 1.5, 27.6], to: [0.3, 1.4, 28.2], look: [0.04, 1.3, 29.4], texto: 'Credencial de investigación: dañada.\nAcceso: reconocido.', quien: S, voz: 'sistema', accion: 'prota_credencial', plano: 'detalle', fov: [42, 34], pausa: 0.4, sfx: 'notificar', rotulo: 'Credencial CES-07 · ID parcialmente ilegible', musica: 'tension' },
    // pausa narrativa: el portón libera sus cerrojos antes de abrirse
    { dur: 2.5, from: [0, 0.7, 26.2], to: [0, 1.1, 25.2], look: [0, 3.2, 20], texto: '[ Los cerrojos del portón se liberan, uno a uno. ]', quien: 'Ambiente', voz: 'mudo', plano: 'contrapicado', sfx: 'maq', sacudida: 0.015 },
    { dur: 5, from: [0, 1.8, 27.5], to: [0, 2.6, 16], look: [0, 3, 10], look2: [0, 6, -5], texto: 'Portón desbloqueado. Bienvenido, investigador.', quien: S, voz: 'sistema', accion: 'abrir_porton', plano: 'seguimiento', fov: [60, 70], musica: 'esperanza', sfx: 'puerta', rotulo: 'Vestíbulo de acceso', sacudida: 0.006 },
  ],

  /* Primera entrada al atrio: magnitud de la instalación, niveles y montaña rusa suspendida */
  nodo: [
    { dur: 6, from: [0, 2.4, 14.5], to: [0, 3.4, 9], look: [0, 6, -5], look2: [0, 7, -9], texto: 'El atrio central. Tres niveles de acero y cristal rodean un vacío que alguna vez estuvo lleno de movimiento.', quien: N, voz: 'narrador', plano: 'general', musica: 'calma', rotulo: 'A-00 · Atrio central', fov: [66, 58] },
    { dur: 6, from: [-13, 1.5, 9], to: [-13, 10, 5], look: [0, 3, -4], look2: [0, 9, -6], texto: 'Bajo sus pies, el archivo y el sector técnico. A nivel de calle, el laboratorio y el hangar. Arriba, la galería del núcleo.', quien: N, voz: 'narrador' },
    { dur: 7.5, from: [11, 9.5, 10.5], to: [-11, 9, -7], look: [0, 7.5, 0], look2: [0, 7, -9], texto: 'Y suspendido en el aire, un riel de acero: un circuito construido para convertir datos en movimiento.', quien: N, voz: 'narrador', plano: 'general', rotulo: 'Circuito experimental · suspendido', fov: [58, 70], luz: 0.55 },
    { dur: 4.5, from: [0.9, 1.75, 5.6], to: [0.5, 1.68, 6.4], look: [0, 1.6, 7.5], texto: 'Algo despierta cuando usted cruza el umbral.', quien: N, voz: 'narrador', accion: 'nodo_activa', plano: 'medio', pausa: 0.4, sfx: 'latido', musica: 'misterio', luz: 0.42, fov: [50, 44] },
    { dur: 4, from: [0, 2.6, 9.5], to: [1.5, 2.2, 5.8], look: [3, 1.4, 1.4], texto: 'Identificación detectada. Perfil: INVESTIGADOR.', quien: D, voz: 'nodo', accion: 'nodo_escaneo', plano: 'primer', sfx: 'notificar', rotulo: 'NODO-7 · asistente de archivo', fov: [44, 36] },
    { dur: 5.5, from: [-2, 2.4, 3], to: [1.2, 3.2, 2], look: [0, 5.5, -5], look2: [0, 7.2, -5], texto: 'Historial incompleto. Siete registros ausentes. No puedo recuperarlos sin usted.', quien: D, voz: 'nodo', plano: 'picado', rotulo: 'Tablero de registros · 0 / 7' },
    { dur: 5, from: [0, 1.8, -0.5], to: [-2.5, 3.6, 1], look: [6, 7, 2], look2: [-8, 7, 4], texto: 'El circuito sigue suspendido, como si esperara una última comprobación.', quien: D, voz: 'nodo', plano: 'general', luz: 0.55 },
    // revelación progresiva del primer objetivo: la cámara se detiene en la consola con un halo
    { dur: 4, from: [-1.6, 1.8, 3.6], to: [-0.6, 1.5, 2.1], look: [0, 1.15, -0.1], texto: 'Consola central. El sistema aún reconoce su credencial.', quien: D, voz: 'nodo', plano: 'detalle', fov: [48, 36], rotulo: 'Consola central · primer objetivo', sfx: 'ok', musica: 'esperanza' },
  ],

  /* Antes de usar el carrito por primera vez: circuito, plataforma y relación con los registros */
  circuito: [
    { dur: 6, from: [24, 7, 9], to: [31, 8, 5], look: [40, 4, 0], texto: 'El hangar experimental. Aquí el circuito deja de ser una idea y se convierte en acero.', quien: N, voz: 'narrador', accion: 'hangar_prep', plano: 'general', musica: 'calma', rotulo: 'Hangar experimental', pausa: 0.3, sfx: 'maq', fov: [64, 56] },
    { dur: 5.5, from: [35.5, 5, 4.5], to: [37.8, 4.2, 2.6], look: [40.4, 3.7, 0.2], texto: 'La plataforma de salida. El carrito espera, inmóvil, el primer impulso.', quien: N, voz: 'narrador', accion: 'carrito_prep', plano: 'detalle', rotulo: 'Plataforma de salida', fov: [50, 38], sfx: 'puerta' },
    { dur: 7, from: [41, 5.5, -3], to: [34, 8.5, -6], look: [30, 7, -4], look2: [8, 7, -4], texto: 'Desde aquí el riel cruza el aire hasta el atrio. Su altura en cada punto no es un adorno: es el nivel registrado ese día.', quien: N, voz: 'narrador', plano: 'general', rotulo: 'El riel: nivel registrado = altura', fov: [56, 72] },
    { dur: 6, from: [36.5, 5, 4.5], to: [38, 4.6, 3.6], look: [38.2, 4.1, 2.1], texto: 'Siete registros, siete alturas. Entre ellos, el riel solo estima. Aprenda a distinguir lo medido de lo supuesto.', quien: N, voz: 'narrador', accion: 'hangar_registros', plano: 'primer', pausa: 0.4, rotulo: 'Siete registros · siete alturas', musica: 'activacion', fov: [46, 38] },
  ],

  /* Transiciones entre capítulos (pantalla negra con título + narración breve) */
  cap1: [{ dur: 4.5, from: [0, 3, 10], to: [0, 3, 10], look: [0, 3, 0], negro: [1, 1], texto: 'CAPÍTULO 1 · LOS ARCHIVOS PERDIDOS\nCOMPLETADO', quien: N, voz: 'narrador', accion: '' }],
  cap2: [{ dur: 4.5, from: [0, 3, 10], to: [0, 3, 10], look: [0, 3, 0], negro: [1, 1], texto: 'CAPÍTULO 2 · LABORATORIO DE CALIBRACIÓN\nCOMPLETADO', quien: N, voz: 'narrador' }],
  cap3: [{ dur: 4.5, from: [0, 3, 10], to: [0, 3, 10], look: [0, 3, 0], negro: [1, 1], texto: 'CAPÍTULO 3 · CÁMARA HIDRÁULICA\nCOMPLETADO', quien: N, voz: 'narrador' }],
  cap4: [{ dur: 4.5, from: [0, 3, 10], to: [0, 3, 10], look: [0, 3, 0], negro: [1, 1], texto: 'CAPÍTULO 4 · MANTENIMIENTO\nCOMPLETADO', quien: N, voz: 'narrador' }],
  cap5: [{ dur: 4.5, from: [0, 3, 10], to: [0, 3, 10], look: [0, 3, 0], negro: [1, 1], texto: 'CAPÍTULO 5 · CIRCUITO EXPERIMENTAL\nCOMPLETADO', quien: N, voz: 'narrador' }],

  /* Activación del circuito (tras el mantenimiento) */
  hangar: [
    { dur: 6, from: [20, 3.5, 7.5], to: [30, 6, 3], look: [30, 3, -2], look2: [38, 3.5, 0], texto: 'La alimentación regresa. En el hangar, las luces se encienden una a una y la maquinaria despierta tras años de silencio.', quien: N, voz: 'narrador', accion: 'luces_hangar', plano: 'general', musica: 'activacion', luz: 0.95, sfx: 'maq', rotulo: 'Hangar · alimentación restablecida' },
    { dur: 5, from: [34, 6, 6], to: [38, 4.5, 4], look: [40.5, 3.6, 0], texto: 'Circuito experimental disponible. Los sensores vuelven a encenderse.', quien: D, voz: 'nodo', accion: 'hangar_prep', plano: 'medio', pausa: 0.3, sfx: 'notificar', rotulo: 'Circuito experimental · disponible' },
  ],

  /* Revelación de la identidad (cinemática especialmente cuidada) */
  revelacion: [
    { dur: 5.5, from: [0, 6.6, -13], to: [0, 6.3, -17], look: [0, 6, -20], texto: 'En el corazón del núcleo, un historial restringido espera desde hace años.', quien: N, voz: 'narrador', accion: 'historial_abre', plano: 'general', musica: 'tension', luz: 0.5, sfx: 'puerta', rotulo: 'Núcleo de control · historial restringido', pausa: 0.3, fov: [60, 52] },
    { dur: 4.5, from: [2.2, 6.2, -17.5], to: [-1.5, 6.4, -18], look: [0, 6.1, -20], texto: 'Historial de cierre desbloqueado. Reproduciendo grabación.', quien: D, voz: 'nodo', plano: 'medio', sfx: 'notificar', luz: 0.32 },
    { dur: 6.5, from: [-1.5, 6.4, -18], to: [1.2, 6.9, -17], look: [0, 7, -26.7], texto: '«Si este registro ha sido recuperado, significa que alguien logró reconstruir la serie original y verificar el circuito.»', quien: G, voz: 'grabacion', plano: 'primer', musica: 'revelacion', luz: 0.3, fov: [48, 40], pausa: 0.4 },
    { dur: 7.5, from: [0, 6.3, -18.6], to: [-0.8, 6.5, -18], look: [0, 7, -26.7], texto: '«La representación anterior alteraba la percepción de los datos: la escala vertical cambiaba entre segmentos y el suavizado del recorrido no conservaba correctamente algunos valores.»', quien: G, voz: 'grabacion' },
    { dur: 6, from: [0, 6.6, -16.5], to: [0, 6.3, -18.6], look: [0, 6.1, -21.2], texto: 'ORDEN DE SUSPENSIÓN · CES-07\nAutoriza: investigador responsable de validación\nCredencial: ID-0417', quien: 'Registro oficial', voz: 'sistema', accion: 'mostrar_orden', plano: 'detalle', fov: [44, 34], sfx: 'mal', luz: 0.25, sacudida: 0.012, rotulo: 'Orden de suspensión SUSP-07' },
    { dur: 8, from: [0, 6.3, -18.6], to: [0.6, 6.2, -19.2], look: [0, 6.1, -21.2], texto: '«No podía permitir que el sistema siguiera funcionando mientras existieran diferencias entre los registros y su representación. Decidí detenerlo y conservar los datos originales.»', quien: G, voz: 'grabacion' },
    { dur: 5, from: [0, 6.6, -16.5], to: [0, 6.3, -18.6], look: [0, 6.1, -21.2], texto: 'Y entonces la voz que escucha deja de pertenecerle a un desconocido.', quien: N, voz: 'narrador', accion: 'prota_cara', plano: 'primer', pausa: 0.6, fov: [52, 36], luz: 0.3, sfx: 'latido' },
    { dur: 4, from: [0, 6.2, -14.5], to: [0, 6.3, -15.5], look: [0, 5.6, -20], texto: 'Usted ordenó el cierre.', quien: N, voz: 'narrador', plano: 'primer', pausa: 0.5, fov: [38, 34], sfx: 'latido' },
    { dur: 5.5, from: [0, 6.3, -15.5], to: [0, 6.8, -16.5], look: [0, 6.2, -20.5], texto: 'HISTORIAL RECUPERADO.\nRESPONSABLE IDENTIFICADO: USTED.', quien: D, voz: 'nodo', accion: 'responsable', plano: 'contrapicado', luz: 0.7, sfx: 'maq', fov: [50, 62] },
  ],

  /* Epílogo */
  epilogo: [
    { dur: 5.5, from: [0, 6.4, -15], to: [0, 6.6, -17], look: [0, 6.5, -23], texto: 'Modo seguro activado. Restableciendo sistemas del complejo.', quien: D, voz: 'nodo', accion: 'luces_progresivas', plano: 'general', musica: 'esperanza', luz: 1, rotulo: 'Modo seguro · sistemas restablecidos', sfx: 'maq' },
    { dur: 7.5, from: [0, 6.6, -17], to: [-0.5, 7.2, -14], look: [0, 7, -26.7], texto: '«Los datos no cuentan necesariamente la historia que queremos ver. Debemos aprender a interpretarlos correctamente.»', quien: 'Su registro personal', voz: 'grabacion' },
    { dur: 6, from: [-1.5, 5.8, -17.6], to: [-1, 6, -16.9], look: [0, 6.05, -16.1], texto: 'Descubrir la verdad no cierra la historia: se la devuelve a quien sabe leerla.', quien: N, voz: 'narrador' },
    { dur: 6.5, from: [-2, 6.9, -14], to: [-1, 7.6, -12.3], look: [7.7, 7, -19], texto: 'SESIÓN 08\nESTADO: SIN CLASIFICAR', quien: 'Archivo no incluido en los registros recuperados', voz: 'sistema', accion: 'sesion08', plano: 'detalle', pausa: 0.4, sfx: 'notificar', musica: 'misterio', rotulo: 'Sesión 08 · sin clasificar', fov: [58, 42] },
    { dur: 5, from: [-1, 7.6, -12.3], to: [0, 9, -8], look: [7.7, 7, -19], look2: [0, 8, -26], texto: 'Pero en los archivos del CES-07 siempre queda una sesión más por abrir.', quien: N, voz: 'narrador' },
  ],
};

/** Nombres legibles para el selector de cinemáticas del modo de pruebas. */
export const NOMBRES_ESCENA: Record<string, string> = {
  intro: 'Introducción y llegada al CES-07', nodo: 'Primera entrada al atrio', circuito: 'Presentación del circuito (antes del carrito)',
  cap1: 'Transición · Capítulo 1', cap2: 'Transición · Capítulo 2', cap3: 'Transición · Capítulo 3', cap4: 'Transición · Capítulo 4', cap5: 'Transición · Capítulo 5',
  hangar: 'Activación del circuito', revelacion: 'Revelación', epilogo: 'Epílogo',
};
