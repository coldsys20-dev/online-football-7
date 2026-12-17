const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const matchManager = require('./server/game/matchManager');
const simulation = require('./server/game/simulation');

const app = express();
const server = http.createServer(app);

// Render 등 리버스 프록시 환경에서 HTTPS 프로토콜을 정확히 인식하도록 설정
app.set('trust proxy', 1);

const io = new Server(server, {
  transports: ['websocket', 'polling'],
  pingInterval: 10000,
  pingTimeout: 10000
});

const PORT = process.env.PORT || 3000;

const ROOM_ID_LENGTH = 5;
const ROOM_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECONNECT_GRACE_MS = 30000;
const EMPTY_ROOM_TTL_MS = 5 * 60 * 1000;
const MAX_ROOM_AGE_MS = 60 * 60 * 1000;
const TICK_RATE_HZ = 30;
const AVAILABLE_TEAMS = matchManager.getTeamList();

const rooms = new Map();

app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    activeRooms: rooms.size,
    uptime: Math.floor(process.uptime())
  });
});

app.get('/room/:roomId', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function createDefaultInputs() {
  return {
    1: { moveX: 0, moveY: 0, sprint: false, qMod: false, zMod: false, jockey: false },
    2: { moveX: 0, moveY: 0, sprint: false, qMod: false, zMod: false, jockey: false }
  };
}

function createDefaultRematchVotes() {
  return { 1: false, 2: false };
}

function createDefaultSelectedTeams() {
  return {
    1: matchManager.DEFAULT_SELECTED_TEAMS?.[1] || 'KOR',
    2: matchManager.DEFAULT_SELECTED_TEAMS?.[2] || 'FRA'
  };
}

function generateUniqueRoomId() {
  let roomId = '';
  do {
    let result = '';
    const bytes = crypto.randomBytes(ROOM_ID_LENGTH);
    for (let i = 0; i < ROOM_ID_LENGTH; i++) {
      result += ROOM_ID_CHARS[bytes[i] % ROOM_ID_CHARS.length];
    }
    roomId = result;
  } while (rooms.has(roomId));
  return roomId;
}

function normalizeRoomId(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return '';
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\/room\/([A-Za-z0-9]+)/i);
  const extracted = match ? match[1] : trimmed;
  return extracted.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function beginFreshMatch(room) {
  if (!room.selectedTeams) room.selectedTeams = createDefaultSelectedTeams();
  room.status = 'STARTED';
  room.matchPhase = 'FIRST_HALF';
  room.inputs = createDefaultInputs();
  room.rematchVotes = createDefaultRematchVotes();
  room.match = matchManager.createInitialMatch(room.roomId, room.selectedTeams);
  simulation.resetPositionsForKickoff(room.match, 1);
  room.lastActivityAt = Date.now();
}

function serializeRoom(room) {
  const serializePlayer = (player) => {
    if (!player) return null;
    return {
      slot: player.slot,
      connected: player.connected,
      ready: player.ready,
      reconnecting: !player.connected && player.disconnectedAt !== null
    };
  };

  return {
    roomId: room.roomId,
    status: room.status,
    matchPhase: room.matchPhase,
    selectedTeams: room.selectedTeams || createDefaultSelectedTeams(),
    rematchVotes: room.rematchVotes || createDefaultRematchVotes(),
    players: {
      1: serializePlayer(room.players[1]),
      2: serializePlayer(room.players[2])
    },
    match: room.match || null
  };
}

function serializeMatchSnapshot(room) {
  const m = room.match;
  const s1 = m.stats?.[1] || { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 };
  const s2 = m.stats?.[2] || { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 };

  return {
    matchPhase: room.matchPhase,
    half: m.half,
    clockSeconds: Number(m.clockSeconds.toFixed(2)),
    score: m.score,
    controlledPlayerIds: m.controlledPlayerIds,
    bannerText: m.bannerText || null,
    rematchVotes: room.rematchVotes || createDefaultRematchVotes(),
    setPiece: m.setPiece
      ? {
          type: m.setPiece.type,
          slot: m.setPiece.slot,
          timer: Number(Math.max(0, m.setPiece.timer).toFixed(1))
        }
      : null,
    stats: {
      1: {
        shots: s1.shots,
        onTarget: s1.onTarget,
        passes: s1.passes,
        tackles: s1.tackles,
        possessionSec: Number(s1.possessionSec.toFixed(1))
      },
      2: {
        shots: s2.shots,
        onTarget: s2.onTarget,
        passes: s2.passes,
        tackles: s2.tackles,
        possessionSec: Number(s2.possessionSec.toFixed(1))
      }
    },
    recentEvents: Array.isArray(m.recentEvents) ? m.recentEvents.slice(-6) : [],
    ball: {
      x: Number(m.ball.x.toFixed(2)),
      y: Number(m.ball.y.toFixed(2)),
      z: Number(m.ball.z.toFixed(2)),
      vx: Number(m.ball.vx.toFixed(2)),
      vy: Number(m.ball.vy.toFixed(2)),
      ownerId: m.ball.ownerId
    },
    players: m.players.map((p) => ({
      id: p.id,
      slot: p.slot,
      position: p.position,
      number: p.number,
      label: p.label,
      x: Number(p.x.toFixed(2)),
      y: Number(p.y.toFixed(2)),
      facing: Number(p.facing.toFixed(2)),
      stamina: Math.round(p.stamina)
    }))
  };
}

function removeSocketFromPreviousRooms(socket, currentRoomId) {
  const defaults = createDefaultSelectedTeams();
  for (const [roomId, room] of rooms.entries()) {
    if (roomId === currentRoomId) continue;
    for (const slot of [1, 2]) {
      const p = room.players[slot];
      if (p && p.socketId === socket.id) {
        if (p.reconnectTimer) clearTimeout(p.reconnectTimer);
        room.players[slot] = null;
        if (room.selectedTeams) room.selectedTeams[slot] = defaults[slot];
        if (room.rematchVotes) room.rematchVotes[slot] = false;
        socket.leave(roomId);
        const otherSlot = slot === 1 ? 2 : 1;
        if (room.players[otherSlot]) {
          if (room.status === 'WAITING') {
            room.players[otherSlot].ready = false;
          }
          io.to(roomId).emit('room_updated', serializeRoom(room));
          io.to(roomId).emit('opponent_left', { slot });
        } else {
          rooms.delete(roomId);
        }
      }
    }
  }
}

io.on('connection', (socket) => {
  // 1. 새로운 경기방 생성
  socket.on('create_room', ({ playerToken }) => {
    if (!playerToken || typeof playerToken !== 'string') {
      socket.emit('room_error', {
        code: 'INVALID_TOKEN',
        message: '플레이어 식별 정보를 확인할 수 없습니다. 페이지를 새로고침해 주세요.'
      });
      return;
    }

    removeSocketFromPreviousRooms(socket, null);

    const roomId = generateUniqueRoomId();
    const now = Date.now();
    const room = {
      roomId,
      createdAt: now,
      lastActivityAt: now,
      status: 'WAITING',
      matchPhase: null,
      match: null,
      selectedTeams: createDefaultSelectedTeams(),
      inputs: createDefaultInputs(),
      rematchVotes: createDefaultRematchVotes(),
      players: {
        1: {
          slot: 1,
          token: playerToken,
          socketId: socket.id,
          connected: true,
          ready: false,
          disconnectedAt: null,
          reconnectTimer: null
        },
        2: null
      }
    };

    rooms.set(roomId, room);
    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.slot = 1;

    socket.emit('room_joined', {
      mySlot: 1,
      room: serializeRoom(room),
      availableTeams: AVAILABLE_TEAMS
    });
  });

  // 2. 초대 링크 또는 방 번호로 입장
  socket.on('join_room', ({ roomId: rawRoomId, playerToken }) => {
    const roomId = normalizeRoomId(rawRoomId);

    if (!roomId) {
      socket.emit('room_error', {
        code: 'INVALID_ROOM_ID',
        message: '올바른 경기방 번호를 입력해 주세요.'
      });
      return;
    }

    if (!playerToken || typeof playerToken !== 'string') {
      socket.emit('room_error', {
        code: 'INVALID_TOKEN',
        message: '플레이어 식별 정보를 확인할 수 없습니다. 페이지를 새로고침해 주세요.'
      });
      return;
    }

    const room = rooms.get(roomId);
    if (!room) {
      socket.emit('room_error', {
        code: 'ROOM_NOT_FOUND',
        message: '존재하지 않거나 만료된 경기방입니다.'
      });
      return;
    }

    removeSocketFromPreviousRooms(socket, roomId);
    room.lastActivityAt = Date.now();

    // Case A: 동일 토큰 재접속 / 중복 탭
    for (const slot of [1, 2]) {
      const existing = room.players[slot];
      if (existing && existing.token === playerToken) {
        if (existing.reconnectTimer) {
          clearTimeout(existing.reconnectTimer);
          existing.reconnectTimer = null;
        }

        if (existing.socketId && existing.socketId !== socket.id) {
          const oldSocket = io.sockets.sockets.get(existing.socketId);
          if (oldSocket) {
            oldSocket.data.superseded = true;
            oldSocket.leave(roomId);
            oldSocket.emit('session_replaced', {
              message: '다른 브라우저 탭에서 동일한 세션으로 접속하여 현재 탭의 연결이 종료되었습니다.'
            });
          }
        }

        const wasDisconnected = !existing.connected;
        existing.socketId = socket.id;
        existing.connected = true;
        existing.disconnectedAt = null;

        socket.join(roomId);
        socket.data.roomId = roomId;
        socket.data.slot = slot;

        socket.emit('room_joined', {
          mySlot: slot,
          room: serializeRoom(room),
          availableTeams: AVAILABLE_TEAMS,
          reconnected: wasDisconnected
        });

        io.to(roomId).emit('room_updated', serializeRoom(room));
        if (wasDisconnected) {
          socket.to(roomId).emit('opponent_reconnected', { slot });
        }
        return;
      }
    }

    // Case B: 신규 입장
    let assignedSlot = null;
    if (room.players[1] === null) assignedSlot = 1;
    else if (room.players[2] === null) assignedSlot = 2;

    if (assignedSlot === null) {
      socket.emit('room_error', {
        code: 'ROOM_FULL',
        message: '이미 인원이 가득 찬 경기방입니다. (최대 2명)'
      });
      return;
    }

    room.players[assignedSlot] = {
      slot: assignedSlot,
      token: playerToken,
      socketId: socket.id,
      connected: true,
      ready: false,
      disconnectedAt: null,
      reconnectTimer: null
    };

    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.slot = assignedSlot;

    socket.emit('room_joined', {
      mySlot: assignedSlot,
      room: serializeRoom(room),
      availableTeams: AVAILABLE_TEAMS,
      reconnected: false
    });

    io.to(roomId).emit('room_updated', serializeRoom(room));
    socket.to(roomId).emit('opponent_joined', { slot: assignedSlot });
  });

  // 2-1. 국가대표 팀 선택 (대기실 전용)
  socket.on('select_team', ({ roomId: rawRoomId, playerToken, teamCode }) => {
    const roomId = normalizeRoomId(rawRoomId);
    const room = rooms.get(roomId);
    if (!room || room.status !== 'WAITING') return;

    const slot = socket.data.slot;
    const player = room.players[slot];
    if (!player || player.token !== playerToken || !player.connected) return;

    const team = matchManager.getTeamByCode(teamCode);
    if (!team) {
      socket.emit('room_error', {
        code: 'INVALID_TEAM',
        message: '선택할 수 없는 국가입니다.'
      });
      return;
    }

    if (!room.selectedTeams) room.selectedTeams = createDefaultSelectedTeams();
    if (room.selectedTeams[slot] === team.code) return;

    room.selectedTeams[slot] = team.code;
    player.ready = false;
    room.lastActivityAt = Date.now();

    io.to(roomId).emit('room_updated', serializeRoom(room));
  });

  // 3. 준비 완료 토글
  socket.on('toggle_ready', ({ roomId: rawRoomId, playerToken }) => {
    const roomId = normalizeRoomId(rawRoomId);
    const room = rooms.get(roomId);
    if (!room || room.status !== 'WAITING') return;

    const slot = socket.data.slot;
    const player = room.players[slot];
    if (!player || player.token !== playerToken || !player.connected) return;

    player.ready = !player.ready;
    room.lastActivityAt = Date.now();

    io.to(roomId).emit('room_updated', serializeRoom(room));
  });

  // 4. 양쪽 준비 완료 시 경기 시작
  socket.on('start_match', ({ roomId: rawRoomId, playerToken }) => {
    const roomId = normalizeRoomId(rawRoomId);
    const room = rooms.get(roomId);
    if (!room || room.status !== 'WAITING') return;

    const slot = socket.data.slot;
    const requester = room.players[slot];
    if (!requester || requester.token !== playerToken) return;

    const p1 = room.players[1];
    const p2 = room.players[2];
    const canStart = p1 && p2 && p1.connected && p2.connected && p1.ready && p2.ready;

    if (!canStart) {
      socket.emit('room_error', {
        code: 'NOT_READY',
        message: '두 플레이어 모두 접속 및 준비 완료 상태여야 경기를 시작할 수 있습니다.'
      });
      return;
    }

    beginFreshMatch(room);

    const serialized = serializeRoom(room);
    io.to(roomId).emit('room_updated', serialized);
    io.to(roomId).emit('match_started', {
      roomId,
      startedAt: Date.now(),
      room: serialized
    });
  });

  // 4-1. 실시간 이동/조작 입력
  socket.on('player_input', (payload) => {
    if (!payload) return;
    const roomId = socket.data.roomId;
    const slot = socket.data.slot;
    if (!roomId || (slot !== 1 && slot !== 2)) return;

    const room = rooms.get(roomId);
    if (!room || room.status !== 'STARTED' || !room.inputs) return;

    const mx = Number(payload.moveX) || 0;
    const my = Number(payload.moveY) || 0;
    room.inputs[slot].moveX = Math.max(-1, Math.min(1, mx));
    room.inputs[slot].moveY = Math.max(-1, Math.min(1, my));
    room.inputs[slot].sprint = Boolean(payload.sprint);
    room.inputs[slot].qMod = Boolean(payload.qMod);
    room.inputs[slot].zMod = Boolean(payload.zMod);
    room.inputs[slot].jockey = Boolean(payload.jockey);
    room.lastActivityAt = Date.now();
  });

  // 4-2. 패스·슈팅·태클·커서변경 액션
  socket.on('player_action', (action) => {
    if (!action) return;
    const roomId = socket.data.roomId;
    const slot = socket.data.slot;
    if (!roomId || (slot !== 1 && slot !== 2)) return;

    const room = rooms.get(roomId);
    if (!room || room.status !== 'STARTED' || !room.match) return;

    room.lastActivityAt = Date.now();
    simulation.handlePlayerAction(room.match, slot, action);
  });

  // 4-3. 경기 종료 후 바로 재경기 투표
  socket.on('request_rematch', ({ roomId: rawRoomId, playerToken }) => {
    const roomId = normalizeRoomId(rawRoomId);
    const room = rooms.get(roomId);
    if (!room || room.status !== 'STARTED' || room.matchPhase !== 'FINISHED') return;

    const slot = socket.data.slot;
    const requester = room.players[slot];
    if (!requester || requester.token !== playerToken || !requester.connected) return;

    const p1 = room.players[1];
    const p2 = room.players[2];
    if (!p1 || !p2 || !p1.connected || !p2.connected) {
      socket.emit('room_error', {
        code: 'OPPONENT_OFFLINE',
        message: '상대방이 접속 중일 때만 바로 재경기를 시작할 수 있습니다.'
      });
      return;
    }

    if (!room.rematchVotes) room.rematchVotes = createDefaultRematchVotes();
    room.rematchVotes[slot] = true;
    room.lastActivityAt = Date.now();

    if (room.rematchVotes[1] && room.rematchVotes[2]) {
      beginFreshMatch(room);
      const serialized = serializeRoom(room);
      io.to(roomId).emit('room_updated', serialized);
      io.to(roomId).emit('match_started', {
        roomId,
        startedAt: Date.now(),
        rematch: true,
        room: serialized
      });
    } else {
      io.to(roomId).emit('rematch_updated', {
        rematchVotes: room.rematchVotes,
        requestedBy: slot
      });
    }
  });

  // 5. 대기실 복귀 (선택했던 국가는 유지)
  socket.on('return_to_lobby', ({ roomId: rawRoomId, playerToken }) => {
    const roomId = normalizeRoomId(rawRoomId);
    const room = rooms.get(roomId);
    if (!room) return;

    const slot = socket.data.slot;
    const requester = room.players[slot];
    if (!requester || requester.token !== playerToken) return;

    room.status = 'WAITING';
    room.matchPhase = null;
    room.match = null;
    room.inputs = createDefaultInputs();
    room.rematchVotes = createDefaultRematchVotes();
    if (room.players[1]) room.players[1].ready = false;
    if (room.players[2]) room.players[2].ready = false;
    room.lastActivityAt = Date.now();

    io.to(roomId).emit('returned_to_lobby', serializeRoom(room));
    io.to(roomId).emit('room_updated', serializeRoom(room));
  });

  // 6. 명시적 방 나가기
  socket.on('leave_room', ({ roomId: rawRoomId, playerToken }) => {
    const roomId = normalizeRoomId(rawRoomId);
    const room = rooms.get(roomId);
    if (!room) return;

    const slot = socket.data.slot;
    const player = room.players[slot];
    if (!player || player.token !== playerToken) return;

    if (player.reconnectTimer) clearTimeout(player.reconnectTimer);
    room.players[slot] = null;
    if (room.selectedTeams) room.selectedTeams[slot] = createDefaultSelectedTeams()[slot];
    if (room.inputs && room.inputs[slot]) {
      room.inputs[slot] = { moveX: 0, moveY: 0, sprint: false, qMod: false, zMod: false, jockey: false };
    }
    if (room.rematchVotes) room.rematchVotes[slot] = false;
    socket.leave(roomId);
    socket.data.roomId = null;
    socket.data.slot = null;

    const otherSlot = slot === 1 ? 2 : 1;
    if (room.players[otherSlot]) {
      room.players[otherSlot].ready = false;
      room.status = 'WAITING';
      room.matchPhase = null;
      room.match = null;
      room.rematchVotes = createDefaultRematchVotes();
      room.lastActivityAt = Date.now();
      io.to(roomId).emit('room_updated', serializeRoom(room));
      io.to(roomId).emit('opponent_left', { slot });
    } else {
      rooms.delete(roomId);
    }
  });

  // 7. 연결 끊김 / 새로고침 유예 처리
  socket.on('disconnect', () => {
    if (socket.data.superseded) return;

    const roomId = socket.data.roomId;
    const slot = socket.data.slot;
    if (!roomId || !slot) return;

    const room = rooms.get(roomId);
    if (!room) return;

    const player = room.players[slot];
    if (!player || player.socketId !== socket.id) return;

    player.connected = false;
    player.disconnectedAt = Date.now();
    room.lastActivityAt = Date.now();

    if (room.inputs && room.inputs[slot]) {
      room.inputs[slot] = { moveX: 0, moveY: 0, sprint: false, qMod: false, zMod: false, jockey: false };
    }
    if (room.rematchVotes) room.rematchVotes[slot] = false;

    if (room.status === 'WAITING') {
      player.ready = false;
      const otherSlot = slot === 1 ? 2 : 1;
      if (room.players[otherSlot]) room.players[otherSlot].ready = false;
    }

    io.to(roomId).emit('room_updated', serializeRoom(room));
    io.to(roomId).emit('opponent_disconnected', {
      slot,
      graceSeconds: RECONNECT_GRACE_MS / 1000
    });

    player.reconnectTimer = setTimeout(() => {
      const currentRoom = rooms.get(roomId);
      if (!currentRoom) return;
      const targetPlayer = currentRoom.players[slot];
      if (targetPlayer && !targetPlayer.connected) {
        currentRoom.players[slot] = null;
        if (currentRoom.selectedTeams) currentRoom.selectedTeams[slot] = createDefaultSelectedTeams()[slot];
        if (!currentRoom.players[1] && !currentRoom.players[2]) {
          rooms.delete(roomId);
        } else {
          io.to(roomId).emit('room_updated', serializeRoom(currentRoom));
          io.to(roomId).emit('opponent_left', { slot });
        }
      }
    }, RECONNECT_GRACE_MS);
  });
});

// 30Hz 실시간 경기 시뮬레이션 및 스냅샷 브로드캐스트
let lastSimTime = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min((now - lastSimTime) / 1000, 0.05);
  lastSimTime = now;

  for (const [roomId, room] of rooms.entries()) {
    if (room.status === 'STARTED' && room.match) {
      simulation.stepMatch(room.match, room, dt);
      io.to(roomId).emit('match_state', serializeMatchSnapshot(room));
    }
  }
}, Math.round(1000 / TICK_RATE_HZ));

// 빈 방 및 만료 방 정리
setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms.entries()) {
    const p1Connected = room.players[1]?.connected ?? false;
    const p2Connected = room.players[2]?.connected ?? false;
    if (
      (!p1Connected && !p2Connected && now - room.lastActivityAt > EMPTY_ROOM_TTL_MS) ||
      now - room.createdAt > MAX_ROOM_AGE_MS
    ) {
      if (room.players[1]?.reconnectTimer) clearTimeout(room.players[1].reconnectTimer);
      if (room.players[2]?.reconnectTimer) clearTimeout(room.players[2].reconnectTimer);
      rooms.delete(roomId);
    }
  }
}, 60000);

server.listen(PORT, () => {
  console.log(`ONLINE FOOTBALL 7 server running on port ${PORT}`);
});
