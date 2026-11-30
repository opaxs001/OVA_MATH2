import * as THREE from 'three';
import { Navegador, type P3 } from './Navegador';

/**
 * Línea guía: proyección tecnológica sobre el suelo hacia el objetivo actual (no una línea recta flotante).
 *  - Hilera de chevrones (InstancedMesh) + carril punteado tenue (InstancedMesh): 2 llamadas de dibujo, sin luces ni sombras.
 *  - Respeta puertas bloqueadas y paredes (ver Navegador). Se recalcula solo si cambia el objetivo, se aleja de la ruta o cambian las puertas.
 *  - Se detiene ante un cambio de nivel (ascensor) y expone la indicación («ascensor», «escalera») para el asistente de voz.
 *  - Marcador discreto del objeto: anillo, haz, nombre, distancia aproximada e indicador de interacción. Desaparece al llegar.
 */
const N = 26, SEP = 1.35, ALCANCE = N * SEP, ND = 70, SEPD = 0.5;
export interface Destino extends P3 { nombre?: string; r?: number }
export type Indicacion = 'ascensor' | 'escalera-sube' | 'escalera-baja' | null;

export class LineaGuia {
  readonly malla: THREE.InstancedMesh; private readonly carril: THREE.InstancedMesh;
  private ruta: { pts: P3[]; len: number[] } | null = null;
  private destino: Destino | null = null; private origenRuta: P3 | null = null; private firmaPuertas = '';
  private activa = true; private tRecalc = 0; private fase = 0;
  private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly p = new THREE.Vector3(); private readonly s = new THREE.Vector3(); private readonly e = new THREE.Euler();
  private readonly nav: Navegador;
  private readonly marca = new THREE.Group(); private readonly anillo: THREE.Mesh; private readonly haz: THREE.Mesh; private readonly etq: THREE.Sprite; private cv: HTMLCanvasElement | null = null; private tex: THREE.CanvasTexture | null = null; private etqTxt = '';
  restante = 0; indicacion: Indicacion = null; bloqueada = false; llegado = false; distancia = 0; siguiente: P3 | null = null;
  /** Se invoca una vez al llegar al destino (la guía desaparece). */
  onLlegada: (() => void) | null = null;

  constructor(nav: Navegador, scene: THREE.Scene) {
    this.nav = nav;
    const sh = new THREE.Shape(); sh.moveTo(0, 0.36); sh.lineTo(0.3, -0.18); sh.lineTo(0.3, -0.34); sh.lineTo(0, 0.02); sh.lineTo(-0.3, -0.34); sh.lineTo(-0.3, -0.18); sh.closePath();
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xe5a84b, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.malla = new THREE.InstancedMesh(g, mat, N); this.malla.frustumCulled = false; this.malla.renderOrder = 4; this.malla.visible = false; this.malla.count = 0;
    const gd = new THREE.PlaneGeometry(0.1, 0.26); gd.rotateX(-Math.PI / 2);
    this.carril = new THREE.InstancedMesh(gd, new THREE.MeshBasicMaterial({ color: 0x2ab7bd, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), ND);
    this.carril.frustumCulled = false; this.carril.renderOrder = 3; this.carril.visible = false; this.carril.count = 0;
    // marcador del objeto
    this.anillo = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe5a84b, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    this.haz = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xe5a84b, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    this.haz.position.y = 1.2;
    this.etq = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0.92 })); this.etq.scale.set(2.6, 0.65, 1); this.etq.position.y = 2.7; this.etq.renderOrder = 6;
    this.marca.add(this.anillo, this.haz, this.etq); this.marca.visible = false;
    scene.add(this.malla, this.carril, this.marca);
  }

  fijarActiva(v: boolean): void { this.activa = v; if (!v) { this.malla.visible = false; this.carril.visible = false; this.marca.visible = false; } }
  /** Cambia el objetivo (null = sin guía). Reinicia la ruta, el estado de llegada y las indicaciones. */
  fijarDestino(d: Destino | null): void {
    const igual = d && this.destino && Math.hypot(d.x - this.destino.x, d.z - this.destino.z) < 0.01 && Math.abs(d.y - this.destino.y) < 0.01;
    this.destino = d; this.ruta = null; this.origenRuta = null; this.tRecalc = 0; this.bloqueada = false; this.indicacion = null; this.siguiente = null; this.etqTxt = '';
    if (!igual) this.llegado = false;
    if (!d) { this.malla.visible = false; this.carril.visible = false; this.marca.visible = false; }
  }
  /** Punto de la ruta ≈4 m por delante del jugador (para indicaciones espaciales del asistente). */
  puntoAdelante(): P3 | null { return this.siguiente ? { ...this.siguiente } : null; }

  private dibujarEtiqueta(txt: string, sub: string, interactuar: boolean): void {
    const k = txt + '|' + sub + '|' + interactuar; if (k === this.etqTxt) return; this.etqTxt = k;
    if (typeof document === 'undefined') return; // pruebas en Node: sin lienzo
    if (!this.cv) { this.cv = document.createElement('canvas'); this.cv.width = 320; this.cv.height = 80; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; const m = this.etq.material; m.map = this.tex; m.needsUpdate = true; }
    const c = this.cv.getContext('2d')!; c.clearRect(0, 0, 320, 80);
    c.fillStyle = 'rgba(7,22,27,.78)'; c.strokeStyle = interactuar ? '#E5A84B' : '#2ab7bd'; c.lineWidth = 3; c.beginPath(); c.roundRect(4, 6, 312, 68, 14); c.fill(); c.stroke();
    c.fillStyle = '#F0F0E8'; c.font = '700 24px system-ui,sans-serif'; c.textAlign = 'center'; c.fillText(txt.length > 24 ? txt.slice(0, 23) + '…' : txt, 160, 38);
    c.fillStyle = interactuar ? '#E5A84B' : '#9fd8dc'; c.font = '600 20px system-ui,sans-serif'; c.fillText(sub, 160, 62); this.tex!.needsUpdate = true;
  }

  actualizar(dt: number, t: number, jugador: P3, visible: boolean, reducido: boolean): void {
    const base = visible && this.activa && !!this.destino;
    if (!base) { this.malla.visible = false; this.carril.visible = false; this.marca.visible = false; if (!this.destino) this.siguiente = null; return; }
    const d = this.destino!, dh0 = Math.hypot(jugador.x - d.x, jugador.z - d.z), rr = d.r ?? 2;
    if (this.llegado && (dh0 > rr + 6 || Math.abs(jugador.y - d.y) > 3.5)) { this.llegado = false; this.tRecalc = 0; this.ruta = null; this.origenRuta = null; }
    if (this.llegado) { // llegó: la ruta desaparece; queda solo el marcador con el indicador de interacción
      this.malla.visible = false; this.carril.visible = false; this.marca.visible = Math.abs(jugador.y - d.y) < 3; if (this.marca.visible) this.actualizarMarca(t, jugador, true); return;
    }
    // puertas: si cambió su estado de desbloqueo, la ruta se invalida
    const fp = this.nav.huella; if (fp !== this.firmaPuertas) { this.firmaPuertas = fp; this.ruta = null; this.origenRuta = null; this.tRecalc = 0; }
    this.tRecalc -= dt;
    const lejos = this.origenRuta ? Math.hypot(jugador.x - this.origenRuta.x, jugador.z - this.origenRuta.z) > 3.2 || Math.abs(jugador.y - this.origenRuta.y) > 1.5 : true;
    if (this.tRecalc <= 0 && (lejos || !this.ruta)) {
      this.tRecalc = 1.2; this.origenRuta = { x: jugador.x, y: jugador.y, z: jugador.z };
      const r = this.nav.ruta(jugador, d); this.ruta = r ? this.nav.suavizar(r) : null; this.bloqueada = !r;
    }
    const dh = Math.hypot(jugador.x - d.x, jugador.z - d.z); this.distancia = dh;
    // llegada: dentro del radio de interacción (o muy cerca) y al mismo nivel → la guía desaparece
    if (dh < Math.max(1.4, (d.r ?? 2) * 0.85) && Math.abs(jugador.y - d.y) < 2.2) { this.llegado = true; this.malla.visible = false; this.carril.visible = false; this.marca.visible = true; this.actualizarMarca(t, jugador, true); this.onLlegada?.(); return; }
    const R = this.ruta; if (!R || R.pts.length < 2) { this.malla.visible = false; this.carril.visible = false; this.marca.visible = false; this.siguiente = null; return; }
    // punto de la ruta más cercano al jugador
    let k = 0, md = 1e9; for (let i = 0; i < R.pts.length; i++) { const dd = (R.pts[i]!.x - jugador.x) ** 2 + (R.pts[i]!.z - jugador.z) ** 2 + (R.pts[i]!.y - jugador.y) ** 2 * 4; if (dd < md) { md = dd; k = i; } }
    const s0 = R.len[k]!; let total = R.len[R.len.length - 1]!; this.restante = total - s0;
    // cambio de nivel por delante: la línea se corta en el ascensor y se anuncia
    this.indicacion = null; let corte = -1;
    for (let i = k + 1; i < R.pts.length; i++) { if (R.pts[i]!.lift) { corte = i; this.indicacion = 'ascensor'; break; } }
    if (corte >= 0) total = R.len[corte - 1] ?? R.len[corte]!;
    else { let i2 = k; while (i2 < R.pts.length - 1 && R.len[i2]! - s0 < 7) i2++; const dy = R.pts[i2]!.y - R.pts[k]!.y; if (Math.abs(dy) > 0.6) this.indicacion = dy > 0 ? 'escalera-sube' : 'escalera-baja'; }
    // siguiente punto de referencia (≈4 m por delante) para indicaciones espaciales
    { let i3 = k; while (i3 < R.pts.length - 1 && R.len[i3]! - s0 < 4) i3++; this.siguiente = R.pts[corte >= 0 ? Math.min(i3, corte) : i3] ?? null; }
    const mismoNivel = Math.abs(jugador.y - d.y) < 3;
    if (this.restante < 2.6 && corte < 0) { this.malla.visible = false; this.carril.visible = false; this.marca.visible = mismoNivel; if (mismoNivel) this.actualizarMarca(t, jugador, false); return; }
    this.fase = reducido ? 0 : (t * 1.1) % 1;
    let n = 0, idx = k;
    for (let j = 0; j < N; j++) {
      const s = s0 + 1.2 + (j + this.fase) * SEP; if (s > total - (corte >= 0 ? 0.3 : 1.0)) break;
      while (idx < R.pts.length - 2 && R.len[idx + 1]! < s) idx++;
      const a = R.pts[idx]!, b = R.pts[idx + 1]!; if (b.lift) break;
      const seg = Math.max(1e-4, R.len[idx + 1]! - R.len[idx]!), u = Math.min(1, Math.max(0, (s - R.len[idx]!) / seg));
      this.p.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + 0.07, a.z + (b.z - a.z) * u);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z); this.e.set(0, yaw + Math.PI, 0); this.q.setFromEuler(this.e);
      const fade = Math.min(1, (s - s0 - 1.0) / 2.5, (ALCANCE - (s - s0)) / 5); const sc = 0.55 + 0.45 * Math.max(0.1, fade);
      this.s.set(sc, 1, sc); this.m.compose(this.p, this.q, this.s); this.malla.setMatrixAt(n++, this.m);
    }
    this.malla.count = n; this.malla.instanceMatrix.needsUpdate = true; this.malla.visible = n > 0;
    // carril punteado tenue entre chevrones (proyección sobre el suelo)
    let nd = 0; idx = k;
    for (let j = 0; j < ND; j++) {
      const s = s0 + 0.6 + j * SEPD; if (s > total - 0.6 || s - s0 > ALCANCE * 0.75) break;
      while (idx < R.pts.length - 2 && R.len[idx + 1]! < s) idx++;
      const a = R.pts[idx]!, b = R.pts[idx + 1]!; if (b.lift) break;
      const seg = Math.max(1e-4, R.len[idx + 1]! - R.len[idx]!), u = Math.min(1, Math.max(0, (s - R.len[idx]!) / seg));
      this.p.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + 0.045, a.z + (b.z - a.z) * u); this.e.set(0, Math.atan2(b.x - a.x, b.z - a.z), 0); this.q.setFromEuler(this.e);
      this.s.set(1, 1, 1); this.m.compose(this.p, this.q, this.s); this.carril.setMatrixAt(nd++, this.m);
    }
    this.carril.count = nd; this.carril.instanceMatrix.needsUpdate = true; this.carril.visible = nd > 0;
    this.marca.visible = mismoNivel; if (mismoNivel) this.actualizarMarca(t, jugador, false);
  }

  private actualizarMarca(t: number, jugador: P3, cerca: boolean): void {
    const d = this.destino!; this.marca.position.set(d.x, d.y, d.z);
    const pulso = 1 + 0.12 * Math.sin(t * 3); this.anillo.scale.set(pulso, 1, pulso); (this.anillo.material as THREE.MeshBasicMaterial).opacity = cerca ? 0.95 : 0.65;
    const dist = Math.hypot(jugador.x - d.x, jugador.z - d.z), metros = dist < 10 ? Math.round(dist) : Math.round(dist / 5) * 5;
    this.dibujarEtiqueta(d.nombre ?? 'Objetivo', cerca ? '✋ Pulsa «Interactuar»' : `≈ ${metros} m`, cerca);
  }

  /** Libera TODOS los recursos propios: geometrías, materiales (incluidos los del marcador) y la textura de la etiqueta. */
  liberar(): void {
    for (const o of [this.malla, this.carril]) { o.removeFromParent(); o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.dispose(); }
    this.marca.removeFromParent();
    this.anillo.geometry.dispose(); (this.anillo.material as THREE.Material).dispose();
    this.haz.geometry.dispose(); (this.haz.material as THREE.Material).dispose();
    this.etq.material.map = null; this.etq.material.dispose();
    this.tex?.dispose(); this.tex = null; this.cv = null;
  }
}
