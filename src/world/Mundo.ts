import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pantallaTex, textura } from '../engine/Texturas';
import { ambientar, type LoteLike } from './Ambientacion';
import type { Grafico, Calidad } from '../engine/Perfiles';
import type { Caja, Plano, Suelo, ZonaDef } from './Plano';
import type { Colisiones } from './Colisiones';
import { DATASET_DISENO } from '../coaster/Dataset';
import { formatear } from '../pedagogy/MathEngine';

/**
 * Construcción del CES-07 a partir del Plano. Optimización: geometrías estáticas FUSIONADAS por material y zona,
 * materiales y texturas compartidos, carga progresiva por zona y visibilidad por vecindad (Doc. 4 §7–8).
 */
interface MatDef { color: number; tex?: string; opacity?: number; basic?: boolean; rep?: number }
const MATS: Record<string, MatDef> = {
  hormigon: { color: 0x93a09e, tex: 'hormigon' }, pared: { color: 0x3f7884, tex: 'panel' }, fachada: { color: 0x2f6a75, tex: 'panel' },
  piso: { color: 0x72868a, tex: 'tile' }, pisoTech: { color: 0x4a6168, tex: 'tile' }, techo: { color: 0x33474f, tex: 'panel' },
  metal: { color: 0xcad4d1, tex: 'metal' }, metalOx: { color: 0xc09b73, tex: 'oxido' }, metalPared: { color: 0x66808a, tex: 'panel' },
  vidrio: { color: 0x8fdde0, opacity: 0.2 }, puerta: { color: 0xd8dfe0, tex: 'puerta', rep: 1 }, baranda: { color: 0xe0b45a, tex: 'metal' },
  madera: { color: 0xa88661, tex: 'madera' }, jardinera: { color: 0x4f7a55, tex: 'hormigon' }, tablero: { color: 0x1d2b31 },
  mesaTrazado: { color: 0x3e7a80, tex: 'panel' }, estanteria: { color: 0x6a8089, tex: 'metal' }, archivador: { color: 0x7d9199, tex: 'metal' },
  terminal: { color: 0x34434a, tex: 'metal' }, panel: { color: 0x4a5a61, tex: 'panel' }, rack: { color: 0x2d3d44, tex: 'panel' },
  tanque: { color: 0x8fdde0, opacity: 0.22 }, reja: { color: 0x33444b, tex: 'metal' }, papel: { color: 0xf0f0e8 },
  luzAmbar: { color: 0xe5a84b, basic: true }, luzTurq: { color: 0x2ab7bd, basic: true }, luzBlanca: { color: 0xf0f0e8, basic: true },
  cobre: { color: 0xb87a45, tex: 'metal' }, cable: { color: 0x11171a }, verdeLab: { color: 0x2f9a80 }, hazard: { color: 0xe5a84b, tex: 'panel' },
  oscuro: { color: 0x1c262b }, hojas: { color: 0x2f5a44 }, tronco: { color: 0x4a3a2c },
};

export const TEXEL = 2; // metros por repetición de textura

export class Lote {
  private m = new Map<string, THREE.BufferGeometry[]>();
  add(mat: string, g: THREE.BufferGeometry): void { (this.m.get(mat) ?? this.m.set(mat, []).get(mat)!).push(g); }
  caja(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: string): void {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const dims: Array<[number, number]> = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, (uv.getX(i) * dims[f]![0]) / TEXEL, (uv.getY(i) * dims[f]![1]) / TEXEL); }
    g.translate(x0 + w / 2, y0 + h / 2, z0 + d / 2);
    this.add(mat, g);
  }
  /** Caja centrada, con rotación opcional (ry, rx, rz). */
  centrada(cx: number, cy: number, cz: number, w: number, h: number, d: number, mat: string, ry = 0, rx = 0, rz = 0): void {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    this.add(mat, g);
  }
  cil(x: number, y0: number, z: number, y1: number, r: number, mat: string, seg = 12, rx = 0, rz = 0, r2 = r): void {
    const g = new THREE.CylinderGeometry(r2, r, y1 - y0, seg, 1);
    g.rotateX(rx); g.rotateZ(rz);
    g.translate(x, (y0 + y1) / 2, z);
    this.add(mat, g);
  }
  esfera(x: number, y: number, z: number, r: number, mat: string, sx = 1, sy = 1, sz = 1): void {
    const g = new THREE.SphereGeometry(r, 12, 8); g.scale(sx, sy, sz); g.translate(x, y, z); this.add(mat, g);
  }
  construir(destino: THREE.Group, mk: (n: string) => THREE.Material, nombre: string): void {
    for (const [mat, gs] of this.m) {
      const g = mergeGeometries(gs, false);
      gs.forEach((x) => x.dispose());
      if (!g) continue;
      const mesh = new THREE.Mesh(g, mk(mat));
      mesh.name = `${nombre}:${mat}`;
      mesh.matrixAutoUpdate = false;
      if (mat === 'vidrio' || mat === 'tanque') mesh.renderOrder = 5;
      destino.add(mesh);
    }
    this.m.clear();
  }
}

export type EstadoBaliza = 'disp' | 'hecho' | 'bloq' | 'oculto';
interface PuertaMesh { mesh: THREE.Mesh; lampara: THREE.Mesh; y0: number; h: number; t: number; abierta: boolean }

/** Reduce los objetos decorativos de la ambientación (calidad Baja): conserva una fracción `d` de las piezas. */
function filtrarLote(L: LoteLike, d: number): LoteLike {
  let n = 0; const salta = () => (++n % 5) >= Math.round(d * 5);
  return { caja: (...a) => { if (!salta()) L.caja(...a); }, centrada: (...a) => { if (!salta()) L.centrada(...a); }, cil: (...a) => { if (!salta()) L.cil(...a); } };
}

export class Mundo {
  readonly grupo = new THREE.Group();
  readonly zonas = new Map<string, THREE.Group>();
  readonly construidas = new Set<string>();
  readonly energia: Record<string, number> = {};
  private mats = new Map<string, THREE.Material>();
  private puertas = new Map<string, PuertaMesh>();
  private anim: Array<(t: number, dt: number) => void> = [];
  private pool: THREE.PointLight[] = [];
  private tLuces = 0;
  private balizas = new Map<string, THREE.Sprite>();
  private balizaMats = new Map<EstadoBaliza, THREE.SpriteMaterial>();
  private neon = new THREE.MeshBasicMaterial({ color: 0x0f3a40 });
  private ambarMat = new THREE.MeshBasicMaterial({ color: 0xe5a84b });
  private lluvia: THREE.LineSegments | null = null;
  private lluviaOn = true;
  private balizasOcultas = false;
  readonly ascensor = { y: 0, destino: 0, mesh: null as THREE.Group | null };
  private tablero: ReturnType<typeof pantallaTex> | null = null;
  private niveles: THREE.Mesh[] = [];
  /* Gestión de memoria: las zonas lejanas se descargan (geometrías, materiales propios y texturas) y se reconstruyen si se vuelve a ellas. */
  private estadoPuerta = new Map<string, [boolean, boolean]>();
  private ult: { tanques?: number[]; hist?: 'bloqueado' | 'abierto'; histTxt?: [string[], string]; sec?: boolean; tablero?: [boolean[], boolean] } = {};
  private vistoEn = new Map<string, number>(); private reloj = 0; private tLimp = 0;
  private animZona = new Map<string, Array<(t: number, dt: number) => void>>();
  static readonly RESIDENTES = new Set(['atrio', 'vestibulo', 'exterior']);
  private pantSecundaria: ReturnType<typeof pantallaTex> | null = null;
  private pantHistorial: ReturnType<typeof pantallaTex> | null = null;
  private emisoresPorZona = new Map<string, number>();
  hemi!: THREE.HemisphereLight;
  amb!: THREE.AmbientLight;
  /* Perfil gráfico coordinado con la gestión de habitaciones: la VISIBILIDAD real (cuántas habitaciones conectadas se construyen y se
     mantienen) depende de `radio`, no del plano lejano de la cámara. En Alto las vecinas del atrio son residentes (no se descargan). */
  private residentes = new Set<string>(Mundo.RESIDENTES); private radio = 1; private retardo = 12; private densidad = 1; private efectos: 0 | 1 | 2 = 1;
  private sombraSpot: THREE.SpotLight | null = null; private sombraModo: 'off' | 'baja' | 'alta' = 'off'; private polvo: THREE.Points | null = null;
  /** Habitaciones que se están dibujando ahora. */
  zonasVisibles(): Set<string> { const r = new Set<string>(); this.zonas.forEach((g, k) => { if (g.visible) r.add(k); }); return r; }
  /** Habitaciones a `radio` saltos (conexiones) de `id`. */
  vecindad(id: string, radio: number): Set<string> {
    const vis = new Set<string>([id]); let frontera = [id];
    for (let r = 0; r < radio; r++) { const sig: string[] = []; for (const z of frontera) for (const v of this.plano.zonas.find((q) => q.id === z)?.vecinas ?? []) if (!vis.has(v)) { vis.add(v); sig.push(v); } frontera = sig; }
    return vis;
  }
  get radioVisibilidad(): number { return this.radio; }
  aplicarGrafico(g: Grafico, c: Calidad, densidad: number): void {
    this.radio = g.dist; this.retardo = g.dist >= 2 ? 45 : 12; this.densidad = densidad; this.efectos = g.efectos;
    this.residentes = new Set<string>(Mundo.RESIDENTES); if (g.dist >= 2) for (const v of this.vecindad('atrio', 1)) this.residentes.add(v);
    const n = g.luces === 0 ? 2 : g.luces === 1 ? 4 : 6; this.pool.forEach((l, i) => { l.visible = i < n; });
    this.setSombras(g.sombras); this.lluviaOn = this.lluviaOn && g.efectos >= 1; if (this.lluvia) this.lluvia.visible = this.lluviaOn;
    if (g.efectos === 2 && !this.polvo) {
      const N = 150, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 18; pos[i * 3 + 1] = Math.random() * 7; pos[i * 3 + 2] = (Math.random() - 0.5) * 18; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.polvo = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfe9ee, size: 0.05, transparent: true, opacity: 0.5, depthWrite: false })); this.polvo.frustumCulled = false; this.scene.add(this.polvo);
    }
    if (this.polvo) this.polvo.visible = g.efectos === 2;
  }
  private setSombras(m: 'off' | 'baja' | 'alta'): void {
    this.sombraModo = m;
    if (m === 'off') { if (this.sombraSpot) { this.sombraSpot.visible = false; this.sombraSpot.castShadow = false; } this.sombrasZonas(false); return; }
    if (!this.sombraSpot) { const s = new THREE.SpotLight(0xffffff, 1.3, 24, 1.25, 0.65, 1.2); s.shadow.bias = -0.0006; this.scene.add(s, s.target); this.sombraSpot = s; }
    const s = this.sombraSpot, r = m === 'alta' ? 2048 : 512; s.visible = true; s.castShadow = true;
    if (s.shadow.mapSize.x !== r) { s.shadow.mapSize.set(r, r); s.shadow.map?.dispose(); (s.shadow as unknown as { map: unknown }).map = null; }
    this.sombrasZonas(true);
  }
  private sombrasZonas(v: boolean, solo?: THREE.Object3D): void {
    const f = (o: THREE.Object3D) => { const m = o as THREE.Mesh; if (m.isMesh && !(m.material as THREE.Material).transparent) { m.castShadow = v; m.receiveShadow = v; } };
    if (solo) solo.traverse(f); else this.zonas.forEach((g) => g.traverse(f));
  }

  constructor(readonly plano: Plano, readonly col: Colisiones, readonly scene: THREE.Scene, numLuces = 4) {
    scene.add(this.grupo);
    this.hemi = new THREE.HemisphereLight(0x9fc9d1, 0x1b2b30, 0.75);
    this.amb = new THREE.AmbientLight(0xbfd8dc, 0.55);
    scene.add(this.hemi, this.amb);
    for (let i = 0; i < numLuces; i++) { const l = new THREE.PointLight(0xffffff, 0, 20, 1.3); this.pool.push(l); scene.add(l); }
    for (const z of plano.zonas) this.energia[z.id] = 0.5;
    this.construirEntorno();
    this.crearBalizas();
  }

  private mk(nombre: string): THREE.Material {
    let m = this.mats.get(nombre);
    if (m) return m;
    const d = MATS[nombre] ?? { color: 0x888888 };
    if (nombre === 'luzAmbar') m = this.ambarMat;
    else if (d.basic) m = new THREE.MeshBasicMaterial({ color: d.color });
    else {
      const tex = d.tex ? textura(d.tex) : null;
      m = new THREE.MeshLambertMaterial({ color: d.color, ...(tex ? { map: tex } : {}), transparent: d.opacity !== undefined, opacity: d.opacity ?? 1, depthWrite: d.opacity === undefined, side: d.opacity !== undefined ? THREE.DoubleSide : THREE.FrontSide });
    }
    this.mats.set(nombre, m);
    return m;
  }

  /* ---------------- Entorno: cielo, terreno, río, árboles, lluvia ---------------- */
  private construirEntorno(): void {
    const env = new THREE.Group(); env.name = 'entorno';
    this.scene.background = new THREE.Color(0x07161b);
    this.scene.fog = new THREE.FogExp2(0x0b2229, 0.0105);
    // cúpula de cielo con degradado
    const sg = new THREE.SphereGeometry(380, 16, 10);
    const pos = sg.getAttribute('position'); const cols: number[] = [];
    const cH = new THREE.Color(0x2b5560), cZ = new THREE.Color(0x040a0e), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const f = Math.pow(Math.max(0, pos.getY(i) / 380), 0.6); c.copy(cH).lerp(cZ, f); cols.push(c.r, c.g, c.b); }
    sg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10; env.add(sky);
    // estrellas
    const st: number[] = [];
    for (let i = 0; i < 160; i++) { const a = Math.random() * 6.283, e = 0.15 + Math.random() * 1.2; st.push(Math.cos(a) * Math.cos(e) * 360, Math.sin(e) * 360, Math.sin(a) * Math.cos(e) * 360); }
    const sgeo = new THREE.BufferGeometry(); sgeo.setAttribute('position', new THREE.Float32BufferAttribute(st, 3));
    env.add(new THREE.Points(sgeo, new THREE.PointsMaterial({ color: 0xcfe8ee, size: 1.6, sizeAttenuation: false, fog: false })));
    // luna
    const luna = pantallaTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(235,245,240,1)'); r.addColorStop(0.35, 'rgba(210,230,230,.9)'); r.addColorStop(1, 'rgba(160,210,220,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: luna.tex, fog: false, transparent: true, depthWrite: false }));
    sp.position.set(-120, 150, 230); sp.scale.set(70, 70, 1); env.add(sp);
    // terreno con huecos en las escaleras al sector técnico
    const shape = new THREE.Shape(); shape.moveTo(-140, -150); shape.lineTo(140, -150); shape.lineTo(140, 70); shape.lineTo(-140, 70); shape.closePath();
    const hueco = (x0: number, z0: number, x1: number, z1: number) => { const h = new THREE.Path(); h.moveTo(x0, -z0); h.lineTo(x1, -z0); h.lineTo(x1, -z1); h.lineTo(x0, -z1); h.closePath(); shape.holes.push(h); };
    hueco(-14.5, -11, -10.5, -3); hueco(28, -4, 36, -1);
    const tg = new THREE.ShapeGeometry(shape); tg.rotateX(-Math.PI / 2);
    const uv = tg.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.12, uv.getY(i) * 0.12);
    const terreno = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ color: 0x66787a, map: textura('asfalto') }));
    terreno.position.y = -0.02; env.add(terreno);
    for (const [x0, x1] of [[-140, -46], [46, 140]] as const) {
      const hierba = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 90), new THREE.MeshLambertMaterial({ color: 0x24402f }));
      hierba.rotation.x = -Math.PI / 2; hierba.position.set((x0 + x1) / 2, -0.005, 28); env.add(hierba);
    }
    // río Sinú (estilizado, fuera del complejo)
    const rio = new THREE.Mesh(new THREE.PlaneGeometry(260, 420), new THREE.MeshBasicMaterial({ color: 0x14464f, fog: true }));
    rio.rotation.x = -Math.PI / 2; rio.position.set(-270, -1.2, -20); env.add(rio);
    // colinas lejanas
    const colinas = new THREE.Group();
    const hm = new THREE.MeshBasicMaterial({ color: 0x0c2128, fog: true });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, r = 230 + (i % 3) * 18;
      const m = new THREE.Mesh(new THREE.ConeGeometry(40 + (i % 4) * 14, 40 + (i % 5) * 12, 6), hm);
      m.position.set(Math.cos(a) * r, 14, Math.sin(a) * r); colinas.add(m);
    }
    env.add(colinas);
    // árboles instanciados (vegetación limitada)
    const N = 34, troncos = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.28, 2.4, 6), this.mk('tronco'), N);
    const copas = new THREE.InstancedMesh(new THREE.ConeGeometry(1.6, 4.6, 7), this.mk('hojas'), N);
    const M4 = new THREE.Matrix4(); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) {
      const side = i % 2 ? 1 : -1, x = side * (46 + rnd() * 34), z = 20 + rnd() * 70, s = 0.8 + rnd() * 0.9;
      M4.compose(new THREE.Vector3(x, 1.2 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)); troncos.setMatrixAt(i, M4);
      M4.compose(new THREE.Vector3(x, 4.2 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)); copas.setMatrixAt(i, M4);
    }
    env.add(troncos, copas);
    // cartel de acceso
    const cartel = pantallaTex(512, 128, (g, w, h) => {
      g.fillStyle = '#0e2a30'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2ab7bd'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#f0f0e8'; g.font = 'bold 58px sans-serif'; g.textAlign = 'center'; g.fillText('CES-07', w / 2, 66);
      g.fillStyle = '#e5a84b'; g.font = '24px sans-serif'; g.fillText('CENTRO EXPERIMENTAL SINÚ · ACCESO SUSPENDIDO', w / 2, 106);
    });
    const cp = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map: cartel.tex, toneMapped: false }));
    cp.position.set(0, 5.7, 23.65); env.add(cp);
    // lluvia exterior
    const n = 320, lp = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 80, y = Math.random() * 22, z = 8 + Math.random() * 60; lp.set([x, y, z, x - 0.15, y - 0.9, z], i * 6); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    this.lluvia = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9fc6d0, transparent: true, opacity: 0.35 }));
    this.lluvia.frustumCulled = false; env.add(this.lluvia);
    this.anim.push((_t, dt) => {
      if (!this.lluvia || !this.lluviaOn) return;
      const a = lg.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) {
        let y = a.getY(i * 2) - 20 * dt; if (y < 0) y += 22;
        a.setY(i * 2, y); a.setY(i * 2 + 1, y - 0.9);
      }
      a.needsUpdate = true;
    });
    this.grupo.add(env);
  }

  /* ---------------- Balizas de interacción (icono + etiqueta, no solo color) ---------------- */
  private crearBalizas(): void {
    const dib = (simbolo: string, fondo: string) => pantallaTex(64, 64, (g) => {
      g.fillStyle = fondo; g.beginPath(); g.moveTo(32, 3); g.lineTo(61, 32); g.lineTo(32, 61); g.lineTo(3, 32); g.closePath(); g.fill();
      g.strokeStyle = '#0b1f26'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#0b1f26'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(simbolo, 32, 34);
    }).tex;
    this.balizaMats.set('disp', new THREE.SpriteMaterial({ map: dib('!', '#e5a84b'), depthTest: false, transparent: true }));
    this.balizaMats.set('hecho', new THREE.SpriteMaterial({ map: dib('✓', '#2ab7bd'), depthTest: false, transparent: true }));
    this.balizaMats.set('bloq', new THREE.SpriteMaterial({ map: dib('✕', '#a8b4b0'), depthTest: false, transparent: true }));
    for (const it of this.plano.interactivos) {
      if (it.id === 'nodo7') continue;
      const s = new THREE.Sprite(this.balizaMats.get('oculto' as EstadoBaliza) ?? this.balizaMats.get('disp')!);
      s.scale.set(0.42, 0.42, 1); s.position.set(it.x, it.y + (it.tipo === 'puerta' ? 3.0 : 2.15), it.z); s.renderOrder = 20; s.visible = false;
      s.userData.baseY = s.position.y; this.balizas.set(it.id, s); this.grupo.add(s);
    }
    this.anim.push((t) => { this.balizas.forEach((s) => { if (s.visible) s.position.y = (s.userData.baseY as number) + Math.sin(t * 2.2 + s.position.x) * 0.06; }); });
  }
  setBaliza(id: string, e: EstadoBaliza): void {
    const s = this.balizas.get(id); if (!s) return;
    s.userData.on = e !== 'oculto';
    if (e !== 'oculto') s.material = this.balizaMats.get(e)!;
    s.visible = s.userData.on && !this.balizasOcultas;
  }
  /** Oculta las balizas de interacción durante las cinemáticas. */
  ocultarBalizas(v: boolean): void { this.balizasOcultas = v; this.balizas.forEach((s) => { s.visible = !!s.userData.on && !v; }); }

  /* ---------------- Construcción por zonas ---------------- */
  pendientes(): string[] {
    const orden = ['exterior', 'vestibulo', 'atrio', 'laboratorio', 'archivo', 'camara', 'mantenimiento', 'hangar', 'nucleo'];
    return orden.filter((z) => !this.construidas.has(z));
  }

  construirZona(id: string): void {
    if (this.construidas.has(id)) return;
    const g = new THREE.Group(); g.name = id;
    const L = new Lote();
    const p = this.plano;
    const mk = (n: string) => this.mk(n);
    // cajas
    for (const c of p.cajas) {
      if (c.zona !== id || c.mat === 'oculta') continue;
      if (c.puerta) { this.crearPuerta(c, g); continue; }
      if (c.mat === 'baranda') { this.barandaVisual(L, c); continue; }
      L.caja(c.x0, c.y0, c.z0, c.x1, c.y1, c.z1, c.mat);
    }
    for (const c of p.cils) {
      if (c.zona !== id) continue;
      if (c.mat === 'tanque') { this.tanque(g, L, c.x, c.z, c.y0, c.y1, c.r); continue; }
      L.cil(c.x, c.y0, c.z, c.y1, c.r, c.mat);
    }
    for (const s of p.suelos) if (s.zona === id && s.escalera) this.escalera(L, s);
    for (const l of p.losas) if (l.zona === id) g.add(this.losaMesh(l));
    const a0 = this.anim.length;
    this.decorar(id, L, g); ambientar(id, this.densidad < 1 ? filtrarLote(L, this.densidad) : L);
    this.animZona.set(id, this.anim.slice(a0));
    L.construir(g, mk, id);
    g.visible = false;
    this.zonas.set(id, g); this.grupo.add(g); this.construidas.add(id); this.vistoEn.set(id, this.reloj);
    this.reaplicar(id); if (this.sombraModo !== 'off') this.sombrasZonas(true, g);
  }

  /** Reaplica el estado dinámico (puertas, tanques, pantallas) a una zona recién (re)construida. */
  private reaplicar(id: string): void {
    for (const [pid, e] of this.estadoPuerta) { const p = this.puertas.get(pid); if (p && p.mesh.parent === this.zonas.get(id)) this.setPuerta(pid, e[0], e[1]); }
    if (id === 'camara' && this.ult.tanques) this.setTanques(this.ult.tanques);
    if (id === 'nucleo') { if (this.ult.hist) this.historialPantalla(this.ult.hist); if (this.ult.histTxt) this.historialTexto(...this.ult.histTxt); if (this.ult.sec !== undefined) this.pantallaSecundaria(this.ult.sec); }
    if (id === 'atrio' && this.ult.tablero) this.actualizarTablero(...this.ult.tablero);
  }

  /** Libera de verdad los recursos de una zona: geometrías, materiales no compartidos y sus texturas (los compartidos se conservan). */
  descargarZona(id: string): void {
    const g = this.zonas.get(id); if (!g || this.residentes.has(id)) return;
    const compartidos = new Set<THREE.Material>([...this.mats.values(), this.neon, this.ambarMat, ...this.balizaMats.values()]);
    if (this.siluetaMat) compartidos.add(this.siluetaMat);
    const vistos = new Set<unknown>();
    this.niveles = this.niveles.filter((n) => n.parent !== g);
    for (const [pid, p] of [...this.puertas]) if (p.mesh.parent === g) this.puertas.delete(pid);
    g.traverse((o) => {
      // Los Sprites comparten una geometría interna de Three.js: solo sus materiales (también compartidos) se conservan.
      if ((o as THREE.Sprite).isSprite) return;
      const obj = o as THREE.Mesh & { geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] };
      if (obj.geometry && !vistos.has(obj.geometry)) { vistos.add(obj.geometry); obj.geometry.dispose(); }
      if (!obj.material) return;
      for (const mt of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (compartidos.has(mt) || vistos.has(mt)) continue; vistos.add(mt);
        const mm = mt as THREE.MeshBasicMaterial; mm.map?.dispose(); mt.dispose();
      }
    });
    const fns = new Set(this.animZona.get(id) ?? []); this.anim = this.anim.filter((f) => !fns.has(f)); this.animZona.delete(id);
    if (id === 'nucleo') { this.pantHistorial = null; this.pantSecundaria = null; }
    this.grupo.remove(g); this.zonas.delete(id); this.construidas.delete(id); this.vistoEn.delete(id);
  }
  /** Cantidad de zonas en memoria (diagnóstico y pruebas). */
  get zonasCargadas(): string[] { return [...this.zonas.keys()]; }

  private losaMesh(l: Plano['losas'][number]): THREE.Mesh {
    const s = new THREE.Shape();
    s.moveTo(l.x0, -l.z0); s.lineTo(l.x1, -l.z0); s.lineTo(l.x1, -l.z1); s.lineTo(l.x0, -l.z1); s.closePath();
    for (const h of l.huecos) { const p = new THREE.Path(); p.moveTo(h[0], -h[1]); p.lineTo(h[0], -h[3]); p.lineTo(h[2], -h[3]); p.lineTo(h[2], -h[1]); p.closePath(); s.holes.push(p); }
    const g = new THREE.ExtrudeGeometry(s, { depth: l.esp, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    g.translate(0, l.y - l.esp, 0);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / TEXEL, uv.getY(i) / TEXEL);
    const m = new THREE.Mesh(g, this.mk(l.mat)); m.matrixAutoUpdate = false; return m;
  }

  private barandaVisual(L: Lote, c: Caja): void {
    const alongX = c.x1 - c.x0 > c.z1 - c.z0;
    const len = alongX ? c.x1 - c.x0 : c.z1 - c.z0;
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, y = c.y0;
    const w = alongX ? len : 0.06, d = alongX ? 0.06 : len;
    L.centrada(cx, y + 1.07, cz, w, 0.06, d, 'baranda'); L.centrada(cx, y + 0.55, cz, w, 0.04, d, 'metal');
    const n = Math.max(1, Math.round(len / 2.2));
    for (let i = 0; i <= n; i++) {
      const t = -len / 2 + (len * i) / n;
      L.centrada(alongX ? cx + t : cx, y + 0.55, alongX ? cz : cz + t, 0.07, 1.1, 0.07, 'metal');
    }
  }

  private escalera(L: Lote, s: Suelo): void {
    const n = Math.max(4, Math.round(Math.abs(s.yb - s.ya) / 0.24));
    const base = Math.min(s.ya, s.yb) - 0.2;
    for (let i = 0; i < n; i++) {
      const f0 = i / n, f1 = (i + 1) / n;
      const top = s.ya + (s.yb - s.ya) * (i + 0.5) / n;
      if (s.eje === 'z') { const z0 = s.z0 + (s.z1 - s.z0) * f0, z1 = s.z0 + (s.z1 - s.z0) * f1; L.caja(s.x0, base, Math.min(z0, z1), s.x1, top, Math.max(z0, z1), i % 2 ? 'pisoTech' : 'metalPared'); }
      else { const x0 = s.x0 + (s.x1 - s.x0) * f0, x1 = s.x0 + (s.x1 - s.x0) * f1; L.caja(Math.min(x0, x1), base, s.z0, Math.max(x0, x1), top, s.z1, i % 2 ? 'pisoTech' : 'metalPared'); }
    }
    // pasamanos inclinados en ambos lados
    const sides = s.eje === 'z' ? [s.x0 + 0.05, s.x1 - 0.05] : [s.z0 + 0.05, s.z1 - 0.05];
    for (const o of sides) {
      const ax = s.eje === 'z' ? o : s.x0, az = s.eje === 'z' ? s.z0 : o, bx = s.eje === 'z' ? o : s.x1, bz = s.eje === 'z' ? s.z1 : o;
      const dx = bx - ax, dz = bz - az, dy = s.yb - s.ya, len = Math.hypot(dx, dy, dz);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(dx, dy, dz), new THREE.Vector3(0, 1, 0));
      const q = new THREE.Quaternion().setFromRotationMatrix(m);
      const e = new THREE.Euler().setFromQuaternion(q);
      L.centrada((ax + bx) / 2, (s.ya + s.yb) / 2 + 1.0, (az + bz) / 2, 0.06, 0.06, len, 'baranda', e.y, e.x, e.z);
    }
  }

  private crearPuerta(c: Caja, g: THREE.Group): void {
    const w = c.x1 - c.x0, h = c.y1 - c.y0, d = c.z1 - c.z0;
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, this.mk('puerta'));
    mesh.position.set(c.x0 + w / 2, c.y0 + h / 2, c.z0 + d / 2);
    g.add(mesh);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(Math.min(0.4, w * 0.2), 0.18, Math.max(d, 0.05) + 0.06), new THREE.MeshBasicMaterial({ color: 0xd04a3c }));
    if (w > d) lamp.geometry = new THREE.BoxGeometry(0.4, 0.18, d + 0.08); else lamp.geometry = new THREE.BoxGeometry(w + 0.08, 0.18, 0.4);
    lamp.position.set(0, h / 2 - 0.35, 0); mesh.add(lamp);
    this.puertas.set(c.puerta!, { mesh, lampara: lamp, y0: mesh.position.y, h, t: 0, abierta: false });
  }
  /** Abre o cierra una puerta (animación); la colisión se gestiona en Colisiones.abiertas. */
  setPuerta(id: string, abierta: boolean, desbloqueada = abierta): void {
    this.estadoPuerta.set(id, [abierta, desbloqueada]);
    const p = this.puertas.get(id); if (!p) return;
    p.abierta = abierta;
    (p.lampara.material as THREE.MeshBasicMaterial).color.setHex(desbloqueada ? 0x37c28a : 0xd04a3c);
  }

  private tanque(g: THREE.Group, L: Lote, x: number, z: number, y0: number, y1: number, r: number): void {
    L.cil(x, y0, z, y0 + 0.25, r + 0.12, 'metal', 14); L.cil(x, y1 - 0.2, z, y1, r + 0.12, 'metal', 14);
    L.cil(x, y0, z, y1, r, 'tanque', 14);
    const agua = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 0.94, 1, 14), new THREE.MeshBasicMaterial({ color: 0x1c9ca6, transparent: true, opacity: 0.8 }));
    agua.userData = { base: y0 + 0.25, alto: y1 - y0 - 0.5, nivel: 0.5 };
    agua.scale.y = (agua.userData.alto as number) * 0.5; agua.position.set(x, y0 + 0.25 + agua.scale.y / 2, z);
    g.add(agua); this.niveles.push(agua);
  }
  /** Niveles (0–1) de los cinco depósitos de la cámara hidráulica. */
  setTanques(v: number[]): void {
    this.ult.tanques = v;
    this.niveles.forEach((a, i) => {
      const f = Math.min(1, Math.max(0.02, v[i] ?? 0)); a.userData.nivel = f;
    });
  }

  /* ---------------- Decoración por zona (no colisionable) ---------------- */
  private pantalla(g: THREE.Group, x: number, y: number, z: number, w: number, h: number, ry: number, t: ReturnType<typeof pantallaTex>, rx = 0): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t.tex, toneMapped: false }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); g.add(m); return m;
  }
  private placa(g: THREE.Group, x: number, y: number, z: number, ry: number, texto: string, sub = ''): void {
    const t = pantallaTex(256, 96, (c, w, h) => {
      c.fillStyle = '#0e2a30'; c.fillRect(0, 0, w, h); c.strokeStyle = '#e5a84b'; c.lineWidth = 3; c.strokeRect(3, 3, w - 6, h - 6);
      c.fillStyle = '#f0f0e8'; c.font = 'bold 44px sans-serif'; c.textAlign = 'center'; c.fillText(texto, w / 2, sub ? 50 : 62);
      if (sub) { c.fillStyle = '#b9c6c1'; c.font = '20px sans-serif'; c.fillText(sub, w / 2, 80); }
    });
    this.pantalla(g, x, y, z, 1.4, 0.525, ry, t);
  }
  private tira(L: Lote, x: number, y: number, z: number, w: number, d: number): void { L.centrada(x, y, z, w, 0.07, d, 'luzTurq'); }

  private decorar(id: string, L: Lote, g: THREE.Group): void {
    const neonMesh = (x: number, y: number, z: number, w: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), this.neon); m.position.set(x, y, z); g.add(m); };
    switch (id) {
      case 'vestibulo': {
        this.placa(g, 0, 3.4, 23.4, Math.PI, 'CES-07', 'Vestíbulo · Registro de visitantes');
        this.placa(g, 0, 3.4, 12.3, 0, 'A-00', 'Atrio central →');
        this.pantalla(g, 0, 1.7, 18.52, 1.8, 0.9, 0, pantallaTex(256, 128, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.fillStyle = '#e5a84b'; c.font = 'bold 20px monospace'; c.fillText('IDENTIFICACIÓN', 14, 34); c.fillStyle = '#2ab7bd'; c.font = '16px monospace'; c.fillText('Credencial pendiente…', 14, 66); c.fillText('Nivel: INVESTIGADOR', 14, 92); }), -0.25);
        for (const z of [14, 18, 22]) neonMesh(0, 4.9, z, 6, 0.2);
        L.centrada(-6.4, 2.4, 20.5, 0.3, 0.1, 4, 'metal'); L.centrada(6.4, 2.4, 20.5, 0.3, 0.1, 4, 'metal');
        break;
      }
      case 'atrio': this.decorarAtrio(L, g, neonMesh); break;
      case 'laboratorio': {
        const traz = pantallaTex(512, 300, (c, w, h) => { c.fillStyle = '#0d3036'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(42,183,189,.45)'; c.lineWidth = 1; for (let x = 20; x < w; x += 24) { c.beginPath(); c.moveTo(x, 10); c.lineTo(x, h - 10); c.stroke(); } for (let y = 20; y < h; y += 24) { c.beginPath(); c.moveTo(10, y); c.lineTo(w - 10, y); c.stroke(); } c.strokeStyle = '#f0f0e8'; c.lineWidth = 2; c.beginPath(); c.moveTo(20, 10); c.lineTo(20, h - 20); c.lineTo(w - 10, h - 20); c.stroke(); });
        const t = this.pantalla(g, 0, 0.965, -19, 4.7, 2.7, 0, traz, -Math.PI / 2);
        void t;
        const vieja = pantallaTex(512, 320, (c, w, h) => dibujarGraficaAntigua(c, w, h));
        this.pantalla(g, 0, 2.2, -26.72, 4.4, 2.75, 0, vieja);
        for (const x of [-5, 5]) this.pantalla(g, x, 1.65, -25.58, 2.2, 1.0, 0, pantallaTex(256, 128, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#2ab7bd'; c.beginPath(); c.moveTo(10, 100); for (let i = 0; i < 7; i++) c.lineTo(20 + i * 36, 100 - (DATASET_DISENO.registros[i]!.nivel - 2) * 50); c.stroke(); }));
        for (const x of [-9.55, 9.55]) this.pantalla(g, x, 1.5, -20, 2.6, 0.9, x < 0 ? Math.PI / 2 : -Math.PI / 2, pantallaTex(256, 96, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.fillStyle = '#e5a84b'; c.font = '18px monospace'; c.fillText(x < 0 ? 'CALIBRACIÓN · ESCALA?' : '▶ GRABACIÓN E.S.', 12, 40); c.fillStyle = '#2ab7bd'; c.fillText('— archivo parcial —', 12, 70); }), -0.2);
        for (let i = 0; i < 4; i++) { L.cil(-5.5 + i * 0.6, 1.0, -26, 1.35, 0.12, 'tanque', 8); L.esfera(-5.5 + i * 0.6, 1.4, -26, 0.1, 'luzTurq'); }
        L.cil(5.3, 1.0, -26, 1.5, 0.2, 'metalOx', 10); L.caja(-7.5, 0.9, -15, -6.5, 1.0, -14, 'papel');
        this.placa(g, 0, 3.0, -12.4, Math.PI, 'LB-02', 'Laboratorio de calibración');
        for (const x of [-6, 0, 6]) neonMesh(x, 3.9, -19, 0.25, 8);
        L.centrada(0, 3.95, -12.4, 5, 0.1, 0.1, 'metal');
        break;
      }
      case 'archivo': {
        let k = 0;
        for (const sx of [-7.1, 3.1]) for (let nivel = 0; nivel < 4; nivel++) for (let i = 0; i < 9; i++) {
          k++; const h = 0.28 + ((i * 7 + nivel * 3) % 5) * 0.03;
          L.centrada(sx + (i % 2 ? 0.52 : -0.52), -3.55 + nivel * 0.55 + h / 2, -26.6 + i * 0.88, 0.04, h, 0.5, k % 3 === 0 ? 'luzAmbar' : 'papel', 0, 0, 0);
          L.caja(sx - 0.5, -3.58 + nivel * 0.55 - 0.02, -27, sx + 0.5, -3.58 + nivel * 0.55, -19, 'metal');
        }
        for (const x of [-4, 0, 4]) this.pantalla(g, x, -2.55, -28.96, 1.1, 0.6, 0, pantallaTex(192, 108, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.fillStyle = x === -4 ? '#e5a84b' : '#2ab7bd'; c.font = '14px monospace'; c.fillText(x === -4 ? 'REGISTROS 0/7' : x === 0 ? 'TABLA ≠ GRÁFICA' : 'INTEGRIDAD…', 10, 30); for (let i = 0; i < 4; i++) c.fillRect(10, 44 + i * 14, 60 + ((i * 37) % 80), 6); }), -0.3);
        L.caja(-3.2, -3.1, -21.3, -0.8, -3.08, -19.7, 'papel');
        this.placa(g, -10.2, -2.6, -17.5, Math.PI / 2, 'AR-01', 'Archivo subterráneo');
        for (const z of [-27, -22, -17]) for (const x of [-6, 0, 5]) this.tira(L, x, -0.62, z, 0.25, 3.5);
        for (let z = -24; z <= -12; z += 4) L.centrada(-12.5, -0.9, z, 4, 0.1, 0.1, 'metalOx');
        break;
      }
      case 'camara': {
        for (let i = 0; i < 3; i++) L.cil(-7.5 + i * 7.5, -0.95, -12.6, -0.85, 0.12, 'metalOx', 8, Math.PI / 2, 0);
        // tuberías de techo y válvulas
        L.cil(0, -1.1, -12, -1.1, 0.14, 'metalOx'); L.centrada(0, -1.1, -6, 17, 0.28, 0.28, 'metalOx'); L.centrada(0, -1.4, -9, 17, 0.2, 0.2, 'metal'); L.centrada(0, -1.4, -2, 17, 0.2, 0.2, 'metal');
        for (const [x, z] of [[-6, -8.5], [-6, -4.5], [8, -9]] as const) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 6, 12), this.mk('luzAmbar')); t.position.set(x + 1.05, -2.9, z); t.rotation.y = Math.PI / 2; g.add(t); L.cil(x + 1.1, -4, z, -2.9, 0.04, 'metal', 6); }
        this.pantalla(g, 1.2, -3.35, -5.95, 1.9, 0.9, 0, pantallaTex(256, 120, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.fillStyle = '#2ab7bd'; c.font = '17px monospace'; c.fillText('SIMULADOR HIDRÁULICO', 12, 30); c.fillStyle = '#e5a84b'; c.fillText('Serie hipotética (aislada)', 12, 60); c.fillStyle = '#b9c6c1'; c.fillText('Datos originales: PROTEGIDOS', 12, 90); }), -0.35);
        this.placa(g, -2, -2.6, -12.9, Math.PI, 'CH-03', 'Cámara hidráulica');
        for (let x = -6; x <= 8; x += 4) this.tira(L, x, -0.62, -6, 0.25, 9);
        const ventilador = new THREE.Group(); ventilador.position.set(9.9, -1.8, -9); ventilador.rotation.y = -Math.PI / 2;
        for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.02), this.mk('metal')); b.rotation.z = (i * Math.PI) / 2; b.position.set(Math.sin((i * Math.PI) / 2) * -0.4, Math.cos((i * Math.PI) / 2) * 0.4, 0); ventilador.add(b); }
        g.add(ventilador); this.anim.push((_t, dt) => { if (g.visible) ventilador.rotation.z += dt * 4; });
        this.anim.push((_t, dt) => { if (!g.visible) return; for (const a of this.niveles) { const f = a.userData.nivel as number, alto = (a.userData.alto as number) * f; a.scale.y += (alto - a.scale.y) * Math.min(1, dt * 3); a.position.y = (a.userData.base as number) + a.scale.y / 2; } });
        break;
      }
      case 'mantenimiento': {
        const pan = pantallaTex(384, 160, (c, w, h) => { c.fillStyle = '#10191d'; c.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) { c.fillStyle = '#28343a'; c.fillRect(14 + i * 60, 20, 48, 100); c.fillStyle = i % 2 ? '#2ab7bd' : '#e5a84b'; c.fillRect(24 + i * 60, 30, 28, 8); c.fillStyle = '#b9c6c1'; c.fillRect(34 + i * 60, 50, 8, 52); } c.fillStyle = '#e5a84b'; c.font = '14px monospace'; c.fillText('ALIMENTACIÓN DEL CIRCUITO: DESCONECTADA', 14, 148); });
        this.pantalla(g, 22, -2.6, -8.23, 5.6, 2.0, 0, pan);
        for (let i = 0; i < 5; i++) { L.caja(14.7, -3.8 + i * 0.4, -8.4 + (i % 3) * 0.2, 15.7, -3.55 + i * 0.4, -5.6, 'oscuro'); L.esfera(15.75, -3.7 + i * 0.4, -7 + (i % 2), 0.05, i % 2 ? 'luzTurq' : 'luzAmbar'); }
        L.centrada(19.5, -3.0, -0.2, 0.5, 0.05, 0.3, 'metal'); L.cil(21, -3.05, -0.1, -2.95, 0.08, 'luzAmbar', 8);
        for (let x = 15; x < 27; x += 3) L.centrada(x, -0.9, -4, 0.15, 0.15, 9, 'metalOx');
        this.placa(g, 14.3, -2.6, -3.5, Math.PI / 2, 'MT-04', 'Mantenimiento');
        for (const x of [17, 22, 26]) this.tira(L, x, -0.62, -4, 0.25, 8);
        for (let i = 0; i < 8; i++) L.caja(14.1 + i * 1.7, -4, -8.95, 14.9 + i * 1.7, -3.97, -8.1, i % 2 ? 'luzAmbar' : 'oscuro');
        break;
      }
      case 'hangar': {
        for (const z of [-7, -3, 3, 7]) L.centrada(29, 9.6, z, 28, 0.5, 0.4, 'metalPared');
        for (let x = 17; x < 43; x += 5) L.centrada(x, 9.5, 0, 0.4, 0.5, 20, 'metalPared');
        L.centrada(29, 8.8, 0, 26, 0.2, 0.4, 'metalOx'); // puente grúa
        L.cil(32, 7.5, 0, 8.8, 0.04, 'metal', 6); L.caja(31.6, 7.2, -0.4, 32.4, 7.5, 0.4, 'metalOx');
        L.caja(41.6, 3.3, -0.35, 41.9, 3.9, 0.35, 'metal'); // tope de carro
        for (let x = 17; x <= 41; x += 4) L.caja(x, 0.002, -0.2, x + 2, 0.01, 0.2, 'luzAmbar');
        const puertaGrande = pantallaTex(256, 256, (c, w, h) => { c.fillStyle = '#26343a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#46606a'; c.lineWidth = 2; for (let y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } c.fillStyle = '#e5a84b'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center'; c.fillText('HG-05 · HANGAR', w / 2, 40); });
        this.pantalla(g, 42.7, 4, 0, 12, 7, -Math.PI / 2, puertaGrande);
        this.placa(g, 15.4, 3.0, 5.5, Math.PI / 2, 'HG-05', 'Hangar experimental');
        const ven = new THREE.Group(); ven.position.set(29, 9.3, 9.6);
        for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.4, 0.05), this.mk('metal')); b.rotation.z = (i * Math.PI) / 2; ven.add(b); }
        g.add(ven); this.anim.push((_t, dt) => { if (g.visible) ven.rotation.z += dt * 2.2; });
        this.pantalla(g, 38.2, 4.3, 2.55, 1.5, 0.8, Math.PI, pantallaTex(256, 128, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.fillStyle = '#2ab7bd'; c.font = '17px monospace'; c.fillText('CIRCUITO EXPERIMENTAL', 10, 34); c.fillStyle = '#e5a84b'; c.fillText('Salida: LUNES (2,4 m)', 10, 66); c.fillStyle = '#b9c6c1'; c.fillText('Llegada: DOMINGO (2,7 m)', 10, 96); }), -0.2);
        break;
      }
      case 'nucleo': {
        const anillo = pantallaTex(512, 512, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#2ab7bd'; c.lineWidth = 6; for (let r = 60; r < 250; r += 50) { c.beginPath(); c.arc(w / 2, h / 2, r, 0, 7); c.stroke(); } c.strokeStyle = '#e5a84b'; c.lineWidth = 4; c.beginPath(); for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i / 7) * Math.PI * 2, r = 80 + DATASET_DISENO.registros[i]!.nivel * 35; c.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); } c.closePath(); c.stroke(); });
        this.pantalla(g, 0, 7.0, -26.7, 5.5, 5.5, 0, anillo);
        this.pantSecundaria = pantallaTex(512, 256, (c, w, h) => { c.fillStyle = '#030a0d'; c.fillRect(0, 0, w, h); });
        this.pantalla(g, 7.72, 7.0, -19, 5, 2.5, -Math.PI / 2, this.pantSecundaria);
        this.pantHistorial = pantallaTex(512, 256, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.fillStyle = '#a8b4b0'; c.font = '26px monospace'; c.fillText('HISTORIAL — ACCESO RESTRINGIDO', 24, 60); c.fillStyle = '#d04a3c'; c.font = '20px monospace'; c.fillText('Credencial de nivel 3 requerida', 24, 110); });
        this.pantalla(g, 0, 6.1, -21.2, 2.6, 1.3, 0, this.pantHistorial, 0.0);
        L.cil(0, 5.6, -20, 5.9, 0.7, 'metal', 16); L.esfera(0, 6.35, -20, 0.28, 'luzTurq');
        this.placa(g, 0, 8.2, -12.4, Math.PI, 'NC-07', 'Núcleo de control');
        for (const z of [-24, -19, -14]) neonMesh(0, 9.35, z, 9, 0.25);
        for (const x of [-6.2, 6.2]) for (const z of [-15, -20]) { L.cil(x, 9.0, z, 9.5, 0.6, 'metal', 12, 0, 0, 0.4); L.cil(x, 4.5, z, 4.8, 0.55, 'metal', 12); }
        break;
      }
      case 'exterior': {
        for (const x of [-14, 14]) L.esfera(x, 4.55, 29, 0.28, 'luzAmbar');
        for (let x = -40; x <= 40; x += 4) L.cil(x, 0, 55.8, 2.7, 0.06, 'reja', 5);
        L.caja(-3.6, 0, 24.3, -3, 4.2, 25, 'metal'); L.caja(3, 0, 24.3, 3.6, 4.2, 25, 'metal'); L.caja(-3.6, 4.2, 24.3, 3.6, 4.6, 25, 'metal');
        L.caja(-2, 0.01, 26, 2, 0.03, 50, 'luzBlanca'); // marcas del camino
        for (let z = 28; z < 50; z += 4) L.caja(-0.1, 0.02, z, 0.1, 0.04, z + 1.5, 'luzAmbar');
        break;
      }
    }
  }

  private decorarAtrio(L: Lote, g: THREE.Group, neonMesh: (x: number, y: number, z: number, w: number, d: number) => void): void {
    // cerchas del techo y ventanales con parteluces
    for (const z of [-9, -3, 3, 9]) L.centrada(0, 14.3, z, 30, 0.6, 0.45, 'metalPared');
    for (const x of [-13, -7, 0, 7, 13]) L.centrada(x, 14.0, 0, 0.45, 0.45, 24, 'metalPared');
    for (const [x0, x1] of [[-9.5, -6], [6, 9.5]] as const) { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 14), new THREE.MeshBasicMaterial({ color: 0x1a3d48, transparent: true, opacity: 0.55, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 15.02, 0); g.add(m); }
    for (let z = -8; z <= 8; z += 2) L.caja(-15.1, 2.2, z - 0.05, -14.9, 12, z + 0.05, 'metalPared');
    for (let x = -13; x <= 13; x += 2) if (Math.abs(x) > 4.5) L.caja(x - 0.05, 2.4, 12.0, x + 0.05, 11, 12.12, 'metalPared');
    for (let z = 5; z <= 10; z += 2.5) L.caja(14.9, 2.2, z - 0.05, 15.1, 12, z + 0.05, 'metalPared');
    for (let z = -10; z <= -5; z += 2.5) L.caja(14.9, 2.2, z - 0.05, 15.1, 12, z + 0.05, 'metalPared');
    // anillos luminosos bajo la galería
    for (const z of [-9, 9]) neonMesh(0, 4.05, z * 0.98, 24, 0.18);
    for (const x of [-12, 12]) neonMesh(x * 0.98, 4.05, 0, 0.18, 18);
    // emblema en el suelo
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.85, 48), this.neon); ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.015, -2); g.add(ring);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.28, 48), new THREE.MeshBasicMaterial({ color: 0xe5a84b })); ring2.rotation.x = -Math.PI / 2; ring2.position.set(0, 0.014, -2); g.add(ring2);
    // consola central y tablero vertical de siete registros
    this.pantalla(g, 0, 1.15, -1.55, 2.2, 0.55, 0, pantallaTex(256, 64, (c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.fillStyle = '#e5a84b'; c.font = 'bold 22px monospace'; c.fillText('DIAGNÓSTICO INICIAL', 14, 40); }), -0.55);
    this.tablero = pantallaTex(1024, 540, () => undefined);
    this.pantalla(g, 0, 2.95, -5.89, 8.6, 4.5, 0, this.tablero);
    this.actualizarTablero(new Array(7).fill(false));
    this.placa(g, 0, 11, 11.85, Math.PI, 'A-00', 'Atrio central · CES-07');
    this.placa(g, -12.6, 1.6, -2.1, Math.PI / 2, 'AR-01 ↓', 'Sector técnico');
    this.placa(g, 14.85, 4.2, 0, -Math.PI / 2, 'HG-05 →', 'Hangar experimental');
    this.placa(g, 0, 8.7, -11.85, 0, 'NC-07', 'Núcleo (restringido)');
    this.placa(g, -3.5, 3.8, -11.85, 0, 'LB-02', 'Laboratorio');
    // ascensor panorámico
    const asc = new THREE.Group();
    const plat = new THREE.Mesh(new THREE.BoxGeometry(3, 0.2, 3), this.mk('pisoTech')); plat.position.set(-10.5, -0.1, 4.5);
    const techoA = new THREE.Mesh(new THREE.BoxGeometry(3, 0.12, 3), this.mk('metal')); techoA.position.set(-10.5, 3.2, 4.5);
    asc.add(plat, techoA);
    for (const [x, z] of [[-11.9, 3.1], [-11.9, 5.9], [-9.1, 3.1], [-9.1, 5.9]] as const) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 0.1), this.mk('metal')); p.position.set(x, 1.5, z); asc.add(p); }
    g.add(asc); this.ascensor.mesh = asc;
    for (let y = 0; y < 15; y += 1.5) L.caja(-12.0, y, 2.85, -8.95, y + 0.05, 2.9, 'metal');
    // cables colgantes
    for (const [x, z] of [[-3, 5], [4, -2], [0, 6]] as const) for (let i = 0; i < 3; i++) L.cil(x + i * 0.12, 9, z, 14.2, 0.025, 'oscuro', 4);
    // luces de emergencia (balizas ámbar parpadeantes)
    const flash = new THREE.MeshBasicMaterial({ color: 0xe5a84b });
    for (const [x, z] of [[-13.2, -11.3], [13.2, -11.3], [-13.2, 11.3], [13.2, 11.3]] as const) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), flash); m.position.set(x, 10, z); g.add(m); }
    this.anim.push((t) => { const v = 0.55 + 0.45 * Math.max(0, Math.sin(t * 3)); flash.color.setRGB(0.9 * v, 0.66 * v, 0.29 * v); });
    // depósitos de datos en la galería (decoración informativa)
    for (let x = -8; x <= 8; x += 4) L.caja(x - 0.4, 4.5, 11.55, x + 0.4, 5.3, 11.9, 'terminal');
  }

  /** Redibuja el tablero de siete registros según los datos recuperados. */
  actualizarTablero(rec: boolean[], restaurado = false): void {
    this.ult.tablero = [rec.slice(), restaurado];
    if (!this.tablero) return;
    const R = DATASET_DISENO.registros;
    this.tablero.redibujar((c, w, h) => {
      c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#2ab7bd'; c.lineWidth = 4; c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#f0f0e8'; c.font = 'bold 34px sans-serif'; c.textAlign = 'left'; c.fillText('TABLERO DE REGISTROS · CES-07', 36, 62);
      const n = rec.filter(Boolean).length;
      c.fillStyle = restaurado ? '#37c28a' : '#e5a84b'; c.font = '26px sans-serif'; c.textAlign = 'right'; c.fillText(restaurado ? 'SERIE RESTAURADA' : `${n}/7 RECUPERADOS`, w - 36, 62);
      const cw = (w - 72 - 6 * 12) / 7;
      for (let i = 0; i < 7; i++) {
        const x = 36 + i * (cw + 12), y = 100;
        c.fillStyle = rec[i] ? '#0f3d44' : '#10191d'; c.fillRect(x, y, cw, h - 150);
        c.strokeStyle = rec[i] ? '#2ab7bd' : '#3a474d'; c.lineWidth = 3; c.strokeRect(x, y, cw, h - 150);
        c.textAlign = 'center'; c.fillStyle = rec[i] ? '#f0f0e8' : '#52626a'; c.font = 'bold 26px sans-serif'; c.fillText(R[i]!.dia.slice(0, 3).toUpperCase(), x + cw / 2, y + 44);
        if (rec[i]) { c.fillStyle = '#e5a84b'; c.font = 'bold 40px sans-serif'; c.fillText(formatear(R[i]!.nivel), x + cw / 2, y + 160); c.font = '24px sans-serif'; c.fillStyle = '#b9c6c1'; c.fillText('m', x + cw / 2, y + 196); const bh = 120 * ((R[i]!.nivel - 2) / 2); c.fillStyle = '#2ab7bd'; c.fillRect(x + cw / 2 - 18, y + 330 - bh, 36, bh); }
        else { c.fillStyle = '#3a474d'; c.font = 'bold 64px sans-serif'; c.fillText('?', x + cw / 2, y + 170); c.font = '20px sans-serif'; c.fillText('VACÍO', x + cw / 2, y + 210); }
      }
      c.fillStyle = '#7d8e90'; c.font = '17px sans-serif'; c.textAlign = 'left'; c.fillText('Datos simulados con fines educativos · no son mediciones reales del río Sinú', 36, h - 22);
    });
  }
  pantallaSecundaria(visible: boolean): void {
    this.ult.sec = visible;
    this.pantSecundaria?.redibujar((c, w, h) => {
      c.fillStyle = visible ? '#071a1f' : '#030a0d'; c.fillRect(0, 0, w, h);
      if (!visible) return;
      c.fillStyle = '#e5a84b'; c.font = 'bold 40px monospace'; c.fillText('SESIÓN 08', 60, 110); c.fillStyle = '#d04a3c'; c.font = '30px monospace'; c.fillText('ESTADO: SIN CLASIFICAR', 60, 170);
    });
  }
  historialTexto(lineas: string[], color = '#e5a84b'): void {
    this.ult.histTxt = [lineas, color];
    this.pantHistorial?.redibujar((c, w, h) => { c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h); c.fillStyle = color; c.font = 'bold 22px monospace'; lineas.forEach((l, i) => c.fillText(l, 22, 52 + i * 40)); });
  }
  historialPantalla(estado: 'bloqueado' | 'abierto'): void {
    this.ult.hist = estado; this.ult.histTxt = undefined;
    this.pantHistorial?.redibujar((c, w, h) => {
      c.fillStyle = '#071a1f'; c.fillRect(0, 0, w, h);
      c.font = '26px monospace';
      if (estado === 'bloqueado') { c.fillStyle = '#a8b4b0'; c.fillText('HISTORIAL — ACCESO RESTRINGIDO', 24, 60); c.fillStyle = '#d04a3c'; c.font = '20px monospace'; c.fillText('Validación del núcleo pendiente', 24, 110); }
      else { c.fillStyle = '#37c28a'; c.fillText('HISTORIAL DISPONIBLE', 24, 60); c.fillStyle = '#e5a84b'; c.font = '20px monospace'; c.fillText('Pulse para abrir el registro de cierre', 24, 110); }
    });
  }

  /* ---------------- Ciclo ---------------- */
  /** Muestra la zona actual y sus vecinas; el resto se oculta (ahorra dibujo). */
  /** Arquitectura lejana simplificada: un volumen sencillo por habitación NO cargada (1 material compartido). Evita que el complejo «desaparezca»
      de golpe al alejarse y permite apreciar su magnitud sin construir ni dibujar el detalle. Se descarta si se solapa con una habitación visible. */
  private siluetas = new Map<string, THREE.Mesh>(); private siluetaMat: THREE.MeshBasicMaterial | null = null;
  private crearSiluetas(): void {
    if (this.siluetaMat) return;
    this.siluetaMat = new THREE.MeshBasicMaterial({ color: 0x143e46, fog: true });
    for (const z of this.plano.zonas) {
      if (z.id === 'exterior') continue;
      const r = z.rects[0]; if (!r) continue; const alto = Math.max(3.2, z.y1 - z.y0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(r[2] - r[0]) * 0.98, alto, Math.abs(r[3] - r[1]) * 0.98), this.siluetaMat);
      m.position.set((r[0] + r[2]) / 2, z.y0 + alto / 2, (r[1] + r[3]) / 2); m.matrixAutoUpdate = false; m.updateMatrix(); m.visible = false; m.name = 'silueta_' + z.id;
      this.grupo.add(m); this.siluetas.set(z.id, m);
    }
  }
  private actualizarSiluetas(vis: Set<string>): void {
    this.crearSiluetas();
    const sola = (a: ZonaDef, b: ZonaDef) => a.rects.some((p) => b.rects.some((q) => p[0] < q[2] - 0.1 && p[2] > q[0] + 0.1 && p[1] < q[3] - 0.1 && p[3] > q[1] + 0.1)) && a.y0 < b.y1 - 0.1 && a.y1 > b.y0 + 0.1;
    const zv = this.plano.zonas.filter((z) => vis.has(z.id));
    this.siluetas.forEach((m, id) => { const z = this.plano.zonas.find((q) => q.id === id)!; m.visible = !vis.has(id) && !zv.some((v) => sola(z, v)); });
  }
  mostrar(zonaId: string | null, extra: string[] = []): void {
    const vis = new Set<string>(extra);
    if (zonaId) { for (const v of this.vecindad(zonaId, this.radio)) vis.add(v); }
    else ['atrio', 'vestibulo', 'exterior'].forEach((v) => vis.add(v));
    for (const v of vis) this.construirZona(v); // bajo demanda: solo se construye lo que se va a ver
    this.zonas.forEach((g, k) => { g.visible = vis.has(k); if (vis.has(k)) this.vistoEn.set(k, this.reloj); });
    this.actualizarSiluetas(vis);
    this.lluviaOn = (vis.has('exterior') || vis.has('vestibulo') || zonaId === 'atrio') && this.efectos >= 1;
    if (this.lluvia) this.lluvia.visible = this.lluviaOn;
  }

  setCalidad(c: 'baja' | 'media' | 'alta'): void {
    this.pool.forEach((l, i) => { l.visible = c === 'baja' ? i < 2 : true; });
    if (this.lluvia) this.lluvia.visible = c !== 'baja' && this.lluviaOn;
    this.lluviaOn = this.lluviaOn && c !== 'baja';
  }

  actualizar(dt: number, t: number, foco: THREE.Vector3, zonaActual: string | null): void {
    this.reloj += dt; this.tLimp -= dt;
    if (this.tLimp <= 0) { this.tLimp = 2; for (const [k, g] of [...this.zonas]) if (!g.visible && this.reloj - (this.vistoEn.get(k) ?? 0) > this.retardo) this.descargarZona(k); }
    for (const f of this.anim) f(t, dt);
    if (this.sombraSpot?.visible) { const sp = this.sombraSpot; sp.position.set(foco.x, foco.y + 3.1, foco.z); sp.target.position.set(foco.x, foco.y, foco.z); sp.target.updateMatrixWorld(); }
    if (this.polvo && this.efectos === 2) { this.polvo.visible = zonaActual === 'atrio' || zonaActual === null; if (this.polvo.visible) this.polvo.position.set(foco.x, Math.max(0, foco.y - 1), foco.z); this.polvo.rotation.y += dt * 0.03; }
    for (const p of this.puertas.values()) {
      const objetivo = p.abierta ? 1 : 0;
      p.t += Math.sign(objetivo - p.t) * Math.min(Math.abs(objetivo - p.t), dt * 1.2);
      p.mesh.position.y = p.y0 + p.t * (p.h - 0.15);
      p.mesh.visible = p.t < 0.98;
    }
    // ascensor
    const a = this.ascensor;
    if (Math.abs(a.destino - a.y) > 0.001) { a.y += Math.sign(a.destino - a.y) * Math.min(Math.abs(a.destino - a.y), dt * 1.6); this.col.dinamicos.set('ascensor', a.y); }
    if (a.mesh) a.mesh.position.y = a.y;
    // luces: las más cercanas a la persona jugadora, escaladas por la energía de su zona
    this.tLuces -= dt;
    if (this.tLuces <= 0) {
      this.tLuces = 0.25;
      const cand = this.plano.luces.map((l) => ({ l, d: (l.x - foco.x) ** 2 + (l.y - foco.y) ** 2 + (l.z - foco.z) ** 2 })).sort((p, q) => p.d - q.d);
      this.pool.forEach((pl, i) => {
        const c = cand[i]; if (!c) { pl.intensity = 0; return; }
        const e = c.l.emergencia ? Math.max(0.55, this.energia[c.l.zona] ?? 0.5) : (this.energia[c.l.zona] ?? 0.5);
        pl.position.set(c.l.x, c.l.y, c.l.z); pl.color.setHex(c.l.color); pl.intensity = c.l.intensidad * (0.25 + 0.95 * e);
      });
      const en = this.energia[zonaActual ?? 'atrio'] ?? 0.5;
      this.neon.color.setRGB(0.06 + 0.1 * en, 0.23 + 0.5 * en, 0.25 + 0.55 * en);
      this.hemi.intensity = 0.55 + 0.35 * en; this.amb.intensity = 0.4 + 0.25 * en;
    }
  }
}

/** Gráfica ANTIGUA e inconsistente (Cap. 1 y 2): un punto mal ubicado y la escala vertical cambia entre segmentos. */
export function dibujarGraficaAntigua(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.fillStyle = '#10222a'; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#4a5d63'; c.lineWidth = 1;
  for (let i = 0; i < 6; i++) { const y = 30 + i * ((h - 70) / 5); c.beginPath(); c.moveTo(40, y); c.lineTo(w - 12, y); c.stroke(); }
  const R = DATASET_DISENO.registros;
  const pts = R.map((r, i) => {
    // escala vertical que CAMBIA entre segmentos (inconsistencia) y el jueves desplazado
    const f = i < 3 ? 1 : 0.55; const base = i < 3 ? 2.0 : 2.6;
    const v = (r.nivel - base) * f + (i < 3 ? 0 : 1.1) + (i === 3 ? 0.35 : 0);
    return [48 + i * ((w - 80) / 6), h - 40 - v * ((h - 90) / 2.6)] as const;
  });
  c.strokeStyle = '#d04a3c'; c.lineWidth = 3; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
  pts.forEach((p, i) => { c.fillStyle = i === 3 ? '#e5a84b' : '#f0f0e8'; c.beginPath(); c.arc(p[0], p[1], 5, 0, 7); c.fill(); c.fillStyle = '#b9c6c1'; c.font = '13px sans-serif'; c.textAlign = 'center'; c.fillText(R[i]!.dia.slice(0, 3), p[0], h - 18); });
  c.fillStyle = '#e5a84b'; c.font = 'bold 15px sans-serif'; c.textAlign = 'left'; c.fillText('REPRESENTACIÓN ANTIGUA · SIN ESCALA', 46, 20);
}
