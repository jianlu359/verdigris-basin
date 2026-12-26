// Rich open-world activities: 14 Wind-Boost Arch Gates, 6 Ancient Wind-Chime
// Stone Circles, 8 NPC Outpost Camps (keeper + tent + campfire), 5 soaring
// glider-crane flocks, and seamless Time-of-Day atmosphere palettes.

import { sampleBasinElevation, ROAD_SEGMENTS, WATER_LEVEL } from './terrain-strata.js';

export const SKY_PALETTES = {
  day: {
    id: 'day',
    zenith: '#1d5ca0',
    upper: '#4c99d1',
    mid: '#a2d9df',
    low: '#f1deb6',
    horizon: '#f7c88d',
    sunColor: '#fff9df',
    sunGlow: 'rgba(255, 224, 152, 0.48)',
    sunY: 920,
    sunX: -0.52,
    sunZ: -0.56,
    hazeRgb: [228, 220, 203],
    ambientMul: 1.0,
    mountainColor: '#6d8ca6',
    cloudColor: 'rgba(255, 250, 236, 0.88)',
    cloudShade: 'rgba(182, 205, 224, 0.45)',
    stars: false,
  },
  sunset: {
    id: 'sunset',
    zenith: '#2a356c',
    upper: '#7c4e82',
    mid: '#d66e5e',
    low: '#f4a562',
    horizon: '#ffd285',
    sunColor: '#ffe8a8',
    sunGlow: 'rgba(255, 138, 86, 0.56)',
    sunY: 260,
    sunX: -0.62,
    sunZ: -0.78,
    hazeRgb: [236, 172, 136],
    ambientMul: 0.9,
    mountainColor: '#5c4666',
    cloudColor: 'rgba(255, 208, 172, 0.9)',
    cloudShade: 'rgba(130, 74, 96, 0.5)',
    stars: false,
  },
  night: {
    id: 'night',
    zenith: '#0b152a',
    upper: '#142a4d',
    mid: '#1f446b',
    low: '#2a5a78',
    horizon: '#3c778f',
    sunColor: '#e4f2ff',
    sunGlow: 'rgba(148, 214, 255, 0.34)',
    sunY: 780,
    sunX: 0.46,
    sunZ: -0.72,
    hazeRgb: [46, 82, 110],
    ambientMul: 0.54,
    mountainColor: '#1d324c',
    cloudColor: 'rgba(128, 168, 204, 0.38)',
    cloudShade: 'rgba(24, 42, 72, 0.55)',
    stars: true,
  },
};

export function createWorldActivities(landmarks) {
  // 14 Wind-Boost Arch Gates placed along major road corridors and mirror causeways.
  const windGates = [];
  let gateId = 1;
  for (let s = 0; s < ROAD_SEGMENTS.length; s++) {
    const pts = ROAD_SEGMENTS[s].points;
    for (let i = 0; i < pts.length - 1; i++) {
      if (gateId > 14) break;
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 120 || (i % 2 === 1 && s > 2)) continue;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      // Avoid overlapping landmark pads.
      if (landmarks.some((lm) => Math.hypot(mx - lm.x, mz - lm.z) < lm.radius + 36)) continue;
      const my = Math.max(WATER_LEVEL + 0.4, sampleBasinElevation(mx, mz));
      const yaw = Math.atan2(bx - ax, bz - az);
      windGates.push({
        id: `gate-${gateId}`,
        index: gateId,
        x: mx,
        y: my,
        z: mz,
        yaw,
        triggered: false,
        cooldown: 0,
        spin: gateId * 0.8,
      });
      gateId++;
    }
  }

  // 6 Ancient Wind-Chime Stone Circles (off-road echo puzzles unlocking upgrades).
  const chimeDefs = [
    { x: -165, z: 245, biomeId: 'verdigris', upgradeKey: 'sprint', labelZh: '疾风轻靴 (+25% 徒步速度)', labelEn: 'Gale Boots (+25% Foot Speed)' },
    { x: -370, z: 215, biomeId: 'cinnabar', upgradeKey: 'echo', labelZh: '回声增幅器 (+30% 扫描半径)', labelEn: 'Echo Amplifier (+30% Ping Range)' },
    { x: 205, z: -135, biomeId: 'cobalt', upgradeKey: 'sail', labelZh: '镜湖调谐帆 (+15% 顺风速度)', labelEn: 'Mirror-Trim Sail (+15% Tailwind)' },
    { x: 430, z: 135, biomeId: 'amber', upgradeKey: 'shield', labelZh: '晶核避震架 (减震 50%)', labelEn: 'Core Shield (50% Less Shake)' },
    { x: -175, z: -415, biomeId: 'amethyst', upgradeKey: 'boost', labelZh: '风暴蓄能器 (加速门延长)', labelEn: 'Surge Capacitor (Longer Boost)' },
    { x: 185, z: 655, biomeId: 'verdigris', upgradeKey: 'sonar', labelZh: '全域罗盘 (自动显示全部晶核)', labelEn: 'Sonar Compass (Reveal Caches)' },
  ];
  const stoneCircles = chimeDefs.map((d, idx) => ({
    id: `chime-${idx + 1}`,
    index: idx + 1,
    x: d.x,
    y: Math.max(WATER_LEVEL + 0.6, sampleBasinElevation(d.x, d.z)),
    z: d.z,
    biomeId: d.biomeId,
    upgradeKey: d.upgradeKey,
    labelZh: d.labelZh,
    labelEn: d.labelEn,
    activated: false,
    pulse: 0,
  }));

  // 8 Physical NPC Outpost Camps set on clear open ground outside each Landmark plaza.
  const camps = landmarks.map((lm, idx) => {
    const angle = idx === 0 ? 2.45 : idx * 0.9 + 0.5;
    const dist = lm.radius + 22;
    const cx = lm.x + Math.cos(angle) * dist;
    const cz = lm.z + Math.sin(angle) * dist;
    const cy = Math.max(WATER_LEVEL + 0.6, sampleBasinElevation(cx, cz));
    const tx = lm.x + Math.cos(angle + 0.48) * (dist + 9);
    const tz = lm.z + Math.sin(angle + 0.48) * (dist + 9);
    const ty = Math.max(WATER_LEVEL + 0.6, sampleBasinElevation(tx, tz));
    const midAngle = angle + 0.24;
    const fx = lm.x + Math.cos(midAngle) * (dist + 3.5);
    const fz = lm.z + Math.sin(midAngle) * (dist + 3.5);
    const fy = Math.max(WATER_LEVEL + 0.6, sampleBasinElevation(fx, fz));
    return {
      landmarkId: lm.id,
      keeperX: cx,
      keeperY: cy,
      keeperZ: cz,
      tentX: tx,
      tentY: ty,
      tentZ: tz,
      tentYaw: midAngle + Math.PI * 0.5,
      fireX: fx,
      fireY: fy,
      fireZ: fz,
      cloakColor: ['#287a6a', '#2568a6', '#c94e36', '#d49b35', '#6a5290', '#e07a24', '#398f79', '#4f99ce'][idx % 8],
    };
  });

  // 5 Flocks of soaring glider-cranes circling landmarks in the sky.
  const flocks = [];
  const anchors = ['harp-spire', 'cobalt-organ', 'cinnabar-arch', 'sundial-obs', 'brass-depot'];
  for (let f = 0; f < anchors.length; f++) {
    const lm = landmarks.find((l) => l.id === anchors[f]) ?? landmarks[0];
    const birds = [];
    for (let b = 0; b < 5; b++) {
      birds.push({
        angle: (b / 5) * Math.PI * 2 + f * 0.6,
        radius: 65 + b * 22,
        alt: lm.height + 35 + b * 12,
        speed: 0.22 + (b % 3) * 0.05,
        wingPhase: b * 1.4,
      });
    }
    flocks.push({ x: lm.x, y: lm.y, z: lm.z, birds });
  }

  return { windGates, stoneCircles, camps, flocks };
}

export function updateWorldActivities(activities, actors, dt, time, onGateBoost) {
  const px = actors.mode === 'rig' ? actors.rig.x : actors.player.x;
  const pz = actors.mode === 'rig' ? actors.rig.z : actors.player.z;

  // Update Wind-Boost Arch Gates & detect pass-through.
  for (let i = 0; i < activities.windGates.length; i++) {
    const g = activities.windGates[i];
    g.spin += dt * (g.cooldown > 0 ? 7.5 : 2.6);
    if (g.cooldown > 0) g.cooldown = Math.max(0, g.cooldown - dt);

    const d = Math.hypot(px - g.x, pz - g.z);
    if (d < 17 && g.cooldown <= 0) {
      g.cooldown = 4.0;
      const newlyTriggered = !g.triggered;
      g.triggered = true;
      const bonusDur = actors.upgrades?.boost ? 4.8 : 3.5;
      actors.galeBoostTimer = Math.max(actors.galeBoostTimer ?? 0, bonusDur);
      if (onGateBoost) onGateBoost(g, newlyTriggered);
    }
  }

  if ((actors.galeBoostTimer ?? 0) > 0) {
    actors.galeBoostTimer = Math.max(0, actors.galeBoostTimer - dt);
  }

  // Decay Stone Circle glow pulses.
  for (let i = 0; i < activities.stoneCircles.length; i++) {
    const sc = activities.stoneCircles[i];
    if (sc.pulse > 0) sc.pulse = Math.max(0, sc.pulse - dt * 0.65);
  }

  // Animate soaring glider-crane flocks.
  for (let i = 0; i < activities.flocks.length; i++) {
    const fl = activities.flocks[i];
    for (let j = 0; j < fl.birds.length; j++) {
      const bird = fl.birds[j];
      bird.angle += bird.speed * dt;
      bird.wingPhase += dt * (4.2 + Math.sin(time + j) * 0.8);
    }
  }
}

export function checkEchoStoneCircles(ping, stoneCircles, onActivate) {
  for (let i = 0; i < stoneCircles.length; i++) {
    const sc = stoneCircles[i];
    const d = Math.hypot(sc.x - ping.x, sc.z - ping.z);
    if (d <= ping.radius + 14 && d < 260) {
      sc.pulse = 1;
      if (!sc.activated) {
        sc.activated = true;
        if (onActivate) onActivate(sc);
      }
    }
  }
}
