import * as THREE from 'three';
import type { ArenaDef } from './types';
import { PITCH_HX, PITCH_HZ, GOAL_X, GOAL_H, GOAL_HZ, GOAL_DEPTH } from './constants';

export interface ArenaBuild {
  root: THREE.Group;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  update: (dt: number, excite: number, t: number) => void;
}

interface CrowdSet {
  mesh: THREE.InstancedMesh;
  base: Float32Array; // x,y,z per instance
  phase: Float32Array;
  count: number;
}

export function buildArena(def: ArenaDef, quality: 'high' | 'low'): ArenaBuild {
  const root = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // ------------------------------------------------------------ SKY DOME
  {
    const geo = track(new THREE.SphereGeometry(480, 24, 14));
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cTop = new THREE.Color(def.skyTop);
    const cMid = new THREE.Color(def.skyMid);
    const cBot = new THREE.Color(def.skyBottom);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 480; // -1..1
      if (y > 0.05) tmp.copy(cMid).lerp(cTop, Math.min(1, (y - 0.05) / 0.55));
      else tmp.copy(cBot).lerp(cMid, Math.max(0, (y + 0.35) / 0.4));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = track(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    const dome = new THREE.Mesh(geo, mat);
    dome.renderOrder = -10;
    root.add(dome);
  }

  // ------------------------------------------------------------ PITCH TURF
  const turfTex = track(makeTurfTexture(def));
  const turfMat = track(new THREE.MeshStandardMaterial({ map: turfTex, roughness: 0.96, metalness: 0.0 }));
  const turf = new THREE.Mesh(track(new THREE.PlaneGeometry(112, 72)), turfMat);
  turf.rotation.x = -Math.PI / 2;
  turf.position.y = 0;
  turf.receiveShadow = true;
  root.add(turf);

  // outer surround (trackside apron)
  const apronMat = track(new THREE.MeshStandardMaterial({ color: def.hemiGround, roughness: 0.9 }));
  const apronRing = new THREE.Mesh(track(new THREE.PlaneGeometry(140, 96)), apronMat);
  apronRing.rotation.x = -Math.PI / 2;
  apronRing.position.y = -0.03;
  apronRing.receiveShadow = true;
  root.add(apronRing);

  // ------------------------------------------------------------ PITCH LINES
  const lineMat = track(new THREE.LineBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.92 }));
  root.add(new THREE.LineSegments(track(makePitchLinesGeometry()), lineMat));

  // ------------------------------------------------------------ GOALS
  const goalMat = track(new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.35, metalness: 0.5 }));
  const netMat = track(new THREE.LineBasicMaterial({ color: 0xd9e8ff, transparent: true, opacity: 0.55 }));
  const postGeo = track(new THREE.CylinderGeometry(0.08, 0.08, GOAL_H, 8));
  const crossGeo = track(new THREE.CylinderGeometry(0.08, 0.08, GOAL_HZ * 2, 8));
  const netGeo = track(makeGoalNetGeometry());
  for (const side of [-1, 1] as const) {
    const g = new THREE.Group();
    const x = side * GOAL_X;
    for (const zs of [-1, 1] as const) {
      const post = new THREE.Mesh(postGeo, goalMat);
      post.position.set(x, GOAL_H / 2, zs * GOAL_HZ);
      post.castShadow = true;
      g.add(post);
    }
    const bar = new THREE.Mesh(crossGeo, goalMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(x, GOAL_H, 0);
    bar.castShadow = true;
    g.add(bar);
    // back frame posts + ground bar
    const backGeo = track(new THREE.CylinderGeometry(0.05, 0.05, GOAL_H, 6));
    for (const zs of [-1, 1] as const) {
      const bp = new THREE.Mesh(backGeo, goalMat);
      bp.position.set(x + side * GOAL_DEPTH, GOAL_H / 2, zs * GOAL_HZ);
      g.add(bp);
      const slant = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, Math.hypot(GOAL_DEPTH, GOAL_H), 6)), goalMat);
      slant.position.set(x + (side * GOAL_DEPTH) / 2, GOAL_H / 2, zs * GOAL_HZ);
      slant.rotation.z = side * Math.atan2(GOAL_DEPTH, GOAL_H);
      g.add(slant);
    }
    const lowBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, GOAL_HZ * 2, 6)), goalMat);
    lowBar.rotation.x = Math.PI / 2;
    lowBar.position.set(x + side * GOAL_DEPTH, 0.05, 0);
    g.add(lowBar);

    const net = new THREE.LineSegments(netGeo, netMat);
    net.position.x = side * GOAL_X;
    if (side < 0) net.scale.x = -1;
    g.add(net);
    root.add(g);
  }

  // ------------------------------------------------------------ CORNER FLAGS
  const flagMat = track(new THREE.MeshStandardMaterial({ color: def.neon[0], emissive: def.neon[0], emissiveIntensity: 0.6, side: THREE.DoubleSide, roughness: 0.6 }));
  const poleGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 1.55, 6));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0xe8eefc, roughness: 0.4, metalness: 0.3 }));
  const flagGeo = track(new THREE.PlaneGeometry(0.52, 0.36));
  const flags: { flag: THREE.Mesh; phase: number }[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const grp = new THREE.Group();
      grp.position.set(sx * (PITCH_HX + 0.3), 0, sz * (PITCH_HZ + 0.3));
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 0.78;
      grp.add(pole);
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(0.29, 1.34, 0);
      flag.rotation.y = Math.PI / 2 + sx * 0.6;
      grp.add(flag);
      flags.push({ flag, phase: sx * 1.1 + sz * 2.3 });
      root.add(grp);
    }
  }

  // ------------------------------------------------------------ LED BOARDS
  const ledTexSide = track(makeLedTexture(def, 3));
  const ledTexEnd = track(makeLedTexture(def, 2));
  const ledMatSide = track(new THREE.MeshBasicMaterial({ map: ledTexSide, toneMapped: false }));
  const ledMatEnd = track(new THREE.MeshBasicMaterial({ map: ledTexEnd, toneMapped: false }));
  const boardFrameMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0e18, roughness: 0.6, metalness: 0.4 }));
  const boardGeo = track(new THREE.PlaneGeometry(112, 1.1));
  const boardBackGeo = track(new THREE.BoxGeometry(112, 1.2, 0.18));
  for (const sz of [-1, 1] as const) {
    const b = new THREE.Mesh(boardGeo, ledMatSide);
    b.position.set(0, 0.62, sz * (PITCH_HZ + 3.2));
    b.rotation.y = sz > 0 ? Math.PI : 0;
    root.add(b);
    const back = new THREE.Mesh(boardBackGeo, boardFrameMat);
    back.position.set(0, 0.6, sz * (PITCH_HZ + 3.32));
    back.rotation.y = sz > 0 ? Math.PI : 0;
    root.add(back);
  }
  const endGeo = track(new THREE.PlaneGeometry(68, 1.1));
  const endBackGeo = track(new THREE.BoxGeometry(68, 1.2, 0.18));
  for (const sx of [-1, 1] as const) {
    const b = new THREE.Mesh(endGeo, ledMatEnd);
    b.position.set(sx * (PITCH_HX + 3.2), 0.62, 0);
    b.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    root.add(b);
    const back = new THREE.Mesh(endBackGeo, boardFrameMat);
    back.position.set(sx * (PITCH_HX + 3.32), 0.6, 0);
    back.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    root.add(back);
  }

  // ------------------------------------------------------------ STANDS + CROWD
  const concreteMat = track(new THREE.MeshStandardMaterial({ color: def.concrete, roughness: 0.92, metalness: 0.05 }));
  const crowdMat = track(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const crowdGeo = track(new THREE.BoxGeometry(0.46, 0.78, 0.42));
  const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
  const crowdSets: CrowdSet[] = [];
  const palette = def.crowd.map((c) => new THREE.Color(c));
  const neonA = new THREE.Color(def.neon[0]);
  const neonB = new THREE.Color(def.neon[1]);
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const rnd = mulberry32(1337 + def.id.length * 97);

  const rowsPerTier = quality === 'high' ? 8 : 6;
  const rise = 0.66;
  const step = 1.12;

  const buildStand = (len: number, tiers: number, segs: number) => {
    const grp = new THREE.Group();
    let yCursor = 1.1;
    let zOff = 0;

    for (let tier = 0; tier < tiers; tier++) {
      const startY = yCursor;
      // steps
      for (let r = 0; r < rowsPerTier; r++) {
        const box = new THREE.Mesh(unitBox, concreteMat);
        box.scale.set(len, rise + (r + 0.5) * 0.001, step + 0.02);
        box.position.set(0, startY + r * rise, -(zOff + (r + 0.5) * step));
        grp.add(box);
      }
      // tier front wall / fascia with neon trim
      const fasciaH = tier === 0 ? startY + 0.25 : 2.4;
      const fascia = new THREE.Mesh(unitBox, concreteMat);
      fascia.scale.set(len + 0.4, fasciaH, 0.55);
      fascia.position.set(0, startY + fasciaH / 2 - 0.3, -zOff + 0.15);
      grp.add(fascia);

      // crowd seats on every row
      const seatsPerRow = Math.floor((len - 2) / 1.18);
      const maxSeats = seatsPerRow * rowsPerTier;
      const mesh = new THREE.InstancedMesh(crowdGeo, crowdMat, maxSeats);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const base = new Float32Array(maxSeats * 3);
      const phase = new Float32Array(maxSeats);
      let idx = 0;
      for (let r = 0; r < rowsPerTier; r++) {
        const topY = startY + (r + 1) * rise;
        const z = -(zOff + (r + 0.5) * step) + 0.05;
        for (let s = 0; s < seatsPerRow; s++) {
          if (rnd() < 0.1) continue; // empty seat
          const x = -len / 2 + 1.0 + s * 1.18 + (rnd() - 0.5) * 0.16;
          const y = topY + 0.4;
          const zz = z + (rnd() - 0.5) * 0.1;
          base[idx * 3] = x;
          base[idx * 3 + 1] = y;
          base[idx * 3 + 2] = zz;
          phase[idx] = rnd() * Math.PI * 2;
          dummy.position.set(x, y, zz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.86 + rnd() * 0.26);
          dummy.updateMatrix();
          mesh.setMatrixAt(idx, dummy.matrix);
          // color
          const pick = rnd();
          if (pick < 0.75) tmpColor.copy(palette[Math.floor(rnd() * palette.length)]);
          else if (pick < 0.88) tmpColor.copy(neonA);
          else tmpColor.copy(neonB);
          tmpColor.offsetHSL(0, 0, (rnd() - 0.5) * 0.12);
          mesh.setColorAt(idx, tmpColor);
          idx++;
        }
      }
      mesh.count = idx;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      grp.add(mesh);
      crowdSets.push({ mesh, base, phase, count: idx });

      // advance to next tier
      yCursor = startY + rowsPerTier * rise + 2.6;
      zOff += rowsPerTier * step + 1.3;
    }

    // upper deck fascia / roof edge with glowing trim
    const topY = yCursor - 2.6 + rowsPerTier * rise;
    const roof = new THREE.Mesh(unitBox, concreteMat);
    roof.scale.set(len + 4, 1.1, zOff + 6);
    roof.position.set(0, topY + 2.6, -(zOff / 2 + 0.5));
    grp.add(roof);

    // back wall
    const back = new THREE.Mesh(unitBox, concreteMat);
    back.scale.set(len + 4, topY + 4, 1.4);
    back.position.set(0, (topY + 4) / 2, -(zOff + 0.9));
    grp.add(back);

    // neon trim bars (front top of each tier)
    const neonMat = track(
      new THREE.MeshStandardMaterial({ color: 0x111111, emissive: def.neon[0], emissiveIntensity: 2.2, roughness: 0.4, toneMapped: false })
    );
    neonMats.push(neonMat);
    const trim = new THREE.Mesh(unitBox, neonMat);
    trim.scale.set(len + 0.6, 0.2, 0.14);
    trim.position.set(0, topY + 2.05, -0.25);
    grp.add(trim);

    const neonMat2 = track(
      new THREE.MeshStandardMaterial({ color: 0x111111, emissive: def.neon[1], emissiveIntensity: 2.0, roughness: 0.4, toneMapped: false })
    );
    neonMats.push(neonMat2);
    const trim2 = new THREE.Mesh(unitBox, neonMat2);
    trim2.scale.set(len + 4.2, 0.22, 0.16);
    trim2.position.set(0, topY + 3.1, -0.25);
    grp.add(trim2);

    // vertical corner light pillars
    for (const xs of [-1, 1] as const) {
      const pil = new THREE.Mesh(unitBox, neonMat2);
      pil.scale.set(0.25, topY + 2.6, 0.25);
      pil.position.set(xs * (len / 2 + 0.15), (topY + 2.6) / 2, -0.3);
      grp.add(pil);
    }

    return grp;
  };

  const neonMats: THREE.MeshStandardMaterial[] = [];

  const sideLen = PITCH_HX * 2 + 8; // 104
  const endLen = PITCH_HZ * 2 + 8; // 68
  const tiers = quality === 'high' ? 2 : 1;

  const north = buildStand(sideLen, tiers, 1);
  north.position.set(0, 0, -(PITCH_HZ + 4.6));
  root.add(north);

  const south = buildStand(sideLen, tiers, 1);
  south.position.set(0, 0, PITCH_HZ + 4.6);
  south.rotation.y = Math.PI;
  root.add(south);

  const east = buildStand(endLen, tiers, 1);
  east.position.set(PITCH_HX + 4.6, 0, 0);
  east.rotation.y = -Math.PI / 2;
  root.add(east);

  const west = buildStand(endLen, tiers, 1);
  west.position.set(-(PITCH_HX + 4.6), 0, 0);
  west.rotation.y = Math.PI / 2;
  root.add(west);

  // corner towers (fill the corners)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const t = new THREE.Mesh(unitBox, concreteMat);
      t.scale.set(5, 26, 5);
      t.position.set(sx * (PITCH_HX + 9), 13, sz * (PITCH_HZ + 7));
      root.add(t);
    }
  }

  // ------------------------------------------------------------ BACKDROP
  {
    const kind: 'city' | 'neon' | 'glacier' | 'favela' | 'none' = def.extras.crystals
      ? 'glacier'
      : def.extras.shacks
        ? 'favela'
        : def.id === 'champions'
          ? 'neon'
          : 'city';
    if (kind === 'city' || kind === 'neon') {
      const count = kind === 'city' ? 46 : 30;
      const geo = track(new THREE.BoxGeometry(1, 1, 1));
      const mat = track(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
      const towers = new THREE.InstancedMesh(geo, mat, count);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + rnd() * 0.12;
        const rad = 105 + rnd() * 110;
        const h = 22 + rnd() * 78;
        const w = 12 + rnd() * 16;
        dummy.position.set(Math.cos(ang) * rad, h / 2 - 2, Math.sin(ang) * rad);
        dummy.rotation.set(0, rnd() * 0.6, 0);
        dummy.scale.set(w, h, w);
        dummy.updateMatrix();
        towers.setMatrixAt(i, dummy.matrix);
        tmpColor.copy(rnd() < 0.5 ? neonA : neonB).multiplyScalar(0.32 + rnd() * 0.4);
        towers.setColorAt(i, tmpColor);
      }
      towers.instanceMatrix.needsUpdate = true;
      if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
      root.add(towers);

      // skyline beacon spires
      const spireMat = track(new THREE.MeshBasicMaterial({ color: def.neon[1], toneMapped: false }));
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + 0.3;
        const rad = 96 + rnd() * 20;
        const s = new THREE.Mesh(track(new THREE.ConeGeometry(0.9, 16 + rnd() * 14, 4)), spireMat);
        s.position.set(Math.cos(ang) * rad, 26 + rnd() * 22, Math.sin(ang) * rad);
        root.add(s);
      }
    } else if (kind === 'glacier') {
      const geo = track(new THREE.ConeGeometry(1, 1, 5));
      const mat = track(new THREE.MeshStandardMaterial({ color: 0xbfe3ff, roughness: 0.55, metalness: 0.1, flatShading: true }));
      const peaks = new THREE.InstancedMesh(geo, mat, 22);
      for (let i = 0; i < 22; i++) {
        const ang = (i / 22) * Math.PI * 2 + rnd() * 0.2;
        const rad = 118 + rnd() * 110;
        const h = 38 + rnd() * 70;
        dummy.position.set(Math.cos(ang) * rad, h / 2 - 2, Math.sin(ang) * rad);
        dummy.rotation.set(0, rnd() * 2, 0);
        dummy.scale.set(22 + rnd() * 22, h, 22 + rnd() * 22);
        dummy.updateMatrix();
        peaks.setMatrixAt(i, dummy.matrix);
      }
      peaks.instanceMatrix.needsUpdate = true;
      root.add(peaks);
    } else if (kind === 'favela') {
      const geo = track(new THREE.BoxGeometry(1, 1, 1));
      const mat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
      const blocks = new THREE.InstancedMesh(geo, mat, 40);
      const favColors = [0xe4572e, 0xf3a712, 0x3fa7d6, 0x59cd90, 0xd9d9d9, 0xb07d62];
      for (let i = 0; i < 40; i++) {
        const ang = (i / 40) * Math.PI * 2 + rnd() * 0.1;
        const rad = 82 + rnd() * 50;
        const h = 7 + rnd() * 14;
        const w = 6 + rnd() * 6;
        dummy.position.set(Math.cos(ang) * rad, h / 2 - 1, Math.sin(ang) * rad);
        dummy.rotation.set(0, rnd() * 2, 0);
        dummy.scale.set(w, h, w);
        dummy.updateMatrix();
        blocks.setMatrixAt(i, dummy.matrix);
        tmpColor.setHex(favColors[Math.floor(rnd() * favColors.length)]);
        blocks.setColorAt(i, tmpColor);
      }
      blocks.instanceMatrix.needsUpdate = true;
      if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
      root.add(blocks);
    }
  }

  // arena perimeter wall for cage-style venues
  const wallH = def.extras.cage ? 6.2 : def.id === 'underground' ? 4.2 : 0;
  if (wallH > 0) {
    const wallMat = track(new THREE.MeshStandardMaterial({ color: 0x1c2030, roughness: 0.85, metalness: 0.2 }));
    const h = wallH;
    for (const sz of [-1, 1] as const) {
      const w = new THREE.Mesh(unitBox, wallMat);
      w.scale.set(120, h, 0.6);
      w.position.set(0, h / 2, sz * (PITCH_HZ + 4.3));
      root.add(w);
    }
    for (const sx of [-1, 1] as const) {
      const w = new THREE.Mesh(unitBox, wallMat);
      w.scale.set(0.6, h, 74);
      w.position.set(sx * (PITCH_HX + 4.3), h / 2, 0);
      root.add(w);
    }
  }

  // ------------------------------------------------------------ LIGHTS
  const hemi = new THREE.HemisphereLight(def.hemiSky, def.hemiGround, def.hemiIntensity);
  root.add(hemi);

  const sun = new THREE.DirectionalLight(def.sunColor, def.sunIntensity);
  sun.position.set(def.sunPos[0], def.sunPos[1], def.sunPos[2]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'high' ? 1024 : 512, quality === 'high' ? 1024 : 512);
  sun.shadow.camera.left = -58;
  sun.shadow.camera.right = 58;
  sun.shadow.camera.top = 42;
  sun.shadow.camera.bottom = -42;
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 220;
  sun.shadow.bias = -0.0006;
  root.add(sun);
  root.add(sun.target);

  // stadium spotlights
  const spotCount = quality === 'high' ? 4 : 2;
  const spots: { pos: [number, number, number]; color: string }[] = [
    { pos: [-40, 36, -34], color: def.neon[0] },
    { pos: [40, 36, 34], color: def.neon[1] },
    { pos: [40, 36, -34], color: def.spotColor },
    { pos: [-40, 36, 34], color: def.spotColor },
  ];
  const lampMat = track(new THREE.MeshBasicMaterial({ color: 0xfff6e0, toneMapped: false }));
  const lampGeo = track(new THREE.PlaneGeometry(7, 2.2));
  for (let i = 0; i < spotCount; i++) {
    const s = spots[i];
    const light = new THREE.SpotLight(new THREE.Color(s.color), def.spotIntensity, 190, 0.62, 0.75, 1.15);
    light.position.set(s.pos[0], s.pos[1], s.pos[2]);
    light.target.position.set(s.pos[0] * 0.2, 0, s.pos[2] * 0.2);
    root.add(light);
    root.add(light.target);
    // lamp head visual
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(s.pos[0], s.pos[1] + 1.5, s.pos[2]);
    lamp.lookAt(0, 4, 0);
    root.add(lamp);
    // mast
    const mast = new THREE.Mesh(unitBox, concreteMat);
    mast.scale.set(0.9, s.pos[1] + 2, 0.9);
    mast.position.set(s.pos[0] * 1.02, (s.pos[1] + 2) / 2, s.pos[2] * 1.02);
    root.add(mast);
  }

  // ------------------------------------------------------------ UPDATE
  let frame = 0;
  const update = (dt: number, excite: number, t: number) => {
    frame++;
    const amp = 0.05 + excite * 0.42;
    const speed = 5.2 + excite * 11;
    // crowd bounce (chunked so each instance updates every 3rd frame)
    const chunk = frame % 3;
    for (const set of crowdSets) {
      for (let i = chunk; i < set.count; i += 3) {
        const ph = set.phase[i];
        const jump = Math.max(0, Math.sin(t * speed + ph)) * amp;
        const sway = Math.sin(t * speed * 0.5 + ph) * 0.05 * (0.4 + excite);
        dummy.position.set(set.base[i * 3] + sway * 0.3, set.base[i * 3 + 1] + jump, set.base[i * 3 + 2]);
        dummy.rotation.set(0, 0, sway);
        const sc = 1.05 + jump * 0.15;
        dummy.scale.set(sc, 1 + jump * 0.25, sc);
        dummy.updateMatrix();
        set.mesh.setMatrixAt(i, dummy.matrix);
      }
      set.mesh.instanceMatrix.needsUpdate = true;
    }
    // neon pulse
    for (let i = 0; i < neonMats.length; i++) {
      neonMats[i].emissiveIntensity = (i % 2 === 0 ? 2.0 : 1.7) + Math.sin(t * 2.2 + i) * 0.45 + excite * 1.1;
    }
    // LED scroll
    ledTexSide.offset.x = (t * 0.09) % 1;
    ledTexEnd.offset.x = (t * 0.12 + 0.4) % 1;
    // flags wave
    for (const f of flags) {
      f.flag.rotation.y = f.phase + Math.sin(t * 4.2 + f.phase) * 0.55;
      f.flag.rotation.z = Math.sin(t * 3.1 + f.phase) * 0.12;
    }
  };

  return {
    root,
    hemi,
    sun,
    update,
    dispose: () => {
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          /* ignore */
        }
      }
    },
  } as ArenaBuild & { dispose: () => void };
}

// ------------------------------------------------------------ helpers
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTurfTexture(def: ArenaDef): THREE.CanvasTexture {
  const W = 1024;
  const H = 656;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  const stripes = 18;
  const sw = W / stripes;
  for (let i = 0; i < stripes; i++) {
    c.fillStyle = i % 2 === 0 ? def.turfA : def.turfB;
    c.fillRect(Math.floor(i * sw), 0, Math.ceil(sw) + 1, H);
  }
  // fine mow lines (vertical blade streaks)
  c.globalAlpha = 0.06;
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    c.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#000000';
    c.fillRect(x, y, 1 + Math.random() * 2, 6 + Math.random() * 14);
  }
  c.globalAlpha = 1;
  // vignette / edge shading
  const g = c.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.30)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeLedTexture(def: ArenaDef, repeatX: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 1024, 0);
  g.addColorStop(0, def.neon[0]);
  g.addColorStop(0.5, def.skyMid);
  g.addColorStop(1, def.neon[1]);
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 64);
  c.fillStyle = 'rgba(4,6,16,0.42)';
  c.fillRect(0, 0, 1024, 64);
  // LED pixel grid overlay
  c.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < 64; y += 4) c.fillRect(0, y, 1024, 1.5);
  const text = 'FC 27 GRAND THEFT BRAWL 8K   ★   FORGET THE BALL   ★   LAST TEAM STANDING   ★   ';
  c.font = '900 42px "Barlow Condensed", Impact, "Arial Black", sans-serif';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffffff';
  c.fillText(text, 8, 35);
  c.strokeStyle = 'rgba(0,0,0,0.5)';
  c.lineWidth = 1.5;
  c.strokeText(text, 8, 35);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, 1);
  tex.anisotropy = 4;
  return tex;
}

function makePitchLinesGeometry(): THREE.BufferGeometry {
  const pts: number[] = [];
  const y = 0.014;
  const seg = (x1: number, z1: number, x2: number, z2: number) => {
    pts.push(x1, y, z1, x2, y, z2);
  };
  const rect = (x1: number, z1: number, x2: number, z2: number) => {
    seg(x1, z1, x2, z1);
    seg(x2, z1, x2, z2);
    seg(x2, z2, x1, z2);
    seg(x1, z2, x1, z1);
  };
  const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const t1 = a0 + ((a1 - a0) * i) / n;
      const t2 = a0 + ((a1 - a0) * (i + 1)) / n;
      seg(cx + Math.cos(t1) * r, cz + Math.sin(t1) * r, cx + Math.cos(t2) * r, cz + Math.sin(t2) * r);
    }
  };
  rect(-PITCH_HX, -PITCH_HZ, PITCH_HX, PITCH_HZ);
  seg(0, -PITCH_HZ, 0, PITCH_HZ);
  arc(0, 0, 9.15, 0, Math.PI * 2, 56);
  arc(0, 0, 0.3, 0, Math.PI * 2, 10);

  for (const s of [-1, 1] as const) {
    const gl = s * PITCH_HX;
    const pb = s * (PITCH_HX - 16.5);
    const gb = s * (PITCH_HX - 5.5);
    rect(pb, -20.16, gl, 20.16);
    rect(gb, -9.16, gl, 9.16);
    arc(s * 37.2, 0, 0.3, 0, Math.PI * 2, 10);
    // penalty arc outside the box
    const cosA = (16.5 - 9.15) / 9.15;
    const ang = Math.acos(cosA);
    if (s > 0) arc(pb, 0, 9.15, Math.PI - ang, Math.PI + ang, 20);
    else arc(pb, 0, 9.15, -ang, ang, 20);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function makeGoalNetGeometry(): THREE.BufferGeometry {
  const pts: number[] = [];
  const seg = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
    pts.push(x1, y1, z1, x2, y2, z2);
  };
  const D = GOAL_DEPTH;
  const W = GOAL_HZ;
  const H = GOAL_H;

  // back net plane (x = D)
  for (let i = 0; i <= 10; i++) {
    const z = -W + (i / 10) * W * 2;
    seg(D, 0, z, D, H, z);
  }
  for (let j = 0; j <= 6; j++) {
    const y = (j / 6) * H;
    seg(D, y, -W, D, y, W);
  }
  // top net (y = H, x from 0..D)
  for (let i = 0; i <= 10; i++) {
    const z = -W + (i / 10) * W * 2;
    seg(0, H, z, D, H, z);
  }
  for (let j = 0; j <= 2; j++) {
    const x = (j / 2) * D;
    seg(x, H, -W, x, H, W);
  }
  // side nets (z = ±W)
  for (const zs of [-1, 1] as const) {
    for (let j = 0; j <= 2; j++) {
      const x = (j / 2) * D;
      seg(x, 0, zs * W, x, H, zs * W);
    }
    for (let j = 0; j <= 5; j++) {
      const y = (j / 5) * H;
      seg(0, y, zs * W, D, y, zs * W);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}
