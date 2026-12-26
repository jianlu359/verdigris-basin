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
  const startX = 12;
  const startZ = 382;
  const startY = sampleBasinElevation(startX, startZ);

  const rigX = 28;
  const rigZ = 368;
  const rigY = sampleBasinElevation(rigX, rigZ);

  // Initialize multi-segment flowing saffron scarf trailing behind Lin.
  const scarf = [];
  for (let i = 0; i < 8; i++) {
    scarf.push({ x: startX + i * 0.7, y: startY + 2.8, z: startZ + i * 0.3 });
  }

  const rig = {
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
  };
  syncRigPoseToTerrain(rig, null);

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
    rig,
    particles: [],
    upgrades: {},
    galeBoostTimer: 0,
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function rigGroundY(wx, wz) {
  return Math.max(WATER_LEVEL + 0.15, sampleBasinElevation(wx, wz));
}

function rigBasis(yaw, pitch, roll) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const f0x = sy;
  const f0z = cy;
  const r0x = cy;
  const r0z = -sy;
  const fx = f0x * cp;
  const fy = sp;
  const fz = f0z * cp;
  const u1x = -f0x * sp;
  const u1y = cp;
  const u1z = -f0z * sp;
  const rx = r0x * cr + u1x * sr;
  const ry = u1y * sr;
  const rz = r0z * cr + u1z * sr;
  const ux = u1x * cr - r0x * sr;
  const uy = u1y * cr;
  const uz = u1z * cr - r0z * sr;
  return { rx, ry, rz, ux, uy, uz, fx, fy, fz };
}

// Fits the rig's height, pitch, and roll directly to the 4 wheel ground-contact elevations,
// matching perspective-renderer's makeBasis sign convention so the downhill side always stays planted.
export function syncRigPoseToTerrain(rig, dt = null, steerTilt = 0) {
  const fwdX = Math.sin(rig.heading);
  const fwdZ = Math.cos(rig.heading);
  const rightX = Math.cos(rig.heading);
  const rightZ = -Math.sin(rig.heading);
  const wxOff = 2.85;
  const wzOff = 3.12;

  const hFL = rigGroundY(rig.x - rightX * wxOff + fwdX * wzOff, rig.z - rightZ * wxOff + fwdZ * wzOff);
  const hFR = rigGroundY(rig.x + rightX * wxOff + fwdX * wzOff, rig.z + rightZ * wxOff + fwdZ * wzOff);
  const hRL = rigGroundY(rig.x - rightX * wxOff - fwdX * wzOff, rig.z - rightZ * wxOff - fwdZ * wzOff);
  const hRR = rigGroundY(rig.x + rightX * wxOff - fwdX * wzOff, rig.z + rightZ * wxOff - fwdZ * wzOff);

  const hFront = (hFL + hFR) * 0.5;
  const hRear = (hRL + hRR) * 0.5;
  const hRight = (hFR + hRR) * 0.5;
  const hLeft = (hFL + hRL) * 0.5;

  const targetPitch = clamp(Math.atan2(hFront - hRear, wzOff * 2), -0.52, 0.52);
  const targetRoll = clamp(Math.atan2(hRight - hLeft, wxOff * 2) + steerTilt, -0.52, 0.52);

  const avgWheelY = (hFL + hFR + hRL + hRR) * 0.25;
  const centerY = rigGroundY(rig.x, rig.z);
  const targetY = Math.max(avgWheelY, avgWheelY * 0.7 + centerY * 0.3);

  if (dt === null) {
    rig.y = targetY;
    rig.pitch = targetPitch;
    rig.roll = targetRoll;
  } else {
    const k = Math.min(1, dt * 12);
    rig.y += (targetY - rig.y) * k;
    rig.pitch += (targetPitch - rig.pitch) * k;
    rig.roll += (targetRoll - rig.roll) * k;
  }
}

function pushOutCircle(body, bodyR, cx, cz, obsR) {
  const dx = body.x - cx;
  const dz = body.z - cz;
  const minR = bodyR + obsR;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minR * minR) return;
  const d = Math.sqrt(dSq);
  if (d < 0.001) {
    body.x = cx + minR;
  } else {
    const s = minR / d;
    body.x = cx + dx * s;
    body.z = cz + dz * s;
  }
}

function resolveWorldCollisions(body, bodyR, obstacles) {
  if (!obstacles) return;
  if (obstacles.landmarks) {
    for (let i = 0; i < obstacles.landmarks.length; i++) {
      const lm = obstacles.landmarks[i];
      if (lm.kind === 'arch') {
        // Leave the central archway passage open between the twin piers!
        pushOutCircle(body, bodyR, lm.x - 36, lm.z, 16);
        pushOutCircle(body, bodyR, lm.x + 36, lm.z, 16);
      } else if (lm.kind === 'bridge') {
        // Leave the central bridge span clear between suspension pylons!
        pushOutCircle(body, bodyR, lm.x - 42, lm.z, 8);
        pushOutCircle(body, bodyR, lm.x + 42, lm.z, 8);
      } else if (lm.kind === 'spire') {
        pushOutCircle(body, bodyR, lm.x, lm.z, 26);
      } else if (lm.kind === 'organ') {
        pushOutCircle(body, bodyR, lm.x, lm.z, 24);
      } else if (lm.kind === 'sundial') {
        pushOutCircle(body, bodyR, lm.x, lm.z, 25);
      } else if (lm.kind === 'kilns') {
        pushOutCircle(body, bodyR, lm.x, lm.z, 24);
      } else if (lm.kind === 'depot') {
        pushOutCircle(body, bodyR, lm.x, lm.z, 15);
      } else {
        pushOutCircle(body, bodyR, lm.x, lm.z, 14);
      }
    }
  }
  if (obstacles.camps) {
    for (let i = 0; i < obstacles.camps.length; i++) {
      const cp = obstacles.camps[i];
      pushOutCircle(body, bodyR, cp.tentX, cp.tentZ, 6.2);
      pushOutCircle(body, bodyR, cp.fireX, cp.fireZ, 2.4);
      pushOutCircle(body, bodyR, cp.keeperX, cp.keeperZ, 1.3);
    }
  }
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
  // Dismount cleanly to the left side of the rig, well outside its collision envelope.
  const sideX = Math.cos(rig.heading);
  const sideZ = -Math.sin(rig.heading);
  player.x = clamp(rig.x - sideX * 7.2, -WORLD_HALF + 40, WORLD_HALF - 40);
  player.z = clamp(rig.z - sideZ * 7.2, -WORLD_HALF + 40, WORLD_HALF - 40);
  player.y = Math.max(WATER_LEVEL + 0.1, sampleBasinElevation(player.x, player.z));
  player.heading = rig.heading;
  player.vx = 0;
  player.vz = 0;
  player.vy = 0;
  actors.mode = 'foot';
  return { changed: true, mode: 'foot', message: 'Dismounted on foot · Rig stays parked here' };
}

export function updateActors(actors, input, dt, time, cameraYaw, obstacles = null) {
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
    const sprintMul = actors.upgrades?.sprint ? 1.25 : 1;
    const gateMul = (actors.galeBoostTimer ?? 0) > 0 ? 1.38 : 1;
    const maxSpeed = (input.sprint ? 26 : 16.5) * sprintMul * gateMul;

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
    // Physical collision against parked Wind-Sail Rig, landmark plinths, and camp tents.
    pushOutCircle(player, 1.4, rig.x, rig.z, 4.9);
    resolveWorldCollisions(player, 1.4, obstacles);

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

    // Gentle wind ripple on parked rig sail & keep parked rig seated flush on slopes.
    rig.sailTrim = 0.68 + Math.sin(time * 2.1) * 0.12;
    syncRigPoseToTerrain(rig, dt, 0);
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
    const gateMul = (actors.galeBoostTimer ?? 0) > 0 ? 1.42 : 1;
    const sailBoost = (input.sprint ? (1.28 + rig.tailwindFactor * 0.52) * rig.turboBoost : 1) * gateMul;
    const maxSpeed = 48 * surfaceSpeedMul * sailBoost;

    let accel = 0;
    if (moveForward > 0) accel = 44 * sailBoost;
    else if (moveForward < 0) accel = -28;
    else if (input.sprint && rig.tailwindFactor > 0.15) accel = 22 * rig.tailwindFactor * rig.turboBoost;
    else if ((actors.galeBoostTimer ?? 0) > 0) accel = 28;

    rig.speed += accel * dt;
    rig.speed *= Math.pow(road.factor > 0.35 ? 0.32 : 0.26, dt);
    rig.speed = clamp(rig.speed, -18, maxSpeed);

    const oldX = rig.x;
    const oldZ = rig.z;
    rig.vx = fwdX * rig.speed;
    rig.vz = fwdZ * rig.speed;
    rig.x = clamp(rig.x + rig.vx * dt, -WORLD_HALF + 35, WORLD_HALF - 35);
    rig.z = clamp(rig.z + rig.vz * dt, -WORLD_HALF + 35, WORLD_HALF - 35);
    resolveWorldCollisions(rig, 4.4, obstacles);

    const normal = computeTerrainNormal(rig.x, rig.z, 6);
    const rightX = Math.cos(rig.heading);
    const rightZ = -Math.sin(rig.heading);
    const steerTilt = -rig.steer * 0.05 * Math.min(1, Math.abs(rig.speed) / 35);
    syncRigPoseToTerrain(rig, dt, steerTilt);
    rig.wheelPhase += rig.speed * dt * 0.55;

    const moved = Math.hypot(rig.x - oldX, rig.z - oldZ);
    rig.distanceRig += moved;

    // Fragile core stability calculation (smooth roads & mirror flats preserve cargo).
    if (rig.carryingCore && Math.abs(rig.speed) > 12) {
      const roughness = road.factor > 0.35 ? 0.04 : onWater ? 0.05 : biome.roughness;
      const damper = actors.upgrades?.dampers ? 0.3 : actors.upgrades?.shield ? 0.5 : 1;
      const jostle = (roughness * (1 - normal.y) * 140 + (roughness > 0.45 ? 1.8 : 0)) * (Math.abs(rig.speed) / 36) * damper;
      rig.cargoStability = clamp(rig.cargoStability - jostle * dt, 0, 100);
    }

    // Keep player seated cleanly in the tilted mid-cockpit (localY = 2.02, localZ = -0.88).
    const b = rigBasis(rig.heading, rig.pitch, rig.roll);
    player.x = rig.x + b.ux * 2.02 + b.fx * -0.88;
    player.y = rig.y + b.uy * 2.02 + b.fy * -0.88;
    player.z = rig.z + b.uz * 2.02 + b.fz * -0.88;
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

  // Simulate physics scarf segments trailing from Surveyor Lin's neck/shoulders.
  const wind = sampleWindVector(player.x, player.z, time);
  let anchorX;
  let anchorY;
  let anchorZ;
  if (actors.mode === 'rig') {
    const b = rigBasis(rig.heading, rig.pitch, rig.roll);
    anchorX = rig.x + b.ux * 4.18 + b.fx * -1.24;
    anchorY = rig.y + b.uy * 4.18 + b.fy * -1.24;
    anchorZ = rig.z + b.uz * 4.18 + b.fz * -1.24;
  } else {
    const fdx = Math.sin(player.heading);
    const fdz = Math.cos(player.heading);
    anchorX = player.x - fdx * 0.25;
    anchorY = player.y + 3.62;
    anchorZ = player.z - fdz * 0.25;
  }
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
