// Regional wind-current vector field, flowing 3D wind-stream ribbons,
// expanding Acoustic Echo Ping rings, and sky-piercing monument resonance beams.

import { sampleBasinElevation, WATER_LEVEL } from './terrain-strata.js';

export function sampleWindVector(x, z, time = 0) {
  // Primary warm trade wind flows generally northward toward the Harp Spire,
  // curving around Cinnabar Canyon and accelerating across Cobalt Mirror Flats.
  const swirl = Math.sin(z * 0.0028 + time * 0.25) * 0.35 + Math.cos(x * 0.0031 - time * 0.18) * 0.28;
  const lakeBoost = Math.exp(-((x - 10) ** 2 + (z + 10) ** 2) / (2 * 260 ** 2)) * 9.5;
  const ridgeBoost = Math.exp(-((x - 20) ** 2 + (z + 560) ** 2) / (2 * 220 ** 2)) * 12;
  const dirX = Math.sin(swirl + 0.18);
  const dirZ = -Math.cos(swirl * 0.65);
  const len = Math.hypot(dirX, dirZ) || 1;
  const speed = 11.5 + lakeBoost + ridgeBoost + Math.sin(time * 0.7 + x * 0.005) * 2.2;
  return {
    vx: (dirX / len) * speed,
    vz: (dirZ / len) * speed,
    speed,
    angle: Math.atan2(dirX / len, dirZ / len),
  };
}

export function createWindRibbons(count = 44) {
  const ribbons = [];
  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    ribbons.push({
      x: (rand() * 2 - 1) * 900,
      z: (rand() * 2 - 1) * 900,
      alt: 10 + rand() * 38,
      length: 55 + rand() * 65,
      phase: rand() * Math.PI * 2,
      life: rand(),
    });
  }
  return ribbons;
}

export function updateWindRibbons(ribbons, dt, time, focusX, focusZ) {
  for (let i = 0; i < ribbons.length; i++) {
    const r = ribbons[i];
    const wind = sampleWindVector(r.x, r.z, time);
    r.x += wind.vx * dt * 2.2;
    r.z += wind.vz * dt * 2.2;
    r.life += dt * 0.22;
    if (r.life > 1 || Math.hypot(r.x - focusX, r.z - focusZ) > 780) {
      r.life = 0;
      const angle = (i * 2.39996 + time * 0.3) % (Math.PI * 2);
      const dist = 40 + ((i * 73) % 480);
      r.x = focusX + Math.cos(angle) * dist;
      r.z = focusZ + Math.sin(angle) * dist;
    }
  }
}

export function createEchoPing(x, z, maxRadius = 210, color = '#3de0d2') {
  return {
    x,
    z,
    y: Math.max(WATER_LEVEL + 0.6, sampleBasinElevation(x, z)),
    radius: 4,
    maxRadius,
    speed: 145,
    alpha: 1,
    color,
    triggeredIds: new Set(),
  };
}

export function updateEchoPings(pings, dt, landmarks, caches, onEvent) {
  for (let i = pings.length - 1; i >= 0; i--) {
    const p = pings[i];
    p.radius += p.speed * dt;
    p.alpha = Math.max(0, 1 - p.radius / p.maxRadius);

    // Reveal nearby strata caches.
    for (let j = 0; j < caches.length; j++) {
      const c = caches[j];
      if (!c.collected && !c.revealed) {
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (Math.abs(d - p.radius) < 18 || d < p.radius) {
          c.revealed = true;
          if (onEvent) onEvent('cache-revealed', c);
        }
      }
    }

    // Harmonize monuments touched by the wave ring.
    for (let j = 0; j < landmarks.length; j++) {
      const lm = landmarks[j];
      if (p.triggeredIds.has(lm.id)) continue;
      const d = Math.hypot(lm.x - p.x, lm.z - p.z);
      if (d <= p.radius && d < 185) {
        p.triggeredIds.add(lm.id);
        lm.discovered = true;
        lm.resonancePulse = 1;
        if (!lm.resonated) {
          lm.resonated = true;
          if (onEvent) onEvent('landmark-resonated', lm);
        } else {
          if (onEvent) onEvent('landmark-chime', lm);
        }
      }
    }

    if (p.radius >= p.maxRadius) {
      pings.splice(i, 1);
    }
  }

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    if (lm.resonancePulse > 0) {
      lm.resonancePulse = Math.max(0, lm.resonancePulse - dt * 0.42);
    }
  }
}
