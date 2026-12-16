(function () {
  // 1. 플레이어 세션 고유 토큰 관리 (초대 URL과 완전히 분리, 새로고침 시 동일 슬롯 복구용)
  function getOrCreatePlayerToken() {
    const STORAGE_KEY = 'of7_player_token';
    try {
      let token = sessionStorage.getItem(STORAGE_KEY);
      if (!token) {
        token = (window.crypto && crypto.randomUUID)
          ? crypto.randomUUID()
          : 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        sessionStorage.setItem(STORAGE_KEY, token);
      }
      return token;
    } catch (e) {
      return 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
  }

  const playerToken = getOrCreatePlayerToken();

  // 클라이언트 상태
  let currentRoomId = null;
  let mySlot = null;
  let latestRoomState = null;
  let coldStartNoticeTimer = null;

  // DOM 요소
  const serverStatusBadge = document.getElementById('serverStatusBadge');
  const serverStatusText = document.getElementById('serverStatusText');
  const alertBanner = document.getElementById('alertBanner');

  const lobbyView = document.getElementById('lobbyView');
  const roomView = document.getElementById('roomView');
  const matchView = document.getElementById('matchView');

  const createRoomBtn = document.getElementById('createRoomBtn');
  const joinRoomForm = document.getElementById('joinRoomForm');
  const roomCodeInput = document.getElementById('roomCodeInput');
  const joinRoomBtn = document.getElementById('joinRoomBtn');

  const displayRoomId = document.getElementById('displayRoomId');
  const mySlotBadge = document.getElementById('mySlotBadge');
  const inviteLinkInput = document.getElementById('inviteLinkInput');
  const copyInviteBtn = document.getElementById('copyInviteBtn');
  const leaveRoomBtn = document.getElementById('leaveRoomBtn');

  const player1Card = document.getElementById('player1Card');
  const player2Card = document.getElementById('player2Card');
  const p1MeTag = document.getElementById('p1MeTag');
  const p2MeTag = document.getElementById('p2MeTag');
  const p1ConnDot = document.getElementById('p1ConnDot');
  const p1ConnText = document.getElementById('p1ConnText');
  const p1ReadyBadge = document.getElementById('p1ReadyBadge');
  const p2ConnDot = document.getElementById('p2ConnDot');
  const p2ConnText = document.getElementById('p2ConnText');
  const p2ReadyBadge = document.getElementById('p2ReadyBadge');

  const toggleReadyBtn = document.getElementById('toggleReadyBtn');
  const startMatchBtn = document.getElementById('startMatchBtn');
  const startHintText = document.getElementById('startHintText');

  const matchRoomId = document.getElementById('matchRoomId');
  const backToLobbyBtn = document.getElementById('backToLobbyBtn');

  // 알림 표시 유틸리티
  let alertTimeout = null;
  function showAlert(message, type = 'error', durationMs = 5000) {
    alertBanner.textContent = message;
    alertBanner.className = 'alert-banner' + (type !== 'error' ? ` ${type}` : '');
    alertBanner.classList.remove('hidden');

    if (alertTimeout) clearTimeout(alertTimeout);
    if (durationMs > 0) {
      alertTimeout = setTimeout(() => {
        alertBanner.classList.add('hidden');
      }, durationMs);
    }
  }

  function hideAlert() {
    alertBanner.classList.add('hidden');
  }

  // 화면 전환
  function switchView(viewName) {
    lobbyView.classList.add('hidden');
    roomView.classList.add('hidden');
    matchView.classList.add('hidden');

    if (viewName === 'lobby') lobbyView.classList.remove('hidden');
    if (viewName === 'room') roomView.classList.remove('hidden');
    if (viewName === 'match') matchView.classList.remove('hidden');
  }

  // URL에서 초대 방 ID 추출 (/room/A82K9 또는 ?room=A82K9)
  function extractRoomIdFromUrl() {
    const pathMatch = window.location.pathname.match(/^\/room\/([A-Za-z0-9]+)/i);
    if (pathMatch) return pathMatch[1].toUpperCase();

    const params = new URLSearchParams(window.location.search);
    const queryRoom = params.get('room');
    if (queryRoom) return queryRoom.trim().toUpperCase();

    return null;
  }

  // 주소창 URL 동기화
  function syncBrowserUrl(roomId) {
    const targetPath = roomId ? `/room/${roomId}` : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }

  function buildInviteUrl(roomId) {
    return `${window.location.origin}/room/${roomId}`;
  }

  // 대기실 UI 렌더링
  function renderRoom(room) {
    latestRoomState = room;
    currentRoomId = room.roomId;

    displayRoomId.textContent = room.roomId;
    inviteLinkInput.value = buildInviteUrl(room.roomId);
    mySlotBadge.textContent = mySlot ? `내 위치: PLAYER ${mySlot}` : '관전';

    renderPlayerSlot(1, room.players[1], {
      card: player1Card,
      meTag: p1MeTag,
      dot: p1ConnDot,
      text: p1ConnText,
      readyBadge: p1ReadyBadge,
      emptyLabel: 'PLAYER 1 접속 대기 중...'
    });

    renderPlayerSlot(2, room.players[2], {
      card: player2Card,
      meTag: p2MeTag,
      dot: p2ConnDot,
      text: p2ConnText,
      readyBadge: p2ReadyBadge,
      emptyLabel: '상대방(PLAYER 2) 입장 대기 중...'
    });

    const me = mySlot ? room.players[mySlot] : null;
    if (me && me.ready) {
      toggleReadyBtn.textContent = '준비 취소';
      toggleReadyBtn.classList.add('cancel-mode');
    } else {
      toggleReadyBtn.textContent = '준비 완료';
      toggleReadyBtn.classList.remove('cancel-mode');
    }

    const p1 = room.players[1];
    const p2 = room.players[2];
    const bothReady = Boolean(
      p1 && p2 && p1.connected && p2.connected && p1.ready && p2.ready
    );

    startMatchBtn.disabled = !bothReady;
    if (bothReady) {
      startHintText.textContent = '양쪽 모두 준비가 완료되었습니다! 경기 시작 버튼을 눌러주세요.';
    } else if (!p1 || !p2) {
      startHintText.textContent = '초대 링크를 공유해 두 번째 플레이어가 입장할 때까지 기다려 주세요.';
    } else if (!p1.connected || !p2.connected) {
      startHintText.textContent = '상대방과의 연결이 끊어졌습니다. 재접속을 기다리는 중입니다...';
    } else {
      startHintText.textContent = "PLAYER 1과 PLAYER 2가 모두 '준비 완료'를 누르면 경기 시작 버튼이 활성화됩니다.";
    }

    if (room.status === 'STARTED') {
      matchRoomId.textContent = room.roomId;
      switchView('match');
    } else {
      switchView('room');
    }
  }

  function renderPlayerSlot(slotNum, playerData, els) {
    const isMe = mySlot === slotNum;
    els.meTag.classList.toggle('hidden', !isMe);
    els.card.classList.toggle('active-me', isMe);

    if (!playerData) {
      els.dot.className = 'status-dot offline';
      els.text.textContent = els.emptyLabel;
      els.readyBadge.className = 'ready-badge not-ready';
      els.readyBadge.textContent = '미접속';
      els.card.classList.remove('is-ready');
      return;
    }

    if (playerData.connected) {
      els.dot.className = 'status-dot online';
      els.text.textContent = '접속 중 (온라인)';
    } else {
      els.dot.className = 'status-dot reconnecting';
      els.text.textContent = '연결 끊김 (재접속 대기 중...)';
    }

    if (playerData.ready) {
      els.readyBadge.className = 'ready-badge ready';
      els.readyBadge.textContent = '준비 완료';
      els.card.classList.add('is-ready');
    } else {
      els.readyBadge.className = 'ready-badge not-ready';
      els.readyBadge.textContent = '준비 대기';
      els.card.classList.remove('is-ready');
    }
  }

  // Socket.IO 초기화
  const socket = io({
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000
  });

  // 무료 호스팅 절전 해제 지연 안내 타이머
  coldStartNoticeTimer = setTimeout(() => {
    if (!socket.connected) {
      showAlert(
        '무료 호스팅 서버가 절전 상태에서 깨어나는 중일 수 있습니다. 최대 30~50초 정도 소요될 수 있으니 잠시만 기다려 주세요.',
        'info',
        0
      );
    }
  }, 3000);

  socket.on('connect', () => {
    if (coldStartNoticeTimer) clearTimeout(coldStartNoticeTimer);
    hideAlert();

    serverStatusBadge.className = 'connection-badge connected';
    serverStatusText.textContent = '서버 연결됨';
    createRoomBtn.disabled = false;
    joinRoomBtn.disabled = false;

    // 기존 방에 있었거나 초대 링크(/room/A82K9)로 들어온 경우 자동 입장/재접속 시도
    const targetRoomId = currentRoomId || extractRoomIdFromUrl();
    if (targetRoomId) {
      socket.emit('join_room', { roomId: targetRoomId, playerToken });
    }
  });

  socket.on('disconnect', () => {
    serverStatusBadge.className = 'connection-badge disconnected';
    serverStatusText.textContent = '연결 끊김 - 재접속 중...';
    createRoomBtn.disabled = true;
    joinRoomBtn.disabled = true;
    showAlert('인터넷 또는 서버와의 연결이 일시적으로 끊어졌습니다. 자동으로 재접속을 시도합니다...', 'error', 0);
  });

  socket.on('room_joined', ({ mySlot: assignedSlot, room, reconnected }) => {
    mySlot = assignedSlot;
    syncBrowserUrl(room.roomId);
    renderRoom(room);
    if (reconnected) {
      showAlert(`경기방(${room.roomId})에 재접속되었습니다.`, 'success', 3500);
    }
  });

  socket.on('room_updated', (room) => {
    renderRoom(room);
  });

  socket.on('opponent_joined', ({ slot }) => {
    showAlert(`PLAYER ${slot}님이 경기방에 입장했습니다!`, 'success', 3500);
  });

  socket.on('opponent_disconnected', ({ slot, graceSeconds }) => {
    showAlert(
      `PLAYER ${slot}님의 연결이 끊어졌습니다. (${graceSeconds}초간 재접속 대기)`,
      'error',
      6000
    );
  });

  socket.on('opponent_reconnected', ({ slot }) => {
    showAlert(`PLAYER ${slot}님이 다시 접속했습니다.`, 'success', 3500);
  });

  socket.on('opponent_left', ({ slot }) => {
    showAlert(`PLAYER ${slot}님이 경기방을 나갔습니다.`, 'info', 4500);
  });

  socket.on('match_started', ({ room }) => {
    showAlert('양쪽 플레이어가 모두 준비되어 경기가 시작되었습니다!', 'success', 4000);
    renderRoom(room);
  });

  socket.on('returned_to_lobby', (room) => {
    showAlert('대기실로 돌아왔습니다.', 'info', 3000);
    renderRoom(room);
  });

  socket.on('session_replaced', ({ message }) => {
    currentRoomId = null;
    mySlot = null;
    syncBrowserUrl(null);
    switchView('lobby');
    showAlert(message, 'error', 0);
  });

  socket.on('room_error', ({ code, message }) => {
    showAlert(message, 'error', 6000);
    if (code === 'ROOM_NOT_FOUND' || code === 'ROOM_FULL' || code === 'INVALID_ROOM_ID') {
      currentRoomId = null;
      mySlot = null;
      syncBrowserUrl(null);
      switchView('lobby');
    }
  });

  // UI 이벤트 바인딩
  createRoomBtn.addEventListener('click', () => {
    hideAlert();
    socket.emit('create_room', { playerToken });
  });

  joinRoomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const rawValue = roomCodeInput.value.trim();
    if (!rawValue) {
      showAlert('참가할 방 번호 또는 초대 링크를 입력해 주세요.', 'error', 3500);
      return;
    }
    hideAlert();
    socket.emit('join_room', { roomId: rawValue, playerToken });
  });

  copyInviteBtn.addEventListener('click', async () => {
    const url = inviteLinkInput.value;
    if (!url) return;

    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch (err) {
      copied = false;
    }

    if (!copied) {
      inviteLinkInput.select();
      inviteLinkInput.setSelectionRange(0, 99999);
      copied = document.execCommand('copy');
    }

    if (copied) {
      const originalText = copyInviteBtn.textContent;
      copyInviteBtn.textContent = '복사 완료!';
      showAlert('초대 링크가 클립보드에 복사되었습니다. 친구에게 붙여넣기로 전달하세요.', 'success', 3500);
      setTimeout(() => {
        copyInviteBtn.textContent = originalText;
      }, 2000);
    } else {
      showAlert('자동 복사에 실패했습니다. 링크 칸을 직접 선택해 복사해 주세요.', 'error', 4000);
    }
  });

  toggleReadyBtn.addEventListener('click', () => {
    if (!currentRoomId) return;
    socket.emit('toggle_ready', { roomId: currentRoomId, playerToken });
  });

  startMatchBtn.addEventListener('click', () => {
    if (!currentRoomId) return;
    socket.emit('start_match', { roomId: currentRoomId, playerToken });
  });

  backToLobbyBtn.addEventListener('click', () => {
    if (!currentRoomId) return;
    socket.emit('return_to_lobby', { roomId: currentRoomId, playerToken });
  });

  leaveRoomBtn.addEventListener('click', () => {
    if (currentRoomId) {
      socket.emit('leave_room', { roomId: currentRoomId, playerToken });
    }
    currentRoomId = null;
    mySlot = null;
    latestRoomState = null;
    syncBrowserUrl(null);
    hideAlert();
    switchView('lobby');
  });
})();

