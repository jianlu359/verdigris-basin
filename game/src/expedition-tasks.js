// 4-chapter guided expedition campaign with clear onboarding, Basin Mastery %,
// field upgrades, NPC dialogues, and live next-step objective prompts.

import { getLandmarkText } from './localization.js';

export function createExpeditionState() {
  return {
    activeContractIndex: 0,
    contracts: [
      {
        id: 'departure-trial',
        chapter: 1,
        title: { zh: '第1章：风帆与初响', en: 'Ch 1: First Echo & Wind-Sail' },
        steps: [
          {
            id: 'step-first-cache',
            kind: 'cache',
            label: { zh: '按 [Q] 扫描并拾取 1 枚晶核', en: 'Ping [Q] & collect 1 Strata Cache' },
            landmarkId: 'brass-depot',
            done: false,
          },
          {
            id: 'step-board-rig',
            kind: 'board',
            label: { zh: '靠近风帆车按 [E] 登车', en: 'Board the Wind-Sail Rig [E]' },
            landmarkId: 'brass-depot',
            done: false,
          },
          {
            id: 'step-organ-echo',
            kind: 'echo',
            label: { zh: '沿路线抵钴蓝管风琴柱按 [Q]', en: 'Resonate Cobalt Organ Pillars [Q]' },
            landmarkId: 'cobalt-organ',
            done: false,
          },
        ],
        reward: { zh: '回声扫描半径 +25%', en: 'Echo Range +25%' },
        completed: false,
      },
      {
        id: 'triangulation',
        chapter: 2,
        title: { zh: '第2章：三塔声学三角测量', en: 'Ch 2: Skyline Triangulation' },
        steps: [
          {
            id: 'step-arch-echo',
            kind: 'echo',
            label: { zh: '共鸣朱砂大拱门 [Q]', en: 'Resonate Cinnabar Great Arch [Q]' },
            landmarkId: 'cinnabar-arch',
            done: false,
          },
          {
            id: 'step-sundial-echo',
            kind: 'echo',
            label: { zh: '共鸣巨型日晷观测台 [Q]', en: 'Resonate Sundial Observatory [Q]' },
            landmarkId: 'sundial-obs',
            done: false,
          },
          {
            id: 'step-spire-echo',
            kind: 'echo',
            label: { zh: '登顶紫晶脊唤醒风弦巨塔 [Q]', en: 'Resonate Aeolian Harp Spire [Q]' },
            landmarkId: 'harp-spire',
            done: false,
          },
        ],
        reward: { zh: '谐波帆面 (+20% 顺风速)', en: 'Harmonic Sail (+20% Tailwind)' },
        completed: false,
      },
      {
        id: 'core-haul',
        chapter: 3,
        title: { zh: '第3章：易碎地震晶核护送', en: 'Ch 3: Seismic Core Haul' },
        steps: [
          {
            id: 'step-load-core',
            kind: 'visit',
            label: { zh: '前往朱砂拱门装载晶核', en: 'Load Seismic Core at Great Arch' },
            landmarkId: 'cinnabar-arch',
            done: false,
          },
          {
            id: 'step-deliver-core',
            kind: 'deliver',
            label: { zh: '送至日晷观测台 (稳定>60%)', en: 'Deliver to Sundial Obs. (>60%)' },
            landmarkId: 'sundial-obs',
            done: false,
          },
        ],
        reward: { zh: '陀螺避震悬挂 (减震 70%)', en: 'Gyro Dampers (-70% Shake)' },
        completed: false,
      },
      {
        id: 'gale-relay',
        chapter: 4,
        title: { zh: '第4章：疾风盐镜与百工陶窑', en: 'Ch 4: Gale Relay & Echo Kilns' },
        steps: [
          {
            id: 'step-gates-3',
            kind: 'gates',
            label: { zh: '穿越 3 座风流加速门', en: 'Pass 3 Wind-Boost Gates' },
            landmarkId: 'saltglass-relay',
            done: false,
          },
          {
            id: 'step-relay',
            kind: 'visit',
            label: { zh: '造访东南盐玻气象哨站', en: 'Visit Saltglass Relay Outpost' },
            landmarkId: 'saltglass-relay',
            done: false,
          },
          {
            id: 'step-kilns-echo',
            kind: 'echo',
            label: { zh: '唤醒南境钙华回声陶窑 [Q]', en: 'Resonate Travertine Echo Kilns [Q]' },
            landmarkId: 'echo-kilns',
            done: false,
          },
        ],
        reward: { zh: '首席测绘师桂冠 & 终章和弦', en: 'Master Cartographer Crown' },
        completed: false,
      },
    ],
    collectedCaches: 0,
    totalCaches: 18,
    discoveredLandmarks: 1,
    totalLandmarks: 8,
    resonatedLandmarks: 0,
    gatesPassed: 0,
    totalGates: 14,
    chimesActivated: 0,
    totalChimes: 6,
    masteryPercent: 0,
    dialogue: null,
    toasts: [],
  };
}

export function pushToast(exp, text, tone = 'info') {
  exp.toasts.unshift({ text, tone, timer: 4.4 });
  if (exp.toasts.length > 3) exp.toasts.pop();
}

export function showDialogue(exp, landmark, lang = 'zh', duration = 7.0) {
  const txt = getLandmarkText(landmark, lang);
  exp.dialogue = {
    keeper: txt.keeper,
    place: txt.name,
    line: txt.line,
    color: landmark.accent,
    timer: duration,
  };
}

export function recomputeMastery(exp) {
  const lmScore = (exp.resonatedLandmarks / exp.totalLandmarks) * 40;
  const contractDone = exp.contracts.filter((c) => c.completed).length;
  const conScore = (contractDone / exp.contracts.length) * 30;
  const cacheScore = (exp.collectedCaches / exp.totalCaches) * 15;
  const chimeScore = (exp.chimesActivated / exp.totalChimes) * 10;
  const gateScore = Math.min(1, exp.gatesPassed / 6) * 5;
  exp.masteryPercent = Math.min(100, Math.round(lmScore + conScore + cacheScore + chimeScore + gateScore));
}

export function getActiveTargetLandmarkId(exp) {
  const c = exp.contracts[exp.activeContractIndex];
  if (c && !c.completed) {
    const nextStep = c.steps.find((s) => !s.done);
    if (nextStep) return nextStep.landmarkId;
  }
  const fallback = exp.contracts.find((con) => !con.completed);
  if (fallback) {
    const st = fallback.steps.find((s) => !s.done);
    if (st) return st.landmarkId;
  }
  return 'harp-spire';
}

export function getLiveObjectiveBanner(exp, actors, landmarks, caches, lang = 'zh') {
  const c = exp.contracts[exp.activeContractIndex];
  const step = c && !c.completed ? c.steps.find((s) => !s.done) : null;
  const px = actors.mode === 'rig' ? actors.rig.x : actors.player.x;
  const pz = actors.mode === 'rig' ? actors.rig.z : actors.player.z;

  if (!step) {
    return {
      text: lang === 'zh'
        ? `🎉 全部 4 章已完成！继续探索并唤醒剩余巨构 (${exp.resonatedLandmarks}/8)`
        : `🎉 All 4 Chapters Complete! Resonate remaining landmarks (${exp.resonatedLandmarks}/8)`,
      dist: 0,
      accent: '#3de0d2',
    };
  }

  if (step.kind === 'board') {
    const dist = Math.round(Math.hypot(actors.rig.x - px, actors.rig.z - pz));
    return {
      text: lang === 'zh'
        ? `走到停靠的风帆履带车旁按 [E] 登车`
        : `Walk to the parked Wind-Sail Rig & press [E] to board`,
      dist,
      accent: '#ff922b',
    };
  }

  if (step.kind === 'cache') {
    const nearest = caches
      .filter((item) => !item.collected)
      .sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz))[0];
    const dist = nearest ? Math.round(Math.hypot(nearest.x - px, nearest.z - pz)) : 0;
    return {
      text: lang === 'zh'
        ? `按 [Q] 发射声学回声波，拾取前方发光晶核`
        : `Press [Q] to echo-ping & collect the glowing Strata Cache ahead`,
      dist,
      accent: '#3de0d2',
    };
  }

  const lm = landmarks.find((l) => l.id === step.landmarkId) ?? landmarks[0];
  const lmName = getLandmarkText(lm, lang).shortName;
  const dist = Math.round(Math.hypot(lm.x - px, lm.z - pz));
  if (step.kind === 'gates') {
    return {
      text: lang === 'zh'
        ? `穿过风流加速门加速 (${exp.gatesPassed}/3) · 前往【${lmName}】`
        : `Pass Wind-Boost Gates (${exp.gatesPassed}/3) toward ${lmName}`,
      dist,
      accent: '#3de0d2',
    };
  }
  const verb = step.kind === 'echo'
    ? (lang === 'zh' ? '按 [Q] 唤醒共鸣' : 'echo-ping [Q]')
    : step.kind === 'deliver'
      ? (lang === 'zh' ? '完好送达晶核' : 'deliver core intact')
      : (lang === 'zh' ? '前往报到' : 'visit outpost');
  return {
    text: lang === 'zh'
      ? `沿发光路线前往【${lmName}】${verb}`
      : `Follow route ribbon to ${lmName} & ${verb}`,
    dist,
    accent: '#ffcb47',
  };
}

export function updateExpeditionProgress(exp, actors, landmarks, caches, dt, lang = 'zh') {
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

  // Chapter 1 step: board rig.
  const ch1 = exp.contracts[0];
  if (actors.mode === 'rig' && !ch1.steps[1].done) {
    ch1.steps[1].done = true;
    pushToast(exp, lang === 'zh' ? '✔ 已登车！按住 Shift 展开风帆吃顺风加速' : '✔ Rig boarded! Hold Shift to trim sail', 'good');
  }

  // Landmarks discovery & contract triggers.
  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const dist = Math.hypot(px - lm.x, pz - lm.z);
    if (!lm.discovered && dist < lm.radius + 88) {
      lm.discovered = true;
      exp.discoveredLandmarks = landmarks.filter((l) => l.discovered).length;
      pushToast(exp, lang === 'zh' ? `发现地标：${getLandmarkText(lm, lang).name}` : `Discovered ${lm.name}`, 'accent');
      showDialogue(exp, lm, lang);
    }

    // Chapter 3: Fragile Seismic Core Haul.
    const ch3 = exp.contracts[2];
    if (!ch3.completed && lm.id === 'cinnabar-arch' && dist < lm.radius + 52 && !actors.rig.carryingCore) {
      actors.rig.carryingCore = true;
      actors.rig.cargoStability = 100;
      ch3.steps[0].done = true;
      pushToast(exp, lang === 'zh' ? '已装载地震晶核！保持稳定>60%送往日晷台' : 'Seismic Core loaded! Keep stability >60%', 'warn');
    }
    if (!ch3.completed && lm.id === 'sundial-obs' && dist < lm.radius + 56 && actors.rig.carryingCore) {
      actors.rig.carryingCore = false;
      ch3.steps[1].done = true;
      ch3.completed = true;
      actors.upgrades = { ...(actors.upgrades ?? {}), dampers: true };
      pushToast(exp, lang === 'zh' ? `晶核成功送达 (${Math.round(actors.rig.cargoStability)}%)！解锁避震悬挂` : `Core Delivered (${Math.round(actors.rig.cargoStability)}%)! Dampers unlocked`, 'good');
    }

    // Chapter 4: Saltglass Relay Outpost check-in.
    const ch4 = exp.contracts[3];
    if (!ch4.steps[1].done && lm.id === 'saltglass-relay' && dist < lm.radius + 52) {
      ch4.steps[1].done = true;
      pushToast(exp, lang === 'zh' ? '✔ 已完成盐玻气象哨站签到！' : '✔ Saltglass Relay synced!', 'good');
    }
  }

  // Collect Strata Caches on proximity.
  for (let i = 0; i < caches.length; i++) {
    const c = caches[i];
    if (!c.collected && Math.hypot(px - c.x, pz - c.z) < 22) {
      c.collected = true;
      c.revealed = true;
      exp.collectedCaches = caches.filter((item) => item.collected).length;
      if (!ch1.steps[0].done) {
        ch1.steps[0].done = true;
      }
      pushToast(exp, lang === 'zh' ? `拾取岩层晶核 (${exp.collectedCaches}/${exp.totalCaches})` : `Strata Cache (${exp.collectedCaches}/${exp.totalCaches})`, 'accent');
    }
  }

  // Auto-check contract completions & advance chapter if user is on the completed chapter.
  for (let i = 0; i < exp.contracts.length; i++) {
    const con = exp.contracts[i];
    if (!con.completed && con.steps.every((s) => s.done)) {
      con.completed = true;
      if (i === 0) actors.upgrades = { ...(actors.upgrades ?? {}), echoRange: true };
      if (i === 1) actors.rig.turboBoost = Math.max(actors.rig.turboBoost, 1.2);
      pushToast(exp, lang === 'zh' ? `🎉 完成 ${con.title.zh}！` : `🎉 Completed ${con.title.en}!`, 'good');
      if (exp.activeContractIndex === i && i < exp.contracts.length - 1) {
        exp.activeContractIndex = i + 1;
      }
    }
  }

  recomputeMastery(exp);
}

export function onAcousticEvent(exp, actors, landmarks, type, payload, lang = 'zh') {
  if (type === 'cache-revealed') {
    pushToast(exp, lang === 'zh' ? `回声探测到晶核 #${payload.index}` : `Echo revealed Strata Cache #${payload.index}`, 'accent');
    return;
  }
  if (type === 'landmark-resonated' || type === 'landmark-chime') {
    exp.discoveredLandmarks = landmarks.filter((l) => l.discovered).length;
    exp.resonatedLandmarks = landmarks.filter((l) => l.resonated).length;
    showDialogue(exp, payload, lang, 7.2);

    if (payload.id === 'cobalt-organ') exp.contracts[0].steps[2].done = true;
    if (payload.id === 'cinnabar-arch') exp.contracts[1].steps[0].done = true;
    if (payload.id === 'sundial-obs') exp.contracts[1].steps[1].done = true;
    if (payload.id === 'harp-spire') exp.contracts[1].steps[2].done = true;
    if (payload.id === 'echo-kilns') exp.contracts[3].steps[2].done = true;
    recomputeMastery(exp);
  }
}

export function onWindGateTriggered(exp, gate, newlyTriggered, lang = 'zh') {
  if (newlyTriggered) {
    exp.gatesPassed = Math.min(exp.totalGates, exp.gatesPassed + 1);
    if (exp.gatesPassed >= 3) {
      exp.contracts[3].steps[0].done = true;
    }
    recomputeMastery(exp);
  }
  pushToast(exp, lang === 'zh' ? `💨 风流加速门 #${gate.index}！极速冲刺！` : `💨 Gale Surge Gate #${gate.index}!`, 'accent');
}

export function onStoneCircleActivated(exp, actors, caches, sc, lang = 'zh') {
  exp.chimesActivated++;
  actors.upgrades = { ...(actors.upgrades ?? {}), [sc.upgradeKey]: true };
  if (sc.upgradeKey === 'sail') actors.rig.turboBoost = Math.max(actors.rig.turboBoost, 1.18);
  if (sc.upgradeKey === 'sonar') caches.forEach((c) => { c.revealed = true; });
  recomputeMastery(exp);
  const label = lang === 'zh' ? sc.labelZh : sc.labelEn;
  pushToast(exp, lang === 'zh' ? `✦ 风铃石阵唤醒！解锁 ${label}` : `✦ Stone Chime! Unlocked ${label}`, 'good');
}
