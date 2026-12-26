// 1:1 pre-baked shaded-relief topographic contour map derived directly from terrain-strata.js.
// Powers both the corner minimap and the fullscreen interactive Survey Atlas [M] with
// wind-current vectors, named landmarks, wind gates, stone chimes, plotted routes, and profile chart.

import {
  WORLD_HALF,
  WATER_LEVEL,
  ROAD_SEGMENTS,
  sampleBasinElevation,
  classifyBiomeStratum,
  computeTerrainNormal,
} from './terrain-strata.js';
import { sampleWindVector } from './wind-and-acoustics.js';
import { STRINGS, getLandmarkText } from './localization.js';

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

      const contourMod = Math.abs(((h % 18) + 18) % 18);
      const isContour = h >= WATER_LEVEL && contourMod < 1.35;
      const mult = isContour ? 0.68 : shade;
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, Math.round(rgb[0] * mult));
      img.data[idx + 1] = Math.min(255, Math.round(rgb[1] * mult));
      img.data[idx + 2] = Math.min(255, Math.round(rgb[2] * mult));
      img.data[idx + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);

  octx.save();
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const seg = ROAD_SEGMENTS[i];
    octx.strokeStyle = seg.type === 'causeway' ? '#4a5a6a' : '#f7efd6';
    octx.lineWidth = seg.type === 'causeway' ? 3.2 : 2.6;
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
    const lang = state.lang ?? 'zh';
    const str = STRINGS[lang];
    ctx.save();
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

    // Wind gate pips on minimap.
    if (state.activities) {
      for (let i = 0; i < state.activities.stoneCircles.length; i++) {
        const sc = state.activities.stoneCircles[i];
        ctx.fillStyle = sc.activated ? '#49f0df' : '#d49bff';
        ctx.fillRect(toX(sc.x) - 2, toY(sc.z) - 2, 4, 4);
      }
    }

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

    if (state.actors.mode === 'foot') {
      const rx = toX(state.actors.rig.x);
      const ry = toY(state.actors.rig.z);
      ctx.fillStyle = '#e06338';
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 1.4;
      ctx.fillRect(rx - 3.5, ry - 3.5, 7, 7);
      ctx.strokeRect(rx - 3.5, ry - 3.5, 7, 7);
    }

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
    ctx.fillText(str.atlasBtn, x + 2, y + h + 15);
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
    return { x: (u * 2 - 1) * WORLD_HALF, z: (v * 2 - 1) * WORLD_HALF };
  }

  function renderAtlasOverlay(ctx, width, height, state) {
    const lang = state.lang ?? 'zh';
    const str = STRINGS[lang];
    ctx.clearRect(0, 0, width, height);
    const mapRect = getAtlasRect(width, height);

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

    // Wind current flow arrows.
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

    // Wind Gates & Stone Chimes.
    if (state.activities) {
      for (let i = 0; i < state.activities.windGates.length; i++) {
        const g = state.activities.windGates[i];
        const gx = toX(g.x);
        const gy = toY(g.z);
        ctx.fillStyle = g.triggered ? '#3de0d2' : '#f08a24';
        ctx.strokeStyle = '#17232c';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(gx, gy - 4.5);
        ctx.lineTo(gx + 4, gy + 3.5);
        ctx.lineTo(gx - 4, gy + 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      for (let i = 0; i < state.activities.stoneCircles.length; i++) {
        const sc = state.activities.stoneCircles[i];
        const cx2 = toX(sc.x);
        const cy2 = toY(sc.z);
        ctx.fillStyle = sc.activated ? '#49f0df' : '#d69bff';
        ctx.strokeStyle = '#17232c';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx2, cy2 - 5);
        ctx.lineTo(cx2 + 5, cy2);
        ctx.lineTo(cx2, cy2 + 5);
        ctx.lineTo(cx2 - 5, cy2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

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

      const label = getLandmarkText(lm, lang).shortName;
      ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 8;
      ctx.fillStyle = 'rgba(23, 35, 44, 0.86)';
      ctx.fillRect(lx - tw * 0.5, ly + 9, tw, 16);
      ctx.fillStyle = '#fffaf0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx, ly + 17.5);
    }

    const biomeTags = lang === 'zh'
      ? [
        ['翠铜梯田', -210, 620],
        ['朱砂峡谷', -720, -140],
        ['钴蓝镜湖', 140, -120],
        ['金桦高地', 740, 220],
        ['紫晶风脊', -240, -790],
      ]
      : [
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

    // Compact legend bar.
    ctx.fillStyle = 'rgba(23, 35, 44, 0.86)';
    ctx.beginPath();
    ctx.roundRect(mapRect.x + 10, mapRect.y + mapRect.size - 32, Math.min(mapRect.size - 20, 455), 22, 6);
    ctx.fill();
    ctx.font = '800 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    const items = [
      [str.legendRoad, '#f7efd6'],
      [str.legendTailwind, '#3de0d2'],
      [str.legendGate, '#f08a24'],
      [str.legendChime, '#d69bff'],
      [str.legendRig, '#ff922b'],
      [str.legendYou, '#ffffff'],
    ];
    let lx = mapRect.x + 18;
    for (let i = 0; i < items.length; i++) {
      ctx.fillStyle = items[i][1];
      ctx.fillText(items[i][0], lx, mapRect.y + mapRect.size - 17);
      lx += ctx.measureText(items[i][0]).width + 13;
    }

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

    // Right sidebar: Elevation Profile + 4-Chapter Expedition Log.
    const sideX = mapRect.x + mapRect.size + 34;
    const sideW = width - sideX - 34;

    const card1Y = 92;
    const card1H = 190;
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
    ctx.fillText(str.profileTitle, sideX + 18, card1Y + 26);
    ctx.font = '700 12px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillStyle = '#287a6a';
    ctx.fillText(
      `${str.distLbl}: ${Math.round(state.route.totalDist)} m · ${str.climbLbl}: +${Math.round(state.route.elevGain)} m · ${str.etaLbl}: ~${state.route.etaSeconds}s · ${str.modeLbl}: ${state.route.mode.toUpperCase()}`,
      sideX + 18,
      card1Y + 46,
    );

    const chartX = sideX + 20;
    const chartY = card1Y + 60;
    const chartW = sideW - 40;
    const chartH = 108;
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
        ctx.lineTo(chartX + (pts[i].dist / maxD) * chartW, chartY + chartH - Math.min(1, pts[i].y / 200) * (chartH - 12));
      }
      ctx.lineTo(chartX + chartW, chartY + chartH);
      ctx.closePath();
      ctx.fillStyle = state.route.mode === 'tailwind' ? 'rgba(61, 224, 210, 0.45)' : 'rgba(217, 156, 56, 0.45)';
      ctx.fill();
      ctx.strokeStyle = '#17232c';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    const card2Y = card1Y + card1H + 18;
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
    ctx.fillText(`${str.contractsTitle} (${state.expedition.masteryPercent}%)`, sideX + 18, card2Y + 26);

    ctx.font = '800 11.5px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillStyle = '#2568a6';
    ctx.fillText(
      `${str.landmarksLbl} ${state.expedition.discoveredLandmarks}/8 · ${str.echoesLbl} ${state.expedition.resonatedLandmarks}/8 · ${str.cachesLbl} ${state.expedition.collectedCaches}/18 · ${str.gatesLbl} ${state.expedition.gatesPassed}/14 · ${str.chimesLbl} ${state.expedition.chimesActivated}/6`,
      sideX + 18,
      card2Y + 46,
    );

    let cy = card2Y + 72;
    for (let i = 0; i < state.expedition.contracts.length; i++) {
      const con = state.expedition.contracts[i];
      ctx.fillStyle = con.completed ? '#287a6a' : i === state.expedition.activeContractIndex ? '#c94e36' : '#17232c';
      ctx.font = '900 12.5px "Trebuchet MS", system-ui, sans-serif';
      ctx.fillText(`${con.completed ? '✔' : '◆'} ${con.title[lang]}`, sideX + 18, cy);
      cy += 17;
      for (let j = 0; j < con.steps.length; j++) {
        const st = con.steps[j];
        ctx.fillStyle = st.done ? '#287a6a' : '#435360';
        ctx.font = '700 11.5px "Trebuchet MS", system-ui, sans-serif';
        ctx.fillText(`   ${st.done ? '[x]' : '[ ]'} ${st.label[lang]}`, sideX + 18, cy);
        cy += 15;
      }
      ctx.fillStyle = '#b86818';
      ctx.font = '700 10.5px "Trebuchet MS", system-ui, sans-serif';
      ctx.fillText(`   ${str.rewardLbl}: ${con.reward[lang]}`, sideX + 18, cy);
      cy += 19;
    }

    ctx.restore();
  }

  return { drawMinimap, renderAtlasOverlay, getAtlasRect, screenToWorld };
}
