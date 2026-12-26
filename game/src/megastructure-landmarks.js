// 8 original 3D skyline megastructures, NPC field keepers, 18 resonant strata caches,
// biome flora, and roadside surveyor pennant stakes.

import { sampleBasinElevation, sampleRoadNetwork, classifyBiomeStratum, ROAD_SEGMENTS, WATER_LEVEL } from './terrain-strata.js';

export const LANDMARKS = [
  {
    id: 'brass-depot',
    name: 'Brass Vane Depot',
    shortName: 'Vane Depot',
    kind: 'depot',
    biomeId: 'verdigris',
    x: 0,
    z: 420,
    y: 54,
    height: 52,
    radius: 26,
    color: '#d49b35',
    accent: '#3de0d2',
    keeper: 'Quartermaster Orin',
    line: 'Welcome to Verdigris Basin. Echo-ping the three skyline monuments, then haul the seismic core east to the Sundial!',
  },
  {
    id: 'harp-spire',
    name: 'Aeolian Harp Spire',
    shortName: 'Harp Spire',
    kind: 'spire',
    biomeId: 'amethyst',
    x: 20,
    z: -700,
    y: 158,
    height: 152,
    radius: 36,
    color: '#e5a93c',
    accent: '#49f0df',
    keeper: 'Luthier-Elder Sora',
    line: 'When all strings answer the north gale, the entire basin rings like a brass cathedral.',
  },
  {
    id: 'cinnabar-arch',
    name: 'Cinnabar Great Arch',
    shortName: 'Great Arch',
    kind: 'arch',
    biomeId: 'cinnabar',
    x: -460,
    z: -150,
    y: 56,
    height: 108,
    radius: 42,
    color: '#c94c32',
    accent: '#ffd166',
    keeper: 'Warden Tala',
    line: 'The seismic crystal core is sealed. Stay on the chalk highway or keep your rig soft over the ridges!',
  },
  {
    id: 'cobalt-organ',
    name: 'Cobalt Organ Monoliths',
    shortName: 'Organ Pillars',
    kind: 'organ',
    biomeId: 'cobalt',
    x: -40,
    z: -20,
    y: 5.5,
    height: 94,
    radius: 32,
    color: '#2c3d52',
    accent: '#46f0e4',
    keeper: 'Acoustician Mei',
    line: 'Send an Echo Ping [Q] beside the basalt pipes — hear how the mirror flats amplify every chord!',
  },
  {
    id: 'sundial-obs',
    name: 'Great Sundial Observatory',
    shortName: 'Sundial Obs.',
    kind: 'sundial',
    biomeId: 'amber',
    x: 590,
    z: -80,
    y: 82,
    height: 106,
    radius: 36,
    color: '#df9d2e',
    accent: '#7bf0e2',
    keeper: 'Horologist Bram',
    line: 'Align the brass meridian ring and drop the seismic core intact to chart the Amber Highland.',
  },
  {
    id: 'sky-bridge',
    name: 'Switchback Sky-Bridge',
    shortName: 'Sky-Bridge',
    kind: 'bridge',
    biomeId: 'amethyst',
    x: 40,
    z: -545,
    y: 112,
    height: 68,
    radius: 32,
    color: '#4e5d6c',
    accent: '#f08a24',
    keeper: 'Rigger Nao',
    line: 'Twin suspension cables carry wind gusts straight into the Harp Spire above the gorge.',
  },
  {
    id: 'echo-kilns',
    name: 'Travertine Echo Kilns',
    shortName: 'Echo Kilns',
    kind: 'kilns',
    biomeId: 'verdigris',
    x: -30,
    z: 820,
    y: 76,
    height: 58,
    radius: 32,
    color: '#efe2c6',
    accent: '#d96b3b',
    keeper: 'Potter Ren',
    line: 'Each stepped dome bakes a different pitch. Strike them all with your acoustic scanner.',
  },
  {
    id: 'saltglass-relay',
    name: 'Saltglass Relay Outpost',
    shortName: 'Salt Relay',
    kind: 'relay',
    biomeId: 'cobalt',
    x: 350,
    z: 520,
    y: 14,
    height: 62,
    radius: 26,
    color: '#d4e9f5',
    accent: '#f08a24',
    keeper: 'Observer Kael',
    line: 'Barometric sails catch cross-basin gusts fastest here — launch north across the salt mirror!',
  },
];

export function createWorldProps() {
  // Align landmark base elevations to sampled terrain to avoid floating.
  const landmarks = LANDMARKS.map((lm) => ({
    ...lm,
    y: Math.max(WATER_LEVEL + 0.5, sampleBasinElevation(lm.x, lm.z)),
    discovered: lm.id === 'brass-depot',
    resonated: false,
    resonancePulse: 0,
  }));

  // 18 Resonant Strata Caches placed along interesting vistas & routes.
  const cacheCoords = [
    [22, 340], [-95, 315], [-210, 220], [-360, 120],
    [-490, -25], [-340, -290], [-140, -470], [110, -480],
    [260, -340], [455, -210], [460, 95], [295, 290],
    [160, 410], [280, 480], [140, 125], [-160, 50],
    [-105, 620], [145, 690],
  ];
  const caches = cacheCoords.map(([cx, cz], idx) => {
    const y = Math.max(WATER_LEVEL + 0.8, sampleBasinElevation(cx, cz));
    return {
      id: `strata-${idx + 1}`,
      index: idx + 1,
      x: cx,
      y,
      z: cz,
      revealed: idx < 3,
      collected: false,
      hue: idx % 3 === 0 ? '#3de0d2' : idx % 3 === 1 ? '#f5b841' : '#ff7b54',
    };
  });

  // Procedural stylized biome flora (420 varied trees, boulders, reeds, hoodoos, salt & amethyst crystals).
  const flora = [];
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  let attempts = 0;
  while (flora.length < 420 && attempts < 1400) {
    attempts++;
    const x = (rand() * 2 - 1) * 1020;
    const z = (rand() * 2 - 1) * 1020;
    const y = sampleBasinElevation(x, z);
    if (y < WATER_LEVEL + 0.9) continue;
    // Keep roads clear so vehicles and views stay crisp.
    if (sampleRoadNetwork(x, z).factor > 0.34) continue;
    // Keep landmark aprons & outpost camp rings clear.
    let nearLandmark = false;
    for (let j = 0; j < landmarks.length; j++) {
      if (Math.hypot(x - landmarks[j].x, z - landmarks[j].z) < landmarks[j].radius + 32) {
        nearLandmark = true;
        break;
      }
    }
    if (nearLandmark) continue;
    // Keep opening cover camera corridor clear.
    if (Math.hypot(x - 12, z - 395) < 62) continue;

    const biome = classifyBiomeStratum(x, z, y);
    if (biome.id === 'cobalt' && rand() < 0.42) continue;
    flora.push({
      x,
      y,
      z,
      biomeId: biome.id,
      scale: 0.78 + rand() * 0.68,
      variant: Math.floor(rand() * 3),
    });
  }

  // Roadside surveyor pennant stakes to frame leading lines into the horizon.
  const pennants = [];
  for (let s = 0; s < ROAD_SEGMENTS.length; s++) {
    const pts = ROAD_SEGMENTS[s].points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      const steps = Math.max(1, Math.floor(len / 88));
      const nx = -dz / (len || 1);
      const nz = dx / (len || 1);
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        const side = (k + s) % 2 === 0 ? 1 : -1;
        const px = ax + dx * t + nx * 11.5 * side;
        const pz = az + dz * t + nz * 11.5 * side;
        const py = Math.max(WATER_LEVEL + 0.5, sampleBasinElevation(px, pz));
        pennants.push({ x: px, y: py, z: pz, side, color: s % 2 === 0 ? '#f08a24' : '#3de0d2' });
      }
    }
  }

  return { landmarks, caches, flora, pennants };
}

export function findLandmarkById(landmarks, id) {
  return landmarks.find((l) => l.id === id) ?? landmarks[0];
}
