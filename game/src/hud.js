// Crisp graphic-novel diegetic HUD drawn directly over the viewport canvas:
// Top horizon compass tape, active expedition task card, NPC dialogue strip,
// vehicle/echo telemetry bar, and keybind prompts.

import { sampleWindVector } from './wind-and-acoustics.js';
import { classifyBiomeStratum } from './terrain-strata.js';

export function drawHud(ctx, width, height, state, atlas) {
  const { actors, camera, landmarks, expedition, route, targetLandmarkId, time } = state;
  const activePos = actors.mode === 'rig' ? actors.rig : actors.player;
  const biome = classifyBiomeStratum(activePos.x, activePos.z, activePos.y);
  const wind = sampleWindVector(activePos.x, activePos.z, time);

  // 1. Top Horizon Compass Tape with Landmark Icons & Distances.
  const cw = Math.min(540, width * 0.44);
  const cx = width * 0.5;
  const cy = 16;
  ctx.save();
  ctx.fillStyle = 'rgba(23, 35, 44, 0.84)';
  ctx.strokeStyle = '#d49b35';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - cw * 0.5, cy, cw, 34, 9);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - cw * 0.5 + 4, cy + 2, cw - 8, 30, 7);
  ctx.clip();

  const cardinals = [
    ['N', Math.PI],
    ['E', Math.PI * 0.5],
    ['S', 0],
    ['W', -Math.PI * 0.5],
  ];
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
    ctx.fillText(lbl, x, cy + 17);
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
    ctx.lineTo(x + (isTgt ? 5 : 3.5), cy + 13);
    ctx.lineTo(x, cy + 20);
    ctx.lineTo(x - (isTgt ? 5 : 3.5), cy + 13);
    ctx.closePath();
    ctx.fill();
    if (isTgt) {
      const dist = Math.round(Math.hypot(lm.x - activePos.x, lm.z - activePos.z));
      ctx.font = '800 9px "Trebuchet MS", system-ui, sans-serif';
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(`${dist}m`, x, cy + 27);
    }
  }
  ctx.restore();

  // Center caret.
  ctx.fillStyle = '#3de0d2';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 4);
  ctx.lineTo(cx - 5, cy - 3);
  ctx.lineTo(cx + 5, cy - 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 2. Top-Left Active Expedition Task Card.
  const contract = expedition.contracts[expedition.activeContractIndex];
  if (contract) {
    const tx = 18;
    const ty = 16;
    const tw = 276;
    const th = 122;
    ctx.save();
    ctx.fillStyle = 'rgba(247, 241, 224, 0.92)';
    ctx.strokeStyle = '#17232c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(tx, ty, tw, th, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#c94e36';
    ctx.font = '900 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`EXPEDITION · ${biome.name.toUpperCase()}`, tx + 12, ty + 18);

    ctx.fillStyle = '#17232c';
    ctx.font = '900 15px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText(contract.title, tx + 12, ty + 38);

    let sy = ty + 59;
    for (let i = 0; i < contract.steps.length; i++) {
      const s = contract.steps[i];
      ctx.fillStyle = s.done ? '#287a6a' : '#2d3f4a';
      ctx.font = '800 11.5px "Trebuchet MS", system-ui, sans-serif';
      ctx.fillText(`${s.done ? '✔' : '◆'} ${s.label}`, tx + 12, sy);
      sy += 17;
    }

    ctx.fillStyle = '#2568a6';
    ctx.font = '800 10.5px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText(
      `Landmarks ${expedition.discoveredLandmarks}/${expedition.totalLandmarks} · Echoes ${expedition.resonatedLandmarks}/8 · Caches ${expedition.collectedCaches}/${expedition.totalCaches}`,
      tx + 12,
      ty + th - 10,
    );
    ctx.restore();
  }

  // 3. Top-Right 1:1 Topographic Minimap.
  atlas.drawMinimap(ctx, width - 208, 22, 186, 186, state);

  // 4. Bottom-Left Telemetry Strip (Mode, Speed, Wind, Cargo Stability).
  const bx = 18;
  const by = height - 74;
  const bw = actors.rig.carryingCore ? 344 : 262;
  const bh = 56;
  ctx.save();
  ctx.fillStyle = 'rgba(23, 35, 44, 0.88)';
  ctx.strokeStyle = actors.mode === 'rig' ? '#ff922b' : '#3de0d2';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = actors.mode === 'rig' ? '#ff922b' : '#3de0d2';
  ctx.font = '900 11px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(actors.mode === 'rig' ? 'WIND-SAIL RIG' : 'SURVEYOR LIN (ON FOOT)', bx + 12, by + 18);

  const kmh = Math.round(activePos.speed * 1.9);
  ctx.fillStyle = '#fffaf0';
  ctx.font = '900 20px "Trebuchet MS", system-ui, sans-serif';
  ctx.fillText(`${kmh} km/h`, bx + 12, by + 42);

  ctx.fillStyle = '#b6e6ee';
  ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
  ctx.fillText(`WIND ${Math.round(wind.speed)} kt`, bx + 120, by + 28);
  ctx.fillStyle = '#f5c258';
  ctx.fillText(`ROUTE ${Math.round(route.totalDist)} m`, bx + 120, by + 44);

  if (actors.rig.carryingCore) {
    const stab = Math.round(actors.rig.cargoStability);
    ctx.fillStyle = '#7afff1';
    ctx.font = '800 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText(`CORE ${stab}%`, bx + 258, by + 20);
    ctx.fillStyle = '#334654';
    ctx.fillRect(bx + 258, by + 28, 74, 10);
    ctx.fillStyle = stab > 60 ? '#3de0d2' : '#ff6b4a';
    ctx.fillRect(bx + 258, by + 28, 74 * (stab / 100), 10);
  }
  ctx.restore();

  // 5. Bottom-Right Crisp Keybind Bar.
  const kx = width - 454;
  const ky = height - 46;
  ctx.save();
  ctx.fillStyle = 'rgba(23, 35, 44, 0.8)';
  ctx.strokeStyle = 'rgba(212, 155, 53, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(kx, ky, 436, 30, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f7f1e0';
  ctx.font = '700 11px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASD Move · E Rig · Shift Sail/Sprint · Q Echo · R Route · M Atlas · Drag Look', kx + 218, ky + 19);
  ctx.restore();

  // 6. NPC Field Keeper Dialogue Strip with clean word wrapping (never truncates mid-word).
  if (expedition.dialogue) {
    const d = expedition.dialogue;
    const dw = Math.min(540, width * 0.48);
    const dx = width * 0.5 - dw * 0.5;
    ctx.save();
    ctx.font = '700 12.5px "Trebuchet MS", system-ui, sans-serif';
    const maxW = dw - 28;
    const words = d.line.split(' ');
    const lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      const test = cur ? `${cur} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = words[i];
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    const dh = 36 + lines.length * 17;
    const dy = height - 68 - dh;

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
    ctx.fillText(`${d.keeper.toUpperCase()}  ·  ${d.place}`, dx + 14, dy + 19);
    ctx.fillStyle = '#17232c';
    ctx.font = '700 12.5px "Trebuchet MS", system-ui, sans-serif';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], dx + 14, dy + 38 + i * 17);
    }
    ctx.restore();
  }

  // 7. Stacked Toasts beneath top-left card.
  let toastY = 148;
  for (let i = 0; i < expedition.toasts.length; i++) {
    const t = expedition.toasts[i];
    ctx.save();
    ctx.globalAlpha = Math.min(1, t.timer);
    ctx.fillStyle = t.tone === 'good' ? '#1f7a66' : t.tone === 'warn' ? '#c94e36' : 'rgba(23, 35, 44, 0.9)';
    ctx.beginPath();
    ctx.roundRect(18, toastY, 276, 26, 7);
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(t.text, 28, toastY + 17);
    ctx.restore();
    toastY += 32;
  }
}
