// Instant bilingual localization (Chinese / English) for goals, chapters,
// landmarks, NPC dialogues, HUD telemetry, and Atlas controls.

export const LANDMARK_TEXT = {
  'brass-depot': {
    zh: {
      name: '黄铜风向总站',
      shortName: '风向总站',
      keeper: '军需官 奥林',
      line: '欢迎来到翠铜盆地！先按 [Q] 用声学回声拾取前方晶核，再走到风帆车旁按 [E] 登车，沿发光路线前往钴蓝镜湖唤醒第一座巨构。',
    },
    en: {
      name: 'Brass Vane Depot',
      shortName: 'Vane Depot',
      keeper: 'Quartermaster Orin',
      line: 'Welcome to Verdigris Basin! Ping [Q] to reveal nearby caches, board your Wind-Sail Rig [E], and follow the glowing route north to the Organ Pillars.',
    },
  },
  'cobalt-organ': {
    zh: {
      name: '钴蓝管风琴柱林',
      shortName: '管风琴柱',
      keeper: '声学师 梅',
      line: '在玄武岩风琴柱旁按 [Q] 发射回声波，镜湖会把整座盆地的共鸣弦音放大直冲云霄！',
    },
    en: {
      name: 'Cobalt Organ Monoliths',
      shortName: 'Organ Pillars',
      keeper: 'Acoustician Mei',
      line: 'Send an Echo Ping [Q] beside the basalt pipes — the mirror flats amplify every chord into a sky beam!',
    },
  },
  'cinnabar-arch': {
    zh: {
      name: '朱砂大拱门',
      shortName: '朱砂拱门',
      keeper: '守门人 塔拉',
      line: '易碎地震晶核已封存！装车后请走平坦白垩公路或浅水镜湖护送至东侧日晷台，越野陡坡会震损晶核稳定度。',
    },
    en: {
      name: 'Cinnabar Great Arch',
      shortName: 'Great Arch',
      keeper: 'Warden Tala',
      line: 'The seismic crystal core is sealed. Stay on smooth chalk roads or mirror flats en route to the Sundial Observatory!',
    },
  },
  'sundial-obs': {
    zh: {
      name: '巨型日晷观测台',
      shortName: '日晷观测台',
      keeper: '天文官 布拉姆',
      line: '把地震晶核完好送到黄铜子午环下，就能校准金桦高地的经纬基准并解锁防震悬挂！',
    },
    en: {
      name: 'Great Sundial Observatory',
      shortName: 'Sundial Obs.',
      keeper: 'Horologist Bram',
      line: 'Deliver the seismic core intact beneath the meridian ring to calibrate Amber Highland and unlock gyro dampers.',
    },
  },
  'sky-bridge': {
    zh: {
      name: '盘山索道天桥',
      shortName: '盘山天桥',
      keeper: '索具师 奈欧',
      line: '双塔钢索把谷底暖风直接导入北境风弦巨塔。沿途穿过风流加速门可以冲上陡坡！',
    },
    en: {
      name: 'Switchback Sky-Bridge',
      shortName: 'Sky-Bridge',
      keeper: 'Rigger Nao',
      line: 'Twin suspension cables funnel updrafts straight toward the Harp Spire. Chain wind gates to rocket uphill!',
    },
  },
  'harp-spire': {
    zh: {
      name: '风弦巨塔',
      shortName: '风弦巨塔',
      keeper: '制琴长老 索拉',
      line: '当八座巨构与风铃石阵一同应和北风，整座翠铜盆地将化作一架响彻天际的黄铜竖琴！',
    },
    en: {
      name: 'Aeolian Harp Spire',
      shortName: 'Harp Spire',
      keeper: 'Luthier-Elder Sora',
      line: 'When every monument and stone chime answers the north gale, the entire basin sings like a brass cathedral.',
    },
  },
  'echo-kilns': {
    zh: {
      name: '钙华回声陶窑',
      shortName: '回声陶窑',
      keeper: '陶匠 仁',
      line: '每座阶梯陶穹都烧制了不同音阶，用回声扫描器 [Q] 击中它们来校对盆地低音！',
    },
    en: {
      name: 'Travertine Echo Kilns',
      shortName: 'Echo Kilns',
      keeper: 'Potter Ren',
      line: 'Each stepped ceramic dome bakes a different pitch. Strike the kilns with your echo scanner [Q]!',
    },
  },
  'saltglass-relay': {
    zh: {
      name: '盐玻气象哨站',
      shortName: '盐玻哨站',
      keeper: '观测员 凯尔',
      line: '这里的气压风帆最适合起航！沿着东南风流加速门横穿盐镜湖面，速度会大幅飙升。',
    },
    en: {
      name: 'Saltglass Relay Outpost',
      shortName: 'Salt Relay',
      keeper: 'Observer Kael',
      line: 'Barometric sails catch cross-basin gusts fastest here — launch north across the salt mirror!',
    },
  },
};

export const BIOME_NAMES = {
  verdigris: { zh: '翠铜梯田', en: 'Verdigris Terraces' },
  cinnabar: { zh: '朱砂丹霞峡谷', en: 'Cinnabar Canyon' },
  cobalt: { zh: '钴蓝镜湖盐滩', en: 'Cobalt Mirror Flats' },
  amber: { zh: '金桦琥珀台地', en: 'Amber Birch Highland' },
  amethyst: { zh: '紫晶风口云脊', en: 'Amethyst Wind-Ridge' },
};

export const TIME_MODES = {
  day: { zh: '晴昼', en: 'Morning' },
  sunset: { zh: '晚霞', en: 'Sunset' },
  night: { zh: '星夜', en: 'Starlit' },
};

export const STRINGS = {
  zh: {
    kicker: '开放世界 · 声学地质科考',
    title: '翠铜盆地',
    titleEn: 'VERDIGRIS BASIN',
    goalIntro: '终极目标：驾驶风帆履带勘探车或徒步探索五色盆地，完成 4 章科考委托，用回声波 [Q] 唤醒 8 座远古风弦巨构，达成 100% 盆地共鸣！',
    quickSteps: [
      '1. 按 [Q] 发声波，拾取前方发光晶核',
      '2. 靠近风帆车按 [E] 登车，按住 Shift 顺风加速',
      '3. 沿发光 3D 路线驶向地标光圈，按 [Q] 唤醒音柱',
    ],
    startBtn: '开始科考',
    mastery: '盆地共鸣',
    chapterShort: '章',
    onFoot: '科考员 LIN（徒步）',
    onRig: '风帆履带车（驾驶中）',
    galeSurge: '风流加速',
    wind: '风速',
    route: '路线',
    core: '晶核',
    atlasBtn: '地图 [M]',
    talkHint: '[F] 对话 / 修补晶核',
    boardHint: '[E] 登车',
    pingHint: '[Q] 唤醒共鸣',
    keybar: 'WASD 移动 · E 登车 · Shift 加速 · Q 回声 · F 对话 · T 昼夜 · R 路线 · M 地图 · 1-4 切章 · L EN',
    atlasEyebrow: '翠铜盆地 · 1:1 等高线实景测绘',
    atlasTitle: '地形测绘大地图 & 路线规划器',
    roadBtn: '公路线',
    tailwindBtn: '顺风线',
    clearBtn: '清除图钉',
    fastTravelBtn: '传送至选中地标',
    closeBtn: '关闭 [M]',
    atlasHint: '点击地标锁定目标 · 双击已发现地标可直接传送 · 点击空地插自定义路标 · 白色箭头=风流 · 米色=公路',
    profileTitle: '路线海拔与风速剖面图',
    contractsTitle: '科考委托与收集总览',
    landmarksLbl: '地标',
    echoesLbl: '已共鸣',
    cachesLbl: '晶核',
    gatesLbl: '加速门',
    chimesLbl: '石阵',
    distLbl: '距离',
    climbLbl: '爬升',
    etaLbl: '预计',
    modeLbl: '模式',
    rewardLbl: '奖励',
    targetLbl: '当前目标',
    fastTravelBlocked: '护送易碎地震晶核时无法快速传送！',
    fastTravelDone: '已传送至',
    repairedCore: '守望者已为你加固晶核至 100%！',
    legendRoad: '━ 白垩公路',
    legendTailwind: '━ 顺风路线',
    legendRig: '■ 风帆车',
    legendYou: '● 当前',
    legendGate: '▲ 加速门',
    legendChime: '✦ 石阵',
  },
  en: {
    kicker: 'OPEN-WORLD ACOUSTIC SURVEY',
    title: 'VERDIGRIS BASIN',
    titleEn: 'The Acoustic Cartographer',
    goalIntro: 'Grand Goal: Cross five chromatic biomes on foot or by Wind-Sail Rig, complete 4 Expedition Chapters, and echo-ping [Q] all 8 skyline megastructures to reach 100% Basin Mastery!',
    quickSteps: [
      '1. Press [Q] to echo-ping & grab the glowing Strata Cache ahead',
      '2. Walk beside the parked Wind-Sail Rig and press [E] to board',
      '3. Follow the 3D route ribbon to the target beacon & press [Q]',
    ],
    startBtn: 'Enter the Basin',
    mastery: 'MASTERY',
    chapterShort: 'CH',
    onFoot: 'SURVEYOR LIN (ON FOOT)',
    onRig: 'WIND-SAIL RIG',
    galeSurge: 'GALE SURGE',
    wind: 'WIND',
    route: 'ROUTE',
    core: 'CORE',
    atlasBtn: 'ATLAS [M]',
    talkHint: '[F] Talk / Repair Core',
    boardHint: '[E] Board Rig',
    pingHint: '[Q] Resonate',
    keybar: 'WASD Move · E Rig · Shift Sail · Q Echo · F Talk · T Sky · R Route · M Atlas · 1-4 Ch · L 中文',
    atlasEyebrow: 'VERDIGRIS BASIN · 1:1 CONTOUR SURVEY',
    atlasTitle: 'Topographic Atlas & Route Planner',
    roadBtn: 'Road Route',
    tailwindBtn: 'Tailwind Line',
    clearBtn: 'Clear Pins',
    fastTravelBtn: 'Fast Travel',
    closeBtn: 'Close [M]',
    atlasHint: 'Click landmark to target · Double-click discovered landmark to fast travel · Click terrain to add custom pins',
    profileTitle: 'ROUTE ELEVATION & WIND PROFILE',
    contractsTitle: 'EXPEDITION CONTRACTS & DISCOVERIES',
    landmarksLbl: 'Landmarks',
    echoesLbl: 'Echoes',
    cachesLbl: 'Caches',
    gatesLbl: 'Wind Gates',
    chimesLbl: 'Chimes',
    distLbl: 'Distance',
    climbLbl: 'Climb',
    etaLbl: 'ETA',
    modeLbl: 'Mode',
    rewardLbl: 'Reward',
    targetLbl: 'OBJECTIVE',
    fastTravelBlocked: 'Fast travel disabled while hauling the fragile Seismic Core!',
    fastTravelDone: 'Fast-traveled to',
    repairedCore: 'Keeper reinforced Seismic Core to 100%!',
    legendRoad: '━ Chalk Road',
    legendTailwind: '━ Tailwind',
    legendRig: '■ Sail Rig',
    legendYou: '● You',
    legendGate: '▲ Gate',
    legendChime: '✦ Chime',
  },
};

export function detectInitialLang() {
  if (typeof navigator !== 'undefined' && /^zh\b/i.test(navigator.language || '')) {
    return 'zh';
  }
  return 'en';
}

export function getLandmarkText(lm, lang) {
  const entry = LANDMARK_TEXT[lm.id];
  if (!entry) return { name: lm.name, shortName: lm.shortName, keeper: lm.keeper, line: lm.line };
  return entry[lang] ?? entry.en;
}

export function getBiomeName(biomeId, lang) {
  const entry = BIOME_NAMES[biomeId];
  if (!entry) return biomeId;
  return entry[lang] ?? entry.en;
}
