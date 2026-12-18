import * as THREE from 'three';

export interface RigLook {
  jersey: string;
  jerseyAlt: string;
  shorts: string;
  socks: string;
  accent: string;
  skin: string;
  hair: string;
  number: number;
  emblem: string;
  neon: string;
}

export type AnimState =
  | 'idle'
  | 'run'
  | 'punch'
  | 'kick'
  | 'slam'
  | 'block'
  | 'stun'
  | 'grabbed'
  | 'ko'
  | 'climb'
  | 'air'
  | 'finisher'
  | 'dive';

export interface AnimInput {
  state: AnimState;
  st: number;
  dur: number;
  speed: number;
  comboStep: number;
  vy: number;
  onGround: boolean;
  fall: number; // 0..1 ragdoll progress (ko)
  fallDir: number; // +1 / -1 fall direction
  downed: boolean;
  blocking: boolean;
}

export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  headParts: THREE.Object3D[];
  armL: THREE.Group;
  armR: THREE.Group;
  foreL: THREE.Group;
  foreR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  overlay: THREE.Group;
  ring: THREE.Group;
  barGroup: THREE.Group;
  barBg: THREE.Sprite;
  barFill: THREE.Sprite;
  barChip: THREE.Sprite;
  marker: THREE.Group;
  label: THREE.Sprite;
  arrow: THREE.Mesh;
  outline: THREE.Mesh;
  phase: number;
  clock: number;
  bloodMats: THREE.MeshStandardMaterial[];
  baseBloodColors: THREE.Color[];
  disposables: Array<{ dispose(): void }>;
}

const BLOOD_TINT = new THREE.Color('#6a0a12');

/** Blood stains soak into the kit progressively as the fighter bleeds. */
export function applyBlood(rig: PlayerRig, level: number) {
  const l = Math.min(0.82, Math.max(0, level));
  for (let i = 0; i < rig.bloodMats.length; i++) {
    const m = rig.bloodMats[i];
    m.color.copy(rig.baseBloodColors[i]).lerp(BLOOD_TINT, l);
    m.roughness = 0.8 + l * 0.15;
  }
}

function jerseyTexture(look: RigLook, back: boolean): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = look.jersey;
  c.fillRect(0, 0, 256, 256);

  // shoulder block
  c.fillStyle = look.jerseyAlt;
  c.fillRect(0, 0, 256, 52);
  // collar
  c.fillStyle = look.accent;
  c.fillRect(0, 52, 256, 9);
  // hem
  c.fillRect(0, 238, 256, 18);

  // subtle fabric shading
  const grad = c.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.10)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.18)');
  c.fillStyle = grad;
  c.fillRect(0, 0, 256, 256);

  const num = String(look.number);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';

  if (back) {
    c.font = '900 156px "Barlow Condensed", Impact, "Arial Black", sans-serif';
    c.lineWidth = 12;
    c.strokeStyle = 'rgba(0,0,0,0.65)';
    c.strokeText(num, 128, 136);
    c.fillStyle = '#ffffff';
    c.fillText(num, 128, 136);
  } else {
    c.font = '900 92px "Barlow Condensed", Impact, "Arial Black", sans-serif';
    c.lineWidth = 9;
    c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.strokeText(num, 166, 142);
    c.fillStyle = '#ffffff';
    c.fillText(num, 166, 142);

    // emblem badge
    c.beginPath();
    c.arc(62, 130, 33, 0, Math.PI * 2);
    c.fillStyle = look.accent;
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = '#ffffff';
    c.stroke();
    c.font = '900 30px "Barlow Condensed", Impact, sans-serif';
    c.fillStyle = '#0b1020';
    c.fillText(look.emblem, 62, 131);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function labelTexture(text: string, color: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 384;
  cv.height = 112;
  const c = cv.getContext('2d')!;
  c.clearRect(0, 0, 384, 112);
  // pill
  const r = 26;
  c.beginPath();
  c.moveTo(r, 12);
  c.lineTo(384 - r, 12);
  c.quadraticCurveTo(372, 12, 372, 24);
  c.lineTo(372, 88);
  c.quadraticCurveTo(372, 100, 384 - r, 100);
  c.lineTo(r, 100);
  c.quadraticCurveTo(12, 100, 12, 88);
  c.lineTo(12, 24);
  c.quadraticCurveTo(12, 12, r, 12);
  c.closePath();
  c.fillStyle = 'rgba(4,10,22,0.82)';
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = color;
  c.stroke();
  c.font = '900 58px "Barlow Condensed", Impact, "Arial Black", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(text, 192, 58);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function glowTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlayerRig(look: RigLook): PlayerRig {
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // ---------- Torso ----------
  const torso = new THREE.Group();
  torso.position.set(0, 0.94, 0);
  body.add(torso);

  const frontTex = track(jerseyTexture(look, false));
  const backTex = track(jerseyTexture(look, true));
  const plainMat = track(new THREE.MeshStandardMaterial({ color: look.jersey, roughness: 0.78, metalness: 0.02 }));
  const frontMat = track(new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.78, metalness: 0.02 }));
  const backMat = track(new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.78, metalness: 0.02 }));
  const torsoGeo = track(new THREE.BoxGeometry(0.56, 0.56, 0.3));
  const torsoMesh = new THREE.Mesh(torsoGeo, [plainMat, plainMat, plainMat, plainMat, frontMat, backMat]);
  torsoMesh.position.y = 0.28;
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  // shoulder pads (bulk)
  const padGeo = track(new THREE.SphereGeometry(0.15, 8, 6));
  const padMat = track(new THREE.MeshStandardMaterial({ color: look.jerseyAlt, roughness: 0.7 }));
  const padL = new THREE.Mesh(padGeo, padMat);
  padL.position.set(-0.31, 0.5, 0);
  padL.scale.set(1, 0.85, 1);
  padL.castShadow = true;
  const padR = padL.clone();
  padR.position.x = 0.31;
  torso.add(padL, padR);

  // ---------- Head ----------
  const head = new THREE.Group();
  head.position.set(0, 0.6, 0.01);
  torso.add(head);

  const skinMat = track(new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.62 }));
  const headGeo = track(new THREE.CapsuleGeometry(0.135, 0.12, 5, 10));
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.position.y = 0.07;
  headMesh.castShadow = true;
  head.add(headMesh);

  const hairMat = track(new THREE.MeshStandardMaterial({ color: look.hair, roughness: 0.85 }));
  const hairGeo = track(new THREE.SphereGeometry(0.152, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62));
  const hairMesh = new THREE.Mesh(hairGeo, hairMat);
  hairMesh.position.y = 0.1;
  hairMesh.rotation.x = -0.12;
  head.add(hairMesh);

  // eyes (front faces so the head reads clearly)
  const eyeMat = track(new THREE.MeshBasicMaterial({ color: 0x10131a }));
  const eyeGeo = track(new THREE.BoxGeometry(0.045, 0.03, 0.02));
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.055, 0.09, 0.128);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.055;
  head.add(eyeL, eyeR);

  const browMat = track(new THREE.MeshBasicMaterial({ color: look.hair === '#000000' ? 0x1a1a1a : 0x2a1c12 }));
  const browGeo = track(new THREE.BoxGeometry(0.12, 0.022, 0.02));
  const brow = new THREE.Mesh(browGeo, browMat);
  brow.position.set(-0.055, 0.122, 0.13);
  brow.rotation.z = -0.16;
  const brow2 = brow.clone();
  brow2.position.x = 0.055;
  brow2.rotation.z = 0.16;
  head.add(brow, brow2);

  const headParts: THREE.Object3D[] = [headMesh, hairMesh, eyeL, eyeR, brow, brow2];

  // neck
  const neckGeo = track(new THREE.CylinderGeometry(0.085, 0.1, 0.12, 8));
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.y = 0.55;
  torso.add(neck);

  // ---------- Arms ----------
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.36, 0.48, 0);
    torso.add(shoulder);
    const sleeveGeo = track(new THREE.BoxGeometry(0.155, 0.24, 0.17));
    const sleeveMat = track(new THREE.MeshStandardMaterial({ color: look.jerseyAlt, roughness: 0.72 }));
    const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleeve.position.y = -0.11;
    sleeve.castShadow = true;
    shoulder.add(sleeve);

    const bicepGeo = track(new THREE.CapsuleGeometry(0.075, 0.16, 3, 8));
    const bicep = new THREE.Mesh(bicepGeo, skinMat);
    bicep.position.y = -0.24;
    bicep.castShadow = true;
    shoulder.add(bicep);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.34, 0);
    shoulder.add(elbow);

    const foreGeo = track(new THREE.CapsuleGeometry(0.062, 0.19, 3, 8));
    const fore = new THREE.Mesh(foreGeo, skinMat);
    fore.position.y = -0.16;
    fore.castShadow = true;
    elbow.add(fore);

    // wristband
    const bandGeo = track(new THREE.CylinderGeometry(0.068, 0.068, 0.07, 8));
    const bandMat = track(new THREE.MeshStandardMaterial({ color: look.accent, roughness: 0.6 }));
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = -0.27;
    elbow.add(band);

    const handGeo = track(new THREE.BoxGeometry(0.115, 0.115, 0.13));
    const handMat = track(new THREE.MeshStandardMaterial({ color: look.accent, roughness: 0.55 }));
    const hand = new THREE.Mesh(handGeo, handMat);
    hand.position.y = -0.37;
    hand.castShadow = true;
    elbow.add(hand);

    return { shoulder, elbow };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // ---------- Legs ----------
  const bootMat = track(new THREE.MeshStandardMaterial({ color: 0x0c0d12, roughness: 0.5, metalness: 0.2 }));
  const shortsMat = track(new THREE.MeshStandardMaterial({ color: look.shorts, roughness: 0.8 }));
  const sockMat = track(new THREE.MeshStandardMaterial({ color: look.socks, roughness: 0.85 }));
  const legSkinMat = track(new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.65 }));

  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.145, 0.94, 0);
    body.add(hip);

    const thighGeo = track(new THREE.BoxGeometry(0.19, 0.34, 0.2));
    const thigh = new THREE.Mesh(thighGeo, shortsMat);
    thigh.position.y = -0.15;
    thigh.castShadow = true;
    hip.add(thigh);

    const kneeSkinGeo = track(new THREE.CapsuleGeometry(0.085, 0.1, 3, 8));
    const kneeSkin = new THREE.Mesh(kneeSkinGeo, legSkinMat);
    kneeSkin.position.y = -0.36;
    hip.add(kneeSkin);

    const knee = new THREE.Group();
    knee.position.set(0, -0.46, 0);
    hip.add(knee);

    const sockGeo = track(new THREE.BoxGeometry(0.155, 0.24, 0.17));
    const sock = new THREE.Mesh(sockGeo, sockMat);
    sock.position.y = -0.14;
    sock.castShadow = true;
    knee.add(sock);

    const shinGeo = track(new THREE.CapsuleGeometry(0.075, 0.12, 3, 8));
    const shin = new THREE.Mesh(shinGeo, legSkinMat);
    shin.position.y = -0.28;
    knee.add(shin);

    const bootGeo = track(new THREE.BoxGeometry(0.17, 0.11, 0.32));
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0, -0.42, 0.06);
    boot.castShadow = true;
    knee.add(boot);

    return { hip, knee };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // ---------- Overlay (world-aligned; engine moves it to the fighter) ----------
  const overlay = new THREE.Group();

  // feet ring
  const ring = new THREE.Group();
  ring.position.y = 0.035;
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(look.neon),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    })
  );
  const ringGeo = track(new THREE.RingGeometry(0.62, 0.8, 40));
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ring.add(ringMesh);
  const ringCoreGeo = track(new THREE.RingGeometry(0.3, 0.38, 32));
  const ringCore = new THREE.Mesh(ringCoreGeo, ringMat);
  ringCore.rotation.x = -Math.PI / 2;
  ring.add(ringCore);
  const ringGlowTex = track(glowTexture());
  const ringGlowMat = track(
    new THREE.SpriteMaterial({ map: ringGlowTex, color: new THREE.Color(look.neon), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.75 })
  );
  const ringGlow = new THREE.Sprite(ringGlowMat);
  ringGlow.scale.set(2.6, 2.6, 1);
  ringGlow.position.y = 0.06;
  ring.add(ringGlow);

  // health bar
  const barGroup = new THREE.Group();
  barGroup.position.y = 2.16;
  const barBgMat = track(new THREE.SpriteMaterial({ color: 0x08101e, transparent: true, opacity: 0.88, depthWrite: false, fog: false }));
  const barBg = new THREE.Sprite(barBgMat);
  barBg.scale.set(1.06, 0.13, 1);
  barBg.center.set(0.5, 0.5);
  barGroup.add(barBg);

  const barFillMat = track(new THREE.SpriteMaterial({ color: 0x54ff9a, transparent: true, opacity: 1, depthWrite: false, fog: false }));
  const barFill = new THREE.Sprite(barFillMat);
  barFill.scale.set(1.0, 0.085, 1);
  barFill.center.set(0, 0.5);
  barFill.position.set(-0.5, 0, 0.001);
  barGroup.add(barFill);

  const chipTex = track(
    (() => {
      const cv = document.createElement('canvas');
      cv.width = 128;
      cv.height = 64;
      const c = cv.getContext('2d')!;
      c.clearRect(0, 0, 128, 64);
      c.fillStyle = 'rgba(5,10,22,0.85)';
      c.fillRect(4, 8, 120, 48);
      c.strokeStyle = look.jerseyAlt;
      c.lineWidth = 4;
      c.strokeRect(4, 8, 120, 48);
      c.font = '900 34px "Barlow Condensed", Impact, sans-serif';
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`#${look.number}`, 64, 34);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })()
  );
  const barChipMat = track(new THREE.SpriteMaterial({ map: chipTex, transparent: true, depthWrite: false, fog: false }));
  const barChip = new THREE.Sprite(barChipMat);
  barChip.scale.set(0.42, 0.21, 1);
  barChip.position.set(0.72, 0, 0);
  barGroup.add(barChip);

  // "YOU (P1)" marker
  const marker = new THREE.Group();
  marker.position.y = 2.44;
  const labelTex = track(labelTexture('YOU (P1)', look.neon));
  const labelMat = track(new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
  const label = new THREE.Sprite(labelMat);
  label.scale.set(1.75, 0.5, 1);
  label.position.y = 0.34;
  label.renderOrder = 20;
  marker.add(label);

  const arrowGeo = track(new THREE.ConeGeometry(0.17, 0.34, 4));
  const arrowMat = track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(look.neon), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
  );
  const arrow = new THREE.Mesh(arrowGeo, arrowMat);
  arrow.rotation.x = Math.PI;
  arrow.rotation.y = Math.PI / 4;
  arrow.position.y = 0.02;
  marker.add(arrow);

  // glow outline shell
  const outlineGeo = track(new THREE.CylinderGeometry(0.62, 0.62, 2.0, 14, 1, true));
  const outlineMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(look.neon),
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  const outline = new THREE.Mesh(outlineGeo, outlineMat);
  outline.position.y = 0.95;

  overlay.add(ring, barGroup, marker, outline);

  const bloodMats: THREE.MeshStandardMaterial[] = [];
  const seenMats = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mt of mats) {
      const sm = mt as THREE.MeshStandardMaterial;
      if (sm && (sm as THREE.MeshStandardMaterial).isMeshStandardMaterial && !seenMats.has(sm)) {
        seenMats.add(sm);
        bloodMats.push(sm);
      }
    }
  });
  const baseBloodColors = bloodMats.map((m) => m.color.clone());
  const rig: PlayerRig = {
    root,
    bloodMats,
    baseBloodColors,
    body,
    torso,
    head,
    headParts,
    armL: armL.shoulder,
    armR: armR.shoulder,
    foreL: armL.elbow,
    foreR: armR.elbow,
    legL: legL.hip,
    legR: legR.hip,
    shinL: legL.knee,
    shinR: legR.knee,
    overlay,
    ring,
    barGroup,
    barBg,
    barFill,
    barChip,
    marker,
    label,
    arrow,
    outline,
    phase: Math.random() * Math.PI * 2,
    clock: Math.random() * 4,
    disposables,
  };

  return rig;
}

// ---------------------------------------------------------------- animation
interface Pose {
  tx: number;
  ty: number;
  tz: number;
  bx: number;
  by: number;
  bz: number;
  bodyY: number;
  bodyRotX: number;
  bodyRotY: number;
  bodyRotZ: number;
  hx: number;
  alx: number;
  aly: number;
  alz: number;
  flx: number;
  flz: number;
  arx: number;
  ary: number;
  arz: number;
  frx: number;
  frz: number;
  llx: number;
  llz: number;
  slx: number;
  lrx: number;
  lrz: number;
  srx: number;
}

const scratch: Pose = {
  tx: 0, ty: 0, tz: 0, bx: 0, by: 0, bz: 0, bodyY: 0, bodyRotX: 0, bodyRotY: 0, bodyRotZ: 0,
  hx: 0,
  alx: 0, aly: 0, alz: 0.14, flx: -0.3, flz: 0,
  arx: 0, ary: 0, arz: -0.14, frx: -0.3, frz: 0,
  llx: 0, llz: 0, slx: 0, lrx: 0, lrz: 0, srx: 0,
};

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 2.4);
const easeIn = (t: number) => Math.pow(clamp(t, 0, 1), 2.2);

function resetPose(p: Pose) {
  p.tx = 0; p.ty = 0; p.tz = 0;
  p.bx = 0; p.by = 0; p.bz = 0;
  p.bodyY = 0; p.bodyRotX = 0; p.bodyRotY = 0; p.bodyRotZ = 0;
  p.hx = 0;
  p.alx = 0.05; p.aly = 0; p.alz = 0.15; p.flx = -0.32; p.flz = 0;
  p.arx = 0.05; p.ary = 0; p.arz = -0.15; p.frx = -0.32; p.frz = 0;
  p.llx = 0; p.llz = 0; p.slx = 0; p.lrx = 0; p.lrz = 0; p.srx = 0;
}

export function animateRig(rig: PlayerRig, a: AnimInput, dt: number) {
  const p = scratch;
  resetPose(p);
  rig.clock += dt;
  const t = rig.clock;
  let rate = 15;

  const prog = a.dur > 0 ? clamp(a.st / a.dur, 0, 1) : 0;
  const amp = clamp(a.speed / 6.2, 0, 1.3);

  switch (a.state) {
    case 'idle': {
      p.tx = Math.sin(t * 1.7) * 0.035;
      p.alx = 0.05 + Math.sin(t * 1.7) * 0.05;
      p.arx = 0.05 + Math.sin(t * 1.7 + 0.6) * 0.05;
      p.tx += 0.06;
      break;
    }
    case 'run': {
      rig.phase += dt * (4.6 + a.speed * 1.15);
      const ph = rig.phase;
      const s = Math.sin(ph);
      p.llx = s * 0.95 * amp;
      p.lrx = -s * 0.95 * amp;
      p.slx = Math.max(0, Math.sin(ph + 1.15)) * 1.25 * amp;
      p.srx = Math.max(0, Math.sin(ph + 1.15 + Math.PI)) * 1.25 * amp;
      p.alx = -s * 0.9 * amp;
      p.arx = s * 0.9 * amp;
      p.flx = -0.95 - Math.max(0, -s) * 0.35;
      p.frx = -0.95 - Math.max(0, s) * 0.35;
      p.alz = 0.22;
      p.arz = -0.22;
      p.tx = 0.17 * amp;
      p.ty = s * 0.14 * amp;
      p.tz = -s * 0.05 * amp;
      p.hx = -0.12 * amp;
      p.bodyY = Math.abs(Math.sin(ph)) * 0.055 * amp;
      rate = 22;
      break;
    }
    case 'punch': {
      const right = a.comboStep % 2 === 0;
      const windEnd = 0.3;
      const hitEnd = 0.56;
      // arm curve: pull back, thrust forward, recover
      let armX: number;
      let foreX: number;
      let twist: number;
      if (prog < windEnd) {
        const k = easeOut(prog / windEnd);
        armX = mix(0.05, 0.75, k);
        foreX = mix(-0.4, -1.55, k);
        twist = mix(0, 0.35, k);
      } else if (prog < hitEnd) {
        const k = easeOut(seg(prog, windEnd, hitEnd));
        armX = mix(0.75, -1.95, k);
        foreX = mix(-1.55, -0.12, k);
        twist = mix(0.35, -0.62, k);
      } else {
        const k = seg(prog, hitEnd, 1);
        armX = mix(-1.95, 0.05, k);
        foreX = mix(-0.12, -0.4, k);
        twist = mix(-0.62, 0, k);
      }
      const side = right ? 1 : -1;
      if (right) {
        p.arx = armX;
        p.frx = foreX;
        p.alx = -0.95;
        p.flx = -1.35;
        p.ary = -0.25 * clamp(1 - armX, 0, 1);
      } else {
        p.alx = armX;
        p.flx = foreX;
        p.arx = -0.95;
        p.frx = -1.35;
        p.aly = 0.25 * clamp(1 - armX, 0, 1);
      }
      p.ty = twist * side;
      p.tx = 0.12 + Math.sin(prog * Math.PI) * 0.12;
      p.alz = 0.2;
      p.arz = -0.2;
      const stepK = Math.sin(prog * Math.PI);
      p.llx = -0.22 * stepK;
      p.lrx = 0.3 * stepK;
      p.slx = 0.2 * stepK;
      p.bodyY = stepK * 0.035;
      p.hx = -0.05;
      rate = 34;
      break;
    }
    case 'kick': {
      const k = prog < 0.26 ? easeOut(prog / 0.26) : prog < 0.52 ? 1 : 1 - easeIn((prog - 0.52) / 0.48);
      p.lrx = -1.62 * k;
      p.srx = 0.1 * (1 - k);
      p.llx = 0.18 * k;
      p.slx = 0.4 * k;
      p.tx = -0.32 * k;
      p.tz = 0.1 * k;
      p.alx = 0.2 * k;
      p.alz = 0.55 + 0.45 * k;
      p.arz = -0.55 - 0.45 * k;
      p.flx = -0.9;
      p.frx = -0.9;
      p.bodyY = -0.05 * k;
      rate = 32;
      break;
    }
    case 'dive': {
      // committed flying attack
      p.bodyRotX = 1.25;
      p.bodyY = 0.55;
      p.llx = -1.15;
      p.lrx = -1.35;
      p.slx = 0.25;
      p.srx = 0.45;
      p.alx = 0.9;
      p.arx = 0.9;
      p.alz = 0.5;
      p.arz = -0.5;
      p.tx = -0.15;
      rate = 18;
      break;
    }
    case 'slam': {
      if (a.comboStep === 1) {
        // slam recovery phase after impact: hold slam and reset later
      }
      if (prog < 0.28) {
        const k = easeOut(prog / 0.28);
        p.alx = p.arx = mix(0.05, -1.55, k);
        p.flx = p.frx = mix(-0.4, -0.35, k);
        p.alz = 0.1;
        p.arz = -0.1;
        p.tx = 0.12 * k;
        p.llx = -0.15 * k;
        p.lrx = 0.15 * k;
        p.slx = p.srx = 0.25 * k;
      } else if (prog < 0.58) {
        const k = easeOut(seg(prog, 0.28, 0.58));
        p.alx = p.arx = mix(-1.55, -2.95, k);
        p.flx = p.frx = mix(-0.35, -0.1, k);
        p.tx = mix(0.12, -0.28, k);
        p.bodyY = mix(0, 0.06, k);
        p.slx = p.srx = 0.2;
        p.hx = 0.2 * k;
      } else if (prog < 0.82) {
        const k = easeIn(seg(prog, 0.58, 0.82));
        p.alx = p.arx = mix(-2.95, -0.15, k);
        p.flx = p.frx = mix(-0.1, -0.5, k);
        p.tx = mix(-0.28, 0.85, k);
        p.slx = p.srx = 0.25 + 0.85 * k;
        p.llx = p.lrx = -0.2 * k;
        p.bodyY = -0.22 * k;
        p.hx = 0.25 * k;
        rate = 30;
      } else {
        const k = seg(prog, 0.82, 1);
        p.tx = mix(0.85, 0.1, k);
        p.slx = p.srx = mix(1.1, 0, k);
        p.llx = p.lrx = mix(-0.2, 0, k);
        p.bodyY = mix(-0.22, 0, k);
      }
      if (amp > 0.4) {
        p.llx = -0.4;
        p.lrx = 0.4;
      }
      break;
    }
    case 'finisher': {
      if (prog < 0.34) {
        const k = easeOut(prog / 0.34);
        p.tx = 0.35 + 0.3 * k;
        p.alx = p.arx = 0.9 * k;
        p.alz = 1.1 * k;
        p.arz = -1.1 * k;
        p.flx = p.frx = -0.7;
        p.slx = p.srx = 0.8 * k;
        p.llx = p.lrx = -0.35 * k;
        p.bodyY = -0.25 * k;
        p.hx = -0.25 * k;
      } else if (prog < 0.64) {
        const k = easeOut(seg(prog, 0.34, 0.64));
        p.bodyRotY = seg(prog, 0.34, 0.64) * Math.PI * 2;
        p.tx = 0.15;
        p.alx = p.arx = mix(0.9, -1.5, k);
        p.alz = 1.1;
        p.arz = -1.1;
        p.flx = p.frx = -0.1;
        p.llx = -0.5 * k;
        p.lrx = 0.4 * k;
        p.bodyY = mix(-0.25, 0.5, k);
        rate = 30;
      } else {
        const k = easeOut(seg(prog, 0.64, 0.85));
        p.bodyRotY = Math.PI * 2;
        p.tx = mix(0.1, 0.5, k);
        p.alx = p.arx = mix(-1.5, 0.5, k);
        p.alz = 1.0;
        p.arz = -1.0;
        p.slx = p.srx = 0.85 * k;
        p.llx = p.lrx = -0.4 * k;
        p.bodyY = mix(0.5, -0.3, k);
        p.hx = 0.2;
      }
      break;
    }
    case 'block': {
      p.tx = 0.2;
      p.alx = -1.42;
      p.arx = -1.48;
      p.aly = 0.75;
      p.ary = -0.75;
      p.flx = -1.75;
      p.frx = -1.65;
      p.alz = 0.12;
      p.arz = -0.12;
      p.slx = p.srx = 0.28;
      p.bodyY = -0.09;
      p.hx = 0.14;
      rate = 30;
      break;
    }
    case 'stun': {
      const wob = Math.sin(a.st * 24);
      p.tx = 0.3 + wob * 0.1;
      p.tz = wob * 0.22;
      p.bodyRotZ = wob * 0.14;
      p.alx = 0.35 + wob * 0.3;
      p.arx = 0.25 - wob * 0.3;
      p.alz = 0.5;
      p.arz = -0.5;
      p.flx = -0.4;
      p.frx = -0.4;
      p.slx = 0.35;
      p.srx = 0.35;
      p.llx = -0.2;
      p.lrx = 0.2;
      p.bodyY = -0.08;
      p.hx = -0.25;
      rate = 22;
      if (a.downed) {
        p.bodyRotX = -1.45;
        p.bodyY = 0.24;
        p.alx = -1.1;
        p.arx = -1.0;
        p.alz = 1.25;
        p.arz = -1.2;
        p.llx = 0.25;
        p.lrx = -0.3;
        p.slx = 0.35;
        p.srx = 0.7;
        p.tx = 0;
        p.tz = 0;
        p.bodyRotZ = 0;
      }
      break;
    }
    case 'grabbed': {
      const k = Math.sin(a.st * 16);
      p.alx = -2.4 + k * 0.35;
      p.arx = -2.4 - k * 0.35;
      p.alz = 0.55;
      p.arz = -0.55;
      p.flx = -0.7;
      p.frx = -0.7;
      p.llx = 0.35 + k * 0.5;
      p.lrx = -0.35 + k * 0.5;
      p.slx = 0.6;
      p.srx = 0.6;
      p.bodyRotX = -1.45;
      p.bodyY = 0.15;
      p.tx = -0.1;
      rate = 24;
      break;
    }
    case 'ko': {
      const f = clamp(a.fall, 0, 1);
      const e = easeOut(f);
      p.bodyRotX = a.fallDir * (Math.PI / 2) * e;
      p.bodyRotZ = (1 - e) * a.fallDir * 0.2;
      p.bodyY = 0.2 * e + Math.sin(f * Math.PI) * 0.25;
      p.alx = -1.2 * e;
      p.alz = 0.4 + 0.9 * e;
      p.arz = -0.4 - 0.9 * e;
      p.flx = -0.5;
      p.frx = -0.5;
      p.llx = 0.3 * e;
      p.lrx = -0.45 * e;
      p.lrz = 0.25 * e;
      p.slx = 0.5 * e;
      p.srx = 0.2 * e;
      p.tx = 0.0;
      p.ty = 0;
      p.hx = -0.2 * e;
      rate = 9.5;
      break;
    }
    case 'climb': {
      p.tx = 0.22;
      p.slx = p.srx = 0.9;
      p.llx = p.lrx = -0.45;
      p.alx = p.arx = -2.3;
      p.alz = 0.5;
      p.arz = -0.5;
      p.flx = p.frx = -0.5;
      p.bodyY = -0.3;
      rate = 18;
      break;
    }
    case 'air': {
      const up = a.vy > 0;
      p.llx = -0.65;
      p.lrx = -0.2;
      p.slx = 0.9;
      p.srx = 0.55;
      p.alx = up ? -1.5 : 0.4;
      p.arx = up ? -1.5 : 0.4;
      p.alz = 0.7;
      p.arz = -0.7;
      p.tx = up ? -0.1 : 0.15;
      rate = 18;
      break;
    }
  }

  const s = 1 - Math.exp(-rate * dt);
  const L = (obj: THREE.Object3D, x: number, y: number, z: number) => {
    obj.rotation.x += (x - obj.rotation.x) * s;
    obj.rotation.y += (y - obj.rotation.y) * s;
    obj.rotation.z += (z - obj.rotation.z) * s;
  };
  L(rig.torso, p.tx, p.ty, p.tz);
  L(rig.head, p.hx, 0, 0);
  L(rig.armL, p.alx, p.aly, p.alz);
  L(rig.armR, p.arx, p.ary, p.arz);
  L(rig.foreL, p.flx, 0, p.flz);
  L(rig.foreR, p.frx, 0, p.frz);
  L(rig.legL, p.llx, 0, p.llz);
  L(rig.legR, p.lrx, 0, p.lrz);
  L(rig.shinL, p.slx, 0, 0);
  L(rig.shinR, p.srx, 0, 0);

  const sb = 1 - Math.exp(-Math.min(rate, 18) * dt);
  rig.body.rotation.x += (p.bodyRotX - rig.body.rotation.x) * sb;
  rig.body.rotation.y += (p.bodyRotY - rig.body.rotation.y) * sb;
  rig.body.rotation.z += (p.bodyRotZ - rig.body.rotation.z) * sb;
  rig.body.position.y += (p.bodyY - rig.body.position.y) * sb;
  rig.body.position.x += (p.bx - rig.body.position.x) * sb;
  rig.body.position.z += (p.bz - rig.body.position.z) * sb;
}
