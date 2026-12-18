import * as THREE from 'three';

const MAX_PARTICLES = 620;
const MAX_DECALS = 180;
const BLOOD_DARK = 0x5c0810;
const BLOOD_MID = 0x8f0c16;
const BLOOD_BRIGHT = 0xd41422;

function makeSplatTexture(): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const c = cv.getContext('2d')!;
  c.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;

  // main irregular pool
  c.fillStyle = 'rgba(255,255,255,0.96)';
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 12 + Math.random() * 46;
    const ox = cx + Math.cos(a) * Math.random() * 30;
    const oy = cy + Math.sin(a) * Math.random() * 30;
    c.beginPath();
    c.ellipse(ox, oy, r, r * (0.68 + Math.random() * 0.5), Math.random() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }

  // directional splatter streaks
  c.strokeStyle = 'rgba(255,255,255,0.9)';
  c.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const r0 = 26 + Math.random() * 36;
    const r1 = r0 + 14 + Math.random() * 54;
    c.lineWidth = 1.5 + Math.random() * 6;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    c.stroke();
    c.beginPath();
    c.arc(cx + Math.cos(a) * (r1 + 6), cy + Math.sin(a) * (r1 + 6), 2 + Math.random() * 5, 0, Math.PI * 2);
    c.fill();
  }

  // fine spray dots
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2;
    const rr = 18 + Math.random() * 96;
    c.globalAlpha = 0.35 + Math.random() * 0.55;
    c.beginPath();
    c.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1 + Math.random() * 3.4, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;

  // soft feathered edge mask so the pool melts into the turf
  const g = c.createRadialGradient(cx, cy, size * 0.18, cx, cy, size * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.74, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.75)');
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Blood system: physics-driven droplets that bounce across the grass, plus
 * persistent splatter decals pooled across the pitch. All drawn with two
 * instanced meshes so the cost stays flat no matter how brutal the brawl gets.
 */
export class BloodFX {
  group = new THREE.Group();
  private pMesh: THREE.InstancedMesh;
  private dMesh: THREE.InstancedMesh;
  private n = MAX_PARTICLES;
  private dn = MAX_DECALS;
  private px: Float32Array;
  private py: Float32Array;
  private pz: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private bounced: Uint8Array;
  private pCursor = 0;
  private dCursor = 0;
  private decalCount = 0;
  private dummy = new THREE.Object3D();
  private col = new THREE.Color();
  private disposables: Array<{ dispose(): void }> = [];

  constructor(scene: THREE.Scene) {
    const pGeo = new THREE.IcosahedronGeometry(0.075, 0);
    const pMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.disposables.push(pGeo, pMat);
    this.pMesh = new THREE.InstancedMesh(pGeo, pMat, this.n);
    this.pMesh.frustumCulled = false;
    this.pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pMesh.renderOrder = 6;

    const splatTex = makeSplatTexture();
    const dGeo = new THREE.PlaneGeometry(1, 1);
    dGeo.rotateX(-Math.PI / 2);
    const dMat = new THREE.MeshBasicMaterial({
      map: splatTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    dMat.color.set(0xffffff);
    this.disposables.push(dGeo, dMat, splatTex);
    this.dMesh = new THREE.InstancedMesh(dGeo, dMat, this.dn);
    this.dMesh.frustumCulled = false;
    this.dMesh.renderOrder = 2;
    this.dMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.px = new Float32Array(this.n);
    this.py = new Float32Array(this.n);
    this.pz = new Float32Array(this.n);
    this.vx = new Float32Array(this.n);
    this.vy = new Float32Array(this.n);
    this.vz = new Float32Array(this.n);
    this.life = new Float32Array(this.n);
    this.maxLife = new Float32Array(this.n);
    this.size = new Float32Array(this.n);
    this.bounced = new Uint8Array(this.n);

    this.dummy.position.set(0, -80, 0);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.n; i++) {
      this.pMesh.setMatrixAt(i, this.dummy.matrix);
      this.pMesh.setColorAt(i, this.col.set(BLOOD_MID));
    }
    for (let i = 0; i < this.dn; i++) {
      this.dMesh.setMatrixAt(i, this.dummy.matrix);
      this.dMesh.setColorAt(i, this.col.set(0xffffff));
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
    this.dMesh.instanceMatrix.needsUpdate = true;
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;
    if (this.dMesh.instanceColor) this.dMesh.instanceColor.needsUpdate = true;

    this.group.add(this.dMesh, this.pMesh);
    scene.add(this.group);
  }

  /** Spray droplet particles in a cone biased along (dx,dz). */
  emit(x: number, y: number, z: number, dx: number, dz: number, count: number, power: number) {
    let placed = 0;
    for (let i = 0; i < this.n && placed < count; i++) {
      const idx = (this.pCursor + i) % this.n;
      if (this.life[idx] > 0) continue;
      const spread = 0.55 + Math.random() * 0.75;
      const a = Math.atan2(dz, dx) + (Math.random() - 0.5) * spread * 2;
      const sp = power * (0.3 + Math.random() * 1.05);
      const el = 0.15 + Math.random() * 0.85;
      this.px[idx] = x + (Math.random() - 0.5) * 0.24;
      this.py[idx] = Math.max(0.06, y + (Math.random() - 0.5) * 0.4);
      this.pz[idx] = z + (Math.random() - 0.5) * 0.24;
      this.vx[idx] = Math.cos(a) * Math.cos(el) * sp;
      this.vy[idx] = Math.sin(el) * sp;
      this.vz[idx] = Math.sin(a) * Math.cos(el) * sp;
      this.maxLife[idx] = 0.75 + Math.random() * 0.9;
      this.life[idx] = this.maxLife[idx];
      this.size[idx] = 0.5 + Math.random() * 1.35;
      this.bounced[idx] = 0;
      const t = Math.random();
      this.col.setHex(t < 0.5 ? BLOOD_DARK : t < 0.86 ? BLOOD_MID : BLOOD_BRIGHT);
      this.pMesh.setColorAt(idx, this.col);
      placed++;
    }
    this.pCursor = (this.pCursor + 11) % this.n;
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;
  }

  /** Drop a persistent blood splatter onto the turf. */
  splat(x: number, z: number, size: number, dark = 0.85) {
    const idx = this.dCursor;
    this.dCursor = (this.dCursor + 1) % this.dn;
    if (this.decalCount < this.dn) this.decalCount++;
    this.dummy.position.set(x, 0.045 + (idx % 24) * 0.0012, z);
    this.dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    this.dummy.scale.setScalar(size * (0.75 + Math.random() * 0.5));
    this.dummy.updateMatrix();
    this.dMesh.setMatrixAt(idx, this.dummy.matrix);
    const shade = 0.45 + Math.random() * 0.35 * dark;
    this.col.setRGB(0.62 * shade, 0.05 * shade, 0.08 * shade);
    this.dMesh.setColorAt(idx, this.col);
    this.dMesh.instanceMatrix.needsUpdate = true;
    if (this.dMesh.instanceColor) this.dMesh.instanceColor.needsUpdate = true;
  }

  /** Heavy impact: droplet spray plus splats scattered along the knock direction. */
  burst(x: number, y: number, z: number, dx: number, dz: number, amount: number, power: number) {
    const count = Math.min(46, Math.max(4, Math.round(amount)));
    this.emit(x, y, z, dx, dz, count, power);
    const splats = Math.max(1, Math.round(amount / 9));
    for (let i = 0; i < splats; i++) {
      const travel = 0.3 + Math.random() * power * 0.16;
      this.splat(
        x + dx * travel + (Math.random() - 0.5) * 0.9,
        z + dz * travel + (Math.random() - 0.5) * 0.9,
        0.32 + Math.random() * 0.75 + Math.min(0.6, amount * 0.02),
        0.9
      );
    }
  }

  /** Growing pool under a downed / knocked-out body. */
  pool(x: number, z: number, size: number) {
    this.splat(x + (Math.random() - 0.5) * 0.4, z + (Math.random() - 0.5) * 0.4, size, 1);
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] > 0) {
        this.life[i] -= dt;
        this.vy[i] -= 23 * dt;
        this.px[i] += this.vx[i] * dt;
        this.py[i] += this.vy[i] * dt;
        this.pz[i] += this.vz[i] * dt;
        if (this.py[i] < 0.035) {
          this.py[i] = 0.035;
          this.vy[i] = 0;
          this.vx[i] *= 0.3;
          this.vz[i] *= 0.3;
          if (!this.bounced[i]) {
            this.bounced[i] = 1;
            // a drop that lands in the grass leaves a small stain
            if (Math.abs(this.vx[i]) + Math.abs(this.vz[i]) + 0.2 > 0 && Math.random() < 0.6) {
              this.splat(this.px[i], this.pz[i], 0.16 + Math.random() * 0.3, 0.8);
            }
          }
          this.life[i] = Math.min(this.life[i], 0.12);
        }
        const k = Math.max(0, this.life[i] / this.maxLife[i]);
        this.dummy.position.set(this.px[i], this.py[i], this.pz[i]);
        this.dummy.rotation.set(0, 0, 0);
        // stretch along velocity for streak-like droplets
        const speed = Math.hypot(this.vx[i], this.vz[i]);
        const st = 1 + Math.min(1.6, speed * 0.1);
        this.dummy.scale.set(this.size[i] * k * st, this.size[i] * k * 0.8, this.size[i] * k * (2 - st * 0.4));
        this.dummy.updateMatrix();
        this.pMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        this.dummy.position.set(0, -80, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.pMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        /* ignore */
      }
    }
    this.group.removeFromParent();
  }
}
