// 6개국 국가대표 카탈로그 및 7대7 경기 초기 상태 생성 모듈

const DEFAULT_SELECTED_TEAMS = { 1: 'KOR', 2: 'FRA' };

const PITCH_CONFIG = {
  length: 96,
  width: 52,
  goalWidth: 9.8
};

const HALF_DURATION_SECONDS = 90; // 전·후반 각 90초 (총 3분)

const NATIONAL_TEAMS = {
  KOR: {
    code: 'KOR',
    name: '대한민국',
    shortName: 'KOR',
    tag: '고속 역습 · 활동량',
    primaryColor: '#dc2626',
    secondaryColor: '#1e3a8a',
    stripeColor: null,
    textColor: '#ffffff',
    secondaryTextColor: '#ffffff',
    gkColor: '#eab308',
    gkTextColor: '#0f172a',
    stats: { atk: 84, mid: 82, def: 80, spd: 89 },
    numbers: [21, 4, 15, 6, 8, 10, 7]
  },
  BRA: {
    code: 'BRA',
    name: '브라질',
    shortName: 'BRA',
    tag: '개인기 · 화력',
    primaryColor: '#facc15',
    secondaryColor: '#1d4ed8',
    stripeColor: null,
    textColor: '#0f172a',
    secondaryTextColor: '#ffffff',
    gkColor: '#0ea5e9',
    gkTextColor: '#ffffff',
    stats: { atk: 92, mid: 87, def: 82, spd: 90 },
    numbers: [1, 3, 4, 5, 8, 11, 10]
  },
  ARG: {
    code: 'ARG',
    name: '아르헨티나',
    shortName: 'ARG',
    tag: '패스 · 결정력',
    primaryColor: '#38bdf8',
    secondaryColor: '#1e3a8a',
    stripeColor: '#ffffff',
    textColor: '#0f172a',
    secondaryTextColor: '#ffffff',
    gkColor: '#10b981',
    gkTextColor: '#0f172a',
    stats: { atk: 91, mid: 90, def: 84, spd: 85 },
    numbers: [23, 13, 19, 7, 24, 9, 10]
  },
  FRA: {
    code: 'FRA',
    name: '프랑스',
    shortName: 'FRA',
    tag: '스피드 · 피지컬',
    primaryColor: '#1e3a8a',
    secondaryColor: '#f8fafc',
    stripeColor: null,
    textColor: '#ffffff',
    secondaryTextColor: '#0f172a',
    gkColor: '#f97316',
    gkTextColor: '#ffffff',
    stats: { atk: 90, mid: 86, def: 88, spd: 93 },
    numbers: [16, 4, 2, 8, 14, 7, 10]
  },
  ENG: {
    code: 'ENG',
    name: '잉글랜드',
    shortName: 'ENG',
    tag: '밸런스 · 크로스',
    primaryColor: '#f8fafc',
    secondaryColor: '#dc2626',
    stripeColor: null,
    textColor: '#0f172a',
    secondaryTextColor: '#ffffff',
    gkColor: '#7c3aed',
    gkTextColor: '#ffffff',
    stats: { atk: 87, mid: 86, def: 87, spd: 86 },
    numbers: [1, 5, 6, 4, 8, 10, 9]
  },
  JPN: {
    code: 'JPN',
    name: '일본',
    shortName: 'JPN',
    tag: '조직력 · 빠른 전개',
    primaryColor: '#2563eb',
    secondaryColor: '#f8fafc',
    stripeColor: null,
    textColor: '#ffffff',
    secondaryTextColor: '#0f172a',
    gkColor: '#84cc16',
    gkTextColor: '#0f172a',
    stats: { atk: 83, mid: 88, def: 82, spd: 88 },
    numbers: [1, 4, 16, 6, 5, 14, 20]
  }
};

const TEAM_ORDER = ['KOR', 'BRA', 'ARG', 'FRA', 'ENG', 'JPN'];

// 2-3-1 기본 포메이션 (확장 구장 96x52, 홈팀 왼쪽 진영 기준 좌표)
const FORMATION_7V7 = [
  { key: '1', position: 'GK', x: -44.2, y: 0 },
  { key: '2', position: 'DF', x: -28.0, y: -10.5 },
  { key: '3', position: 'DF', x: -28.0, y: 10.5 },
  { key: '4', position: 'MF', x: -12.5, y: -15.5 },
  { key: '5', position: 'MF', x: -13.5, y: 0 },
  { key: '6', position: 'MF', x: -12.5, y: 15.5 },
  { key: '7', position: 'FW', x: -3.8, y: 0 }
];

function getTeamByCode(code) {
  if (!code || typeof code !== 'string') return null;
  const upper = code.trim().toUpperCase();
  return NATIONAL_TEAMS[upper] || null;
}

function getTeamList() {
  return TEAM_ORDER.map((code) => {
    const t = NATIONAL_TEAMS[code];
    return {
      code: t.code,
      name: t.name,
      shortName: t.shortName,
      tag: t.tag,
      primaryColor: t.primaryColor,
      secondaryColor: t.secondaryColor,
      stripeColor: t.stripeColor,
      textColor: t.textColor,
      secondaryTextColor: t.secondaryTextColor,
      gkColor: t.gkColor,
      gkTextColor: t.gkTextColor,
      stats: { ...t.stats }
    };
  });
}

function buildMatchTeamInfo(baseTeam, isAwayKit) {
  return {
    code: baseTeam.code,
    name: baseTeam.name,
    shortName: baseTeam.shortName,
    tag: baseTeam.tag,
    primaryColor: isAwayKit ? baseTeam.secondaryColor : baseTeam.primaryColor,
    secondaryColor: isAwayKit ? baseTeam.primaryColor : baseTeam.secondaryColor,
    stripeColor: isAwayKit ? null : baseTeam.stripeColor,
    textColor: isAwayKit ? baseTeam.secondaryTextColor : baseTeam.textColor,
    gkColor: baseTeam.gkColor,
    gkTextColor: baseTeam.gkTextColor,
    isAwayKit: Boolean(isAwayKit),
    stats: { ...baseTeam.stats }
  };
}

function buildTeamPlayers(slot, baseTeam) {
  const prefix = slot === 1 ? 'H' : 'A';
  const sign = slot === 1 ? 1 : -1;
  const facing = slot === 1 ? 0 : Math.PI;
  const nums = baseTeam.numbers || [1, 4, 5, 6, 8, 10, 7];

  return FORMATION_7V7.map((pos, idx) => {
    const num = nums[idx] ?? idx + 1;
    const ax = pos.x * sign;
    const ay = pos.y * sign;
    return {
      id: `${prefix}${pos.key}`,
      slot,
      position: pos.position,
      number: num,
      label: `${baseTeam.shortName} #${num}`,
      anchorX: ax,
      anchorY: ay,
      x: ax,
      y: ay,
      vx: 0,
      vy: 0,
      facing,
      stamina: 100,
      tackleCooldown: 0,
      slideTimer: 0,
      stunTimer: 0,
      boostTimer: 0,
      skillCooldown: 0,
      gkCooldown: 0,
      gkHoldTimer: 0
    };
  });
}

function createInitialMatch(roomId, selectedTeams) {
  const sel1 = getTeamByCode(selectedTeams?.[1]) || NATIONAL_TEAMS[DEFAULT_SELECTED_TEAMS[1]];
  const sel2 = getTeamByCode(selectedTeams?.[2]) || NATIONAL_TEAMS[DEFAULT_SELECTED_TEAMS[2]];
  const sameTeam = sel1.code === sel2.code;

  const homeTeam = buildMatchTeamInfo(sel1, false);
  const awayTeam = buildMatchTeamInfo(sel2, sameTeam);

  const players = [
    ...buildTeamPlayers(1, sel1),
    ...buildTeamPlayers(2, sel2)
  ];

  return {
    roomId,
    pitch: { ...PITCH_CONFIG },
    teams: { 1: homeTeam, 2: awayTeam },
    half: 1,
    halfDurationSeconds: HALF_DURATION_SECONDS,
    clockSeconds: 0,
    score: { 1: 0, 2: 0 },
    controlledPlayerIds: { 1: 'H7', 2: 'A7' },
    bannerText: null,
    tempBannerTimer: 0,
    pauseTimer: 0,
    goalNetActive: false,
    pendingReset: null,
    setPiece: null,
    lastTouchSlot: 1,
    eventSeq: 0,
    recentEvents: [],
    stats: {
      1: { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 },
      2: { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 }
    },
    ball: {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: 0,
      ownerId: null,
      pickupCooldown: 0.25,
      isShot: false,
      shotFromSlot: null
    },
    players
  };
}

module.exports = {
  DEFAULT_SELECTED_TEAMS,
  getTeamByCode,
  getTeamList,
  createInitialMatch
};
