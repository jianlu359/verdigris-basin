// Crisp graphic-novel diegetic HUD (Round 2):
// Top compass + Live Objective Action Banner, Basin Mastery Quest Card with [1-4] chapter tabs,
// Sky/Language indicator, NPC dialogue card, Gale Surge telemetry, and nearby interaction prompts.

import { sampleWindVector } from './wind-and-acoustics.js';
import { classifyBiomeStratum } from './terrain-strata.js';
import { STRINGS, TIME_MODES, getBiomeName } from './localization.js';
import { getLiveObjectiveBanner } from './expedition-tasks.js';

export function drawHud(ctx, width, height, state, atlas) {
  const lang = state.lang ?? 'zh';
  const str = STRINGS[lang];
  const { actors, camera, landmarks, expedition, route, targetLandmarkId, time } = state;
  const activePos = actors.mode === 'rig' ? actors.rig : actors.player;
  const biome = classifyBiomeStratum(activePos.x, activePos.z, activePos.y);
  const wind = sampleWindVector(activePos.x, activePos.z, time);

  // 1. Top Horizon Compass Tape.
  const cw = Math.min(520, width * 0.42);
  const cx = width * 0.5;
  const cy = 14;
  ctx.save();
  ctx.fillStyle = 'rgba(23, 35, 44, 0.86)';
  ctx.strokeStyle = '#d49b35';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - cw * 0.5, cy, cw, 32, 9);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - cw * 0.5 + 4, cy + 2, cw - 8, 28, 7);
  ctx.clip();

  const cardinals = [['N', Math.PI], ['E', Math.PI * 0.5], ['S', 0], ['W', -Math.PI * 0.5]];
  for (let i = 0; i < cardinals.length; i++) {
    const [lbl, ang] = cardinals[i];
    let diff = ang - camera.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 1.3) continue;
    const x = cx - diff * (cw * 0.44);
    ctx.fillStyle = lbl === 'N' ? '#ff922b' : 'rgba(247, 241, 224, 0.72)';
    ctx.font = '900 12px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, x, cy + 16);
  }

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const ang = Math.atan2(lm.x - camera.x, lm.z - camera.z);
    let diff = ang - camera.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 1.25) continue;
    const x = cx - diff * (cw * 0.44);
    const isTgt = lm.id === targetLandmarkId;
    ctx.fillStyle = lm.resonated ? '#3de0d2' : isTgt ? '#ffcb47' : '#f7f1e0';
    ctx.beginPath();
    ctx.moveTo(x, cy + 6);
    ctx.lineTo(x + (isTgt ? 5 : 3.5), cy + 12.5);
    ctx.lineTo(x, cy + 19);
    ctx.lineTo(x - (isTgt ? 5 : 3.5), cy + 12.5);
    ctx.closePath();
    ctx.fill();
    if (isTgt) {
      const dist = Math.round(Math.hypot(lm.x - activePos.x, lm.z - activePos.z));
      ctx.font = '800 9px "Trebuchet MS", system-ui, sans-serif';
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(`${dist}m`, x, cy + 25);
    }
  }
  ctx.restore();

  ctx.fillStyle = '#3de0d2';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 4);
  ctx.lineTo(cx - 5, cy - 3);
  ctx.lineTo(cx + 5, cy - 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 2. Top-Center Crystal-Clear Live Objective Strip!
  const obj = getLiveObjectiveBanner(expedition, actors, landmarks, state.caches, lang);
  ctx.save();
  ctx.font = '800 12.5px "Trebuchet MS", system-ui, sans-serif';
  const objText = `🎯 ${str.targetLbl}: ${obj.text}${obj.dist > 0 ? ` (${obj.dist}m)` : ''}`;
  const ow = Math.min(width - 540, Math.max(320, ctx.measureText(objText).width + 28));
  const oy = 52;
  ctx.fillStyle = 'rgba(23, 35, 44, 0.9)';
  ctx.strokeStyle = obj.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - ow * 0.5, oy, ow, 28, 999);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fffaf0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(objText, cx, oy + 14.5);
  ctx.restore();

  // 3. Top-Left Expedition Chapter Card + Basin Mastery Progress Bar.
  const contract = expedition.contracts[expedition.activeContractIndex];
  if (contract) {
    const tx = 18;
    const ty = 14;
    const tw = 296;
    const th = 148;
    ctx.save();
    ctx.fillStyle = 'rgba(247, 241, 224, 0.94)';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(tx, ty, tw, th, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#c94e36';
    ctx.font = '900 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${getBiomeName(biome.id, lang)} · ${TIME_MODES[state.timeOfDay ?? 'day'][lang]} [T]`, tx + 12, ty + 16);

    ctx.fillStyle = '#17232c';
    ctx.font = '900 14.5px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText(contract.title[lang], tx + 12, ty + 35);

    // Chapter tabs [1][2][3][4].
    for (let i = 0; i < expedition.contracts.length; i++) {
      const tabX = tx + tw - 92 + i * 20;
      const active = i === expedition.activeContractIndex;
      const done = expedition.contracts[i].completed;
      ctx.fillStyle = done ? '#287a6a' : active ? '#c94e36' : '#ddd3b8';
      ctx.beginPath();
      ctx.roundRect(tabX, ty + 8, 17, 15, 4);
      ctx.fill();
      ctx.fillStyle = done || active ? '#fffaf0' : '#17232c';
      ctx.font = '900 9.5px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), tabX + 8.5, ty + 18.5);
    }

    ctx.textAlign = 'left';
    let sy = ty + 55;
    for (let i = 0; i < contract.steps.length; i++) {
      const s = contract.steps[i];
      ctx.fillStyle = s.done ? '#287a6a' : '#2d3f4a';
      ctx.font = '800 11.5px "Trebuchet MS", system-ui, sans-serif';
      ctx.fillText(`${s.done ? '✔' : '◆'} ${s.label[lang]}`, tx + 12, sy);
      sy += 17;
    }

    // Basin Mastery % progress bar.
    const barY = ty + th - 36;
    ctx.fillStyle = '#17232c';
    ctx.font = '800 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText(`${str.mastery}  ${expedition.masteryPercent}%`, tx + 12, barY);
    ctx.fillStyle = '#d9cfb2';
    ctx.beginPath();
    ctx.roundRect(tx + 96, barY - 8, tw - 108, 9, 4);
    ctx.fill();
    ctx.fillStyle = '#287a6a';
    ctx.beginPath();
    ctx.roundRect(tx + 96, barY - 8, Math.max(4, (tw - 108) * (expedition.masteryPercent / 100)), 9, 4);
    ctx.fill();

    ctx.fillStyle = '#2568a6';
    ctx.font = '800 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText(
      `${str.echoesLbl} ${expedition.resonatedLandmarks}/8 · ${str.cachesLbl} ${expedition.collectedCaches}/18 · ${str.gatesLbl} ${expedition.gatesPassed}/14 · ${str.chimesLbl} ${expedition.chimesActivated}/6`,
      tx + 12,
      ty + th - 10,
    );
    ctx.restore();
  }

  // 4. Top-Right 1:1 Topographic Minimap.
  atlas.drawMinimap(ctx, width - 208, 22, 186, 186, state);

  // 5. Bottom-Left Telemetry Strip (Mode, Speed, Wind, Gale Surge, Cargo Stability).
  const bx = 18;
  const by = height - 74;
  const surgeActive = (actors.galeBoostTimer ?? 0) > 0;
  const bw = actors.rig.carryingCore ? 356 : surgeActive ? 316 : 268;
  const bh = 56;
  ctx.save();
  ctx.fillStyle = 'rgba(23, 35, 44, 0.9)';
  ctx.strokeStyle = surgeActive ? '#49f0df' : actors.mode === 'rig' ? '#ff922b' : '#3de0d2';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = actors.mode === 'rig' ? '#ff922b' : '#3de0d2';
  ctx.font = '900 11px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(actors.mode === 'rig' ? str.onRig : str.onFoot, bx + 12, by + 18);

  const kmh = Math.round(activePos.speed * 1.9);
  ctx.fillStyle = '#fffaf0';
  ctx.font = '900 20px "Trebuchet MS", system-ui, sans-serif';
  ctx.fillText(`${kmh} km/h`, bx + 12, by + 42);

  ctx.fillStyle = '#b6e6ee';
  ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
  ctx.fillText(`${str.wind} ${Math.round(wind.speed)} kt`, bx + 126, by + 28);
  ctx.fillStyle = '#f5c258';
  ctx.fillText(`${str.route} ${Math.round(route.totalDist)} m`, bx + 126, by + 44);

  if (actors.rig.carryingCore) {
    const stab = Math.round(actors.rig.cargoStability);
    ctx.fillStyle = '#7afff1';
    ctx.font = '800 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText(`${str.core} ${stab}%`, bx + 266, by + 20);
    ctx.fillStyle = '#334654';
    ctx.fillRect(bx + 266, by + 28, 76, 10);
    ctx.fillStyle = stab > 60 ? '#3de0d2' : '#ff6b4a';
    ctx.fillRect(bx + 266, by + 28, 76 * (stab / 100), 10);
  } else if (surgeActive) {
    ctx.fillStyle = '#49f0df';
    ctx.font = '900 11px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText(`💨 ${str.galeSurge}`, bx + 236, by + 35);
  }
  ctx.restore();

  // 6. Contextual Action Pill (Board Rig or Talk to Keeper) right above bottom center.
  const rigDist = Math.hypot(actors.player.x - actors.rig.x, actors.player.z - actors.rig.z);
  const nearLm = landmarks.find((lm) => Math.hypot(activePos.x - lm.x, activePos.z - lm.z) < lm.radius + 36);
  let actionHint = null;
  if (actors.mode === 'foot' && rigDist <= 26) actionHint = str.boardHint;
  else if (nearLm) actionHint = str.talkHint;
  if (actionHint && !expedition.dialogue) {
    ctx.save();
    ctx.font = '900 12px "Trebuchet MS", system-ui, sans-serif';
    const aw = ctx.measureText(actionHint).width + 26;
    ctx.fillStyle = '#ffcb47';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - aw * 0.5, height - 92, aw, 28, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#17232c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(actionHint, cx, height - 77.5);
    ctx.restore();
  }

  // 7. Bottom-Right Crisp Keybind Bar.
  const kw = Math.min(620, width - 380);
  const kx = width - kw - 18;
  const ky = height - 46;
  ctx.save();
  ctx.fillStyle = 'rgba(23, 35, 44, 0.84)';
  ctx.strokeStyle = 'rgba(212, 155, 53, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(kx, ky, kw, 30, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f7f1e0';
  ctx.font = '700 10.5px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(str.keybar, kx + kw * 0.5, ky + 19);
  ctx.restore();

  // 8. NPC Field Keeper Dialogue Strip (word-wrapped).
  if (expedition.dialogue) {
    const d = expedition.dialogue;
    const dw = Math.min(540, width * 0.48);
    const dx = width * 0.5 - dw * 0.5;
    ctx.save();
    ctx.font = '700 12.5px "Trebuchet MS", system-ui, sans-serif';
    const maxW = dw - 28;
    // Wrap nicely for both CJK and space-separated English text.
    const tokens = lang === 'zh' ? Array.from(d.line) : d.line.split(' ');
    const joiner = lang === 'zh' ? '' : ' ';
    const lines = [];
    let cur = '';
    for (let i = 0; i < tokens.length; i++) {
      const test = cur ? `${cur}${joiner}${tokens[i]}` : tokens[i];
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = tokens[i];
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    const dh = 36 + lines.length * 18;
    const dy = height - 66 - dh;

    ctx.fillStyle = 'rgba(247, 241, 224, 0.96)';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(dx, dy, dw, dh, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#287a6a';
    ctx.font = '900 11px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${d.keeper}  ·  ${d.place}`, dx + 14, dy + 19);
    ctx.fillStyle = '#17232c';
    ctx.font = '700 12.5px "Trebuchet MS", system-ui, sans-serif';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], dx + 14, dy + 38 + i * 18);
    }
    ctx.restore();
  }

  // 9. Stacked Toasts beneath top-left card.
  let toastY = 172;
  for (let i = 0; i < expedition.toasts.length; i++) {
    const t = expedition.toasts[i];
    ctx.save();
    ctx.globalAlpha = Math.min(1, t.timer);
    ctx.fillStyle = t.tone === 'good' ? '#1f7a66' : t.tone === 'warn' ? '#c94e36' : 'rgba(23, 35, 44, 0.92)';
    ctx.beginPath();
    ctx.roundRect(18, toastY, 296, 26, 7);
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(t.text, 28, toastY + 17);
    ctx.restore();
    toastY += 32;
  }
}
