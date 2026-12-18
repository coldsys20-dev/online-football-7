// 서버 권위형 7대7 경기 물리·AI·골키퍼·세트피스 시뮬레이션 모듈 (30Hz 틱, 확장 구장 대응)

const GRAVITY = 18.0;              // 중력 가속도 (m/s^2)
const BALL_RADIUS = 0.22;
const PLAYER_RADIUS = 0.55;
const BODY_COLLIDE_DIST = PLAYER_RADIUS + BALL_RADIUS + 0.08; // 물리 몸통 충돌 반경 (0.85m)
const AERIAL_BODY_DIST = PLAYER_RADIUS + BALL_RADIUS + 0.03;  // 공중볼 머리/가슴 충돌 반경 (0.80m)
const MIN_PLAYER_DIST = 1.12;      // 선수 간 충돌 분리 거리
const POST_RADIUS = 0.18;          // 골대 기둥 반지름
const GOAL_HEIGHT = 2.4;           // 골대 높이 (크로스바 기준)
const GOAL_NET_DEPTH = 1.9;        // 골대 그물 깊이
const CONTROL_DIST = 1.08;         // 일반 공 트래핑 거리 (m)
const PASS_RECEIVE_DIST = 1.30;    // 패스 목표 선수 발 뻗기 보조 거리 (m, 자석 방지)
const BALL_GROUND_EXP_DRAG = 0.48; // 지면 공기/속도 비례 감속
const BALL_GROUND_ROLL_DECEL = 8.5;// 지면 잔디 마찰 감속 (빙판길 해소)
const GK_REACH_NORMAL = 1.05;      // 골키퍼 기본 손 닿는 거리
const GK_REACH_DIVE = 1.24;        // 골키퍼 다이빙 선방 거리
const GK_BASE_REACTION_SEC = 0.17; // 슛 반응 기본 지연 시간 (초)
const SET_PIECE_TIMEOUT = 4.2;     // 세트피스 자동 실행 대기 시간 (초)
const GK_HOLD_SECONDS = 4.0;       // 골키퍼 공 보유 최대 대기 시간 (초)

function clamp(val, min, max) {
  return val < min ? min : val > max ? max : val;
}

// 고속 공 관통 방지용 점-선분 최단 거리·위치 계산 (진행 비율 t 포함)
function closestPointOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.00001) {
    return { x: x1, y: y1, dist: Math.hypot(px - x1, py - y1), t: 0 };
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { x: cx, y: cy, dist: Math.hypot(px - cx, py - cy), t };
}

// 목표 거리까지 잔디 마찰을 이기고 도착하는 적정 패스 초속 계산
function calcGroundPassSpeed(dist, arriveSpeed, maxSpeed = 38.0) {
  const raw = Math.sqrt(arriveSpeed * arriveSpeed + 36.4 * Math.max(0, dist));
  return clamp(raw, 15.0, maxSpeed);
}

// 구장 크기별 페널티 박스 수치 (렌더러와 동일)
function getBoxDims(pitch) {
  const isBig = (pitch?.length || 68) >= 84;
  return isBig
    ? { isBig: true, penLen: 14.5, penHalfW: 13.0 }
    : { isBig: false, penLen: 10.5, penHalfW: 10.5 };
}

function getPlayerById(match, id) {
  if (!id) return null;
  for (let i = 0; i < match.players.length; i++) {
    if (match.players[i].id === id) return match.players[i];
  }
  return null;
}

// 공격 방향 (+1: 오른쪽 골대 공격, -1: 왼쪽 골대 공격)
function getAttackDir(match, slot) {
  const halfSign = match.half === 2 ? -1 : 1;
  return (slot === 1 ? 1 : -1) * halfSign;
}

// 포지션 문자열 + 기본 위치 기반 역할 분류 (GK | DF | MF | FW)
function getPlayerRole(p) {
  const pos = String(p.position || '').toUpperCase();
  if (pos === 'GK') return 'GK';
  if (/^(DF|CB|LB|RB|WB|SW)/.test(pos)) return 'DF';
  if (/^(FW|ST|CF|LW|RW)/.test(pos)) return 'FW';
  const baseAttackDir = p.slot === 1 ? 1 : -1;
  const relX = (p.anchorX || 0) * baseAttackDir;
  if (relX < -14) return 'DF';
  if (relX > 10) return 'FW';
  return 'MF';
}

// 경기 통계·이벤트·세트피스 메타데이터 초기화
function ensureMatchMeta(match) {
  if (!match.stats) {
    match.stats = {
      1: { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 },
      2: { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 }
    };
  }
  if (typeof match.eventSeq !== 'number') match.eventSeq = 0;
  if (!Array.isArray(match.recentEvents)) match.recentEvents = [];
  if (typeof match.lastTouchSlot !== 'number' && match.lastTouchSlot !== null) {
    match.lastTouchSlot = null;
  }
  if (typeof match.tempBannerTimer !== 'number') match.tempBannerTimer = 0;
  if (typeof match.goalNetActive !== 'boolean') match.goalNetActive = false;
  if (!match.setPiece) match.setPiece = null;
}

function clearPassAssist(ball) {
  if (!ball) return;
  ball.passTargetId = null;
  ball.passTargetTimer = 0;
}

function clearBallContactMeta(ball) {
  if (!ball) return;
  clearPassAssist(ball);
  ball.lastKickerId = null;
  ball.lastKickerTimer = 0;
  ball.lastDeflectPlayerId = null;
  ball.lastDeflectTimer = 0;
}

function pushEvent(match, type, slot = null) {
  ensureMatchMeta(match);
  match.eventSeq += 1;
  match.recentEvents.push({
    id: match.eventSeq,
    type,
    slot,
    clock: Number((match.clockSeconds || 0).toFixed(2))
  });
  if (match.recentEvents.length > 20) {
    match.recentEvents.shift();
  }
}

function showTempBanner(match, text, durationSec = 1.1) {
  if (match.pauseTimer > 0) return;
  match.bannerText = text;
  match.tempBannerTimer = durationSec;
}

function resetPlayerTimers(p) {
  p.vx = 0;
  p.vy = 0;
  p.tackleCooldown = 0;
  p.slideTimer = 0;
  p.tackleMode = null;
  p.stunTimer = 0;
  p.boostTimer = 0;
  p.skillCooldown = 0;
  p.gkCooldown = 0;
  p.gkHoldTimer = 0;
  p.gkReactingShot = false;
  p.gkReactTimer = 0;
}

// 공이 선수 몸/등/발에 맞았을 때 자연스럽게 튕겨 나가는 물리 처리
function deflectBallOffPlayer(match, player, prevBx, prevBy, hitInfo, opts = {}) {
  const ball = match.ball;
  const spd = Math.hypot(ball.vx, ball.vy);
  let nx = 0;
  let ny = 0;

  const px = hitInfo.x - player.x;
  const py = hitInfo.y - player.y;
  const pLen = Math.hypot(px, py);

  if (pLen > 0.05) {
    nx = px / pLen;
    ny = py / pLen;
  }

  let dot = ball.vx * nx + ball.vy * ny;
  if (spd > 0.05 && (pLen <= 0.05 || dot > -0.25 * spd)) {
    const preX = prevBx - player.x;
    const preY = prevBy - player.y;
    const preLen = Math.hypot(preX, preY);
    if (preLen > 0.05 && (ball.vx * preX + ball.vy * preY) < -0.1 * spd * preLen) {
      nx = preX / preLen;
      ny = preY / preLen;
    } else {
      nx = -ball.vx / spd;
      ny = -ball.vy / spd;
    }
    dot = ball.vx * nx + ball.vy * ny;
  } else if (spd <= 0.05 && pLen <= 0.05) {
    nx = Math.cos(player.facing || 0);
    ny = Math.sin(player.facing || 0);
    dot = 0;
  }

  const restitution = opts.restitution ?? 0.44;
  let rvx = dot < 0 ? ball.vx - (1 + restitution) * dot * nx : nx * Math.max(3.5, spd * restitution);
  let rvy = dot < 0 ? ball.vy - (1 + restitution) * dot * ny : ny * Math.max(3.5, spd * restitution);

  const scatter = opts.scatter ?? 0.24;
  if (scatter > 0) {
    const ang = (Math.random() - 0.5) * scatter;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const tx = rvx * cosA - rvy * sinA;
    const ty = rvx * sinA + rvy * cosA;
    rvx = tx;
    rvy = ty;
  }

  const minSpd = opts.minSpeed ?? 4.5;
  const maxSpd = opts.maxSpeed ?? 16.0;
  const outSpd = Math.hypot(rvx, rvy);
  const clampedSpd = clamp(outSpd, minSpd, maxSpd);
  if (outSpd > 0.001) {
    rvx = (rvx / outSpd) * clampedSpd;
    rvy = (rvy / outSpd) * clampedSpd;
  } else {
    rvx = nx * minSpd;
    rvy = ny * minSpd;
  }

  ball.ownerId = null;
  ball.x = player.x + nx * (BODY_COLLIDE_DIST + 0.04);
  ball.y = player.y + ny * (BODY_COLLIDE_DIST + 0.04);
  ball.vx = rvx;
  ball.vy = rvy;
  ball.vz = Math.max(ball.vz * (opts.vzKeep ?? 0.35), opts.minVz ?? 0);
  ball.spin *= 0.25;
  ball.isShot = false;
  ball.shotFromSlot = null;
  clearPassAssist(ball);
  ball.lastDeflectPlayerId = player.id;
  ball.lastDeflectTimer = opts.selfCooldown ?? 0.18;
  ball.pickupCooldown = opts.globalCooldown ?? 0.05;
  match.lastTouchSlot = player.slot;

  if (opts.banner) {
    showTempBanner(match, opts.banner, 0.95);
  }
  pushEvent(match, opts.eventType || 'KICK', player.slot);
}

// 득점 또는 킥오프 시 14명 선수와 공을 기본 포메이션 위치로 정렬
function resetPositionsForKickoff(match, kickoffSlot) {
  ensureMatchMeta(match);
  const halfSign = match.half === 2 ? -1 : 1;

  match.setPiece = null;
  match.goalNetActive = false;
  match.tempBannerTimer = 0;

  for (let i = 0; i < match.players.length; i++) {
    const p = match.players[i];
    p.x = p.anchorX * halfSign;
    p.y = p.anchorY * halfSign;
    resetPlayerTimers(p);
    p.facing = (p.slot === 1 ? 0 : Math.PI) + (halfSign === -1 ? Math.PI : 0);
  }

  match.ball.x = 0;
  match.ball.y = 0;
  match.ball.z = 0;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.spin = 0;
  match.ball.ownerId = null;
  match.ball.pickupCooldown = 0.25;
  match.ball.isShot = false;
  match.ball.shotFromSlot = null;
  clearBallContactMeta(match.ball);
  match.lastTouchSlot = kickoffSlot;

  const preferredId = kickoffSlot === 1 ? 'H7' : 'A7';
  let striker = getPlayerById(match, preferredId);
  if (!striker || striker.slot !== kickoffSlot || getPlayerRole(striker) === 'GK') {
    const attackDir = getAttackDir(match, kickoffSlot);
    let bestProgress = -Infinity;
    for (let i = 0; i < match.players.length; i++) {
      const p = match.players[i];
      if (p.slot !== kickoffSlot || getPlayerRole(p) === 'GK') continue;
      const prog = p.x * attackDir;
      if (prog > bestProgress) {
        bestProgress = prog;
        striker = p;
      }
    }
  }

  if (striker) {
    const attackDir = getAttackDir(match, kickoffSlot);
    striker.x = -attackDir * 0.85;
    striker.y = 0;
    striker.facing = attackDir > 0 ? 0 : Math.PI;
    match.controlledPlayerIds[kickoffSlot] = striker.id;
  }

  pushEvent(match, 'WHISTLE', kickoffSlot);
}

// 가장 가까운 필드 선수 탐색 (특정 ID 제외 가능)
function findClosestFieldPlayer(match, slot, x, y, excludeId = null) {
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < match.players.length; i++) {
    const p = match.players[i];
    if (p.slot !== slot || getPlayerRole(p) === 'GK' || p.id === excludeId) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

// 방향 벡터 기준으로 가장 적합한 패스 대상 동료 탐색
function findBestPassTarget(match, passer, dirX, dirY, isThrough, allowWideBack = false) {
  let bestTarget = null;
  let bestScore = -Infinity;

  const hasAim = Math.hypot(dirX, dirY) > 0.15;
  const aimX = hasAim ? dirX : Math.cos(passer.facing);
  const aimY = hasAim ? dirY : Math.sin(passer.facing);
  const aimLen = Math.hypot(aimX, aimY) || 1;
  const nx = aimX / aimLen;
  const ny = aimY / aimLen;

  for (let i = 0; i < match.players.length; i++) {
    const mate = match.players[i];
    if (mate.slot !== passer.slot || mate.id === passer.id) continue;

    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2.2 || dist > 62) continue;

    const dot = (dx / dist) * nx + (dy / dist) * ny;
    if (!allowWideBack && dot < 0.05) continue;

    let openBonus = 0;
    let minOppDist = Infinity;
    for (let j = 0; j < match.players.length; j++) {
      const opp = match.players[j];
      if (opp.slot === passer.slot) continue;
      const od = Math.hypot(opp.x - mate.x, opp.y - mate.y);
      if (od < minOppDist) minOppDist = od;
    }
    if (minOppDist > 4.5) openBonus = 0.4;
    else if (minOppDist < 2.0) openBonus = -0.35;

    const idealDist = isThrough ? 20 : 13;
    const distScore = -Math.abs(dist - idealDist) * 0.038;
    const score = dot * 2.8 + distScore + openBonus;

    if (score > bestScore) {
      bestScore = score;
      bestTarget = mate;
    }
  }

  return bestTarget;
}

// 수비 시 공에 가장 가까운 필드 선수로 커서 전환
function switchControlledPlayer(match, slot) {
  const ball = match.ball;
  const currentId = match.controlledPlayerIds[slot];
  let bestId = currentId;
  let bestScore = Infinity;

  for (let i = 0; i < match.players.length; i++) {
    const p = match.players[i];
    if (p.slot !== slot || getPlayerRole(p) === 'GK') continue;
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    const penalty = p.id === currentId ? 2.6 : 0;
    if (d + penalty < bestScore) {
      bestScore = d + penalty;
      bestId = p.id;
    }
  }

  match.controlledPlayerIds[slot] = bestId;
}

// 태클 성공 판정 공통 헬퍼 (선분 스윕 + 반대발 소유자 거리 보정 + 초근접 각도 완화)
function tryTackleSteal(match, actor, slot, dirX, dirY, reach, minDot, stunSec, prevX = actor.x, prevY = actor.y) {
  const ball = match.ball;
  if (ball.z >= 1.45) return false;
  if (ball.lastKickerId === actor.id && (ball.lastKickerTimer || 0) > 0) return false;
  if (ball.ownerId === null && (ball.pickupCooldown || 0) > 0.08 && match.lastTouchSlot === slot) {
    return false;
  }

  const prevOwner = getPlayerById(match, ball.ownerId);
  if (prevOwner) {
    if (prevOwner.slot === slot) return false;
    if (getPlayerRole(prevOwner) === 'GK') return false;
  }

  const segBall = closestPointOnSegment(ball.x, ball.y, prevX, prevY, actor.x, actor.y);
  const distToBall = segBall.dist;
  let distToOwner = Infinity;
  if (prevOwner) {
    distToOwner = closestPointOnSegment(prevOwner.x, prevOwner.y, prevX, prevY, actor.x, actor.y).dist;
  }

  const hitByBall = distToBall <= reach;
  const hitByOwner = prevOwner && distToOwner <= Math.max(1.28, reach - 0.35);
  if (!hitByBall && !hitByOwner) return false;

  // 초근접(공 1.35m 이내 / 상대 몸 1.28m 이내)은 각도 무관 탈취, 그 외엔 전방 반구 체크
  const pointBlank = distToBall <= 1.35 || (prevOwner && distToOwner <= 1.28);
  if (!pointBlank) {
    const tx = hitByBall ? (ball.x - prevX) : (prevOwner.x - prevX);
    const ty = hitByBall ? (ball.y - prevY) : (prevOwner.y - prevY);
    const td = Math.hypot(tx, ty);
    if (td > 0.05) {
      const dot = (tx / td) * dirX + (ty / td) * dirY;
      if (dot < minDot) return false;
    }
  }

  if (prevOwner) {
    prevOwner.stunTimer = stunSec;
    prevOwner.boostTimer = 0;
    match.stats[slot].tackles += 1;
  }

  const pitch = match.pitch;
  const halfL = pitch.length * 0.5;
  const halfW = pitch.width * 0.5;

  ball.ownerId = actor.id;
  ball.x = clamp(actor.x + dirX * 0.55, -halfL + 0.5, halfL - 0.5);
  ball.y = clamp(actor.y + dirY * 0.55, -halfW + 0.5, halfW - 0.5);
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.isShot = false;
  ball.shotFromSlot = null;
  ball.pickupCooldown = 0;
  clearBallContactMeta(ball);
  match.lastTouchSlot = slot;
  match.controlledPlayerIds[slot] = actor.id;
  actor.stunTimer = 0;
  actor.facing = Math.atan2(dirY, dirX);
  return true;
}

// 세트피스(스로인 / 코너킥 / 골킥) 배치 및 선수 정렬
function setupSetPiece(match, type, awardedSlot, x, y) {
  ensureMatchMeta(match);
  const pitch = match.pitch;
  const halfL = pitch.length * 0.5;
  const halfW = pitch.width * 0.5;
  const { isBig, penLen } = getBoxDims(pitch);
  const attackDir = getAttackDir(match, awardedSlot);
  const otherSlot = awardedSlot === 1 ? 2 : 1;

  let ballX = x;
  let ballY = y;
  let taker = null;
  let takerX = x;
  let takerY = y;
  let banner = '';
  let minOppDist = 5.5;

  if (type === 'THROW_IN') {
    const sideSign = y >= 0 ? 1 : -1;
    ballX = clamp(x, -halfL + 2.5, halfL - 2.5);
    ballY = sideSign * (halfW - 0.12);
    taker = findClosestFieldPlayer(match, awardedSlot, ballX, ballY);
    takerX = ballX;
    takerY = sideSign * (halfW + 0.65);
    banner = `스로인 · ${match.teams[awardedSlot].name}`;
    minOppDist = 5.2;
  } else if (type === 'CORNER') {
    const cornerXSign = x < 0 ? -1 : 1;
    const cornerYSign = y >= 0 ? 1 : -1;
    ballX = cornerXSign * (halfL - 0.35);
    ballY = cornerYSign * (halfW - 0.35);
    taker = findClosestFieldPlayer(match, awardedSlot, ballX, ballY);
    takerX = ballX + cornerXSign * 0.65;
    takerY = ballY + cornerYSign * 0.65;
    banner = `코너킥!! · ${match.teams[awardedSlot].name}`;
    minOppDist = 7.2;

    const attOffsets = isBig
      ? [
          { dx: -6.8, dy: -3.2 },
          { dx: -8.6, dy: 2.8 },
          { dx: -11.5, dy: 0.0 },
          { dx: -14.8, dy: -4.8 }
        ]
      : [
          { dx: -5.5, dy: -2.5 },
          { dx: -6.5, dy: 2.2 },
          { dx: -9.5, dy: 0.0 },
          { dx: -12.0, dy: -4.0 }
        ];
    const defOffsets = isBig
      ? [
          { dx: -5.0, dy: -2.6 },
          { dx: -6.0, dy: 2.6 },
          { dx: -9.2, dy: -0.6 },
          { dx: -12.2, dy: 4.2 }
        ]
      : [
          { dx: -4.0, dy: -2.0 },
          { dx: -4.5, dy: 2.0 },
          { dx: -7.5, dy: -0.5 },
          { dx: -9.5, dy: 3.5 }
        ];

    let attIdx = 0;
    let defIdx = 0;
    for (let i = 0; i < match.players.length; i++) {
      const p = match.players[i];
      resetPlayerTimers(p);
      if (taker && p.id === taker.id) continue;
      const role = getPlayerRole(p);
      if (role === 'GK') continue;

      if (p.slot === awardedSlot) {
        if (role === 'FW' || role === 'MF') {
          const off = attOffsets[attIdx % attOffsets.length];
          p.x = clamp(cornerXSign * (halfL + off.dx), -halfL + 3, halfL - 3);
          p.y = off.dy;
          p.facing = cornerXSign > 0 ? 0 : Math.PI;
          attIdx++;
        }
      } else {
        if (role === 'DF' || role === 'MF') {
          const off = defOffsets[defIdx % defOffsets.length];
          p.x = clamp(cornerXSign * (halfL + off.dx), -halfL + 2.5, halfL - 2.5);
          p.y = off.dy;
          defIdx++;
        }
      }
    }
  } else if (type === 'GOAL_KICK') {
    const goalXSign = x < 0 ? -1 : 1;
    const kickYSign = y >= 0 ? 1 : -1;
    ballX = goalXSign * (halfL - (isBig ? 5.5 : 5.2));
    ballY = kickYSign * Math.min(isBig ? 4.2 : 3.8, pitch.goalWidth * 0.45);
    taker = match.players.find((p) => p.slot === awardedSlot && getPlayerRole(p) === 'GK')
      || findClosestFieldPlayer(match, awardedSlot, ballX, ballY);
    takerX = ballX + goalXSign * 0.7;
    takerY = ballY;
    banner = `골킥 · ${match.teams[awardedSlot].name}`;
    minOppDist = penLen;

    for (let i = 0; i < match.players.length; i++) {
      const p = match.players[i];
      resetPlayerTimers(p);
      if (taker && p.id === taker.id) continue;
      if (p.slot === otherSlot) {
        const d = Math.hypot(p.x - ballX, p.y - ballY);
        if (d < minOppDist) {
          p.x = clamp(ballX + attackDir * minOppDist, -halfL + 6, halfL - 6);
        }
      }
    }
  }

  if (type !== 'CORNER') {
    for (let i = 0; i < match.players.length; i++) {
      const p = match.players[i];
      if (p.slot === otherSlot) {
        const dx = p.x - ballX;
        const dy = p.y - ballY;
        const d = Math.hypot(dx, dy);
        if (d < minOppDist) {
          const nx = d > 0.05 ? dx / d : -attackDir;
          const ny = d > 0.05 ? dy / d : 0;
          p.x = clamp(ballX + nx * minOppDist, -halfL + 2, halfL - 2);
          p.y = clamp(ballY + ny * minOppDist, -halfW + 1.5, halfW - 1.5);
        }
      }
    }
  }

  if (taker) {
    taker.x = takerX;
    taker.y = takerY;
    taker.vx = 0;
    taker.vy = 0;
    taker.facing = Math.atan2(ballY - takerY, ballX - takerX) || (attackDir > 0 ? 0 : Math.PI);
    match.controlledPlayerIds[awardedSlot] = taker.id;
  }

  const ball = match.ball;
  ball.x = ballX;
  ball.y = ballY;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.ownerId = null;
  ball.pickupCooldown = 0.25;
  ball.isShot = false;
  ball.shotFromSlot = null;
  clearBallContactMeta(ball);
  match.lastTouchSlot = awardedSlot;

  match.setPiece = {
    type,
    slot: awardedSlot,
    takerId: taker ? taker.id : null,
    x: ballX,
    y: ballY,
    timer: SET_PIECE_TIMEOUT,
    minOppDist
  };

  match.bannerText = banner;
  match.tempBannerTimer = 2.0;
  pushEvent(match, 'WHISTLE', awardedSlot);
}

// 세트피스 실제 킥/스로인 실행
function executeSetPiece(match, sp, actionType, dirX, dirY, power) {
  const taker = getPlayerById(match, sp.takerId);
  const slot = sp.slot;
  const ball = match.ball;
  const pitch = match.pitch;
  const halfL = pitch.length * 0.5;
  const attackDir = getAttackDir(match, slot);
  const oppGoalX = attackDir * halfL;

  const pwr = clamp(power || 0.55, 0.25, 1.0);
  let target = null;
  let vx = 0;
  let vy = 0;
  let vz = 0;

  if (sp.type === 'THROW_IN') {
    const insideY = ball.y >= 0 ? -1 : 1;
    const aimX = Math.hypot(dirX, dirY) > 0.15 ? dirX : attackDir * 0.6;
    const aimY = Math.hypot(dirX, dirY) > 0.15 ? dirY : insideY * 0.8;
    target = taker ? findBestPassTarget(match, taker, aimX, aimY, false, true) : null;

    if (target) {
      const dx = target.x - ball.x;
      const dy = target.y - ball.y;
      const d = Math.hypot(dx, dy) || 1;
      const spd = clamp(d * 1.15 + 5.0, 12.0, 20.0);
      vx = (dx / d) * spd;
      vy = (dy / d) * spd;
      vz = 2.2 + d * 0.08;
    } else {
      const len = Math.hypot(aimX, aimY) || 1;
      vx = (aimX / len) * 14.5;
      vy = (aimY / len) * 14.5;
      vz = 2.6;
    }
    pushEvent(match, 'PASS', slot);
  } else if (sp.type === 'CORNER') {
    const boxX = oppGoalX - attackDir * (7.2 + pwr * 3.0);
    const boxY = clamp((dirY || 0) * 5.8, -6.2, 6.2);
    const dx = boxX - ball.x;
    const dy = boxY - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const spd = actionType === 'PASS_SHORT'
      ? calcGroundPassSpeed(d, 9.0, 28)
      : clamp(d * 1.06 + 4.0, 14, 24);
    vx = (dx / d) * spd;
    vy = (dy / d) * spd;
    vz = actionType === 'PASS_SHORT' ? 0.0 : 6.4 + pwr * 2.5;
    ball.spin = ball.y >= 0 ? -3.2 : 3.2;
    target = findClosestFieldPlayer(match, slot, boxX, boxY, sp.takerId);
    pushEvent(match, 'KICK', slot);
  } else if (sp.type === 'GOAL_KICK') {
    const aimX = Math.hypot(dirX, dirY) > 0.15 ? dirX : attackDir;
    const aimY = Math.hypot(dirX, dirY) > 0.15 ? dirY : 0;
    const shortKick = actionType === 'PASS_SHORT';
    if (shortKick && taker) {
      target = findBestPassTarget(match, taker, aimX, aimY, false, true);
    }
    if (target) {
      const dx = target.x - ball.x;
      const dy = target.y - ball.y;
      const d = Math.hypot(dx, dy) || 1;
      const spd = calcGroundPassSpeed(d, 9.5, 34);
      vx = (dx / d) * spd;
      vy = (dy / d) * spd;
      vz = 0.0;
    } else {
      const len = Math.hypot(aimX, aimY) || 1;
      const spd = 22 + pwr * 9;
      vx = (aimX / len) * spd;
      vy = (aimY / len) * spd;
      vz = 5.8 + pwr * 2.6;
      target = findClosestFieldPlayer(match, slot, ball.x + (aimX / len) * 24, ball.y + (aimY / len) * 24, sp.takerId);
    }
    pushEvent(match, 'KICK', slot);
  }

  ball.ownerId = null;
  ball.pickupCooldown = 0.06;
  ball.vx = vx;
  ball.vy = vy;
  ball.vz = vz;
  ball.isShot = false;
  ball.shotFromSlot = null;
  ball.passTargetId = target && getPlayerRole(target) !== 'GK' ? target.id : null;
  ball.passTargetTimer = ball.passTargetId ? 0.95 : 0;
  ball.lastKickerId = taker ? taker.id : null;
  ball.lastKickerTimer = taker ? 0.24 : 0;
  ball.lastDeflectPlayerId = null;
  ball.lastDeflectTimer = 0;
  match.lastTouchSlot = slot;
  match.stats[slot].passes += 1;

  if (taker) {
    taker.facing = Math.atan2(vy, vx);
    if (getPlayerRole(taker) === 'GK') {
      taker.gkCooldown = 0.55;
      taker.gkHoldTimer = 0;
    }
  }
  if (target && getPlayerRole(target) !== 'GK') {
    match.controlledPlayerIds[slot] = target.id;
  }

  match.setPiece = null;
  match.bannerText = null;
  match.tempBannerTimer = 0;
}

// 패스 / 슈팅 / 태클(Space 스탠딩·A 슬라이딩·D 보조) / 개인기 / 세트피스 실행
function handlePlayerAction(match, slot, action) {
  if (!match || !action || match.pauseTimer > 0) return;
  ensureMatchMeta(match);

  if (match.setPiece) {
    const sp = match.setPiece;
    if (slot === sp.slot && action.type !== 'SKILL') {
      executeSetPiece(match, sp, action.type, action.dirX || 0, action.dirY || 0, action.power || 0.55);
    }
    return;
  }

  const ballOwner = getPlayerById(match, match.ball.ownerId);
  if (ballOwner && ballOwner.slot === slot && getPlayerRole(ballOwner) === 'GK') {
    match.controlledPlayerIds[slot] = ballOwner.id;
    ballOwner.stunTimer = 0;
  }

  const actor = getPlayerById(match, match.controlledPlayerIds[slot]);
  if (!actor || (actor.stunTimer || 0) > 0) return;

  const ball = match.ball;
  const hasBall = ball.ownerId === actor.id;
  const halfL = match.pitch.length * 0.5;
  const attackDir = getAttackDir(match, slot);

  const hasDir = Math.hypot(action.dirX, action.dirY) > 0.15;
  const aimX = hasDir ? action.dirX : Math.cos(actor.facing);
  const aimY = hasDir ? action.dirY : Math.sin(actor.facing);
  const aimLen = Math.hypot(aimX, aimY) || 1;
  const dirX = aimX / aimLen;
  const dirY = aimY / aimLen;
  const power = clamp(action.power || 0.5, 0.18, 1.0);

  if (hasBall) {
    if (action.type === 'SKILL') {
      if (getPlayerRole(actor) === 'GK' || (actor.skillCooldown || 0) > 0) return;
      actor.boostTimer = 0.52;
      actor.skillCooldown = 1.6;
      actor.facing = Math.atan2(dirY, dirX);
      actor.vx = dirX * 10.4;
      actor.vy = dirY * 10.4;
      pushEvent(match, 'KICK', slot);
      return;
    }

    const isThrough = action.type === 'PASS_THROUGH';
    const isLob = action.type === 'PASS_LOB' || (isThrough && action.q);

    if (action.type === 'PASS_SHORT' || isThrough || action.type === 'PASS_LOB') {
      const oppGoalX = attackDir * halfL;
      const isGkDist = getPlayerRole(actor) === 'GK';
      const isCrossZone = !isGkDist
        && action.type === 'PASS_LOB'
        && Math.abs(actor.x - oppGoalX) < 22
        && Math.abs(actor.y) > 9.0;

      let kickDirX = dirX;
      let kickDirY = dirY;
      let kickSpeed = (action.z ? 23.0 : 19.0) + power * 15.0;
      let vz = isLob ? 5.2 + power * 4.0 : 0;
      let spin = 0;
      let passTarget = null;

      if (isCrossZone) {
        const crossX = oppGoalX - attackDir * (7.2 + power * 3.0);
        const crossY = clamp(-Math.sign(actor.y) * (1.5 + (1 - power) * 2.2), -5.5, 5.5);
        const dx = crossX - ball.x;
        const dy = crossY - ball.y;
        const dist = Math.hypot(dx, dy) || 1;
        kickDirX = dx / dist;
        kickDirY = dy / dist;
        kickSpeed = clamp(dist * 1.15 + 3.5, 15, 26);
        vz = 5.8 + power * 3.0;
        spin = Math.sign(actor.y) * -2.8;

        passTarget = findClosestFieldPlayer(match, slot, crossX, crossY, actor.id);
        if (passTarget) match.controlledPlayerIds[slot] = passTarget.id;
      } else {
        passTarget = findBestPassTarget(match, actor, dirX, dirY, isThrough, isGkDist);
        if (passTarget) {
          const rawDist = Math.hypot(passTarget.x - ball.x, passTarget.y - ball.y);
          const estTime = clamp(rawDist / 23.0, 0.22, 0.95);
          const leadX = (passTarget.vx || 0) * estTime * 0.65 + (isThrough ? attackDir * (5.0 + power * 4.2) : 0);
          const leadY = (passTarget.vy || 0) * estTime * 0.65;
          const tx = clamp(passTarget.x + leadX, -halfL + 1.5, halfL - 1.5);
          const ty = clamp(passTarget.y + leadY, -match.pitch.width * 0.48, match.pitch.width * 0.48);
          const dx = tx - ball.x;
          const dy = ty - ball.y;
          const dist = Math.hypot(dx, dy) || 1;
          kickDirX = dx / dist;
          kickDirY = dy / dist;

          if (isLob) {
            kickSpeed = clamp(dist * 1.05 + 5.0, 14.0, 29.0);
          } else {
            const arriveSpd = (action.z ? 12.2 : (isThrough ? 9.8 : 8.8)) + power * 3.2;
            kickSpeed = calcGroundPassSpeed(dist, arriveSpd, action.z ? 39.5 : 37.5);
          }

          match.controlledPlayerIds[slot] = passTarget.id;
        } else if (isGkDist) {
          const safeX = dirX * attackDir > 0.1 ? dirX : attackDir * 0.85;
          const safeLen = Math.hypot(safeX, dirY) || 1;
          kickDirX = safeX / safeLen;
          kickDirY = dirY / safeLen;
          kickSpeed = 22 + power * 9;
          vz = 4.8 + power * 2.2;
          passTarget = findClosestFieldPlayer(match, slot, ball.x + kickDirX * 22, ball.y + kickDirY * 22, actor.id);
          if (passTarget) match.controlledPlayerIds[slot] = passTarget.id;
        } else {
          kickSpeed = clamp(kickSpeed, 18.0, 36.0);
        }
      }

      if (action.type === 'PASS_SHORT' && action.q && !isGkDist) {
        actor.boostTimer = 1.6;
      }

      if (isGkDist) {
        actor.gkCooldown = 0.55;
        actor.gkHoldTimer = 0;
      }

      ball.ownerId = null;
      ball.pickupCooldown = 0.03;
      ball.vx = kickDirX * kickSpeed;
      ball.vy = kickDirY * kickSpeed;
      ball.vz = vz;
      ball.spin = spin;
      ball.isShot = false;
      ball.shotFromSlot = null;
      ball.passTargetId = passTarget ? passTarget.id : null;
      ball.passTargetTimer = passTarget ? 1.0 : 0;
      ball.lastKickerId = actor.id;
      ball.lastKickerTimer = 0.24;
      ball.lastDeflectPlayerId = null;
      ball.lastDeflectTimer = 0;
      match.lastTouchSlot = slot;
      match.stats[slot].passes += 1;
      actor.facing = Math.atan2(kickDirY, kickDirX);
      pushEvent(match, 'PASS', slot);
      return;
    }

    if (action.type === 'SHOOT') {
      if (getPlayerRole(actor) === 'GK') {
        const puntX = dirX * attackDir > 0.15 ? dirX : attackDir * 0.85;
        const puntLen = Math.hypot(puntX, dirY) || 1;
        const pnx = puntX / puntLen;
        const pny = dirY / puntLen;
        const puntSpeed = 22.0 + power * 11.5;

        actor.gkCooldown = 0.55;
        actor.gkHoldTimer = 0;
        ball.ownerId = null;
        ball.pickupCooldown = 0.03;
        ball.vx = pnx * puntSpeed;
        ball.vy = pny * puntSpeed;
        ball.vz = 5.0 + power * 2.8;
        ball.spin = 0;
        ball.isShot = false;
        ball.shotFromSlot = null;
        clearBallContactMeta(ball);
        ball.lastKickerId = actor.id;
        ball.lastKickerTimer = 0.24;
        match.lastTouchSlot = slot;
        match.stats[slot].passes += 1;
        actor.facing = Math.atan2(pny, pnx);

        const fieldMate = findClosestFieldPlayer(match, slot, ball.x + pnx * 23, ball.y + pny * 23, actor.id);
        if (fieldMate) match.controlledPlayerIds[slot] = fieldMate.id;
        pushEvent(match, 'KICK', slot);
        return;
      }

      const targetGoalX = attackDir * halfL;
      const goalHalfW = match.pitch.goalWidth * 0.5;
      const aimSpread = power > 0.9 ? 1.15 : 0.92;
      const targetGoalY = clamp(dirY * goalHalfW * 1.15 * aimSpread, -goalHalfW * 1.05, goalHalfW * 1.05);

      const dx = targetGoalX - ball.x;
      const dy = targetGoalY - ball.y;
      const dist = Math.hypot(dx, dy) || 1;

      const shotSpeed = 23.5 + power * 18.0;
      ball.ownerId = null;
      ball.pickupCooldown = 0.03;
      ball.vx = (dx / dist) * shotSpeed;
      ball.vy = (dy / dist) * shotSpeed;
      ball.vz = power > 0.34 ? (power - 0.24) * 5.6 : 0.35;
      ball.spin = action.z ? (targetGoalY >= 0 ? -5.8 : 5.8) : 0;
      ball.isShot = true;
      ball.shotFromSlot = slot;
      clearBallContactMeta(ball);
      ball.lastKickerId = actor.id;
      ball.lastKickerTimer = 0.24;
      match.lastTouchSlot = slot;
      match.stats[slot].shots += 1;
      if (Math.abs(targetGoalY) <= goalHalfW * 0.98) {
        match.stats[slot].onTarget += 1;
      }

      actor.facing = Math.atan2(dy, dx);
      pushEvent(match, 'SHOOT', slot);
    }
  } else {
    // [수비 / 무소유 상황]
    if (action.type === 'PASS_SHORT') {
      switchControlledPlayer(match, slot);
      return;
    }

    if (action.type === 'SKILL' || action.type === 'SHOOT' || action.type === 'PASS_LOB') {
      if ((actor.tackleCooldown || 0) > 0) return;

      const isSlide = action.type === 'PASS_LOB';
      const isStand = action.type === 'SKILL';

      // 공이 가까이 있고 대략 그 방향으로 쫓아갈 때만 미세 조준 보정
      let txDirX = dirX;
      let txDirY = dirY;
      const ballSpdNow = Math.hypot(ball.vx, ball.vy);
      const leadScale = isSlide ? 0.14 : 0.08;
      const leadMag = Math.min(isSlide ? 1.8 : 1.1, ballSpdNow * leadScale);
      const leadX = ballSpdNow > 0.2 ? (ball.vx / ballSpdNow) * leadMag : 0;
      const leadY = ballSpdNow > 0.2 ? (ball.vy / ballSpdNow) * leadMag : 0;
      const bx = (ball.x + leadX) - actor.x;
      const by = (ball.y + leadY) - actor.y;
      const bd = Math.hypot(bx, by);
      const assistRange = isSlide ? 5.2 : isStand ? 4.2 : 3.8;
      if (bd > 0.05 && bd < assistRange) {
        const bnx = bx / bd;
        const bny = by / bd;
        const aimToBallDot = bnx * dirX + bny * dirY;
        const minAssistDot = isSlide ? 0.20 : 0.25;
        if (!hasDir || aimToBallDot >= minAssistDot) {
          txDirX = bnx;
          txDirY = bny;
        }
      }

      const reach = isSlide ? 1.78 : isStand ? 1.95 : 1.72;
      const minDot = isSlide ? 0.15 : isStand ? -0.05 : 0.0;
      const lungeSpeed = isSlide ? 12.8 : isStand ? 8.8 : 8.6;
      const stunSec = isSlide ? 0.78 : isStand ? 0.55 : 0.48;

      actor.tackleMode = isSlide ? 'SLIDE' : isStand ? 'STAND' : 'POKE';
      actor.tackleCooldown = isSlide ? 1.05 : isStand ? 0.42 : 0.48;
      actor.slideTimer = isSlide ? 0.44 : isStand ? 0.18 : 0.16;
      actor.vx = txDirX * lungeSpeed;
      actor.vy = txDirY * lungeSpeed;
      actor.facing = Math.atan2(txDirY, txDirX);
      pushEvent(match, 'TACKLE', slot);

      const stole = tryTackleSteal(match, actor, slot, txDirX, txDirY, reach, minDot, stunSec);
      if (stole) {
        actor.tackleMode = null;
        actor.slideTimer = isSlide ? 0.12 : 0.04;
        actor.tackleCooldown = isSlide ? 0.68 : isStand ? 0.32 : 0.35;
      }
    }
  }
}

// 선수 간 겹침 방지 충돌 분리 (몸싸움 효과)
function resolvePlayerCollisions(match) {
  const players = match.players;
  const ownerId = match.ball.ownerId;
  const spTakerId = match.setPiece ? match.setPiece.takerId : null;

  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= MIN_PLAYER_DIST) continue;

      const nx = d > 0.001 ? dx / d : (i % 2 === 0 ? 1 : -1);
      const ny = d > 0.001 ? dy / d : 0;
      const overlap = MIN_PLAYER_DIST - d;

      const aTackling = Boolean(a.tackleMode);
      const bTackling = Boolean(b.tackleMode);

      let wa = 0.5;
      let wb = 0.5;
      if (a.id === spTakerId || (a.id === ownerId && getPlayerRole(a) === 'GK')) { wa = 0; wb = 1; }
      else if (b.id === spTakerId || (b.id === ownerId && getPlayerRole(b) === 'GK')) { wa = 1; wb = 0; }
      else if (a.id === ownerId) { wa = bTackling ? 0.5 : 0.35; wb = bTackling ? 0.5 : 0.65; }
      else if (b.id === ownerId) { wa = aTackling ? 0.5 : 0.65; wb = aTackling ? 0.5 : 0.35; }

      a.x -= nx * overlap * wa;
      a.y -= ny * overlap * wa;
      b.x += nx * overlap * wb;
      b.y += ny * overlap * wb;
    }
  }
}

// 골대 기둥 및 크로스바 충돌 물리
function resolveGoalpostCollisions(match) {
  const ball = match.ball;
  const pitch = match.pitch;
  const halfL = pitch.length * 0.5;
  const goalHalfW = pitch.goalWidth * 0.5;

  const posts = [
    { x: -halfL, y: -goalHalfW },
    { x: -halfL, y: goalHalfW },
    { x: halfL, y: -goalHalfW },
    { x: halfL, y: goalHalfW }
  ];

  const minPostDist = BALL_RADIUS + POST_RADIUS;
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    if (ball.z > GOAL_HEIGHT + 0.15) continue;
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const d = Math.hypot(dx, dy);
    if (d < minPostDist) {
      const nx = d > 0.001 ? dx / d : Math.sign(post.x) * -1;
      const ny = d > 0.001 ? dy / d : 0;
      ball.x = post.x + nx * (minPostDist + 0.02);
      ball.y = post.y + ny * (minPostDist + 0.02);

      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 1.68 * dot * nx;
        ball.vy -= 1.68 * dot * ny;
        ball.vx *= 0.78;
        ball.vy *= 0.78;
        ball.spin *= 0.4;
        ball.isShot = false;
        clearPassAssist(ball);
        ball.lastDeflectPlayerId = null;
        ball.lastDeflectTimer = 0;
        showTempBanner(match, '골대 강타!!', 1.0);
        pushEvent(match, 'POST', match.lastTouchSlot);
      }
    }
  }

  if (Math.abs(ball.y) <= goalHalfW && Math.abs(ball.z - GOAL_HEIGHT) < BALL_RADIUS + 0.12) {
    if (Math.abs(Math.abs(ball.x) - halfL) < BALL_RADIUS + 0.15) {
      ball.vx = -ball.vx * 0.65;
      ball.vz = Math.abs(ball.vz) * 0.4 + 1.2;
      ball.x = Math.sign(ball.x) * (halfL - BALL_RADIUS - 0.18);
      ball.isShot = false;
      clearPassAssist(ball);
      ball.lastDeflectPlayerId = null;
      ball.lastDeflectTimer = 0;
      showTempBanner(match, '크로스바 강타!!', 1.0);
      pushEvent(match, 'POST', match.lastTouchSlot);
    }
  }
}

// 지능형 골키퍼 이동 & 반응 지연 기반 다이빙 예측
function computeGoalkeeperTarget(match, p, attackDir, ball, dt) {
  const halfL = match.pitch.length * 0.5;
  const goalHalfW = match.pitch.goalWidth * 0.5;
  const ownGoalX = -attackDir * halfL;
  const standX = ownGoalX + attackDir * 1.4;

  const ballHeadingToGoal = ball.ownerId === null && (ball.vx * attackDir < -12.0);
  if (ballHeadingToGoal && ball.isShot) {
    if (!p.gkReactingShot) {
      p.gkReactingShot = true;
      const spinPenalty = Math.min(0.12, Math.abs(ball.spin || 0) * 0.02);
      p.gkReactTimer = GK_BASE_REACTION_SEC + spinPenalty;
    }

    if (p.gkReactTimer > 0) {
      p.gkReactTimer = Math.max(0, p.gkReactTimer - dt);
    } else {
      const distX = ownGoalX - ball.x;
      const tHit = distX / ball.vx;
      if (tHit > 0 && tHit < 1.15) {
        const predY = ball.y + ball.vy * tHit;
        if (Math.abs(predY) <= goalHalfW + 1.2) {
          return {
            tx: standX - attackDir * 0.5,
            ty: clamp(predY, -goalHalfW * 0.88, goalHalfW * 0.88),
            speed: 6.8
          };
        }
      }
    }
  } else {
    p.gkReactingShot = false;
    p.gkReactTimer = 0;
  }

  const ballDist = Math.hypot(ball.x - ownGoalX, ball.y);
  const advance = clamp((28 - ballDist) * 0.12, 0, 2.6);
  const targetX = ownGoalX + attackDir * (1.2 + advance);
  const targetY = clamp(ball.y * 0.46, -goalHalfW * 0.52, goalHalfW * 0.52);

  return {
    tx: targetX,
    ty: targetY,
    speed: 5.5
  };
}

// 지능형 필드 AI 선수(비조작) 이동 목표 계산
function computeFieldAiTarget(match, p, role, attackDir, owner, closestLooseId) {
  const pitch = match.pitch;
  const halfL = pitch.length * 0.5;
  const halfW = pitch.width * 0.5;
  const halfSign = match.half === 2 ? -1 : 1;
  const ball = match.ball;

  const baseTargetX = p.anchorX * halfSign;
  const baseTargetY = p.anchorY * halfSign;
  const myTeamHasBall = owner && owner.slot === p.slot;
  const oppTeamHasBall = owner && owner.slot !== p.slot;
  const sp = match.setPiece;

  if (sp) {
    if (sp.slot !== p.slot) {
      const dx = p.x - sp.x;
      const dy = p.y - sp.y;
      const d = Math.hypot(dx, dy);
      if (d < sp.minOppDist + 0.5) {
        const nx = d > 0.05 ? dx / d : -attackDir;
        const ny = d > 0.05 ? dy / d : 0;
        return {
          tx: clamp(sp.x + nx * (sp.minOppDist + 0.8), -halfL + 2.5, halfL - 2.5),
          ty: clamp(sp.y + ny * (sp.minOppDist + 0.8), -halfW + 2.0, halfW - 2.0),
          speed: 6.2
        };
      }
    }
    return { tx: p.x, ty: p.y, speed: 0 };
  }

  if (!owner && p.id === closestLooseId) {
    const predX = clamp(ball.x + ball.vx * 0.24, -halfL + 1.5, halfL - 1.5);
    const predY = clamp(ball.y + ball.vy * 0.24, -halfW + 1.5, halfW - 1.5);
    return { tx: predX, ty: predY, speed: 6.9 };
  }

  if ((p.boostTimer || 0) > 0) {
    const runX = clamp(Math.max((p.x + attackDir * 12) * attackDir, (ball.x + attackDir * 15) * attackDir) * attackDir, -halfL + 3.5, halfL - 3.5);
    return {
      tx: runX,
      ty: clamp(baseTargetY * 0.7 + ball.y * 0.2, -halfW + 2.8, halfW - 2.8),
      speed: 8.4
    };
  }

  if (myTeamHasBall) {
    const ballXShift = clamp(ball.x * 0.48, -19, 19);
    const ballInFinalThird = ball.x * attackDir > halfL * 0.36;

    let tx = baseTargetX + ballXShift * 0.72 + attackDir * (role === 'FW' ? 12.5 : role === 'MF' ? 7.0 : 3.2);
    let ty = baseTargetY + ball.y * 0.25;

    if (role === 'FW') {
      if (ballInFinalThird && Math.abs(ball.y) > 9.5) {
        tx = attackDir * (halfL - 9.0);
        ty = (p.y >= 0 ? 1 : -1) * 3.6;
      } else {
        const dyBall = p.y - ball.y;
        if (Math.abs(dyBall) < 4.5) ty += (p.anchorY >= 0 ? 6.2 : -6.2);
      }
    } else if (role === 'MF') {
      tx = clamp(ball.x + attackDir * (p.anchorX * attackDir > 0 ? 9.5 : -4.5), -halfL + 7, halfL - 7);
      ty = baseTargetY * 0.65 + ball.y * 0.25;
    }

    return {
      tx: clamp(tx, -halfL + 3.5, halfL - 3.5),
      ty: clamp(ty, -halfW + 2.5, halfW - 2.5),
      speed: role === 'FW' ? 6.7 : 6.1
    };
  }

  if (oppTeamHasBall) {
    const ownGoalX = -attackDir * halfL;
    const goalSideShift = clamp(ball.x * 0.46, -18, 18);
    let tx = baseTargetX + goalSideShift - attackDir * (role === 'DF' ? 3.2 : 2.0);
    let ty = baseTargetY * 0.6 + ball.y * 0.44;

    const distToBall = Math.hypot(p.x - ball.x, p.y - ball.y);
    if (role === 'DF' && distToBall < 11.0 && ball.x * attackDir < 6.0) {
      const gx = ownGoalX - ball.x;
      const gy = -ball.y;
      const gl = Math.hypot(gx, gy) || 1;
      tx = ball.x + (gx / gl) * 1.8;
      ty = ball.y + (gy / gl) * 1.8;
      return {
        tx: clamp(tx, -halfL + 2.5, halfL - 2.5),
        ty: clamp(ty, -halfW + 2.0, halfW - 2.0),
        speed: 6.4
      };
    }

    return {
      tx: clamp(tx, -halfL + 3.0, halfL - 3.0),
      ty: clamp(ty, -halfW + 2.5, halfW - 2.5),
      speed: 6.1
    };
  }

  return {
    tx: clamp(baseTargetX + clamp(ball.x * 0.40, -16, 16), -halfL + 3.0, halfL - 3.0),
    ty: clamp(baseTargetY + clamp(ball.y * 0.25, -7.5, 7.5), -halfW + 2.5, halfW - 2.5),
    speed: 5.7
  };
}

// 매 틱(dt초) 전체 선수·공 물리·AI·세트피스 업데이트
function stepMatch(match, room, dt) {
  if (!match || !room || room.status !== 'STARTED') return;
  ensureMatchMeta(match);

  const pitch = match.pitch;
  const halfL = pitch.length * 0.5;
  const halfW = pitch.width * 0.5;
  const goalHalfW = pitch.goalWidth * 0.5;
  const { penLen, penHalfW } = getBoxDims(pitch);
  const ball = match.ball;

  if (match.pauseTimer <= 0 && match.tempBannerTimer > 0) {
    match.tempBannerTimer -= dt;
    if (match.tempBannerTimer <= 0) {
      match.tempBannerTimer = 0;
      match.bannerText = null;
    }
  }

  // 1. 득점 / 하프타임 / 종료 정지 타이머 처리
  if (match.pauseTimer > 0) {
    match.pauseTimer -= dt;

    if (match.goalNetActive) {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.vx *= Math.exp(-4.2 * dt);
      ball.vy *= Math.exp(-4.2 * dt);
      ball.x = clamp(ball.x, -halfL - GOAL_NET_DEPTH, halfL + GOAL_NET_DEPTH);
      ball.y = clamp(ball.y, -goalHalfW + 0.18, goalHalfW - 0.18);
      if (ball.z > 0 || ball.vz !== 0) {
        ball.z += ball.vz * dt;
        ball.vz -= GRAVITY * dt;
        if (ball.z <= 0) { ball.z = 0; ball.vz = 0; }
      }
      for (let i = 0; i < match.players.length; i++) {
        match.players[i].vx *= Math.exp(-6.0 * dt);
        match.players[i].vy *= Math.exp(-6.0 * dt);
      }
    }

    if (match.pauseTimer <= 0) {
      match.pauseTimer = 0;
      match.bannerText = null;
      match.goalNetActive = false;
      if (match.pendingReset) {
        const resetInfo = match.pendingReset;
        match.pendingReset = null;
        if (resetInfo.type === 'KICKOFF') {
          resetPositionsForKickoff(match, resetInfo.slot);
        }
      }
    }
    return;
  }

  // 2. 경기 시간 및 전·후반 진행
  match.clockSeconds += dt;
  if (match.half === 1 && match.clockSeconds >= match.halfDurationSeconds) {
    match.half = 2;
    room.matchPhase = 'SECOND_HALF';
    match.setPiece = null;
    match.bannerText = '후반전 시작! 진영이 교대됩니다.';
    match.pauseTimer = 2.2;
    match.pendingReset = { type: 'KICKOFF', slot: 2 };
    pushEvent(match, 'HALFTIME', null);
    return;
  } else if (match.half === 2 && match.clockSeconds >= match.halfDurationSeconds * 2) {
    match.clockSeconds = match.halfDurationSeconds * 2;
    room.matchPhase = 'FINISHED';
    match.setPiece = null;
    match.bannerText = `경기 종료! 최종 스코어 ${match.score[1]} : ${match.score[2]}`;
    match.pauseTimer = 999999;
    pushEvent(match, 'FULLTIME', null);
    return;
  }

  if (match.setPiece) {
    match.setPiece.timer -= dt;
    if (match.setPiece.timer <= 0) {
      const sp = match.setPiece;
      const defaultDirX = getAttackDir(match, sp.slot);
      executeSetPiece(match, sp, sp.type === 'CORNER' ? 'PASS_LOB' : 'PASS_SHORT', defaultDirX, 0, 0.55);
    }
  }

  if (ball.pickupCooldown > 0) {
    ball.pickupCooldown = Math.max(0, ball.pickupCooldown - dt);
  }
  if ((ball.passTargetTimer || 0) > 0) {
    ball.passTargetTimer = Math.max(0, ball.passTargetTimer - dt);
    if (ball.passTargetTimer === 0) ball.passTargetId = null;
  }
  if ((ball.lastKickerTimer || 0) > 0) {
    ball.lastKickerTimer = Math.max(0, ball.lastKickerTimer - dt);
    if (ball.lastKickerTimer === 0) ball.lastKickerId = null;
  }
  if ((ball.lastDeflectTimer || 0) > 0) {
    ball.lastDeflectTimer = Math.max(0, ball.lastDeflectTimer - dt);
    if (ball.lastDeflectTimer === 0) ball.lastDeflectPlayerId = null;
  }

  const owner = getPlayerById(match, ball.ownerId);
  if (owner && (owner.slot === 1 || owner.slot === 2)) {
    match.stats[owner.slot].possessionSec += dt;
    if (getPlayerRole(owner) === 'GK') {
      match.controlledPlayerIds[owner.slot] = owner.id;
      owner.stunTimer = 0;
    }
  }

  const closestLoose = { 1: null, 2: null };
  if (!owner && !match.setPiece) {
    for (const s of [1, 2]) {
      let bestDist = Infinity;
      for (let i = 0; i < match.players.length; i++) {
        const p = match.players[i];
        if (p.slot !== s || getPlayerRole(p) === 'GK') continue;
        if (match.controlledPlayerIds[s] === p.id) continue;
        const d = Math.hypot(p.x - ball.x, p.y - ball.y);
        if (d < bestDist) {
          bestDist = d;
          closestLoose[s] = p.id;
        }
      }
    }
  }

  const inputs = room.inputs || {};

  // 3. 14명 선수 이동 업데이트
  for (let i = 0; i < match.players.length; i++) {
    const p = match.players[i];
    const role = getPlayerRole(p);
    const attackDir = getAttackDir(match, p.slot);

    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.slideTimer > 0) {
      p.slideTimer = Math.max(0, p.slideTimer - dt);
      if (p.slideTimer === 0) p.tackleMode = null;
    }
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
    if (p.boostTimer > 0) p.boostTimer = Math.max(0, p.boostTimer - dt);
    if (p.skillCooldown > 0) p.skillCooldown = Math.max(0, p.skillCooldown - dt);
    if (p.gkCooldown > 0) p.gkCooldown = Math.max(0, p.gkCooldown - dt);

    const isControlled = match.controlledPlayerIds[p.slot] === p.id;
    const isSetPieceTaker = match.setPiece && match.setPiece.takerId === p.id;
    const isGkHolding = role === 'GK' && ball.ownerId === p.id;
    const slotInput = inputs[p.slot] || { moveX: 0, moveY: 0, sprint: false, jockey: false };

    let desiredVx = 0;
    let desiredVy = 0;

    if (isSetPieceTaker) {
      const moveLen = Math.hypot(slotInput.moveX, slotInput.moveY);
      if (moveLen > 0.15) p.facing = Math.atan2(slotInput.moveY, slotInput.moveX);
      desiredVx = 0;
      desiredVy = 0;
      p.stamina = Math.min(100, p.stamina + 12 * dt);
    } else if ((p.stunTimer || 0) > 0) {
      desiredVx = 0;
      desiredVy = 0;
    } else if ((p.slideTimer || 0) > 0) {
      const prevX = p.x;
      const prevY = p.y;
      const isSlide = p.tackleMode === 'SLIDE';
      const damp = isSlide ? 2.8 : 4.2;
      p.vx *= Math.exp(-damp * dt);
      p.vy *= Math.exp(-damp * dt);
      p.x = clamp(p.x + p.vx * dt, -halfL - 2.0, halfL + 2.0);
      p.y = clamp(p.y + p.vy * dt, -halfW - 2.0, halfW + 2.0);

      // SLIDE / STAND / POKE 전 구간 활성 탈취 판정 (관통 방지)
      if (p.tackleMode && ball.ownerId !== p.id && !match.setPiece) {
        const spd = Math.hypot(p.vx, p.vy);
        if (spd > 1.2) {
          const activeReach = isSlide ? 1.65 : p.tackleMode === 'STAND' ? 1.75 : 1.58;
          const activeMinDot = isSlide ? 0.0 : -0.05;
          const activeStun = isSlide ? 0.78 : p.tackleMode === 'STAND' ? 0.55 : 0.48;
          const hit = tryTackleSteal(match, p, p.slot, p.vx / spd, p.vy / spd, activeReach, activeMinDot, activeStun, prevX, prevY);
          if (hit) {
            const wonMode = p.tackleMode;
            p.tackleMode = null;
            p.slideTimer = wonMode === 'SLIDE' ? 0.12 : 0.04;
            p.tackleCooldown = wonMode === 'SLIDE' ? 0.68 : wonMode === 'STAND' ? 0.32 : 0.35;
          }
        }
      }
      continue;
    } else if (isControlled) {
      const moveLen = Math.hypot(slotInput.moveX, slotInput.moveY);
      if (moveLen > 0.05) {
        const canSprint = !isGkHolding && slotInput.sprint && p.stamina > 6;
        let maxSpeed = isGkHolding ? 5.4 : 7.2;
        if (canSprint) {
          maxSpeed = 9.6;
          p.stamina = Math.max(0, p.stamina - 11.5 * dt);
        } else {
          p.stamina = Math.min(100, p.stamina + 8 * dt);
        }

        if ((p.boostTimer || 0) > 0) maxSpeed *= 1.18;
        if (slotInput.jockey) maxSpeed *= 0.72;
        if (ball.ownerId === p.id && !isGkHolding) maxSpeed *= 0.93;

        desiredVx = (slotInput.moveX / moveLen) * maxSpeed;
        desiredVy = (slotInput.moveY / moveLen) * maxSpeed;
        p.facing = Math.atan2(desiredVy, desiredVx);
      } else {
        p.stamina = Math.min(100, p.stamina + 12 * dt);
      }
    } else if (role === 'GK') {
      const gkGoal = computeGoalkeeperTarget(match, p, attackDir, ball, dt);
      const dx = gkGoal.tx - p.x;
      const dy = gkGoal.ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.22) {
        const spd = Math.min(gkGoal.speed, dist * 5.2);
        desiredVx = (dx / dist) * spd;
        desiredVy = (dy / dist) * spd;
      }
      p.facing = Math.atan2(ball.y - p.y, ball.x - p.x);
      p.stamina = Math.min(100, p.stamina + 10 * dt);
    } else {
      const aiGoal = computeFieldAiTarget(match, p, role, attackDir, owner, closestLoose[p.slot]);
      const dx = aiGoal.tx - p.x;
      const dy = aiGoal.ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.5 && aiGoal.speed > 0) {
        const spd = Math.min(aiGoal.speed, dist * 2.8);
        desiredVx = (dx / dist) * spd;
        desiredVy = (dy / dist) * spd;
        p.facing = Math.atan2(desiredVy, desiredVx);
      } else {
        p.facing = Math.atan2(ball.y - p.y, ball.x - p.x);
      }
      p.stamina = Math.min(100, p.stamina + 10 * dt);
    }

    // 스파이크 착지 느낌: 방향 전환 가속 24, 정지 감속 30 (빙판길 해소)
    const isStopping = Math.hypot(desiredVx, desiredVy) < 0.1;
    const rate = isStopping ? 30.0 : 24.0;
    const blend = 1 - Math.exp(-rate * dt);
    p.vx += (desiredVx - p.vx) * blend;
    p.vy += (desiredVy - p.vy) * blend;

    const prevX = p.x;
    const prevY = p.y;
    p.x = clamp(p.x + p.vx * dt, -halfL - 2.0, halfL + 2.0);
    p.y = clamp(p.y + p.vy * dt, -halfW - 2.0, halfW + 2.0);

    if (isGkHolding) {
      const ownGoalX = -attackDir * halfL;
      const boxMinX = attackDir > 0 ? ownGoalX + 0.8 : ownGoalX - penLen;
      const boxMaxX = attackDir > 0 ? ownGoalX + penLen : ownGoalX - 0.8;
      if (prevX >= boxMinX && prevX <= boxMaxX) {
        p.x = clamp(p.x, boxMinX, boxMaxX);
      } else {
        p.x = clamp(p.x, -halfL + 0.8, halfL - 0.8);
      }
      if (prevY >= -penHalfW && prevY <= penHalfW) {
        p.y = clamp(p.y, -penHalfW, penHalfW);
      } else {
        p.y = clamp(p.y, -halfW + 0.8, halfW - 0.8);
      }
    }
  }

  resolvePlayerCollisions(match);

  // 4. 공 물리 및 선수 충돌 튕김·골키퍼 선방·소유권 처리
  if (match.setPiece) {
    ball.x = match.setPiece.x;
    ball.y = match.setPiece.y;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    return;
  }

  const activeOwner = getPlayerById(match, ball.ownerId);
  if (activeOwner) {
    const speed = Math.hypot(activeOwner.vx, activeOwner.vy);
    const dribbleOffset = speed > 7.8 ? 0.72 : 0.56;
    const targetBx = activeOwner.x + Math.cos(activeOwner.facing) * dribbleOffset;
    const targetBy = activeOwner.y + Math.sin(activeOwner.facing) * dribbleOffset;
    ball.x += (targetBx - ball.x) * Math.min(1, 26 * dt);
    ball.y += (targetBy - ball.y) * Math.min(1, 26 * dt);
    ball.z = 0;
    ball.vx = activeOwner.vx;
    ball.vy = activeOwner.vy;
    ball.vz = 0;

    if (getPlayerRole(activeOwner) === 'GK') {
      match.controlledPlayerIds[activeOwner.slot] = activeOwner.id;
      if (typeof activeOwner.gkHoldTimer !== 'number' || !Number.isFinite(activeOwner.gkHoldTimer)) {
        activeOwner.gkHoldTimer = GK_HOLD_SECONDS;
      }
      activeOwner.gkHoldTimer -= dt;
      if (activeOwner.gkHoldTimer <= 0) {
        activeOwner.gkHoldTimer = 0;
        const attackDir = getAttackDir(match, activeOwner.slot);
        handlePlayerAction(match, activeOwner.slot, {
          type: 'PASS_LOB',
          dirX: attackDir,
          dirY: activeOwner.y > 0 ? -0.3 : 0.3,
          power: 0.6
        });
      }
    }
    return;
  }

  if (ball.spin) {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 2) {
      const perpX = -ball.vy / speed;
      const perpY = ball.vx / speed;
      ball.vx += perpX * ball.spin * dt;
      ball.vy += perpY * ball.spin * dt;
    }
    ball.spin *= Math.exp(-1.35 * dt);
  }

  const prevBx = ball.x;
  const prevBy = ball.y;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz * dt;
    ball.vz -= GRAVITY * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 1.7) {
        ball.vz = -ball.vz * 0.54;
      } else {
        ball.vz = 0;
      }
    }
  }

  // 공중: 공기 저항 / 지면: 잔디 마찰(초반엔 시원하게, 느려지면 묵직하게 정지)
  if (ball.z > 0) {
    const airDamp = Math.exp(-0.34 * dt);
    ball.vx *= airDamp;
    ball.vy *= airDamp;
  } else {
    const spd = Math.hypot(ball.vx, ball.vy);
    if (spd > 0.08) {
      const afterExp = spd * Math.exp(-BALL_GROUND_EXP_DRAG * dt);
      const nextSpd = Math.max(0, afterExp - BALL_GROUND_ROLL_DECEL * dt);
      const ratio = nextSpd / spd;
      ball.vx *= ratio;
      ball.vy *= ratio;
    } else {
      ball.vx = 0;
      ball.vy = 0;
    }
  }

  resolveGoalpostCollisions(match);

  if ((ball.pickupCooldown || 0) <= 0 && ball.z < 2.25) {
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    let hitPlayer = null;
    let hitInfo = null;
    let bestT = Infinity;
    let bestDist = Infinity;

    const segLenSq = (ball.x - prevBx) * (ball.x - prevBx) + (ball.y - prevBy) * (ball.y - prevBy);

    for (let i = 0; i < match.players.length; i++) {
      const p = match.players[i];
      if (p.id === ball.lastKickerId && (ball.lastKickerTimer || 0) > 0) continue;
      if (p.id === ball.lastDeflectPlayerId && (ball.lastDeflectTimer || 0) > 0) continue;

      const isGk = getPlayerRole(p) === 'GK';
      const isStunned = (p.stunTimer || 0) > 0;
      if (isGk && (p.gkCooldown || 0) > 0 && !isStunned) continue;
      if (!isGk && ball.z > 1.85) continue;

      let reach = 0;
      if (isStunned) {
        if (ballSpeed < 4.0) continue;
        reach = BODY_COLLIDE_DIST;
      } else if (isGk) {
        reach = (ball.isShot && ballSpeed > 18) ? GK_REACH_DIVE : GK_REACH_NORMAL;
      } else if (ball.z >= 1.35) {
        reach = AERIAL_BODY_DIST;
      } else {
        const isPassTarget = ball.passTargetId === p.id && (ball.passTargetTimer || 0) > 0;
        reach = isPassTarget ? PASS_RECEIVE_DIST : CONTROL_DIST;
      }

      const info = closestPointOnSegment(p.x, p.y, prevBx, prevBy, ball.x, ball.y);
      if (info.dist > reach) continue;

      // 빠른 공이 한 틱에 두 선수를 지날 때 먼저 부딪힌 선수(t가 작은 쪽) 우선 판정
      const isEarlier = segLenSq > 0.04
        ? (info.t + 0.12 < bestT || (Math.abs(info.t - bestT) <= 0.12 && info.dist < bestDist))
        : (info.dist < bestDist);

      if (isEarlier) {
        bestT = info.t;
        bestDist = info.dist;
        hitPlayer = p;
        hitInfo = info;
      }
    }

    if (hitPlayer) {
      const isGk = getPlayerRole(hitPlayer) === 'GK';
      const isStunned = (hitPlayer.stunTimer || 0) > 0;
      const isFastIncomingShot = isGk && !isStunned && ball.isShot && ball.shotFromSlot !== hitPlayer.slot && ballSpeed > 19.5;

      if (isGk && isStunned) {
        deflectBallOffPlayer(match, hitPlayer, prevBx, prevBy, hitInfo, {
          restitution: 0.45,
          minSpeed: 4.5,
          maxSpeed: 15.0,
          minVz: 1.1,
          scatter: 0.28
        });
      } else if (isFastIncomingShot) {
        const attackDir = getAttackDir(match, hitPlayer.slot);
        const wideSign = ball.y >= hitPlayer.y ? 1 : -1;
        ball.vx = attackDir * (5.5 + Math.random() * 4.5);
        ball.vy = wideSign * (6.2 + Math.random() * 4.5);
        ball.vz = 2.0 + Math.random() * 1.8;
        ball.spin = 0;
        ball.pickupCooldown = 0.18;
        ball.isShot = false;
        ball.shotFromSlot = null;
        clearBallContactMeta(ball);
        hitPlayer.gkCooldown = 0.62;
        hitPlayer.gkReactingShot = false;
        hitPlayer.gkReactTimer = 0;
        match.lastTouchSlot = hitPlayer.slot;
        showTempBanner(match, '슈퍼 세이브!!', 1.1);
        pushEvent(match, 'SAVE', hitPlayer.slot);
      } else if (!isGk) {
        const isPassTarget = ball.passTargetId === hitPlayer.id && (ball.passTargetTimer || 0) > 0;
        const isOpp = match.lastTouchSlot !== null && match.lastTouchSlot !== hitPlayer.slot;
        const faceDot = ballSpeed > 0.2
          ? ((-ball.vx / ballSpeed) * Math.cos(hitPlayer.facing) + (-ball.vy / ballSpeed) * Math.sin(hitPlayer.facing))
          : 1;

        if (isStunned) {
          deflectBallOffPlayer(match, hitPlayer, prevBx, prevBy, hitInfo, {
            restitution: 0.42,
            minSpeed: 4.0,
            maxSpeed: 13.5,
            minVz: 0.9,
            scatter: 0.30
          });
        } else if (ball.isShot && ballSpeed >= 10.5) {
          const isOppBlock = ball.shotFromSlot !== null && ball.shotFromSlot !== hitPlayer.slot;
          deflectBallOffPlayer(match, hitPlayer, prevBx, prevBy, hitInfo, {
            restitution: isOppBlock ? 0.50 : 0.42,
            minSpeed: 5.5,
            maxSpeed: isOppBlock ? 19.0 : 15.5,
            minVz: 1.3 + Math.min(2.2, ballSpeed * 0.06),
            vzKeep: 0.35,
            scatter: 0.26,
            banner: isOppBlock && ballSpeed >= 18.0 ? '수비 블록!!' : null
          });
        } else if (ball.z >= 1.35) {
          deflectBallOffPlayer(match, hitPlayer, prevBx, prevBy, hitInfo, {
            restitution: 0.45,
            minSpeed: 4.5,
            maxSpeed: 14.5,
            minVz: 1.2,
            vzKeep: 0.35,
            scatter: 0.28
          });
        } else if (ballSpeed > 11.5 && faceDot < -0.35) {
          deflectBallOffPlayer(match, hitPlayer, prevBx, prevBy, hitInfo, {
            restitution: 0.36,
            minSpeed: 4.0,
            maxSpeed: 12.0,
            minVz: 0.6,
            scatter: 0.30
          });
        } else if (isPassTarget && ballSpeed > 20.5) {
          deflectBallOffPlayer(match, hitPlayer, prevBx, prevBy, hitInfo, {
            restitution: 0.26,
            minSpeed: 3.8,
            maxSpeed: 9.0,
            minVz: 0.4,
            scatter: 0.14,
            selfCooldown: 0.14
          });
        } else if (!isPassTarget && isOpp && ballSpeed > 15.5) {
          deflectBallOffPlayer(match, hitPlayer, prevBx, prevBy, hitInfo, {
            restitution: 0.40,
            minSpeed: 4.5,
            maxSpeed: 13.5,
            minVz: 0.9,
            scatter: 0.24
          });
        } else if (!isPassTarget && !isOpp && ballSpeed > 16.0) {
          deflectBallOffPlayer(match, hitPlayer, prevBx, prevBy, hitInfo, {
            restitution: 0.38,
            minSpeed: 4.0,
            maxSpeed: 12.5,
            minVz: 0.7,
            scatter: 0.24
          });
        } else {
          // 깔끔한 트래핑 (소유권 획득)
          ball.ownerId = hitPlayer.id;
          ball.vx = 0;
          ball.vy = 0;
          ball.vz = 0;
          ball.spin = 0;
          ball.isShot = false;
          ball.shotFromSlot = null;
          clearBallContactMeta(ball);
          match.lastTouchSlot = hitPlayer.slot;
          match.controlledPlayerIds[hitPlayer.slot] = hitPlayer.id;
        }
      } else {
        // GK 일반 캐치
        ball.ownerId = hitPlayer.id;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.spin = 0;
        if (ball.isShot && ball.shotFromSlot !== hitPlayer.slot) {
          showTempBanner(match, '골키퍼 선방!', 0.9);
          pushEvent(match, 'SAVE', hitPlayer.slot);
        }
        ball.isShot = false;
        ball.shotFromSlot = null;
        clearBallContactMeta(ball);
        match.lastTouchSlot = hitPlayer.slot;
        match.controlledPlayerIds[hitPlayer.slot] = hitPlayer.id;
        hitPlayer.gkHoldTimer = GK_HOLD_SECONDS;
        hitPlayer.stunTimer = 0;
        hitPlayer.gkReactingShot = false;
        hitPlayer.gkReactTimer = 0;
      }
    }
  }

  // 5. 득점 및 세트피스 판정
  const inGoalMouth = Math.abs(ball.y) <= goalHalfW - 0.1 && ball.z <= GOAL_HEIGHT;

  if (ball.x < -halfL - BALL_RADIUS && inGoalMouth) {
    const scoringSlot = match.half === 1 ? 2 : 1;
    const concededSlot = scoringSlot === 1 ? 2 : 1;
    match.score[scoringSlot] += 1;
    match.bannerText = `GOAL!! ${match.teams[scoringSlot].name} 득점!`;
    match.tempBannerTimer = 0;
    match.pauseTimer = 2.5;
    match.goalNetActive = true;
    ball.ownerId = null;
    clearBallContactMeta(ball);
    match.pendingReset = { type: 'KICKOFF', slot: concededSlot };
    pushEvent(match, 'GOAL', scoringSlot);
    return;
  }

  if (ball.x > halfL + BALL_RADIUS && inGoalMouth) {
    const scoringSlot = match.half === 1 ? 1 : 2;
    const concededSlot = scoringSlot === 1 ? 2 : 1;
    match.score[scoringSlot] += 1;
    match.bannerText = `GOAL!! ${match.teams[scoringSlot].name} 득점!`;
    match.tempBannerTimer = 0;
    match.pauseTimer = 2.5;
    match.goalNetActive = true;
    ball.ownerId = null;
    clearBallContactMeta(ball);
    match.pendingReset = { type: 'KICKOFF', slot: concededSlot };
    pushEvent(match, 'GOAL', scoringSlot);
    return;
  }

  if (Math.abs(ball.x) > halfL + BALL_RADIUS) {
    const isLeftGoal = ball.x < 0;
    const defendingSlot = isLeftGoal
      ? (match.half === 1 ? 1 : 2)
      : (match.half === 1 ? 2 : 1);
    const attackingSlot = defendingSlot === 1 ? 2 : 1;

    if (match.lastTouchSlot === defendingSlot) {
      setupSetPiece(match, 'CORNER', attackingSlot, ball.x, ball.y);
    } else {
      setupSetPiece(match, 'GOAL_KICK', defendingSlot, ball.x, ball.y);
    }
    return;
  }

  if (Math.abs(ball.y) > halfW + BALL_RADIUS) {
    const awardedSlot = match.lastTouchSlot === 1 ? 2 : 1;
    setupSetPiece(match, 'THROW_IN', awardedSlot, ball.x, ball.y);
  }
}

module.exports = {
  stepMatch,
  handlePlayerAction,
  resetPositionsForKickoff
};
