// 7대7 경기장 규격 상수 (단위: 미터)
const PITCH_CONFIG = {
  length: 68,          // X축: -34 ~ +34 (좌우 골라인)
  width: 46,           // Y축: -23 ~ +23 (상하 터치라인)
  centerCircleRadius: 6,
  penaltyAreaDepth: 10.5,
  penaltyAreaWidth: 22,
  goalAreaDepth: 4,
  goalAreaWidth: 11,
  penaltySpotDist: 7.5,
  goalWidth: 5.2,
  goalDepth: 1.8,
  cornerArcRadius: 1.0
};

// 기본 팀 유니폼 색상 (추후 6개국 실제 대표팀 데이터와 연동)
const DEFAULT_TEAMS = {
  home: {
    side: 'home',
    name: 'HOME TEAM',
    shortName: 'HOM',
    kit: {
      jersey: '#dc2626',
      trim: '#ffffff',
      shorts: '#f8fafc',
      socks: '#dc2626',
      numberColor: '#ffffff',
      gkJersey: '#eab308',
      gkShorts: '#1e293b',
      gkSocks: '#eab308',
      gkNumberColor: '#0f172a'
    }
  },
  away: {
    side: 'away',
    name: 'AWAY TEAM',
    shortName: 'AWY',
    kit: {
      jersey: '#2563eb',
      trim: '#ffffff',
      shorts: '#1e3a8a',
      socks: '#2563eb',
      numberColor: '#ffffff',
      gkJersey: '#14b8a6',
      gkShorts: '#0f172a',
      gkSocks: '#14b8a6',
      gkNumberColor: '#0f172a'
    }
  }
};

// 기본 2-3-1 포메이션 좌표 기준 14명 선수 생성 (GK 1 + 필드 6 × 2팀)
function createInitialPlayers() {
  const homeSetup = [
    { id: 'H1', slot: 1, team: 'home', position: 'GK', number: 1, label: 'HOME #1', x: -31.5, y: 0, facing: 0 },
    { id: 'H2', slot: 1, team: 'home', position: 'DF', number: 4, label: 'HOME #4', x: -21.0, y: -8.5, facing: 0 },
    { id: 'H3', slot: 1, team: 'home', position: 'DF', number: 5, label: 'HOME #5', x: -21.0, y: 8.5, facing: 0 },
    { id: 'H4', slot: 1, team: 'home', position: 'MF', number: 6, label: 'HOME #6', x: -12.0, y: -12.5, facing: 0 },
    { id: 'H5', slot: 1, team: 'home', position: 'MF', number: 8, label: 'HOME #8', x: -10.5, y: 0, facing: 0 },
    { id: 'H6', slot: 1, team: 'home', position: 'MF', number: 7, label: 'HOME #7', x: -12.0, y: 12.5, facing: 0 },
    { id: 'H7', slot: 1, team: 'home', position: 'FW', number: 9, label: 'HOME #9', x: -1.8, y: 0, facing: 0 }
  ];

  const awaySetup = [
    { id: 'A1', slot: 2, team: 'away', position: 'GK', number: 1, label: 'AWAY #1', x: 31.5, y: 0, facing: Math.PI },
    { id: 'A2', slot: 2, team: 'away', position: 'DF', number: 2, label: 'AWAY #2', x: 21.0, y: -8.5, facing: Math.PI },
    { id: 'A3', slot: 2, team: 'away', position: 'DF', number: 3, label: 'AWAY #3', x: 21.0, y: 8.5, facing: Math.PI },
    { id: 'A4', slot: 2, team: 'away', position: 'MF', number: 11, label: 'AWAY #11', x: 12.0, y: -12.5, facing: Math.PI },
    { id: 'A5', slot: 2, team: 'away', position: 'MF', number: 10, label: 'AWAY #10', x: 10.5, y: 0, facing: Math.PI },
    { id: 'A6', slot: 2, team: 'away', position: 'MF', number: 14, label: 'AWAY #14', x: 12.0, y: 12.5, facing: Math.PI },
    { id: 'A7', slot: 2, team: 'away', position: 'FW', number: 19, label: 'AWAY #19', x: 6.2, y: 0, facing: Math.PI }
  ];

  return [...homeSetup, ...awaySetup].map((p) => ({
    ...p,
    anchorX: p.x,
    anchorY: p.y,
    vx: 0,
    vy: 0,
    stamina: 100
  }));
}

function createInitialMatch(roomId) {
  return {
    roomId,
    half: 1,
    clockSeconds: 0,
    halfDurationSeconds: 180, // 전반 3분, 후반 3분
    pitch: { ...PITCH_CONFIG },
    teams: {
      1: JSON.parse(JSON.stringify(DEFAULT_TEAMS.home)),
      2: JSON.parse(JSON.stringify(DEFAULT_TEAMS.away))
    },
    score: {
      1: 0,
      2: 0
    },
    controlledPlayerIds: {
      1: 'H5', // PLAYER 1 초기 조작 선수
      2: 'A5'  // PLAYER 2 초기 조작 선수
    },
    ball: {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      ownerId: null
    },
    players: createInitialPlayers()
  };
}

module.exports = {
  PITCH_CONFIG,
  DEFAULT_TEAMS,
  createInitialMatch
};
