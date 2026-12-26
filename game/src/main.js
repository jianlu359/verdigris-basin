// VERDIGRIS BASIN — The Acoustic Cartographer (Round 2)
// Wires bilingual localization, 4-chapter campaign, Wind-Boost Gates, Stone Chime puzzles,
// NPC Outpost Camps with [F] talk/repair, Fast-Travel on Atlas, and [T] Time-of-Day cycle.

import { sampleBasinElevation, WATER_LEVEL } from './terrain-strata.js';
import { createWorldProps, findLandmarkById } from './megastructure-landmarks.js';
import { createWindRibbons, updateWindRibbons, createEchoPing, updateEchoPings } from './wind-and-acoustics.js';
import { createActors, toggleRigMount, updateActors, syncRigPoseToTerrain } from './surveyor-and-sailrig.js';
import { buildRoutePoints } from './route-navigation.js';
import {
  createExpeditionState,
  getActiveTargetLandmarkId,
  updateExpeditionProgress,
  onAcousticEvent,
  onWindGateTriggered,
  onStoneCircleActivated,
  pushToast,
  showDialogue,
} from './expedition-tasks.js';
import {
  createWorldActivities,
  updateWorldActivities,
  checkEchoStoneCircles,
} from './world-activities.js';
import { detectInitialLang, STRINGS, TIME_MODES, getLandmarkText } from './localization.js';
import { createPerspectiveRenderer } from './perspective-renderer.js';
import { createTopographicAtlas } from './topographic-atlas.js';
import { drawHud } from './hud.js';
import { createAcousticSynth } from './acoustic-synth.js';

const canvas = document.getElementById('world-canvas');
const ctx = canvas.getContext('2d');
const atlasOverlay = document.getElementById('atlas-overlay');
const atlasCanvas = document.getElementById('atlas-canvas');
const actx = atlasCanvas.getContext('2d');
const titleBanner = document.getElementById('title-banner');

const worldProps = createWorldProps();
// Place first Strata Cache directly ahead on the opening ridge vista for instant Chapter 1 onboarding!
worldProps.caches[0].x = 12;
worldProps.caches[0].z = 342;
worldProps.caches[0].y = Math.max(WATER_LEVEL + 0.8, sampleBasinElevation(12, 342));
worldProps.caches[0].revealed = true;

const activities = createWorldActivities(worldProps.landmarks);
const actors = createActors();
const windRibbons = createWindRibbons(48);
const expedition = createExpeditionState();
expedition.totalGates = activities.windGates.length;
expedition.totalChimes = activities.stoneCircles.length;

const renderer = createPerspectiveRenderer();
const atlas = createTopographicAtlas();
const synth = createAcousticSynth();

const input = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  sprint: false,
  jump: false,
};

const state = {
  time: 0,
  lang: detectInitialLang(),
  timeOfDay: 'day', // 'day' | 'sunset' | 'night'
  atlasOpen: false,
  routeMode: 'road',
  customPins: [],
  targetLandmarkId: 'cobalt-organ',
  landmarks: worldProps.landmarks,
  caches: worldProps.caches,
  flora: worldProps.flora,
  pennants: worldProps.pennants,
  activities,
  actors,
  windRibbons,
  echoPings: [],
  expedition,
  route: null,
  camera: {
    x: 12,
    y: 72,
    z: 416,
    yaw: Math.PI + 0.04,
    pitch: 0.13,
    distance: 34,
    heightOffset: 15.0,
  },
};

function syncLocalizedDom() {
  const s = STRINGS[state.lang];
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
  document.getElementById('title-kicker').textContent = s.kicker;
  document.getElementById('title-heading').textContent = s.title;
  document.getElementById('title-sub-en').textContent = s.titleEn;
  document.getElementById('title-sub').textContent = s.goalIntro;
  document.getElementById('title-steps').innerHTML = s.quickSteps.map((line) => `<li>${line}</li>`).join('');
  document.getElementById('btn-start-expedition').textContent = s.startBtn;

  document.getElementById('atlas-eyebrow').textContent = s.atlasEyebrow;
  document.getElementById('atlas-title').textContent = s.atlasTitle;
  document.getElementById('btn-route-road').textContent = s.roadBtn;
  document.getElementById('btn-route-tailwind').textContent = s.tailwindBtn;
  document.getElementById('btn-route-clear').textContent = s.clearBtn;
  document.getElementById('btn-fast-travel').textContent = s.fastTravelBtn;
  document.getElementById('btn-atlas-close').textContent = s.closeBtn;
  document.getElementById('atlas-hint').textContent = s.atlasHint;
}

syncLocalizedDom();

function rebuildRoute() {
  const src = actors.mode === 'rig' ? actors.rig : actors.player;
  const targetLm = findLandmarkById(state.landmarks, state.targetLandmarkId);
  state.route = buildRoutePoints(src.x, src.z, targetLm.x, targetLm.z, state.routeMode, state.customPins);
}

state.echoPings.push(createEchoPing(actors.player.x, actors.player.z, 190, '#3de0d2'));
state.echoPings[0].radius = 48;
rebuildRoute();

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  atlasCanvas.width = Math.round(w * dpr);
  atlasCanvas.height = Math.round(h * dpr);
  atlasCanvas.style.width = `${w}px`;
  atlasCanvas.style.height = `${h}px`;
  actx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function dismissTitle() {
  if (!titleBanner.classList.contains('hidden')) {
    titleBanner.classList.add('hidden');
    synth.playHarpChord();
  }
}

function triggerEchoPing() {
  if (actors.player.echoCooldown > 0) return;
  const src = actors.mode === 'rig' ? actors.rig : actors.player;
  const baseRadius = 230 * (actors.upgrades?.echoRange ? 1.25 : 1) * (actors.upgrades?.echo ? 1.3 : 1);
  state.echoPings.push(createEchoPing(src.x, src.z, baseRadius, '#3de0d2'));
  actors.player.echoCooldown = 0.78;
  synth.playEchoPing(3 + Math.floor(Math.random() * 4));
}

function interactKeeper() {
  const src = actors.mode === 'rig' ? actors.rig : actors.player;
  const near = state.landmarks
    .map((lm) => ({ lm, dist: Math.hypot(lm.x - src.x, lm.z - src.z) }))
    .sort((a, b) => a.dist - b.dist)[0];
  if (near && near.dist < near.lm.radius + 75) {
    showDialogue(expedition, near.lm, state.lang, 8.0);
    if (actors.rig.carryingCore && actors.rig.cargoStability < 100) {
      actors.rig.cargoStability = 100;
      pushToast(expedition, STRINGS[state.lang].repairedCore, 'good');
    }
    synth.playHarpChord();
  } else {
    pushToast(expedition, state.lang === 'zh' ? '靠近任意地标据点守望者按 [F] 对话' : 'Move near any landmark keeper to talk [F]', 'info');
  }
}

function fastTravelTo(landmarkId) {
  const lm = findLandmarkById(state.landmarks, landmarkId);
  if (!lm) return;
  if (actors.rig.carryingCore) {
    pushToast(expedition, STRINGS[state.lang].fastTravelBlocked, 'warn');
    return;
  }
  const destX = lm.x + 22;
  const destZ = lm.z + lm.radius + 16;
  const destY = Math.max(WATER_LEVEL + 0.3, sampleBasinElevation(destX, destZ));
  actors.rig.x = destX;
  actors.rig.z = destZ;
  actors.rig.y = destY;
  actors.rig.speed = 0;
  actors.player.x = destX - 6;
  actors.player.z = destZ + 4;
  actors.player.y = Math.max(WATER_LEVEL + 0.2, sampleBasinElevation(actors.player.x, actors.player.z));
  lm.discovered = true;
  expedition.discoveredLandmarks = state.landmarks.filter((l) => l.discovered).length;
  toggleAtlas(false);
  rebuildRoute();
  pushToast(expedition, `${STRINGS[state.lang].fastTravelDone} ${getLandmarkText(lm, state.lang).name}`, 'good');
  synth.playHarpChord();
}

function toggleAtlas(forceState) {
  state.atlasOpen = typeof forceState === 'boolean' ? forceState : !state.atlasOpen;
  atlasOverlay.classList.toggle('hidden', !state.atlasOpen);
  synth.playClick();
}

function cycleRouteMode() {
  state.routeMode = state.routeMode === 'road' ? 'tailwind' : 'road';
  state.targetLandmarkId = getActiveTargetLandmarkId(expedition);
  rebuildRoute();
  pushToast(expedition, state.lang === 'zh' ? `路线已切换：${state.routeMode === 'road' ? '白垩公路' : '顺风线'}` : `Route set to ${state.routeMode.toUpperCase()}`, 'info');
  synth.playClick();
}

function cycleTimeOfDay() {
  const order = ['day', 'sunset', 'night'];
  state.timeOfDay = order[(order.indexOf(state.timeOfDay) + 1) % order.length];
  pushToast(expedition, `${state.lang === 'zh' ? '天色切换：' : 'Sky: '}${TIME_MODES[state.timeOfDay][state.lang]}`, 'info');
  synth.playClick();
}

function toggleLanguage() {
  state.lang = state.lang === 'zh' ? 'en' : 'zh';
  syncLocalizedDom();
  pushToast(expedition, state.lang === 'zh' ? '已切换为中文' : 'Switched to English', 'info');
  synth.playClick();
}

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (!titleBanner.classList.contains('hidden') && (key === 'enter' || key === ' ')) {
    dismissTitle();
    e.preventDefault();
    return;
  }
  if (key === 'w' || key === 'arrowup') input.forward = true;
  if (key === 's' || key === 'arrowdown') input.backward = true;
  if (key === 'a' || key === 'arrowleft') input.left = true;
  if (key === 'd' || key === 'arrowright') input.right = true;
  if (key === 'shift') input.sprint = true;
  if (key === ' ') {
    input.jump = true;
    e.preventDefault();
  }
  if (key === 'e' && !e.repeat) {
    const res = toggleRigMount(actors);
    pushToast(expedition, res.message, res.changed ? 'good' : 'warn');
    synth.playClick();
  }
  if (key === 'q' && !e.repeat) triggerEchoPing();
  if (key === 'f' && !e.repeat) interactKeeper();
  if (key === 'm' && !e.repeat) toggleAtlas();
  if (key === 'r' && !e.repeat) cycleRouteMode();
  if (key === 't' && !e.repeat) cycleTimeOfDay();
  if (key === 'l' && !e.repeat) toggleLanguage();
  if (key === '1' || key === '2' || key === '3' || key === '4') {
    const idx = Number(key) - 1;
    expedition.activeContractIndex = idx;
    state.targetLandmarkId = getActiveTargetLandmarkId(expedition);
    rebuildRoute();
    pushToast(expedition, expedition.contracts[idx].title[state.lang], 'info');
  }
  if (key === 'n' && !e.repeat) {
    const muted = synth.toggleMute();
    pushToast(expedition, muted ? 'Audio muted' : 'Audio enabled', 'info');
  }
  if (key === 'escape' && state.atlasOpen) toggleAtlas(false);
});

window.addEventListener('keyup', (e) => {
  const key = e.key.toLowerCase();
  if (key === 'w' || key === 'arrowup') input.forward = false;
  if (key === 's' || key === 'arrowdown') input.backward = false;
  if (key === 'a' || key === 'arrowleft') input.left = false;
  if (key === 'd' || key === 'arrowright') input.right = false;
  if (key === 'shift') input.sprint = false;
  if (key === ' ') input.jump = false;
});

let dragging = false;
let lastMouseX = 0;
let lastMouseY = 0;
canvas.addEventListener('mousedown', (e) => {
  synth.unlock();
  if (e.button === 0) {
    dragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  }
});
window.addEventListener('mousemove', (e) => {
  if (!dragging || state.atlasOpen) return;
  const dx = e.clientX - lastMouseX;
  const dy = e.clientY - lastMouseY;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  state.camera.yaw -= dx * 0.0055;
  state.camera.pitch = Math.max(-0.22, Math.min(0.45, state.camera.pitch + dy * 0.004));
});
window.addEventListener('mouseup', () => { dragging = false; });
canvas.addEventListener('wheel', (e) => {
  state.camera.distance = Math.max(20, Math.min(82, state.camera.distance + e.deltaY * 0.04));
}, { passive: true });

document.getElementById('btn-route-road').addEventListener('click', () => {
  state.routeMode = 'road';
  rebuildRoute();
  synth.playClick();
});
document.getElementById('btn-route-tailwind').addEventListener('click', () => {
  state.routeMode = 'tailwind';
  rebuildRoute();
  synth.playClick();
});
document.getElementById('btn-route-clear').addEventListener('click', () => {
  state.customPins = [];
  rebuildRoute();
  synth.playClick();
});
document.getElementById('btn-fast-travel').addEventListener('click', () => {
  fastTravelTo(state.targetLandmarkId);
});
document.getElementById('btn-atlas-close').addEventListener('click', () => toggleAtlas(false));
document.getElementById('btn-start-expedition').addEventListener('click', dismissTitle);

atlasCanvas.addEventListener('click', (e) => {
  const rect = atlas.getAtlasRect(window.innerWidth, window.innerHeight);
  const world = atlas.screenToWorld(e.clientX, e.clientY, rect);
  if (!world) return;
  const hitLm = state.landmarks.find((lm) => Math.hypot(world.x - lm.x, world.z - lm.z) < 75);
  if (hitLm) {
    state.targetLandmarkId = hitLm.id;
    pushToast(expedition, `${STRINGS[state.lang].targetLbl}: ${getLandmarkText(hitLm, state.lang).name}`, 'accent');
  } else {
    state.customPins.push({ x: world.x, z: world.z });
    if (state.customPins.length > 5) state.customPins.shift();
  }
  rebuildRoute();
  synth.playClick();
});

atlasCanvas.addEventListener('dblclick', (e) => {
  const rect = atlas.getAtlasRect(window.innerWidth, window.innerHeight);
  const world = atlas.screenToWorld(e.clientX, e.clientY, rect);
  if (!world) return;
  const hitLm = state.landmarks.find((lm) => Math.hypot(world.x - lm.x, world.z - lm.z) < 80);
  if (hitLm && hitLm.discovered) fastTravelTo(hitLm.id);
});

window.__verdigris = {
  getState: () => ({
    mode: actors.mode,
    lang: state.lang,
    sky: state.timeOfDay,
    x: Math.round(actors.player.x),
    z: Math.round(actors.player.z),
    speed: Math.round(actors.player.speed),
    atlasOpen: state.atlasOpen,
    target: state.targetLandmarkId,
    mastery: expedition.masteryPercent,
    discovered: expedition.discoveredLandmarks,
    resonated: expedition.resonatedLandmarks,
    gates: expedition.gatesPassed,
    chimes: expedition.chimesActivated,
  }),
  stageScene: (opts) => {
    titleBanner.classList.add('hidden');
    if (opts.lang) { state.lang = opts.lang; syncLocalizedDom(); }
    if (opts.timeOfDay) state.timeOfDay = opts.timeOfDay;
    if (opts.clearParticles) actors.particles.length = 0;
    if (typeof opts.atlasOpen === 'boolean') toggleAtlas(opts.atlasOpen);
    if (opts.mode === 'rig' && actors.mode !== 'rig') {
      actors.mode = 'rig';
      actors.rig.sailDeployed = true;
    } else if (opts.mode === 'foot' && actors.mode !== 'foot') {
      actors.mode = 'foot';
    }
    if (opts.player) {
      actors.player.x = opts.player.x;
      actors.player.z = opts.player.z;
      actors.player.y = Math.max(WATER_LEVEL + 0.1, sampleBasinElevation(opts.player.x, opts.player.z));
      if (opts.player.heading !== undefined) actors.player.heading = opts.player.heading;
      for (let i = 0; i < actors.player.scarf.length; i++) {
        actors.player.scarf[i].x = actors.player.x + i * 0.7;
        actors.player.scarf[i].y = actors.player.y + 3.5;
        actors.player.scarf[i].z = actors.player.z + i * 0.25;
      }
    }
    if (opts.rig) {
      actors.rig.x = opts.rig.x;
      actors.rig.z = opts.rig.z;
      if (opts.rig.heading !== undefined) actors.rig.heading = opts.rig.heading;
      if (opts.rig.speed !== undefined) actors.rig.speed = opts.rig.speed;
      if (opts.rig.carryingCore !== undefined) actors.rig.carryingCore = opts.rig.carryingCore;
      if (opts.rig.cargoStability !== undefined) actors.rig.cargoStability = opts.rig.cargoStability;
      if (opts.rig.sailTrim !== undefined) actors.rig.sailTrim = opts.rig.sailTrim;
      if (opts.rig.steer !== undefined) actors.rig.steer = opts.rig.steer;
      syncRigPoseToTerrain(actors.rig, null);
      if (actors.mode === 'rig') {
        const fx = Math.sin(actors.rig.heading);
        const fz = Math.cos(actors.rig.heading);
        const ax = actors.rig.x - fx * 1.24;
        const ay = actors.rig.y + 4.18;
        const az = actors.rig.z - fz * 1.24;
        for (let i = 0; i < actors.player.scarf.length; i++) {
          actors.player.scarf[i].x = ax - fx * i * 0.65;
          actors.player.scarf[i].y = ay - i * 0.05;
          actors.player.scarf[i].z = az - fz * i * 0.65;
        }
      }
    }
    if (opts.camera) Object.assign(state.camera, opts.camera);
    if (opts.targetLandmarkId) state.targetLandmarkId = opts.targetLandmarkId;
    if (opts.routeMode) state.routeMode = opts.routeMode;
    if (opts.customPins) state.customPins = opts.customPins;
    if (opts.contractIndex !== undefined) expedition.activeContractIndex = opts.contractIndex;
    if (opts.clearDialogue) expedition.dialogue = null;
    if (opts.resonateLandmarkId) {
      const lm = findLandmarkById(state.landmarks, opts.resonateLandmarkId);
      lm.discovered = true;
      lm.resonated = true;
      lm.resonancePulse = 1;
      expedition.discoveredLandmarks = state.landmarks.filter((l) => l.discovered).length;
      expedition.resonatedLandmarks = state.landmarks.filter((l) => l.resonated).length;
      if (opts.showKeeper) showDialogue(expedition, lm, state.lang, 12);
    }
    if (opts.showKeeperId) {
      const lm = findLandmarkById(state.landmarks, opts.showKeeperId);
      showDialogue(expedition, lm, state.lang, 12);
    }
    if (opts.ping) {
      const p = createEchoPing(opts.ping.x, opts.ping.z, opts.ping.maxRadius ?? 220, '#3de0d2');
      p.radius = opts.ping.radius ?? 56;
      p.alpha = 0.9;
      state.echoPings = [p];
    }
    rebuildRoute();
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.render(ctx, w, h, state);
    drawHud(ctx, w, h, state, atlas);
    if (state.atlasOpen) atlas.renderAtlasOverlay(actx, w, h, state);
  },
};

function updateCamera(dt) {
  const focus = actors.mode === 'rig' ? actors.rig : actors.player;
  if (actors.mode === 'rig' && Math.abs(actors.rig.speed) > 4 && !dragging) {
    let diff = actors.rig.heading - state.camera.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.camera.yaw += diff * Math.min(1, dt * 2.2);
  }
  const targetCamX = focus.x - Math.sin(state.camera.yaw) * state.camera.distance;
  const targetCamZ = focus.z - Math.cos(state.camera.yaw) * state.camera.distance;
  const camGround = Math.max(WATER_LEVEL + 4, sampleBasinElevation(targetCamX, targetCamZ));
  const targetCamY = Math.max(camGround + 7.5, focus.y + state.camera.heightOffset);

  const follow = Math.min(1, dt * 7);
  state.camera.x += (targetCamX - state.camera.x) * follow;
  state.camera.y += (targetCamY - state.camera.y) * follow;
  state.camera.z += (targetCamZ - state.camera.z) * follow;
}

let lastTime = performance.now();
let routeTimer = 0;

function tick(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  state.time += dt;

  if (!state.atlasOpen) {
    updateActors(actors, input, dt, state.time, state.camera.yaw, {
      landmarks: state.landmarks,
      camps: activities.camps,
    });
    const focus = actors.mode === 'rig' ? actors.rig : actors.player;
    updateWindRibbons(windRibbons, dt, state.time, focus.x, focus.z);
    updateEchoPings(state.echoPings, dt, state.landmarks, state.caches, (type, payload) => {
      onAcousticEvent(expedition, actors, state.landmarks, type, payload, state.lang);
      if (type === 'landmark-resonated') synth.playHarpChord();
    });
    for (let i = 0; i < state.echoPings.length; i++) {
      checkEchoStoneCircles(state.echoPings[i], activities.stoneCircles, (sc) => {
        onStoneCircleActivated(expedition, actors, state.caches, sc, state.lang);
        synth.playHarpChord();
      });
    }
    updateWorldActivities(activities, actors, dt, state.time, (gate, newly) => {
      onWindGateTriggered(expedition, gate, newly, state.lang);
      synth.playEchoPing(6);
    });
    updateExpeditionProgress(expedition, actors, state.landmarks, state.caches, dt, state.lang);
    updateCamera(dt);

    routeTimer += dt;
    if (routeTimer > 0.35) {
      routeTimer = 0;
      rebuildRoute();
    }
  }

  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.render(ctx, w, h, state);
  drawHud(ctx, w, h, state, atlas);
  if (state.atlasOpen) atlas.renderAtlasOverlay(actx, w, h, state);

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
