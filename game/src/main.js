// VERDIGRIS BASIN — The Acoustic Cartographer
// Main game loop, input controller, camera rig, and offline state wiring.

import { sampleBasinElevation, WATER_LEVEL } from './terrain-strata.js';
import { createWorldProps, findLandmarkById } from './megastructure-landmarks.js';
import { createWindRibbons, updateWindRibbons, createEchoPing, updateEchoPings } from './wind-and-acoustics.js';
import { createActors, toggleRigMount, updateActors } from './surveyor-and-sailrig.js';
import { buildRoutePoints } from './route-navigation.js';
import {
  createExpeditionState,
  getActiveTargetLandmarkId,
  updateExpeditionProgress,
  onAcousticEvent,
  pushToast,
  showDialogue,
} from './expedition-tasks.js';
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
const actors = createActors();
const windRibbons = createWindRibbons(46);
const expedition = createExpeditionState();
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
  atlasOpen: false,
  routeMode: 'road',
  customPins: [],
  targetLandmarkId: 'harp-spire',
  landmarks: worldProps.landmarks,
  caches: worldProps.caches,
  flora: worldProps.flora,
  pennants: worldProps.pennants,
  actors,
  windRibbons,
  echoPings: [],
  expedition,
  route: null,
  camera: {
    x: 10,
    y: 72,
    z: 486,
    yaw: Math.PI + 0.04, // Looking straight north across Cobalt Mirror Flats toward Harp Spire
    pitch: 0.09,
    distance: 38,
    heightOffset: 16.5,
  },
};

function rebuildRoute() {
  const src = actors.mode === 'rig' ? actors.rig : actors.player;
  const targetLm = findLandmarkById(state.landmarks, state.targetLandmarkId);
  state.route = buildRoutePoints(src.x, src.z, targetLm.x, targetLm.z, state.routeMode, state.customPins);
}

// Fire one welcoming acoustic echo ping at launch so the opening vista feels alive!
state.echoPings.push(createEchoPing(actors.player.x, actors.player.z, 190, '#3de0d2'));
state.echoPings[0].radius = 52;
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

function triggerEchoPing() {
  if (actors.player.echoCooldown > 0) return;
  const src = actors.mode === 'rig' ? actors.rig : actors.player;
  state.echoPings.push(createEchoPing(src.x, src.z, 220, '#3de0d2'));
  actors.player.echoCooldown = 0.85;
  synth.playEchoPing(3 + Math.floor(Math.random() * 4));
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
  pushToast(expedition, `Route set to ${state.routeMode.toUpperCase()} line`, 'info');
  synth.playClick();
}

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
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
  if (key === 'q' && !e.repeat) {
    triggerEchoPing();
  }
  if (key === 'm' && !e.repeat) {
    toggleAtlas();
  }
  if (key === 'r' && !e.repeat) {
    cycleRouteMode();
  }
  if (key === 'n' && !e.repeat) {
    const muted = synth.toggleMute();
    pushToast(expedition, muted ? 'Audio muted' : 'Audio enabled', 'info');
  }
  if (key === 'escape' && state.atlasOpen) {
    toggleAtlas(false);
  }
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

// Mouse drag orbit camera & wheel zoom.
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
window.addEventListener('mouseup', () => {
  dragging = false;
});
canvas.addEventListener('wheel', (e) => {
  state.camera.distance = Math.max(20, Math.min(82, state.camera.distance + e.deltaY * 0.04));
}, { passive: true });

// Interactive Atlas controls & map clicking to plot custom 3D route pins.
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
document.getElementById('btn-atlas-close').addEventListener('click', () => toggleAtlas(false));
document.getElementById('btn-start-expedition').addEventListener('click', () => {
  titleBanner.classList.add('hidden');
  synth.playHarpChord();
});

atlasCanvas.addEventListener('click', (e) => {
  const rect = atlas.getAtlasRect(window.innerWidth, window.innerHeight);
  const world = atlas.screenToWorld(e.clientX, e.clientY, rect);
  if (!world) return;
  // Snap to nearby landmark if clicked near one.
  let hitLm = null;
  for (let i = 0; i < state.landmarks.length; i++) {
    const lm = state.landmarks[i];
    if (Math.hypot(world.x - lm.x, world.z - lm.z) < 75) {
      hitLm = lm;
      break;
    }
  }
  if (hitLm) {
    state.targetLandmarkId = hitLm.id;
    pushToast(expedition, `Target locked: ${hitLm.name}`, 'accent');
  } else {
    state.customPins.push({ x: world.x, z: world.z });
    if (state.customPins.length > 5) state.customPins.shift();
  }
  rebuildRoute();
  synth.playClick();
});

// Expose minimal read-only + staging helper for automated browser verification.
window.__verdigris = {
  getState: () => ({
    mode: actors.mode,
    x: Math.round(actors.player.x),
    z: Math.round(actors.player.z),
    speed: Math.round(actors.player.speed),
    atlasOpen: state.atlasOpen,
    target: state.targetLandmarkId,
    discovered: expedition.discoveredLandmarks,
    resonated: expedition.resonatedLandmarks,
  }),
  stageScene: (opts) => {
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
      actors.rig.y = Math.max(WATER_LEVEL + 0.15, sampleBasinElevation(opts.rig.x, opts.rig.z));
      if (opts.rig.heading !== undefined) actors.rig.heading = opts.rig.heading;
      if (opts.rig.speed !== undefined) actors.rig.speed = opts.rig.speed;
      if (opts.rig.carryingCore !== undefined) actors.rig.carryingCore = opts.rig.carryingCore;
      if (opts.rig.cargoStability !== undefined) actors.rig.cargoStability = opts.rig.cargoStability;
      if (opts.rig.sailTrim !== undefined) actors.rig.sailTrim = opts.rig.sailTrim;
    }
    if (opts.camera) {
      Object.assign(state.camera, opts.camera);
    }
    if (opts.targetLandmarkId) state.targetLandmarkId = opts.targetLandmarkId;
    if (opts.routeMode) state.routeMode = opts.routeMode;
    if (opts.customPins) state.customPins = opts.customPins;
    if (opts.contractIndex !== undefined) expedition.activeContractIndex = opts.contractIndex;
    if (opts.clearDialogue) {
      expedition.dialogue = null;
    }
    if (opts.resonateLandmarkId) {
      const lm = findLandmarkById(state.landmarks, opts.resonateLandmarkId);
      lm.discovered = true;
      lm.resonated = true;
      lm.resonancePulse = 1;
      expedition.discoveredLandmarks = state.landmarks.filter((l) => l.discovered).length;
      expedition.resonatedLandmarks = state.landmarks.filter((l) => l.resonated).length;
      if (opts.showKeeper) showDialogue(expedition, lm, 12);
    }
    if (opts.showKeeperId) {
      const lm = findLandmarkById(state.landmarks, opts.showKeeperId);
      showDialogue(expedition, lm, 12);
    }
    if (opts.ping) {
      const p = createEchoPing(opts.ping.x, opts.ping.z, opts.ping.maxRadius ?? 210, '#3de0d2');
      p.radius = opts.ping.radius ?? 58;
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
    updateActors(actors, input, dt, state.time, state.camera.yaw);
    const focus = actors.mode === 'rig' ? actors.rig : actors.player;
    updateWindRibbons(windRibbons, dt, state.time, focus.x, focus.z);
    updateEchoPings(state.echoPings, dt, state.landmarks, state.caches, (type, payload) => {
      onAcousticEvent(expedition, actors, state.landmarks, type, payload);
      if (type === 'landmark-resonated') synth.playHarpChord();
    });
    updateExpeditionProgress(expedition, actors, state.landmarks, state.caches, dt);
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
  if (state.atlasOpen) {
    atlas.renderAtlasOverlay(actx, w, h, state);
  }

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
