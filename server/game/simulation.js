// 서버 권위형 7대7 경기 물리 및 조작 시뮬레이션 모듈 (30Hz 틱 기준)

const GRAVITY = 18.0;          // 중력 가속도 (m/s^2)
const BALL_RADIUS = 0.22;
const PLAYER_RADIUS = 0.55;
const CONTROL_DIST = 1.05;     // 공 소유 판정 거리 (m)

function clamp(val, min, max) {
  return val < min ? min : val > max ? max : val;
}

function getPlayerById(match, id) {
  if (!id) return null;
  for (let i = 0; i < match.players.length; i++) {
    if (match.players[i].id === id) return match.players[i];
  }
  return null;
}

// 득점 또는 킥오프 시 14명 선수와 공을 기본 포메이션 위치로 정렬
function resetPositionsForKickoff(match, kickoffSlot) {
  const halfSign = match.half === 2 ? -1 : 1;

  for (let i = 0; i < match.players.length; i++) {
    const p = match.players[i];
    p.x = p.anchorX * halfSign;
    p.y = p.anchorY * halfSign;
    p.vx = 0;
    p.vy = 0;
    p.tackleCooldown = 0;
    p.stunTimer = 0;
    p.boostTimer = 0;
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

  // 킥오프 팀 공격수를 중앙 원 공 위치로 전진 배치
  const strikerId = kickoffSlot === 1 ? 'H7' : 'A7';
  const striker = getPlayerById(match, strikerId);
  if (striker) {
    striker.x = kickoffSlot === 1 ? -0.8 * halfSign : 0.8 * halfSign;
    striker.y = 0;
    match.controlledPlayerIds[kickoffSlot] = striker.id;
  }
}

// 방향 벡터 기준으로 가장 적합한 패스 대상 동료 탐색
function findBestPassTarget(match, passer, dirX, dirY, isThrough) {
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
    if (dist < 2.2 || dist > 42) continue;

    const dot = (dx / dist) * nx + (dy / dist) * ny;
    if (dot < 0.25) continue; // 전방 75도 이내 동료 우선

    // 스루패스는 조금 더 먼 전방 동료에 가산점 부여
    const distScore = isThrough
      ? -Math.abs(dist - 16) * 0.04
      : -Math.abs(dist - 11) * 0.05;
    const score = dot * 2.4 + distScore;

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
  let bestDist = Infinity;

  for (let i = 0; i < match.players.length; i++) {
    const p = match.players[i];
    if (p.slot !== slot || p.position === 'GK') continue;
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    // 현재 조작 중인 선수와 다른 선수 중 최단 거리 우선
    const penalty = p.id === currentId ? 2.5 : 0;
    if (d + penalty < bestDist) {
      bestDist = d + penalty;
      bestId = p.id;
    }
  }

  match.controlledPlayerIds[slot] = bestId;
}

// 패스 / 슈팅 / 태클 / 개인기 액션 실행
function handlePlayerAction(match, slot, action) {
  if (!match || !action || match.pauseTimer > 0) return;

  const actor = getPlayerById(match, match.controlledPlayerIds[slot]);
  if (!actor || (actor.stunTimer || 0) > 0) return;

  const ball = match.ball;
  const hasBall = ball.ownerId === actor.id;
  const halfL = match.pitch.length * 0.5;
  const halfSign = match.half === 2 ? -1 : 1;
  // 공격 방향 (+1: 오른쪽 골대 공격, -1: 왼쪽 골대 공격)
  const attackDir = (slot === 1 ? 1 : -1) * halfSign;

  const aimX = Math.hypot(action.dirX, action.dirY) > 0.15 ? action.dirX : Math.cos(actor.facing);
  const aimY = Math.hypot(action.dirX, action.dirY) > 0.15 ? action.dirY : Math.sin(actor.facing);
  const aimLen = Math.hypot(aimX, aimY) || 1;
  const dirX = aimX / aimLen;
  const dirY = aimY / aimLen;
  const power = clamp(action.power || 0.5, 0.18, 1.0);

  if (hasBall) {
    // [공격 상황]
    if (action.type === 'SKILL') {
      // Space 개인기: 전방 순간 가속 돌파
      actor.boostTimer = 0.45;
      actor.facing = Math.atan2(dirY, dirX);
      return;
    }

    const isThrough = action.type === 'PASS_THROUGH';
    const isLob = action.type === 'PASS_LOB' || (isThrough && action.q);

    if (action.type === 'PASS_SHORT' || isThrough || action.type === 'PASS_LOB') {
      const target = findBestPassTarget(match, actor, dirX, dirY, isThrough);
      let kickDirX = dirX;
      let kickDirY = dirY;
      let kickSpeed = (action.z ? 18 : 14) + power * 12;

      if (target) {
        const leadDist = isThrough ? 5.5 + power * 4.0 : 1.2;
        const tx = target.x + attackDir * leadDist;
        const ty = target.y + (target.vy || 0) * 0.25;
        const dx = tx - ball.x;
        const dy = ty - ball.y;
        const dist = Math.hypot(dx, dy) || 1;
        kickDirX = dx / dist;
        kickDirY = dy / dist;
        kickSpeed = clamp(dist * 1.15 + (action.z ? 5 : 2), 11, 27);

        // 수신 선수로 조작 커서 자동 전환
        match.controlledPlayerIds[slot] = target.id;
      }

      // Q+S(2대1 패스) 시 패스한 선수가 전방으로 침투하도록 부스트 부여
      if (action.type === 'PASS_SHORT' && action.q) {
        actor.boostTimer = 1.2;
      }

      ball.ownerId = null;
      ball.pickupCooldown = 0.18;
      ball.vx = kickDirX * kickSpeed;
      ball.vy = kickDirY * kickSpeed;
      ball.vz = isLob ? 5.2 + power * 4.2 : 0;
      ball.spin = 0;
      actor.facing = Math.atan2(kickDirY, kickDirX);
      return;
    }

    if (action.type === 'SHOOT') {
      // D 슈팅: 상대 골대 방향 + 상하 방향키 조준 결합
      const targetGoalX = attackDir * halfL;
      const goalHalfW = match.pitch.goalWidth * 0.44;
      const targetGoalY = clamp(dirY * goalHalfW * 1.35, -goalHalfW, goalHalfW);

      const dx = targetGoalX - ball.x;
      const dy = targetGoalY - ball.y;
      const dist = Math.hypot(dx, dy) || 1;

      const shotSpeed = 20 + power * 15; // 20 ~ 35 m/s
      ball.ownerId = null;
      ball.pickupCooldown = 0.2;
      ball.vx = (dx / dist) * shotSpeed;
      ball.vy = (dy / dist) * shotSpeed;
      // 약하게 누르면 땅볼 슛, 길게 누르면 뜨는 강슛
      ball.vz = power > 0.35 ? (power - 0.25) * 5.8 : 0.4;
      // Z+D 감아차기 회전 적용
      ball.spin = action.z ? (targetGoalY >= 0 ? -4.5 : 4.5) : 0;
      actor.facing = Math.atan2(dy, dx);
    }
  } else {
    // [수비 / 무소유 상황]
    if (action.type === 'PASS_SHORT') {
      // S 키: 공에 가장 가까운 선수로 커서 변경
      switchControlledPlayer(match, slot);
      return;
    }

    if (action.type === 'SHOOT' || action.type === 'PASS_LOB') {
      // D(스탠딩 태클) 또는 A(슬라이딩 태클)
      if ((actor.tackleCooldown || 0) > 0) return;

      const isSlide = action.type === 'PASS_LOB';
      const reach = isSlide ? 1.85 : 1.35;
      const lungeSpeed = isSlide ? 11.5 : 8.5;

      actor.tackleCooldown = isSlide ? 1.1 : 0.65;
      actor.vx = dirX * lungeSpeed;
      actor.vy = dirY * lungeSpeed;
      actor.facing = Math.atan2(dirY, dirX);

      const distToBall = Math.hypot(ball.x - actor.x, ball.y - actor.y);
      if (distToBall <= reach && ball.z < 1.2) {
        const prevOwner = getPlayerById(match, ball.ownerId);
        if (prevOwner && prevOwner.slot !== slot) {
          prevOwner.stunTimer = isSlide ? 0.65 : 0.4;
        }
        ball.ownerId = actor.id;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.spin = 0;
      }
    }
  }
}

// 매 틱(dt초) 전체 선수 및 공 물리 업데이트
function stepMatch(match, room, dt) {
  if (!match || !room || room.status !== 'STARTED') return;

  const pitch = match.pitch;
  const halfL = pitch.length * 0.5;
  const halfW = pitch.width * 0.5;

  // 1. 득점/아웃 후 짧은 정지 연출 타이머 처리
  if (match.pauseTimer > 0) {
    match.pauseTimer -= dt;
    if (match.pauseTimer <= 0) {
      match.pauseTimer = 0;
      match.bannerText = null;
      if (match.pendingReset) {
        const resetInfo = match.pendingReset;
        match.pendingReset = null;
        if (resetInfo.type === 'KICKOFF') {
          resetPositionsForKickoff(match, resetInfo.slot);
        } else if (resetInfo.type === 'RESTART') {
          match.ball.x = resetInfo.x;
          match.ball.y = resetInfo.y;
          match.ball.z = 0;
          match.ball.vx = 0;
          match.ball.vy = 0;
          match.ball.vz = 0;
          match.ball.spin = 0;
          match.ball.ownerId = null;
          match.ball.pickupCooldown = 0.1;
        }
      }
    }
    return;
  }

  // 2. 경기 시간 및 전·후반 진행 (전반 3분 + 후반 3분)
  match.clockSeconds += dt;
  if (match.half === 1 && match.clockSeconds >= match.halfDurationSeconds) {
    match.half = 2;
    room.matchPhase = 'SECOND_HALF';
    match.bannerText = '후반전 시작! 진영이 교대됩니다.';
    match.pauseTimer = 2.0;
    match.pendingReset = { type: 'KICKOFF', slot: 2 };
    return;
  } else if (match.half === 2 && match.clockSeconds >= match.halfDurationSeconds * 2) {
    match.clockSeconds = match.halfDurationSeconds * 2;
    room.matchPhase = 'FINISHED';
    match.bannerText = `경기 종료! 최종 스코어 ${match.score[1]} : ${match.score[2]}`;
    match.pauseTimer = 999999;
    return;
  }

  const ball = match.ball;
  if (ball.pickupCooldown > 0) {
    ball.pickupCooldown = Math.max(0, ball.pickupCooldown - dt);
  }

  const inputs = room.inputs || {};
  const halfSign = match.half === 2 ? -1 : 1;

  // 3. 14명 선수 이동 업데이트
  for (let i = 0; i < match.players.length; i++) {
    const p = match.players[i];
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
    if (p.boostTimer > 0) p.boostTimer = Math.max(0, p.boostTimer - dt);

    const isControlled = match.controlledPlayerIds[p.slot] === p.id;
    const slotInput = inputs[p.slot] || { moveX: 0, moveY: 0, sprint: false, jockey: false };

    let desiredVx = 0;
    let desiredVy = 0;

    if ((p.stunTimer || 0) > 0) {
      desiredVx = 0;
      desiredVy = 0;
    } else if (isControlled) {
      // 직접 조작 선수 이동
      const moveLen = Math.hypot(slotInput.moveX, slotInput.moveY);
      if (moveLen > 0.05) {
        const canSprint = slotInput.sprint && p.stamina > 5;
        let maxSpeed = 6.6;
        if (canSprint) {
          maxSpeed = 8.9;
          p.stamina = Math.max(0, p.stamina - 14 * dt);
        } else {
          p.stamina = Math.min(100, p.stamina + 8 * dt);
        }

        if ((p.boostTimer || 0) > 0) {
          maxSpeed *= 1.18;
        }
        if (slotInput.jockey) {
          maxSpeed *= 0.72;
        }
        if (ball.ownerId === p.id) {
          maxSpeed *= 0.93; // 드리블 시 소폭 감속
        }

        desiredVx = (slotInput.moveX / moveLen) * maxSpeed;
        desiredVy = (slotInput.moveY / moveLen) * maxSpeed;
        p.facing = Math.atan2(desiredVy, desiredVx);
      } else {
        p.stamina = Math.min(100, p.stamina + 11 * dt);
      }
    } else if (p.position === 'GK') {
      // 골키퍼 기본 골문 선상 위치 추적
      const goalX = (p.slot === 1 ? -halfL + 2.2 : halfL - 2.2) * halfSign;
      const goalY = clamp(ball.y * 0.55, -match.pitch.goalWidth * 0.42, match.pitch.goalWidth * 0.42);
      const dx = goalX - p.x;
      const dy = goalY - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.25) {
        const spd = Math.min(5.6, dist * 4.0);
        desiredVx = (dx / dist) * spd;
        desiredVy = (dy / dist) * spd;
      }
      p.facing = Math.atan2(ball.y - p.y, ball.x - p.x);
      p.stamina = Math.min(100, p.stamina + 10 * dt);
    } else {
      // 비조작 필드 선수: 공 위치에 맞춰 포메이션 대형 유동적 이동
      const attackDir = (p.slot === 1 ? 1 : -1) * halfSign;
      const ballShiftX = clamp(ball.x * 0.32, -11, 11);
      const ballShiftY = clamp(ball.y * 0.25, -6, 6);
      const boostForward = (p.boostTimer || 0) > 0 ? attackDir * 7.5 : 0;

      const targetX = clamp(p.anchorX * halfSign + ballShiftX + boostForward, -halfL + 3, halfL - 3);
      const targetY = clamp(p.anchorY * halfSign + ballShiftY, -halfW + 2.5, halfW - 2.5);

      const dx = targetX - p.x;
      const dy = targetY - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.6) {
        const spd = (p.boostTimer || 0) > 0 ? 7.6 : Math.min(5.4, dist * 2.2);
        desiredVx = (dx / dist) * spd;
        desiredVy = (dy / dist) * spd;
        p.facing = Math.atan2(desiredVy, desiredVx);
      } else {
        p.facing = Math.atan2(ball.y - p.y, ball.x - p.x);
      }
      p.stamina = Math.min(100, p.stamina + 10 * dt);
    }

    // 가감속 관성 적용 (태클 돌진 중이 아닐 때 부드럽게 속도 수렴)
    const accel = (p.tackleCooldown || 0) > 0.45 ? 3.5 : 14.0;
    const blend = 1 - Math.exp(-accel * dt);
    p.vx += (desiredVx - p.vx) * blend;
    p.vy += (desiredVy - p.vy) * blend;

    p.x = clamp(p.x + p.vx * dt, -halfL - 1.5, halfL + 1.5);
    p.y = clamp(p.y + p.vy * dt, -halfW - 1.5, halfW + 1.5);
  }

  // 4. 공 물리 및 소유권 처리
  const owner = getPlayerById(match, ball.ownerId);
  if (owner) {
    // 드리블 중: 선수 전방 발밑 위치 유지
    const dribbleOffset = 0.58;
    ball.x = owner.x + Math.cos(owner.facing) * dribbleOffset;
    ball.y = owner.y + Math.sin(owner.facing) * dribbleOffset;
    ball.z = 0;
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.vz = 0;
  } else {
    // 자유 공 이동: 마그누스(감아차기) 회전 + 지면/공기 마찰
    if (ball.spin) {
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 2) {
        const perpX = -ball.vy / speed;
        const perpY = ball.vx / speed;
        ball.vx += perpX * ball.spin * dt;
        ball.vy += perpY * ball.spin * dt;
      }
      ball.spin *= Math.exp(-1.4 * dt);
    }

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.z > 0 || ball.vz !== 0) {
      ball.z += ball.vz * dt;
      ball.vz -= GRAVITY * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        if (Math.abs(ball.vz) > 1.8) {
          ball.vz = -ball.vz * 0.52; // 지면 바운드
        } else {
          ball.vz = 0;
        }
      }
    }

    // 지면 구름 마찰 감속
    const friction = ball.z > 0 ? 0.35 : 1.55;
    const damp = Math.exp(-friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    if (Math.hypot(ball.vx, ball.vy) < 0.08) {
      ball.vx = 0;
      ball.vy = 0;
    }

    // 자유 공 트래핑 / 골키퍼 선방 판정
    if ((ball.pickupCooldown || 0) <= 0 && ball.z < 1.35) {
      let closestPlayer = null;
      let closestDist = CONTROL_DIST;

      for (let i = 0; i < match.players.length; i++) {
        const p = match.players[i];
        if ((p.stunTimer || 0) > 0) continue;
        const reach = p.position === 'GK' ? 1.35 : CONTROL_DIST;
        const d = Math.hypot(p.x - ball.x, p.y - ball.y);
        if (d <= reach && d < closestDist) {
          closestDist = d;
          closestPlayer = p;
        }
      }

      if (closestPlayer) {
        ball.ownerId = closestPlayer.id;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.spin = 0;
        // 공을 잡은 팀의 조작 커서를 해당 선수로 자동 전환 (GK 제외)
        if (closestPlayer.position !== 'GK') {
          match.controlledPlayerIds[closestPlayer.slot] = closestPlayer.id;
        }
      }
    }
  }

  // 5. 득점 및 경기장 경계 이탈 판정
  const goalHalfW = pitch.goalWidth * 0.5;
  const inGoalMouth = Math.abs(ball.y) <= goalHalfW && ball.z <= 2.2;

  if (ball.x < -halfL - BALL_RADIUS && inGoalMouth) {
    // 왼쪽 골대 득점 -> 오른쪽 진영 팀 득점
    const scoringSlot = match.half === 1 ? 2 : 1;
    const concededSlot = scoringSlot === 1 ? 2 : 1;
    match.score[scoringSlot] += 1;
    match.bannerText = `GOAL!! ${match.teams[scoringSlot].name} 득점!`;
    match.pauseTimer = 2.4;
    match.pendingReset = { type: 'KICKOFF', slot: concededSlot };
    return;
  }

  if (ball.x > halfL + BALL_RADIUS && inGoalMouth) {
    // 오른쪽 골대 득점 -> 왼쪽 진영 팀 득점
    const scoringSlot = match.half === 1 ? 1 : 2;
    const concededSlot = scoringSlot === 1 ? 2 : 1;
    match.score[scoringSlot] += 1;
    match.bannerText = `GOAL!! ${match.teams[scoringSlot].name} 득점!`;
    match.pauseTimer = 2.4;
    match.pendingReset = { type: 'KICKOFF', slot: concededSlot };
    return;
  }

  // 터치라인(상하) 또는 골라인(좌우, 골대 밖) 아웃 시 인플레이 재개
  if (Math.abs(ball.y) > halfW + 0.4 || Math.abs(ball.x) > halfL + 0.4) {
    const safeX = clamp(ball.x, -halfL + 2.2, halfL - 2.2);
    const safeY = clamp(ball.y, -halfW + 1.5, halfW - 1.5);
    match.bannerText = 'OUT OF PLAY · 경기 재개';
    match.pauseTimer = 1.0;
    match.pendingReset = { type: 'RESTART', x: safeX, y: safeY };
  }
}

module.exports = {
  stepMatch,
  handlePlayerAction,
  resetPositionsForKickoff
};
