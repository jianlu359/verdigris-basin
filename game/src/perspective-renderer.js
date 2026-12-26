// Pure-Canvas 2D real-time 3D perspective engine:
// Atmospheric sky, sun rays, distant rim, dual-LOD cel-shaded heightfield with Cobalt mirror
// reflections, ink ridge contours, 8 multi-part megastructures, 3D route ribbons, echo rings,
// wind ribbons, Wind-Sail Rig, and Surveyor Lin with physics saffron scarf.

import {
  sampleBasinElevation,
  sampleRoadNetwork,
  getWorldBiomeColor,
  WATER_LEVEL,
  WORLD_HALF,
} from './terrain-strata.js';
import { sampleWindVector } from './wind-and-acoustics.js';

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

function shadeHex(hex, factor, hazeRgb = [235, 224, 200], hazeT = 0) {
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

const HAZE_RGB = [228, 220, 203];
const SUN_DIR = (() => {
  const x = -0.52;
  const y = 0.64;
  const z = -0.56;
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
})();

export function createPerspectiveRenderer() {
  // Precompute terrain cache lookup for crisp real-time performance.
  const gridCache = new Map();

  function sampleCached(ix, iz, step) {
    const key = `${step}:${ix}:${iz}`;
    let v = gridCache.get(key);
    if (!v) {
      const wx = ix * step;
      const wz = iz * step;
      const y = sampleBasinElevation(wx, wz);
      const road = sampleRoadNetwork(wx, wz);
      v = { x: wx, y, z: wz, road };
      if (gridCache.size > 16000) gridCache.clear();
      gridCache.set(key, v);
    }
    return v;
  }

  function makeCameraState(cam, width, height) {
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);

    // Camera forward vector looking from camera toward target.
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
    const cx = width * 0.5;
    const ch = height * 0.46;

    return {
      x: cam.x,
      y: cam.y,
      z: cam.z,
      fx, fy, fz,
      rx, ry, rz,
      ux, uy, uz,
      fov,
      cx,
      cy: ch,
      width,
      height,
      yaw: cam.yaw,
      pitch: cam.pitch,
    };
  }

  function project(c, wx, wy, wz) {
    const dx = wx - c.x;
    const dy = wy - c.y;
    const dz = wz - c.z;
    const cz = dx * c.fx + dy * c.fy + dz * c.fz;
    if (cz <= 2.2) return null;
    const cx = dx * c.rx + dy * c.ry + dz * c.rz;
    const cy = dx * c.ux + dy * c.uy + dz * c.uz;
    const s = c.fov / cz;
    return {
      sx: c.cx + cx * s,
      sy: c.cy - cy * s,
      z: cz,
      s,
    };
  }

  function drawSkyAndHorizon(ctx, c, time) {
    const horizonY = c.cy + Math.tan(c.pitch) * c.fov * 0.95;
    const clampedH = Math.max(80, Math.min(c.height * 0.68, horizonY));

    const skyGrad = ctx.createLinearGradient(0, 0, 0, clampedH + 140);
    skyGrad.addColorStop(0, '#1e5c9c');
    skyGrad.addColorStop(0.32, '#4f99ce');
    skyGrad.addColorStop(0.68, '#a6d8df');
    skyGrad.addColorStop(0.9, '#f2dfb8');
    skyGrad.addColorStop(1, '#f7c78f');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, c.width, c.height);

    // Sun disc & halo projected in sky space.
    const sunWorldX = c.x + SUN_DIR.x * 1600;
    const sunWorldY = c.y + SUN_DIR.y * 920;
    const sunWorldZ = c.z + SUN_DIR.z * 1600;
    const sp = project(c, sunWorldX, sunWorldY, sunWorldZ);
    if (sp && sp.sx > -200 && sp.sx < c.width + 200) {
      const halo = ctx.createRadialGradient(sp.sx, sp.sy, 12, sp.sx, sp.sy, 250);
      halo.addColorStop(0, 'rgba(255, 249, 224, 0.96)');
      halo.addColorStop(0.24, 'rgba(255, 224, 152, 0.45)');
      halo.addColorStop(1, 'rgba(255, 200, 128, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sp.sx, sp.sy, 250, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff9df';
      ctx.beginPath();
      ctx.arc(sp.sx, sp.sy, 32, 0, Math.PI * 2);
      ctx.fill();

      // Subtle diagonal atmospheric sun shafts.
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = '#fff6d6';
      for (let i = 0; i < 4; i++) {
        const bx = sp.sx - 90 + i * 58;
        ctx.beginPath();
        ctx.moveTo(bx, sp.sy + 18);
        ctx.lineTo(bx + 26, sp.sy + 18);
        ctx.lineTo(bx - 160 + i * 45, clampedH + 140);
        ctx.lineTo(bx - 210 + i * 45, clampedH + 140);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Stylized flat-bottomed cel clouds.
    ctx.save();
    for (let i = 0; i < 11; i++) {
      const angle = (i / 11) * Math.PI * 2 + time * 0.008;
      const dist = 1350;
      const wx = c.x + Math.sin(angle) * dist;
      const wz = c.z + Math.cos(angle) * dist;
      const wy = 240 + (i % 3) * 75 + c.y * 0.25;
      const p = project(c, wx, wy, wz);
      if (!p || p.sx < -220 || p.sx > c.width + 220) continue;
      const cw = (110 + (i % 4) * 35) * (p.s * 0.9);
      const ch = cw * 0.28;
      ctx.fillStyle = 'rgba(255, 250, 236, 0.88)';
      ctx.beginPath();
      ctx.moveTo(p.sx - cw, p.sy + ch * 0.45);
      ctx.quadraticCurveTo(p.sx - cw * 0.8, p.sy - ch * 0.65, p.sx - cw * 0.3, p.sy - ch * 0.5);
      ctx.quadraticCurveTo(p.sx, p.sy - ch * 1.15, p.sx + cw * 0.36, p.sy - ch * 0.45);
      ctx.quadraticCurveTo(p.sx + cw * 0.85, p.sy - ch * 0.6, p.sx + cw, p.sy + ch * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(182, 205, 224, 0.45)';
      ctx.fillRect(p.sx - cw * 0.92, p.sy + ch * 0.22, cw * 1.84, ch * 0.24);
    }
    ctx.restore();

    // Distant silhouette mountain rim grounding the basin horizon.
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
    ctx.fillStyle = '#6f8ea8';
    ctx.fill();
    ctx.strokeStyle = 'rgba(35, 55, 72, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Soft basin floor base below horizon.
    ctx.fillStyle = '#336b7f';
    ctx.fillRect(0, clampedH + 22, c.width, c.height - clampedH);
  }

  function pushTerrainBand(drawList, c, step, radius, skipInnerRadius, time) {
    const minIx = Math.floor((c.x - radius) / step);
    const maxIx = Math.ceil((c.x + radius) / step);
    const minIz = Math.floor((c.z - radius) / step);
    const maxIz = Math.ceil((c.z + radius) / step);

    for (let ix = minIx; ix < maxIx; ix++) {
      for (let iz = minIz; iz < maxIz; iz++) {
        const cx = (ix + 0.5) * step;
        const cz = (iz + 0.5) * step;
        if (Math.abs(cx) > WORLD_HALF + 80 || Math.abs(cz) > WORLD_HALF + 80) continue;
        const dist = Math.hypot(cx - c.x, cz - c.z);
        if (dist > radius || dist < skipInnerRadius) continue;

        // Cheap forward dot cull before sampling 4 corners.
        const fwdDot = (cx - c.x) * c.fx + (cz - c.z) * c.fz;
        if (fwdDot < -step * 1.6) continue;

        const a = sampleCached(ix, iz, step);
        const b = sampleCached(ix + 1, iz, step);
        const d = sampleCached(ix + 1, iz + 1, step);
        const e = sampleCached(ix, iz + 1, step);

        const isWater =
          a.y < WATER_LEVEL - 0.1 &&
          b.y < WATER_LEVEL - 0.1 &&
          d.y < WATER_LEVEL - 0.1 &&
          e.y < WATER_LEVEL - 0.1;

        const ay = Math.max(WATER_LEVEL, a.y);
        const by = Math.max(WATER_LEVEL, b.y);
        const dy = Math.max(WATER_LEVEL, d.y);
        const ey = Math.max(WATER_LEVEL, e.y);

        const pa = project(c, a.x, ay, a.z);
        const pb = project(c, b.x, by, b.z);
        const pd = project(c, d.x, dy, d.z);
        const pe = project(c, e.x, ey, e.z);
        if (!pa || !pb || !pd || !pe) continue;

        // Screen bounds reject.
        const minSx = Math.min(pa.sx, pb.sx, pd.sx, pe.sx);
        const maxSx = Math.max(pa.sx, pb.sx, pd.sx, pe.sx);
        if (maxSx < -40 || minSx > c.width + 40) continue;
        const minSy = Math.min(pa.sy, pb.sy, pd.sy, pe.sy);
        const maxSy = Math.max(pa.sy, pb.sy, pd.sy, pe.sy);
        if (maxSy < -40 || minSy > c.height + 40) continue;

        const depth = (pa.z + pb.z + pd.z + pe.z) * 0.25;
        const nx = a.y - b.y + e.y - d.y;
        const nz = a.y - e.y + b.y - d.y;
        const ny = step * 2;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const nX = nx / nLen;
        const nY = ny / nLen;
        const nZ = nz / nLen;

        const avgY = (a.y + b.y + d.y + e.y) * 0.25;
        const maxRoad = Math.max(a.road.factor, b.road.factor, d.road.factor, e.road.factor);
        const roadSample = {
          factor: maxRoad,
          type: a.road.factor >= d.road.factor ? a.road.type : d.road.type,
        };
        const baseHex = getWorldBiomeColor(cx, cz, avgY, nY, roadSample);
        const hazeT = Math.min(0.62, Math.max(0, (depth - 280) / 1150));

        let fill;
        let stroke = null;
        if (isWater) {
          const shimmer = Math.sin(cx * 0.025 + cz * 0.018 + time * 1.6) * 0.5 + 0.5;
          const waterHex = shimmer > 0.7 ? '#6ac0ec' : '#3a92ce';
          fill = shadeHex(waterHex, 0.96 + shimmer * 0.08, HAZE_RGB, hazeT * 0.85);
          if (shimmer > 0.82 && depth < 700) {
            stroke = 'rgba(230, 248, 255, 0.28)';
          }
        } else {
          const ndl = Math.max(0, nX * SUN_DIR.x + nY * SUN_DIR.y + nZ * SUN_DIR.z);
          // Stepped cel-like lighting for illustrated clarity.
          const light = ndl > 0.68 ? 1.12 : ndl > 0.36 ? 0.96 : 0.76;
          fill = shadeHex(baseHex, light, HAZE_RGB, hazeT);
          if (step <= 42 && (maxRoad > 0.35 || nY < 0.82 || Math.abs(Math.floor(avgY / 14) - Math.floor(a.y / 14)) > 0)) {
            stroke = `rgba(23, 35, 44, ${(0.18 * (1 - hazeT)).toFixed(2)})`;
          }
        }

        drawList.push({
          depth,
          kind: 'quad',
          pts: [pa, pb, pd, pe],
          fill,
          stroke,
        });
      }
    }
  }

  function drawLine3D(ctx, c, ax, ay, az, bx, by, bz, color, width = 2) {
    const p1 = project(c, ax, ay, az);
    const p2 = project(c, bx, by, bz);
    if (!p1 || !p2) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(p1.sx, p1.sy);
    ctx.lineTo(p2.sx, p2.sy);
    ctx.stroke();
  }

  function drawPoly3D(ctx, c, pts3, fill, stroke = '#17232c', lineWidth = 1.6) {
    const proj = [];
    for (let i = 0; i < pts3.length; i++) {
      const p = project(c, pts3[i][0], pts3[i][1], pts3[i][2]);
      if (!p) return;
      proj.push(p);
    }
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
      {
        pts: [[x - hw, y, z + hd], [x + hw, y, z + hd], [x + hw, y + h, z + hd], [x - hw, y + h, z + hd]],
        nx: 0, ny: 0, nz: 1,
        cx: x, cy: y + h * 0.5, cz: z + hd,
        fill: fillFront,
      },
      {
        pts: [[x + hw, y, z - hd], [x - hw, y, z - hd], [x - hw, y + h, z - hd], [x + hw, y + h, z - hd]],
        nx: 0, ny: 0, nz: -1,
        cx: x, cy: y + h * 0.5, cz: z - hd,
        fill: fillFront,
      },
      {
        pts: [[x - hw, y, z - hd], [x - hw, y, z + hd], [x - hw, y + h, z + hd], [x - hw, y + h, z - hd]],
        nx: -1, ny: 0, nz: 0,
        cx: x - hw, cy: y + h * 0.5, cz: z,
        fill: fillSide,
      },
      {
        pts: [[x + hw, y, z + hd], [x + hw, y, z - hd], [x + hw, y + h, z - hd], [x + hw, y + h, z + hd]],
        nx: 1, ny: 0, nz: 0,
        cx: x + hw, cy: y + h * 0.5, cz: z,
        fill: fillSide,
      },
      {
        pts: [[x - hw, y + h, z - hd], [x + hw, y + h, z - hd], [x + hw, y + h, z + hd], [x - hw, y + h, z + hd]],
        nx: 0, ny: 1, nz: 0,
        cx: x, cy: y + h, cz: z,
        fill: fillTop,
      },
    ];

    // Proper backface culling + far-to-near depth sorting so every box renders solid.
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

  function drawLandmark(ctx, c, lm, time, isTarget) {
    const base = project(c, lm.x, lm.y, lm.z);
    if (!base) return;
    const hazeT = Math.min(0.45, Math.max(0, (base.z - 450) / 1400));
    const ink = `rgba(23, 35, 44, ${(0.92 - hazeT * 0.48).toFixed(2)})`;
    const main = blendHex(lm.color, HAZE_RGB, hazeT * 0.5);
    const dark = shadeHex(lm.color, 0.72, HAZE_RGB, hazeT * 0.5);
    const lit = shadeHex(lm.color, 1.18, HAZE_RGB, hazeT * 0.45);

    // Grounded contact shadow disc beneath every monument.
    ctx.save();
    ctx.fillStyle = 'rgba(18, 28, 36, 0.28)';
    ctx.beginPath();
    ctx.ellipse(base.sx, base.sy, Math.max(12, lm.radius * 1.1 * base.s), Math.max(5, lm.radius * 0.4 * base.s), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Resonance sky beam if resonated or active objective.
    if (lm.resonated || lm.resonancePulse > 0.05) {
      const top = project(c, lm.x, lm.y + lm.height + 280, lm.z);
      if (top) {
        const beamW = Math.min(48, Math.max(8, (lm.resonated ? 16 : 22) * base.s + Math.sin(time * 4) * 3));
        const grad = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy);
        grad.addColorStop(0, 'rgba(61, 224, 210, 0.58)');
        grad.addColorStop(0.55, 'rgba(61, 224, 210, 0.2)');
        grad.addColorStop(1, 'rgba(255, 240, 180, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(top.sx - beamW * 0.5, top.sy, beamW, base.sy - top.sy);
      }
    }

    if (lm.kind === 'spire') {
      // Towering twin-arch Aeolian Harp Spire with brass crown halo.
      drawBox3D(ctx, c, lm.x, lm.y, lm.z, 58, 16, 30, lit, main, dark, ink, 1.8);
      drawBox3D(ctx, c, lm.x - 25, lm.y + 16, lm.z, 11, 134, 13, lit, main, dark, ink, 1.6);
      drawBox3D(ctx, c, lm.x + 25, lm.y + 16, lm.z, 11, 134, 13, lit, main, dark, ink, 1.6);
      // Curved brass top bridge & spire finial.
      drawPoly3D(ctx, c, [[lm.x - 36, lm.y + 140, lm.z], [lm.x, lm.y + 186, lm.z], [lm.x + 36, lm.y + 140, lm.z], [lm.x + 22, lm.y + 132, lm.z], [lm.x, lm.y + 166, lm.z], [lm.x - 22, lm.y + 132, lm.z]], '#f5c258', ink, 1.8);
      // Vertical golden wind-harp strings.
      for (let i = -3; i <= 3; i++) {
        const sx = lm.x + i * 5.6;
        const vib = Math.sin(time * 8 + i) * (lm.resonated ? 1.8 : 0.6);
        drawLine3D(ctx, c, sx, lm.y + 18, lm.z, sx + vib, lm.y + 146 - Math.abs(i) * 4, lm.z, '#fff3c4', 1.8);
      }
      // Floating resonant crystal core + subtle brass halo ring.
      const bob = Math.sin(time * 2.4) * 4;
      const cp = project(c, lm.x, lm.y + 108 + bob, lm.z);
      if (cp) {
        const r = Math.min(26, Math.max(5, 14 * cp.s));
        ctx.strokeStyle = 'rgba(255, 224, 132, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cp.sx, cp.sy, r * 2.2, r * 0.7, -0.25, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#49f0df';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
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
      // Monumental carved Cinnabar Great Arch with smooth semicircular vault & aqueduct wings.
      drawBox3D(ctx, c, lm.x - 36, lm.y - 6, lm.z, 24, 88, 26, '#eb8c62', main, dark, ink, 1.7);
      drawBox3D(ctx, c, lm.x + 36, lm.y - 6, lm.z, 24, 88, 26, '#eb8c62', main, dark, ink, 1.7);
      // Curved masonry arch span connecting the two massive piers.
      const archFront = [];
      const archInner = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const ang = Math.PI * (1 - t);
        archFront.push([lm.x + Math.cos(ang) * 48, lm.y + 62 + Math.sin(ang) * 34, lm.z + 13]);
        archInner.push([lm.x + Math.cos(ang) * 24, lm.y + 62 + Math.sin(ang) * 20, lm.z + 13]);
      }
      drawPoly3D(ctx, c, [...archFront, ...archInner.reverse()], '#d8603c', ink, 1.8);
      // Top cornice & hanging brass expedition banners.
      drawBox3D(ctx, c, lm.x, lm.y + 92, lm.z, 102, 12, 26, '#f4b078', main, dark, ink, 1.7);
      drawBox3D(ctx, c, lm.x - 74, lm.y + 42, lm.z, 54, 10, 14, '#efe3c2', main, dark, ink, 1.4);
      drawBox3D(ctx, c, lm.x + 74, lm.y + 42, lm.z, 54, 10, 14, '#efe3c2', main, dark, ink, 1.4);
      drawPoly3D(ctx, c, [[lm.x - 36 - 5, lm.y + 82, lm.z + 14], [lm.x - 36 + 5, lm.y + 82, lm.z + 14], [lm.x - 36 + 4, lm.y + 48, lm.z + 14], [lm.x - 36, lm.y + 40, lm.z + 14], [lm.x - 36 - 4, lm.y + 48, lm.z + 14]], '#f5c258', ink, 1.4);
      drawPoly3D(ctx, c, [[lm.x + 36 - 5, lm.y + 82, lm.z + 14], [lm.x + 36 + 5, lm.y + 82, lm.z + 14], [lm.x + 36 + 4, lm.y + 48, lm.z + 14], [lm.x + 36, lm.y + 40, lm.z + 14], [lm.x + 36 - 4, lm.y + 48, lm.z + 14]], '#f5c258', ink, 1.4);
    } else if (lm.kind === 'organ') {
      // Cluster of towering hexagonal basalt pipe-organ monoliths sorted back-to-front.
      const pipes = [
        [-20, -4, 56, 8], [-11, -9, 76, 9], [-2, -2, 102, 11], [9, -7, 84, 9.5],
        [19, -2, 64, 8.5], [-16, 10, 42, 7.5], [14, 11, 50, 8],
      ].sort((a, b) => (Math.hypot(lm.x + b[0] - c.x, lm.z + b[1] - c.z) - Math.hypot(lm.x + a[0] - c.x, lm.z + a[1] - c.z)));
      for (let i = 0; i < pipes.length; i++) {
        const [ox, oz, ph, pw] = pipes[i];
        drawBox3D(ctx, c, lm.x + ox, lm.y - 3, lm.z + oz, pw, ph, pw, '#5f7e9e', '#324861', '#213245', ink, 1.5);
        // Glowing cyan acoustic slit near top of each organ pipe.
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
      // Survey depot timber pavilion with pitched teal roof + rotating brass wind-vane tower.
      drawBox3D(ctx, c, lm.x, lm.y - 2, lm.z, 26, 14, 18, '#287a6a', '#f2e8cd', '#d5c7a1', ink, 1.6);
      drawPoly3D(ctx, c, [[lm.x - 15, lm.y + 12, lm.z + 11], [lm.x + 15, lm.y + 12, lm.z + 11], [lm.x, lm.y + 23, lm.z]], '#247566', ink, 1.6);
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

    // Floating crisp name badge clamped clear of top compass bar & screen edges.
    const labelP = project(c, lm.x, lm.y + lm.height + 28, lm.z);
    if (labelP && (isTarget || (labelP.z < 980 && labelP.z > 80))) {
      const dMeters = Math.round(Math.hypot(lm.x - c.x, lm.z - c.z));
      ctx.save();
      ctx.font = `800 ${isTarget ? 12 : 11}px "Trebuchet MS", system-ui, sans-serif`;
      const tag = `${isTarget ? '◆ ' : ''}${lm.shortName.toUpperCase()}  ${dMeters}m`;
      const tw = ctx.measureText(tag).width + 14;
      const bx = Math.max(16, Math.min(c.width - tw - 220, labelP.sx - tw * 0.5));
      const by = Math.max(66, Math.min(c.height - 150, labelP.sy - 18));
      ctx.fillStyle = isTarget ? 'rgba(23, 35, 44, 0.92)' : 'rgba(247, 241, 224, 0.88)';
      ctx.strokeStyle = isTarget ? '#3de0d2' : '#17232c';
      ctx.lineWidth = isTarget ? 2 : 1.4;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 20, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isTarget ? '#fffaf0' : '#17232c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + tw * 0.5, by + 10.5);
      ctx.restore();
    }
  }

  function drawFlora(ctx, c, item) {
    const p = project(c, item.x, item.y, item.z);
    if (!p || p.z > 820 || p.z < 24) return;
    const h = 15 * item.scale;
    const top = project(c, item.x, item.y + h, item.z);
    if (!top) return;
    const r = Math.min(36, Math.max(3, 7.5 * item.scale * p.s));

    // Trunk.
    ctx.strokeStyle = '#3b2d23';
    ctx.lineWidth = Math.max(1.5, 2.5 * p.s);
    ctx.beginPath();
    ctx.moveTo(p.sx, p.sy);
    ctx.lineTo(top.sx, top.sy);
    ctx.stroke();

    const foliageColor =
      item.biomeId === 'amber'
        ? '#f2b840'
        : item.biomeId === 'cinnabar'
          ? '#a85a38'
          : item.biomeId === 'amethyst'
            ? '#645488'
            : '#2c8b6e';

    ctx.fillStyle = foliageColor;
    ctx.strokeStyle = 'rgba(23, 35, 44, 0.72)';
    ctx.lineWidth = 1.4;
    if (item.biomeId === 'amethyst') {
      ctx.beginPath();
      ctx.moveTo(top.sx, top.sy - r * 1.6);
      ctx.lineTo(top.sx + r * 0.9, top.sy + r * 0.7);
      ctx.lineTo(top.sx - r * 0.9, top.sy + r * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(top.sx, top.sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 248, 220, 0.25)';
      ctx.beginPath();
      ctx.arc(top.sx - r * 0.28, top.sy - r * 0.28, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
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
    if (!p || p.z > 620 || p.z < 28) return;
    const r = Math.min(12, Math.max(4, 7.2 * p.s));
    ctx.save();
    ctx.fillStyle = cache.revealed ? cache.hue : 'rgba(247, 241, 224, 0.72)';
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

  function drawWindSailRig(ctx, c, rig, time) {
    const base = project(c, rig.x, rig.y, rig.z);
    if (!base) return;
    const fx = Math.sin(rig.heading);
    const fz = Math.cos(rig.heading);
    const rx = Math.cos(rig.heading);
    const rz = -Math.sin(rig.heading);

    // Contact shadow.
    const sh = project(c, rig.x, rig.y + 0.25, rig.z);
    if (sh) {
      ctx.fillStyle = 'rgba(18, 28, 36, 0.34)';
      ctx.beginPath();
      ctx.ellipse(sh.sx, sh.sy, Math.max(10, 6.4 * sh.s), Math.max(4, 2.8 * sh.s), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4 heavy rover wheels.
    const wheelOffsets = [[-2.9, 3.2], [2.9, 3.2], [-2.9, -3.2], [2.9, -3.2]];
    for (let i = 0; i < 4; i++) {
      const [ox, oz] = wheelOffsets[i];
      const wx = rig.x + rx * ox + fx * oz;
      const wz = rig.z + rz * ox + fz * oz;
      const wp = project(c, wx, rig.y + 1.4, wz);
      if (!wp) continue;
      const wr = Math.max(3, 1.55 * wp.s);
      ctx.fillStyle = '#242d35';
      ctx.strokeStyle = '#0f1419';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(wp.sx, wp.sy, wr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d49b35';
      ctx.beginPath();
      ctx.arc(wp.sx, wp.sy, wr * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Chassis hull.
    drawBox3D(ctx, c, rig.x, rig.y + 1.35, rig.z, 5.2, 2.2, 7.6, '#d9a441', '#c95035', '#9e3b28', '#17232c', 1.8);

    // Seismic Crystal Core glowing crate when carrying fragile cargo!
    if (rig.carryingCore) {
      drawBox3D(ctx, c, rig.x - fx * 1.4, rig.y + 3.5, rig.z - fz * 1.4, 2.6, 2.2, 2.6, '#7afff1', '#3de0d2', '#26a69a', '#17232c', 1.6);
    }

    // Mast and sculpted billowing triangular lateen wind-sail with rigging.
    const mastBase = [rig.x, rig.y + 3.4, rig.z];
    const mastTop = [rig.x - fx * 0.8, rig.y + 17.0, rig.z - fz * 0.8];
    drawLine3D(ctx, c, mastBase[0], mastBase[1], mastBase[2], mastTop[0], mastTop[1], mastTop[2], '#2b241d', Math.max(2, 0.58 * base.s));

    const billow = (2.6 + rig.sailTrim * 3.0) + Math.sin(time * 4.5) * 0.4;
    // Non-self-intersecting lateen sail oriented cleanly along the chassis + wind curve.
    const sailFront = [rig.x + fx * 5.0 + rx * billow * 0.35, rig.y + 5.8, rig.z + fz * 5.0 + rz * billow * 0.35];
    const sailRear = [rig.x - fx * 6.8 + rx * billow * 0.85, rig.y + 7.2, rig.z - fz * 6.8 + rz * billow * 0.85];
    drawPoly3D(ctx, c, [mastTop, sailFront, sailRear], '#f8f0da', '#17232c', 2.0);
    // Clean parallel racing band across lower half of sail (convex quad, zero twist).
    const sMidF = [mastTop[0] * 0.45 + sailFront[0] * 0.55, mastTop[1] * 0.45 + sailFront[1] * 0.55, mastTop[2] * 0.45 + sailFront[2] * 0.55];
    const sMidR = [mastTop[0] * 0.45 + sailRear[0] * 0.55, mastTop[1] * 0.45 + sailRear[1] * 0.55, mastTop[2] * 0.45 + sailRear[2] * 0.55];
    drawPoly3D(ctx, c, [sMidF, sailFront, sailRear, sMidR], '#df6135', '#17232c', 1.4);
    // Stay rigging cables.
    drawLine3D(ctx, c, mastTop[0], mastTop[1], mastTop[2], rig.x + fx * 4.0, rig.y + 3.2, rig.z + fz * 4.0, 'rgba(23, 35, 44, 0.52)', 1.2);
    drawLine3D(ctx, c, mastTop[0], mastTop[1], mastTop[2], rig.x - fx * 4.0, rig.y + 3.2, rig.z - fz * 4.0, 'rgba(23, 35, 44, 0.52)', 1.2);
  }

  function drawSurveyorLin(ctx, c, player) {
    const feet = project(c, player.x, player.y, player.z);
    if (!feet) return;
    const s = feet.s;
    const swing = Math.sin(player.stridePhase) * (player.speed > 1 ? 0.85 : 0);

    // Shadow.
    ctx.fillStyle = 'rgba(18, 28, 36, 0.36)';
    ctx.beginPath();
    ctx.ellipse(feet.sx, feet.sy, Math.max(5, 2.0 * s), Math.max(2.5, 0.85 * s), 0, 0, Math.PI * 2);
    ctx.fill();

    const hip = project(c, player.x, player.y + 2.0, player.z);
    const chest = project(c, player.x, player.y + 3.85, player.z);
    const head = project(c, player.x, player.y + 4.95, player.z);
    if (!hip || !chest || !head) return;

    // Articulated boots & legs.
    ctx.strokeStyle = '#1d2730';
    ctx.lineWidth = Math.max(2, 0.78 * s);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hip.sx - 0.58 * s, hip.sy);
    ctx.lineTo(feet.sx - 0.65 * s + swing * 0.7 * s, feet.sy);
    ctx.moveTo(hip.sx + 0.58 * s, hip.sy);
    ctx.lineTo(feet.sx + 0.65 * s - swing * 0.7 * s, feet.sy);
    ctx.stroke();

    // Cobalt explorer coat body with flared hem.
    ctx.fillStyle = '#2466a8';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(chest.sx - 1.05 * s, chest.sy);
    ctx.lineTo(chest.sx + 1.05 * s, chest.sy);
    ctx.lineTo(hip.sx + 1.75 * s, hip.sy + 0.45 * s);
    ctx.lineTo(hip.sx, hip.sy + 0.25 * s);
    ctx.lineTo(hip.sx - 1.75 * s, hip.sy + 0.45 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brass field backpack & acoustic resonator dish.
    ctx.fillStyle = '#d9a441';
    ctx.fillRect(chest.sx - 0.85 * s, chest.sy + 0.1 * s, 1.7 * s, 1.25 * s);
    ctx.strokeRect(chest.sx - 0.85 * s, chest.sy + 0.1 * s, 1.7 * s, 1.25 * s);
    ctx.fillStyle = '#3de0d2';
    ctx.beginPath();
    ctx.arc(chest.sx, chest.sy + 0.72 * s, Math.max(2, 0.35 * s), 0, Math.PI * 2);
    ctx.fill();

    // Wide-brimmed field hat with saffron band & head.
    ctx.fillStyle = '#f2d3b1';
    ctx.beginPath();
    ctx.arc(head.sx, head.sy, Math.max(3, 0.75 * s), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#efe3c2';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(head.sx, head.sy - 0.36 * s, Math.max(5, 1.52 * s), Math.max(2, 0.42 * s), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(head.sx, head.sy - 0.5 * s, Math.max(3, 0.72 * s), Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ff922b';
    ctx.lineWidth = Math.max(1.5, 0.25 * s);
    ctx.beginPath();
    ctx.moveTo(head.sx - 0.7 * s, head.sy - 0.48 * s);
    ctx.lineTo(head.sx + 0.7 * s, head.sy - 0.48 * s);
    ctx.stroke();

    // Tapered polygon saffron wind-scarf ribbon!
    const scarfPts = [];
    for (let i = 0; i < player.scarf.length; i++) {
      const sp = project(c, player.scarf[i].x, player.scarf[i].y, player.scarf[i].z);
      if (sp) scarfPts.push(sp);
    }
    if (scarfPts.length > 2) {
      const upper = [];
      const lower = [];
      for (let i = 0; i < scarfPts.length; i++) {
        const w = (1 - (i / scarfPts.length) * 0.72) * Math.max(2.5, 0.48 * s);
        upper.push([scarfPts[i].sx, scarfPts[i].sy - w]);
        lower.push([scarfPts[i].sx, scarfPts[i].sy + w]);
      }
      ctx.save();
      ctx.fillStyle = '#ff922b';
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 1.6;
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

  function drawRouteRibbon(ctx, c, route, time) {
    if (!route || route.points.length < 2) return;
    const pts = route.points;
    ctx.save();
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const p1 = project(c, a.x, a.y + 1.8, a.z);
      const p2 = project(c, b.x, b.y + 1.8, b.z);
      if (!p1 || !p2) continue;
      const glow = 0.68 + Math.sin(time * 5 - i * 0.65) * 0.28;
      ctx.strokeStyle = route.mode === 'tailwind' ? `rgba(61, 224, 210, ${glow})` : `rgba(255, 198, 66, ${glow})`;
      ctx.lineWidth = Math.min(9, Math.max(2.4, 5.4 * Math.min(p1.s, p2.s) * 0.52));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.stroke();

      if (i % 5 === 0 && p1.z < 760 && p1.z > 55) {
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
    }
    ctx.restore();
  }

  function drawEchoPings(ctx, c, pings) {
    for (let i = 0; i < pings.length; i++) {
      const p = pings[i];
      const segs = 40;
      ctx.save();
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = p.alpha * 0.92;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        const wx = p.x + Math.cos(ang) * p.radius;
        const wz = p.z + Math.sin(ang) * p.radius;
        const wy = Math.max(WATER_LEVEL + 0.9, sampleBasinElevation(wx, wz)) + 1.1;
        const pr = project(c, wx, wy, wz);
        if (!pr) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(pr.sx, pr.sy);
          started = true;
        } else {
          ctx.lineTo(pr.sx, pr.sy);
        }
      }
      ctx.stroke();

      // Secondary inner halo ring.
      ctx.globalAlpha = p.alpha * 0.45;
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      started = false;
      const r2 = p.radius * 0.86;
      for (let s = 0; s <= segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        const wx = p.x + Math.cos(ang) * r2;
        const wz = p.z + Math.sin(ang) * r2;
        const wy = Math.max(WATER_LEVEL + 0.9, sampleBasinElevation(wx, wz)) + 1.6;
        const pr = project(c, wx, wy, wz);
        if (!pr) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(pr.sx, pr.sy);
          started = true;
        } else {
          ctx.lineTo(pr.sx, pr.sy);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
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
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      let started = false;
      for (let k = 0; k < 6; k++) {
        const t = k / 5;
        const wx = r.x - nx * r.length * t;
        const wz = r.z - nz * r.length * t;
        const wy = baseY + Math.sin(t * Math.PI * 2 + r.phase + time * 2.2) * 3.2;
        const pr = project(c, wx, wy, wz);
        if (!pr) continue;
        if (!started) {
          ctx.moveTo(pr.sx, pr.sy);
          started = true;
        } else {
          ctx.lineTo(pr.sx, pr.sy);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function render(ctx, width, height, state) {
    const c = makeCameraState(state.camera, width, height);
    drawSkyAndHorizon(ctx, c, state.time);

    // Collect dual-LOD terrain quads and sort painter's-algorithm back-to-front.
    const quads = [];
    pushTerrainBand(quads, c, 74, 1380, 420, state.time);
    pushTerrainBand(quads, c, 28, 460, 0, state.time);
    quads.sort((a, b) => b.depth - a.depth);

    for (let i = 0; i < quads.length; i++) {
      const q = quads[i];
      ctx.beginPath();
      ctx.moveTo(q.pts[0].sx, q.pts[0].sy);
      ctx.lineTo(q.pts[1].sx, q.pts[1].sy);
      ctx.lineTo(q.pts[2].sx, q.pts[2].sy);
      ctx.lineTo(q.pts[3].sx, q.pts[3].sy);
      ctx.closePath();
      ctx.fillStyle = q.fill;
      ctx.fill();
      if (q.stroke) {
        ctx.strokeStyle = q.stroke;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    }

    // Terrain-draped glowing route ribbon & acoustic echo rings.
    drawRouteRibbon(ctx, c, state.route, state.time);
    drawEchoPings(ctx, c, state.echoPings);

    // Depth-sorted world objects: landmarks, flora, pennants, caches, rig, player.
    const objects = [];
    for (let i = 0; i < state.landmarks.length; i++) {
      const lm = state.landmarks[i];
      const d = (lm.x - c.x) * c.fx + (lm.z - c.z) * c.fz;
      if (d > -80) objects.push({ kind: 'landmark', depth: d, item: lm });
    }
    for (let i = 0; i < state.flora.length; i++) {
      const f = state.flora[i];
      const d = (f.x - c.x) * c.fx + (f.z - c.z) * c.fz;
      if (d > 5 && d < 800) objects.push({ kind: 'flora', depth: d, item: f });
    }
    for (let i = 0; i < state.pennants.length; i++) {
      const pn = state.pennants[i];
      const d = (pn.x - c.x) * c.fx + (pn.z - c.z) * c.fz;
      if (d > 5 && d < 660) objects.push({ kind: 'pennant', depth: d, item: pn });
    }
    for (let i = 0; i < state.caches.length; i++) {
      const ch = state.caches[i];
      const d = (ch.x - c.x) * c.fx + (ch.z - c.z) * c.fz;
      if (d > 4 && d < 620) objects.push({ kind: 'cache', depth: d, item: ch });
    }
    const rigD = (state.actors.rig.x - c.x) * c.fx + (state.actors.rig.z - c.z) * c.fz;
    objects.push({ kind: 'rig', depth: rigD, item: state.actors.rig });
    if (state.actors.mode === 'foot') {
      const plD = (state.actors.player.x - c.x) * c.fx + (state.actors.player.z - c.z) * c.fz;
      objects.push({ kind: 'player', depth: plD, item: state.actors.player });
    }

    objects.sort((a, b) => b.depth - a.depth);
    for (let i = 0; i < objects.length; i++) {
      const o = objects[i];
      if (o.kind === 'landmark') drawLandmark(ctx, c, o.item, state.time, o.item.id === state.targetLandmarkId);
      else if (o.kind === 'flora') drawFlora(ctx, c, o.item);
      else if (o.kind === 'pennant') drawPennant(ctx, c, o.item, state.time);
      else if (o.kind === 'cache') drawCache(ctx, c, o.item, state.time);
      else if (o.kind === 'rig') drawWindSailRig(ctx, c, o.item, state.time);
      else if (o.kind === 'player') drawSurveyorLin(ctx, c, o.item);
    }

    // Flowing wind ribbons & crisp clamped spray/dust particles.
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
  }

  return { render };
}
