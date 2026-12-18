import * as THREE from 'three';
import { arenaById, difficultyById, statMul, teamById } from './data';
import { BOUND_X, BOUND_Z, GRAVITY, GOAL_H, GOAL_HZ, GOAL_X, KICKOFF_TIME, PITCH_HX, PITCH_HZ, TEAM_SIZE } from './constants';
import type { ActionName, CameraMode, HudSnapshot, InputState, MatchConfig, TeamDef } from './types';
import { animateRig, applyBlood, createPlayerRig, type AnimState, type PlayerRig, type RigLook } from './playerModel';
import { buildArena, type ArenaBuild } from './arena';
import { Sfx } from './audio';
import { BloodFX } from './blood';

type FState = 'idle' | 'run' | 'punch' | 'kick' | 'dive' | 'slam' | 'finisher' | 'block' | 'stun' | 'grabbed' | 'ko' | 'climb' | 'air';

interface AIBrain {
  think: number;
  targetId: number;
  strafeT: number;
  strafeSign: number;
}

interface Fighter {
  id: number;
  team: 0 | 1;
  slot: number;
  number: number;
  name: string;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  vy: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  state: FState;
  st: number;
  dur: number;
  comboStep: number;
  atkDone: boolean;
  grabId: number;
  grabbedBy: number;
  diveAerial: boolean;
  hitSet: Set<number>;
  post: { x: number; z: number } | null;
  cd: { punch: number; kick: number; slam: number; jump: number };
  downed: boolean;
  fallDir: number;
  fallProgress: number;
  koT: number;
  hitFlash: number;
  blood: number;
  bloodApplied: number;
  tumbleA: number;
  tumbleV: number;
  bounce: number;
  isPlayer: boolean;
  scale: number;
  dmgMul: number;
  speedMul: number;
  ai: AIBrain;
  rig: PlayerRig;
  homeX: number;
  homeZ: number;
}

export interface EngineOptions {
  config: MatchConfig;
  quality: 'high' | 'low';
  onHud: (h: HudSnapshot) => void;
  onError?: (msg: string) => void;
}

const COMBAT_DURABILITY = 0.3; // global damage scale → long, gruelling brawls

const FORMATION: [number, number][] = [
  [-10.5, 0],
  [-15, -11],
  [-16, 2],
  [-15, 11],
  [-25, -20],
  [-27, -7],
  [-27, 8],
  [-25, 20],
  [-20, 22],
  [-20, -22],
  [-43, 0],
];

const FIRST_NAMES = ['Rico', 'Kai', 'Toni', 'Jax', 'Leo', 'Milo', 'Dex', 'Nico', 'Zane', 'Ace', 'Vic'];
const LAST_NAMES = ['Vega', 'Stone', 'Reyes', 'Kane', 'Cruz', 'Nova', 'Blaze', 'Frost', 'Diaz', 'King', 'Rhodes'];

const SKINS = ['#f1c27d', '#e0ac69', '#c68642', '#a86b3c', '#8d5524', '#f3d2b3'];
const HAIRS = ['#14100c', '#2a1a10', '#4a3320', '#7a5a34', '#c9a36b', '#0b0b0b', '#d9d9d9'];

function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}
function angDiff(target: number, cur: number) {
  let d = (target - cur) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function makeBallTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f6f8ff';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#12141c';
  const spots: [number, number, number][] = [
    [40, 60, 26], [150, 40, 22], [270, 70, 26], [390, 45, 22], [480, 90, 24],
    [95, 150, 24], [210, 170, 26], [330, 145, 24], [440, 180, 24], [20, 210, 20],
    [160, 235, 18], [290, 225, 20],
  ];
  for (const [x, y, r] of spots) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = 'rgba(0,0,0,0.3)';
  c.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.moveTo(0, 30 + i * 70);
    c.lineTo(512, 20 + i * 70);
    c.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- FX pool
class Fx {
  mesh: THREE.InstancedMesh;
  n = 260;
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  size: Float32Array;
  spin: Float32Array;
  cursor = 0;
  dummy = new THREE.Object3D();
  col = new THREE.Color();
  shocks: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; radius: number; active: boolean }[] = [];
  disposables: Array<{ dispose(): void }> = [];

  constructor(scene: THREE.Scene) {
    const geo = new THREE.IcosahedronGeometry(0.085, 0);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.disposables.push(geo, mat);
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.px = new Float32Array(this.n);
    this.py = new Float32Array(this.n);
    this.pz = new Float32Array(this.n);
    this.vx = new Float32Array(this.n);
    this.vy = new Float32Array(this.n);
    this.vz = new Float32Array(this.n);
    this.life = new Float32Array(this.n);
    this.maxLife = new Float32Array(this.n);
    this.size = new Float32Array(this.n);
    this.spin = new Float32Array(this.n);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.position.set(0, -60, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.n; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.col.set(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);

    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 44);
    this.disposables.push(ringGeo);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      });
      this.disposables.push(m);
      const mesh = new THREE.Mesh(ringGeo, m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.06;
      mesh.visible = false;
      scene.add(mesh);
      this.shocks.push({ mesh, mat: m, t: 0, dur: 1, radius: 1, active: false });
    }
  }

  emit(pos: THREE.Vector3, color: THREE.ColorRepresentation, count: number, speed: number, sizeMul = 1) {
    this.col.set(color);
    let placed = 0;
    for (let i = 0; i < this.n && placed < count; i++) {
      const idx = (this.cursor + i) % this.n;
      if (this.life[idx] > 0) continue;
      const a = Math.random() * Math.PI * 2;
      const el = Math.random() * Math.PI * 0.5 - 0.1;
      const sp = speed * (0.35 + Math.random() * 0.85);
      this.px[idx] = pos.x;
      this.py[idx] = Math.max(0.1, pos.y);
      this.pz[idx] = pos.z;
      this.vx[idx] = Math.cos(a) * Math.cos(el) * sp;
      this.vy[idx] = Math.abs(Math.sin(el)) * sp + speed * 0.3;
      this.vz[idx] = Math.sin(a) * Math.cos(el) * sp;
      this.maxLife[idx] = 0.32 + Math.random() * 0.45;
      this.life[idx] = this.maxLife[idx];
      this.size[idx] = (0.55 + Math.random() * 0.9) * sizeMul;
      this.spin[idx] = Math.random() * 8 - 4;
      this.mesh.setColorAt(idx, this.col);
      placed++;
    }
    this.cursor = (this.cursor + 7) % this.n;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  shock(pos: THREE.Vector3, color: THREE.ColorRepresentation, radius: number, dur: number) {
    let s = this.shocks.find((x) => !x.active);
    if (!s) s = this.shocks[0];
    s.active = true;
    s.t = 0;
    s.dur = dur;
    s.radius = radius;
    s.mat.color.set(color);
    s.mat.opacity = 0.85;
    s.mesh.position.set(pos.x, 0.06, pos.z);
    s.mesh.visible = true;
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] > 0) {
        this.life[i] -= dt;
        this.vy[i] -= 18 * dt;
        this.px[i] += this.vx[i] * dt;
        this.py[i] += this.vy[i] * dt;
        this.pz[i] += this.vz[i] * dt;
        if (this.py[i] < 0.05) {
          this.py[i] = 0.05;
          this.vy[i] *= -0.34;
          this.vx[i] *= 0.72;
          this.vz[i] *= 0.72;
        }
        const k = Math.max(0, this.life[i] / this.maxLife[i]);
        this.dummy.position.set(this.px[i], this.py[i], this.pz[i]);
        const r = this.spin[i] * this.life[i];
        this.dummy.rotation.set(r, r * 0.6, r * 0.3);
        this.dummy.scale.setScalar(this.size[i] * k);
      } else {
        this.dummy.position.set(0, -60, 0);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(0.0001);
      }
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const s of this.shocks) {
      if (!s.active) continue;
      s.t += dt;
      const p = s.t / s.dur;
      if (p >= 1) {
        s.active = false;
        s.mesh.visible = false;
        s.mat.opacity = 0;
        continue;
      }
      const rr = s.radius * (0.22 + 0.78 * Math.sqrt(p));
      s.mesh.scale.set(rr, rr, rr);
      s.mat.opacity = (1 - p) * 0.85;
    }
  }

  dispose() {
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        /* ignore */
      }
    }
  }
}

// ---------------------------------------------------------------- Engine
export class BrawlEngine {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private opts: EngineOptions;
  private sfx = new Sfx();

  private arenaBuild: ArenaBuild & { dispose: () => void };
  private ball: THREE.Mesh;
  private ballVel = new THREE.Vector3();
  private fx: Fx;
  private blood: BloodFX;

  private fighters: Fighter[] = [];
  private controlledId = 0;
  private phase: HudSnapshot['phase'] = 'kickoff';
  private kickoffT = KICKOFF_TIME;
  private elapsed = 0;
  private matchOver = false;
  private winner: 'A' | 'B' | null = null;
  private combo = 0;
  private comboT = 0;
  private bestCombo = 0;
  private finisher = 0;
  private kos = 0;
  private muted = false;

  private camMode: CameraMode = 'third';
  private camYaw = Math.PI / 2;
  private camPitch = 0.34;
  private fpPitch = 0.02;
  private camDist = 7.6;
  private camPos = new THREE.Vector3(0, 8, -14);
  private camLook = new THREE.Vector3();
  private camSnap = true;
  private camFov = 62;

  private shake = 0;
  private zoomKick = 0;
  private excite = 0.08;
  private lastCrowd = -1;

  private input: InputState = { moveX: 0, moveY: 0, sprint: false, block: false };
  private banner: string | null = null;
  private bannerT = 0;
  private bannerKey = 0;
  private message: string | null = null;
  private messageT = 0;
  private messageKey = 0;
  private autoSwitchT = 1.0;

  private hudDirty = true;
  private hudT = 0;
  private running = false;
  private raf = 0;
  private lastT = 0;
  private ro: ResizeObserver | null = null;
  private tmpV = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    this.canvas = canvas;
    this.opts = opts;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.quality === 'high', powerPreference: 'high-performance', alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.quality === 'high' ? 2 : 1.25));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.08, 950);

    const def = arenaById(opts.config.arena);
    this.scene.fog = new THREE.FogExp2(def.fog, def.fogDensity);
    this.scene.background = new THREE.Color(def.skyMid);

    this.arenaBuild = buildArena(def, opts.quality) as ArenaBuild & { dispose: () => void };
    this.scene.add(this.arenaBuild.root);

    const ballTex = makeBallTexture();
    const ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.45, metalness: 0.05 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), ballMat);
    this.ball.castShadow = true;
    this.ball.position.set(0, 0.22, 0);
    this.scene.add(this.ball);

    this.fx = new Fx(this.scene);
    this.blood = new BloodFX(this.scene);

    this.camYaw = Math.PI / 2;
    this.spawnTeams(opts.config);
    this.resize();

    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);

    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    window.addEventListener('resize', this.onWinResize);
    canvas.addEventListener('webglcontextlost', this.onCtxLost);
  }

  // ------------------------------------------------------------ lifecycle
  start() {
    if (this.running) return;
    this.running = true;
    this.lastT = performance.now();
    this.sfx.ensure();
    this.sfx.startCrowd();
    this.sfx.whistle();
    this.banner = 'KICKOFF! GET TO THE BALL';
    this.bannerKey++;
    this.bannerT = 2.6;
    this.publish(true);
    this.raf = requestAnimationFrame(this.loop);
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('resize', this.onWinResize);
    this.canvas.removeEventListener('webglcontextlost', this.onCtxLost);
    this.ro?.disconnect();
    this.sfx.dispose();
    this.disposeWorld();
    this.renderer.dispose();
  }

  private disposeWorld() {
    for (const f of this.fighters) {
      this.scene.remove(f.rig.root);
      this.scene.remove(f.rig.overlay);
      for (const d of f.rig.disposables) {
        try {
          d.dispose();
        } catch {
          /* ignore */
        }
      }
    }
    this.fighters = [];
    this.scene.remove(this.ball);
    this.ball.geometry.dispose();
    (this.ball.material as THREE.Material).dispose();
    const map = (this.ball.material as THREE.MeshStandardMaterial).map;
    map?.dispose();
    this.fx.dispose();
    this.scene.remove(this.fx.mesh);
    for (const s of this.fx.shocks) this.scene.remove(s.mesh);
    this.blood.dispose();
    if (this.arenaBuild && this.arenaBuild.root.parent) {
      this.scene.remove(this.arenaBuild.root);
      this.arenaBuild.dispose();
    }
  }

  /** Full reset with the same settings (fresh bodies & state). */
  requestRematch() {
    this.disposeWorld();
    this.ball = this.rebuildBall();
    this.fx = new Fx(this.scene);
    this.blood = new BloodFX(this.scene);
    this.phase = 'kickoff';
    this.kickoffT = KICKOFF_TIME;
    this.elapsed = 0;
    this.matchOver = false;
    this.winner = null;
    this.combo = 0;
    this.comboT = 0;
    this.bestCombo = 0;
    this.finisher = 0;
    this.kos = 0;
    this.shake = 0;
    this.zoomKick = 0;
    this.excite = 0.08;
    this.camYaw = Math.PI / 2;
    this.camPitch = 0.34;
    this.fpPitch = 0.02;
    this.camSnap = true;
    this.controlledId = 0;
    this.autoSwitchT = 1.0;
    this.ballVel.set(0, 0, 0);
    this.spawnTeams(this.opts.config);
    this.banner = 'KICKOFF! GET TO THE BALL';
    this.bannerKey++;
    this.bannerT = 2.6;
    this.message = null;
    this.publish(true);
  }

  private rebuildBall(): THREE.Mesh {
    const ballTex = makeBallTexture();
    const ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.45, metalness: 0.05 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), ballMat);
    b.castShadow = true;
    b.position.set(0, 0.22, 0);
    this.scene.add(b);
    return b;
  }

  // ------------------------------------------------------------ setup
  private spawnTeams(cfg: MatchConfig) {
    const def = arenaById(cfg.arena);
    const diff = difficultyById(cfg.difficulty);
    const teamA = teamById(cfg.teamA);
    const teamB = teamById(cfg.teamB);

    for (let ti = 0; ti < 2; ti++) {
      const team = ti === 0 ? teamA : teamB;
      const mul = ti === 0 ? 1 : 1; // stat mul applied below
      for (let s = 0; s < TEAM_SIZE; s++) {
        const id = ti * TEAM_SIZE + s;
        const [fx0, fz0] = FORMATION[s];
        const hx = ti === 0 ? fx0 : -fx0;
        const hz = ti === 0 ? fz0 : -fz0;
        const look: RigLook = {
          jersey: team.jersey,
          jerseyAlt: team.jerseyAlt,
          shorts: team.shorts,
          socks: team.socks,
          accent: team.accent,
          skin: SKINS[(id * 5 + 2) % SKINS.length],
          hair: HAIRS[(id * 3 + 1) % HAIRS.length],
          number: s + 1,
          emblem: team.emblem,
          neon: ti === 0 ? (s === 0 ? '#22e6ff' : team.accent) : '#ff3b4e',
        };
        const rig = createPlayerRig(look);
        rig.marker.visible = false;
        rig.ring.visible = false;
        rig.outline.visible = false;
        if (ti === 0 && s === 0) {
          // bright tactical ring for the player
          rig.ring.visible = true;
        }
        this.scene.add(rig.root);
        this.scene.add(rig.overlay);

        const maxHp = Math.round(statMul.hp(team) * (0.94 + Math.random() * 0.12));
        const speedMul = statMul.speed(team) * (ti === 1 ? diff.aiSpeed : 1) * (s === 0 ? 1 : 0.97);
        const dmgMul = statMul.power(team) * mul * (ti === 1 ? diff.enemyDmg : 1);

        const f: Fighter = {
          id,
          team: ti as 0 | 1,
          slot: s,
          number: s + 1,
          name: `${FIRST_NAMES[s % FIRST_NAMES.length]} ${LAST_NAMES[(s * 3 + ti * 4) % LAST_NAMES.length]}`,
          pos: new THREE.Vector3(hx, 0, hz),
          vel: new THREE.Vector3(),
          vy: 0,
          yaw: ti === 0 ? Math.PI / 2 : -Math.PI / 2,
          hp: maxHp,
          maxHp,
          alive: true,
          state: 'idle',
          st: 0,
          dur: 0,
          comboStep: 0,
          atkDone: false,
          grabId: -1,
          grabbedBy: -1,
          diveAerial: false,
          hitSet: new Set<number>(),
          post: null,
          cd: { punch: 0, kick: 0, slam: 0, jump: 0 },
          downed: false,
          fallDir: 1,
          fallProgress: 0,
          koT: 0,
          hitFlash: 0,
          blood: 0,
          bloodApplied: 0,
          tumbleA: 0,
          tumbleV: 0,
          bounce: 0,
          isPlayer: id === 0,
          scale: 0.94 + Math.random() * 0.12,
          dmgMul,
          speedMul,
          ai: { think: 0.15 + Math.random() * 0.4, targetId: -1, strafeT: 0, strafeSign: 1 },
          rig,
          homeX: hx,
          homeZ: hz,
        };
        this.fighters.push(f);
      }
    }
    // keep arena def referenced
    void def;
  }

  // ------------------------------------------------------------ input API
  setInput(partial: Partial<InputState>) {
    Object.assign(this.input, partial);
  }

  pressAction(name: ActionName) {
    this.sfx.ensure();
    const f = this.ctrl();
    if (this.phase === 'over' || !f.alive) {
      this.sfx.deny();
      return;
    }
    if (f.state === 'stun' || f.state === 'grabbed' || f.state === 'ko') {
      if (name !== 'block') this.sfx.deny();
      return;
    }
    if (this.phase === 'kickoff' && (name === 'punch' || name === 'kick' || name === 'slam' || name === 'finisher')) {
      this.showMessage('KICKOFF! Sprint to the ball — the brawl starts on contact');
      this.sfx.deny();
      return;
    }
    switch (name) {
      case 'punch':
        this.tryPunch(f);
        break;
      case 'kick':
        this.tryKick(f);
        break;
      case 'slam':
        this.trySlam(f);
        break;
      case 'jump':
        this.tryJump(f);
        break;
      case 'finisher':
        this.tryFinisher(f);
        break;
      case 'block':
        break;
    }
    this.publish(true);
  }

  toggleCamera() {
    this.camMode = this.camMode === 'third' ? 'first' : 'third';
    this.camSnap = true;
    if (this.camMode === 'first') {
      this.camYaw = this.ctrl().yaw;
      this.fpPitch = 0.02;
    }
    this.publish(true);
  }

  switchPlayer(): boolean {
    const cur = this.ctrl();
    for (let k = 1; k <= TEAM_SIZE; k++) {
      const cand = this.fighters[(cur.id + k) % TEAM_SIZE];
      if (cand.alive && cand.team === 0) {
        this.setControlled(cand.id);
        return true;
      }
    }
    this.showMessage('NO TEAMMATES LEFT TO CONTROL');
    this.sfx.deny();
    this.publish(true);
    return false;
  }

  private setControlled(id: number) {
    for (const f of this.fighters) f.isPlayer = f.id === id;
    this.controlledId = id;
    const f = this.fighters[id];
    this.camYaw = f.yaw;
    this.camSnap = true;
    this.showMessage(`YOU CONTROL #${f.number} ${f.name.toUpperCase()}`);
    this.publish(true);
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.sfx.ensure();
    this.sfx.setMuted(m);
    this.publish(true);
  }

  private ctrl() {
    return this.fighters[this.controlledId];
  }

  // ------------------------------------------------------------ pointer look
  private dragging = false;
  private lastPX = 0;
  private lastPY = 0;

  private onPointerDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement) !== this.canvas) return;
    this.dragging = true;
    this.lastPX = e.clientX;
    this.lastPY = e.clientY;
  };
  private onPointerMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPX;
    const dy = e.clientY - this.lastPY;
    this.lastPX = e.clientX;
    this.lastPY = e.clientY;
    if (this.camMode === 'first') {
      this.camYaw -= dx * 0.0045;
      this.fpPitch = clamp(this.fpPitch + dy * 0.0035, -0.75, 0.85);
      this.ctrl().yaw = this.camYaw;
    } else {
      this.camYaw -= dx * 0.006;
      this.camPitch = clamp(this.camPitch + dy * 0.004, 0.06, 0.9);
    }
  };
  private onPointerUp = () => {
    this.dragging = false;
  };
  private onWinResize = () => this.resize();
  private onCtxLost = (e: Event) => {
    e.preventDefault();
    this.opts.onError?.('WebGL context lost. Reload to restart the match.');
  };

  private resize() {
    const w = this.canvas.clientWidth || window.innerWidth || 1;
    const h = this.canvas.clientHeight || window.innerHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ loop
  private loop = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = clamp((now - this.lastT) / 1000, 0.001, 0.034);
    this.lastT = now;
    try {
      this.step(dt);
      this.renderer.render(this.scene, this.camera);
    } catch (err) {
      console.error(err);
      this.opts.onError?.('Runtime error while rendering the match.');
      this.running = false;
    }
    this.hudT -= dt;
    if (this.hudDirty || this.hudT <= 0) {
      this.publish();
      this.hudT = 0.08;
      this.hudDirty = false;
    }
  };

  private step(dt: number) {
    // ---- timers
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) {
        this.banner = null;
        this.hudDirty = true;
      }
    }
    if (this.messageT > 0) {
      this.messageT -= dt;
      if (this.messageT <= 0) {
        this.message = null;
        this.hudDirty = true;
      }
    }
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0 && this.combo > 0) {
        this.combo = 0;
        this.hudDirty = true;
      }
    }
    this.shake *= Math.exp(-5.5 * dt);
    if (this.shake < 0.012) this.shake = 0;
    this.zoomKick *= Math.exp(-4.2 * dt);
    this.excite += ((this.phase === 'brawl' ? 0.2 : this.phase === 'over' ? 0.7 : 0.06) - this.excite) * Math.min(1, dt * 1.3);

    if (this.phase !== 'over') this.elapsed += dt;

    if (this.phase === 'kickoff') {
      this.kickoffT -= dt;
      if (this.kickoffT <= 0) this.beginBrawl();
    }

    // ---- fighters
    for (const f of this.fighters) {
      f.cd.punch = Math.max(0, f.cd.punch - dt);
      f.cd.kick = Math.max(0, f.cd.kick - dt);
      f.cd.slam = Math.max(0, f.cd.slam - dt);
      f.cd.jump = Math.max(0, f.cd.jump - dt);
      if (f.hitFlash > 0) f.hitFlash -= dt;

      if (f.state === 'ko') {
        this.updateKO(f, dt);
        continue;
      }
      if (f.state === 'grabbed') continue;
      if (f.state === 'climb') {
        this.updateClimb(f, dt);
        continue;
      }
      f.st += dt;
      if (f.isPlayer) this.updatePlayer(f, dt);
      else this.updateAI(f, dt);
      this.resolveAttackState(f, dt);
      // horizontal integration
      f.pos.x += f.vel.x * dt;
      f.pos.z += f.vel.z * dt;
      // bounds
      if (f.pos.x > BOUND_X) {
        f.pos.x = BOUND_X;
        f.vel.x = -Math.abs(f.vel.x) * 0.35;
      } else if (f.pos.x < -BOUND_X) {
        f.pos.x = -BOUND_X;
        f.vel.x = Math.abs(f.vel.x) * 0.35;
      }
      if (f.pos.z > BOUND_Z) {
        f.pos.z = BOUND_Z;
        f.vel.z = -Math.abs(f.vel.z) * 0.35;
      } else if (f.pos.z < -BOUND_Z) {
        f.pos.z = -BOUND_Z;
        f.vel.z = Math.abs(f.vel.z) * 0.35;
      }
      // friction for non-locomotion states
      if (f.state !== 'idle' && f.state !== 'run' && f.state !== 'block' && f.state !== 'air' && f.state !== 'dive') {
        const k = Math.exp(-7 * dt);
        f.vel.x *= k;
        f.vel.z *= k;
      } else if (f.state === 'dive') {
        const k = Math.exp(-0.9 * dt);
        f.vel.x *= k;
        f.vel.z *= k;
      }
      // vertical physics
      this.integrateY(f, dt);
      // state expiry
      if (f.state !== 'block' && f.state !== 'air' && f.state !== 'idle' && f.state !== 'run' && f.st >= f.dur) {
        if (f.state === 'slam') this.releaseGrab(f, true);
        f.state = 'idle';
        f.st = 0;
        f.dur = 0;
        f.downed = false;
      }
      // locomotion tag
      const sp = Math.hypot(f.vel.x, f.vel.z);
      if (f.state === 'idle' && sp > 1.4) f.state = 'run';
      else if (f.state === 'run' && sp <= 1.4) f.state = 'idle';
      if (f.state === 'air' && f.st > 2.4) {
        f.state = 'idle';
        f.st = 0;
        f.pos.y = 0;
        f.vy = 0;
      }
    }

    // ---- ball
    this.updateBall(dt);

    // ---- kickoff scrum trigger / separation
    this.collisions(dt);

    // ---- auto-switch when player is downed
    const c = this.ctrl();
    if (this.phase !== 'over' && !c.alive) {
      this.autoSwitchT -= dt;
      if (this.autoSwitchT <= 0) {
        const ok = this.switchPlayer();
        this.autoSwitchT = ok ? 1.0 : 0.6;
      }
    } else {
      this.autoSwitchT = 0.9;
    }

    // ---- match end
    if (this.phase === 'brawl') {
      const a = this.countAlive(0);
      const b = this.countAlive(1);
      if (a === 0 || b === 0) this.endMatch(a, b);
    }

    // ---- visuals
    this.syncVisuals(dt);
    this.fx.update(dt);
    this.blood.update(dt);
    this.arenaBuild.update(dt, this.excite, this.elapsed);

    // crowd audio
    const excite = this.phase === 'over' ? 0.5 : this.excite;
    if (Math.abs(excite - this.lastCrowd) > 0.06) {
      this.lastCrowd = excite;
      this.sfx.setCrowd(excite);
    }

    // ---- camera
    this.updateCamera(dt);
  }

  private countAlive(team: 0 | 1) {
    let n = 0;
    for (const f of this.fighters) if (f.team === team && f.alive) n++;
    return n;
  }

  // ------------------------------------------------------------ kickoff / brawl
  private beginBrawl() {
    if (this.phase !== 'kickoff') return;
    this.phase = 'brawl';
    this.banner = 'FORGET THE BALL - FIGHT!';
    this.bannerKey++;
    this.bannerT = 3.0;
    this.sfx.siren();
    this.excite = 1;
    this.shake = Math.max(this.shake, 0.45);
    this.zoomKick = 0.7;
    const dir = Math.random() < 0.5 ? -1 : 1;
    this.ballVel.set(dir * (7 + Math.random() * 7), 4.5, (Math.random() - 0.5) * 12);
    for (const f of this.fighters) {
      f.ai.think = 0.05 + Math.random() * 0.45;
      f.ai.targetId = -1;
      if (f.state === 'block') f.state = 'idle';
    }
    this.publish(true);
  }

  private endMatch(a: number, b: number) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.matchOver = true;
    this.winner = a > b ? 'A' : b > a ? 'B' : null;
    this.banner =
      this.winner === 'A' ? 'VICTORY — LAST TEAM STANDING!' : this.winner === 'B' ? 'DEFEATED — YOUR TEAM IS DOWN' : 'DRAW — EVERYONE DOWN';
    this.bannerKey++;
    this.bannerT = 9999;
    this.sfx.whistle();
    // release any lingering grabs
    for (const f of this.fighters) {
      if (f.grabId >= 0) this.releaseGrab(f, true);
    }
    this.publish(true);
  }

  private updateBall(dt: number) {
    const b = this.ball;
    if (b.position.y > 0.22 || this.ballVel.y > 0) {
      this.ballVel.y -= GRAVITY * dt;
      b.position.y += this.ballVel.y * dt;
      if (b.position.y < 0.22) {
        b.position.y = 0.22;
        if (this.ballVel.y < -1.5) this.ballVel.y = -this.ballVel.y * 0.5;
        else this.ballVel.y = 0;
      }
    }
    b.position.x += this.ballVel.x * dt;
    b.position.z += this.ballVel.z * dt;
    const fr = Math.exp(-(this.phase === 'kickoff' ? 0.5 : 0.42) * dt);
    this.ballVel.x *= fr;
    this.ballVel.z *= fr;
    if (Math.abs(b.position.x) > PITCH_HX - 0.8) {
      b.position.x = Math.sign(b.position.x) * (PITCH_HX - 0.8);
      this.ballVel.x *= -0.55;
    }
    if (Math.abs(b.position.z) > PITCH_HZ - 0.8) {
      b.position.z = Math.sign(b.position.z) * (PITCH_HZ - 0.8);
      this.ballVel.z *= -0.55;
    }
    b.rotation.x += this.ballVel.z * dt * 2.4;
    b.rotation.z -= this.ballVel.x * dt * 2.4;

    if (this.phase === 'kickoff') {
      for (const f of this.fighters) {
        if (!f.alive) continue;
        const dx = b.position.x - f.pos.x;
        const dz = b.position.z - f.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15 && f.pos.y < 0.6) {
          const nx = dx / (d || 1);
          const nz = dz / (d || 1);
          const power = 10 + Math.random() * 9;
          this.ballVel.x = nx * power + (Math.random() - 0.5) * 6;
          this.ballVel.z = nz * power + (Math.random() - 0.5) * 6;
          this.ballVel.y = 3.5 + Math.random() * 3;
          this.excite = 1;
          this.beginBrawl();
          break;
        }
      }
    }
  }

  private collisions(dt: number) {
    const fs = this.fighters;
    void dt;
    for (let i = 0; i < fs.length; i++) {
      const a = fs[i];
      if (!a.alive || a.state === 'grabbed' || a.state === 'ko' || a.state === 'climb') continue;
      for (let j = i + 1; j < fs.length; j++) {
        const b = fs[j];
        if (!b.alive || b.state === 'grabbed' || b.state === 'ko' || b.state === 'climb') continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        const minD = 0.92 * ((a.scale + b.scale) / 2);
        const yGap = Math.abs(a.pos.y - b.pos.y) > 1.4;
        if (d2 < minD * minD && d2 > 0.0001 && !yGap) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * (a.team === b.team ? 0.68 : 0.5);
          const nx = dx / d;
          const nz = dz / d;
          a.pos.x -= nx * push;
          a.pos.z -= nz * push;
          b.pos.x += nx * push;
          b.pos.z += nz * push;
          if (a.team !== b.team && a.state !== 'slam' && b.state !== 'slam' && a.state !== 'dive' && b.state !== 'dive') {
            const ka = Math.hypot(a.vel.x, a.vel.z);
            const kb = Math.hypot(b.vel.x, b.vel.z);
            if (ka > kb) {
              a.vel.x *= 0.55;
              a.vel.z *= 0.55;
            } else {
              b.vel.x *= 0.55;
              b.vel.z *= 0.55;
            }
            // kickoff scrum trigger: opponents colliding near the ball
            if (this.phase === 'kickoff') {
              const nearBall = Math.hypot(a.pos.x - this.ball.position.x, a.pos.z - this.ball.position.z) < 9 || Math.hypot(b.pos.x - this.ball.position.x, b.pos.z - this.ball.position.z) < 9;
              if (nearBall) this.beginBrawl();
            }
          }
        }
      }
    }
  }

  // ------------------------------------------------------------ helpers
  private moveSpeed(f: Fighter, sprint: boolean, blocking: boolean) {
    const base = 8.4 * f.speedMul * (f.isPlayer ? 1.05 : 1);
    return base * (sprint ? 1.3 : 1) * (blocking ? 0.42 : 1);
  }

  private faceYaw(f: Fighter, target: number, rate: number, dt: number) {
    const d = angDiff(target, f.yaw);
    f.yaw += d * Math.min(1, dt * rate);
  }

  private facingVec(f: Fighter) {
    return { x: Math.sin(f.yaw), z: Math.cos(f.yaw) };
  }

  private findTargetInArc(f: Fighter, reach: number, arcCos: number): Fighter | null {
    const F = this.facingVec(f);
    let best: Fighter | null = null;
    let bestD = reach;
    for (const o of this.fighters) {
      if (o.team === f.team || !o.alive || o.state === 'grabbed' || o.state === 'ko') continue;
      if (Math.abs(o.pos.y - f.pos.y) > 1.7) continue;
      const dx = o.pos.x - f.pos.x;
      const dz = o.pos.z - f.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > bestD + 0.15) continue;
      const dot = d > 0.001 ? (dx * F.x + dz * F.z) / d : 1;
      if (dot < arcCos) continue;
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  private nearestEnemy(f: Fighter, range: number): Fighter | null {
    let best: Fighter | null = null;
    let bestD = range;
    for (const o of this.fighters) {
      if (o.team === f.team || !o.alive || o.state === 'grabbed' || o.state === 'ko') continue;
      const d = Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  private aimAt(f: Fighter, px: number, pz: number) {
    const yaw = Math.atan2(px - f.pos.x, pz - f.pos.z);
    f.yaw = yaw;
    if (f.isPlayer && this.camMode === 'first') this.camYaw = yaw;
  }

  private aimAssist(f: Fighter, range: number) {
    const t = this.nearestEnemy(f, range);
    if (t) this.aimAt(f, t.pos.x, t.pos.z);
  }

  private addCombo(dmg: number) {
    this.combo++;
    this.comboT = 2.6;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    this.finisher = Math.min(100, this.finisher + dmg * 2.2 + 5.5);
    this.hudDirty = true;
  }

  private showMessage(text: string, keep = 2.4) {
    this.message = text;
    this.messageKey++;
    this.messageT = keep;
  }

  // ------------------------------------------------------------ control: player
  private camBasis() {
    const s = Math.sin(this.camYaw);
    const c = Math.cos(this.camYaw);
    return { fx: s, fz: c, rx: -c, rz: s };
  }

  private updatePlayer(f: Fighter, dt: number) {
    if (this.camMode === 'first') {
      f.yaw = this.camYaw;
    }
    // block handling
    const canBlock = this.input.block && f.pos.y <= 0.12 && this.phase !== 'kickoff';
    if (canBlock && (f.state === 'idle' || f.state === 'run')) {
      f.state = 'block';
      f.st = 0;
    } else if (f.state === 'block' && !canBlock) {
      f.state = 'idle';
    }

    const canMove = f.state === 'idle' || f.state === 'run' || f.state === 'block' || f.state === 'air';
    const b = this.camBasis();
    let dx = b.fx * this.input.moveY + b.rx * this.input.moveX;
    let dz = b.fz * this.input.moveY + b.rz * this.input.moveX;
    let len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
      len = 1;
    }

    if (canMove) {
      if (len > 0.04) {
        this.moveFighter(f, dx, dz, this.input.sprint, dt);
        // gentle follow-cam alignment on forward-ish movement in 3rd person
        if (this.camMode !== 'first' && Math.abs(this.input.moveX) < 0.3) {
          const d = angDiff(f.yaw, this.camYaw);
          this.camYaw += d * Math.min(1, dt * 1.9);
        }
      } else {
        const k = Math.exp(-9 * dt);
        f.vel.x *= k;
        f.vel.z *= k;
        // idle auto-face nearest threat (3rd person only)
        if (this.camMode !== 'first' && (f.state === 'idle' || f.state === 'block')) {
          const t = this.nearestEnemy(f, 5.5);
          if (t) {
            const yaw = Math.atan2(t.pos.x - f.pos.x, t.pos.z - f.pos.z);
            this.faceYaw(f, yaw, 3.2, dt);
          }
        }
      }
    }
  }

  private moveFighter(f: Fighter, dx: number, dz: number, sprint: boolean, dt: number) {
    const len = Math.hypot(dx, dz);
    if (len < 0.001) {
      const k = Math.exp(-9 * dt);
      f.vel.x *= k;
      f.vel.z *= k;
      return;
    }
    const nx = dx / len;
    const nz = dz / len;
    const sp = this.moveSpeed(f, sprint, f.state === 'block') * Math.min(1, len);
    const tx = nx * sp;
    const tz = nz * sp;
    const k = Math.min(1, dt * (f.state === 'air' ? 3.5 : 11));
    f.vel.x += (tx - f.vel.x) * k;
    f.vel.z += (tz - f.vel.z) * k;
    if (!(f.isPlayer && this.camMode === 'first')) {
      this.faceYaw(f, Math.atan2(nx, nz), 12, dt);
    }
  }

  // ------------------------------------------------------------ control: AI
  private targetOccupancy(team: 0 | 1) {
    const m = new Map<number, number>();
    for (const f of this.fighters) {
      if (f.team !== team || !f.alive || f.ai.targetId < 0) continue;
      const t = this.fighters[f.ai.targetId];
      if (!t || t.id === f.id || !t.alive) continue;
      m.set(t.id, (m.get(t.id) ?? 0) + 1);
    }
    return m;
  }

  private separationPush(f: Fighter): { x: number; z: number } {
    let sx = 0;
    let sz = 0;
    for (const o of this.fighters) {
      if (o.id === f.id || o.team !== f.team || !o.alive || o.state === 'ko') continue;
      const dx = f.pos.x - o.pos.x;
      const dz = f.pos.z - o.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 0.0001 && d2 < 5.3) {
        const d = Math.sqrt(d2);
        const w = (2.3 - d) / 2.3;
        sx += (dx / d) * w;
        sz += (dz / d) * w;
      }
    }
    return { x: sx, z: sz };
  }

  private pickNearestEnemy(f: Fighter): Fighter | null {
    // Duel distribution: mirrored-lane duel first, then the least-crowded
    // enemy, with a penalty for the centre pile-up and a bias toward the
    // fighter's own lane so the 22-man war spreads across the whole pitch.
    const counts = this.targetOccupancy(f.team);
    const mirror = this.fighters[(f.team === 0 ? 1 : 0) * TEAM_SIZE + f.slot];
    const anchorX = f.homeX * 0.35;
    const anchorZ = f.homeZ;
    let best: Fighter | null = null;
    let bestScore = 1e9;
    for (const o of this.fighters) {
      if (o.team === f.team || !o.alive || o.state === 'ko' || o.state === 'grabbed') continue;
      const d = Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z);
      const crowd = (counts.get(o.id) ?? 0) * 11;
      const centre = Math.max(0, 1 - Math.hypot(o.pos.x, o.pos.z) / 17) * 8;
      const laneBias = Math.hypot(o.pos.x - anchorX, (o.pos.z - anchorZ) * 1.6) * 0.35;
      const mirrorBonus = mirror && mirror.id === o.id && mirror.alive ? -7 : 0;
      const score = d * 0.8 + crowd + centre + laneBias + mirrorBonus + Math.random() * 2;
      if (score < bestScore) {
        bestScore = score;
        best = o;
      }
    }
    if (!best) {
      for (const o of this.fighters) {
        if (o.team === f.team || !o.alive) continue;
        best = o;
        break;
      }
    }
    return best;
  }

  private updateAI(f: Fighter, dt: number) {
    const diff = difficultyById(this.opts.config.difficulty);
    const isEnemy = f.team === 1;

    // blocking state countdown
    if (f.state === 'block') {
      if (f.st >= f.dur) {
        f.state = 'idle';
        f.st = 0;
      } else {
        const k = Math.exp(-10 * dt);
        f.vel.x *= k;
        f.vel.z *= k;
        return;
      }
    }

    // kickoff: only the two brightest sprinters chase the ball; everyone else
    // breaks into their mirrored lane so the brawl starts spread across the pitch
    if (this.phase === 'kickoff') {
      const bx = this.ball.position.x - f.pos.x;
      const bz = this.ball.position.z - f.pos.z;
      const bd = Math.hypot(bx, bz);
      if (f.slot <= 1) {
        if (bd > 0.25) this.moveFighter(f, bx, bz, true, dt);
        else {
          f.vel.x *= 0.9;
          f.vel.z *= 0.9;
        }
      } else {
        const enemy = this.fighters[(f.team === 0 ? 1 : 0) * TEAM_SIZE + f.slot];
        const lx = (f.homeX + enemy.homeX) * 0.5 - f.pos.x;
        const lz = f.homeZ * 0.7 - f.pos.z;
        const ld = Math.hypot(lx, lz);
        if (ld > 1.1) this.moveFighter(f, lx, lz, ld > 8, dt);
        else {
          const k = Math.exp(-9 * dt);
          f.vel.x *= k;
          f.vel.z *= k;
          this.faceYaw(f, Math.atan2(enemy.pos.x - f.pos.x, enemy.pos.z - f.pos.z), 6, dt);
        }
      }
      return;
    }

    if (this.phase === 'over') {
      const k = Math.exp(-8 * dt);
      f.vel.x *= k;
      f.vel.z *= k;
      return;
    }

    if (f.state !== 'idle' && f.state !== 'run') return;

    // choose target
    let tgt = f.ai.targetId >= 0 ? this.fighters[f.ai.targetId] : null;
    if (!tgt || !tgt.alive || tgt.team === f.team || tgt.state === 'ko' || tgt.state === 'grabbed') {
      tgt = this.pickNearestEnemy(f);
      f.ai.targetId = tgt ? tgt.id : -1;
      f.ai.think = 0.1 + Math.random() * 0.3;
    }
    if (!tgt) {
      f.vel.x *= 0.9;
      f.vel.z *= 0.9;
      return;
    }

    const dx = tgt.pos.x - f.pos.x;
    const dz = tgt.pos.z - f.pos.z;
    const d = Math.hypot(dx, dz);
    const nx = dx / (d || 1);
    const nz = dz / (d || 1);
    const aggro = isEnemy ? diff.aiAggro : 0.92;
    const rateMul = isEnemy ? diff.aiRate : 1.02;

    // strafing
    if (f.ai.strafeT > 0) {
      f.ai.strafeT -= dt;
      const px = -nz * f.ai.strafeSign;
      const pz = nx * f.ai.strafeSign;
      this.moveFighter(f, px + nx * 0.3, pz + nz * 0.3, false, dt);
      return;
    }

    f.ai.think -= dt;
    const grabReady = f.cd.slam <= 0 && d < 1.85 && tgt.state !== 'block' && tgt.state !== 'finisher' && tgt.pos.y < 0.5;

    if (d < 2.05 && Math.abs(tgt.pos.y - f.pos.y) < 1.6) {
      // in striking range: face the target
      this.faceYaw(f, Math.atan2(nx, nz), 14, dt);
      const k = Math.exp(-10 * dt);
      f.vel.x *= k;
      f.vel.z *= k;

      if (f.ai.think <= 0) {
        f.ai.think = (0.55 + Math.random() * 0.6) / Math.max(0.5, aggro);
        const r = Math.random() * aggro;
        // chance to block an incoming attack
        const threat = tgt.state === 'punch' || tgt.state === 'kick' || tgt.state === 'slam' || tgt.state === 'dive' || tgt.state === 'finisher';
        const blockChance = isEnemy ? diff.aiBlock : 0.13;
        if (threat && Math.random() < blockChance * 1.6) {
          f.state = 'block';
          f.st = 0;
          f.dur = 0.55;
          return;
        }
        if (grabReady && r > 0.78) {
          this.aimAt(f, tgt.pos.x, tgt.pos.z);
          this.startSlam(f, tgt, rateMul, 1);
          return;
        }
        if (f.cd.punch <= 0 && r < 0.5) {
          this.aimAt(f, tgt.pos.x, tgt.pos.z);
          this.startPunch(f, 0, rateMul, 1);
          return;
        }
        if (f.cd.kick <= 0 && r < 0.8) {
          this.aimAt(f, tgt.pos.x, tgt.pos.z);
          this.startKick(f, rateMul, 1);
          return;
        }
        f.ai.strafeT = 0.3 + Math.random() * 0.35;
        f.ai.strafeSign = Math.random() < 0.5 ? -1 : 1;
      }
    } else {
      // close the distance, steering around teammates so nobody piles up
      const sep = this.separationPush(f);
      this.moveFighter(f, nx + sep.x * 1.15, nz + sep.z * 1.15, d > 6, dt);
    }
  }

  // ------------------------------------------------------------ attacks (start)
  private startPunch(f: Fighter, step: number, rateMul = 1, contactMul = 1) {
    f.state = 'punch';
    f.st = 0;
    f.comboStep = step;
    f.dur = step >= 2 ? 0.56 : 0.36;
    f.atkDone = false;
    f.vel.x *= 0.25;
    f.vel.z *= 0.25;
    f.cd.punch = (step >= 2 ? 0.55 : 0.16) * rateMul * (contactMul === 1 ? 1 : 1.05);
    this.sfx.whoosh();
  }

  private startKick(f: Fighter, rateMul = 1, _contactMul = 1) {
    f.state = 'kick';
    f.st = 0;
    f.dur = 0.5;
    f.comboStep = 0;
    f.atkDone = false;
    f.cd.kick = 0.8 * rateMul;
    f.vel.x *= 0.3;
    f.vel.z *= 0.3;
    this.sfx.whoosh();
  }

  private startDropkick(f: Fighter, rateMul = 1) {
    const F = this.facingVec(f);
    f.state = 'dive';
    f.st = 0;
    f.dur = 0.85;
    f.atkDone = false;
    f.diveAerial = false;
    f.hitSet.clear();
    f.post = null;
    f.pos.y = Math.max(f.pos.y, 0.25);
    f.vy = 3.9;
    f.vel.x = F.x * 11.5;
    f.vel.z = F.z * 11.5;
    f.cd.kick = 1.3 * rateMul;
    f.cd.punch = 0.4 * rateMul;
    this.sfx.whoosh();
  }

  private startAerialDive(f: Fighter, fromPost: boolean) {
    const F = this.facingVec(f);
    f.state = 'dive';
    f.st = 0;
    f.dur = 1.25;
    f.atkDone = false;
    f.diveAerial = true;
    f.hitSet.clear();
    f.post = null;
    f.vy = fromPost ? 4.4 : 2.4;
    f.vel.x = F.x * (fromPost ? 11.5 : 9.5);
    f.vel.z = F.z * (fromPost ? 11.5 : 9.5);
    f.cd.jump = 1.15;
    f.cd.kick = 0.8;
    this.sfx.whoosh();
  }

  private startSlam(f: Fighter, v: Fighter, rateMul = 1, _contactMul = 1) {
    f.state = 'slam';
    f.st = 0;
    f.dur = 1.04;
    f.comboStep = 0;
    f.atkDone = false;
    f.grabId = v.id;
    f.cd.slam = 2.5 * rateMul;
    f.vel.set(0, 0, 0);
    if (v.grabId >= 0) this.releaseGrab(v, true);
    v.state = 'grabbed';
    v.st = 0;
    v.dur = 1e9;
    v.grabbedBy = f.id;
    v.downed = false;
    v.vy = 0;
    v.pos.y = 0;
    v.vel.set(0, 0, 0);
    v.post = null;
    v.hitSet.clear();
    this.sfx.whoosh();
  }

  private startClimb(f: Fighter, post: { x: number; z: number }) {
    f.state = 'climb';
    f.st = 0;
    f.dur = 3.6;
    f.post = post;
    f.pos.set(post.x, GOAL_H + 0.06, post.z);
    f.vel.set(0, 0, 0);
    f.vy = 0;
    f.cd.jump = 0.6;
    this.sfx.jump();
  }

  private tryPunch(f: Fighter) {
    if (f.state === 'climb') {
      this.startAerialDive(f, true);
      return;
    }
    if (f.state === 'punch') {
      if (f.st > f.dur * 0.38 && f.comboStep < 2) this.startPunch(f, f.comboStep + 1, 1, 1);
      return;
    }
    if (f.state !== 'idle' && f.state !== 'run') return;
    if (f.cd.punch > 0) return;
    this.aimAssist(f, this.camMode === 'first' ? 7.5 : 5.5);
    this.startPunch(f, 0, 1, 1);
  }

  private tryKick(f: Fighter) {
    if (f.state === 'climb') {
      this.startAerialDive(f, true);
      return;
    }
    if (f.state !== 'idle' && f.state !== 'run') return;
    if (f.cd.kick > 0) return;
    this.aimAssist(f, this.camMode === 'first' ? 7.5 : 5.5);
    const moving = Math.hypot(this.input.moveX, this.input.moveY) > 0.35;
    const speed = Math.hypot(f.vel.x, f.vel.z);
    if (this.input.sprint && moving && speed > 7.2) {
      // flying running dropkick in the direction of travel
      const b = this.camBasis();
      const dx = b.fx * this.input.moveY + b.rx * this.input.moveX;
      const dz = b.fz * this.input.moveY + b.rz * this.input.moveX;
      const l = Math.hypot(dx, dz) || 1;
      f.yaw = Math.atan2(dx / l, dz / l);
      if (this.camMode === 'first') this.camYaw = f.yaw;
      this.startDropkick(f, 1);
    } else {
      this.startKick(f, 1);
    }
  }

  private trySlam(f: Fighter) {
    if (f.state === 'climb') {
      this.startAerialDive(f, true);
      return;
    }
    if (f.state !== 'idle' && f.state !== 'run') return;
    if (f.cd.slam > 0) return;
    let best: Fighter | null = null;
    let bestD = 2.25;
    for (const o of this.fighters) {
      if (o.team === f.team || !o.alive || o.state === 'ko' || o.state === 'grabbed' || o.state === 'dive' || o.state === 'climb' || o.state === 'finisher') continue;
      if (o.pos.y > 0.45) continue;
      if (o.state === 'block') continue;
      const d = Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    if (!best) {
      this.sfx.deny();
      this.showMessage('NO ONE IN GRAB RANGE', 1.4);
      return;
    }
    this.aimAt(f, best.pos.x, best.pos.z);
    this.startSlam(f, best, 1, 1);
  }

  private tryFinisher(f: Fighter) {
    if (this.finisher < 100) {
      this.sfx.deny();
      this.showMessage('FINISHER NOT READY — LAND HITS TO CHARGE', 1.6);
      return;
    }
    if (!(f.state === 'idle' || f.state === 'run' || f.state === 'block')) return;
    if (f.grabId >= 0) this.releaseGrab(f, true);
    this.finisher = 0;
    this.aimAssist(f, 6.5);
    f.state = 'finisher';
    f.st = 0;
    f.dur = 1.6;
    f.atkDone = false;
    f.vel.set(0, 0, 0);
    f.vy = 0;
    f.pos.y = 0;
    f.downed = false;
    f.post = null;
    this.banner = 'RKO / TOMBSTONE PILEDRIVER!';
    this.bannerKey++;
    this.bannerT = 2.2;
    this.sfx.finisher();
    this.shake = Math.max(this.shake, 0.6);
    this.zoomKick = Math.max(this.zoomKick, 0.6);
  }

  private tryJump(f: Fighter) {
    if (f.state === 'climb') {
      this.startAerialDive(f, true);
      return;
    }
    if (f.state === 'air' && f.pos.y > 0.5) {
      // mid-air slam
      this.startAerialDive(f, false);
      return;
    }
    if (f.state !== 'idle' && f.state !== 'run' && f.state !== 'block') return;
    if (f.cd.jump > 0) return;
    if (f.pos.y <= 0.08) {
      // climb a goalpost if close to one
      const posts = this.nearestPost(f.pos);
      if (posts && posts.d < 2.5) {
        this.startClimb(f, posts.post);
        return;
      }
      f.state = 'air';
      f.st = 0;
      f.vy = 8.9;
      f.cd.jump = 0.9;
      f.post = null;
      const F = this.facingVec(f);
      f.vel.x += F.x * 2.0;
      f.vel.z += F.z * 2.0;
      this.sfx.jump();
    }
  }

  private nearestPost(pos: THREE.Vector3): { post: { x: number; z: number }; d: number } | null {
    let best: { post: { x: number; z: number }; d: number } | null = null;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * GOAL_X;
        const pz = sz * GOAL_HZ;
        const d = Math.hypot(pos.x - px, pos.z - pz);
        if (!best || d < best.d) best = { post: { x: px, z: pz }, d };
      }
    }
    return best;
  }

  // ------------------------------------------------------------ attack resolution
  private resolveAttackState(f: Fighter, dt: number) {
    switch (f.state) {
      case 'punch': {
        const hitT = f.comboStep >= 2 ? 0.22 : 0.13;
        if (!f.atkDone && f.st >= hitT) {
          f.atkDone = true;
          this.resolvePunch(f);
        }
        break;
      }
      case 'kick': {
        if (!f.atkDone && f.st >= 0.2) {
          f.atkDone = true;
          this.resolveKick(f);
        }
        break;
      }
      case 'dive': {
        this.resolveDiveContact(f);
        break;
      }
      case 'slam': {
        if (f.grabId >= 0) this.updateSlamHold(f, dt);
        break;
      }
      case 'finisher': {
        if (!f.atkDone && f.st >= 0.74) {
          f.atkDone = true;
          this.resolveFinisher(f);
        }
        break;
      }
      default:
        break;
    }
  }

  private resolvePunch(f: Fighter) {
    const heavy = f.comboStep >= 2;
    const reach = heavy ? 2.3 : 2.05;
    const tgt = this.findTargetInArc(f, reach, 0.3);
    if (!tgt) {
      return;
    }
    const F = this.facingVec(f);
    const dx = tgt.pos.x - f.pos.x;
    const dz = tgt.pos.z - f.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const dir = { x: dx / d, z: dz / d };
    // slight blend toward attacker's facing for clean knockback
    const kd = { x: dir.x * 0.75 + F.x * 0.25, z: dir.z * 0.75 + F.z * 0.25 };
    const baseDmg = heavy ? 19 : f.comboStep === 1 ? 12 : 8.5;
    this.damage(tgt, baseDmg * f.dmgMul, f, kd, heavy ? 9.5 : f.comboStep === 1 ? 4.2 : 2.4, { heavy, downed: heavy, ignoreBlock: false });
    const col = heavy ? '#ffd166' : '#fff2b0';
    this.fx.emit(this.tmpV.set(tgt.pos.x, tgt.pos.y + 1.35, tgt.pos.z), col, heavy ? 16 : 7, heavy ? 7 : 4, heavy ? 1.3 : 0.9);
    if (heavy) {
      this.sfx.punch(true);
      this.shake = Math.max(this.shake, 0.6);
      this.zoomKick = Math.max(this.zoomKick, 0.55);
      this.excite = Math.min(1, this.excite + 0.18);
    } else {
      this.sfx.punch(false);
      this.shake = Math.max(this.shake, 0.16);
      this.zoomKick = Math.max(this.zoomKick, 0.15);
    }
  }

  private resolveKick(f: Fighter) {
    const tgt = this.findTargetInArc(f, 2.55, 0.32);
    if (!tgt) return;
    const dx = tgt.pos.x - f.pos.x;
    const dz = tgt.pos.z - f.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    this.damage(tgt, 16 * f.dmgMul, f, { x: dx / d, z: dz / d }, 7.5, { heavy: true, downed: true, ignoreBlock: false });
    this.fx.emit(this.tmpV.set(tgt.pos.x, tgt.pos.y + 1.0, tgt.pos.z), '#ffe9a8', 10, 5.5, 1.0);
    this.sfx.kickHit();
    this.shake = Math.max(this.shake, 0.45);
    this.zoomKick = Math.max(this.zoomKick, 0.4);
    this.excite = Math.min(1, this.excite + 0.1);
  }

  private resolveDiveContact(f: Fighter) {
    for (const o of this.fighters) {
      if (o.team === f.team || !o.alive || o.state === 'grabbed' || o.state === 'ko' || o.state === 'climb') continue;
      if (f.hitSet.has(o.id)) continue;
      if (Math.abs(o.pos.y - f.pos.y) > 1.9) continue;
      const dx = o.pos.x - f.pos.x;
      const dz = o.pos.z - f.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.55) {
        f.hitSet.add(o.id);
        const dir = d > 0.01 ? { x: dx / d, z: dz / d } : this.facingVec(f);
        this.damage(o, 25 * f.dmgMul, f, dir, 12, { heavy: true, downed: true, ignoreBlock: true });
        this.fx.emit(this.tmpV.set(o.pos.x, o.pos.y + 1.2, o.pos.z), '#ffd166', 16, 8, 1.2);
        this.sfx.kickHit();
        this.shake = Math.max(this.shake, 0.7);
        this.zoomKick = Math.max(this.zoomKick, 0.6);
      }
    }
  }

  private resolveDiveLanding(f: Fighter) {
    const aerial = f.diveAerial;
    const radius = aerial ? 3.9 : 2.3;
    const col = aerial ? '#ffb347' : '#ffffff';
    this.fx.shock(f.pos, col, radius, aerial ? 0.55 : 0.32);
    this.fx.emit(this.tmpV.set(f.pos.x, 0.2, f.pos.z), col, aerial ? 42 : 18, aerial ? 10 : 6, aerial ? 1.3 : 1.0);
    if (aerial) {
      this.sfx.slam();
      this.shake = Math.max(this.shake, 1.0);
      this.zoomKick = Math.max(this.zoomKick, 0.8);
      this.excite = Math.min(1, this.excite + 0.3);
      for (const o of this.fighters) {
        if (o.team === f.team || !o.alive || o.state === 'grabbed' || o.state === 'ko' || o.state === 'climb') continue;
        if (f.hitSet.has(o.id)) continue;
        const dx = o.pos.x - f.pos.x;
        const dz = o.pos.z - f.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < radius) {
          f.hitSet.add(o.id);
          const dir = d > 0.01 ? { x: dx / d, z: dz / d } : this.facingVec(f);
          const falloff = 1 - (d / radius) * 0.45;
          this.damage(o, 27 * falloff * f.dmgMul, f, dir, 13 * falloff, { heavy: true, downed: true, ignoreBlock: true });
        }
      }
    } else {
      this.sfx.punch(true);
      this.shake = Math.max(this.shake, 0.45);
      this.zoomKick = Math.max(this.zoomKick, 0.35);
      const F = this.facingVec(f);
      const tgt = this.findTargetInArc(f, 2.2, 0.2);
      if (tgt && !f.hitSet.has(tgt.id)) {
        f.hitSet.add(tgt.id);
        this.damage(tgt, 10 * f.dmgMul, f, F, 6, { heavy: false, downed: false, ignoreBlock: false });
      }
    }
    f.state = 'stun';
    f.st = 0;
    f.dur = aerial ? 0.5 : 0.34;
    f.downed = false;
    f.vel.x *= 0.15;
    f.vel.z *= 0.15;
    f.cd.punch = Math.max(f.cd.punch, 0.15);
    f.cd.kick = Math.max(f.cd.kick, 0.45);
  }

  private updateSlamHold(f: Fighter, dt: number) {
    void dt;
    const v = this.fighters[f.grabId];
    const F = this.facingVec(f);
    if (v.state !== 'grabbed' || v.grabbedBy !== f.id) {
      // victim got freed by a third party
      f.grabId = -1;
      return;
    }
    if (f.st < 0.3) {
      // lock victim directly in front
      v.pos.x = f.pos.x + F.x * 0.72;
      v.pos.z = f.pos.z + F.z * 0.72;
      v.pos.y = 0;
      v.vy = 0;
      v.vel.set(0, 0, 0);
      v.yaw = f.yaw + Math.PI;
    } else if (f.st < 0.62) {
      // lift overhead (vertical suplex / powerbomb wind-up)
      const p = (f.st - 0.3) / 0.32;
      v.pos.x = f.pos.x + F.x * 0.35;
      v.pos.z = f.pos.z + F.z * 0.35;
      v.pos.y = 2.35 * Math.min(1, p * 1.45);
      v.vy = 0;
      v.vel.set(0, 0, 0);
      v.yaw = f.yaw + Math.PI;
    } else if (!f.atkDone) {
      // IMPACT: tombstone slam into the turf
      f.atkDone = true;
      f.grabId = -1;
      v.grabbedBy = -1;
      const vx = clamp(f.pos.x + F.x * 1.85, -BOUND_X, BOUND_X);
      const vz = clamp(f.pos.z + F.z * 1.85, -BOUND_Z, BOUND_Z);
      v.pos.set(vx, 0.2, vz);
      v.vy = 7.6;
      v.yaw = f.yaw;
      v.state = 'stun';
      v.st = 0;
      v.dur = 1.7;
      v.downed = true;
      v.vel.set(F.x * 12.5, 0, F.z * 12.5);
      v.tumbleA = 0;
      v.tumbleV = -(5 + Math.random() * 6);
      v.bounce = 0;
      this.damage(v, 52 * f.dmgMul, f, { x: F.x, z: F.z }, 6, { heavy: true, downed: true, ignoreBlock: true });
      // shockwave splash damage hurls nearby bodies away
      for (const o of this.fighters) {
        if (o.id === v.id || o.id === f.id || o.team === f.team || !o.alive || o.state === 'grabbed' || o.state === 'ko' || o.state === 'climb') continue;
        const dx = o.pos.x - vx;
        const dz = o.pos.z - vz;
        const d = Math.hypot(dx, dz);
        if (d < 4.2) {
          const dd = d || 1;
          this.damage(o, 13 * f.dmgMul, f, { x: dx / dd, z: dz / dd }, 11, { heavy: true, downed: true, ignoreBlock: true });
        }
      }
      this.fx.shock(this.tmpV.set(vx, 0, vz), '#ffd166', 3.6, 0.45);
      this.fx.emit(this.tmpV.set(vx, 0.3, vz), '#ffd166', 36, 9, 1.25);
      this.sfx.slam();
      this.shake = Math.max(this.shake, 1.15);
      this.zoomKick = Math.max(this.zoomKick, 0.85);
      this.excite = Math.min(1, this.excite + 0.32);
    }
  }

  private resolveFinisher(f: Fighter) {
    const F = this.facingVec(f);
    const color = '#22e6ff';
    this.sfx.slam();
    this.sfx.finisher();
    this.fx.shock(f.pos, color, 9.5, 0.75);
    this.fx.emit(this.tmpV.set(f.pos.x + F.x * 1.6, 0.4, f.pos.z + F.z * 1.6), color, 70, 15, 1.6);
    this.fx.emit(this.tmpV.set(f.pos.x, 1.0, f.pos.z), '#ffffff', 30, 11, 1.4);
    this.blood.burst(f.pos.x + F.x * 1.6, 1.1, f.pos.z + F.z * 1.6, F.x, F.z, 46, 12);
    this.shake = 2.3;
    this.zoomKick = 1;
    this.excite = 1;
    let hits = 0;
    for (const o of this.fighters) {
      if (o.team === f.team || !o.alive || o.state === 'grabbed' || o.state === 'ko' || o.state === 'climb') continue;
      const dx = o.pos.x - f.pos.x;
      const dz = o.pos.z - f.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 9.5) {
        const dd = d || 1;
        const falloff = 1 - (d / 9.5) * 0.4;
        this.damage(o, 190 * falloff * f.dmgMul, f, { x: dx / dd, z: dz / dd }, 28 * falloff, { heavy: true, downed: true, ignoreBlock: true });
        // surreal shockwave: everyone caught flies outward in a radial blast
        if (o.alive) {
          o.vel.x += (dx / dd) * 17 * falloff;
          o.vel.z += (dz / dd) * 17 * falloff;
          o.vy = Math.max(o.vy, 8 * falloff);
        }
        hits++;
      }
    }
    // reward for creating chaos
    this.finisher = Math.min(100, this.finisher + 12);
    this.banner = hits > 0 ? `RKO / TOMBSTONE — ${hits} FIGHTER${hits > 1 ? 'S' : ''} DESTROYED!` : 'RKO / TOMBSTONE PILEDRIVER!';
    this.bannerKey++;
    this.bannerT = 2.2;
    (f.hp = Math.min(f.maxHp, f.hp + 12));
    this.hudDirty = true;
  }

  private releaseGrab(att: Fighter, dropToGround: boolean) {
    if (att.grabId < 0) return;
    const v = this.fighters[att.grabId];
    att.grabId = -1;
    if (v.state === 'grabbed') {
      v.grabbedBy = -1;
      if (v.alive) {
        v.state = dropToGround ? 'stun' : 'idle';
        v.st = 0;
        v.dur = dropToGround ? 0.6 : 0;
        v.downed = dropToGround;
        v.vy = 0;
        v.pos.y = 0;
        v.vel.set(0, 0, 0);
      }
    }
  }

  // ------------------------------------------------------------ damage
  private damage(
    target: Fighter,
    amount: number,
    from: Fighter | null,
    dir: { x: number; z: number },
    knock: number,
    opt: { heavy?: boolean; downed?: boolean; ignoreBlock?: boolean } = {}
  ) {
    if (!target.alive || target.state === 'ko') return;
    if (target.state === 'finisher' && from && from.team !== target.team) return;
    // KO'd targets from wave attacks: finisher gives invulnerability
    if (target.state === 'climb' || target.state === 'grabbed') {
      // can still be hit
    }

    // Global durability scaling: matches run ~3x longer and KOs are earned.
    amount *= COMBAT_DURABILITY;

    let blocked = false;
    if (!opt.ignoreBlock && target.state === 'block') {
      const F = this.facingVec(target);
      const dot = F.x * -dir.x + F.z * -dir.z;
      if (dot > 0.1) {
        blocked = true;
        amount *= 0.14;
        knock *= 0.25;
        target.vel.x += dir.x * knock;
        target.vel.z += dir.z * knock;
        this.fx.emit(this.tmpV.set(target.pos.x, target.pos.y + 1.45, target.pos.z), '#9fe8ff', 9, 4.5, 0.8);
        if (from && Math.random() < 0.45 && from.alive && from.state !== 'finisher' && from.state !== 'ko' && from.state !== 'dive') {
          if (from.grabId >= 0) this.releaseGrab(from, true);
          from.state = 'stun';
          from.st = 0;
          from.dur = 0.5;
          from.downed = false;
          from.atkDone = true;
          this.sfx.parry();
          this.fx.shock(target.pos, '#9fe8ff', 1.8, 0.3);
          if (from.isPlayer) {
            this.showMessage('PARRIED! GUARD BROKEN', 1.2);
          } else if (target.isPlayer) {
            this.showMessage('PERFECT BLOCK — PARRY!', 1.2);
          }
        } else {
          this.sfx.block();
        }
      }
    }

    target.hp -= amount;
    target.hitFlash = 0.18;
    if (!blocked) {
      target.blood = Math.min(1, target.blood + amount * 0.045 + (opt.heavy ? 0.07 : 0.025));
      this.blood.burst(
        target.pos.x,
        target.pos.y + 1.3,
        target.pos.z,
        dir.x,
        dir.z,
        Math.round(5 + amount * 2.2 + (opt.heavy ? 12 : 0)),
        4 + knock * 0.6 + (opt.heavy ? 4 : 0)
      );
    }
    if (target.grabId >= 0) this.releaseGrab(target, true);

    if (from && from.isPlayer && from.team !== target.team && !blocked) {
      this.addCombo(amount);
    }

    if (target.hp <= 0) {
      this.knockOut(target, from, dir, knock, !!opt.heavy);
      return;
    }

    if (target.state === 'grabbed') {
      // getting hit while held: stays held unless KO
      target.vel.x += dir.x * knock * 0.3;
      target.vel.z += dir.z * knock * 0.3;
      return;
    }

    if (blocked) {
      // small flinch only
      target.vel.x += dir.x * knock;
      target.vel.z += dir.z * knock;
      return;
    }

    // exaggerated arcade knockback: bodies fly and tumble off heavy shots
    target.vel.x += dir.x * knock * 1.7;
    target.vel.z += dir.z * knock * 1.7;

    if (amount >= 9 || opt.heavy || knock >= 6) {
      target.state = 'stun';
      target.st = 0;
      target.dur = opt.downed ? 1.55 : 0.62;
      target.downed = !!opt.downed;
      if (opt.heavy) {
        target.vy = (opt.downed ? 6.2 : 5.2) + Math.min(3, knock * 0.18);
        target.pos.y = Math.max(target.pos.y, 0.02);
        target.tumbleA = 0;
        target.tumbleV = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 6);
      }
    } else if (target.state === 'punch' || target.state === 'kick' || target.state === 'block' || target.state === 'idle' || target.state === 'run' || target.state === 'air') {
      // flinch (light hit) — interrupt attacks
      target.state = 'stun';
      target.st = 0;
      target.dur = 0.26;
      target.downed = false;
    }
  }

  private knockOut(target: Fighter, from: Fighter | null, dir: { x: number; z: number }, knock: number, heavy: boolean) {
    target.hp = 0;
    target.alive = false;
    target.state = 'ko';
    target.koT = 0;
    target.fallProgress = 0;
    const F = this.facingVec(target);
    target.fallDir = F.x * dir.x + F.z * dir.z > 0 ? 1 : -1;
    target.blood = 1;
    this.blood.burst(target.pos.x, target.pos.y + 1.1, target.pos.z, dir.x, dir.z, 46, 9 + knock * 0.45);
    this.blood.pool(target.pos.x + dir.x * 0.9, target.pos.z + dir.z * 0.9, 1.5 + Math.random() * 0.8);
    target.vy = (heavy ? 11.5 : 8.4) + Math.min(6.5, knock * 0.32);
    target.vel.x = dir.x * (knock * 1.5 + 9);
    target.vel.z = dir.z * (knock * 1.5 + 9);
    target.tumbleA = 0;
    target.tumbleV = -(5.5 + Math.min(11, knock * 0.55)) * (0.55 + Math.random() * 0.9);
    target.bounce = 0;
    target.grabId = -1;
    target.downed = false;
    if (target.grabbedBy >= 0) {
      const att = this.fighters[target.grabbedBy];
      if (att.grabId === target.id) att.grabId = -1;
      if (att.state === 'slam') {
        att.state = 'idle';
        att.st = 0;
      }
      target.grabbedBy = -1;
    }
    this.kos++;
    const who = from ? `#${from.number} ${from.name.toUpperCase()}` : 'THE BRAWL';
    this.showMessage(`KO!! ${who} FLATTENS #${target.number} ${target.name.toUpperCase()}`, 2.6);
    this.fx.emit(this.tmpV.set(target.pos.x, target.pos.y + 1.2, target.pos.z), '#ff3b4e', 34, 9, 1.3);
    this.fx.shock(target.pos, '#ff3b4e', 2.8, 0.4);
    this.sfx.ko();
    this.shake = Math.max(this.shake, 1.0);
    this.zoomKick = Math.max(this.zoomKick, 0.75);
    this.excite = Math.min(1, this.excite + 0.35);
    if (target.isPlayer) {
      this.showMessage('YOU ARE DOWN! SWITCHING TO A TEAMMATE...', 2.6);
    }
    this.hudDirty = true;
  }

  // ------------------------------------------------------------ per-state physics
  private integrateY(f: Fighter, dt: number) {
    if (f.tumbleV !== 0) f.tumbleA += f.tumbleV * dt;
    if (f.pos.y > 0.0001 || f.vy > 0) {
      f.vy -= GRAVITY * dt;
      f.pos.y += f.vy * dt;
      if (f.pos.y <= 0) {
        f.pos.y = 0;
        const impactV = f.vy;
        // hot-turf bounce: bodies skip off the grass before going limp
        if (impactV < -7.5 && f.bounce < 1 && (f.state === 'stun' || f.state === 'air')) {
          f.bounce++;
          f.vy = -impactV * 0.38;
          f.vel.x *= 0.82;
          f.vel.z *= 0.82;
          this.fx.emit(this.tmpV.set(f.pos.x, 0.12, f.pos.z), '#e3ecf5', 16, 4.5, 0.95);
          this.shake = Math.max(this.shake, 0.34);
          if (f.blood > 0.25) {
            this.blood.pool(f.pos.x + (Math.random() - 0.5) * 0.6, f.pos.z + (Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.5);
          }
          return;
        }
        f.vy = 0;
        f.bounce = 0;
        if (f.state === 'dive') {
          this.resolveDiveLanding(f);
        } else if (f.state === 'air') {
          f.state = 'idle';
          f.st = 0;
          f.dur = 0;
          if (impactV < -6) this.fx.emit(this.tmpV.set(f.pos.x, 0.12, f.pos.z), '#cfd8e3', 8, 2.5, 0.7);
        } else if (f.state === 'stun' && impactV < -4) {
          this.fx.emit(this.tmpV.set(f.pos.x, 0.12, f.pos.z), '#cfd8e3', 12, 3.4, 0.85);
          this.shake = Math.max(this.shake, 0.24);
          if (f.blood > 0.25 && Math.random() < 0.5) {
            this.blood.pool(f.pos.x + (Math.random() - 0.5) * 0.5, f.pos.z + (Math.random() - 0.5) * 0.5, 0.9 + Math.random() * 0.5);
          }
        }
        if (f.state !== 'stun') {
          f.tumbleA *= Math.exp(-9 * dt);
          if (Math.abs(f.tumbleA) < 0.002) f.tumbleA = 0;
          f.tumbleV = 0;
        } else {
          f.tumbleA *= Math.exp(-4 * dt);
        }
      }
    } else {
      f.tumbleA *= Math.exp(-9 * dt);
      if (Math.abs(f.tumbleA) < 0.002) {
        f.tumbleA = 0;
        f.tumbleV = 0;
      }
    }
  }

  private updateKO(f: Fighter, dt: number) {
    f.koT += dt;
    f.fallProgress = clamp(f.koT / 0.5, 0, 1);
    f.tumbleA += f.tumbleV * dt;
    f.vy -= GRAVITY * dt;
    f.pos.y += f.vy * dt;
    // flying KO'd bodies are bowling balls: anyone in the way gets flattened
    const spd = Math.hypot(f.vel.x, f.vel.z);
    if (spd > 4.2 && f.koT < 2.2) {
      for (const o of this.fighters) {
        if (o.id === f.id || o.team === f.team || !o.alive || o.state === 'ko' || o.state === 'grabbed' || o.state === 'climb') continue;
        const dx = o.pos.x - f.pos.x;
        const dz = o.pos.z - f.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.25 && Math.abs(o.pos.y - f.pos.y) < 1.3) {
          const nx = dx / (d || 1);
          const nz = dz / (d || 1);
          this.damage(o, 10, null, { x: nx, z: nz }, 10 + spd * 0.55, { heavy: true, downed: true, ignoreBlock: true });
          this.fx.emit(this.tmpV.set(o.pos.x, o.pos.y + 1.1, o.pos.z), '#ff5a6e', 16, 8, 1.05);
          this.shake = Math.max(this.shake, 0.6);
          f.vel.x *= 0.55;
          f.vel.z *= 0.55;
          break;
        }
      }
    }
    if (f.pos.y <= 0) {
      f.pos.y = 0;
      if (f.vy < -4) {
        const impact = -f.vy;
        f.vy = impact * 0.46;
        f.vel.x *= 0.88;
        f.vel.z *= 0.88;
        this.fx.emit(this.tmpV.set(f.pos.x, 0.12, f.pos.z), '#cfd8e3', 14, 3.6, 0.95);
        this.shake = Math.max(this.shake, Math.min(0.5, impact * 0.028));
        if (impact > 5) {
          this.blood.pool(f.pos.x + (Math.random() - 0.5) * 0.5, f.pos.z + (Math.random() - 0.5) * 0.5, 1.1 + Math.random() * 0.6);
        }
      } else {
        f.vy = 0;
        f.tumbleV = 0;
        f.tumbleA *= Math.exp(-8 * dt);
      }
      const fr = Math.exp(-4.6 * dt);
      f.vel.x *= fr;
      f.vel.z *= fr;
      if (Math.hypot(f.vel.x, f.vel.z) < 0.25) {
        f.vel.x = 0;
        f.vel.z = 0;
      }
    } else {
      const fr = Math.exp(-0.35 * dt);
      f.vel.x *= fr;
      f.vel.z *= fr;
    }
    f.pos.x += f.vel.x * dt;
    f.pos.z += f.vel.z * dt;
    if (f.pos.x > BOUND_X) {
      f.pos.x = BOUND_X;
      f.vel.x *= -0.62;
      if (spd > 6) this.shake = Math.max(this.shake, 0.35);
    } else if (f.pos.x < -BOUND_X) {
      f.pos.x = -BOUND_X;
      f.vel.x *= -0.62;
      if (spd > 6) this.shake = Math.max(this.shake, 0.35);
    }
    if (f.pos.z > BOUND_Z) {
      f.pos.z = BOUND_Z;
      f.vel.z *= -0.62;
      if (spd > 6) this.shake = Math.max(this.shake, 0.35);
    } else if (f.pos.z < -BOUND_Z) {
      f.pos.z = -BOUND_Z;
      f.vel.z *= -0.62;
      if (spd > 6) this.shake = Math.max(this.shake, 0.35);
    }
    // slow drip pool while the KO'd body lies on the turf
    if (f.pos.y < 0.05 && f.koT < 2.6 && Math.random() < dt * 2.2) {
      this.blood.pool(f.pos.x + (Math.random() - 0.5) * 0.9, f.pos.z + (Math.random() - 0.5) * 0.9, 0.55 + Math.random() * 0.45);
    }
  }

  private updateClimb(f: Fighter, dt: number) {
    f.st += dt;
    f.vel.set(0, 0, 0);
    f.vy = 0;
    f.pos.y = GOAL_H + 0.06;
    if (f.st >= f.dur) {
      this.startAerialDive(f, true);
    }
  }

  // ------------------------------------------------------------ visuals
  private syncVisuals(dt: number) {
    for (const f of this.fighters) {
      const rig = f.rig;
      rig.root.position.set(f.pos.x, f.pos.y, f.pos.z);
      rig.root.rotation.y = f.yaw;
      rig.root.rotation.x = 0;
      rig.root.rotation.z = 0;
      // airborne ragdoll tumble
      if (f.pos.y > 0.06 && (f.state === 'ko' || f.state === 'stun')) {
        rig.root.rotation.x = f.tumbleA;
        rig.root.rotation.z = f.tumbleA * 0.22;
      }
      rig.root.scale.setScalar(f.scale);
      if (f.blood !== f.bloodApplied) {
        f.bloodApplied = f.blood;
        applyBlood(rig, f.blood * 0.85);
      }
      const isFP = f.isPlayer && this.camMode === 'first' && f.alive && f.state !== 'ko' && f.state !== 'grabbed';
      for (const hp of rig.headParts) hp.visible = !isFP;

      const sp = Math.hypot(f.vel.x, f.vel.z);
      let anim: AnimState = 'idle';
      switch (f.state) {
        case 'idle':
          anim = sp > 1.3 ? 'run' : 'idle';
          break;
        case 'run':
          anim = 'run';
          break;
        case 'punch':
        case 'kick':
        case 'slam':
        case 'finisher':
        case 'block':
        case 'stun':
        case 'grabbed':
        case 'ko':
        case 'climb':
        case 'air':
          anim = f.state;
          break;
        case 'dive':
          anim = f.diveAerial ? 'dive' : 'kick';
          break;
        default:
          anim = 'idle';
      }
      animateRig(
        rig,
        {
          state: anim,
          st: f.st,
          dur: f.state === 'stun' ? Math.max(0.2, f.dur) : f.dur,
          speed: f.state === 'idle' || f.state === 'run' ? sp : 0,
          comboStep: f.comboStep,
          vy: f.vy,
          onGround: f.pos.y <= 0.02,
          fall: f.fallProgress,
          fallDir: f.fallDir,
          downed: f.state === 'stun' && f.downed,
          blocking: f.state === 'block',
        },
        dt
      );

      // world-aligned overlay (ring, health bar, marker, outline)
      rig.overlay.position.set(f.pos.x, f.pos.y, f.pos.z);
      rig.overlay.visible = f.alive;
      const third = this.camMode === 'third';
      rig.ring.visible = f.isPlayer && third;
      rig.marker.visible = f.isPlayer && third;
      rig.outline.visible = f.isPlayer && third;
      rig.barGroup.visible = f.alive;
      rig.barGroup.position.y = 2.16 * f.scale + (f.isPlayer ? 0.14 : 0);
      rig.barGroup.scale.setScalar(f.isPlayer ? 1.3 : 1);

      const ratio = clamp(f.hp / f.maxHp, 0, 1);
      rig.barFill.scale.x = Math.max(0.001, ratio);
      const bm = rig.barFill.material as THREE.SpriteMaterial;
      bm.color.set(ratio > 0.55 ? 0x54ff9a : ratio > 0.28 ? 0xffd166 : 0xff3b4e);

      if (f.isPlayer) {
        const pulse = 1 + Math.sin(this.elapsed * 6) * 0.055;
        rig.ring.scale.setScalar(pulse);
        rig.marker.position.y = 2.4 + Math.sin(this.elapsed * 4.2) * 0.09;
        (rig.outline.material as THREE.MeshBasicMaterial).opacity = 0.24 + Math.sin(this.elapsed * 5) * 0.1;
      }
      // hit flash emulation: quick squash pulse
      if (f.hitFlash > 0) {
        const k = 1 + f.hitFlash * 0.35;
        rig.root.scale.set(f.scale * k, f.scale / k, f.scale * k);
      }
    }
  }

  // ------------------------------------------------------------ camera
  private updateCamera(dt: number) {
    const cam = this.camera;
    const f = this.ctrl();
    const useFP = this.camMode === 'first' && f.alive && f.state !== 'ko';

    if (this.phase === 'over' && this.camMode === 'third') {
      this.camYaw += dt * 0.22;
    }

    if (useFP) {
      const rig = f.rig;
      rig.root.updateMatrixWorld(true);
      const eye = this.tmpV;
      rig.head.getWorldPosition(eye);
      const F = this.facingVec(f);
      const eyeY = Math.min(eye.y + 0.07, 4.2);
      cam.position.set(eye.x + F.x * 0.14, Math.max(0.35, eyeY), eye.z + F.z * 0.14);
      const cp = Math.cos(this.fpPitch);
      const sp = Math.sin(this.fpPitch);
      cam.lookAt(cam.position.x + F.x * cp * 10, cam.position.y + sp * 10, cam.position.z + F.z * cp * 10);
      this.camPos.copy(cam.position);
      this.camLook.set(cam.position.x + F.x * 10, cam.position.y, cam.position.z + F.z * 10);
    } else {
      const F = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      const target = new THREE.Vector3(f.pos.x, Math.max(0.9, f.pos.y) + 1.5 + f.rig.body.position.y * 0.4, f.pos.z);
      const dist = this.camDist - 2.4 * this.zoomKick;
      const pitch = this.camPitch + this.zoomKick * 0.06;
      const desired = new THREE.Vector3(
        target.x - F.x * dist * Math.cos(pitch),
        target.y + dist * Math.sin(pitch) + 0.55,
        target.z - F.z * dist * Math.cos(pitch)
      );
      desired.y = Math.max(0.8, desired.y);
      // keep camera inside the bowl so it never clips through the stands
      desired.x = clamp(desired.x, -PITCH_HX - 12, PITCH_HX + 12);
      desired.z = clamp(desired.z, -PITCH_HZ - 12, PITCH_HZ + 12);
      const k = this.camSnap ? 1 : 1 - Math.exp(-9 * dt);
      this.camPos.lerp(desired, k);
      const lookTarget = new THREE.Vector3(target.x + F.x * 2.4, target.y + 0.15, target.z + F.z * 2.4);
      this.camLook.lerp(lookTarget, k);
      cam.position.copy(this.camPos);
      cam.lookAt(this.camLook);
    }
    this.camSnap = false;

    // screen shake
    if (this.shake > 0.01) {
      const s = this.shake;
      cam.position.x += (Math.random() - 0.5) * s * 0.32;
      cam.position.y += (Math.random() - 0.5) * s * 0.26;
      cam.position.z += (Math.random() - 0.5) * s * 0.32;
      cam.rotation.z += (Math.random() - 0.5) * s * 0.02;
    }

    // dynamic FOV
    const sp = Math.hypot(f.vel.x, f.vel.z);
    const sprinting = this.input.sprint && sp > 6.4;
    const wantFov =
      (this.camMode === 'first' ? 76 : 62) + (this.camMode === 'third' && sprinting ? 5 : 0) + this.zoomKick * (this.camMode === 'third' ? 7 : 4);
    if (Math.abs(wantFov - this.camFov) > 0.05) {
      this.camFov += (wantFov - this.camFov) * Math.min(1, dt * 6);
      cam.fov = this.camFov;
      cam.updateProjectionMatrix();
    }
  }

  // ------------------------------------------------------------ HUD snapshot
  private publish(force = false) {
    const p = this.ctrl();
    const aliveA = this.countAlive(0);
    const aliveB = this.countAlive(1);
    const snap: HudSnapshot = {
      phase: this.phase,
      aliveA,
      aliveB,
      combo: this.combo,
      comboT: this.comboT,
      bestCombo: this.bestCombo,
      finisher: Math.round(this.finisher),
      hp: Math.round(p.hp),
      maxHp: Math.round(p.maxHp),
      controlled: p.number,
      controlLabel: `#${p.number} ${p.name}${p.alive ? '' : ' (DOWN)'}`,
      camera: this.camMode,
      banner: this.banner,
      bannerKey: this.bannerKey,
      winner: this.winner,
      kos: this.kos,
      time: this.elapsed,
      kickoffT: Math.max(0, this.kickoffT),
      muted: this.muted,
      cd: { punch: p.cd.punch, kick: p.cd.kick, slam: p.cd.slam, jump: p.cd.jump },
      sprint: this.input.sprint,
      onPost: !!p.post || p.state === 'climb',
      grabbed: p.state === 'grabbed',
      blocking: p.state === 'block',
      message: this.message,
      messageKey: this.messageKey,
      error: null,
      radar: this.fighters.map((f) => ({ x: f.pos.x, z: f.pos.z, team: f.team, player: f.isPlayer, ko: !f.alive })),
    };
    if (force || this.hudDirty) this.hudDirty = false;
    this.opts.onHud(snap);
  }
}

export function teamJerseyHex(team: TeamDef) {
  return team.jersey;
}
