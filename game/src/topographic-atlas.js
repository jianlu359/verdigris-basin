// 1:1 pre-baked shaded-relief topographic contour map derived directly from terrain-strata.js.
// Powers both the corner minimap and the fullscreen interactive Survey Atlas [M] with
// wind-current vectors, named landmarks, plotted routes, and an elevation profile chart.

import {
  WORLD_HALF,
  WATER_LEVEL,
  ROAD_SEGMENTS,
  sampleBasinElevation,
  classifyBiomeStratum,
  computeTerrainNormal,
} from './terrain-strata.js';
import { sampleWindVector } from './wind-and-acoustics.js';

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function createTopographicAtlas() {
  const size = 256;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  const img = octx.createImageData(size, size);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const wx = ((px / (size - 1)) * 2 - 1) * WORLD_HALF;
      const wz = ((py / (size - 1)) * 2 - 1) * WORLD_HALF;
      const h = sampleBasinElevation(wx, wz);
      const norm = computeTerrainNormal(wx, wz, 14);
      const shade = 0.72 + Math.max(0, norm.x * -0.55 + norm.y * 0.65 + norm.z * -0.45) * 0.45;
      let rgb;
      if (h < WATER_LEVEL - 0.1) {
        rgb = [52, 136, 198];
      } else {
        const biome = classifyBiomeStratum(wx, wz, h);
        rgb = biome.id === 'amethyst' && h > 136 ? [232, 226, 240] : hexToRgb(biome.mapHex);
      }

      // Crisp topographic contour line bands every 18m elevation.
      const contourMod = Math.abs(((h % 18) + 18) % 18);
      const isContour = h >= WATER_LEVEL && (contourMod < 1.35);
      const mult = isContour ? 0.68 : shade;
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, Math.round(rgb[0] * mult));
      img.data[idx + 1] = Math.min(255, Math.round(rgb[1] * mult));
      img.data[idx + 2] = Math.min(255, Math.round(rgb[2] * mult));
      img.data[idx + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);

  // Burn chalk road network directly onto baked map.
  octx.save();
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const seg = ROAD_SEGMENTS[i];
    octx.strokeStyle = seg.type === 'causeway' ? '#2c3d4f' : '#f7efd6';
    octx.lineWidth = seg.type === 'causeway' ? 3.1 : 2.6;
    octx.lineCap = 'round';
    octx.lineJoin = 'round';
    octx.beginPath();
    seg.points.forEach(([x, z], idx) => {
      const u = ((x / WORLD_HALF) * 0.5 + 0.5) * size;
      const v = ((z / WORLD_HALF) * 0.5 + 0.5) * size;
      if (idx === 0) octx.moveTo(u, v);
      else octx.lineTo(u, v);
    });
    octx.stroke();
  }
  octx.restore();

  function drawMinimap(ctx, x, y, w, h, state) {
    ctx.save();
    // Paper-framed cartographer bezel.
    ctx.fillStyle = 'rgba(247, 241, 224, 0.94)';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(x - 6, y - 6, w + 12, h + 30, 10);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.clip();
    ctx.drawImage(off, x, y, w, h);

    // Subtle map grid.
    ctx.strokeStyle = 'rgba(23, 35, 44, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 1; g < 4; g++) {
      ctx.beginPath();
      ctx.moveTo(x + (w * g) / 4, y);
      ctx.lineTo(x + (w * g) / 4, y + h);
      ctx.moveTo(x, y + (h * g) / 4);
      ctx.lineTo(x + w, y + (h * g) / 4);
      ctx.stroke();
    }

    const toX = (wx) => x + ((wx / WORLD_HALF) * 0.5 + 0.5) * w;
    const toY = (wz) => y + ((wz / WORLD_HALF) * 0.5 + 0.5) * h;

    // Route polyline on minimap.
    if (state.route && state.route.points.length > 1) {
      ctx.strokeStyle = state.route.mode === 'tailwind' ? '#3de0d2' : '#ffcb47';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      state.route.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(toX(p.x), toY(p.z));
        else ctx.lineTo(toX(p.x), toY(p.z));
      });
      ctx.stroke();
    }

    // Landmark pins.
    for (let i = 0; i < state.landmarks.length; i++) {
      const lm = state.landmarks[i];
      const lx = toX(lm.x);
      const ly = toY(lm.z);
      const isTgt = lm.id === state.targetLandmarkId;
      ctx.fillStyle = lm.resonated ? '#3de0d2' : isTgt ? '#ff882e' : '#f7f1e0';
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(lx, ly, isTgt ? 4.8 : 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Parked rig icon.
    if (state.actors.mode === 'foot') {
      const rx = toX(state.actors.rig.x);
      const ry = toY(state.actors.rig.z);
      ctx.fillStyle = '#e06338';
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 1.4;
      ctx.fillRect(rx - 3.5, ry - 3.5, 7, 7);
      ctx.strokeRect(rx - 3.5, ry - 3.5, 7, 7);
    }

    // Player heading chevron.
    const px = toX(state.actors.player.x);
    const py = toY(state.actors.player.z);
    ctx.translate(px, py);
    ctx.rotate(state.actors.player.heading + Math.PI);
    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#17232c';
    ctx.font = '800 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ATLAS [M]', x + 2, y + h + 15);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#287a6a';
    ctx.fillText(`${Math.round(state.route.totalDist)}m · ${state.route.mode.toUpperCase()}`, x + w - 2, y + h + 15);
    ctx.restore();
  }

  function getAtlasRect(width, height) {
    const mapSize = Math.min(height - 150, 620);
    return { x: 34, y: 92, size: mapSize };
  }

  function screenToWorld(clientX, clientY, rect) {
    const u = (clientX - rect.x) / rect.size;
    const v = (clientY - rect.y) / rect.size;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return {
      x: (u * 2 - 1) * WORLD_HALF,
      z: (v * 2 - 1) * WORLD_HALF,
    };
  }

  function renderAtlasOverlay(ctx, width, height, state) {
    ctx.clearRect(0, 0, width, height);
    const mapRect = getAtlasRect(width, height);

    // Map card background.
    ctx.save();
    ctx.fillStyle = '#f7f1e0';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(mapRect.x - 10, mapRect.y - 10, mapRect.size + 20, mapRect.size + 20, 12);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mapRect.x, mapRect.y, mapRect.size, mapRect.size, 8);
    ctx.clip();
    ctx.drawImage(off, mapRect.x, mapRect.y, mapRect.size, mapRect.size);

    const toX = (wx) => mapRect.x + ((wx / WORLD_HALF) * 0.5 + 0.5) * mapRect.size;
    const toY = (wz) => mapRect.y + ((wz / WORLD_HALF) * 0.5 + 0.5) * mapRect.size;

    // Wind current flow arrows overlaid across the atlas.
    ctx.strokeStyle = 'rgba(220, 252, 255, 0.72)';
    ctx.lineWidth = 1.6;
    for (let gz = -950; gz <= 950; gz += 260) {
      for (let gx = -950; gx <= 950; gx += 260) {
        const wv = sampleWindVector(gx, gz, state.time);
        const sx = toX(gx);
        const sy = toY(gz);
        const ex = sx + (wv.vx / 24) * 24;
        const ey = sy + (wv.vz / 24) * 24;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ex, ey, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(220, 252, 255, 0.85)';
        ctx.fill();
      }
    }

    // Active plotted route.
    if (state.route && state.route.points.length > 1) {
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      state.route.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(toX(p.x), toY(p.z));
        else ctx.lineTo(toX(p.x), toY(p.z));
      });
      ctx.stroke();
      ctx.strokeStyle = state.route.mode === 'tailwind' ? '#3de0d2' : '#ffcb47';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // Custom pins.
    for (let i = 0; i < state.customPins.length; i++) {
      const pin = state.customPins[i];
      const px = toX(pin.x);
      const py = toY(pin.z);
      ctx.fillStyle = '#f08a24';
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffaf0';
      ctx.font = '800 10px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), px, py + 0.5);
    }

    // 8 Named Landmarks with crisp atlas callouts.
    for (let i = 0; i < state.landmarks.length; i++) {
      const lm = state.landmarks[i];
      const lx = toX(lm.x);
      const ly = toY(lm.z);
      const isTgt = lm.id === state.targetLandmarkId;
      ctx.fillStyle = lm.resonated ? '#3de0d2' : isTgt ? '#ff882e' : '#f7f1e0';
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(lx, ly, isTgt ? 8 : 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
      const label = lm.shortName;
      const tw = ctx.measureText(label).width + 8;
      ctx.fillStyle = 'rgba(23, 35, 44, 0.86)';
      ctx.fillRect(lx - tw * 0.5, ly + 9, tw, 16);
      ctx.fillStyle = '#fffaf0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx, ly + 17.5);
    }

    // Biome labels with crisp halo for instant legibility across light/dark strata.
    const biomeTags = [
      ['VERDIGRIS TERRACES', -210, 620],
      ['CINNABAR CANYON', -720, -140],
      ['COBALT MIRROR FLATS', 140, -120],
      ['AMBER HIGHLAND', 740, 220],
      ['AMETHYST WIND-RIDGE', -240, -790],
    ];
    ctx.font = '900 11px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < biomeTags.length; i++) {
      const [name, bx, bz] = biomeTags[i];
      const sx = toX(bx);
      const sy = toY(bz);
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(23, 35, 44, 0.85)';
      ctx.strokeText(name, sx, sy);
      ctx.fillStyle = '#fff9df';
      ctx.fillText(name, sx, sy);
    }

    // Compact legend pill inside bottom-left of Atlas map.
    ctx.fillStyle = 'rgba(23, 35, 44, 0.84)';
    ctx.beginPath();
    ctx.roundRect(mapRect.x + 10, mapRect.y + mapRect.size - 32, 330, 22, 6);
    ctx.fill();
    ctx.font = '800 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f7efd6';
    ctx.fillText('━ Chalk Road', mapRect.x + 20, mapRect.y + mapRect.size - 17);
    ctx.fillStyle = '#3de0d2';
    ctx.fillText('━ Tailwind Route', mapRect.x + 106, mapRect.y + mapRect.size - 17);
    ctx.fillStyle = '#ff922b';
    ctx.fillText('■ Sail Rig', mapRect.x + 204, mapRect.y + mapRect.size - 17);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('● You', mapRect.x + 276, mapRect.y + mapRect.size - 17);

    // Player & parked rig markers.
    const rx = toX(state.actors.rig.x);
    const ry = toY(state.actors.rig.z);
    ctx.fillStyle = '#e06338';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 2;
    ctx.fillRect(rx - 5.5, ry - 5.5, 11, 11);
    ctx.strokeRect(rx - 5.5, ry - 5.5, 11, 11);

    const px = toX(state.actors.player.x);
    const py = toY(state.actors.player.z);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Right sidebar: Route Elevation & Wind Profile + Expedition Log.
    const sideX = mapRect.x + mapRect.size + 34;
    const sideW = width - sideX - 34;

    // Elevation profile card.
    const card1Y = 92;
    const card1H = 215;
    ctx.fillStyle = 'rgba(247, 241, 224, 0.96)';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(sideX, card1Y, sideW, card1H, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#17232c';
    ctx.font = '900 14px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ROUTE ELEVATION & WIND PROFILE', sideX + 18, card1Y + 26);

    ctx.font = '700 12px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillStyle = '#287a6a';
    ctx.fillText(
      `Distance: ${Math.round(state.route.totalDist)} m   ·   Climb: +${Math.round(state.route.elevGain)} m   ·   ETA: ~${state.route.etaSeconds}s   ·   Mode: ${state.route.mode.toUpperCase()}`,
      sideX + 18,
      card1Y + 46,
    );

    const chartX = sideX + 20;
    const chartY = card1Y + 62;
    const chartW = sideW - 40;
    const chartH = 128;
    ctx.fillStyle = '#e8dfc5';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 1.6;
    ctx.fillRect(chartX, chartY, chartW, chartH);
    ctx.strokeRect(chartX, chartY, chartW, chartH);

    if (state.route.points.length > 1) {
      const pts = state.route.points;
      const maxD = Math.max(1, state.route.totalDist);
      ctx.beginPath();
      ctx.moveTo(chartX, chartY + chartH);
      for (let i = 0; i < pts.length; i++) {
        const px2 = chartX + (pts[i].dist / maxD) * chartW;
        const py2 = chartY + chartH - Math.min(1, pts[i].y / 200) * (chartH - 12);
        ctx.lineTo(px2, py2);
      }
      ctx.lineTo(chartX + chartW, chartY + chartH);
      ctx.closePath();
      ctx.fillStyle = state.route.mode === 'tailwind' ? 'rgba(61, 224, 210, 0.45)' : 'rgba(217, 156, 56, 0.45)';
      ctx.fill();
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    // Expedition Contracts card.
    const card2Y = card1Y + card1H + 22;
    const card2H = mapRect.y + mapRect.size - card2Y + 10;
    ctx.fillStyle = 'rgba(247, 241, 224, 0.96)';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(sideX, card2Y, sideW, card2H, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#17232c';
    ctx.font = '900 14px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText('EXPEDITION CONTRACTS & DISCOVERIES', sideX + 18, card2Y + 28);

    ctx.font = '800 12px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillStyle = '#2568a6';
    ctx.fillText(
      `Landmarks: ${state.expedition.discoveredLandmarks}/${state.expedition.totalLandmarks}   ·   Resonated: ${state.expedition.resonatedLandmarks}   ·   Strata Caches: ${state.expedition.collectedCaches}/${state.expedition.totalCaches}`,
      sideX + 18,
      card2Y + 50,
    );

    let cy = card2Y + 80;
    for (let i = 0; i < state.expedition.contracts.length; i++) {
      const con = state.expedition.contracts[i];
      ctx.fillStyle = con.completed ? '#287a6a' : '#17232c';
      ctx.font = '900 13px "Trebuchet MS", system-ui, sans-serif';
      ctx.fillText(`${con.completed ? '✔' : '◆'} ${con.title}`, sideX + 18, cy);
      cy += 19;
      for (let j = 0; j < con.steps.length; j++) {
        const st = con.steps[j];
        ctx.fillStyle = st.done ? '#287a6a' : '#435360';
        ctx.font = '700 12px "Trebuchet MS", system-ui, sans-serif';
        ctx.fillText(`   ${st.done ? '[x]' : '[ ]'} ${st.label}`, sideX + 18, cy);
        cy += 17;
      }
      ctx.fillStyle = '#c94e36';
      ctx.font = '700 11px "Trebuchet MS", system-ui, sans-serif';
      ctx.fillText(`   Reward: ${con.reward}`, sideX + 18, cy);
      cy += 24;
    }

    ctx.restore();
  }

  return { drawMinimap, renderAtlasOverlay, getAtlasRect, screenToWorld };
}
