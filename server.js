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
  // 크롬북 학교/공용 와이파이 환경에서도 안정적으로 연결되도록 websocket + polling 모두 허용
  transports: ['websocket', 'polling'],
  pingInterval: 10000,
  pingTimeout: 10000
});

const PORT = process.env.PORT || 3000;

// 방 설정 상수
const ROOM_ID_LENGTH = 5;
const ROOM_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 혼동하기 쉬운 0, O, 1, I 제외
const RECONNECT_GRACE_MS = 30000; // 새로고침/일시적 네트워크 끊김 재접속 유예 시간 (30초)
const EMPTY_ROOM_TTL_MS = 5 * 60 * 1000; // 전원 이탈 후 방 만료 시간 (5분)
const MAX_ROOM_AGE_MS = 60 * 60 * 1000; // 최대 방 유지 시간 (60분)
const TICK_RATE_HZ = 30; // 서버 물리 연산 주기 (초당 30회)

// 메모리 기반 경기방 저장소 (Map<roomId, RoomState>)
const rooms = new Map();

app.use(express.static(path.join(__dirname, 'public')));

// 서버 상태 및 절전 해제 확인용 헬스 체크 엔드포인트
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    activeRooms: rooms.size,
    uptime: Math.floor(process.uptime())
  });
});

// 초대 링크(/room/A82K9)로 직접 접속하거나 새로고침해도 웹 앱을 반환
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

// 중복되지 않는 고유 방 ID 생성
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

// 방 ID 정규화 (전체 URL 붙여넣기 또는 소문자 입력 대응)
function normalizeRoomId(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return '';
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\/room\/([A-Za-z0-9]+)/i);
  const extracted = match ? match[1] : trimmed;
  return extracted.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// 새 경기 시작 공통 로직 (첫 시작 / 바로 재경기 겸용)
function beginFreshMatch(room) {
  room.status = 'STARTED';
  room.matchPhase = 'FIRST_HALF';
  room.inputs = createDefaultInputs();
  room.rematchVotes = createDefaultRematchVotes();
  room.match = matchManager.createInitialMatch(room.roomId);
  simulation.resetPositionsForKickoff(room.match, 1);
  room.lastActivityAt = Date.now();
}

// 클라이언트 전송용 안전 데이터 직렬화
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
    rematchVotes: room.rematchVotes || createDefaultRematchVotes(),
    players: {
      1: serializePlayer(room.players[1]),
      2: serializePlayer(room.players[2])
    },
    match: room.match || null
  };
}

// 실시간 30Hz 동기화용 경량 스냅샷 생성 (통계·세트피스·효과음 이벤트 포함)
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

// 기존 다른 방에 참여 중이었다면 정리
function removeSocketFromPreviousRooms(socket, currentRoomId) {
  for (const [roomId, room] of rooms.entries()) {
    if (roomId === currentRoomId) continue;
    for (const slot of [1, 2]) {
      const p = room.players[slot];
      if (p && p.socketId === socket.id) {
        if (p.reconnectTimer) clearTimeout(p.reconnectTimer);
        room.players[slot] = null;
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
      room: serializeRoom(room)
    });
  });

  // 2. 초대 링크 또는 방 번호로 입장 (재접속 및 중복 연결 처리 포함)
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

    // Case A: 동일한 playerToken으로 새로고침/재접속 또는 중복 탭 연결한 경우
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
          reconnected: wasDisconnected
        });

        io.to(roomId).emit('room_updated', serializeRoom(room));
        if (wasDisconnected) {
          socket.to(roomId).emit('opponent_reconnected', { slot });
        }
        return;
      }
    }

    // Case B: 신규 플레이어 입장 (빈 슬롯 확인)
    let assignedSlot = null;
    if (room.players[1] === null) {
      assignedSlot = 1;
    } else if (room.players[2] === null) {
      assignedSlot = 2;
    }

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
      reconnected: false
    });

    io.to(roomId).emit('room_updated', serializeRoom(room));
    socket.to(roomId).emit('opponent_joined', { slot: assignedSlot });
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

    const canStart =
      p1 && p2 &&
      p1.connected && p2.connected &&
      p1.ready && p2.ready;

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

  // 4-1. 실시간 방향키·달리기 입력 수신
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

  // 4-2. 패스·슈팅·태클·커서변경 액션 수신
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

  // 4-3. 경기 종료 후 바로 재경기 요청 (양쪽 동의 시 즉시 시작)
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

  // 5. 대기실 복귀 (사용자가 명시적으로 요청할 때만 초기화)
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

  // 7. 브라우저 종료 / 새로고침 / 인터넷 끊김 처리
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
    if (room.rematchVotes) {
      room.rematchVotes[slot] = false;
    }

    if (room.status === 'WAITING') {
      player.ready = false;
      const otherSlot = slot === 1 ? 2 : 1;
      if (room.players[otherSlot]) {
        room.players[otherSlot].ready = false;
      }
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

// 30Hz 실시간 경기 물리 시뮬레이션 및 스냅샷 브로드캐스트 루프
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

// 방치된 빈 방 및 만료 방 주기적 정리
setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms.entries()) {
    const p1Connected = room.players[1]?.connected ?? false;
    const p2Connected = room.players[2]?.connected ?? false;
    const noActivePlayers = !p1Connected && !p2Connected;

    if (
      (noActivePlayers && now - room.lastActivityAt > EMPTY_ROOM_TTL_MS) ||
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
