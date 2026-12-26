// Pure-Canvas 2D real-time 3D perspective engine (Round 3):
// - Watertight concentric nested terrain grid rings (16m / 32m / 64m snapped to 64m)
//   with midpoint edge-stitching (ZERO T-junction cracks, ZERO overlapping LOD bands)
// - Single unified painter's occlusion queue sorting ALL terrain quads (by MAX corner
//   3D Euclidean distance), route/echo segments, flora, camps, rigs, landmarks & actors
//   together — looking uphill cleanly occludes terrain and objects behind slopes!
// - Terrain ray-occlusion check suppresses floating badges & prompts behind hills
// - True oriented 3D boxes & wheel drums (`drawOrientedBox3D`) for non-clipping Wind-Sail Rig
//   with separated forward mast deck, open mid cockpit, seated Lin, and aft cargo rack
// - Articulated 3D character renderer for Surveyor Lin & NPC Keepers + 4-face gable tents
//   + stone-ring campfires + 15 rich handcrafted biome flora types (3 per biome).

import {
  sampleBasinElevation,
  sampleRoadNetwork,
  classifyBiomeStratum,
  getWorldBiomeColor,
  WATER_LEVEL,
  WORLD_HALF,
} from './terrain-strata.js';
import { sampleWindVector } from './wind-and-acoustics.js';
import { SKY_PALETTES } from './world-activities.js';
import { getLandmarkText } from './localization.js';

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blendHex(hexA, rgbB, t) {
  const a = hexToRgb(hexA);
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  const r = Math.round(a[0] + (rgbB[0] - a[0]) * k);
  const g = Math.round(a[1] + (rgbB[1] - a[1]) * k);
  const b = Math.round(a[2] + (rgbB[2] - a[2]) * k);
  return `rgb(${r},${g},${b})`;
}

function shadeHex(hex, factor, hazeRgb, hazeT = 0) {
  const [r0, g0, b0] = hexToRgb(hex);
  const r1 = Math.min(255, Math.max(0, r0 * factor));
  const g1 = Math.min(255, Math.max(0, g0 * factor));
  const b1 = Math.min(255, Math.max(0, b0 * factor));
  const k = hazeT < 0 ? 0 : hazeT > 1 ? 1 : hazeT;
  const r = Math.round(r1 + (hazeRgb[0] - r1) * k);
  const g = Math.round(g1 + (hazeRgb[1] - g1) * k);
  const b = Math.round(b1 + (hazeRgb[2] - b1) * k);
  return `rgb(${r},${g},${b})`;
}

function hashCell(ix, iz) {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeBasis(yaw, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  // World-yaw basis (right-handed: up x fwd = right).
  const f0x = sy;
  const f0z = cy;
  const r0x = cy;
  const r0z = -sy;

  // Pitch nose up/down around local right axis.
  const fx = f0x * cp;
  const fy = sp;
  const fz = f0z * cp;
  const u1x = -f0x * sp;
  const u1y = cp;
  const u1z = -f0z * sp;

  // Roll around pitched forward axis.
  const rx = r0x * cr + u1x * sr;
  const ry = u1y * sr;
  const rz = r0z * cr + u1z * sr;
  const ux = u1x * cr - r0x * sr;
  const uy = u1y * cr;
  const uz = u1z * cr - r0z * sr;

  return { rx, ry, rz, ux, uy, uz, fx, fy, fz };
}

function dist3(c, wx, wy, wz) {
  return Math.hypot(wx - c.x, wy - c.y, wz - c.z);
}

const NEAR_Z = 0.65;

export function createPerspectiveRenderer() {
  const sampleCache = new Map();

  function sampleWorld(wx, wz) {
    const key = `${wx}:${wz}`;
    let v = sampleCache.get(key);
    if (!v) {
      const y = sampleBasinElevation(wx, wz);
      const road = sampleRoadNetwork(wx, wz);
      v = { x: wx, y, z: wz, road };
      if (sampleCache.size > 32000) sampleCache.clear();
      sampleCache.set(key, v);
    }
    return v;
  }

  // Watertight midpoint edge-stitching between Ring 0 (16m), Ring 1 (32m), and Ring 2 (64m).
  function sampleStitched(wx, wz, step, snapX, snapZ, outerHalf) {
    const base = sampleWorld(wx, wz);
    if (step === 64) return base;
    const dx = wx - snapX;
    const dz = wz - snapZ;
    const onXBorder = Math.abs(dx) === outerHalf;
    const onZBorder = Math.abs(dz) === outerHalf;
    const oddX = (Math.abs(Math.round(dx / step)) & 1) === 1;
    const oddZ = (Math.abs(Math.round(dz / step)) & 1) === 1;
    if (onXBorder && oddZ) {
      const a = sampleWorld(wx, wz - step);
      const b = sampleWorld(wx, wz + step);
      return { x: wx, y: (a.y + b.y) * 0.5, z: wz, road: base.road };
    }
    if (onZBorder && oddX) {
      const a = sampleWorld(wx - step, wz);
      const b = sampleWorld(wx + step, wz);
      return { x: wx, y: (a.y + b.y) * 0.5, z: wz, road: base.road };
    }
    return base;
  }

  function makeCameraState(cam, width, height) {
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);

    const fx = sy * cp;
    const fy = -sp;
    const fz = cy * cp;
    const rx = cy;
    const ry = 0;
    const rz = -sy;
    const ux = sy * sp;
    const uy = cp;
    const uz = cy * sp;

    const fov = Math.min(width, height) * 0.94;
    return {
      x: cam.x,
      y: cam.y,
      z: cam.z,
      fx, fy, fz,
      rx, ry, rz,
      ux, uy, uz,
      fov,
      cx: width * 0.5,
      cy: height * 0.46,
      width,
      height,
      yaw: cam.yaw,
      pitch: cam.pitch,
    };
  }

  function toCameraSpace(c, wx, wy, wz) {
    const dx = wx - c.x;
    const dy = wy - c.y;
    const dz = wz - c.z;
    return {
      cx: dx * c.rx + dy * c.ry + dz * c.rz,
      cy: dx * c.ux + dy * c.uy + dz * c.uz,
      cz: dx * c.fx + dy * c.fy + dz * c.fz,
    };
  }

  function projectCam(c, p) {
    const s = c.fov / p.cz;
    return {
      sx: c.cx + p.cx * s,
      sy: c.cy - p.cy * s,
      z: p.cz,
      s,
    };
  }

  function project(c, wx, wy, wz) {
    const cp = toCameraSpace(c, wx, wy, wz);
    if (cp.cz <= NEAR_Z) return null;
    return projectCam(c, cp);
  }

  // Sutherland-Hodgman clip of a 3D world polygon against the camera near plane cz >= nearZ.
  function clipPolygonNearPlane(c, worldPts, nearZ = NEAR_Z) {
    const n = worldPts.length;
    const camPts = new Array(n);
    let anyIn = false;
    let allIn = true;
    for (let i = 0; i < n; i++) {
      const p = toCameraSpace(c, worldPts[i][0], worldPts[i][1], worldPts[i][2]);
      camPts[i] = p;
      if (p.cz >= nearZ) anyIn = true;
      else allIn = false;
    }
    if (!anyIn) return null;
    if (allIn) {
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = projectCam(c, camPts[i]);
      return out;
    }
    const clipped = [];
    for (let i = 0; i < n; i++) {
      const a = camPts[i];
      const b = camPts[(i + 1) % n];
      const aIn = a.cz >= nearZ;
      const bIn = b.cz >= nearZ;
      if (aIn) {
        clipped.push(a);
        if (!bIn) {
          const t = (nearZ - a.cz) / (b.cz - a.cz);
          clipped.push({ cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, cz: nearZ });
        }
      } else if (bIn) {
        const t = (nearZ - a.cz) / (b.cz - a.cz);
        clipped.push({ cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, cz: nearZ });
      }
    }
    if (clipped.length < 3) return null;
    return clipped.map((pt) => projectCam(c, pt));
  }

  function clipSegmentNearPlane(c, ax, ay, az, bx, by, bz, nearZ = NEAR_Z) {
    let a = toCameraSpace(c, ax, ay, az);
    let b = toCameraSpace(c, bx, by, bz);
    const aIn = a.cz >= nearZ;
    const bIn = b.cz >= nearZ;
    if (!aIn && !bIn) return null;
    if (!aIn) {
      const t = (nearZ - a.cz) / (b.cz - a.cz);
      a = { cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, cz: nearZ };
    } else if (!bIn) {
      const t = (nearZ - a.cz) / (b.cz - a.cz);
      b = { cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, cz: nearZ };
    }
    return [projectCam(c, a), projectCam(c, b)];
  }

  // 8-sample terrain ray-occlusion check to hide floating badges & prompts behind ridges.
  function isOccludedByTerrain(c, wx, wy, wz) {
    const horizDist = Math.hypot(wx - c.x, wz - c.z);
    if (horizDist < 24) return false;
    for (let i = 1; i <= 8; i++) {
      const t = 0.12 + (i / 9) * 0.78;
      const sx = c.x + (wx - c.x) * t;
      const sy = c.y + (wy - c.y) * t;
      const sz = c.z + (wz - c.z) * t;
      const gy = Math.max(WATER_LEVEL, sampleBasinElevation(sx, sz));
      if (gy > sy + 2.4) return true;
    }
    return false;
  }

  function getSunVector(sky) {
    const l = Math.hypot(sky.sunX, 0.64, sky.sunZ) || 1;
    return { x: sky.sunX / l, y: 0.64 / l, z: sky.sunZ / l };
  }

  function drawSkyAndHorizon(ctx, c, sky, time) {
    const horizonY = c.cy + Math.tan(c.pitch) * c.fov * 0.95;
    const clampedH = Math.max(75, Math.min(c.height * 0.68, horizonY));

    const skyGrad = ctx.createLinearGradient(0, 0, 0, clampedH + 140);
    skyGrad.addColorStop(0, sky.zenith);
    skyGrad.addColorStop(0.32, sky.upper);
    skyGrad.addColorStop(0.68, sky.mid);
    skyGrad.addColorStop(0.9, sky.low);
    skyGrad.addColorStop(1, sky.horizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, c.width, c.height);

    if (sky.stars) {
      ctx.save();
      for (let i = 0; i < 65; i++) {
        const ang = (i * 0.6180339887 * Math.PI * 2) % (Math.PI * 2);
        const elev = 0.08 + ((i * 37) % 100) / 170;
        const p = project(c, c.x + Math.sin(ang) * 1400, c.y + elev * 950, c.z + Math.cos(ang) * 1400);
        if (!p || p.sy > clampedH - 12 || p.sx < 0 || p.sx > c.width) continue;
        const alpha = 0.45 + 0.5 * Math.sin(time * 2.1 + i * 1.9);
        ctx.fillStyle = `rgba(245, 250, 255, ${alpha.toFixed(2)})`;
        ctx.fillRect(p.sx, p.sy, i % 5 === 0 ? 2.6 : 1.8, i % 5 === 0 ? 2.6 : 1.8);
      }
      ctx.restore();
    }

    const sp = project(c, c.x + sky.sunX * 1600, c.y + sky.sunY, c.z + sky.sunZ * 1600);
    if (sp && sp.sx > -220 && sp.sx < c.width + 220) {
      const halo = ctx.createRadialGradient(sp.sx, sp.sy, 12, sp.sx, sp.sy, 260);
      halo.addColorStop(0, sky.sunColor);
      halo.addColorStop(0.24, sky.sunGlow);
      halo.addColorStop(1, 'rgba(255, 200, 128, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sp.sx, sp.sy, 260, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = sky.sunColor;
      ctx.beginPath();
      ctx.arc(sp.sx, sp.sy, sky.stars ? 24 : 32, 0, Math.PI * 2);
      ctx.fill();

      if (!sky.stars) {
        ctx.save();
        ctx.globalAlpha = 0.085;
        ctx.fillStyle = sky.sunColor;
        for (let i = 0; i < 4; i++) {
          const bx = sp.sx - 90 + i * 58;
          ctx.beginPath();
          ctx.moveTo(bx, sp.sy + 18);
          ctx.lineTo(bx + 26, sp.sy + 18);
          ctx.lineTo(bx - 165 + i * 45, clampedH + 140);
          ctx.lineTo(bx - 215 + i * 45, clampedH + 140);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }

    ctx.save();
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + time * 0.008;
      const dist = 1350;
      const p = project(c, c.x + Math.sin(angle) * dist, 240 + (i % 3) * 72 + c.y * 0.22, c.z + Math.cos(angle) * dist);
      if (!p || p.sx < -220 || p.sx > c.width + 220) continue;
      const cw = (110 + (i % 4) * 35) * (p.s * 0.9);
      const ch = cw * 0.28;
      ctx.fillStyle = sky.cloudColor;
      ctx.beginPath();
      ctx.moveTo(p.sx - cw, p.sy + ch * 0.45);
      ctx.quadraticCurveTo(p.sx - cw * 0.8, p.sy - ch * 0.65, p.sx - cw * 0.3, p.sy - ch * 0.5);
      ctx.quadraticCurveTo(p.sx, p.sy - ch * 1.15, p.sx + cw * 0.36, p.sy - ch * 0.45);
      ctx.quadraticCurveTo(p.sx + cw * 0.85, p.sy - ch * 0.6, p.sx + cw, p.sy + ch * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = sky.cloudShade;
      ctx.fillRect(p.sx - cw * 0.92, p.sy + ch * 0.22, cw * 1.84, ch * 0.24);
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let x = -40; x <= c.width + 60; x += 28) {
      const ang = c.yaw + Math.atan2(x - c.cx, c.fov);
      const h1 = Math.sin(ang * 5.0 + 0.4) * 28 + Math.cos(ang * 9.0 - 1.2) * 16 + Math.sin(ang * 15.0) * 8;
      const sy = clampedH - 22 - h1 * 0.85;
      if (!started) {
        ctx.moveTo(x, sy);
        started = true;
      } else {
        ctx.lineTo(x, sy);
      }
    }
    ctx.lineTo(c.width + 60, c.height);
    ctx.lineTo(-40, c.height);
    ctx.closePath();
    ctx.fillStyle = sky.mountainColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(28, 44, 58, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    const localBiome = classifyBiomeStratum(c.x, c.z);
    const groundGrad = ctx.createLinearGradient(0, clampedH, 0, c.height);
    groundGrad.addColorStop(0, shadeHex(localBiome.mid, sky.ambientMul, sky.hazeRgb, 0.25));
    groundGrad.addColorStop(1, shadeHex(localBiome.slope, sky.ambientMul * 0.9, sky.hazeRgb, 0.08));
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, clampedH + 22, c.width, c.height - clampedH);
  }

  // Watertight concentric nested square ring pushed into the unified sceneQueue.
  function pushTerrainRing(queue, c, sky, sunDir, step, halfCells, skipHalfCells, snapX, snapZ, time) {
    const outerHalf = halfCells * step;
    for (let ix = -halfCells; ix < halfCells; ix++) {
      for (let iz = -halfCells; iz < halfCells; iz++) {
        if (skipHalfCells > 0 && ix >= -skipHalfCells && ix < skipHalfCells && iz >= -skipHalfCells && iz < skipHalfCells) {
          continue;
        }
        const x0 = snapX + ix * step;
        const z0 = snapZ + iz * step;
        const cx = x0 + step * 0.5;
        const cz = z0 + step * 0.5;
        if (Math.abs(cx) > WORLD_HALF + 80 || Math.abs(cz) > WORLD_HALF + 80) continue;

        const fwdDot = (cx - c.x) * c.fx + (cz - c.z) * c.fz;
        if (fwdDot < -step * 2.2) continue;

        const a = sampleStitched(x0, z0, step, snapX, snapZ, outerHalf);
        const b = sampleStitched(x0 + step, z0, step, snapX, snapZ, outerHalf);
        const d = sampleStitched(x0 + step, z0 + step, step, snapX, snapZ, outerHalf);
        const e = sampleStitched(x0, z0 + step, step, snapX, snapZ, outerHalf);

        const isWater =
          a.y < WATER_LEVEL - 0.1 &&
          b.y < WATER_LEVEL - 0.1 &&
          d.y < WATER_LEVEL - 0.1 &&
          e.y < WATER_LEVEL - 0.1;

        const ay = Math.max(WATER_LEVEL, a.y);
        const by = Math.max(WATER_LEVEL, b.y);
        const dy = Math.max(WATER_LEVEL, d.y);
        const ey = Math.max(WATER_LEVEL, e.y);

        const pts = clipPolygonNearPlane(c, [
          [a.x, ay, a.z],
          [b.x, by, b.z],
          [d.x, dy, d.z],
          [e.x, ey, e.z],
        ]);
        if (!pts) continue;

        let minSx = Infinity;
        let maxSx = -Infinity;
        let minSy = Infinity;
        let maxSy = -Infinity;
        let avgDepth = 0;
        for (let k = 0; k < pts.length; k++) {
          const pt = pts[k];
          if (pt.sx < minSx) minSx = pt.sx;
          if (pt.sx > maxSx) maxSx = pt.sx;
          if (pt.sy < minSy) minSy = pt.sy;
          if (pt.sy > maxSy) maxSy = pt.sy;
          avgDepth += pt.z;
        }
        if (maxSx < -40 || minSx > c.width + 40 || maxSy < -40 || minSy > c.height + 40) continue;
        avgDepth /= pts.length;

        // Sort terrain quad by MAX corner 3D Euclidean distance from camera so
        // foreground ridge slopes draw AFTER terrain & objects behind the crest!
        const da = dist3(c, a.x, ay, a.z);
        const db = dist3(c, b.x, by, b.z);
        const dd = dist3(c, d.x, dy, d.z);
        const de = dist3(c, e.x, ey, e.z);
        const sortDepth = Math.max(da, db, dd, de);

        const nx = a.y - b.y + e.y - d.y;
        const nz = a.y - e.y + b.y - d.y;
        const ny = step * 2;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const nX = nx / nLen;
        const nY = ny / nLen;
        const nZ = nz / nLen;

        const avgY = (a.y + b.y + d.y + e.y) * 0.25;
        const avgRoad = (a.road.factor + b.road.factor + d.road.factor + e.road.factor) * 0.25;
        const roadSample = {
          factor: avgRoad > 0.28 ? avgRoad : 0,
          type: a.road.factor >= d.road.factor ? a.road.type : d.road.type,
        };
        const baseHex = getWorldBiomeColor(cx, cz, avgY, nY, roadSample);
        const hazeT = Math.min(0.62, Math.max(0, (avgDepth - 280) / 1180));

        let fill;
        let stroke = null;
        if (isWater) {
          const shimmer = Math.sin(cx * 0.022 + cz * 0.018 + time * 1.4) * 0.5 + 0.5;
          const waterHex = sky.stars
            ? (shimmer > 0.72 ? '#3b79a3' : '#234e73')
            : sky.id === 'sunset'
              ? (shimmer > 0.72 ? '#809ec2' : '#4f739e')
              : (shimmer > 0.72 ? '#6abce8' : '#3a92ce');
          fill = shadeHex(waterHex, (0.97 + shimmer * 0.06) * sky.ambientMul, sky.hazeRgb, hazeT * 0.78);
          if (shimmer > 0.84 && avgDepth < 720) {
            stroke = sky.id === 'sunset' ? 'rgba(255, 224, 180, 0.34)' : 'rgba(235, 248, 255, 0.32)';
          }
        } else {
          const ndl = Math.max(0, nX * sunDir.x + nY * sunDir.y + nZ * sunDir.z);
          const light = (ndl > 0.68 ? 1.12 : ndl > 0.36 ? 0.96 : 0.76) * sky.ambientMul;
          fill = shadeHex(baseHex, light, sky.hazeRgb, hazeT);
          if (step <= 34 && (avgRoad > 0.42 || nY < 0.82 || Math.abs(Math.floor(avgY / 14) - Math.floor(a.y / 14)) > 0)) {
            stroke = `rgba(23, 35, 44, ${(0.15 * (1 - hazeT)).toFixed(2)})`;
          }
        }

        queue.push({ kind: 'quad', sortDepth, pts, fill, stroke });
      }
    }
  }

  function drawLine3D(ctx, c, ax, ay, az, bx, by, bz, color, width = 2) {
    const seg = clipSegmentNearPlane(c, ax, ay, az, bx, by, bz);
    if (!seg) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(seg[0].sx, seg[0].sy);
    ctx.lineTo(seg[1].sx, seg[1].sy);
    ctx.stroke();
  }

  function drawPoly3D(ctx, c, pts3, fill, stroke = '#17232c', lineWidth = 1.6) {
    const proj = clipPolygonNearPlane(c, pts3);
    if (!proj) return;
    ctx.beginPath();
    ctx.moveTo(proj[0].sx, proj[0].sy);
    for (let i = 1; i < proj.length; i++) ctx.lineTo(proj[i].sx, proj[i].sy);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawBox3D(ctx, c, x, y, z, w, h, d, fillTop, fillFront, fillSide, ink = '#17232c', lw = 1.5) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const faces = [
      { pts: [[x - hw, y, z + hd], [x + hw, y, z + hd], [x + hw, y + h, z + hd], [x - hw, y + h, z + hd]], nx: 0, ny: 0, nz: 1, cx: x, cy: y + h * 0.5, cz: z + hd, fill: fillFront },
      { pts: [[x + hw, y, z - hd], [x - hw, y, z - hd], [x - hw, y + h, z - hd], [x + hw, y + h, z - hd]], nx: 0, ny: 0, nz: -1, cx: x, cy: y + h * 0.5, cz: z - hd, fill: fillFront },
      { pts: [[x - hw, y, z - hd], [x - hw, y, z + hd], [x - hw, y + h, z + hd], [x - hw, y + h, z - hd]], nx: -1, ny: 0, nz: 0, cx: x - hw, cy: y + h * 0.5, cz: z, fill: fillSide },
      { pts: [[x + hw, y, z + hd], [x + hw, y, z - hd], [x + hw, y + h, z - hd], [x + hw, y + h, z + hd]], nx: 1, ny: 0, nz: 0, cx: x + hw, cy: y + h * 0.5, cz: z, fill: fillSide },
      { pts: [[x - hw, y + h, z - hd], [x + hw, y + h, z - hd], [x + hw, y + h, z + hd], [x - hw, y + h, z + hd]], nx: 0, ny: 1, nz: 0, cx: x, cy: y + h, cz: z, fill: fillTop },
    ];
    const visible = [];
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      const vx = c.x - f.cx;
      const vy = c.y - f.cy;
      const vz = c.z - f.cz;
      if (f.nx * vx + f.ny * vy + f.nz * vz <= 0) continue;
      visible.push({ f, distSq: vx * vx + vy * vy + vz * vz });
    }
    visible.sort((a, b) => b.distSq - a.distSq);
    for (let i = 0; i < visible.length; i++) {
      drawPoly3D(ctx, c, visible[i].f.pts, visible[i].f.fill, ink, lw);
    }
  }

  // Oriented 3D box rotated by yaw/pitch/roll with backface culling & depth-sorted faces.
  function drawOrientedBox3D(ctx, c, cx, cy, cz, w, h, d, basis, fillTop, fillFront, fillSide, fillBottom = null, ink = '#17232c', lw = 1.5) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const hd = d * 0.5;
    const pt = (lx, ly, lz) => [
      cx + basis.rx * lx + basis.ux * ly + basis.fx * lz,
      cy + basis.ry * lx + basis.uy * ly + basis.fy * lz,
      cz + basis.rz * lx + basis.uz * ly + basis.fz * lz,
    ];
    const nDir = (lx, ly, lz) => [
      basis.rx * lx + basis.ux * ly + basis.fx * lz,
      basis.ry * lx + basis.uy * ly + basis.fy * lz,
      basis.rz * lx + basis.uz * ly + basis.fz * lz,
    ];
    const faces = [
      { pts: [pt(-hw, -hh, hd), pt(hw, -hh, hd), pt(hw, hh, hd), pt(-hw, hh, hd)], n: nDir(0, 0, 1), cp: pt(0, 0, hd), fill: fillFront },
      { pts: [pt(hw, -hh, -hd), pt(-hw, -hh, -hd), pt(-hw, hh, -hd), pt(hw, hh, -hd)], n: nDir(0, 0, -1), cp: pt(0, 0, -hd), fill: fillFront },
      { pts: [pt(-hw, -hh, -hd), pt(-hw, -hh, hd), pt(-hw, hh, hd), pt(-hw, hh, -hd)], n: nDir(-1, 0, 0), cp: pt(-hw, 0, 0), fill: fillSide },
      { pts: [pt(hw, -hh, hd), pt(hw, -hh, -hd), pt(hw, hh, -hd), pt(hw, hh, hd)], n: nDir(1, 0, 0), cp: pt(hw, 0, 0), fill: fillSide },
      { pts: [pt(-hw, hh, -hd), pt(hw, hh, -hd), pt(hw, hh, hd), pt(-hw, hh, hd)], n: nDir(0, 1, 0), cp: pt(0, hh, 0), fill: fillTop },
    ];
    if (fillBottom) {
      faces.push({ pts: [pt(-hw, -hh, hd), pt(hw, -hh, hd), pt(hw, -hh, -hd), pt(-hw, -hh, -hd)], n: nDir(0, -1, 0), cp: pt(0, -hh, 0), fill: fillBottom });
    }
    const visible = [];
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      const vx = c.x - f.cp[0];
      const vy = c.y - f.cp[1];
      const vz = c.z - f.cp[2];
      if (f.n[0] * vx + f.n[1] * vy + f.n[2] * vz <= 0) continue;
      visible.push({ f, distSq: vx * vx + vy * vy + vz * vz });
    }
    visible.sort((a, b) => b.distSq - a.distSq);
    for (let i = 0; i < visible.length; i++) {
      drawPoly3D(ctx, c, visible[i].f.pts, visible[i].f.fill, ink, lw);
    }
  }

  // Articulated 3D character renderer for Surveyor Lin (standing or seated) & NPC Keepers.
  function drawArticulatedCharacter3D(ctx, c, wx, wy, wz, yaw, opts = {}) {
    const scale = opts.scale ?? 1.0;
    const pose = opts.pose ?? 'stand';
    const coatColor = opts.coatColor ?? '#2466a8';
    const trimColor = opts.trimColor ?? '#d9a441';
    const hatColor = opts.hatColor ?? '#efe3c2';
    const bandColor = opts.bandColor ?? '#ff922b';
    const stride = opts.stridePhase ?? 0;
    const speed = opts.speed ?? 0;
    const isKeeper = Boolean(opts.isKeeper);
    const charBasis = opts.basis ?? null;

    const base = project(c, wx, wy, wz);
    if (!base) return;
    ctx.save();
    const s = base.s * scale;
    const ink = '#17232c';
    const lw = Math.max(1.0, Math.min(1.9, 0.28 * s));

    const fwdX = charBasis ? charBasis.fx : Math.sin(yaw);
    const fwdZ = charBasis ? charBasis.fz : Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const toCamX = c.x - wx;
    const toCamZ = c.z - wz;
    const facingCam = toCamX * fwdX + toCamZ * fwdZ > 0;

    // Grounded contact shadow when standing.
    if (pose === 'stand') {
      ctx.fillStyle = 'rgba(18, 28, 36, 0.34)';
      ctx.beginPath();
      ctx.ellipse(base.sx, base.sy, Math.max(4, 1.95 * s), Math.max(2, 0.8 * s), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const pt = charBasis
      ? (lx, ly, lz) => [
          wx + (charBasis.rx * lx + charBasis.ux * ly + charBasis.fx * lz) * scale,
          wy + (charBasis.ry * lx + charBasis.uy * ly + charBasis.fy * lz) * scale,
          wz + (charBasis.rz * lx + charBasis.uz * ly + charBasis.fz * lz) * scale,
        ]
      : (lx, ly, lz) => [
          wx + (rightX * lx + fwdX * lz) * scale,
          wy + ly * scale,
          wz + (rightZ * lx + fwdZ * lz) * scale,
        ];

    const swing = pose === 'stand' && speed > 1 ? Math.sin(stride) * 0.55 : 0;

    // 1. Legs & boots.
    const legDraw = (side) => {
      const lx = side * 0.48;
      if (pose === 'seated') {
        const hip = project(c, ...pt(lx, 0.55, 0));
        const knee = project(c, ...pt(lx, 0.42, 0.95));
        const foot = project(c, ...pt(lx, -0.45, 1.15));
        if (hip && knee && foot) {
          ctx.strokeStyle = '#1e2833';
          ctx.lineWidth = Math.max(2, 0.52 * s);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(hip.sx, hip.sy);
          ctx.lineTo(knee.sx, knee.sy);
          ctx.lineTo(foot.sx, foot.sy);
          ctx.stroke();
          ctx.fillStyle = '#4a3324';
          ctx.beginPath();
          ctx.arc(foot.sx, foot.sy, Math.max(1.8, 0.28 * s), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        const hip = project(c, ...pt(lx, 2.05, 0));
        const boot = project(c, ...pt(lx * 1.05, 0.12, side * swing));
        if (hip && boot) {
          ctx.strokeStyle = '#1f2933';
          ctx.lineWidth = Math.max(2, 0.58 * s);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(hip.sx, hip.sy);
          ctx.lineTo(boot.sx, boot.sy);
          ctx.stroke();
          ctx.fillStyle = '#4d3221';
          ctx.strokeStyle = ink;
          ctx.lineWidth = lw * 0.7;
          ctx.beginPath();
          ctx.ellipse(boot.sx, boot.sy, Math.max(2, 0.42 * s), Math.max(1.5, 0.22 * s), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    };
    legDraw(-1);
    legDraw(1);

    // 2. Layered explorer coat / flared cloak hem (3D depth-shaded quad).
    const hipY = pose === 'seated' ? 0.52 : 1.75;
    const shoulderY = pose === 'seated' ? 2.28 : 3.8;
    const skirtBot = pose === 'seated' ? 0.28 : 1.2;
    const skirtPts = facingCam
      ? [pt(-0.98, shoulderY, 0.25), pt(0.98, shoulderY, 0.25), pt(1.28, skirtBot, 0.35), pt(-1.28, skirtBot, 0.35)]
      : [pt(-0.98, shoulderY, -0.25), pt(0.98, shoulderY, -0.25), pt(1.36, skirtBot, -0.55), pt(-1.36, skirtBot, -0.55)];
    drawPoly3D(ctx, c, skirtPts, coatColor, ink, lw);

    // Flared side cloak depth panels.
    const coatSideColor = shadeHex(coatColor, 0.78, [23, 35, 44], 0.08);
    drawPoly3D(ctx, c, [pt(-0.95, shoulderY, -0.25), pt(-0.95, shoulderY, 0.25), pt(-1.25, skirtBot, 0.35), pt(-1.32, skirtBot, -0.5)], coatSideColor, ink, lw * 0.8);
    drawPoly3D(ctx, c, [pt(0.95, shoulderY, 0.25), pt(0.95, shoulderY, -0.25), pt(1.32, skirtBot, -0.5), pt(1.25, skirtBot, 0.35)], coatSideColor, ink, lw * 0.8);

    // Shoulder mantle / capelet.
    drawPoly3D(ctx, c, [
      pt(-1.08, shoulderY + 0.05, 0.42),
      pt(1.08, shoulderY + 0.05, 0.42),
      pt(1.16, shoulderY - 0.65, -0.52),
      pt(-1.16, shoulderY - 0.65, -0.52),
    ], shadeHex(coatColor, 1.14, [255, 245, 220], 0.08), ink, lw * 0.85);

    // Waist brass belt & clasp.
    const beltY = pose === 'seated' ? 0.92 : 2.18;
    const beltZ = facingCam ? 0.38 : -0.4;
    drawLine3D(ctx, c, ...pt(-0.92, beltY, beltZ), ...pt(0.92, beltY, beltZ), '#5e3c24', Math.max(1.8, 0.26 * s));
    if (facingCam) {
      const bp = project(c, ...pt(0, beltY, beltZ + 0.05));
      if (bp) {
        ctx.fillStyle = trimColor;
        ctx.fillRect(bp.sx - Math.max(1.5, 0.24 * s), bp.sy - Math.max(1.2, 0.18 * s), Math.max(3, 0.48 * s), Math.max(2.4, 0.36 * s));
      }
    }

    // Chest harness & glowing compass badge (or leather satchel pack on back).
    if (facingCam) {
      const badge = project(c, ...pt(0, shoulderY - 0.62, 0.48));
      if (badge) {
        ctx.fillStyle = trimColor;
        ctx.strokeStyle = ink;
        ctx.lineWidth = lw * 0.7;
        ctx.beginPath();
        ctx.arc(badge.sx, badge.sy, Math.max(1.8, 0.32 * s), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#3de0d2';
        ctx.beginPath();
        ctx.arc(badge.sx, badge.sy, Math.max(1.0, 0.16 * s), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (!isKeeper) {
      // Back expedition satchel pack for Lin.
      drawOrientedBox3D(
        ctx, c, ...pt(0, shoulderY - 0.72, -0.62),
        1.15 * scale, 1.25 * scale, 0.58 * scale, makeBasis(yaw),
        '#e0ab48', '#b97e2a', '#8e5e1d', null, ink, lw * 0.85,
      );
      const gem = project(c, ...pt(0, shoulderY - 0.65, -0.92));
      if (gem) {
        ctx.fillStyle = '#3de0d2';
        ctx.beginPath();
        ctx.arc(gem.sx, gem.sy, Math.max(1.5, 0.2 * s), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Arms & gloved hands (+ props).
    const drawArm = (side) => {
      const sh = project(c, ...pt(side * 1.0, shoulderY - 0.18, 0));
      let handWorld;
      if (pose === 'seated') {
        handWorld = pt(side * 0.46, 0.96, 1.25); // Reaching cleanly onto steering tiller!
      } else if (isKeeper && side === 1) {
        handWorld = pt(1.42, 2.85, 0.48); // Holding lantern staff.
      } else if (!isKeeper && side === 1) {
        handWorld = pt(1.26, 2.55, 0.62); // Holding brass tuning-fork compass.
      } else {
        handWorld = pt(side * 1.2, 2.25, -side * swing * 0.5);
      }
      const hand = project(c, ...handWorld);
      if (sh && hand) {
        ctx.strokeStyle = shadeHex(coatColor, 0.88, [23, 35, 44], 0.05);
        ctx.lineWidth = Math.max(2, 0.48 * s);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sh.sx, sh.sy);
        ctx.lineTo(hand.sx, hand.sy);
        ctx.stroke();
        ctx.fillStyle = '#3c2a1e';
        ctx.beginPath();
        ctx.arc(hand.sx, hand.sy, Math.max(1.5, 0.24 * s), 0, Math.PI * 2);
        ctx.fill();
      }
      return handWorld;
    };
    drawArm(-1);
    const rightHandW = drawArm(1);

    // NPC Keeper grounded lantern staff OR Lin's acoustic tuning fork!
    if (isKeeper && pose === 'stand') {
      const stBot = pt(1.45, 0, 0.52);
      const stTop = pt(1.45, 5.5, 0.52);
      drawLine3D(ctx, c, ...stBot, ...stTop, '#3b2819', Math.max(1.8, 0.28 * s));
      const hook = pt(1.75, 5.35, 0.72);
      drawLine3D(ctx, c, ...stTop, ...hook, '#d9a441', Math.max(1.4, 0.2 * s));
      const lamp = project(c, ...pt(1.75, 4.78, 0.72));
      if (lamp) {
        const lr = Math.min(18, Math.max(2.5, 0.48 * s));
        const halo = ctx.createRadialGradient(lamp.sx, lamp.sy, 1, lamp.sx, lamp.sy, lr * 3.2);
        halo.addColorStop(0, 'rgba(255, 224, 130, 0.85)');
        halo.addColorStop(1, 'rgba(255, 160, 60, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(lamp.sx, lamp.sy, lr * 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff3b0';
        ctx.strokeStyle = ink;
        ctx.lineWidth = lw * 0.6;
        ctx.beginPath();
        ctx.arc(lamp.sx, lamp.sy, lr * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (!isKeeper && pose === 'stand') {
      const forkBase = project(c, ...rightHandW);
      const forkTip = project(c, rightHandW[0] + fwdX * 0.15, rightHandW[1] + 0.95, rightHandW[2] + fwdZ * 0.15);
      if (forkBase && forkTip) {
        ctx.strokeStyle = '#f5c258';
        ctx.lineWidth = Math.max(1.3, 0.18 * s);
        ctx.beginPath();
        ctx.moveTo(forkBase.sx, forkBase.sy);
        ctx.lineTo(forkTip.sx, forkTip.sy);
        ctx.stroke();
        ctx.fillStyle = '#49f0df';
        ctx.beginPath();
        ctx.arc(forkTip.sx, forkTip.sy, Math.max(1.4, 0.2 * s), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Optional physics saffron wind-scarf drawn BEFORE head/hat so brim stays cleanly in front!
    if (opts.scarf && opts.scarf.length > 2) {
      const scarfPts = [];
      for (let i = 0; i < opts.scarf.length; i++) {
        const sp = project(c, opts.scarf[i].x, opts.scarf[i].y, opts.scarf[i].z);
        if (sp) scarfPts.push(sp);
      }
      if (scarfPts.length > 2) {
        const upper = [];
        const lower = [];
        for (let i = 0; i < scarfPts.length; i++) {
          const w = (1 - (i / scarfPts.length) * 0.72) * Math.max(2.2, 0.44 * s);
          upper.push([scarfPts[i].sx, scarfPts[i].sy - w]);
          lower.push([scarfPts[i].sx, scarfPts[i].sy + w]);
        }
        ctx.save();
        ctx.fillStyle = '#ff922b';
        ctx.strokeStyle = ink;
        ctx.lineWidth = Math.max(1.1, lw * 0.85);
        ctx.beginPath();
        ctx.moveTo(upper[0][0], upper[0][1]);
        for (let i = 1; i < upper.length; i++) ctx.lineTo(upper[i][0], upper[i][1]);
        for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(lower[i][0], lower[i][1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Neck & sculpted head + subtle face when facing camera.
    const neckY = shoulderY + 0.22;
    const headY = shoulderY + 0.78;
    const neckP = project(c, ...pt(0, neckY, 0));
    const headP = project(c, ...pt(0, headY, 0));
    if (!headP) {
      ctx.restore();
      return;
    }
    if (neckP) {
      ctx.strokeStyle = '#d9b591';
      ctx.lineWidth = Math.max(2, 0.44 * s);
      ctx.beginPath();
      ctx.moveTo(neckP.sx, neckP.sy);
      ctx.lineTo(headP.sx, headP.sy);
      ctx.stroke();
    }
    const hr = Math.max(3, 0.66 * s);
    ctx.fillStyle = '#f2d3b1';
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw * 0.75;
    ctx.beginPath();
    ctx.arc(headP.sx, headP.sy, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (facingCam && hr > 5) {
      ctx.fillStyle = '#23201e';
      ctx.beginPath();
      ctx.arc(headP.sx - hr * 0.32, headP.sy - hr * 0.05, hr * 0.11, 0, Math.PI * 2);
      ctx.arc(headP.sx + hr * 0.32, headP.sy - hr * 0.05, hr * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(220, 130, 108, 0.4)';
      ctx.beginPath();
      ctx.ellipse(headP.sx - hr * 0.45, headP.sy + hr * 0.18, hr * 0.16, hr * 0.1, 0, 0, Math.PI * 2);
      ctx.ellipse(headP.sx + hr * 0.45, headP.sy + hr * 0.18, hr * 0.16, hr * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Sculpted 3D wide-brimmed explorer sun hat (underside brim, top brim, band, crown).
    ctx.fillStyle = shadeHex(hatColor, 0.76, [23, 35, 44], 0.08);
    ctx.beginPath();
    ctx.ellipse(headP.sx, headP.sy - 0.28 * s, Math.max(5, 1.48 * s), Math.max(2, 0.42 * s), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hatColor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw * 0.85;
    ctx.beginPath();
    ctx.ellipse(headP.sx, headP.sy - 0.36 * s, Math.max(5, 1.52 * s), Math.max(2, 0.42 * s), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(headP.sx, headP.sy - 0.48 * s, Math.max(3, 0.7 * s), Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = bandColor;
    ctx.lineWidth = Math.max(1.5, 0.22 * s);
    ctx.beginPath();
    ctx.moveTo(headP.sx - 0.68 * s, headP.sy - 0.48 * s);
    ctx.lineTo(headP.sx + 0.68 * s, headP.sy - 0.48 * s);
    ctx.stroke();
    ctx.restore();
  }

  // Oriented 3D octagonal wheel drum with rubber tread, brass hubcap & spinning spokes.
  function drawWheelDrum3D(ctx, c, cx, cy, cz, rigYaw, rigPitch, rigRoll, steerYaw, wheelPhase) {
    const basis = makeBasis(rigYaw + steerYaw, rigPitch, rigRoll);
    const radius = 1.48;
    const halfW = 0.46;
    const segs = 8;

    const pt = (lx, ly, lz) => [
      cx + basis.rx * lx + basis.ux * ly + basis.fx * lz,
      cy + basis.ry * lx + basis.uy * ly + basis.fy * lz,
      cz + basis.rz * lx + basis.uz * ly + basis.fz * lz,
    ];

    const ringIn = [];
    const ringOut = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2 + wheelPhase;
      const ly = Math.cos(a) * radius;
      const lz = Math.sin(a) * radius;
      ringIn.push(pt(-halfW, ly, lz));
      ringOut.push(pt(halfW, ly, lz));
    }

    // Tread bands around the circumference (only visible outward-facing quads).
    const faces = [];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const a = ((i + 0.5) / segs) * Math.PI * 2 + wheelPhase;
      const nyL = Math.cos(a);
      const nzL = Math.sin(a);
      const nx = basis.ux * nyL + basis.fx * nzL;
      const ny = basis.uy * nyL + basis.fy * nzL;
      const nz = basis.uz * nyL + basis.fz * nzL;
      const mid = pt(0, nyL * radius, nzL * radius);
      const vx = c.x - mid[0];
      const vy = c.y - mid[1];
      const vz = c.z - mid[2];
      if (nx * vx + ny * vy + nz * vz > 0) {
        faces.push({
          pts: [ringIn[i], ringIn[j], ringOut[j], ringOut[i]],
          fill: i % 2 === 0 ? '#273038' : '#1b2228',
          dSq: vx * vx + vy * vy + vz * vz,
        });
      }
    }
    const leftSideDot = -basis.rx * (c.x - cx) - basis.ry * (c.y - cy) - basis.rz * (c.z - cz);
    const facePts = leftSideDot > 0 ? ringIn : ringOut;
    const faceSign = leftSideDot > 0 ? -1 : 1;
    const fc = pt(faceSign * halfW, 0, 0);
    faces.push({ pts: facePts, fill: '#2c353d', isCap: true, dSq: (c.x - fc[0]) ** 2 + (c.y - fc[1]) ** 2 + (c.z - fc[2]) ** 2 });
    faces.sort((a, b) => b.dSq - a.dSq);

    for (let i = 0; i < faces.length; i++) {
      drawPoly3D(ctx, c, faces[i].pts, faces[i].fill, '#0d1216', 1.2);
      if (faces[i].isCap) {
        const capCenter = project(c, fc[0], fc[1], fc[2]);
        if (capCenter) {
          for (let sp = 0; sp < 4; sp++) {
            const ang = wheelPhase + (sp * Math.PI) / 2;
            const spokeEnd = pt(faceSign * (halfW + 0.04), Math.cos(ang) * radius * 0.56, Math.sin(ang) * radius * 0.56);
            drawLine3D(ctx, c, fc[0], fc[1], fc[2], spokeEnd[0], spokeEnd[1], spokeEnd[2], '#d9a441', Math.max(1.2, 0.22 * capCenter.s));
          }
          ctx.fillStyle = '#f0bc4d';
          ctx.strokeStyle = '#17232c';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(capCenter.sx, capCenter.sy, Math.max(2, 0.36 * capCenter.s), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
  }

  // Non-clipping oriented Wind-Sail Rig with depth-sorted sub-parts:
  // forward mast deck, open mid cockpit with steering tiller & seated Lin, aft cargo rack.
  function drawWindSailRig(ctx, c, rig, player, isRiding, time) {
    const base = project(c, rig.x, rig.y, rig.z);
    if (!base) return;
    const basis = makeBasis(rig.heading, rig.pitch ?? 0, rig.roll ?? 0);
    const pt = (lx, ly, lz) => [
      rig.x + basis.rx * lx + basis.ux * ly + basis.fx * lz,
      rig.y + basis.ry * lx + basis.uy * ly + basis.fy * lz,
      rig.z + basis.rz * lx + basis.uz * ly + basis.fz * lz,
    ];

    // Terrain-draped 12-vertex contact shadow polygon so the shadow hugs steep slopes.
    const shFwdX = Math.sin(rig.heading);
    const shFwdZ = Math.cos(rig.heading);
    const shRightX = Math.cos(rig.heading);
    const shRightZ = -Math.sin(rig.heading);
    const shadowPts = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const lx = Math.cos(a) * 3.35;
      const lz = Math.sin(a) * 4.45;
      const wx = rig.x + shRightX * lx + shFwdX * lz;
      const wz = rig.z + shRightZ * lx + shFwdZ * lz;
      const wy = Math.max(WATER_LEVEL + 0.08, sampleBasinElevation(wx, wz)) + 0.14;
      shadowPts.push([wx, wy, wz]);
    }
    drawPoly3D(ctx, c, shadowPts, 'rgba(18, 28, 36, 0.30)', null, 0);

    const parts = [];
    const pushPart = (lx, ly, lz, fn) => {
      const wp = pt(lx, ly, lz);
      parts.push({ d: dist3(c, wp[0], wp[1], wp[2]), fn });
    };

    // 4 oriented wheel drums sorted independently!
    const wheelDefs = [
      [-2.85, 1.48, 3.1, (rig.steer ?? 0) * 0.42],
      [2.85, 1.48, 3.1, (rig.steer ?? 0) * 0.42],
      [-2.85, 1.48, -3.15, 0],
      [2.85, 1.48, -3.15, 0],
    ];
    for (let i = 0; i < wheelDefs.length; i++) {
      const [wx, wy, wz, st] = wheelDefs[i];
      const wp = pt(wx, wy, wz);
      pushPart(wx, wy, wz, () => drawWheelDrum3D(ctx, c, wp[0], wp[1], wp[2], rig.heading, rig.pitch ?? 0, rig.roll ?? 0, st, rig.wheelPhase ?? 0));
    }

    // Lower chassis frame & cockpit floorboard.
    pushPart(0, 1.15, 0, () => {
      drawOrientedBox3D(ctx, c, ...pt(0, 1.15, 0), 4.5, 0.65, 7.6, basis, '#a57c3a', '#4a3a2a', '#3a2d20', '#231b14', '#17232c', 1.4);
    });

    // Forward bow deck & mast collar (lz = +2.35, completely forward of Lin!).
    pushPart(0, 1.95, 2.35, () => {
      drawOrientedBox3D(ctx, c, ...pt(0, 1.95, 2.35), 4.65, 1.25, 2.65, basis, '#dfb04b', '#c95035', '#9e3b28', null, '#17232c', 1.6);
      // Twin brass expedition headlamps.
      for (const side of [-1, 1]) {
        const lp = project(c, ...pt(side * 1.45, 2.15, 3.74));
        if (lp) {
          ctx.fillStyle = '#332921';
          ctx.beginPath();
          ctx.arc(lp.sx, lp.sy, Math.min(9, Math.max(2.5, 0.56 * lp.s)), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff3b0';
          ctx.beginPath();
          ctx.arc(lp.sx, lp.sy, Math.min(7, Math.max(1.8, 0.4 * lp.s)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Mast socket collar ring on top of bow deck.
      drawOrientedBox3D(ctx, c, ...pt(0, 2.75, 2.15), 1.4, 0.48, 1.4, basis, '#f0c45c', '#8e6220', '#6e4b18', null, '#17232c', 1.4);
    });

    // Open mid-cockpit side coaming rails.
    for (const side of [-1, 1]) {
      pushPart(side * 2.12, 1.92, -0.35, () => {
        drawOrientedBox3D(ctx, c, ...pt(side * 2.12, 1.92, -0.35), 0.42, 0.92, 2.8, basis, '#dfb04b', '#b8462c', '#8c3320', null, '#17232c', 1.4);
      });
    }

    // Cockpit seat cushion & backrest.
    pushPart(0, 1.65, -1.0, () => {
      drawOrientedBox3D(ctx, c, ...pt(0, 1.65, -1.0), 3.1, 0.45, 1.35, basis, '#7d4d2f', '#5c3822', '#472a19', null, '#17232c', 1.3);
      drawOrientedBox3D(ctx, c, ...pt(0, 2.48, -1.58), 3.1, 1.3, 0.36, basis, '#8f5a38', '#6a4027', '#4f2f1c', null, '#17232c', 1.3);
    });

    // Brass steering tiller & column ahead of cockpit seat.
    pushPart(0, 2.35, 0.55, () => {
      const colBot = pt(0, 1.45, 0.65);
      const colTop = pt(0, 2.95, 0.35);
      drawLine3D(ctx, c, ...colBot, ...colTop, '#2c221b', Math.max(2, 0.34 * base.s));
      const tL = pt(-0.68, 2.98, 0.25);
      const tR = pt(0.68, 2.98, 0.25);
      drawLine3D(ctx, c, ...tL, ...tR, '#f0bc4d', Math.max(2, 0.28 * base.s));
    });

    // Seated articulated Surveyor Lin cleanly in the open mid cockpit!
    if (isRiding && player) {
      pushPart(0, 2.15, -0.88, () => {
        const seatW = pt(0, 2.02, -0.88);
        drawArticulatedCharacter3D(ctx, c, seatW[0], seatW[1], seatW[2], rig.heading, {
          pose: 'seated',
          basis,
          coatColor: '#2466a8',
          trimColor: '#d9a441',
          hatColor: '#efe3c2',
          bandColor: '#ff922b',
          scarf: player.scarf,
        });
      });
    }

    // Aft cargo rack & optional Seismic Crystal Core (lz = -2.85, well behind Lin!).
    pushPart(0, 1.9, -2.85, () => {
      drawOrientedBox3D(ctx, c, ...pt(0, 1.85, -2.85), 4.5, 0.72, 2.15, basis, '#d49b35', '#b84830', '#8f3622', null, '#17232c', 1.5);
      // Timber rear guard rail.
      drawOrientedBox3D(ctx, c, ...pt(0, 2.48, -3.78), 4.4, 0.32, 0.28, basis, '#f0c45c', '#8e6220', '#6e4b18', null, '#17232c', 1.3);
    });
    if (rig.carryingCore) {
      pushPart(0, 3.05, -2.85, () => {
        const bob = Math.sin(time * 4.2) * 0.14;
        drawOrientedBox3D(ctx, c, ...pt(0, 3.15 + bob, -2.85), 2.35, 2.05, 2.35, basis, '#8afff3', '#3de0d2', '#26a69a', null, '#17232c', 1.6);
      });
    }

    // Forward-mounted mast (lz = +2.15) & high billowing convex sail (boom starts at ly = 7.4 above Lin's hat!).
    pushPart(0, 9.2, 2.0, () => {
      const mBot = pt(0, 2.6, 2.15);
      const mTop = pt(0, 18.6, 1.55);
      drawLine3D(ctx, c, ...mBot, ...mTop, '#2b241d', Math.max(2.4, 0.54 * base.s));

      const billow = (2.4 + (rig.sailTrim ?? 0.75) * 2.6) + Math.sin(time * 4.5) * 0.38;
      const tack = pt(billow * 0.32, 7.25, 4.9);
      const clew = pt(billow * 0.85, 8.25, -6.4);

      // Boom spar cleanly above seated driver's head!
      const boomFront = pt(billow * 0.32, 7.4, 2.15);
      drawLine3D(ctx, c, ...boomFront, ...clew, '#523823', Math.max(2, 0.34 * base.s));

      // Guaranteed-convex triangular cream sail + 4-corner convex vermilion stripe (zero bowtie twist!).
      drawPoly3D(ctx, c, [mTop, tack, clew], '#f8f0da', '#17232c', 1.9);
      const sMidF = [
        mTop[0] * 0.44 + tack[0] * 0.56,
        mTop[1] * 0.44 + tack[1] * 0.56,
        mTop[2] * 0.44 + tack[2] * 0.56,
      ];
      const sMidR = [
        mTop[0] * 0.44 + clew[0] * 0.56,
        mTop[1] * 0.44 + clew[1] * 0.56,
        mTop[2] * 0.44 + clew[2] * 0.56,
      ];
      drawPoly3D(ctx, c, [sMidF, tack, clew, sMidR], '#df6135', '#17232c', 1.4);

      // Rigging stay cables from masthead to bow & stern cleats.
      drawLine3D(ctx, c, ...mTop, ...pt(0, 2.6, 3.65), 'rgba(23, 35, 44, 0.52)', 1.2);
      drawLine3D(ctx, c, ...mTop, ...pt(-1.9, 2.3, -3.7), 'rgba(23, 35, 44, 0.45)', 1.1);
      drawLine3D(ctx, c, ...mTop, ...pt(1.9, 2.3, -3.7), 'rgba(23, 35, 44, 0.45)', 1.1);
    });

    parts.sort((a, b) => b.d - a.d);
    for (let i = 0; i < parts.length; i++) parts[i].fn();
  }

  function drawTargetGroundBeacon(ctx, c, lm, time) {
    const pulseR = lm.radius + 14 + Math.sin(time * 3.8) * 6;
    const segs = 32;
    ctx.save();
    ctx.strokeStyle = '#ffcb47';
    ctx.lineWidth = 4.2;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    let started = false;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const wx = lm.x + Math.cos(ang) * pulseR;
      const wz = lm.z + Math.sin(ang) * pulseR;
      const wy = Math.max(WATER_LEVEL + 0.8, sampleBasinElevation(wx, wz)) + 1.4;
      const pr = project(c, wx, wy, wz);
      if (!pr) { started = false; continue; }
      if (!started) { ctx.moveTo(pr.sx, pr.sy); started = true; }
      else ctx.lineTo(pr.sx, pr.sy);
    }
    ctx.stroke();

    const base = project(c, lm.x, lm.y, lm.z);
    const top = project(c, lm.x, lm.y + lm.height + 310, lm.z);
    if (base && top) {
      const bw = Math.min(34, Math.max(8, 14 * base.s));
      const grad = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy);
      grad.addColorStop(0, 'rgba(255, 203, 71, 0.45)');
      grad.addColorStop(0.55, 'rgba(61, 224, 210, 0.18)');
      grad.addColorStop(1, 'rgba(255, 240, 180, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = grad;
      ctx.fillRect(top.sx - bw * 0.5, top.sy, bw, base.sy - top.sy);
    }
    ctx.restore();
  }

  function drawLandmark(ctx, c, sky, lm, time, isTarget) {
    const base = project(c, lm.x, lm.y, lm.z);
    if (!base) return;
    const hazeT = Math.min(0.45, Math.max(0, (base.z - 450) / 1450));
    const ink = `rgba(23, 35, 44, ${(0.92 - hazeT * 0.48).toFixed(2)})`;
    const main = blendHex(lm.color, sky.hazeRgb, hazeT * 0.48);
    const dark = shadeHex(lm.color, 0.72 * sky.ambientMul, sky.hazeRgb, hazeT * 0.48);
    const lit = shadeHex(lm.color, 1.18 * sky.ambientMul, sky.hazeRgb, hazeT * 0.42);

    ctx.save();
    ctx.fillStyle = 'rgba(18, 28, 36, 0.28)';
    ctx.beginPath();
    ctx.ellipse(base.sx, base.sy, Math.max(12, lm.radius * 1.1 * base.s), Math.max(5, lm.radius * 0.4 * base.s), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (lm.resonated || lm.resonancePulse > 0.05) {
      const top = project(c, lm.x, lm.y + lm.height + 280, lm.z);
      if (top) {
        const beamW = Math.min(48, Math.max(8, (lm.resonated ? 16 : 22) * base.s + Math.sin(time * 4) * 3));
        const grad = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy);
        grad.addColorStop(0, 'rgba(61, 224, 210, 0.62)');
        grad.addColorStop(0.55, 'rgba(61, 224, 210, 0.24)');
        grad.addColorStop(1, 'rgba(255, 240, 180, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(top.sx - beamW * 0.5, top.sy, beamW, base.sy - top.sy);
      }
    }

    if (lm.kind === 'spire') {
      drawBox3D(ctx, c, lm.x, lm.y, lm.z, 58, 16, 30, lit, main, dark, ink, 1.8);
      drawBox3D(ctx, c, lm.x - 25, lm.y + 16, lm.z, 11, 134, 13, lit, main, dark, ink, 1.6);
      drawBox3D(ctx, c, lm.x + 25, lm.y + 16, lm.z, 11, 134, 13, lit, main, dark, ink, 1.6);
      drawPoly3D(ctx, c, [[lm.x - 36, lm.y + 140, lm.z], [lm.x, lm.y + 186, lm.z], [lm.x + 36, lm.y + 140, lm.z], [lm.x + 22, lm.y + 132, lm.z], [lm.x, lm.y + 166, lm.z], [lm.x - 22, lm.y + 132, lm.z]], '#f5c258', ink, 1.8);
      for (let i = -3; i <= 3; i++) {
        const sx = lm.x + i * 5.6;
        const vib = Math.sin(time * 8 + i) * (lm.resonated ? 1.8 : 0.6);
        drawLine3D(ctx, c, sx, lm.y + 18, lm.z, sx + vib, lm.y + 146 - Math.abs(i) * 4, lm.z, '#fff3c4', 1.8);
      }
      const bob = Math.sin(time * 2.4) * 4;
      const cp = project(c, lm.x, lm.y + 108 + bob, lm.z);
      if (cp) {
        const r = Math.min(26, Math.max(5, 14 * cp.s));
        ctx.strokeStyle = 'rgba(255, 224, 132, 0.78)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cp.sx, cp.sy, r * 2.2, r * 0.7, -0.25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#49f0df';
        ctx.strokeStyle = ink;
        ctx.beginPath();
        ctx.moveTo(cp.sx, cp.sy - r * 1.45);
        ctx.lineTo(cp.sx + r, cp.sy);
        ctx.lineTo(cp.sx, cp.sy + r * 1.45);
        ctx.lineTo(cp.sx - r, cp.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (lm.kind === 'arch') {
      drawBox3D(ctx, c, lm.x - 36, lm.y - 6, lm.z, 24, 88, 26, '#eb8c62', main, dark, ink, 1.7);
      drawBox3D(ctx, c, lm.x + 36, lm.y - 6, lm.z, 24, 88, 26, '#eb8c62', main, dark, ink, 1.7);
      const archFront = [];
      const archInner = [];
      for (let k = 0; k <= 10; k++) {
        const ang = Math.PI * (1 - k / 10);
        archFront.push([lm.x + Math.cos(ang) * 48, lm.y + 62 + Math.sin(ang) * 34, lm.z + 13]);
        archInner.push([lm.x + Math.cos(ang) * 24, lm.y + 62 + Math.sin(ang) * 20, lm.z + 13]);
      }
      drawPoly3D(ctx, c, [...archFront, ...archInner.reverse()], '#d8603c', ink, 1.8);
      drawBox3D(ctx, c, lm.x, lm.y + 92, lm.z, 102, 12, 26, '#f4b078', main, dark, ink, 1.7);
      drawBox3D(ctx, c, lm.x - 74, lm.y + 42, lm.z, 54, 10, 14, '#efe3c2', main, dark, ink, 1.4);
      drawBox3D(ctx, c, lm.x + 74, lm.y + 42, lm.z, 54, 10, 14, '#efe3c2', main, dark, ink, 1.4);
      drawPoly3D(ctx, c, [[lm.x - 41, lm.y + 82, lm.z + 14], [lm.x - 31, lm.y + 82, lm.z + 14], [lm.x - 32, lm.y + 48, lm.z + 14], [lm.x - 36, lm.y + 40, lm.z + 14], [lm.x - 40, lm.y + 48, lm.z + 14]], '#f5c258', ink, 1.4);
      drawPoly3D(ctx, c, [[lm.x + 31, lm.y + 82, lm.z + 14], [lm.x + 41, lm.y + 82, lm.z + 14], [lm.x + 40, lm.y + 48, lm.z + 14], [lm.x + 36, lm.y + 40, lm.z + 14], [lm.x + 32, lm.y + 48, lm.z + 14]], '#f5c258', ink, 1.4);
    } else if (lm.kind === 'organ') {
      const pipes = [
        [-20, -4, 56, 8], [-11, -9, 76, 9], [-2, -2, 102, 11], [9, -7, 84, 9.5],
        [19, -2, 64, 8.5], [-16, 10, 42, 7.5], [14, 11, 50, 8],
      ].sort((a, b) => Math.hypot(lm.x + b[0] - c.x, lm.z + b[1] - c.z) - Math.hypot(lm.x + a[0] - c.x, lm.z + a[1] - c.z));
      for (let i = 0; i < pipes.length; i++) {
        const [ox, oz, ph, pw] = pipes[i];
        drawBox3D(ctx, c, lm.x + ox, lm.y - 3, lm.z + oz, pw, ph, pw, '#5f7e9e', '#324861', '#213245', ink, 1.5);
        const gp = project(c, lm.x + ox, lm.y + ph - 12, lm.z + oz + pw * 0.55);
        if (gp) {
          ctx.fillStyle = lm.resonated ? '#8afff3' : '#3de0d2';
          ctx.fillRect(gp.sx - Math.max(2, pw * 0.28 * gp.s), gp.sy - Math.max(3, 6 * gp.s), Math.max(4, pw * 0.56 * gp.s), Math.max(6, 12 * gp.s));
        }
      }
    } else if (lm.kind === 'sundial') {
      drawBox3D(ctx, c, lm.x, lm.y - 4, lm.z, 48, 18, 48, '#efe3c2', '#c8882e', '#9b6420', ink, 1.7);
      const center = project(c, lm.x, lm.y + 52, lm.z);
      if (center) {
        const rr = Math.min(72, Math.max(12, 36 * center.s));
        ctx.save();
        ctx.translate(center.sx, center.sy);
        ctx.rotate(-0.35 + Math.sin(time * 0.3) * 0.08);
        ctx.strokeStyle = ink;
        ctx.lineWidth = Math.max(4, Math.min(12, 10 * center.s));
        ctx.beginPath();
        ctx.ellipse(0, 0, rr, rr * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#f7c957';
        ctx.lineWidth = Math.max(2, Math.min(8, 6 * center.s));
        ctx.beginPath();
        ctx.ellipse(0, 0, rr, rr * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      drawPoly3D(ctx, c, [[lm.x - 5, lm.y + 16, lm.z], [lm.x + 5, lm.y + 16, lm.z], [lm.x + 18, lm.y + 106, lm.z - 8]], '#f5c258', ink, 1.8);
    } else if (lm.kind === 'depot') {
      drawBox3D(ctx, c, lm.x, lm.y - 2, lm.z, 26, 14, 18, '#287a6a', '#f2e8cd', '#d5c7a1', ink, 1.6);
      // Full 4-face pitched pyramid roof so depot looks solid from every camera angle!
      const rw = 15;
      const rd = 11;
      const ry = lm.y + 12;
      const apex = [lm.x, lm.y + 23, lm.z];
      const roofFaces = [
        { pts: [[lm.x - rw, ry, lm.z + rd], [lm.x + rw, ry, lm.z + rd], apex], n: [0, 0.65, 0.76], cp: [lm.x, ry + 4, lm.z + rd * 0.5], fill: '#287f6e' },
        { pts: [[lm.x + rw, ry, lm.z - rd], [lm.x - rw, ry, lm.z - rd], apex], n: [0, 0.65, -0.76], cp: [lm.x, ry + 4, lm.z - rd * 0.5], fill: '#1f6356' },
        { pts: [[lm.x - rw, ry, lm.z - rd], [lm.x - rw, ry, lm.z + rd], apex], n: [-0.76, 0.65, 0], cp: [lm.x - rw * 0.5, ry + 4, lm.z], fill: '#216c5e' },
        { pts: [[lm.x + rw, ry, lm.z + rd], [lm.x + rw, ry, lm.z - rd], apex], n: [0.76, 0.65, 0], cp: [lm.x + rw * 0.5, ry + 4, lm.z], fill: '#2e8e7b' },
      ];
      const visR = roofFaces.filter((f) => f.n[0] * (c.x - f.cp[0]) + f.n[1] * (c.y - f.cp[1]) + f.n[2] * (c.z - f.cp[2]) > 0);
      visR.sort((a, b) => (c.x - b.cp[0]) ** 2 + (c.z - b.cp[2]) ** 2 - ((c.x - a.cp[0]) ** 2 + (c.z - a.cp[2]) ** 2));
      for (let i = 0; i < visR.length; i++) drawPoly3D(ctx, c, visR[i].pts, visR[i].fill, ink, 1.6);
      drawBox3D(ctx, c, lm.x, lm.y + 18, lm.z, 6.5, 30, 6.5, lit, main, dark, ink, 1.5);
      const tip = project(c, lm.x, lm.y + 48, lm.z);
      if (tip) {
        const arm = Math.min(36, Math.max(8, 18 * tip.s));
        ctx.save();
        ctx.translate(tip.sx, tip.sy);
        ctx.rotate(time * 1.15);
        for (let b = 0; b < 3; b++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.fillStyle = b === 0 ? '#f08a24' : '#f5c258';
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(arm, -arm * 0.22);
          ctx.lineTo(arm * 0.72, arm * 0.2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (lm.kind === 'bridge') {
      drawBox3D(ctx, c, lm.x - 42, lm.y - 18, lm.z, 9, 76, 12, '#7d8e9f', main, dark, ink, 1.6);
      drawBox3D(ctx, c, lm.x + 42, lm.y - 18, lm.z, 9, 76, 12, '#7d8e9f', main, dark, ink, 1.6);
      drawBox3D(ctx, c, lm.x, lm.y + 8, lm.z, 112, 6, 16, '#efe3c2', '#4a5562', '#35404d', ink, 1.6);
      drawLine3D(ctx, c, lm.x - 42, lm.y + 56, lm.z, lm.x, lm.y + 20, lm.z, '#f08a24', 2.4);
      drawLine3D(ctx, c, lm.x + 42, lm.y + 56, lm.z, lm.x, lm.y + 20, lm.z, '#f08a24', 2.4);
    } else if (lm.kind === 'kilns') {
      const domes = [[-16, -6, 22, 26], [4, 4, 28, 36], [20, -4, 18, 22]];
      for (let i = 0; i < domes.length; i++) {
        const [ox, oz, w, h] = domes[i];
        drawBox3D(ctx, c, lm.x + ox, lm.y - 2, lm.z + oz, w, h, w, '#fff7e0', main, '#c9bda0', ink, 1.5);
        drawBox3D(ctx, c, lm.x + ox, lm.y + h - 2, lm.z + oz, w * 0.52, h * 0.35, w * 0.52, '#d96b3b', '#f2e8cd', '#c4b898', ink, 1.4);
      }
    } else {
      drawBox3D(ctx, c, lm.x, lm.y - 2, lm.z, 22, 16, 22, '#69b6e6', '#e0f0f8', '#9ec0d4', ink, 1.5);
      drawBox3D(ctx, c, lm.x, lm.y + 14, lm.z, 5, 44, 5, '#f08a24', '#f08a24', '#c96518', ink, 1.4);
    }

    if (isTarget) drawTargetGroundBeacon(ctx, c, lm, time);
  }

  function drawLandmarkBadgesOverlay(ctx, c, landmarks, targetLandmarkId, lang) {
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const isTarget = lm.id === targetLandmarkId;
      const topPos = [lm.x, lm.y + lm.height + 28, lm.z];
      const labelP = project(c, topPos[0], topPos[1], topPos[2]);
      if (!labelP) continue;
      if (!isTarget && (labelP.z > 980 || labelP.z < 75)) continue;

      // Suppress floating badges when a ridge cleanly blocks line-of-sight!
      const occluded = isOccludedByTerrain(c, topPos[0], topPos[1], topPos[2]);
      if (occluded && !isTarget) continue;

      const dMeters = Math.round(Math.hypot(lm.x - c.x, lm.z - c.z));
      const shortName = getLandmarkText(lm, lang).shortName;
      ctx.save();
      if (occluded) ctx.globalAlpha = 0.62;
      ctx.font = `800 ${isTarget ? 12 : 11}px "Trebuchet MS", system-ui, sans-serif`;
      const tag = `${lm.resonated ? '✔ ' : isTarget ? '◆ ' : ''}${shortName}  ${dMeters}m`;
      const tw = ctx.measureText(tag).width + 14;
      const bx = Math.max(16, Math.min(c.width - tw - 220, labelP.sx - tw * 0.5));
      const by = Math.max(92, Math.min(c.height - 155, labelP.sy - 18));
      ctx.fillStyle = isTarget ? 'rgba(23, 35, 44, 0.94)' : 'rgba(247, 241, 224, 0.9)';
      ctx.strokeStyle = lm.resonated ? '#3de0d2' : isTarget ? '#ffcb47' : '#17232c';
      ctx.lineWidth = isTarget ? 2 : 1.4;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 20, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isTarget ? '#fffaf0' : '#17232c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + tw * 0.5, by + 10.5);

      if (isTarget && !occluded && dMeters < 220) {
        const pP = project(c, lm.x, lm.y + lm.height + 48, lm.z);
        if (pP) {
          const prompt = lang === 'zh' ? '按 [Q] 唤醒共鸣 · [F] 对话' : '[Q] RESONATE · [F] TALK';
          ctx.font = '900 11px "Trebuchet MS", system-ui, sans-serif';
          const pw = ctx.measureText(prompt).width + 16;
          const px = Math.max(16, Math.min(c.width - pw - 16, pP.sx - pw * 0.5));
          const py = Math.max(66, Math.min(c.height - 180, pP.sy - 20));
          ctx.fillStyle = '#ffcb47';
          ctx.strokeStyle = '#17232c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(px, py, pw, 22, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#17232c';
          ctx.fillText(prompt, px + pw * 0.5, py + 11.5);
        }
      }
      ctx.restore();
    }
  }

  // Solid 4-face 3D gable expedition tent with entrance flap & projecting ridgepole.
  function drawCampTent(ctx, c, camp) {
    const yaw = camp.tentYaw ?? 0;
    const basis = makeBasis(yaw);
    const pt = (lx, ly, lz) => [
      camp.tentX + basis.rx * lx + basis.ux * ly + basis.fx * lz,
      camp.tentY + ly,
      camp.tentZ + basis.rz * lx + basis.uz * ly + basis.fz * lz,
    ];
    const hw = 4.6;
    const hd = 5.4;
    const ridgeH = 6.9;

    const pBase = project(c, camp.tentX, camp.tentY, camp.tentZ);
    if (pBase) {
      ctx.fillStyle = 'rgba(18, 28, 36, 0.25)';
      ctx.beginPath();
      ctx.ellipse(pBase.sx, pBase.sy, Math.max(8, 5.8 * pBase.s), Math.max(3, 2.3 * pBase.s), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const faces = [
      { pts: [pt(-hw, 0, -hd), pt(-hw, 0, hd), pt(0, ridgeH, hd), pt(0, ridgeH, -hd)], n: [-basis.rx * 0.85, 0.52, -basis.rz * 0.85], cp: pt(-hw * 0.5, ridgeH * 0.5, 0), fill: '#f4ebd4' },
      { pts: [pt(hw, 0, hd), pt(hw, 0, -hd), pt(0, ridgeH, -hd), pt(0, ridgeH, hd)], n: [basis.rx * 0.85, 0.52, basis.rz * 0.85], cp: pt(hw * 0.5, ridgeH * 0.5, 0), fill: '#d96b3b' },
      { pts: [pt(-hw, 0, hd), pt(hw, 0, hd), pt(0, ridgeH, hd)], n: [basis.fx, 0, basis.fz], cp: pt(0, ridgeH * 0.4, hd), fill: '#e8dcc0', isFront: true },
      { pts: [pt(hw, 0, -hd), pt(-hw, 0, -hd), pt(0, ridgeH, -hd)], n: [-basis.fx, 0, -basis.fz], cp: pt(0, ridgeH * 0.4, -hd), fill: '#c45e32' },
    ];
    const vis = [];
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      const vx = c.x - f.cp[0];
      const vy = c.y - f.cp[1];
      const vz = c.z - f.cp[2];
      if (f.n[0] * vx + f.n[1] * vy + f.n[2] * vz > 0) {
        vis.push({ f, dSq: vx * vx + vy * vy + vz * vz });
      }
    }
    vis.sort((a, b) => b.dSq - a.dSq);
    for (let i = 0; i < vis.length; i++) {
      drawPoly3D(ctx, c, vis[i].f.pts, vis[i].f.fill, '#17232c', 1.5);
      if (vis[i].f.isFront) {
        drawPoly3D(ctx, c, [pt(-1.7, 0, hd + 0.08), pt(1.7, 0, hd + 0.08), pt(0, 4.1, hd + 0.08)], '#28221e', '#17232c', 1.2);
      }
    }
    // Projecting wooden ridgepole.
    drawLine3D(ctx, c, ...pt(0, ridgeH, -hd - 0.9), ...pt(0, ridgeH, hd + 0.9), '#4a3321', 2.4);
  }

  // Campfire: 6-stone ring, crossed logs, warm 2-tone flickering flame & ember glow.
  function drawCampFire(ctx, c, camp, time) {
    const fp = project(c, camp.fireX, camp.fireY + 0.5, camp.fireZ);
    if (!fp) return;
    const s = fp.s;
    const flk = 0.88 + Math.sin(time * 9.5 + camp.fireX) * 0.14;

    const halo = ctx.createRadialGradient(fp.sx, fp.sy, 1, fp.sx, fp.sy, Math.min(36, Math.max(8, 4.8 * s * flk)));
    halo.addColorStop(0, 'rgba(255, 196, 86, 0.72)');
    halo.addColorStop(1, 'rgba(255, 108, 36, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(fp.sx, fp.sy, Math.min(36, Math.max(8, 4.8 * s * flk)), 0, Math.PI * 2);
    ctx.fill();

    // 6-stone fire ring.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = project(c, camp.fireX + Math.cos(a) * 1.45, camp.fireY + 0.35, camp.fireZ + Math.sin(a) * 1.45);
      if (sp) {
        ctx.fillStyle = i % 2 === 0 ? '#78716c' : '#57534e';
        ctx.strokeStyle = '#17232c';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.ellipse(sp.sx, sp.sy, Math.max(2, 0.52 * sp.s), Math.max(1.5, 0.36 * sp.s), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    // Crossed timber logs.
    drawLine3D(ctx, c, camp.fireX - 1.0, camp.fireY + 0.35, camp.fireZ - 0.7, camp.fireX + 1.0, camp.fireY + 0.55, camp.fireZ + 0.7, '#4e3523', Math.max(2, 0.36 * s));
    drawLine3D(ctx, c, camp.fireX + 1.0, camp.fireY + 0.35, camp.fireZ - 0.7, camp.fireX - 1.0, camp.fireY + 0.55, camp.fireZ + 0.7, '#3d291b', Math.max(2, 0.36 * s));

    // 2-tone flickering flame.
    const fr = Math.min(16, Math.max(3.5, 2.2 * s * flk));
    ctx.fillStyle = '#ff7b29';
    ctx.beginPath();
    ctx.moveTo(fp.sx - fr * 0.52, fp.sy + fr * 0.25);
    ctx.quadraticCurveTo(fp.sx - fr * 0.35, fp.sy - fr * 0.55, fp.sx, fp.sy - fr * 1.25);
    ctx.quadraticCurveTo(fp.sx + fr * 0.35, fp.sy - fr * 0.55, fp.sx + fr * 0.52, fp.sy + fr * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.moveTo(fp.sx - fr * 0.26, fp.sy + fr * 0.18);
    ctx.lineTo(fp.sx, fp.sy - fr * 0.75);
    ctx.lineTo(fp.sx + fr * 0.26, fp.sy + fr * 0.18);
    ctx.closePath();
    ctx.fill();
  }

  function drawWindGate(ctx, c, gate, time) {
    const p = project(c, gate.x, gate.y, gate.z);
    if (!p || p.z > 680) return;
    const rx = Math.cos(gate.yaw);
    const rz = -Math.sin(gate.yaw);
    const span = 14;
    const h = 22;
    const lx = gate.x - rx * span;
    const lz = gate.z - rz * span;
    const rpx = gate.x + rx * span;
    const rpz = gate.z + rz * span;
    const color = gate.triggered ? '#3de0d2' : '#f08a24';
    const prevCap = ctx.lineCap;
    ctx.lineCap = 'butt';
    drawOrientedBox3D(ctx, c, lx, gate.y + h * 0.5, lz, 2.2, h, 2.2, makeBasis(gate.yaw), '#524234', '#382c22', '#261d17', null, '#17232c', 1.3);
    drawOrientedBox3D(ctx, c, rpx, gate.y + h * 0.5, rpz, 2.2, h, 2.2, makeBasis(gate.yaw), '#524234', '#382c22', '#261d17', null, '#17232c', 1.3);
    drawOrientedBox3D(ctx, c, gate.x, gate.y + h + 0.6, gate.z, span * 2 + 3.4, 2.2, 2.8, makeBasis(gate.yaw), color, color, '#17232c', null, '#17232c', 1.4);
    ctx.lineCap = prevCap;

    const top = project(c, gate.x, gate.y + h + 3.5, gate.z);
    if (top) {
      const arm = Math.min(20, Math.max(5, 6.2 * top.s));
      ctx.save();
      ctx.translate(top.sx, top.sy);
      ctx.rotate(gate.spin);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI * 0.5);
        ctx.fillStyle = i % 2 === 0 ? color : '#fff7e0';
        ctx.strokeStyle = '#17232c';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(arm, -arm * 0.28);
        ctx.lineTo(arm * 0.85, arm * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    const wave = Math.sin(time * 4 + gate.index) * 0.1 + 0.22;
    drawPoly3D(ctx, c, [
      [lx, gate.y + 4, lz], [rpx, gate.y + 4, rpz],
      [rpx, gate.y + h - 1, rpz], [lx, gate.y + h - 1, lz],
    ], gate.triggered ? `rgba(61,224,210,${wave})` : `rgba(255,198,66,${wave * 0.75})`, null, 0);
  }

  function drawStoneCircle(ctx, c, sc, time) {
    const p = project(c, sc.x, sc.y, sc.z);
    if (!p || p.z > 650) return;
    const runeColor = sc.activated ? '#49f0df' : '#ffcb47';
    const segs = 18;
    ctx.save();
    ctx.strokeStyle = runeColor;
    ctx.globalAlpha = sc.activated ? 0.75 : 0.48 + Math.sin(time * 3 + sc.index) * 0.2;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    let started = false;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const pr = project(c, sc.x + Math.cos(ang) * 14, sc.y + 0.6, sc.z + Math.sin(ang) * 14);
      if (!pr) { started = false; continue; }
      if (!started) { ctx.moveTo(pr.sx, pr.sy); started = true; }
      else ctx.lineTo(pr.sx, pr.sy);
    }
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + sc.index * 0.5;
      const sx = sc.x + Math.cos(ang) * 11;
      const sz = sc.z + Math.sin(ang) * 11;
      drawBox3D(ctx, c, sx, sc.y, sz, 3.8, 12 + (i % 2) * 3, 3.8, '#8a7ca8', '#564d6d', '#3a344d', '#17232c', 1.4);
      const gp = project(c, sx, sc.y + 9 + (i % 2) * 2, sz);
      if (gp) {
        ctx.fillStyle = runeColor;
        ctx.beginPath();
        ctx.arc(gp.sx, gp.sy, Math.min(6, Math.max(2, 1.8 * gp.s)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 15 handcrafted 3D biome flora variants (3 distinct silhouettes per biome!).
  function drawFlora(ctx, c, item, time) {
    const p = project(c, item.x, item.y, item.z);
    if (!p || p.z > 860 || p.z < 12) return;
    const sc = item.scale;
    const v = item.variant % 3;
    const r = Math.min(34, Math.max(3, 7.6 * sc * p.s));
    const ink = 'rgba(23, 35, 44, 0.72)';

    // Contact shadow disc.
    ctx.fillStyle = 'rgba(18, 28, 36, 0.2)';
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, r * 0.92, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    if (item.biomeId === 'verdigris') {
      if (v === 0) {
        // Branching banyan with buttress roots + 3-layer emerald puffs.
        const top = project(c, item.x, item.y + 16 * sc, item.z);
        if (!top) return;
        const forkL = project(c, item.x - 4.2 * sc, item.y + 13 * sc, item.z + 1);
        const forkR = project(c, item.x + 4.4 * sc, item.y + 12.5 * sc, item.z - 1);
        ctx.strokeStyle = '#3b2b1e';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2, 3.0 * p.s);
        ctx.beginPath();
        ctx.moveTo(p.sx - r * 0.22, p.sy);
        ctx.lineTo(p.sx, (p.sy + top.sy) * 0.52);
        ctx.moveTo(p.sx + r * 0.22, p.sy);
        ctx.lineTo(p.sx, (p.sy + top.sy) * 0.52);
        ctx.lineTo(top.sx, top.sy);
        ctx.stroke();
        ctx.lineWidth = Math.max(1.4, 1.8 * p.s);
        if (forkL) { ctx.beginPath(); ctx.moveTo(p.sx, (p.sy + top.sy) * 0.45); ctx.lineTo(forkL.sx, forkL.sy); ctx.stroke(); }
        if (forkR) { ctx.beginPath(); ctx.moveTo(p.sx, (p.sy + top.sy) * 0.45); ctx.lineTo(forkR.sx, forkR.sy); ctx.stroke(); }

        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.2;
        ctx.fillStyle = '#1f5e4d';
        ctx.beginPath();
        ctx.arc(top.sx + r * 0.28, top.sy + r * 0.14, r * 0.82, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#2d8b6f';
        ctx.beginPath();
        ctx.arc(top.sx - r * 0.35, top.sy + r * 0.08, r * 0.68, 0, Math.PI * 2);
        ctx.arc(top.sx, top.sy - r * 0.25, r * 0.86, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(218, 250, 214, 0.36)';
        ctx.beginPath();
        ctx.arc(top.sx - r * 0.24, top.sy - r * 0.52, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
      } else if (v === 1) {
        // Twin tapered jade cypress pair.
        const drawCypress = (ox, oz, hMul, wMul) => {
          const bp = project(c, item.x + ox, item.y, item.z + oz);
          const tp = project(c, item.x + ox, item.y + 21 * sc * hMul, item.z + oz);
          if (!bp || !tp) return;
          ctx.strokeStyle = '#382a20';
          ctx.lineWidth = Math.max(1.4, 2.0 * p.s);
          ctx.beginPath(); ctx.moveTo(bp.sx, bp.sy); ctx.lineTo(tp.sx, tp.sy + r * 0.4); ctx.stroke();
          ctx.fillStyle = '#206354';
          ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(tp.sx, tp.sy - r * 0.6);
          ctx.quadraticCurveTo(tp.sx + r * 0.52 * wMul, (tp.sy + bp.sy) * 0.5, bp.sx + r * 0.28 * wMul, bp.sy - r * 0.25);
          ctx.lineTo(bp.sx - r * 0.28 * wMul, bp.sy - r * 0.25);
          ctx.quadraticCurveTo(tp.sx - r * 0.52 * wMul, (tp.sy + bp.sy) * 0.5, tp.sx, tp.sy - r * 0.6);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = 'rgba(130, 224, 182, 0.3)';
          ctx.beginPath();
          ctx.moveTo(tp.sx, tp.sy - r * 0.5);
          ctx.lineTo(tp.sx - r * 0.22 * wMul, bp.sy - r * 0.4);
          ctx.lineTo(tp.sx - r * 0.04, bp.sy - r * 0.4);
          ctx.closePath(); ctx.fill();
        };
        drawCypress(-2.2 * sc, -1.2 * sc, 0.78, 0.78);
        drawCypress(1.8 * sc, 1.0 * sc, 1.05, 0.92);
      } else {
        // Mossy boulder cluster + flowering shrubs.
        ctx.fillStyle = '#6d7874'; ctx.strokeStyle = ink; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(p.sx - r * 0.25, p.sy - r * 0.16, r * 0.62, r * 0.38, -0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#4c9973';
        ctx.beginPath(); ctx.arc(p.sx + r * 0.35, p.sy - r * 0.28, r * 0.44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#62b386';
        ctx.beginPath(); ctx.arc(p.sx - r * 0.18, p.sy - r * 0.44, r * 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffcf56';
        ctx.beginPath();
        ctx.arc(p.sx + r * 0.22, p.sy - r * 0.46, Math.max(1.4, r * 0.12), 0, Math.PI * 2);
        ctx.arc(p.sx + r * 0.5, p.sy - r * 0.32, Math.max(1.4, r * 0.11), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (item.biomeId === 'amber') {
      if (v === 0) {
        // Silver birch with horizontal dark lenticels + 4 golden-amber puffs.
        const top = project(c, item.x, item.y + 18 * sc, item.z);
        if (!top) return;
        ctx.strokeStyle = '#f2ede2'; ctx.lineWidth = Math.max(2, 2.8 * p.s);
        ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(top.sx, top.sy); ctx.stroke();
        ctx.strokeStyle = '#332e2a'; ctx.lineWidth = Math.max(1, 1.3 * p.s);
        for (let k = 1; k <= 4; k++) {
          const t = k / 5;
          const lx = p.sx + (top.sx - p.sx) * t;
          const ly = p.sy + (top.sy - p.sy) * t;
          ctx.beginPath(); ctx.moveTo(lx - r * 0.1, ly); ctx.lineTo(lx + r * 0.1, ly); ctx.stroke();
        }
        ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        ctx.fillStyle = '#d98c24';
        ctx.beginPath(); ctx.arc(top.sx + r * 0.38, top.sy + r * 0.2, r * 0.58, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f0b13a';
        ctx.beginPath();
        ctx.arc(top.sx - r * 0.38, top.sy + r * 0.14, r * 0.62, 0, Math.PI * 2);
        ctx.arc(top.sx, top.sy - r * 0.32, r * 0.74, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffe082';
        ctx.beginPath(); ctx.arc(top.sx - r * 0.16, top.sy - r * 0.48, r * 0.34, 0, Math.PI * 2); ctx.fill();
      } else if (v === 1) {
        // Leaning twin birch pair.
        const drawLean = (ox, lean, hMul, col) => {
          const bp = project(c, item.x + ox, item.y, item.z);
          const tp = project(c, item.x + ox + lean, item.y + 17 * sc * hMul, item.z);
          if (!bp || !tp) return;
          ctx.strokeStyle = '#efe9dc'; ctx.lineWidth = Math.max(1.8, 2.2 * p.s);
          ctx.beginPath(); ctx.moveTo(bp.sx, bp.sy); ctx.quadraticCurveTo((bp.sx + tp.sx) * 0.5 - lean * 0.1, (bp.sy + tp.sy) * 0.5, tp.sx, tp.sy); ctx.stroke();
          ctx.fillStyle = col; ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.arc(tp.sx, tp.sy - r * 0.15, r * 0.66, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        };
        drawLean(-1.8 * sc, -4.2 * sc, 0.85, '#df9a2c');
        drawLean(1.6 * sc, 3.6 * sc, 1.05, '#f5c24c');
      } else {
        // Pampas plume grass arching cream tufts beside a warm sandstone rock.
        ctx.fillStyle = '#b88b58'; ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.ellipse(p.sx + r * 0.25, p.sy - r * 0.15, r * 0.52, r * 0.34, 0.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        const sway = Math.sin(time * 2.5 + item.x * 0.1) * r * 0.12;
        for (let i = -2; i <= 2; i++) {
          ctx.strokeStyle = '#d9b562'; ctx.lineWidth = Math.max(1.2, 0.2 * r);
          ctx.beginPath();
          ctx.moveTo(p.sx - r * 0.2 + i * r * 0.08, p.sy);
          ctx.quadraticCurveTo(p.sx + i * r * 0.22, p.sy - r * 0.65, p.sx + i * r * 0.36 + sway, p.sy - r * 1.12);
          ctx.stroke();
          ctx.fillStyle = '#fff3d1';
          ctx.beginPath();
          ctx.ellipse(p.sx + i * r * 0.36 + sway, p.sy - r * 1.12, Math.max(1.8, r * 0.13), Math.max(3, r * 0.26), i * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (item.biomeId === 'cinnabar') {
      if (v === 0) {
        // Flat-topped canyon acacia with forked limbs.
        const top = project(c, item.x, item.y + 15 * sc, item.z);
        if (!top) return;
        ctx.strokeStyle = '#472c22'; ctx.lineWidth = Math.max(1.8, 2.5 * p.s);
        ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(top.sx - r * 0.3, top.sy + r * 0.2); ctx.moveTo(p.sx, (p.sy + top.sy) * 0.52); ctx.lineTo(top.sx + r * 0.38, top.sy + r * 0.18); ctx.stroke();
        ctx.fillStyle = '#8c4c30'; ctx.strokeStyle = ink; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(top.sx, top.sy, r * 1.32, r * 0.42, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c47943';
        ctx.beginPath(); ctx.ellipse(top.sx - r * 0.14, top.sy - r * 0.16, r * 0.92, r * 0.24, 0, 0, Math.PI * 2); ctx.fill();
      } else if (v === 1) {
        // 3-tier stacked sandstone hoodoo spire.
        drawBox3D(ctx, c, item.x, item.y, item.z, 5.2 * sc, 6.2 * sc, 5.2 * sc, '#d6784c', '#b55132', '#8a3922', ink, 1.2);
        drawBox3D(ctx, c, item.x, item.y + 6.2 * sc, item.z, 3.2 * sc, 5.8 * sc, 3.2 * sc, '#e69b5a', '#c9683c', '#994726', ink, 1.2);
        drawBox3D(ctx, c, item.x, item.y + 12.0 * sc, item.z, 5.8 * sc, 2.8 * sc, 5.4 * sc, '#f2ca8c', '#d87b45', '#ab572c', ink, 1.3);
      } else {
        // Spiky blue-agave rosette beside a red canyon boulder.
        ctx.fillStyle = '#9e432c'; ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.ellipse(p.sx + r * 0.35, p.sy - r * 0.12, r * 0.52, r * 0.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        for (let b = -3; b <= 3; b++) {
          const ang = -Math.PI * 0.5 + b * 0.34;
          const len = r * (0.98 - Math.abs(b) * 0.08);
          ctx.fillStyle = b % 2 === 0 ? '#3a8b8c' : '#2a6b6e';
          ctx.beginPath();
          ctx.moveTo(p.sx - r * 0.18 - Math.sin(ang) * r * 0.14, p.sy);
          ctx.lineTo(p.sx - r * 0.18 + Math.cos(ang) * len, p.sy + Math.sin(ang) * len);
          ctx.lineTo(p.sx - r * 0.18 + Math.sin(ang) * r * 0.14, p.sy);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }
    } else if (item.biomeId === 'cobalt') {
      if (v === 0) {
        // Weeping marsh-willow with swaying cyan-teal frond curtains.
        const top = project(c, item.x, item.y + 16 * sc, item.z);
        if (!top) return;
        ctx.strokeStyle = '#31424c'; ctx.lineWidth = Math.max(1.8, 2.6 * p.s);
        ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.quadraticCurveTo(p.sx + r * 0.3, (p.sy + top.sy) * 0.5, top.sx, top.sy); ctx.stroke();
        ctx.fillStyle = '#3f99a3'; ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.ellipse(top.sx, top.sy - r * 0.12, r * 1.0, r * 0.65, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        const sway = Math.sin(time * 2.2 + item.x) * r * 0.14;
        ctx.strokeStyle = '#6ed2d9'; ctx.lineWidth = Math.max(1.2, 0.16 * r);
        for (let k = -3; k <= 3; k++) {
          ctx.beginPath();
          ctx.moveTo(top.sx + k * r * 0.24, top.sy + r * 0.1);
          ctx.quadraticCurveTo(top.sx + k * r * 0.28 + sway, top.sy + r * 0.65, top.sx + k * r * 0.25 + sway * 1.4, top.sy + r * 1.15);
          ctx.stroke();
        }
      } else if (v === 1) {
        // Cattail reeds cluster + water ripple ring.
        ctx.strokeStyle = 'rgba(205, 244, 255, 0.55)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(p.sx, p.sy, r * 0.85, r * 0.28, 0, 0, Math.PI * 2); ctx.stroke();
        for (let k = -2; k <= 2; k++) {
          const rxOff = k * r * 0.22;
          const rh = r * (0.95 + (k % 2 === 0 ? 0.22 : 0));
          ctx.strokeStyle = '#336b63'; ctx.lineWidth = Math.max(1.2, 0.12 * r);
          ctx.beginPath(); ctx.moveTo(p.sx + rxOff, p.sy); ctx.lineTo(p.sx + rxOff * 1.15, p.sy - rh); ctx.stroke();
          if (Math.abs(k) <= 1) {
            ctx.fillStyle = '#5c3b28';
            ctx.beginPath(); ctx.ellipse(p.sx + rxOff * 1.15, p.sy - rh * 0.82, Math.max(1.6, r * 0.1), Math.max(3, r * 0.24), 0, 0, Math.PI * 2); ctx.fill();
          }
        }
      } else {
        // 3-prism cyan salt crystal cluster with bright specular facets.
        const drawShard = (dx, hMul, tilt, col) => {
          ctx.fillStyle = col; ctx.strokeStyle = '#1d4454'; ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(p.sx + dx - r * 0.22, p.sy);
          ctx.lineTo(p.sx + dx + tilt, p.sy - r * 1.45 * hMul);
          ctx.lineTo(p.sx + dx + r * 0.22, p.sy);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = 'rgba(235, 255, 255, 0.55)';
          ctx.beginPath();
          ctx.moveTo(p.sx + dx - r * 0.16, p.sy - r * 0.2);
          ctx.lineTo(p.sx + dx + tilt, p.sy - r * 1.4 * hMul);
          ctx.lineTo(p.sx + dx, p.sy - r * 0.2);
          ctx.closePath(); ctx.fill();
        };
        drawShard(-r * 0.32, 0.72, -r * 0.28, '#53c8e0');
        drawShard(r * 0.3, 0.65, r * 0.3, '#44b2cf');
        drawShard(0, 1.05, r * 0.05, '#7af0ff');
      }
    } else {
      // Amethyst alpine peak!
      if (v === 0) {
        // 4-tier snow-capped alpine spruce.
        const top = project(c, item.x, item.y + 21 * sc, item.z);
        if (!top) return;
        ctx.strokeStyle = '#2d2433'; ctx.lineWidth = Math.max(1.8, 2.5 * p.s);
        ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(top.sx, top.sy + r * 0.4); ctx.stroke();
        ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        for (let t = 3; t >= 0; t--) {
          const ty = top.sy + t * r * 0.42;
          const tw = r * (0.58 + t * 0.24);
          ctx.fillStyle = t === 0 ? '#eee9fa' : t % 2 === 0 ? '#685594' : '#4f3e78';
          ctx.beginPath();
          ctx.moveTo(top.sx, ty - r * 0.88);
          ctx.lineTo(top.sx + tw, ty + r * 0.36);
          ctx.lineTo(top.sx - tw, ty + r * 0.36);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          if (t > 0) {
            ctx.fillStyle = '#e8e2f8';
            ctx.beginPath();
            ctx.moveTo(top.sx, ty - r * 0.84);
            ctx.lineTo(top.sx + tw * 0.45, ty - r * 0.34);
            ctx.lineTo(top.sx - tw * 0.45, ty - r * 0.34);
            ctx.closePath(); ctx.fill();
          }
        }
      } else if (v === 1) {
        // Twin alpine firs.
        const drawFir = (ox, hMul, col) => {
          const bp = project(c, item.x + ox, item.y, item.z);
          const tp = project(c, item.x + ox, item.y + 19 * sc * hMul, item.z);
          if (!bp || !tp) return;
          ctx.strokeStyle = '#2d2433'; ctx.lineWidth = Math.max(1.5, 2.0 * p.s);
          ctx.beginPath(); ctx.moveTo(bp.sx, bp.sy); ctx.lineTo(tp.sx, tp.sy + r * 0.4); ctx.stroke();
          ctx.strokeStyle = ink; ctx.lineWidth = 1.0;
          for (let t = 2; t >= 0; t--) {
            const ty = tp.sy + t * r * 0.42;
            const tw = r * (0.48 + t * 0.22) * hMul;
            ctx.fillStyle = t === 0 ? '#dcd4f5' : col;
            ctx.beginPath();
            ctx.moveTo(tp.sx, ty - r * 0.72);
            ctx.lineTo(tp.sx + tw, ty + r * 0.32);
            ctx.lineTo(tp.sx - tw, ty + r * 0.32);
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
        };
        drawFir(-2.4 * sc, 0.78, '#5c4b85');
        drawFir(1.8 * sc, 1.04, '#705da3');
      } else {
        // Amethyst geode crystal shards nestled in dark basalt.
        ctx.fillStyle = '#363242'; ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.ellipse(p.sx, p.sy - r * 0.14, r * 0.78, r * 0.36, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        const shards = [[-r * 0.28, 0.75, -r * 0.22, '#9b6bff'], [r * 0.26, 0.68, r * 0.26, '#8450f0'], [0, 1.12, 0, '#c89eff']];
        for (let i = 0; i < shards.length; i++) {
          const [dx, hm, tilt, col] = shards[i];
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(p.sx + dx - r * 0.2, p.sy - r * 0.12);
          ctx.lineTo(p.sx + dx + tilt, p.sy - r * 1.25 * hm);
          ctx.lineTo(p.sx + dx + r * 0.2, p.sy - r * 0.12);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }
    }
  }

  function drawMicroDetail(ctx, c, m) {
    const p = project(c, m.x, m.y, m.z);
    if (!p || p.z > 145 || p.sx < -20 || p.sx > c.width + 20) return;
    const sc = Math.min(10, Math.max(2, p.s * 0.8));
    if (m.biomeId === 'cinnabar') {
      ctx.fillStyle = '#9e432c';
      ctx.beginPath();
      ctx.ellipse(p.sx, p.sy, sc * 1.1, sc * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (m.biomeId === 'cobalt') {
      ctx.fillStyle = '#8ef0ff';
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy - sc * 1.6);
      ctx.lineTo(p.sx + sc * 0.55, p.sy);
      ctx.lineTo(p.sx - sc * 0.55, p.sy);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = m.biomeId === 'amber' ? '#f5cf64' : '#76d9a8';
      ctx.lineWidth = Math.max(1.2, sc * 0.28);
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(p.sx - sc * 0.45, p.sy - sc * 1.2);
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(p.sx + sc * 0.45, p.sy - sc * 1.0);
      ctx.stroke();
      if (m.h > 0.9) {
        ctx.fillStyle = m.biomeId === 'amber' ? '#fff7d6' : '#ffcf56';
        ctx.beginPath();
        ctx.arc(p.sx, p.sy - sc * 1.25, Math.max(1.6, sc * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawPennant(ctx, c, pn, time) {
    const p = project(c, pn.x, pn.y, pn.z);
    if (!p || p.z > 650) return;
    const t = project(c, pn.x, pn.y + 8.5, pn.z);
    if (!t) return;
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = Math.max(1.2, 1.8 * p.s);
    ctx.beginPath();
    ctx.moveTo(p.sx, p.sy);
    ctx.lineTo(t.sx, t.sy);
    ctx.stroke();
    const wave = Math.sin(time * 5 + pn.x * 0.1) * 3 * p.s;
    const fw = Math.max(4, 7 * p.s);
    ctx.fillStyle = pn.color;
    ctx.beginPath();
    ctx.moveTo(t.sx, t.sy);
    ctx.lineTo(t.sx + fw, t.sy + 2.5 * p.s + wave);
    ctx.lineTo(t.sx, t.sy + 5.5 * p.s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawCache(ctx, c, cache, time) {
    if (cache.collected) return;
    const bob = Math.sin(time * 3.1 + cache.index) * 1.4;
    const p = project(c, cache.x, cache.y + 4.5 + bob, cache.z);
    if (!p || p.z > 620 || p.z < 12) return;
    const r = Math.min(12, Math.max(4, 7.2 * p.s));
    ctx.save();
    ctx.fillStyle = cache.revealed ? cache.hue : 'rgba(247, 241, 224, 0.78)';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(p.sx, p.sy - r * 1.4);
    ctx.lineTo(p.sx + r, p.sy);
    ctx.lineTo(p.sx, p.sy + r * 1.4);
    ctx.lineTo(p.sx - r, p.sy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawRouteSeg(ctx, c, item, time) {
    const seg = clipSegmentNearPlane(c, item.ax, item.ay + 1.8, item.az, item.bx, item.by + 1.8, item.bz);
    if (!seg) return;
    ctx.save();
    const glow = 0.72 + Math.sin(time * 5 - item.i * 0.65) * 0.25;
    ctx.strokeStyle = item.mode === 'tailwind' ? `rgba(61, 224, 210, ${glow})` : `rgba(255, 198, 66, ${glow})`;
    ctx.lineWidth = Math.min(9, Math.max(2.6, 5.4 * Math.min(seg[0].s, seg[1].s) * 0.52));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(seg[0].sx, seg[0].sy);
    ctx.lineTo(seg[1].sx, seg[1].sy);
    ctx.stroke();

    if (item.i % 5 === 0 && seg[0].z < 760 && seg[0].z > 48) {
      const p1 = seg[0];
      ctx.fillStyle = '#fff9df';
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 1.4;
      const r = Math.min(9.5, Math.max(3, 4.8 * p1.s * 0.45));
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy - r * 2.1);
      ctx.lineTo(p1.sx + r, p1.sy - r);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.lineTo(p1.sx - r, p1.sy - r);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEchoSeg(ctx, c, item) {
    const seg = clipSegmentNearPlane(c, item.ax, item.ay, item.az, item.bx, item.by, item.bz);
    if (!seg) return;
    ctx.save();
    ctx.strokeStyle = item.color;
    ctx.globalAlpha = item.alpha * 0.92;
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(seg[0].sx, seg[0].sy);
    ctx.lineTo(seg[1].sx, seg[1].sy);
    ctx.stroke();
    ctx.restore();
  }

  function drawWindRibbons(ctx, c, ribbons, time) {
    ctx.save();
    for (let i = 0; i < ribbons.length; i++) {
      const r = ribbons[i];
      const wind = sampleWindVector(r.x, r.z, time);
      const len = Math.hypot(wind.vx, wind.vz) || 1;
      const nx = wind.vx / len;
      const nz = wind.vz / len;
      const baseY = Math.max(WATER_LEVEL, sampleBasinElevation(r.x, r.z)) + r.alt;
      const fade = Math.sin(r.life * Math.PI);
      if (fade < 0.08) continue;
      ctx.strokeStyle = `rgba(248, 252, 255, ${(fade * 0.5).toFixed(2)})`;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      let started = false;
      for (let k = 0; k < 6; k++) {
        const t = k / 5;
        const pr = project(c, r.x - nx * r.length * t, baseY + Math.sin(t * Math.PI * 2 + r.phase + time * 2.2) * 3.2, r.z - nz * r.length * t);
        if (!pr) continue;
        if (!started) { ctx.moveTo(pr.sx, pr.sy); started = true; }
        else ctx.lineTo(pr.sx, pr.sy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFlocks(ctx, c, flocks, sky) {
    ctx.save();
    ctx.strokeStyle = sky.stars ? '#b8e8ff' : '#1d2d3a';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < flocks.length; i++) {
      const fl = flocks[i];
      for (let j = 0; j < fl.birds.length; j++) {
        const b = fl.birds[j];
        const bx = fl.x + Math.cos(b.angle) * b.radius;
        const bz = fl.z + Math.sin(b.angle) * b.radius;
        const by = fl.y + b.alt + Math.sin(b.wingPhase * 0.4) * 5;
        const pr = project(c, bx, by, bz);
        if (!pr || pr.z > 1100) continue;
        const span = Math.min(11, Math.max(3, 5 * pr.s));
        const flap = Math.sin(b.wingPhase) * span * 0.55;
        ctx.beginPath();
        ctx.moveTo(pr.sx - span, pr.sy + flap);
        ctx.lineTo(pr.sx, pr.sy - span * 0.25);
        ctx.lineTo(pr.sx + span, pr.sy + flap);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function render(ctx, width, height, state) {
    const c = makeCameraState(state.camera, width, height);
    const sky = SKY_PALETTES[state.timeOfDay ?? 'day'] ?? SKY_PALETTES.day;
    const sunDir = getSunVector(sky);
    const lang = state.lang ?? 'zh';

    drawSkyAndHorizon(ctx, c, sky, state.time);

    // Single unified occlusion painter's queue!
    const queue = [];

    // 1. Watertight concentric nested terrain rings snapped to 64m boundaries.
    const snapX = Math.floor(c.x / 64) * 64;
    const snapZ = Math.floor(c.z / 64) * 64;
    pushTerrainRing(queue, c, sky, sunDir, 64, 22, 8, snapX, snapZ, state.time);
    pushTerrainRing(queue, c, sky, sunDir, 32, 16, 6, snapX, snapZ, state.time);
    pushTerrainRing(queue, c, sky, sunDir, 16, 12, 0, snapX, snapZ, state.time);

    // 2. Micro-details inside 140m sorted with the terrain.
    const cell = 18;
    const minIx = Math.floor((c.x - 140) / cell);
    const maxIx = Math.ceil((c.x + 140) / cell);
    const minIz = Math.floor((c.z - 140) / cell);
    const maxIz = Math.ceil((c.z + 140) / cell);
    for (let ix = minIx; ix <= maxIx; ix++) {
      for (let iz = minIz; iz <= maxIz; iz++) {
        const h = hashCell(ix, iz);
        if (h < 0.62) continue;
        const wx = (ix + hashCell(iz, ix)) * cell;
        const wz = (iz + hashCell(ix + 11, iz - 7)) * cell;
        if (Math.hypot(wx - c.x, wz - c.z) > 140) continue;
        if (sampleRoadNetwork(wx, wz).factor > 0.25) continue;
        const wy = sampleBasinElevation(wx, wz);
        if (wy < WATER_LEVEL - 0.1) continue;
        const fwd = (wx - c.x) * c.fx + (wz - c.z) * c.fz;
        if (fwd < 2) continue;
        queue.push({
          kind: 'micro',
          sortDepth: dist3(c, wx, wy, wz) - 0.25,
          item: { x: wx, y: wy, z: wz, h, biomeId: classifyBiomeStratum(wx, wz, wy).id },
        });
      }
    }

    // 3. Per-segment route ribbon & echo ping rings so hill crests cleanly clip them!
    if (state.route && state.route.points.length > 1) {
      const rpts = state.route.points;
      for (let i = 0; i < rpts.length - 1; i++) {
        const a = rpts[i];
        const b = rpts[i + 1];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5 + 1.8;
        const mz = (a.z + b.z) * 0.5;
        if ((mx - c.x) * c.fx + (mz - c.z) * c.fz < -10) continue;
        queue.push({
          kind: 'routeSeg',
          sortDepth: dist3(c, mx, my, mz) + 0.45,
          item: { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, i, mode: state.route.mode },
        });
      }
    }

    for (let i = 0; i < state.echoPings.length; i++) {
      const p = state.echoPings[i];
      const segs = 40;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        const ax = p.x + Math.cos(a0) * p.radius;
        const az = p.z + Math.sin(a0) * p.radius;
        const bx = p.x + Math.cos(a1) * p.radius;
        const bz = p.z + Math.sin(a1) * p.radius;
        const ay = Math.max(WATER_LEVEL + 0.9, sampleBasinElevation(ax, az)) + 1.1;
        const by = Math.max(WATER_LEVEL + 0.9, sampleBasinElevation(bx, bz)) + 1.1;
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        if ((mx - c.x) * c.fx + (mz - c.z) * c.fz < -8) continue;
        queue.push({
          kind: 'echoSeg',
          sortDepth: dist3(c, mx, (ay + by) * 0.5, mz) - 0.4,
          item: { ax, ay, az, bx, by, bz, color: p.color, alpha: p.alpha },
        });
      }
    }

    // 4. Landmarks, Wind Gates, Stone Circles, separated Camp pieces, Flora, Pennants, Caches, Rig, Player.
    for (let i = 0; i < state.landmarks.length; i++) {
      const lm = state.landmarks[i];
      if ((lm.x - c.x) * c.fx + (lm.z - c.z) * c.fz < -lm.radius) continue;
      queue.push({ kind: 'landmark', sortDepth: dist3(c, lm.x, lm.y + 8, lm.z) - 0.5, item: lm });
    }
    if (state.activities) {
      for (let i = 0; i < state.activities.windGates.length; i++) {
        const g = state.activities.windGates[i];
        const d = dist3(c, g.x, g.y, g.z);
        if (d < 690 && (g.x - c.x) * c.fx + (g.z - c.z) * c.fz > 2) {
          queue.push({ kind: 'gate', sortDepth: d - 0.25, item: g });
        }
      }
      for (let i = 0; i < state.activities.stoneCircles.length; i++) {
        const sc = state.activities.stoneCircles[i];
        const d = dist3(c, sc.x, sc.y, sc.z);
        if (d < 660 && (sc.x - c.x) * c.fx + (sc.z - c.z) * c.fz > 2) {
          queue.push({ kind: 'chime', sortDepth: d - 0.25, item: sc });
        }
      }
      for (let i = 0; i < state.activities.camps.length; i++) {
        const cp = state.activities.camps[i];
        if (dist3(c, cp.tentX, cp.tentY, cp.tentZ) < 460 && (cp.tentX - c.x) * c.fx + (cp.tentZ - c.z) * c.fz > 2) {
          queue.push({ kind: 'campTent', sortDepth: dist3(c, cp.tentX, cp.tentY + 2, cp.tentZ) - 0.25, item: cp });
        }
        if (dist3(c, cp.fireX, cp.fireY, cp.fireZ) < 440 && (cp.fireX - c.x) * c.fx + (cp.fireZ - c.z) * c.fz > 2) {
          queue.push({ kind: 'campFire', sortDepth: dist3(c, cp.fireX, cp.fireY + 1, cp.fireZ) - 0.25, item: cp });
        }
        if (dist3(c, cp.keeperX, cp.keeperY, cp.keeperZ) < 440 && (cp.keeperX - c.x) * c.fx + (cp.keeperZ - c.z) * c.fz > 2) {
          queue.push({ kind: 'campKeeper', sortDepth: dist3(c, cp.keeperX, cp.keeperY + 2, cp.keeperZ) - 0.25, item: cp });
        }
      }
    }
    for (let i = 0; i < state.flora.length; i++) {
      const f = state.flora[i];
      const d = dist3(c, f.x, f.y, f.z);
      if (d < 860 && (f.x - c.x) * c.fx + (f.z - c.z) * c.fz > 2) {
        queue.push({ kind: 'flora', sortDepth: d - 0.2, item: f });
      }
    }
    for (let i = 0; i < state.pennants.length; i++) {
      const pn = state.pennants[i];
      const d = dist3(c, pn.x, pn.y, pn.z);
      if (d < 660 && (pn.x - c.x) * c.fx + (pn.z - c.z) * c.fz > 2) {
        queue.push({ kind: 'pennant', sortDepth: d - 0.2, item: pn });
      }
    }
    for (let i = 0; i < state.caches.length; i++) {
      const ch = state.caches[i];
      const d = dist3(c, ch.x, ch.y, ch.z);
      if (d < 620 && (ch.x - c.x) * c.fx + (ch.z - c.z) * c.fz > 2) {
        queue.push({ kind: 'cache', sortDepth: d - 0.25, item: ch });
      }
    }
    queue.push({ kind: 'rig', sortDepth: dist3(c, state.actors.rig.x, state.actors.rig.y + 2, state.actors.rig.z) - 0.75, item: state.actors.rig });
    if (state.actors.mode === 'foot') {
      queue.push({ kind: 'player', sortDepth: dist3(c, state.actors.player.x, state.actors.player.y + 2, state.actors.player.z) - 0.75, item: state.actors.player });
    }

    // Sort far-to-near in ONE unified pass!
    queue.sort((a, b) => b.sortDepth - a.sortDepth);

    const activePx = state.actors.mode === 'rig' ? state.actors.rig.x : state.actors.player.x;
    const activePz = state.actors.mode === 'rig' ? state.actors.rig.z : state.actors.player.z;

    for (let i = 0; i < queue.length; i++) {
      const o = queue[i];
      if (o.kind === 'quad') {
        const q = o.pts;
        ctx.beginPath();
        ctx.moveTo(q[0].sx, q[0].sy);
        for (let k = 1; k < q.length; k++) ctx.lineTo(q[k].sx, q[k].sy);
        ctx.closePath();
        ctx.fillStyle = o.fill;
        ctx.fill();
        if (o.stroke) {
          ctx.strokeStyle = o.stroke;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      } else if (o.kind === 'micro') {
        drawMicroDetail(ctx, c, o.item);
      } else if (o.kind === 'routeSeg') {
        drawRouteSeg(ctx, c, o.item, state.time);
      } else if (o.kind === 'echoSeg') {
        drawEchoSeg(ctx, c, o.item);
      } else if (o.kind === 'landmark') {
        drawLandmark(ctx, c, sky, o.item, state.time, o.item.id === state.targetLandmarkId);
      } else if (o.kind === 'gate') {
        drawWindGate(ctx, c, o.item, state.time);
      } else if (o.kind === 'chime') {
        drawStoneCircle(ctx, c, o.item, state.time);
      } else if (o.kind === 'campTent') {
        drawCampTent(ctx, c, o.item);
      } else if (o.kind === 'campFire') {
        drawCampFire(ctx, c, o.item, state.time);
      } else if (o.kind === 'campKeeper') {
        const kYaw = Math.atan2(activePx - o.item.keeperX, activePz - o.item.keeperZ);
        drawArticulatedCharacter3D(ctx, c, o.item.keeperX, o.item.keeperY, o.item.keeperZ, kYaw, {
          coatColor: o.item.cloakColor,
          hatColor: '#efe3c2',
          bandColor: '#f08a24',
          isKeeper: true,
        });
      } else if (o.kind === 'flora') {
        drawFlora(ctx, c, o.item, state.time);
      } else if (o.kind === 'pennant') {
        drawPennant(ctx, c, o.item, state.time);
      } else if (o.kind === 'cache') {
        drawCache(ctx, c, o.item, state.time);
      } else if (o.kind === 'rig') {
        drawWindSailRig(ctx, c, o.item, state.actors.player, state.actors.mode === 'rig', state.time);
      } else if (o.kind === 'player') {
        drawArticulatedCharacter3D(ctx, c, o.item.x, o.item.y, o.item.z, o.item.heading, {
          coatColor: '#2466a8',
          trimColor: '#d9a441',
          hatColor: '#efe3c2',
          bandColor: '#ff922b',
          stridePhase: o.item.stridePhase,
          speed: o.item.speed,
          scarf: o.item.scarf,
        });
      }
    }

    if (state.activities) drawFlocks(ctx, c, state.activities.flocks, sky);
    drawWindRibbons(ctx, c, state.windRibbons, state.time);

    for (let i = 0; i < state.actors.particles.length; i++) {
      const pt = state.actors.particles[i];
      const pr = project(c, pt.x, pt.y, pt.z);
      if (!pr) continue;
      ctx.globalAlpha = Math.max(0, (pt.life / pt.maxLife) * 0.52);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pr.sx, pr.sy, Math.min(18, Math.max(2, pt.size * pr.s * 0.52)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Occlusion-checked floating landmark name badges & action prompts.
    drawLandmarkBadgesOverlay(ctx, c, state.landmarks, state.targetLandmarkId, lang);
  }

  return { render };
}
