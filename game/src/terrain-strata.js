// Seamless 2400m x 2400m heightfield, 5 chromatic biomes, and chalk road network.
// Shared 1:1 by the 3D perspective terrain renderer, physics, route planner, and topographic atlas.

export const WORLD_HALF = 1200;
export const WATER_LEVEL = 4.2;

export const BIOMES = {
  verdigris: {
    id: 'verdigris',
    name: 'Verdigris Terraces',
    top: '#3e997e',
    mid: '#2d7b67',
    slope: '#245e53',
    accent: '#7cd4b0',
    mapHex: '#43a084',
    roughness: 0.25,
  },
  cinnabar: {
    id: 'cinnabar',
    name: 'Cinnabar Canyon',
    top: '#dc6844',
    mid: '#bd4a31',
    slope: '#8d3326',
    accent: '#f5a96b',
    mapHex: '#d86643',
    roughness: 0.65,
  },
  cobalt: {
    id: 'cobalt',
    name: 'Cobalt Mirror Flats',
    top: '#d4c9a8',
    mid: '#9aaab2',
    slope: '#46586b',
    accent: '#56b4e8',
    mapHex: '#3f96cf',
    roughness: 0.08,
  },
  amber: {
    id: 'amber',
    name: 'Amber Birch Highland',
    top: '#e0a53c',
    mid: '#c4832a',
    slope: '#8b5820',
    accent: '#f7d674',
    mapHex: '#dea43b',
    roughness: 0.42,
  },
  amethyst: {
    id: 'amethyst',
    name: 'Amethyst Wind-Ridge',
    top: '#7e6aa8',
    mid: '#5e4c83',
    slope: '#423561',
    accent: '#ebe5f5',
    mapHex: '#7d69a6',
    roughness: 0.72,
  },
};

// Polyline chalk road & basalt causeway network connecting all major landmarks.
export const ROAD_SEGMENTS = [
  // Central Depot -> Cobalt Causeway -> Harp Spire approach
  { id: 'central-cobalt', width: 17, type: 'causeway', points: [[0, 420], [-20, 290], [-15, 160], [0, 30], [25, -110], [20, -240]] },
  // Depot -> West Cinnabar Canyon highway
  { id: 'depot-cinnabar', width: 16, type: 'chalk', points: [[0, 420], [-140, 390], [-280, 310], [-420, 220], [-520, 120], [-540, -10], [-460, -150]] },
  // Cinnabar Arch -> North Sky-Bridge -> Amethyst Harp Spire
  { id: 'cinnabar-spire', width: 15, type: 'chalk', points: [[-460, -150], [-360, -320], [-220, -450], [-80, -520], [40, -590], [20, -700]] },
  // Depot -> East Amber Birch Highland -> Sundial Observatory
  { id: 'depot-sundial', width: 16, type: 'chalk', points: [[0, 420], [160, 405], [320, 330], [470, 210], [560, 70], [590, -80]] },
  // Sundial -> Sky-Bridge East -> Harp Spire
  { id: 'sundial-spire', width: 15, type: 'chalk', points: [[590, -80], [520, -260], [370, -410], [200, -510], [40, -590]] },
  // Depot -> South Travertine Echo Kilns
  { id: 'depot-kilns', width: 15, type: 'chalk', points: [[0, 420], [-45, 560], [-85, 700], [-30, 820]] },
  // Cobalt Flats -> Saltglass Relay Outpost
  { id: 'cobalt-relay', width: 14, type: 'causeway', points: [[0, 30], [180, 75], [330, 170], [430, 350], [350, 520]] },
  // Relay -> Kilns scenic rim road
  { id: 'relay-kilns', width: 14, type: 'chalk', points: [[350, 520], [210, 680], [90, 780], [-30, 820]] },
  // Cinnabar West -> Cobalt West Causeway
  { id: 'cinnabar-cobalt', width: 15, type: 'causeway', points: [[-420, 220], [-280, 110], [-140, 55], [0, 30]] },
];

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x, z, octaves = 3) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * (smoothNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.07;
    amp *= 0.48;
  }
  return value;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? clamp((wx * vx + wz * vz) / lenSq, 0, 1) : 0;
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return Math.hypot(dx, dz);
}

export function sampleRoadNetwork(x, z) {
  let bestDist = Infinity;
  let bestWidth = 15;
  let bestType = 'none';
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const seg = ROAD_SEGMENTS[i];
    const pts = seg.points;
    for (let j = 0; j < pts.length - 1; j++) {
      const d = distToSegment(x, z, pts[j][0], pts[j][1], pts[j + 1][0], pts[j + 1][1]);
      if (d < bestDist) {
        bestDist = d;
        bestWidth = seg.width;
        bestType = seg.type;
      }
    }
  }
  const factor = 1 - smoothstep(bestWidth * 0.45, bestWidth * 1.15, bestDist);
  return { dist: bestDist, width: bestWidth, type: bestType, factor };
}

function sampleRawElevation(x, z) {
  const n1 = fbm(x * 0.0018 + 3.1, z * 0.0018 - 1.7, 3);
  const n2 = fbm(x * 0.0052 - 5.4, z * 0.0052 + 2.9, 2);

  // Base basin bowl: low center lakebed, rising dramatic rim walls.
  const radial = Math.hypot(x * 0.92, (z + 40) * 0.95);
  const rim = smoothstep(680, 1180, radial) * 145;

  // Cobalt Mirror Flats depression near the heart of the basin.
  const lakeDist = Math.hypot(x * 0.95 - 10, (z + 10) * 1.18);
  const lakeMask = 1 - smoothstep(190, 390, lakeDist);

  // Verdigris terraced foothills (South / Depot ridge).
  const depotRidge = Math.exp(-((x - 0) ** 2 + (z - 420) ** 2) / (2 * 250 ** 2)) * 42;
  const kilnsMesa = Math.exp(-((x + 30) ** 2 + (z - 820) ** 2) / (2 * 240 ** 2)) * 68;

  // Cinnabar Canyon mesas (West).
  const cinnabarDist = Math.hypot(x + 540, z - 40);
  const cinnabarMask = 1 - smoothstep(160, 420, cinnabarDist);
  const mesaSteps = Math.floor(((n1 * 0.5 + 0.5) * 4.5 + 0.2)) * 13;
  const cinnabarH = cinnabarMask * (34 + mesaSteps);

  // Amber Birch Highland plateau (East).
  const amberDist = Math.hypot(x - 600, z + 30);
  const amberMask = 1 - smoothstep(170, 420, amberDist);
  const amberH = amberMask * (64 + n2 * 12);

  // Amethyst Wind-Ridge massif (North — home of the towering Harp Spire).
  const northRidge = smoothstep(-240, -760, z) * (1 - smoothstep(260, 740, Math.abs(x - 20)));
  const spirePlateau = Math.exp(-((x - 20) ** 2 + (z + 700) ** 2) / (2 * 145 ** 2)) * 44;
  const amethystH = northRidge * (112 + n1 * 28) + spirePlateau;

  // Saltglass flat shelf (Southeast).
  const relayShelf = Math.exp(-((x - 350) ** 2 + (z - 520) ** 2) / (2 * 170 ** 2)) * 16;

  // Combine terraces cleanly.
  let h = 24 + n1 * 22 + n2 * 6 + depotRidge + kilnsMesa + cinnabarH + amberH + amethystH + relayShelf + rim;

  // Sculpt subtle stepped contours on Verdigris slopes for graphic readability.
  if (lakeMask < 0.2 && amethystH < 40 && cinnabarMask < 0.3) {
    const step = 6.5;
    const terraced = Math.floor(h / step) * step + smoothstep(0.68, 1.0, (h % step) / step) * step;
    h = h * 0.55 + terraced * 0.45;
  }

  // Carve mirror flats basin floor just beneath water level.
  h = h * (1 - lakeMask) + (WATER_LEVEL - 1.4 + n2 * 0.35) * lakeMask;

  // Smooth the foreground cover vista ridge around (10, 445) so both rig & character sit cleanly.
  const vistaDist = Math.hypot(x - 20, z - 445);
  if (vistaDist < 85) {
    const t = 1 - smoothstep(18, 85, vistaDist);
    h = h * (1 - t) + 54.5 * t;
  }

  // Flatten landmark pads so megastructures seat firmly with zero floating corners.
  const pads = [
    { x: 0, z: 420, r: 42, y: 54 },      // Brass Vane Depot
    { x: 20, z: -700, r: 58, y: 158 },   // Aeolian Harp Spire
    { x: -460, z: -150, r: 50, y: 56 },  // Cinnabar Great Arch
    { x: -40, z: -20, r: 36, y: 5.5 },   // Cobalt Organ Monoliths island
    { x: 590, z: -80, r: 52, y: 82 },    // Great Sundial Observatory
    { x: -30, z: 820, r: 46, y: 76 },    // Travertine Echo Kilns
    { x: 350, z: 520, r: 38, y: 14 },    // Saltglass Relay Outpost
  ];
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r * 1.9) {
      const t = 1 - smoothstep(p.r * 0.65, p.r * 1.9, d);
      h = h * (1 - t) + p.y * t;
    }
  }

  return h;
}

export function sampleBasinElevation(x, z) {
  const h = sampleRawElevation(x, z);
  const road = sampleRoadNetwork(x, z);
  if (road.type === 'causeway' && road.factor > 0.05) {
    const causewayY = Math.max(h, WATER_LEVEL + 2.4);
    return h * (1 - road.factor) + causewayY * road.factor;
  }
  return h;
}

export function isOnWater(x, z) {
  const h = sampleBasinElevation(x, z);
  return h < WATER_LEVEL - 0.12;
}

export function computeTerrainNormal(x, z, span = 4) {
  const hl = sampleBasinElevation(x - span, z);
  const hr = sampleBasinElevation(x + span, z);
  const hd = sampleBasinElevation(x, z - span);
  const hu = sampleBasinElevation(x, z + span);
  const nx = hl - hr;
  const ny = span * 2;
  const nz = hd - hu;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

export function classifyBiomeStratum(x, z, y = sampleBasinElevation(x, z)) {
  // Organic domain-warped coordinates so biomes blend in natural geological arcs.
  const wx = x + fbm(x * 0.0022 + 7.3, z * 0.0022 - 4.1, 2) * 185;
  const wz = z + fbm(x * 0.0022 - 2.9, z * 0.0022 + 6.4, 2) * 185;

  const lakeDist = Math.hypot(wx * 0.92 - 10, (wz + 10) * 1.15);
  if (y < WATER_LEVEL + 2.4 || (lakeDist < 235 && y < 14)) {
    return BIOMES.cobalt;
  }

  // Smooth radial geological regions anchored around each major biome massif.
  const northWeight = Math.exp(-((wx - 20) ** 2 / (2 * 440 ** 2) + (wz + 720) ** 2 / (2 * 330 ** 2))) + (wz < -420 ? 0.32 : 0);
  const westWeight = Math.exp(-((wx + 560) ** 2 / (2 * 360 ** 2) + (wz + 10) ** 2 / (2 * 390 ** 2)));
  const eastWeight = Math.exp(-((wx - 610) ** 2 / (2 * 360 ** 2) + (wz + 10) ** 2 / (2 * 390 ** 2)));
  const southWeight = 0.48;

  if (northWeight > westWeight && northWeight > eastWeight && northWeight > southWeight && y > 48) {
    return BIOMES.amethyst;
  }
  if (westWeight > eastWeight && westWeight > southWeight) {
    return BIOMES.cinnabar;
  }
  if (eastWeight > southWeight) {
    return BIOMES.amber;
  }
  return BIOMES.verdigris;
}

export function getWorldBiomeColor(x, z, y, normalY, road) {
  if (y < WATER_LEVEL - 0.08) {
    return '#2e88c7';
  }
  if (road && road.factor > 0.36) {
    if (road.type === 'causeway') {
      // Warm quarried basalt-sandstone causeway with sunlit stone kerb edge.
      return road.factor < 0.56 ? '#d9cbb0' : '#637382';
    }
    // Sunlit ivory-ochre chalk highway with subtle shoulder trim.
    return road.factor < 0.52 ? '#d8c298' : '#f2e5c2';
  }
  const biome = classifyBiomeStratum(x, z, y);
  if (biome.id === 'amethyst' && y > 134) {
    return '#ebe6f4';
  }
  // Subtle elevation strata bands for geological readability.
  const band = Math.sin(y * 0.14) * 0.5 + 0.5;
  if (normalY < 0.72) {
    return biome.slope;
  }
  if (normalY < 0.87 || band < 0.32) {
    return biome.mid;
  }
  return biome.top;
}
