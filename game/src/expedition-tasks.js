// Multi-stage expedition contracts, NPC field dialogues, codex counters, and upgrades.

export function createExpeditionState() {
  return {
    activeContractIndex: 0,
    contracts: [
      {
        id: 'triangulation',
        title: 'Acoustic Triangulation',
        subtitle: 'Resonate 3 skyline monuments with Echo Ping [Q]',
        steps: [
          { label: 'Cobalt Organ Monoliths', landmarkId: 'cobalt-organ', done: false },
          { label: 'Cinnabar Great Arch', landmarkId: 'cinnabar-arch', done: false },
          { label: 'Aeolian Harp Spire', landmarkId: 'harp-spire', done: false },
        ],
        reward: 'Harmonic Sail Trim (+18% Tailwind)',
        completed: false,
      },
      {
        id: 'core-haul',
        title: 'Fragile Seismic Core Haul',
        subtitle: 'Drive the core from Great Arch to Sundial Obs. (>60% stability)',
        steps: [
          { label: 'Collect core at Cinnabar Great Arch', landmarkId: 'cinnabar-arch', done: false },
          { label: 'Deliver intact to Sundial Observatory', landmarkId: 'sundial-obs', done: false },
        ],
        reward: 'Resonance Suspension Dampers',
        completed: false,
      },
      {
        id: 'barometer-run',
        title: 'Tailwind Barometer Run',
        subtitle: 'Cross the Salt Relay & resonate the Harp Spire',
        steps: [
          { label: 'Check in at Saltglass Relay Outpost', landmarkId: 'saltglass-relay', done: false },
          { label: 'Sound the Travertine Echo Kilns', landmarkId: 'echo-kilns', done: false },
        ],
        reward: 'Master Cartographer Seal',
        completed: false,
      },
    ],
    collectedCaches: 0,
    totalCaches: 18,
    discoveredLandmarks: 1,
    totalLandmarks: 8,
    resonatedLandmarks: 0,
    dialogue: null, // { keeper, title, line, timer }
    toasts: [],
  };
}

export function pushToast(exp, text, tone = 'info') {
  exp.toasts.unshift({ text, tone, timer: 4.2 });
  if (exp.toasts.length > 3) exp.toasts.pop();
}

export function showDialogue(exp, landmark, duration = 6.5) {
  exp.dialogue = {
    keeper: landmark.keeper,
    place: landmark.name,
    line: landmark.line,
    color: landmark.accent,
    timer: duration,
  };
}

export function getActiveTargetLandmarkId(exp) {
  const c = exp.contracts[exp.activeContractIndex];
  if (c && !c.completed) {
    const nextStep = c.steps.find((s) => !s.done);
    if (nextStep) return nextStep.landmarkId;
  }
  return 'harp-spire';
}

export function updateExpeditionProgress(exp, actors, landmarks, caches, dt) {
  // Fade dialogues and toast alerts.
  if (exp.dialogue) {
    exp.dialogue.timer -= dt;
    if (exp.dialogue.timer <= 0) exp.dialogue = null;
  }
  for (let i = exp.toasts.length - 1; i >= 0; i--) {
    exp.toasts[i].timer -= dt;
    if (exp.toasts[i].timer <= 0) exp.toasts.splice(i, 1);
  }

  const px = actors.mode === 'rig' ? actors.rig.x : actors.player.x;
  const pz = actors.mode === 'rig' ? actors.rig.z : actors.player.z;

  // Discover landmarks on proximity.
  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const dist = Math.hypot(px - lm.x, pz - lm.z);
    if (!lm.discovered && dist < lm.radius + 78) {
      lm.discovered = true;
      exp.discoveredLandmarks = landmarks.filter((l) => l.discovered).length;
      pushToast(exp, `Discovered ${lm.name}`, 'accent');
      showDialogue(exp, lm);
    }

    // Core Haul pickup & delivery triggers.
    const coreContract = exp.contracts[1];
    if (!coreContract.completed && lm.id === 'cinnabar-arch' && dist < lm.radius + 45 && !actors.rig.carryingCore) {
      actors.rig.carryingCore = true;
      actors.rig.cargoStability = 100;
      coreContract.steps[0].done = true;
      pushToast(exp, 'Seismic Core loaded! Keep stability >60% to Sundial Obs.', 'warn');
    }
    if (!coreContract.completed && lm.id === 'sundial-obs' && dist < lm.radius + 48 && actors.rig.carryingCore) {
      actors.rig.carryingCore = false;
      coreContract.steps[1].done = true;
      coreContract.completed = true;
      pushToast(exp, `Core Delivered (${Math.round(actors.rig.cargoStability)}%)! Contract Complete`, 'good');
    }

    // Barometer Run Salt Relay check-in.
    const baro = exp.contracts[2];
    if (!baro.completed && lm.id === 'saltglass-relay' && dist < lm.radius + 46 && !baro.steps[0].done) {
      baro.steps[0].done = true;
      pushToast(exp, 'Barometer synced at Saltglass Relay!', 'good');
    }
  }

  // Collect Strata Caches on proximity.
  for (let i = 0; i < caches.length; i++) {
    const c = caches[i];
    if (!c.collected && Math.hypot(px - c.x, pz - c.z) < 20) {
      c.collected = true;
      c.revealed = true;
      exp.collectedCaches = caches.filter((item) => item.collected).length;
      pushToast(exp, `Collected Strata Cache (${exp.collectedCaches}/${exp.totalCaches})`, 'accent');
    }
  }
}

export function onAcousticEvent(exp, actors, landmarks, type, payload) {
  if (type === 'cache-revealed') {
    pushToast(exp, `Echo revealed Strata Cache #${payload.index}`, 'accent');
    return;
  }
  if (type === 'landmark-resonated' || type === 'landmark-chime') {
    exp.discoveredLandmarks = landmarks.filter((l) => l.discovered).length;
    exp.resonatedLandmarks = landmarks.filter((l) => l.resonated).length;
    showDialogue(exp, payload, 7.0);

    // Check Triangulation contract steps.
    const tri = exp.contracts[0];
    for (let i = 0; i < tri.steps.length; i++) {
      if (tri.steps[i].landmarkId === payload.id && !tri.steps[i].done) {
        tri.steps[i].done = true;
      }
    }
    if (!tri.completed && tri.steps.every((s) => s.done)) {
      tri.completed = true;
      actors.rig.turboBoost = 1.18;
      pushToast(exp, 'Triangulation Complete! Harmonic Sail Trim unlocked', 'good');
    }

    // Check Kilns step in Barometer Run.
    const baro = exp.contracts[2];
    if (payload.id === 'echo-kilns' && !baro.steps[1].done) {
      baro.steps[1].done = true;
      pushToast(exp, 'Travertine Echo Kilns attuned!', 'good');
    }
    if (!baro.completed && baro.steps.every((s) => s.done)) {
      baro.completed = true;
      pushToast(exp, 'Master Cartographer Seal earned!', 'good');
    }
  }
}
