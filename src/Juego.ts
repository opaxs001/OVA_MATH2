import * as THREE from 'three';
import { Estado } from './core/Estado';
import { SaveStore, browserStorage } from './storage/SaveStore';
import { AudioFx } from './engine/AudioFx';
import { Input } from './characters/Input';
import { Protagonista } from './characters/Protagonista';
import { Nodo7 } from './characters/Nodo7';
import { generarPlano, zonaDe, type Interactivo, type Plano } from './world/Plano';
import { Colisiones } from './world/Colisiones';
import { Mundo, type EstadoBaliza } from './world/Mundo';
import { crearRiel } from './coaster/Circuito';
import { ControlCarrito, type ModoCarrito } from './coaster/Control';
import { CarritoMesh } from './coaster/CarritoMesh';
import { RielMesh } from './coaster/RielMesh';
import { DATASET_DISENO } from './coaster/Dataset';
import { formatear } from './pedagogy/MathEngine';
import { Bitacora } from './journal/Bitacora';
import { UI, type AccionesUI } from './interface/UI';
import type { Hub2D } from './interface/Hub2D';
import { Navegador } from './world/Navegador';
import { LineaGuia } from './world/LineaGuia';
import { svgGrafica } from './interface/Graficas';
import { h } from './interface/Dom';
import { abrirAsistente, type CtxAsistente } from './interface/Asistente';
import * as A from './interface/Actividades';
import { Voces, estimarMs } from './engine/Voces';
import { PERFILES, resolverGrafico, grafico } from './engine/Perfiles';
import { Bus } from './core/Bus';
import { Maquinaria } from './world/Maquinaria';
import { AsistenteVoz, type CtxVoz } from './interface/AsistenteVoz';
import { PRUEBAS, prepararPrueba, prepararActividad, completarCapituloActual, saltarActividad, completarCapitulo } from './engine/Pruebas';
import type { AccPruebas } from './interface/PanelPruebas';
import type { Controles } from './interface/Controles';
import { NOMBRES_ESCENA } from './narrative/Escenas';
import { AYUDA_NODO, ESCENAS, PUERTAS, PUERTA_DE, objetivoActual, type Plano3 } from './narrative/Historia';

type Modo = 'carga' | 'menu' | 'cine' | 'explorar' | 'panel' | 'recorrido';
const v3 = (a: [number, number, number]) => new THREE.Vector3(a[0], a[1], a[2]);
const ss = (t: number) => t * t * (3 - 2 * t);

/** Narración breve al descubrir documentos importantes (sin adelantar el giro final). */
const NARRA_DOC: Record<string, string> = {
  vest_credencial: 'Su credencial, dañada pero reconocida. El portón no le trató como a un visitante.',
  ar_doc1: 'Un memorando de cierre, sellado con una advertencia: no reactivar el circuito sin comprobar la escala. Alguien sabía que algo estaba mal.',
  lb_doc2: 'La voz de la doctora Salcedo. Alguien intentó advertirlos; alguien más decidió detenerlo todo.',
  mt_doc: 'Un corte manual de energía, firmado con una credencial de nivel tres. Un número que ya ha visto antes.',
  hg_nota: 'Una nota manuscrita. La letra le resulta familiar… demasiado familiar.',
  llegada: 'El registro de cierre. La credencial coincide con la de quien lo lee. Solo falta una pieza: el historial del núcleo.',
};
export interface Shell { estado: Estado; ui: UI; audio: AudioFx; plano: Plano; hub: Hub2D; voces: Voces; controles?: Controles; delegar: (a: AccionesUI) => void }

export class Juego {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 420);
  readonly estado: Estado; readonly audio: AudioFx; readonly input: Input; readonly ui: UI; readonly bit: Bitacora;
  readonly plano: Plano; readonly col: Colisiones; readonly mundo: Mundo;
  readonly riel = crearRiel(); readonly control: ControlCarrito; readonly carrito = new CarritoMesh();
  readonly prota = new Protagonista(); readonly nodo = new Nodo7();
  private modo: Modo = 'carga';
  private pos = { x: 0, y: 0, z: 50 }; private yaw = Math.PI; private camYaw = 0; private camPitch = 0.28; private vy = 0; private suelo = true; private tAire = 0; private aterrizando = 0;
  private t = 0; private zonaId: string | null = null; private tZona = 0; private tPos = 0; private tBal = 0; private tPaso = 0;
  private cine: { shots: Plano3[]; i: number; t: number; t0: number; dur: number; hablando: boolean; tok: number; nombre: string; resolve: () => void; vozPend: { texto: string; quien: string; tono: Exclude<Plano3['voz'], 'mudo' | undefined> } | null; tVoz: number; camInicio: THREE.Vector3 | null } | null = null;
  private luzTween: { t: number; t0: number; dur: number; from: Record<string, number>; to: number } | null = null; private fovCine = -1;
  private cineMove: { x0: number; z0: number; x1: number; z1: number; dur: number; t: number; t0: number } | null = null;
  private energiaTween: { dur: number; t: number } | null = null;
  private puertaAbierta = new Set<string>();
  private camPos = new THREE.Vector3(); private camLook = new THREE.Vector3();
  private ride = { camara: 'tercera' as 'primera' | 'tercera', modo: 'guiado' as ModoCarrito, ultimaGraf: -1, fin: false, ico: '', ultQuiz: -1 };
  private fpsAcc = 0; private fpsN = 0; private fpsT = 0; private autoBajada = 0;
  private tactil = false; private listo = false; private ctx!: CtxAsistente;
  private interAct: Interactivo | null = null;
  private rielMesh!: RielMesh;
  private hub: Hub2D; private nav!: Navegador; private guia!: LineaGuia;
  readonly voces: Voces; private shellCtrl?: Controles; private maq!: Maquinaria; private av!: AsistenteVoz;
  private desbloqueoTotal = false; private cineTok = 0; private camAlta = false; private dbg = false; private dbgT = 0; private presetActual = 'atrio';
  private enfoque: { x: number; y: number; z: number; t: number } | null = null; private fovBase = 62;
  /** Mientras es true no se actualiza ni se dibuja el 3D (bitácora, modo 2D, pestaña oculta, contexto perdido). */
  private pausa3D = false; private oculta = false; private perdido = false; private hubAbierto = false;
  private yawPrev = 0; private vel = { x: 0, z: 0 }; private coyote = 0; private bufSalto = 0; private seguro = { x: 0, y: 0, z: 22 }; private tSeguro = 0; private tAtasco = 0; private fp = false; private suaveCam = 0;

  constructor(readonly canvas: HTMLCanvasElement, shell: Shell) {
    this.estado = shell.estado; this.ui = shell.ui; this.audio = shell.audio; this.plano = shell.plano; this.hub = shell.hub; this.voces = shell.voces; this.shellCtrl = shell.controles;
    this.tactil = window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; document.body.classList.toggle('tactil', this.tactil);
    // Primera vez en un celular: modo gráfico optimizado por defecto (se puede subir en Configuración)
    if (this.tactil && !this.estado.p.iniciado && !this.estado.store.load()) { this.estado.p.ajustes.calidad = 'baja'; this.estado.p.ajustes.grafico = grafico('baja'); }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.estado.p.ajustes.calidad === 'alta', powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false });
    if (!this.renderer.getContext()) throw new Error('Sin contexto WebGL');
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.col = new Colisiones(this.plano.cajas, this.plano.suelos);
    shell.delegar({
      nueva: () => this.nuevaPartida(), continuar: () => this.continuar(), bitacora: (s) => { void this.abrirBitacora(s); }, reanudar: () => this.reanudar(), volverMenu: () => this.volverMenu(),
      aplicarAjustes: () => this.aplicarAjustes(), leerDoc: (id) => { void A.mostrarDoc(this.ctx, id); }, clic: () => { this.audio.clic(); if (this.estado.p.ajustes.vibracion) navigator.vibrate?.(8); }, importar: (j) => this.estado.importar(j),
      reiniciar: () => { this.estado.reiniciar(); this.estado.p.iniciado = false; this.estado.guardar(true); this.ui.menuPrincipal(this.listo); }, guardar: () => { this.estado.guardar(true); return this.estado.guardadoOk === true; },
      nodoNivel: (n) => (AYUDA_NODO[objetivoActual(this.estado).clave] ?? AYUDA_NODO.fin!)[n]!, salirRide: () => this.salirRecorrido(false),
      modo2d: () => this.abrirHub2D(), guia: () => this.alternarGuia(), camara: () => this.alternarCamaraExplora(),
      pruebas: () => this.abrirPruebas(), ayuda: () => this.preguntarAyuda(), salirPruebas: () => this.salirPruebas(), pausa3D: (v) => this.pausar3D(v),
    });
    const e = this.ui.els;
    this.input = new Input({ joystick: e.joystick!, zonaCamara: e.zonaCamara!, canvas, btnSaltar: e.btnSaltar!, btnCorrer: e.btnCorrer!, btnInteractuar: e.btnInteractuar!, btnAcel: e.bAcel!, btnFreno: e.bFreno! });
    this.ctx = { estado: this.estado, abrirBitacora: (s) => { void this.abrirBitacora(s); }, sonido: (n) => { if (n === 'ok') this.audio.ok(); else if (n === 'mal') this.audio.mal(); else this.audio.clic(); }, capas: this.ui.capas };
    this.bit = new Bitacora(this.estado, this.ui.capas, () => this.audio.clic());
    this.mundo = new Mundo(this.plano, this.col, this.scene, 8);
    this.control = new ControlCarrito(this.riel);
    this.nav = new Navegador(this.plano, (id) => this.abre(id)); this.guia = new LineaGuia(this.nav, this.scene);
    this.maq = new Maquinaria(this.scene, this.plano, this.estado, this.audio);
    this.av = new AsistenteVoz(this.estado, this.plano, this.voces, (t) => this.ui.toast(t, 5500));
    this.voces.onSub = (canal, quien, texto) => { if (canal === 'narrador' && this.cine?.shots[this.cine.i]?.negro) return; this.ui.subtituloCanal(canal, quien, texto); };
    this.scene.add(this.camera);
    this.prota.grupo.visible = false; this.scene.add(this.prota.grupo);
    this.nodo.colocar(3, 1.5, 1.4); this.scene.add(this.nodo.grupo); this.nodo.setEstado('apagado');
    this.carrito.grupo.visible = false; this.scene.add(this.carrito.grupo);
    this.bindUI();
    window.addEventListener('resize', () => this.resize()); this.resize();
    (window as unknown as { __sinu: unknown }).__sinu = { estado: this.estado, juego: this, act: A };
  }

  /* ---------------- Arranque y carga progresiva ---------------- */
  async iniciar(inicio?: 'nueva' | 'continuar'): Promise<void> {
    try { await this.iniciarInterno(inicio); } catch (e) { console.error(e); throw e; }
  }
  private async iniciarInterno(inicio?: 'nueva' | 'continuar'): Promise<void> {
    // Carga progresiva: solo las zonas del núcleo (exterior, vestíbulo, atrio). Las demás se construyen al acercarse y se liberan al alejarse.
    const orden = ['exterior', 'vestibulo', 'atrio'], n = orden.length;
    const nombres: Record<string, string> = { exterior: 'acceso exterior', vestibulo: 'vestíbulo', atrio: 'atrio central' };
    for (let k = 0; k < n; k++) { this.ui.cargaProgreso((k + 1) / (n + 2), `Cargando ${nombres[orden[k]!]}`); await new Promise((r) => setTimeout(r, 16)); this.mundo.construirZona(orden[k]!); }
    this.ui.cargaProgreso(0.85, 'Montando el circuito'); await new Promise((r) => setTimeout(r, 16));
    this.rielMesh = new RielMesh(this.riel, this.plano.soportes); this.scene.add(this.rielMesh.grupo);
    this.mundo.mostrar(null); this.aplicarAjustes(); this.sincronizarMundo();
    this.modo = 'menu'; this.ui.mostrarTactil(false); this.ui.mostrarHud(false); this.carrito.grupo.visible = true; this.actualizarCarrito(0); this.ui.cargaProgreso(1, 'Escena lista'); this.ui.ocultarCarga();
    this.camPos.set(10, 6, 9); this.listo = true; this.last = performance.now(); requestAnimationFrame(this.tick);
    // Si se llegó desde «Jugar»/«Continuar» no se vuelve a mostrar el menú: se entra directamente a la partida.
    if (inicio === 'nueva') void this.nuevaPartida(); else if (inicio === 'continuar') this.continuar(); else this.ui.menuPrincipal(true);
  }

  private bindUI(): void {
    const e = this.ui.els;
    e.omitir!.onclick = () => this.omitirEscena();
    e.bAyuda!.onclick = () => { this.audio.clic(); this.preguntarAyuda(); };
    // orientación, barras del navegador, pantalla completa y foco: se ajusta el tamaño SIN reiniciar el capítulo
    const redim = () => { this.resize(); setTimeout(() => this.resize(), 250); };
    window.addEventListener('orientationchange', redim); window.visualViewport?.addEventListener('resize', () => this.resize()); document.addEventListener('fullscreenchange', redim); document.addEventListener('webkitfullscreenchange', redim);
    window.addEventListener('blur', () => { this.voces.pausar(true); }); window.addEventListener('focus', () => { this.voces.pausar(false); this.last = performance.now(); });
    e.rPausa!.onclick = () => { this.control.pausa = !this.control.pausa; this.audio.clic(); };
    e.rCam!.onclick = () => this.cambiarCamara(); e.rRep!.onclick = () => this.iniciarRecorrido(this.ride.modo); e.rSalir!.onclick = () => this.salirRecorrido(false);
    e.bNodo!.onclick = () => { this.audio.clic(); this.ui.panelNodo(objetivoActual(this.estado).clave); this.nodo.proyectar('Ayuda disponible\n(en silencio)'); };
    // Cinemáticas: saltar con Esc / Enter / Espacio · En un panel, Esc cierra SIEMPRE la capa superior (nunca quedan controles bloqueados)
    window.addEventListener('keydown', (ev) => {
      if (this.modo === 'cine' && (ev.code === 'Escape' || ev.code === 'Enter' || ev.code === 'Space')) { ev.preventDefault(); this.omitirEscena(); }
      if (this.modo === 'explorar' && ev.code === 'KeyG' && !ev.repeat) this.alternarGuia();
      if (this.modo === 'panel' && ev.code === 'Escape') { const capas = [...this.ui.capas.querySelectorAll('.capa')]; const x = capas[capas.length - 1]?.querySelector('button.cerrar:not(.fs)') as HTMLElement | null; if (x) { ev.preventDefault(); x.click(); } }
    });
    // Pestaña oculta o contexto WebGL perdido: no se renderiza ni se actualiza (ahorra batería y evita pantallas negras)
    document.addEventListener('visibilitychange', () => { this.oculta = document.hidden; this.audio.suspender(this.oculta); if (!this.oculta) this.last = performance.now(); });
    this.canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); this.perdido = true; this.ui.toast('Se perdió el contexto gráfico. Intentando recuperarlo…', 6000); });
    this.canvas.addEventListener('webglcontextrestored', () => { this.perdido = false; this.last = performance.now(); this.resize(); this.ui.toast('Gráficos recuperados.', 2500); });
    document.addEventListener('pointerdown', () => { if (this.audio.estado !== 'activo') void this.audio.activar().then(() => this.audio.ajustes(this.estado.p.ajustes.musica, this.estado.p.ajustes.efectos, this.estado.p.ajustes.volumen)); }, { passive: true });
  }

  private resize(): void {
    const w = window.innerWidth, h = window.innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  aplicarAjustes(): void {
    const aj = this.estado.p.ajustes, dpr = window.devicePixelRatio || 1, pf = PERFILES[aj.calidad] ?? PERFILES.media, g = resolverGrafico(aj.calidad, aj.grafico);
    // Resolución interna: presupuesto de píxeles del perfil × multiplicador individual (Android no pasa del tope de su perfil)
    const tope = pf.px * g.res * g.res, area = window.innerWidth * window.innerHeight, maxDpr = pf.dprMax * Math.max(1, g.res);
    this.renderer.setPixelRatio(Math.max(0.4, Math.min(dpr * g.res, maxDpr, Math.sqrt(tope / Math.max(1, area)))));
    // El plano lejano de la cámara NO es la visibilidad: esa la gestiona Mundo (radio de habitaciones cargadas)
    this.camera.far = pf.far; this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.type = g.sombras === 'alta' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.resize(); this.mundo.setCalidad(aj.calidad); this.mundo.aplicarGrafico(g, aj.calidad, pf.densidad); this.ui.aplicarAjustesVisuales(aj); this.audio.ajustes(aj.musica, aj.efectos, aj.volumen); this.guia.fijarActiva(aj.guiaNavegacion);
    const au = aj.audio; for (const c of ['musica', 'ambiente', 'efectos', 'maquinaria'] as const) this.audio.canal(c, au[c].vol, au[c].mute);
    for (const c of ['narrador', 'asistente'] as const) this.voces.fijar(c, au[c].vol, au[c].mute);
    this.shellCtrl?.refrescar();
    this.ride.camara = aj.camaraPrimeraPersona ? 'primera' : this.ride.camara; this.estado.guardar();
  }

  /** ¿Se puede cruzar esta puerta? (progreso real o desbloqueo temporal del modo de pruebas). */
  private abre(id: string): boolean { return this.desbloqueoTotal || PUERTAS[id]!.abre(this.estado); }
  /** Contexto para el asistente de voz: posición y orientación reales. */
  private ctxVoz(): CtxVoz { return { modo: this.modo, zonaId: this.zonaId, pos: { x: this.pos.x, y: this.pos.y, z: this.pos.z, camYaw: this.camYaw }, guia: this.guia }; }
  private preguntarAyuda(): void { this.av.repetir(this.ctxVoz()); }

  /** Sincroniza puertas, balizas, energía, tablero y objetivos con el progreso. */
  sincronizarMundo(): void {
    const e = this.estado;
    for (const p of this.plano.puertas) { const ok = this.abre(p.id); this.mundo.setPuerta(p.id, this.puertaAbierta.has(p.id), ok); }
    this.mundo.actualizarTablero(e.p.registros, e.flag('epilogo'));
    this.mundo.historialPantalla(e.flag('ch6') ? 'abierto' : 'bloqueado');
    const n = Object.keys({ ch1: 1, ch2: 1, ch3: 1, ch4: 1, ch5: 1, ch6: 1 }).filter((k) => e.flag(k)).length;
    const base = e.flag('epilogo') ? 1 : 0.38 + 0.09 * n;
    for (const z of this.plano.zonas) this.mundo.energia[z.id] = base;
    this.mundo.energia.hangar = e.flag('epilogo') ? 1 : e.flag('ch4') ? 0.95 : 0.2; this.mundo.energia.nucleo = e.flag('epilogo') ? 1 : e.flag('ch5') ? 0.9 : 0.3;
    this.mundo.energia.exterior = 0.6;
    this.ui.setProgreso(e.recuperados);
    const o = objetivoActual(e); const z = this.plano.zonas.find((q) => q.id === o.zona);
    this.ui.setObjetivo(o.texto, z ? `${z.codigo} · ${z.nombre}` : '');
    this.actualizarBalizas(o.objetivoId);
    const it = this.plano.interactivos.find((i) => i.id === o.objetivoId); this.nav.fijarPuertas((id) => this.abre(id)); this.guia.fijarDestino(it && !e.flag('epilogo') ? { x: it.x, y: it.y, z: it.z, nombre: it.nombre, r: it.r } : null);
  }

  private estadoBaliza(it: Interactivo, objetivoId: string): EstadoBaliza {
    const e = this.estado, id = it.id;
    if (it.tipo === 'puerta') { const pid = PUERTA_DE[id]; return pid && !this.abre(pid) ? 'bloq' : 'oculto'; }
    const act = (a: string, req = true): EstadoBaliza => (e.hecha(a) ? 'hecho' : req ? 'disp' : 'bloq');
    switch (id) {
      case 'consola_central': return e.flag('diag') ? 'hecho' : 'disp';
      case 'ar_term1': return act('ar_org'); case 'ar_term2': return act('ar_cmp'); case 'ar_term3': return act('ar_est');
      case 'lb_mesa': return act('lab_mesa'); case 'hid_consola': return e.flag('ch3') ? 'hecho' : 'disp'; case 'mt_panel': return e.flag('ch4') ? 'hecho' : 'disp';
      case 'carrito': return act('rec_guiado'); case 'hg_consola': return e.flag('ch4') ? (e.hecha('rec_refl') ? 'hecho' : 'disp') : 'oculto';
      case 'nc_val': return act('nuc_val'); case 'nc_final': return act('nuc_final', e.hecha('nuc_val')); case 'nc_historial': return e.flag('historial') ? 'hecho' : e.flag('ch6') ? 'disp' : 'bloq';
      case 'tablero': case 'nodo7': case 'ascensor': case 'bajar_tecnico': return 'oculto';
    }
    if (it.tipo === 'documento' || id === 'vest_credencial') return e.p.docs.includes(id) ? 'oculto' : 'disp';
    return id === objetivoId ? 'disp' : 'oculto';
  }
  private actualizarBalizas(objetivoId: string): void { for (const it of this.plano.interactivos) this.mundo.setBaliza(it.id, this.estadoBaliza(it, objetivoId)); }

  /* ---------------- Flujo de partida ---------------- */
  private alternarGuia(): void {
    const aj = this.estado.p.ajustes; aj.guiaNavegacion = !aj.guiaNavegacion; this.guia.fijarActiva(aj.guiaNavegacion); this.ui.aplicarAjustesVisuales(aj); this.estado.guardar();
    this.ui.toast(aj.guiaNavegacion ? 'Línea guía activada: sigue las flechas doradas.' : 'Línea guía desactivada.', 2200);
  }
  private alternarCamaraExplora(): void {
    if (this.modo === 'recorrido') { this.cambiarCamara(); return; } if (this.modo !== 'explorar') return;
    this.fp = !this.fp; this.prota.grupo.visible = !this.fp; this.ui.toast(this.fp ? 'Cámara en primera persona' : 'Cámara en tercera persona', 1600);
  }
  /** Modo 2D: pausa por completo el 3D y muestra el centro de actividades. */
  private abrirHub2D(): void {
    this.hubAbierto = true; this.pausa3D = true;
    this.hub.abrir({ volver: () => { this.hubAbierto = false; this.pausa3D = false; this.last = performance.now(); this.sincronizarMundo(); this.ui.menuPrincipal(this.listo); } });
    this.ui.els.menu!.hidden = true;
  }

  private async nuevaPartida(): Promise<void> {
    this.estado.reiniciar(); this.estado.p.iniciado = true; this.puertaAbierta.clear(); this.col.abiertas.clear(); this.av.reiniciar(); this.voces.cancelar();
    this.pos = { x: 0, y: 0, z: 50 }; this.yaw = Math.PI; this.camYaw = 0; this.prota.grupo.visible = false;
    this.sincronizarMundo(); this.ui.aplicarAjustesVisuales(this.estado.p.ajustes);
    await this.escena('intro');
    this.ponerProta(0, 0, 25.5, Math.PI); this.entrarExploracion();
    this.ui.toast('Mueve con el joystick/WASD · Interactúa con ✋/E · Bitácora 📖/B', 6000);
  }
  private continuar(): void {
    const p = this.estado.p; this.puertaAbierta.clear(); this.col.abiertas.clear();
    if (p.flags.porton || p.flags.intro) { this.col.abiertas.add('porton'); this.puertaAbierta.add('porton'); }
    const ps = p.pos ?? { x: 0, y: 0, z: 22, yaw: Math.PI };
    this.ponerProta(ps.x, ps.y, ps.z, ps.yaw); this.camYaw = ps.yaw - Math.PI; this.sincronizarMundo();
    if (p.flags.ch4) { this.mundo.energia.hangar = 0.95; }
    this.entrarExploracion();
  }
  private ponerProta(x: number, y: number, z: number, yaw: number): void {
    this.pos = { x, y, z }; this.yaw = yaw; this.vy = 0; this.suelo = true; this.prota.grupo.visible = true;
    this.prota.grupo.position.set(x, y, z); this.prota.grupo.rotation.y = yaw; this.camYaw = yaw - Math.PI;
  }
  private entrarExploracion(): void {
    this.modo = 'explorar'; this.input.activo = true; this.input.limpiarPulsos(); this.ui.mostrarHud(true); this.ui.mostrarTactil(this.tactil); this.ui.mostrarRide(false);
    this.ui.els.menu!.hidden = true; this.ui.els.cine!.hidden = true; this.ui.ocultarSub(); this.ui.fundido(0, 300); this.zonaId = null; this.tZona = 0;
    this.prota.reproducir('idle'); this.sincronizarMundo();
    this.nodo.grupo.visible = true; if (this.estado.flag('nodoIntro')) this.nodo.setEstado(this.nodo.estado === 'apagado' ? 'espera' : this.nodo.estado);
  }
  private volverMenu(): void {
    this.voces.cancelar(); if (this.cine) this.omitirEscena();
    if (this.estado.enPruebas) { this.salirPruebas(); return; }
    if (this.modo === 'recorrido') this.salirRecorrido(true);
    this.estado.p.pos = { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw }; this.estado.guardar(true);
    this.modo = 'menu'; this.input.activo = false; this.ui.mostrarHud(false); this.ui.mostrarTactil(false); this.prota.grupo.visible = false; this.mundo.mostrar(null); this.ui.menuPrincipal(this.listo);
  }
  private reanudar(): void { if (this.modo === 'panel') { this.modo = 'explorar'; this.input.activo = true; this.input.limpiarPulsos(); } }
  async abrirBitacora(s?: string): Promise<void> {
    const antes = this.modo; if (antes === 'explorar') { this.modo = 'panel'; this.input.activo = false; }
    // La bitácora cubre toda la pantalla: se detienen el render y las actualizaciones 3D mientras se consulta
    const previa = this.pausa3D; this.pausa3D = true;
    try { await this.bit.abrir(s); } finally { this.pausa3D = previa; this.last = performance.now(); }
    if (antes === 'explorar' && this.modo === 'panel') { this.modo = 'explorar'; this.input.activo = true; this.input.limpiarPulsos(); }
  }
  private pausar(): void { if (this.modo !== 'explorar') return; this.voces.cancelar('asistente'); this.modo = 'panel'; this.input.activo = false; this.ui.pausa(); }

  /* ---------------- Cinemáticas ---------------- */
  /** Reproduce una escena en el mundo 3D con voz del narrador, subtítulos sincronizados y botón «Saltar cinemática». */
  private escena(nombre: string): Promise<void> {
    return new Promise((resolve) => {
      const shots = ESCENAS[nombre]; if (!shots) { resolve(); return; }
      this.voces.cancelar(); this.modo = 'cine'; this.input.activo = false; this.ui.mostrarHud(false); this.ui.mostrarTactil(false); this.ui.mostrarRide(false); this.ui.setPrompt(null); this.enfoque = null;
      this.ui.els.menu!.hidden = true; this.ui.els.cine!.hidden = false; this.ui.els.cineTitulo!.textContent = '';
      const vista = ({ intro: 'exterior', nodo: 'atrio', circuito: 'hangar', hangar: 'hangar', revelacion: 'nucleo', epilogo: 'nucleo' } as Record<string, string>)[nombre] ?? null;
      if (vista) this.mundo.mostrar(vista, nombre === 'circuito' ? ['atrio'] : []); this.mundo.ocultarBalizas(true);
      this.prota.grupo.visible = nombre !== 'hangar' && nombre !== 'circuito';
      this.cine = { shots, i: -1, t: 0, t0: performance.now(), dur: 1, hablando: false, tok: ++this.cineTok, nombre, resolve, vozPend: null, tVoz: 0, camInicio: null }; this.luzTween = null; this.fovCine = -1; this.siguienteShot();
    });
  }
  private siguienteShot(): void {
    const c = this.cine!;
    // Cada plano empieza SIN voz ni subtítulo del anterior: así ni se superponen locuciones ni queda texto desincronizado.
    if (this.voces.ocupadoNarrador) this.voces.cancelar('narrador');
    this.voces.cancelar('asistente'); this.ui.ocultarSub();
    c.camInicio = c.i >= 0 ? this.camera.position.clone() : null; // transición suave entre planos
    c.i++; c.t = 0; c.t0 = performance.now(); c.hablando = false;
    if (c.i >= c.shots.length) { this.terminarEscena(); return; }
    const s = c.shots[c.i]!, ui = this.ui, i0 = c.i; ui.els.cineTitulo!.textContent = ''; c.dur = s.dur;
    if (s.negro) { ui.els.cineTitulo!.textContent = s.texto ?? ''; ui.ocultarSub(); ui.fundido(s.negro[0], 0); setTimeout(() => ui.fundido(s.negro![1], s.dur * 600), 30); }
    else ui.fundido(0, 200);
    const rot = ui.els.cineRotulo!; rot.classList.remove('v'); if (s.rotulo) { rot.textContent = s.rotulo; window.setTimeout(() => { if (this.cine === c && c.i === i0) rot.classList.add('v'); }, 450); }
    if (s.texto) {
      // Duración = narración estimada (reloj real, independiente de los FPS); la voz entra tras la pausa narrativa breve.
      c.dur = Math.max(s.dur, estimarMs(s.texto, 1) / 1000) + (s.pausa ?? 0);
      if (s.voz !== 'mudo') { c.hablando = true; c.vozPend = { texto: s.texto, quien: s.quien ?? 'Narrador', tono: (s.voz ?? 'narrador') as Exclude<Plano3['voz'], 'mudo' | undefined> }; c.tVoz = s.pausa ?? 0.2; } // la voz entra tras la pausa narrativa
      else ui.subtitulo(s.quien ?? '', s.texto, 0, true);
    }
    if (s.musica) this.audio.cine(s.musica);
    if (s.sfx) { if (s.sfx === 'puerta') this.audio.puerta(); else if (s.sfx === 'notificar') this.audio.notificar(); else if (s.sfx === 'mal') this.audio.mal(); else if (s.sfx === 'ok') this.audio.ok(); else if (s.sfx === 'paso') this.audio.paso(); else if (s.sfx === 'latido') this.audio.latido(); else this.audio.maq(90, 140, 0.9, 0.2); }
    if (s.anim) this.prota.reproducir(s.anim);
    if (s.luz !== undefined) { const from: Record<string, number> = {}; for (const z of this.plano.zonas) from[z.id] = this.mundo.energia[z.id] ?? 0.5; this.luzTween = { t: 0, t0: -1, dur: Math.max(1.2, c.dur * 0.8), from, to: s.luz }; }
    if (s.accion) this.accionEscena(s.accion, s);
  }
  private accionEscena(a: string, s: Plano3): void {
    const dur = this.cine?.dur ?? s.dur;
    switch (a) {
      case 'prota_camina': this.ponerProta(0, 0, 38.5, Math.PI); this.cineMove = { x0: 0, z0: 38.5, x1: 0, z1: 29.5, dur, t: 0, t0: -1 }; this.prota.reproducir('walk'); break;
      case 'abrir_porton': this.abrirPuerta('porton'); this.estado.setFlag('intro'); this.cineMove = { x0: 0, z0: 29.5, x1: 0, z1: 20.5, dur, t: 0, t0: -1 }; this.prota.reproducir('walk'); break;
      case 'nodo_activa': this.ponerProta(0, 0, 7.5, Math.PI); this.nodo.grupo.visible = true; this.nodo.colocar(3, 1.55, 1.4); this.nodo.setEstado('activacion'); this.audio.notificar(); this.estado.setFlag('nodoIntro'); this.prota.reproducir('idle'); break;
      case 'prota_credencial': this.ponerProta(0, 0, 29.5, Math.PI); this.cineMove = null; this.prota.reproducir('idle', 0.3); this.prota.expresion('concentrado'); break;
      case 'nodo_escaneo': this.nodo.setEstado('escaneo'); break;
      case 'luces_hangar': this.mundo.energia.hangar = 0.95; this.audio.puerta(); this.estado.setFlag('luces_hangar'); Bus.emit({ t: 'carrito', fase: 'prep' }); break;
      case 'hangar_prep': case 'carrito_prep': Bus.emit({ t: 'carrito', fase: 'prep' }); this.audio.puerta(); break;
      case 'hangar_registros': Bus.emit({ t: 'capitulo', n: 0 }); this.audio.notificar(); break;
      case 'historial_abre': this.ponerProta(0, 4.5, -16.1, Math.PI); this.prota.reproducir('examine'); this.mundo.historialTexto(['REPRODUCIENDO…', 'GRABACIÓN · INVESTIGADOR', 'RESP. DE VALIDACIÓN'], '#37c28a'); this.audio.notificar(); break;
      case 'mostrar_orden': this.mundo.historialTexto(['ORDEN DE SUSPENSIÓN', 'CES-07 · SUSP-07', 'AUTORIZA: RESP. VALIDACIÓN', 'CREDENCIAL: ID-0417'], '#d04a3c'); this.audio.mal(); break;
      case 'prota_cara': this.prota.reproducir('idle'); this.audio.notificar(); break;
      case 'responsable': this.ui.els.cineTitulo!.textContent = 'RESPONSABLE IDENTIFICADO: USTED'; this.mundo.historialTexto(['RESPONSABLE IDENTIFICADO', '>> USTED <<', 'ID-0417'], '#e5a84b'); this.audio.notificar(); break;
      case 'luces_progresivas': this.energiaTween = { dur, t: 0 }; this.mundo.actualizarTablero(this.estado.p.registros, true); this.mundo.historialTexto(['MODO SEGURO ACTIVO', 'SERIE ORIGINAL RESTAURADA'], '#37c28a'); this.prota.reproducir('interact'); break;
      case 'sesion08': this.mundo.pantallaSecundaria(true); this.audio.notificar(); this.prota.reproducir('idle'); break;
    }
  }
  /** «Saltar cinemática»: aplica las acciones pendientes (estado narrativo correcto), detiene la voz y devuelve el control. */
  private omitirEscena(): void {
    const c = this.cine; if (!c) return;
    for (let k = c.i + 1; k < c.shots.length; k++) { const s = c.shots[k]!; if (s.accion) this.accionEscena(s.accion, s); }
    this.cineMove = null; this.energiaTween = null; this.luzTween = null; this.terminarEscena();
  }
  private terminarEscena(): void {
    const c = this.cine; if (!c) return; this.cine = null; this.cineMove = null; this.luzTween = null; this.energiaTween = null; this.voces.cancelar(); this.ui.els.cineRotulo!.classList.remove('v'); this.restaurarCamaraCine(); this.ui.ocultarSub(); this.ui.els.cine!.hidden = true; this.ui.els.cineTitulo!.textContent = ''; this.ui.fundido(0, 300); this.mundo.ocultarBalizas(false);
    if (c.nombre === 'intro') { this.estado.setFlag('intro'); this.abrirPuerta('porton'); }
    if (c.nombre === 'nodo') { this.estado.setFlag('nodoIntro'); this.nodo.grupo.visible = true; }
    if (c.nombre === 'epilogo' || c.nombre === 'revelacion') this.camera.up.set(0, 1, 0);
    this.prota.expresion('neutral'); this.prota.reproducir('idle', 0.2); this.sincronizarMundo();
    // «Saltar cinemática» devuelve el control INMEDIATAMENTE: ningún plano, voz o panel puede dejar al jugador bloqueado.
    if (this.modo === 'cine') { this.modo = 'explorar'; this.input.activo = true; this.input.limpiarPulsos(); this.ui.mostrarHud(true); this.ui.mostrarTactil(this.tactil); }
    c.resolve();
  }
  /** Tras una cinemática (terminada u omitida) la cámara vuelve a su estado normal SIN un salto: continúa desde el último plano. */
  private restaurarCamaraCine(): void { this.camera.fov = this.fovBase; this.camera.up.set(0, 1, 0); this.camera.updateProjectionMatrix(); this.fovCine = -1; this.enfoque = null; this.camPos.copy(this.camera.position); this.camLook.set(this.pos.x, this.pos.y + 1.5, this.pos.z); }
  private abrirPuerta(id: string): void { this.puertaAbierta.add(id); this.col.abiertas.add(id); this.mundo.setPuerta(id, true, true); this.audio.puerta(); }

  private actualizarCine(dt: number): void {
    const c = this.cine; if (!c) return;
    const s = c.shots[c.i]; if (!s) return;
    // Reloj de pared (performance.now): la cinemática avanza a velocidad real aunque el FPS baje
    c.t = (performance.now() - c.t0) / 1000;
    const u = Math.min(1, c.t / c.dur), k = ss(u);
    // Entrada suave al plano: se parte de donde estaba la cámara y se alcanza `from` en ~0,5 s (sin saltos de corte a corte).
    const hasta = v3(s.from);
    const desde = c.camInicio ? c.camInicio.clone().lerp(hasta, ss(Math.min(1, c.t / 0.5))) : hasta;
    this.camera.position.lerpVectors(desde, v3(s.to), k);
    if (s.sacudida) { const a = s.sacudida * Math.sin(Math.min(1, c.t / 0.4) * Math.PI / 2) * (1 - 0.6 * u); this.camera.position.x += Math.sin(c.t * 37) * a; this.camera.position.y += Math.sin(c.t * 29 + 1) * a * 0.7; }
    const fv = s.fov ? s.fov[0] + (s.fov[1] - s.fov[0]) * k : this.fovBase; if (Math.abs(fv - this.fovCine) > 0.05) { this.camera.fov = fv; this.camera.updateProjectionMatrix(); this.fovCine = fv; }
    if (c.vozPend && c.t >= c.tVoz) { const v = c.vozPend; c.vozPend = null; const tok = c.tok, i = c.i; void this.voces.decirNarrador(v.texto, { quien: v.quien, tono: v.tono }).then(() => { if (this.cine && this.cine.tok === tok && this.cine.i === i) this.cine.hablando = false; }); }
    if (this.luzTween) { const l = this.luzTween; if (l.t0 < 0) l.t0 = performance.now(); l.t = (performance.now() - l.t0) / 1000; const f = ss(Math.min(1, l.t / l.dur)); for (const z of this.plano.zonas) this.mundo.energia[z.id] = (l.from[z.id] ?? 0.5) + (l.to - (l.from[z.id] ?? 0.5)) * f; if (l.t >= l.dur) this.luzTween = null; }
    const look = s.look2 ? new THREE.Vector3().lerpVectors(v3(s.look), v3(s.look2), k) : v3(s.look);
    this.camera.lookAt(look);
    if (this.cineMove) { const m = this.cineMove; if (m.t0 < 0) m.t0 = performance.now(); m.t = (performance.now() - m.t0) / 1000; this.prota.velocidadAnim(Math.hypot(m.x1 - m.x0, m.z1 - m.z0) / Math.max(0.1, m.dur) / 1.75); const f = Math.min(1, m.t / m.dur); this.pos.x = m.x0 + (m.x1 - m.x0) * f; this.pos.z = m.z0 + (m.z1 - m.z0) * f; this.prota.grupo.position.set(this.pos.x, 0, this.pos.z); this.prota.grupo.rotation.y = Math.atan2(m.x1 - m.x0, m.z1 - m.z0); if (f >= 1) { this.cineMove = null; this.prota.reproducir('idle'); } }
    if (this.energiaTween) { const e = this.energiaTween; e.t += dt; const f = Math.min(1, e.t / e.dur); for (const z of this.plano.zonas) this.mundo.energia[z.id] = Math.max(this.mundo.energia[z.id] ?? 0.4, 0.4 + 0.6 * f); if (f >= 1) this.energiaTween = null; }
    this.prota.actualizar(dt);
    // el plano termina cuando la cámara llegó y la voz acabó (tope de seguridad corto: nunca queda congelado ni se alarga de más)
    if (c.t >= c.dur + 0.15 && (!c.hablando || c.t > c.dur + 3.5)) this.siguienteShot();
  }

  /* ---------------- Exploración ---------------- */
  private actualizarExploracion(dt: number): void {
    // Red de seguridad del ciclo de vida de paneles: si el modo dice «panel» pero no queda ninguna capa abierta
    // (p. ej. un panel cerrado por una vía que no resolvía su promesa), los controles se restauran al instante.
    if (this.modo === 'panel' && !this.ui.capas.querySelector('.capa')) {
      this.modo = 'explorar'; this.input.activo = true; this.input.limpiarPulsos(); this.panelAnim = null; this.sincronizarMundo();
    }
    const inp = this.input; inp.actualizar();
    const aj = this.estado.p.ajustes, cm = inp.consumirCamara();
    this.camYaw += cm.yaw * aj.sensCamara; this.camPitch = Math.max(-0.35, Math.min(1.1, this.camPitch + cm.pitch * aj.sensCamara));
    const activo = this.modo === 'explorar';
    // ---- movimiento: curva de respuesta del joystick, aceleración suave y subpasos de colisión ----
    const rawX = activo ? inp.moveX : 0, rawY = activo ? inp.moveY : 0, raw = Math.hypot(rawX, rawY);
    const zm = 0.12, cur = raw < zm ? 0 : Math.min(1, Math.pow((raw - zm) / (1 - zm), 1.3) * aj.sensJoystick);
    const mx = raw > 0 ? (rawX / raw) * cur : 0, my = raw > 0 ? (rawY / raw) * cur : 0, mag = cur;
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw), rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
    const dx = fx * my + rx * mx, dz = fz * my + rz * mx; const dl = Math.hypot(dx, dz);
    const vMax = inp.correr && mag > 0.5 ? 4.8 : 2.5;
    const tx = dl > 0.01 ? (dx / dl) * vMax * mag : 0, tz = dl > 0.01 ? (dz / dl) * vMax * mag : 0;
    const k = 1 - Math.exp(-(mag > 0.05 ? 12 : 16) * dt); this.vel.x += (tx - this.vel.x) * k; this.vel.z += (tz - this.vel.z) * k;
    let vh = Math.hypot(this.vel.x, this.vel.z);
    if (vh > 0.02) {
      const pasos = Math.max(1, Math.ceil((vh * dt) / 0.12)), sx = (this.vel.x * dt) / pasos, sz = (this.vel.z * dt) / pasos; const x0 = this.pos.x, z0 = this.pos.z;
      for (let i = 0; i < pasos; i++) this.col.mover(this.pos, sx, sz, 0.34);
      // si la colisión frenó el avance, la velocidad real baja (evita animar «caminando contra la pared»)
      const real = Math.hypot(this.pos.x - x0, this.pos.z - z0) / Math.max(dt, 1e-4); if (real < vh * 0.5) { this.vel.x *= 0.6; this.vel.z *= 0.6; } vh = Math.min(vh, real + 0.001);
      const objetivo = this.fp ? this.camYaw + Math.PI : Math.atan2(this.vel.x, this.vel.z); let d = objetivo - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * (this.fp ? 20 : 11));
    } else if (this.fp) { this.yaw = this.camYaw + Math.PI; }
    // ---- gravedad, suelo, salto con tolerancia (coyote) y buffer ----
    this.bufSalto = Math.max(0, this.bufSalto - dt); this.coyote = Math.max(0, this.coyote - dt);
    if (activo && inp.consumirSalto()) this.bufSalto = 0.14;
    if (this.suelo) {
      this.coyote = 0.11;
      const g = this.col.suelo(this.pos.x, this.pos.z, this.pos.y, 0.6);
      if (g === null || this.pos.y - g > 0.62) { this.suelo = false; this.vy = 0; } else { this.pos.y += (g - this.pos.y) * Math.min(1, dt * 30); if (Math.abs(g - this.pos.y) < 0.004) this.pos.y = g; }
    } else {
      this.vy -= 19 * dt; this.pos.y += this.vy * dt; this.tAire += dt;
      const g = this.col.suelo(this.pos.x, this.pos.z, this.pos.y - this.vy * dt + 0.02, 0.02);
      if (g !== null && this.pos.y <= g && this.vy <= 0) { this.pos.y = g; this.suelo = true; if (this.tAire > 0.35) { this.aterrizando = 0.34; this.audio.paso(); } this.tAire = 0; this.vy = 0; }
      else if (g === null && this.vy > 0) { /* ascenso libre */ }
    }
    if (activo && this.bufSalto > 0 && this.coyote > 0 && this.vy <= 0.01) { this.vy = 6.4; this.suelo = false; this.coyote = 0; this.bufSalto = 0; this.audio.salto(); }
    // punto seguro (último suelo estable, fuera del ascensor) y rescate si cae al vacío o queda atrapado
    this.tSeguro -= dt; if (this.tSeguro <= 0 && this.suelo && this.modo === 'explorar' && !this.col.bloquea(this.pos.x, this.pos.z, 0.5, this.pos.y)) { this.tSeguro = 0.5; if (this.col.suelo(this.pos.x, this.pos.z, this.pos.y + 0.1, 0.1) !== null && Math.hypot(this.pos.x + 10.5, this.pos.z - 4.5) > 2.2) this.seguro = { x: this.pos.x, y: this.pos.y, z: this.pos.z }; }
    if (this.pos.y < -12 || (this.pos.y < this.seguro.y - 7 && !this.suelo)) { this.ponerProta(this.seguro.x, this.seguro.y, this.seguro.z, this.yaw); this.ui.toast('Volviste al último punto seguro.', 2500); }
    this.tAtasco -= dt; if (this.tAtasco <= 0 && this.modo === 'explorar') { this.tAtasco = 0.4; if (this.col.bloquea(this.pos.x, this.pos.z, 0.3, this.pos.y)) this.desatascar(); }
    if (this.suelo) this.tAire = 0;
    // ---- animación: la cadencia sigue la velocidad REAL del suelo (sin deslizamiento de pies) ----
    const p = this.prota; p.grupo.position.set(this.pos.x, this.pos.y, this.pos.z); p.grupo.rotation.y = this.yaw;
    this.aterrizando = Math.max(0, this.aterrizando - dt);
    if (this.modo === 'explorar' || this.modo === 'panel') {
      const dy = Math.atan2(Math.sin(this.yaw - this.yawPrev), Math.cos(this.yaw - this.yawPrev)) / Math.max(dt, 1e-3); this.yawPrev = this.yaw;
      if (!this.suelo && this.tAire > 0.08) p.reproducir(this.vy > 0.5 ? 'jump' : 'fall', 0.12);
      else if (this.aterrizando > 0) p.reproducir('land', 0.08);
      else if (this.panelAnim) p.reproducir(this.panelAnim, 0.2);
      else p.locomocion(vh, Math.max(-6, Math.min(6, dy)), dt);
    }
    p.actualizar(dt);
    if (this.suelo && vh > 0.5) { this.tPaso -= dt; if (this.tPaso <= 0) { this.audio.paso(); this.tPaso = Math.max(0.2, 0.62 / Math.max(0.6, vh / 1.75)) * (vh > 3.3 ? 0.55 : 1); } }
    if (activo && inp.pulso('camara')) this.alternarCamaraExplora();
    if (this.fp) this.camaraPrimera(dt); else this.camaraTercera(dt);
    // NODO-7 (opcional): solo sigue al jugador si el asistente está activado
    const sigue = this.estado.p.ajustes.nodoAyuda && this.estado.flag('nodoIntro');
    const objN = sigue ? new THREE.Vector3(this.pos.x - Math.cos(this.yaw) * 1.1 - Math.sin(this.yaw) * 0.6, this.pos.y + 1.7, this.pos.z + Math.sin(this.yaw) * 1.1 - Math.cos(this.yaw) * 0.6) : null;
    this.nodo.actualizar(dt, objN, new THREE.Vector3(this.pos.x, this.pos.y + 1.4, this.pos.z));
    if (!sigue && this.estado.flag('nodoIntro') && this.nodo.estado === 'espera') this.nodo.anclaje.set(3, 1.5, 1.4);
    if (activo) this.interaccion(dt);
    // zona y puertas
    this.tZona -= dt; if (this.tZona <= 0) { this.tZona = 0.3; this.actualizarZona(); }
    this.actualizarPuertas();
    // guardar posición periódicamente
    this.tPos += dt; if (this.tPos > 5 && activo) { this.tPos = 0; this.estado.p.pos = { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw }; this.estado.guardar(); }
    if (activo) {
      if (inp.pulso('pausa')) this.pausar();
      else if (inp.pulso('mapa')) this.ui.mapa(this.pos, this.objetivoMapa());
      else if (inp.pulso('bitacora')) void this.abrirBitacora();
      else if (inp.pulso('nodo') && this.estado.p.ajustes.nodoAyuda) this.ui.els.bNodo!.click();
    }
    // enfoque breve sobre un documento recién descubierto (acercamiento suave de cámara)
    if (this.enfoque) {
      const e = this.enfoque; e.t -= dt;
      if (e.t <= 0 || this.modo !== 'explorar') { this.enfoque = null; this.camera.fov = this.fovBase; this.camera.updateProjectionMatrix(); }
      else { const kk = Math.min(1, e.t / 2.6), w = Math.sin(Math.min(1, (1 - kk) * 3) * Math.PI / 2) * (kk > 0.25 ? 1 : kk * 4); const q0 = this.camera.quaternion.clone(); this.camera.lookAt(e.x, e.y + 1, e.z); const q1 = this.camera.quaternion.clone(); this.camera.quaternion.copy(q0).slerp(q1, w * 0.85); this.camera.fov = this.fovBase - 12 * w; this.camera.updateProjectionMatrix(); }
    }
  }
  private panelAnim: string | null = null;
  private objetivoMapa(): { x: number; y: number; z: number; texto: string } | undefined { const o = objetivoActual(this.estado); const it = this.plano.interactivos.find((i) => i.id === o.objetivoId); return it ? { x: it.x, y: it.y, z: it.z, texto: o.texto } : undefined; }

  private camaraPrimera(dt: number): void {
    const head = new THREE.Vector3(this.pos.x - Math.sin(this.camYaw) * 0.0, this.pos.y + 1.62, this.pos.z);
    const p = Math.max(-0.5, Math.min(1.0, this.camPitch - 0.28)), cp = Math.cos(p);
    this.camPos.lerp(head, 1 - Math.exp(-40 * dt)); this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camPos.x - Math.sin(this.camYaw) * cp, this.camPos.y - Math.sin(p), this.camPos.z - Math.cos(this.camYaw) * cp);
    this.prota.grupo.visible = false;
  }
  /** Saca al personaje de una colisión (puerta que se cierra, esquina) hacia el punto libre más cercano. */
  private desatascar(): void {
    for (let r = 0.3; r <= 2.4; r += 0.3) for (let a = 0; a < 16; a++) {
      const x = this.pos.x + Math.cos((a / 16) * Math.PI * 2) * r, z = this.pos.z + Math.sin((a / 16) * Math.PI * 2) * r;
      if (!this.col.bloquea(x, z, 0.34, this.pos.y) && this.col.suelo(x, z, this.pos.y, 0.5) !== null) { this.pos.x = x; this.pos.z = z; return; }
    }
    this.ponerProta(this.seguro.x, this.seguro.y, this.seguro.z, this.yaw);
  }

  private camaraTercera(dt: number): void {
    const dist = this.camAlta ? 9.5 : 4.1, head = new THREE.Vector3(this.pos.x, this.pos.y + 1.55, this.pos.z), pit = this.camAlta ? 1.0 : this.camPitch;
    const cp = Math.cos(pit), des = new THREE.Vector3(head.x + Math.sin(this.camYaw) * cp * dist, head.y + Math.sin(pit) * dist, head.z + Math.cos(this.camYaw) * cp * dist);
    const t = this.col.rayo(head.x, head.y, head.z, des.x, des.y, des.z);
    if (t < 1) { const f = Math.max(0.22, t - 0.08); des.lerpVectors(head, des, f); }
    des.y = Math.max(des.y, this.pos.y + 0.5);
    // hacia adentro (choque con pared) se ajusta al instante; hacia afuera, con suavidad: la cámara nunca atraviesa muros
    if (head.distanceTo(des) < head.distanceTo(this.camPos)) this.camPos.lerp(des, 1 - Math.exp(-40 * dt)); else this.camPos.lerp(des, 1 - Math.exp(-8 * dt));
    if (this.camPos.distanceTo(des) > 6) this.camPos.copy(des);
    this.camera.position.copy(this.camPos); this.camLook.lerp(head, 1 - Math.exp(-16 * dt)); this.camera.lookAt(this.camLook);
    this.prota.grupo.visible = this.modo !== 'recorrido' && this.camPos.distanceTo(head) > 0.9;
  }

  private actualizarZona(): void {
    const z = zonaDe(this.plano, this.pos.x, this.pos.y + 0.3, this.pos.z), id = z?.id ?? this.zonaId;
    if (id !== this.zonaId) {
      const prev = this.zonaId; this.zonaId = id; this.mundo.mostrar(id); this.audio.setZona(id); if (this.modo === 'explorar' && id) this.av.alEntrarZona(id);
      if (prev && this.modo === 'explorar' && !this.estado.p.ajustes.movReducido) { this.ui.fundido(0.5, 120); setTimeout(() => { if (this.modo === 'explorar') this.ui.fundido(0, 420); }, 140); }
      const zz = this.plano.zonas.find((q) => q.id === id); if (zz && this.modo === 'explorar') this.ui.setZonaEtq(`${zz.codigo} · ${zz.nombre}`);
      if (id === 'atrio' && this.estado.flag('intro') && !this.estado.flag('nodoIntro') && this.modo === 'explorar') void this.escenaNodo();
    }
  }
  private async escenaNodo(): Promise<void> { await this.escena('nodo'); this.entrarExploracion(); this.ponerProta(0, 0, 8.5, Math.PI); this.sincronizarMundo(); this.ui.toast('Objetivo: diagnóstico inicial en la consola central.', 5000); }

  private actualizarPuertas(): void {
    for (const p of this.plano.puertas) {
      const ok = this.abre(p.id); const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z), dy = Math.abs(p.y - this.pos.y);
      const abierta = this.puertaAbierta.has(p.id);
      if (ok && !abierta && d < 4.6 && dy < 3.2) { this.abrirPuerta(p.id); }
      else if (abierta && (d > 7.5 || dy > 4) && p.id !== 'porton') { this.puertaAbierta.delete(p.id); this.col.abiertas.delete(p.id); this.mundo.setPuerta(p.id, false, ok); }
    }
  }

  /* ---------------- Interacción ---------------- */
  private textoPrompt(it: Interactivo): { t: string; bloq: boolean } | null {
    const e = this.estado;
    if (it.tipo === 'puerta') { const pid = PUERTA_DE[it.id]!; return this.abre(pid) ? null : { t: PUERTAS[pid]!.motivo, bloq: true }; }
    switch (it.id) {
      case 'consola_central': return { t: e.flag('diag') ? 'EXAMINAR CONSOLA · informe' : 'EXAMINAR CONSOLA · diagnóstico inicial', bloq: false };
      case 'carrito': return { t: 'SUBIR AL CARRITO', bloq: false }; case 'ascensor': return { t: this.mundo.ascensor.y < 2.2 ? 'ASCENSOR · subir a la galería' : 'ASCENSOR · bajar a la planta', bloq: false };
      case 'nodo7': return { t: 'EXAMINAR NODO-7', bloq: false }; case 'tablero': return { t: 'EXAMINAR TABLERO DE REGISTROS', bloq: false };
      case 'nc_final': return e.hecha('nuc_val') ? { t: 'EXAMINAR VERIFICACIÓN FINAL', bloq: false } : { t: 'Primero completa la validación del núcleo', bloq: true };
      case 'nc_historial': return e.flag('ch6') ? { t: 'ABRIR HISTORIAL RESTRINGIDO', bloq: false } : { t: 'Historial restringido: completa la validación y la verificación final', bloq: true };
      case 'hg_consola': return { t: 'EXAMINAR CONSOLA DEL CIRCUITO', bloq: false }; case 'bajar_tecnico': return { t: 'Escalera al sector técnico (AR-01)', bloq: false };
    }
    return { t: `${it.tipo === 'documento' ? 'LEER' : 'EXAMINAR'} ${it.nombre.toUpperCase()}`, bloq: false };
  }
  private interaccion(_dt: number): void {
    let mejor: Interactivo | null = null, md = 1e9;
    for (const it of this.plano.interactivos) {
      const d = Math.hypot(it.x - this.pos.x, it.z - this.pos.z);
      if (d > it.r || Math.abs(it.y - this.pos.y) > 2.4) continue;
      if (it.id === 'nodo7' && !this.nodo.grupo.visible) continue;
      if (it.tipo === 'puerta' && this.abre(PUERTA_DE[it.id]!)) continue;
      if (d < md) { md = d; mejor = it; }
    }
    this.interAct = mejor;
    if (!mejor) { this.ui.setPrompt(null); this.input.pulso('interactuar'); return; }
    const tp = this.textoPrompt(mejor); this.ui.setPrompt(tp?.t ?? null, tp?.bloq ?? false);
    if (this.input.pulso('interactuar') && tp) { if (tp.bloq) { this.ui.toast(tp.t); this.audio.mal(); } else void this.accion(mejor); }
  }

  private async conPanel<T>(f: () => Promise<T>, anim: string | null = 'examine'): Promise<T> {
    this.modo = 'panel'; this.input.activo = false; this.ui.setPrompt(null); this.panelAnim = anim; this.audio.clic(); this.voces.cancelar();
    this.prota.reproducir(anim ?? 'idle'); this.rotarHacia();
    try { return await f(); } finally { this.panelAnim = null; if (this.modo === 'panel') { this.modo = 'explorar'; this.input.activo = true; this.input.limpiarPulsos(); } this.sincronizarMundo(); }
  }
  private rotarHacia(): void { const it = this.interAct; if (it && it.id !== 'ascensor') { this.yaw = Math.atan2(it.x - this.pos.x, it.z - this.pos.z); this.prota.grupo.rotation.y = this.yaw; } }

  private hooks: A.Hooks = { registro: (i) => { this.audio.ok(); this.mundo.actualizarTablero(this.estado.p.registros); this.ui.setProgreso(this.estado.recuperados); Bus.emit({ t: 'registro', i }); }, tanques: (v) => { this.mundo.setTanques(v); Bus.emit({ t: 'tanques', v }); } };

  private async doc(id: string): Promise<void> {
    const nueva = !this.estado.p.docs.includes(id);
    await this.conPanel(() => A.mostrarDoc(this.ctx, id));
    if (nueva) {
      this.audio.notificar(); this.ui.toast('Documento guardado en «Documentos y pistas».', 3200);
      const linea = NARRA_DOC[id], it = this.plano.interactivos.find((q) => q.id === id);
      // Las líneas breves de exploración INTERRUMPEN cualquier locución pendiente: nunca se acumulan ni se repiten atrasadas.
      if (linea) { if (it) this.enfoque = { x: it.x, y: it.y, z: it.z, t: 2.6 }; void this.voces.decirNarrador(linea, { quien: 'Narrador', interrumpir: true }); }
    }
  }

  private async accion(it: Interactivo): Promise<void> {
    const e = this.estado, id = it.id, ctx = this.ctx;
    /** Misión o práctica: la actividad se abre en panel; al terminar se sincroniza el mundo y se anuncia el capítulo nuevo. */
    const run = async (actId: string, titulo: string, pasos: () => A.Paso[], op: { sinPistas?: boolean } = {}) => {
      if (e.hecha(actId)) { this.ui.toast('Actividad ya completada. Puedes repasarla.', 2200); }
      const antes = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].filter((k) => e.flag(k)));
      const ok = await this.conPanel(() => abrirAsistente(ctx, actId, titulo, pasos(), op));
      this.despuesActividad(ok, antes);
    };
    switch (id) {
      case 'consola_central': {
        if (e.flag('diag')) { this.conPanel(async () => this.ui.informe(), 'examine'); return; }
        const ev = A.evaluacion(ctx, 'diag');
        const ok = await this.conPanel(() => abrirAsistente(ctx, 'diag', 'Diagnóstico inicial · Atrio A-00', ev.pasos, { sinPistas: true, ocultarResultado: true }));
        if (ok) { e.setFlag('diag'); await this.conPanel(() => A.resumenEvaluacion(ctx, 'diag')); this.audio.puerta(); this.ui.toast('Credencial verificada: se abrió el acceso AR-01 (escalera del sector técnico).', 5500); this.sincronizarMundo(); }
        return;
      }
      case 'tablero': { await this.conPanel(() => A.modal(ctx, 'Tablero de registros', `<p>${e.recuperados}/7 registros recuperados. ${e.recuperados === 7 ? 'La serie está completa; falta validarla.' : 'Recupera los registros en el archivo subterráneo.'}</p><p class="nota">Datos simulados con fines educativos.</p>`)); return; }
      case 'nodo7': {
        if (e.flag('ch3') && !e.p.docs.includes('nodo_log')) { await this.doc('nodo_log'); return; }
        this.nodo.proyectar('Registro reconocido:\nID-0417\nSin ayuda activa'); await this.conPanel(() => A.modal(ctx, 'NODO-7', `<p>NODO-7 permanece en silencio. Reconoce tu perfil pero no puede completar el historial.</p><p>Si quieres ayuda opcional, actívala en <b>Configuración → Asistente</b>; entonces aparecerá el botón 🤖 en pantalla.</p>`)); return;
      }
      case 'ascensor': { const a = this.mundo.ascensor; a.destino = a.y < 2.2 ? 4.5 : 0; this.audio.puerta(); this.ui.toast(a.destino > 1 ? 'El ascensor sube a la galería…' : 'El ascensor baja a la planta…', 2200); return; }
      case 'bajar_tecnico': this.ui.toast('Escalera al sector técnico (AR-01) ↓', 2500); return;
      case 'vest_credencial': case 'gal_doc': case 'ar_doc1': case 'ar_doc2': case 'lb_doc1': case 'lb_doc2': case 'lb_pantalla': case 'hid_doc': case 'mt_doc': case 'hg_nota': await this.doc(id); return;
      case 'ar_term1': await run('ar_org', 'Terminal 1 · Misión: recuperar y organizar los registros', () => A.arOrganizar(ctx, this.hooks)); return;
      case 'ar_term2': await run('ar_cmp', 'Terminal 2 · Práctica opcional: tabla frente a representación', () => A.arComparar(ctx)); return;
      case 'ar_term3': await run('ar_est', 'Terminal 3 · Práctica opcional: integridad de los datos', () => A.arEstimacion(ctx)); return;
      case 'lb_mesa': return this.menuLaboratorio();
      case 'hid_consola': return this.menuHidraulica();
      case 'mt_panel': return this.menuMantenimiento();
      case 'carrito': return this.menuCarrito();
      case 'hg_consola': return this.menuCarrito(true);
      case 'nc_val': return this.menuNucleo();
      case 'nc_final': {
        if (!e.hecha('nuc_val')) { this.ui.toast('Primero completa la validación.'); return; }
        const ev = A.evaluacion(ctx, 'final'); const antes = new Set(['ch5']);
        const ok = await this.conPanel(() => abrirAsistente(ctx, 'nuc_final', 'Verificación final · otra serie simulada', ev.pasos, { sinPistas: true, ocultarResultado: true }));
        if (ok) { await this.conPanel(() => A.resumenEvaluacion(ctx, 'final')); this.despuesActividad(true, antes); }
        return;
      }
      case 'nc_historial': return this.finalHistoria();
    }
  }

  private despuesActividad(ok: boolean, antes: Set<string>): void {
    this.sincronizarMundo();
    if (!ok) return;
    const nuevo = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].find((k) => this.estado.flag(k) && !antes.has(k));
    if (!nuevo) { this.av.alCompletarActividad(null, () => this.ctxVoz()); return; }
    this.audio.ok(); const n = Number(nuevo.slice(2)); Bus.emit({ t: 'capitulo', n });
    const msg: Record<string, string> = { ch1: 'Capítulo 1 completado: se abrió el laboratorio (LB-02) en el atrio.', ch2: 'Capítulo 2 completado: se abrió la cámara hidráulica (CH-03).', ch3: 'Capítulo 3 completado: se abrió mantenimiento (MT-04).', ch4: 'Capítulo 4 completado: se restauró la alimentación del hangar.', ch5: 'Capítulo 5 completado: se abrió el núcleo (NC-07) desde la galería.', ch6: 'Capítulo 6 completado: el historial restringido está disponible.' };
    this.ui.toast(msg[nuevo]!, 5500);
    void this.transicionCapitulo(n);
  }
  /** Transición cinematográfica entre capítulos (con «Saltar cinemática»); se reproduce UNA sola vez por partida
   *  (bandera propia) y después el asistente explica qué se desbloqueó. Evita transiciones repetidas y locuciones atrasadas. */
  private async transicionCapitulo(n: number): Promise<void> {
    const bandera = 'cineCap' + n;
    if (this.estado.flag(bandera)) { this.av.alCompletarActividad(null, () => this.ctxVoz()); return; }
    this.estado.setFlag(bandera);
    await new Promise((r) => setTimeout(r, 550));
    if (this.modo === 'explorar' && n >= 1 && n <= 5) { await this.escena('cap' + n); if (n === 4) await this.escena('hangar'); this.entrarExploracion(); }
    this.av.alCompletarActividad(n, () => this.ctxVoz());
  }

  /** Menú compacto de una consola: cada opción lanza una actividad. Se cierra de forma SEGURA con cualquier botón
   *  (opciones, «Cerrar», ✕ o Escape) para que el personaje jamás quede sin controles ( ciclo de vida de paneles). */
  private async menuOpciones(titulo: string, contenido: HTMLElement, items: Array<{ id: string; html: string; dis?: boolean }>): Promise<string | null> {
    let elegido: string | null = null;
    let cerrar = () => { /* se reasigna tras crear el panel */ };
    const lista = h('div', { class: 'opciones' }, ...items.map((x) => h('button', { type: 'button', class: 'opcion', disabled: x.dis || null, onclick: () => { elegido = x.id; cerrar(); } }, h('span', { class: 'marca' }), h('span', { html: x.html }))));
    contenido.append(lista);
    await this.conPanel(async () => {
      await new Promise<void>((res) => {
        // Guardia única: tanto las opciones como el cierre del panel (✕/Cerrar/Escape/alCerrar) convergen aquí SIN recursión.
        let cerrado = false;
        const fin = () => { if (cerrado) return; cerrado = true; p.cerrar(); res(); };
        const p = this.ui.panel(titulo, contenido, [], '', fin);
        cerrar = fin;
      });
    }, 'examine');
    return elegido;
  }

  private async menuLaboratorio(): Promise<void> {
    const e = this.estado;
    const sel = await this.menuOpciones('Mesa de trazado · LB-02', h('div', null, h('p', null, 'La mesa controla el tablero de calibración y el brazo robótico: todo lo que coloques aquí se dibuja también en el mundo.')), [
      { id: 'mision', html: `<b>Misión: reconstruir la gráfica</b> ${e.hecha('lab_mesa') ? '✔' : ''}<br><small>Arrastra los siete puntos y traza la línea de la serie.</small>` },
      { id: 'practica', html: `<b>Práctica opcional: escala e inconsistencia</b> ${e.hecha('lab_extra') ? '✔' : ''}<br><small>Elige la escala correcta y explica por qué la gráfica antigua engañaba.</small>` },
    ]);
    if (sel === 'practica') await this.conPanel(() => abrirAsistente(this.ctx, 'lab_extra', 'Laboratorio · Práctica opcional: escala e inconsistencia', A.labPractica(this.ctx)), 'examine');
    else if (sel === 'mision') { const antes = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].filter((k) => e.flag(k))); const ok = await this.conPanel(() => abrirAsistente(this.ctx, 'lab_mesa', 'Misión: construir la gráfica de la serie', A.labMesa(this.ctx))); this.despuesActividad(ok, antes); }
  }

  private async menuHidraulica(): Promise<void> {
    const e = this.estado, ctx = this.ctx;
    const sel = await this.menuOpciones('Consola hidráulica · CH-03', h('div', null,
      h('p', null, 'Cada válvula mueve un depósito; la gráfica y los depósitos 3D responden al instante.'),
      h('p', { class: 'candado' }, '🔒 Los siete registros originales están protegidos: aquí solo se usan series hipotéticas.')), [
      { id: 'hid_1', html: `<b>Misión: producir las tres tendencias</b> ${e.hecha('hid_1') ? '✔' : ''}<br><small>Controla las válvulas hasta lograr serie creciente, tramo horizontal y ciclo completo.</small>` },
      ...A.EXPERIMENTOS.slice(1).map((x, i) => ({ id: x.id, html: `<b>Práctica opcional: ${x.titulo}</b> ${e.hecha(x.id) ? '✔' : ''}<br><small>${x.objetivo}</small>`, dis: !e.flag('ch3') && i > 1 })),
    ]);
    if (!sel) { this.mundo.setTanques([0.4, 0.4, 0.4, 0.4, 0.4]); return; }
    if (sel === 'hid_1') {
      const antes = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].filter((k) => e.flag(k)));
      const ok = await this.conPanel(() => abrirAsistente(ctx, 'hid_1', 'Misión: producir tendencias con las válvulas', A.hidMision(ctx, this.hooks)), 'examine');
      this.mundo.setTanques([0.4, 0.4, 0.4, 0.4, 0.4]); this.despuesActividad(ok, antes);
      return;
    }
    const k = A.EXPERIMENTOS.findIndex((x) => x.id === sel);
    if (k > 0) await this.conPanel(() => abrirAsistente(ctx, sel!, `Cámara hidráulica · Práctica opcional: ${A.EXPERIMENTOS[k]!.titulo}`, A.hidExperimento(ctx, this.hooks, k)), 'examine');
  }

  private async menuMantenimiento(): Promise<void> {
    const e = this.estado, ctx = this.ctx;
    const sel = await this.menuOpciones('Panel eléctrico · MT-04', h('div', null, h('p', null, 'La alimentación del circuito está desconectada. El mecanismo responde a cada módulo que colocas.')), [
      { id: 'mt_mod', html: `<b>Misión: reparar el mecanismo</b> ${e.hecha('mt_mod') ? '✔' : ''}<br><small>Coloca los módulos de variación en orden y calibra el medidor.</small>` },
      { id: 'mt_clas', html: `<b>Práctica opcional: clasificar las variaciones</b> ${e.hecha('mt_clas') ? '✔' : ''}<br><small>Aumento, disminución o sin cambio en cada intervalo.</small>` },
    ]);
    if (sel === 'mt_mod') { const antes = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].filter((k) => e.flag(k))); const ok = await this.conPanel(() => abrirAsistente(ctx, 'mt_mod', 'Misión: reparar el mecanismo del circuito', A.mtMision(ctx)), 'interact'); this.despuesActividad(ok, antes); }
    else if (sel === 'mt_clas') await this.conPanel(() => abrirAsistente(ctx, 'mt_clas', 'Mantenimiento · Práctica opcional: clasificar variaciones', A.mtClasificar(ctx)), 'interact');
  }

  private async menuNucleo(): Promise<void> {
    const e = this.estado, ctx = this.ctx;
    const sel = await this.menuOpciones('Consola de validación · NC-07', h('div', null, h('p', null, 'El núcleo conserva dos restauraciones de la serie y el historial del cierre. Compara, decide y registra tu veredicto.')), [
      { id: 'nuc_val', html: `<b>Misión: comparar evidencias</b> ${e.hecha('nuc_val') ? '✔' : ''}<br><small>Detecta las inconsistencias y evalúa la afirmación del historial.</small>` },
      { id: 'nuc_practica', html: `<b>Práctica opcional: cálculos y conclusión</b> ${e.hecha('nuc_practica') ? '✔' : ''}<br><small>Extremos, tasa media y conclusión escrita para tu docente.</small>` },
    ]);
    if (sel === 'nuc_val') { const antes = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].filter((k) => e.flag(k))); const ok = await this.conPanel(() => abrirAsistente(ctx, 'nuc_val', 'Misión: comparar evidencias y resolver el misterio', A.nucValidacion(ctx))); this.despuesActividad(ok, antes); }
    else if (sel === 'nuc_practica') await this.conPanel(() => abrirAsistente(ctx, 'nuc_practica', 'Núcleo · Práctica opcional: cálculos y conclusión', A.nucPractica(ctx)));
  }

  /* ---------------- Carrito y recorrido ---------------- */
  private async menuCarrito(soloConsola = false): Promise<void> {
    const e = this.estado, ctx = this.ctx;
    const sel = await this.menuOpciones(soloConsola ? 'Consola del circuito' : 'Carrito experimental', h('div', null,
      h('p', null, 'El riel se generó desde los siete registros: la altura es el nivel (escala constante) y la progresión es el tiempo. Los aros ámbar son registros originales; los tramos turquesa son estimaciones.')), [
      { id: 'guiado', html: `<b>Recorrido guiado</b> ${e.hecha('rec_guiado') ? '✔' : ''}<br><small>Sube, recorre el riel, interpreta la gráfica y llega al núcleo.</small>` },
      { id: 'manual', html: `<b>Modo manual</b><br><small>${e.hecha('rec_guiado') ? 'Acelera y frena tú mismo.' : 'Se desbloquea tras el recorrido guiado.'}</small>`, dis: !e.hecha('rec_guiado') },
      { id: 'refl', html: `<b>Práctica opcional: interpretación</b> ${e.hecha('rec_refl') ? '✔' : ''}<br><small>Qué viste en el recorrido y límites de la interpolación.</small>`, dis: !e.flag('ch5') },
    ]);
    if (sel === 'refl') { await this.conPanel(() => abrirAsistente(ctx, 'rec_refl', 'Recorrido · Práctica opcional: interpretación', A.recReflexion(ctx))); return; }
    if (sel === 'guiado' || sel === 'manual') {
      if (!e.flag('circuitoCine')) { e.setFlag('circuitoCine'); await this.escena('circuito'); this.entrarExploracion(); }
      this.iniciarRecorrido(sel as ModoCarrito);
    }
  }

  private iniciarRecorrido(modo: ModoCarrito): void {
    this.modo = 'recorrido'; this.ride.modo = modo; this.ride.fin = false; this.input.activo = false; this.input.limpiarPulsos(); this.ui.setPrompt(null);
    this.control.reiniciar(modo); this.ride.ultimaGraf = -1; this.ride.ultQuiz = -1; this.ui.rideQuizOcultar();
    this.carrito.grupo.visible = true; this.carrito.grupo.add(this.prota.grupo); this.prota.grupo.position.set(0, 0.22, -0.16); this.prota.grupo.rotation.set(0, 0, 0); this.prota.grupo.visible = true;
    this.prota.reproducir('sit', 0.1); setTimeout(() => { if (this.modo === 'recorrido') this.prota.reproducir('drive', 0.3); }, 650);
    this.ui.mostrarHud(false); this.ui.mostrarTactil(false); this.ui.mostrarRide(true); this.ui.els.rManual!.style.display = modo === 'manual' ? '' : 'none'; this.ui.els.rRep!.style.display = 'none';
    this.ui.els.rPausa!.textContent = '⏸'; this.ride.ico = '⏸'; this.mundo.mostrar('atrio', ['hangar', 'nucleo', 'vestibulo']);
    this.actualizarCarrito(0); this.camPos.copy(this.camera.position);
    Bus.emit({ t: 'carrito', fase: 'inicio' });
    this.ui.toast(modo === 'guiado' ? 'Recorrido guiado: puedes pausar y cambiar de cámara (C) sin reiniciar.' : 'Modo manual: acelera (W/▲) y frena (S/■).', 4500);
  }
  private cambiarCamara(): void { this.ride.camara = this.ride.camara === 'primera' ? 'tercera' : 'primera'; this.audio.clic(); this.prota.grupo.visible = this.ride.camara === 'tercera'; this.ui.toast(this.ride.camara === 'primera' ? 'Cámara: primera persona' : 'Cámara: tercera persona', 1800); }
  /** Pregunta breve sobre el tramo que viene (respuesta con retroalimentación inmediata; sin intentos ni penalización). */
  private quizRiel(k: number): void {
    const reg = DATASET_DISENO.registros, a = reg[k]!, b = reg[k + 1]!;
    const d = Math.round((b.nivel - a.nivel) * 10) / 10, corr = d > 0 ? 0 : d < 0 ? 1 : 2;
    const verbo = d > 0 ? 'sube' : d < 0 ? 'baja' : 'queda horizontal';
    this.ui.rideQuiz(`Registro ● ${a.dia}: ${formatear(a.nivel)} m. ¿Qué hará el riel hacia el ${b.dia.toLowerCase()}?`, ['Sube ▲', 'Baja ▼', 'Se mantiene ＝'], (i) => {
      const bien = i === corr;
      const exp = bien
        ? `Exacto: el nivel pasa de ${formatear(a.nivel)} a ${formatear(b.nivel)} m (${formatear(d, 1, true)} m): ${d === 0 ? 'variación nula' : `el nivel ${d > 0 ? 'aumenta' : 'disminuye'}`}, así que el riel ${verbo}.`
        : `Observa la gráfica: el nivel pasa de ${formatear(a.nivel)} a ${formatear(b.nivel)} m (${formatear(d, 1, true)} m), así que el riel ${verbo} hacia el ${b.dia.toLowerCase()}.`;
      this.ui.rideQuizRespuesta(exp, bien);
      if (bien) this.audio.ok(); else this.audio.clic();
    });
  }
  private actualizarCarrito(dt: number): void {
    const m = this.riel.en(this.control.s); const c = this.carrito.grupo;
    c.position.set(m.x, m.y, m.z); c.rotation.set(-Math.asin(Math.max(-1, Math.min(1, m.ty))), Math.atan2(m.tx, m.tz), 0, 'YXZ');
    c.updateMatrixWorld(true); this.carrito.actualizar(dt, this.control.v, this.modo === 'recorrido');
  }
  private actualizarRecorrido(dt: number): void {
    const inp = this.input; inp.actualizar();
    if (inp.pulso('camara')) this.cambiarCamara(); if (inp.pulso('pausa')) { this.control.pausa = !this.control.pausa; }
    if (inp.pulso('repetir') && this.ride.fin) this.iniciarRecorrido(this.ride.modo);
    inp.consumirCamara();
    const reduc = this.estado.p.ajustes.movReducido;
    this.control.actualizar(dt, { acelerar: inp.acelerar, frenar: inp.frenar });
    this.actualizarCarrito(dt); this.audio.rumble(this.control.pausa ? 0 : this.control.v); this.maq.carritoEstado(this.riel.en(this.control.s).t, this.control.v);
    const m = this.riel.en(this.control.s), c = this.carrito.grupo.position, T = new THREE.Vector3(m.tx, m.ty, m.tz);
    if (this.ride.camara === 'primera') {
      const ojo = new THREE.Vector3(); this.carrito.ojo.getWorldPosition(ojo);
      if (!reduc) ojo.y += Math.sin(this.t * 14) * 0.006 * Math.min(1, this.control.v / 5);
      this.camera.position.lerp(ojo, 1 - Math.exp(-25 * dt)); this.camLook.lerp(new THREE.Vector3(ojo.x + T.x * 10, ojo.y + T.y * 6, ojo.z + T.z * 10), 1 - Math.exp(-6 * dt)); this.camera.up.set(0, 1, 0); this.camera.lookAt(this.camLook);
    } else {
      const des = new THREE.Vector3(c.x - T.x * 5.8, c.y + 2.5 - T.y * 1.5, c.z - T.z * 5.8); const t = this.col.rayo(c.x, c.y + 1, c.z, des.x, des.y, des.z); if (t < 1) des.lerpVectors(new THREE.Vector3(c.x, c.y + 1, c.z), des, Math.max(0.2, t - 0.05));
      this.camPos.lerp(des, 1 - Math.exp(-5 * dt)); this.camera.position.copy(this.camPos); this.camLook.lerp(new THREE.Vector3(c.x + T.x * 3, c.y + 0.9, c.z + T.z * 3), 1 - Math.exp(-8 * dt)); this.camera.lookAt(this.camLook);
    }
    this.prota.actualizar(dt); this.nodo.actualizar(dt, null, null);
    // HUD
    const nivel = this.riel.nivelEn(m.t), reg = Math.abs(m.t - Math.round(m.t)) < 0.04, dia = DATASET_DISENO.registros[Math.round(Math.min(6, Math.max(0, m.t)))]!.dia;
    // Mini-interacción breve en cada registro (exploratoria: nunca cuenta como intento; se puede ignorar)
    const kr = Math.round(m.t);
    if (reg && kr < 6 && kr !== this.ride.ultQuiz && !this.control.pausa) { this.ride.ultQuiz = kr; this.quizRiel(kr); }
    this.ui.els.rVel!.textContent = `${formatear(this.control.v)} m/s`;
    this.ui.els.rEstado!.textContent = this.control.fin ? '■ Llegada' : this.control.pausa ? '⏸ Pausa' : this.ride.modo === 'guiado' ? '▶ Guiado' : '▶ Manual';
    this.ui.els.rLect!.innerHTML = reg ? `<b class="tag reg">● REGISTRADO</b> ${dia}: ${formatear(DATASET_DISENO.registros[Math.round(m.t)]!.nivel)} m` : `<b class="tag est">◌ ESTIMADO</b> ≈ ${formatear(nivel)} m · entre ${DATASET_DISENO.registros[Math.floor(m.t)]!.dia.slice(0, 3)} y ${DATASET_DISENO.registros[Math.min(6, Math.floor(m.t) + 1)]!.dia.slice(0, 3)}`;
    const g = Math.floor(m.t * 8); if (g !== this.ride.ultimaGraf) { this.ride.ultimaGraf = g; this.ui.els.rGraf!.innerHTML = svgGrafica({ ds: DATASET_DISENO, posicion: m.t, curva: true, compacta: true, w: 250, h: 130, yMin: 2, yMax: 4, titulo: 'Posición en la gráfica' }); }
    const ic = this.control.pausa ? '▶' : '⏸'; if (this.ride.ico !== ic) { this.ride.ico = ic; this.ui.els.rPausa!.textContent = ic; }
    if (this.control.fin && !this.ride.fin) this.llegada();
  }
  private async llegada(): Promise<void> {
    this.ride.fin = true; this.audio.rumble(0); this.audio.ok(); this.ui.rideQuizOcultar(); this.ui.els.rRep!.style.display = ''; this.ui.els.rManual!.style.display = 'none';
    const e = this.estado; const antes = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].filter((k) => e.flag(k)));
    if (this.ride.modo === 'guiado') { e.act('rec_guiado'); e.evidencia('rec_guiado', 'recorrido', 'completado'); e.completar('rec_guiado'); } else { e.act('rec_manual'); e.completar('rec_manual'); }
    // La misión del hangar ES el recorrido: al llegar se anuncia el desbloqueo (núcleo) sin cuestionarios adicionales.
    this.despuesActividad(true, antes);
    this.ui.toast('Llegada a la plataforma. Puedes repetir el recorrido o salir del carrito.', 4000);
  }
  /** Sale del carrito: a la plataforma de llegada si el recorrido terminó; si no, a la de salida. */
  private salirRecorrido(silencioso = false, llegada = false): void {
    if (this.modo !== 'recorrido') return;
    this.audio.rumble(0); Bus.emit({ t: 'carrito', fase: 'fin' }); this.maq.carritoEstado(0, 0); this.ui.rideQuizOcultar(); this.carrito.grupo.remove(this.prota.grupo); this.scene.add(this.prota.grupo); this.prota.reproducir('stand', 0.1);
    const fin = llegada || this.ride.fin; const p = fin && this.control.fin ? this.plano.llegada : this.plano.salida;
    this.ponerProta(p.x, p.y, p.z, fin ? Math.PI * 0.5 : Math.PI * 1.5); this.camYaw = this.yaw - Math.PI;
    if (!fin) { this.carrito.grupo.position.set(0, -50, 0); }
    this.control.pausa = true; this.carrito.grupo.visible = fin; this.camPos.copy(this.camera.position); this.camera.up.set(0, 1, 0);
    if (!silencioso) this.entrarExploracion(); else { this.modo = 'panel'; this.ui.mostrarRide(false); this.ui.mostrarHud(true); }
    this.zonaId = null; this.tZona = 0; this.actualizarZona();
    if (!fin) { /* el carrito vuelve a su posición de salida */ this.control.reiniciar('guiado'); this.actualizarCarrito(0); this.carrito.grupo.visible = true; }
    // Registro de cierre: al bajarse en la plataforma de llegada se lee el documento (desde exploración, sin romper el recorrido)
    if (fin && !silencioso && !this.estado.p.docs.includes('llegada')) void this.doc('llegada');
    setTimeout(() => { this.prota.reproducir('idle', 0.3); }, 700);
  }

  /* ---------------- Final de la historia ---------------- */
  private async finalHistoria(): Promise<void> {
    const e = this.estado;
    if (e.flag('historial') && e.flag('epilogo')) { await this.conPanel(() => A.modal(this.ctx, 'Historial recuperado', `<p><b>HISTORIAL RECUPERADO. RESPONSABLE IDENTIFICADO: USTED.</b></p><p>Las pistas reunidas: ${e.p.pistasVistas.length}/8. Puedes revisarlas en «Documentos y pistas».</p>`)); return; }
    this.ui.setPrompt(null);
    await this.escena('revelacion'); e.setFlag('historial');
    await this.escena('epilogo'); e.setFlag('epilogo'); this.sincronizarMundo();
    this.entrarExploracion(); this.ponerProta(0, 4.5, -15.2, Math.PI);
    this.ui.fundido(0, 400);
    await this.conPanel(() => A.modal(this.ctx, 'Fin · Sesión 08 sin clasificar', `<p>Reconstruiste la serie, verificaste el circuito y descubriste quién ordenó el cierre. <b>Los datos no cuentan necesariamente la historia que queremos ver: hay que aprender a interpretarlos.</b></p><p>Puedes abrir el informe para revisar tu desempeño y exportarlo para tu docente.</p>`, 'Seguir explorando', [h('button', { class: 'btn sec', type: 'button', onclick: () => this.ui.informe() }, '📊 Ver informe')]), null);
  }

  /* ---------------- Modo de pruebas (progreso independiente de la partida educativa) ---------------- */
  private dbgFrames = 0; private dbgAcc = 0;
  readonly accPruebas: AccPruebas = {
    activo: () => this.estado.enPruebas, actual: () => this.presetActual, desbloqueado: () => this.desbloqueoTotal, fps: () => this.dbg,
    ir: (id) => { void this.irAPrueba(id); },
    siguiente: () => { const i = PRUEBAS.findIndex((p) => p.id === this.presetActual), sig = PRUEBAS[i + 1]; if (!sig) { this.ui.toast('Ya estás en el último punto de la historia.'); return; } void this.irAPrueba(sig.id); },
    reiniciarCap: () => { void this.irAPrueba(this.presetActual); },
    saltarAct: () => { const antes = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].filter((k) => this.estado.flag(k))); const a = saltarActividad(this.estado); this.ui.toast(a ? `Actividad «${a}» marcada solo en el progreso de pruebas.` : 'No quedan actividades por saltar.', 3500); this.despuesActividad(!!a, antes); },
    cine: (n) => { void this.reproducirCine(n); },
    carrito: () => { void this.irAPrueba('cap5').then(() => { this.iniciarRecorrido('guiado'); }); },
    camaras: () => { if (this.modo === 'explorar') { if (!this.fp && !this.camAlta) { this.alternarCamaraExplora(); } else if (this.fp) { this.alternarCamaraExplora(); this.camAlta = true; this.ui.toast('Cámara elevada', 1600); } else { this.camAlta = false; this.ui.toast('Cámara en tercera persona', 1600); } } else this.ui.toast('Entra primero en un capítulo para probar las cámaras.'); },
    desbloquear: (v) => { this.desbloqueoTotal = v; this.sincronizarMundo(); this.ui.toast(v ? 'Habitaciones desbloqueadas temporalmente.' : 'Puertas según el progreso.', 2500); return v; },
    objetivo: () => { const o = objetivoActual(this.estado), z = this.plano.zonas.find((q) => q.id === o.zona); return `${o.texto}\n[${o.clave}] · ${z ? `${z.codigo} ${z.nombre}` : o.zona} · objeto: ${o.objetivoId}`; },
    posicion: () => { this.colocarCerca(objetivoActual(this.estado).objetivoId); this.entrarExploracion(); this.ui.toast('Posición restablecida junto al objetivo.', 2200); },
    stats: (v) => { this.dbg = v; },
    zonas: () => this.plano.zonas.map((z) => [z.id, `${z.codigo} · ${z.nombre}`] as [string, string]),
    habitacion: (id) => this.irAHabitacion(id),
    actividad: (id) => { void this.irAActividad(id); },
    completarCap: () => { const antes = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'].filter((k) => this.estado.flag(k))); const n = completarCapituloActual(this.estado); this.ui.toast(n ? `Capítulo ${n} completado SOLO en el progreso de pruebas.` : 'No hay un capítulo en curso que completar.', 3500); this.despuesActividad(n > 0, antes); },
    maquinaria: () => { void this.demostrarMaquinaria(); },
    probarVoz: (c) => { void this.voces.probar(c); },
    perfil: (c) => { const aj = this.estado.p.ajustes; aj.calidad = c; aj.grafico = grafico(c); this.aplicarAjustes(); this.ui.toast(`Perfil gráfico: ${PERFILES[c].nombre}`, 2000); },
    salir: () => this.salirPruebas(),
  };
  abrirPruebas(): void {
    if (!this.estado.enPruebas) {
      if (this.modo === 'explorar' || this.modo === 'panel') this.estado.p.pos = { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw };
      this.estado.entrarPruebas(); prepararPrueba(this.estado, 'atrio'); this.av.reiniciar(); this.ui.pruebasInd(true);
    }
    this.ui.panelPruebas(this.accPruebas);
  }
  private resetMundoEstado(): void {
    this.puertaAbierta.clear(); this.col.abiertas.clear(); const p = this.estado.p; if (p.flags.porton || p.flags.intro) { this.col.abiertas.add('porton'); this.puertaAbierta.add('porton'); }
    this.mundo.setTanques([0.4, 0.4, 0.4, 0.4, 0.4]); this.zonaId = null; this.sincronizarMundo();
  }
  /** Coloca al personaje junto a un objeto interactivo, en un punto libre de su misma habitación. */
  private colocarCerca(objId?: string): void {
    const it = this.plano.interactivos.find((i) => i.id === objId); if (!it) { this.ponerProta(0, 0, 8.5, Math.PI); return; }
    for (let r = 1.5; r <= 4.4; r += 0.4) for (let a = 0; a < 24; a++) {
      const x = it.x + Math.cos((a / 24) * Math.PI * 2) * r, z = it.z + Math.sin((a / 24) * Math.PI * 2) * r, gy = this.col.suelo(x, z, it.y, 0.5);
      if (gy !== null && !this.col.bloquea(x, z, 0.4, gy) && zonaDe(this.plano, x, gy + 0.3, z)?.id === it.zona) { this.ponerProta(x, gy, z, Math.atan2(it.x - x, it.z - z)); this.seguro = { x, y: gy, z }; return; }
    }
    this.ponerProta(it.x, it.y, it.z, Math.PI);
  }
  private async irAPrueba(id: string): Promise<void> {
    if (!this.estado.enPruebas) return;
    this.voces.cancelar(); if (this.cine) this.omitirEscena(); if (this.modo === 'recorrido') this.salirRecorrido(true);
    const def = prepararPrueba(this.estado, id); this.presetActual = def.id; this.av.reiniciar(); this.desbloqueoTotal = false;
    this.ui.cerrarPaneles(); this.ui.els.menu!.hidden = true; this.resetMundoEstado();
    if (def.id === 'prologo') { this.ponerProta(0, 0, 50, Math.PI); await this.escena('intro'); this.ponerProta(0, 0, 25.5, Math.PI); this.entrarExploracion(); return; }
    if (def.pos) { this.ponerProta(...def.pos); this.entrarExploracion(); return; }
    this.colocarCerca(def.objetivoId); this.entrarExploracion();
    if (def.id === 'epilogo') { await this.escena('epilogo'); this.estado.setFlag('epilogo'); this.sincronizarMundo(); this.entrarExploracion(); this.ponerProta(0, 4.5, -15.2, Math.PI); }
  }
  private irAHabitacion(id: string): void {
    if (!this.estado.enPruebas) return;
    this.voces.cancelar(); if (this.cine) this.omitirEscena(); if (this.modo === 'recorrido') this.salirRecorrido(true);
    this.desbloqueoTotal = true; this.ui.cerrarPaneles(); this.ui.els.menu!.hidden = true;
    for (const p of ['porton']) { this.puertaAbierta.add(p); this.col.abiertas.add(p); }
    this.estado.setFlag('intro'); this.estado.setFlag('nodoIntro'); this.sincronizarMundo();
    const it = this.plano.interactivos.find((i) => i.zona === id && i.tipo !== 'puerta') ?? this.plano.interactivos.find((i) => i.zona === id);
    if (it) this.colocarCerca(it.id); else { const z = this.plano.zonas.find((q) => q.id === id), r = z?.rects[0]; if (r) this.ponerProta((r[0] + r[2]) / 2, z!.y0 < 0 ? z!.y0 : 0, (r[1] + r[3]) / 2, Math.PI); }
    this.entrarExploracion(); this.ui.toast(`Habitación ${id}: puertas desbloqueadas temporalmente.`, 2600);
  }
  private async irAActividad(id: string): Promise<void> {
    if (!this.estado.enPruebas) return;
    this.voces.cancelar(); if (this.cine) this.omitirEscena(); if (this.modo === 'recorrido') this.salirRecorrido(true);
    const def = prepararActividad(this.estado, id); this.presetActual = 'cap' + def.capitulo; this.av.reiniciar(); this.desbloqueoTotal = false;
    this.ui.cerrarPaneles(); this.ui.els.menu!.hidden = true; this.resetMundoEstado();
    this.colocarCerca(def.objetivoId); this.entrarExploracion();
    this.ui.toast(`Actividad lista: acércate a «${this.plano.interactivos.find((i) => i.id === def.objetivoId)?.nombre ?? def.objetivoId}» (la línea guía te lleva).`, 4500);
  }
  /** Activa los mecanismos con datos de demostración (solo vista previa; no cuenta como intento ni respuesta). */
  private async demostrarMaquinaria(): Promise<void> {
    if (!this.estado.enPruebas) return;
    await this.irAActividad('hid_1'); this.desbloqueoTotal = true; this.sincronizarMundo();
    const niveles = this.col ? [2.1, 3.4, 2.8, 3.9, 2.5, 3.2, 3.0] : [];
    niveles.forEach((n, d) => window.setTimeout(() => { if (this.estado.enPruebas) Bus.emit({ t: 'punto', dia: d, nivel: n }); }, 600 + d * 450));
    for (let k = 0; k <= 10; k++) window.setTimeout(() => { if (this.estado.enPruebas) { const f = k / 10; Bus.emit({ t: 'tanques', v: [0.2 + 0.6 * f, 0.8 - 0.5 * f, 0.4 + 0.4 * f, 0.9 - 0.7 * f, 0.3 + 0.5 * f] }); } }, 400 + k * 300);
    Bus.emit({ t: 'carrito', fase: 'prep' }); this.audio.puerta();
    this.ui.toast('Demostración de maquinaria: puntos del brazo, depósitos y hangar con datos de ejemplo.', 4500);
  }
  private async reproducirCine(n: string): Promise<void> {
    if (!ESCENAS[n]) return; this.ui.cerrarPaneles(); this.ui.els.menu!.hidden = true;
    if (this.modo === 'menu' || this.modo === 'carga') { this.ponerProta(0, 0, 8.5, Math.PI); this.resetMundoEstado(); }
    await this.escena(n); this.entrarExploracion(); this.sincronizarMundo();
  }
  /** Sale del modo de pruebas y restaura la partida educativa EXACTAMENTE como estaba (el progreso real nunca se modificó). */
  private salirPruebas(): void {
    if (!this.estado.enPruebas) return;
    this.voces.cancelar(); if (this.cine) this.omitirEscena(); if (this.modo === 'recorrido') this.salirRecorrido(true);
    this.desbloqueoTotal = false; this.dbg = false; this.estado.salirPruebas(); this.ui.pruebasInd(false); this.ui.cerrarPaneles();
    this.modo = 'menu'; this.input.activo = false; this.ui.mostrarHud(false); this.ui.mostrarTactil(false); this.prota.grupo.visible = false; this.camera.fov = this.fovBase; this.camera.updateProjectionMatrix(); this.enfoque = null;
    // Los ajustes (perfil gráfico, volumen, teclados, cámara) se probaron en el sandbox: se reaplican los reales SIN reiniciar.
    this.fp = false; this.camAlta = false; this.aplicarAjustes();
    this.resetMundoEstado(); this.mundo.mostrar(null); this.av.reiniciar(); this.ui.menuPrincipal(this.listo, 'Saliste del modo de pruebas: tu partida educativa se restauró exactamente como estaba.');
  }
  private dbgActualizar(dt: number): void {
    const el = this.ui.els.dbg!; if (!this.dbg) { el.hidden = true; return; }
    el.hidden = false; this.dbgFrames++; this.dbgAcc += dt; this.dbgT += dt; if (this.dbgT < 0.5) return;
    const fps = this.dbgFrames / Math.max(1e-3, this.dbgAcc), i = this.renderer.info; el.textContent = `FPS ${fps.toFixed(0)} · cuadro ${(1000 / Math.max(1, fps)).toFixed(1)} ms · △ ${i.render.triangles} · dibujos ${i.render.calls} · habitaciones ${this.mundo.zonasCargadas.length}`;
    this.dbgT = 0; this.dbgFrames = 0; this.dbgAcc = 0;
  }
  /** Contenidos/2D: pausa o reanuda el mundo 3D (no se renderiza mientras se usan). */
  pausar3D(v: boolean): void { this.pausa3D = v; if (!v) this.last = performance.now(); }

  /* ---------------- Bucle ---------------- */
  private last = performance.now();
  private tick = (now: number): void => {
    requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    // Sin render ni actualizaciones 3D: pestaña oculta, contexto perdido, modo 2D o bitácora abierta
    if (this.oculta || this.perdido || this.pausa3D || this.hubAbierto) return;
    this.t += dt;
    try {
      switch (this.modo) {
        case 'menu': this.actualizarMenu(dt); break;
        case 'cine': this.actualizarCine(dt); break;
        case 'explorar': case 'panel': this.actualizarExploracion(dt); break;
        case 'recorrido': this.actualizarRecorrido(dt); break;
      }
      const foco = this.modo === 'recorrido' ? this.carrito.grupo.position : this.modo === 'cine' || this.modo === 'menu' ? this.camera.position : new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z);
      this.mundo.actualizar(dt, this.t, foco, this.modo === 'menu' || this.modo === 'cine' ? 'atrio' : this.zonaId);
      { const aj = this.estado.p.ajustes, gr = resolverGrafico(aj.calidad, aj.grafico); this.maq.actualizar(dt, this.t, this.mundo.zonasVisibles(), foco, { deco: aj.calidad === 'baja' || aj.movReducido ? 0.5 : 1, efectos: gr.efectos }); }
      this.av.actualizar(dt, this.ctxVoz());
      if (this.modo === 'panel' || this.modo === 'explorar' || this.modo === 'recorrido') this.audio.actualizar(dt);
      this.guia.actualizar(dt, this.t, { x: this.pos.x, y: this.pos.y, z: this.pos.z }, this.modo === 'explorar', this.estado.p.ajustes.movReducido);
      this.orientacion(); this.medirFps(dt); this.dbgActualizar(dt);
    } catch (e) { console.error(e); }
    this.renderer.render(this.scene, this.camera);
  };
  private actualizarMenu(dt: number): void {
    const a = this.t * 0.07; this.camera.position.set(Math.cos(a) * 11, 5.5 + Math.sin(this.t * 0.11) * 1.4, Math.sin(a) * 9 + 1); this.camera.lookAt(0, 6.5, 0);
    this.nodo.actualizar(dt, null, null); this.audio.actualizar(dt);
  }
  private orientacion(): void {
    const o = this.ui.els.orient!; const vertical = window.innerHeight > window.innerWidth;
    const debe = this.tactil && vertical && (this.modo === 'explorar' || this.modo === 'recorrido' || this.modo === 'cine');
    if (!debe) { o.hidden = true; if (!vertical) delete o.dataset.omitido; return; }
    o.hidden = o.dataset.omitido === '1';
  }
  private medirFps(dt: number): void {
    if (this.modo !== 'explorar' && this.modo !== 'recorrido') return;
    this.fpsAcc += dt; this.fpsN++; this.fpsT += dt;
    if (this.fpsT > 6) {
      const fps = this.fpsN / this.fpsAcc, aj = this.estado.p.ajustes;
      // Objetivo ≈ 30 FPS: si se mide menos de ~26 FPS sostenidos se baja un nivel de calidad (nunca se afirma un FPS no medido)
      if (fps < 26 && aj.calidad !== 'baja' && this.autoBajada < 2) { this.autoBajada++; aj.calidad = aj.calidad === 'alta' ? 'media' : 'baja'; aj.grafico = grafico(aj.calidad); this.aplicarAjustes(); this.ui.toast(`Rendimiento bajo (${Math.round(fps)} FPS medidos): calidad ${aj.calidad === 'baja' ? 'optimizada' : 'equilibrada'}. Puedes cambiarla en Configuración.`, 6000); }
      this.fpsAcc = 0; this.fpsN = 0; this.fpsT = 0;
    }
  }
}
