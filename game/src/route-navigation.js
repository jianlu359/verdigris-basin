// Multi-mode route planner (Road Route, Tailwind Mirror Line, Custom Atlas Pins).
// Generates smooth terrain-hugging 3D waypoints for leading lines & elevation profiles.

import { sampleBasinElevation, WATER_LEVEL } from './terrain-strata.js';
import { sampleWindVector } from './wind-and-acoustics.js';

export function buildRoutePoints(startX, startZ, targetX, targetZ, mode = 'road', customPins = []) {
  const control = [{ x: startX, z: startZ }];

  if (customPins.length > 0) {
    for (let i = 0; i < customPins.length; i++) {
      control.push({ x: customPins[i].x, z: customPins[i].z, label: customPins[i].label ?? `Pin ${i + 1}` });
    }
  } else if (mode === 'road') {
    // Graceful scenic bend connecting via the main basin causeway/highways.
    const mx = (startX + targetX) * 0.5;
    const mz = (startZ + targetZ) * 0.5;
    const dist = Math.hypot(targetX - startX, targetZ - startZ);
    if (dist > 260) {
      // Pull slightly toward central Cobalt Causeway or western canyon sweep.
      const curveX = mx + (targetX < -100 ? -95 : targetX > 150 ? 90 : -28);
      const curveZ = mz + (targetZ < 0 ? 45 : -25);
      control.push({ x: curveX, z: curveZ });
    }
    control.push({ x: targetX, z: targetZ });
  } else {
    // Tailwind line bows gently to ride the basin's prevailing wind stream.
    const mx = (startX + targetX) * 0.5;
    const mz = (startZ + targetZ) * 0.5;
    const wind = sampleWindVector(mx, mz, 0);
    control.push({ x: mx + wind.vx * 3.8, z: mz + wind.vz * 3.8 });
    control.push({ x: targetX, z: targetZ });
  }

  // Subdivide into dense smooth terrain-hugging ribbon points.
  const sampled = [];
  let totalDist = 0;
  let elevGain = 0;
  let prevY = Math.max(WATER_LEVEL + 0.5, sampleBasinElevation(control[0].x, control[0].z));

  for (let i = 0; i < control.length - 1; i++) {
    const a = control[i];
    const b = control[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(6, Math.ceil(segLen / 34));
    for (let k = i === 0 ? 0 : 1; k <= steps; k++) {
      const t = k / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const y = Math.max(WATER_LEVEL + 0.65, sampleBasinElevation(x, z));
      if (sampled.length > 0) {
        const last = sampled[sampled.length - 1];
        totalDist += Math.hypot(x - last.x, z - last.z);
        if (y > prevY) elevGain += y - prevY;
      }
      prevY = y;
      const wind = sampleWindVector(x, z, 0);
      sampled.push({ x, y, z, dist: totalDist, windSpeed: wind.speed });
    }
  }

  return {
    mode,
    control,
    points: sampled,
    totalDist,
    elevGain,
    etaSeconds: Math.round(totalDist / (mode === 'tailwind' ? 42 : 34)),
  };
}
