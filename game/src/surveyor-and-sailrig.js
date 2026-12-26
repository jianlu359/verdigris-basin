// Articulated on-foot Surveyor Lin (with physics saffron wind-scarf) and the
// mountable Wind-Sail Rig (which stays parked in the world when dismounted).

import {
  sampleBasinElevation,
  computeTerrainNormal,
  sampleRoadNetwork,
  classifyBiomeStratum,
  WATER_LEVEL,
  WORLD_HALF,
} from './terrain-strata.js';
import { sampleWindVector } from './wind-and-acoustics.js';

export function createActors() {
  const startX = 16;
  const startZ = 446;
  const startY = sampleBasinElevation(startX, startZ);

  const rigX = 28;
  const rigZ = 432;
  const rigY = sampleBasinElevation(rigX, rigZ);

  // Initialize multi-segment flowing saffron scarf trailing behind Lin.
  const scarf = [];
  for (let i = 0; i < 8; i++) {
    scarf.push({ x: startX + i * 0.7, y: startY + 2.8, z: startZ + i * 0.3 });
  }

  return {
    mode: 'foot', // 'foot' | 'rig'
    player: {
      x: startX,
      y: startY,
      z: startZ,
      vx: 0,
      vy: 0,
      vz: 0,
      heading: Math.PI, // Facing north toward Cobalt Mirror Flats & Harp Spire
      speed: 0,
      grounded: true,
      stridePhase: 0,
      scarf,
      echoCooldown: 0,
      distanceFoot: 0,
    },
    rig: {
      x: rigX,
      y: rigY,
      z: rigZ,
      vx: 0,
      vz: 0,
      heading: Math.PI - 0.14,
      speed: 0,
      steer: 0,
      sailTrim: 0.78, // Visual billowing sail even when parked
      sailDeployed: true,
      tailwindFactor: 0,
      pitch: 0,
      roll: 0,
      wheelPhase: 0,
      cargoStability: 100,
      carryingCore: false,
      distanceRig: 0,
      turboBoost: 1,
    },
    particles: [],
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function toggleRigMount(actors) {
  const { player, rig } = actors;
  if (actors.mode === 'foot') {
    const dist = Math.hypot(player.x - rig.x, player.z - rig.z);
    if (dist <= 26) {
      actors.mode = 'rig';
      rig.sailDeployed = true;
      return { changed: true, mode: 'rig', message: 'Boarded Wind-Sail Rig · Hold Shift to catch tailwinds' };
    }
    return { changed: false, mode: 'foot', message: 'Move closer to your Wind-Sail Rig to board [E]' };
  }
  // Dismount slightly to the left side of the rig so both stay visible side by side.
  const sideX = Math.cos(rig.heading);
  const sideZ = -Math.sin(rig.heading);
  player.x = clamp(rig.x - sideX * 6.5, -WORLD_HALF + 40, WORLD_HALF - 40);
  player.z = clamp(rig.z - sideZ * 6.5, -WORLD_HALF + 40, WORLD_HALF - 40);
  player.y = Math.max(WATER_LEVEL + 0.1, sampleBasinElevation(player.x, player.z));
  player.heading = rig.heading;
  player.vx = 0;
  player.vz = 0;
  player.vy = 0;
  actors.mode = 'foot';
  return { changed: true, mode: 'foot', message: 'Dismounted on foot · Rig stays parked here' };
}

export function updateActors(actors, input, dt, time, cameraYaw) {
  const { player, rig, particles } = actors;
  const moveForward = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const moveStrafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  if (player.echoCooldown > 0) {
    player.echoCooldown = Math.max(0, player.echoCooldown - dt);
  }

  if (actors.mode === 'foot') {
    const fx = Math.sin(cameraYaw);
    const fz = Math.cos(cameraYaw);
    const rx = Math.cos(cameraYaw);
    const rz = -Math.sin(cameraYaw);
    let desiredX = fx * moveForward + rx * moveStrafe;
    let desiredZ = fz * moveForward + rz * moveStrafe;
    const dLen = Math.hypot(desiredX, desiredZ);
    const maxSpeed = input.sprint ? 26 : 16.5;

    if (dLen > 0.01) {
      desiredX = (desiredX / dLen) * maxSpeed;
      desiredZ = (desiredZ / dLen) * maxSpeed;
      const targetHeading = Math.atan2(desiredX, desiredZ);
      let diff = targetHeading - player.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.heading += diff * Math.min(1, dt * 11);
    }

    const accel = player.grounded ? 10 : 4;
    player.vx += (desiredX - player.vx) * Math.min(1, dt * accel);
    player.vz += (desiredZ - player.vz) * Math.min(1, dt * accel);

    const oldX = player.x;
    const oldZ = player.z;
    player.x = clamp(player.x + player.vx * dt, -WORLD_HALF + 35, WORLD_HALF - 35);
    player.z = clamp(player.z + player.vz * dt, -WORLD_HALF + 35, WORLD_HALF - 35);

    const groundY = Math.max(WATER_LEVEL - 0.15, sampleBasinElevation(player.x, player.z));
    if (input.jump && player.grounded) {
      player.vy = 18;
      player.grounded = false;
    }
    player.vy -= 44 * dt;
    player.y += player.vy * dt;
    if (player.y <= groundY) {
      player.y = groundY;
      player.vy = 0;
      player.grounded = true;
    }

    player.speed = Math.hypot(player.vx, player.vz);
    const stepped = Math.hypot(player.x - oldX, player.z - oldZ);
    player.distanceFoot += stepped;
    if (player.speed > 1.2 && player.grounded) {
      player.stridePhase += dt * (player.speed * 0.65);
      if (Math.random() < dt * 7) {
        const isWater = sampleBasinElevation(player.x, player.z) < WATER_LEVEL;
        particles.push({
          x: player.x,
          y: player.y + 0.35,
          z: player.z,
          vx: -player.vx * 0.25 + (Math.random() - 0.5) * 4,
          vy: 2 + Math.random() * 2.5,
          vz: -player.vz * 0.25 + (Math.random() - 0.5) * 4,
          life: 0.55,
          maxLife: 0.55,
          size: isWater ? 2.8 : 2.1,
          color: isWater ? '#dff5ff' : '#efe3c2',
        });
      }
    }

    // Gentle wind ripple on parked rig sail.
    rig.sailTrim = 0.68 + Math.sin(time * 2.1) * 0.12;
  } else {
    // Wind-Sail Rig driving physics.
    const steerInput = moveStrafe;
    rig.steer += (steerInput - rig.steer) * Math.min(1, dt * 8);
    const turnRate = 1.65 * (0.45 + Math.min(1, Math.abs(rig.speed) / 28) * 0.75);
    if (Math.abs(moveStrafe) > 0.01) {
      const dirSign = rig.speed < -2 ? -1 : 1;
      rig.heading += steerInput * turnRate * dirSign * dt;
    }

    const fwdX = Math.sin(rig.heading);
    const fwdZ = Math.cos(rig.heading);
    const wind = sampleWindVector(rig.x, rig.z, time);
    const wLen = Math.hypot(wind.vx, wind.vz) || 1;
    const align = (fwdX * wind.vx + fwdZ * wind.vz) / wLen;
    rig.tailwindFactor = Math.max(0, align);
    rig.sailDeployed = input.sprint || moveForward > 0;
    const targetTrim = rig.sailDeployed ? 0.55 + rig.tailwindFactor * 0.45 : 0.25;
    rig.sailTrim += (targetTrim - rig.sailTrim) * Math.min(1, dt * 4);

    const road = sampleRoadNetwork(rig.x, rig.z);
    const biome = classifyBiomeStratum(rig.x, rig.z);
    const onWater = sampleBasinElevation(rig.x, rig.z) < WATER_LEVEL;
    const surfaceSpeedMul = road.factor > 0.35 ? 1.18 : onWater ? 1.16 : 0.96;
    const sailBoost = input.sprint ? (1.28 + rig.tailwindFactor * 0.52) * rig.turboBoost : 1;
    const maxSpeed = 48 * surfaceSpeedMul * sailBoost;

    let accel = 0;
    if (moveForward > 0) accel = 44 * sailBoost;
    else if (moveForward < 0) accel = -28;
    else if (input.sprint && rig.tailwindFactor > 0.15) accel = 22 * rig.tailwindFactor * rig.turboBoost;

    rig.speed += accel * dt;
    rig.speed *= Math.pow(road.factor > 0.35 ? 0.32 : 0.26, dt);
    rig.speed = clamp(rig.speed, -18, maxSpeed);

    const oldX = rig.x;
    const oldZ = rig.z;
    rig.vx = fwdX * rig.speed;
    rig.vz = fwdZ * rig.speed;
    rig.x = clamp(rig.x + rig.vx * dt, -WORLD_HALF + 35, WORLD_HALF - 35);
    rig.z = clamp(rig.z + rig.vz * dt, -WORLD_HALF + 35, WORLD_HALF - 35);

    const rawY = sampleBasinElevation(rig.x, rig.z);
    rig.y = Math.max(WATER_LEVEL + 0.15, rawY);
    const normal = computeTerrainNormal(rig.x, rig.z, 6);
    const rightX = Math.cos(rig.heading);
    const rightZ = -Math.sin(rig.heading);
    const targetPitch = -(normal.x * fwdX + normal.z * fwdZ) * 0.7;
    const targetRoll = (normal.x * rightX + normal.z * rightZ) * 0.75 + rig.steer * 0.08 * Math.min(1, Math.abs(rig.speed) / 35);
    rig.pitch += (targetPitch - rig.pitch) * Math.min(1, dt * 8);
    rig.roll += (targetRoll - rig.roll) * Math.min(1, dt * 8);
    rig.wheelPhase += rig.speed * dt * 0.55;

    const moved = Math.hypot(rig.x - oldX, rig.z - oldZ);
    rig.distanceRig += moved;

    // Fragile core stability calculation (smooth roads & mirror flats preserve cargo).
    if (rig.carryingCore && Math.abs(rig.speed) > 12) {
      const roughness = road.factor > 0.35 ? 0.04 : onWater ? 0.05 : biome.roughness;
      const jostle = (roughness * (1 - normal.y) * 140 + (roughness > 0.45 ? 1.8 : 0)) * (Math.abs(rig.speed) / 36);
      rig.cargoStability = clamp(rig.cargoStability - jostle * dt, 0, 100);
    }

    // Keep player position seated inside the rig.
    player.x = rig.x;
    player.y = rig.y + 1.8;
    player.z = rig.z;
    player.heading = rig.heading;
    player.speed = Math.abs(rig.speed);

    // Emit wheel dust or cobalt water spray ribbons.
    if (Math.abs(rig.speed) > 5 && Math.random() < dt * 28) {
      const side = Math.random() < 0.5 ? -1 : 1;
      particles.push({
        x: rig.x - fwdX * 4.2 + rightX * side * 2.5,
        y: rig.y + 0.55,
        z: rig.z - fwdZ * 4.2 + rightZ * side * 2.5,
        vx: -rig.vx * 0.16 + (Math.random() - 0.5) * 6,
        vy: 3 + Math.random() * 5.5,
        vz: -rig.vz * 0.16 + (Math.random() - 0.5) * 6,
        life: 0.85,
        maxLife: 0.85,
        size: onWater ? 4.4 : 3.6,
        color: onWater ? '#e6f7ff' : biome.id === 'cinnabar' ? '#f0a070' : '#f2e8cd',
      });
    }
  }

  // Simulate physics scarf segments trailing from Surveyor Lin's shoulders.
  const wind = sampleWindVector(player.x, player.z, time);
  const anchorX = player.x;
  const anchorY = player.y + (actors.mode === 'rig' ? 4.0 : 3.55);
  const anchorZ = player.z;
  const scarf = player.scarf;
  scarf[0].x = anchorX;
  scarf[0].y = anchorY;
  scarf[0].z = anchorZ;
  const segLen = 0.72;
  for (let i = 1; i < scarf.length; i++) {
    const prev = scarf[i - 1];
    const curr = scarf[i];
    curr.x += (wind.vx * 0.36 + Math.sin(time * 7 + i * 0.9) * 3.2) * dt;
    curr.y += (Math.sin(time * 6.2 + i * 1.1) * 1.6 + 0.45) * dt;
    curr.z += (wind.vz * 0.36 + Math.cos(time * 6.4 + i * 0.8) * 2.8) * dt;
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    const dz = curr.z - prev.z;
    const d = Math.hypot(dx, dy, dz) || 0.001;
    curr.x = prev.x + (dx / d) * segLen;
    curr.y = prev.y + (dy / d) * segLen;
    curr.z = prev.z + (dz / d) * segLen;
  }

  // Update spray & dust particles.
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    pt.vy -= 8 * dt;
    pt.life -= dt;
    if (pt.life <= 0) particles.splice(i, 1);
  }
}
