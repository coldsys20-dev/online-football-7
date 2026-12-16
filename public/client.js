(function () {
  // 1. 플레이어 세션 고유 토큰 관리 (초대 URL과 분리, 새로고침 시 동일 슬롯 복구용)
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
  let activeMatchState = null;
  let coldStartNoticeTimer = null;

  // 렌더링 루프 및 엔진 인스턴스
  let camera = null;
  let renderer = null;
  let inputController = window.OF7Input ? new window.OF7Input() : null;
  let rafId = null;
  let lastFrameTime = 0;
  let fpsFrameCount = 0;
  let fpsLastReportTime = 0;

  // 입력 전송 중복 방지 및 HUD 캐시 (불필요한 DOM 갱신 최소화)
  let lastSentInputSig = '';
  let lastInputEmitTime = 0;
  let lastClockStr = '';
  let lastBannerStr = null;
  let lastChargeVisible = false;
  let lastChargePercent = -1;
  let lastControlledLabel = '';

  const ACTION_LABELS = {
    PASS_SHORT: 'PASS',
    PASS_LOB: 'LOB / CROSS',
    PASS_THROUGH: 'THROUGH',
    SHOOT: 'SHOOT',
    SKILL: 'SKILL'
  };

  // DOM 요소
  const mainContainer = document.getElementById('mainContainer');
  const fpsCounter = document.getElementById('fpsCounter');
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

  // 경기 화면 HUD 요소
  const canvasWrapper = document.getElementById('canvasWrapper');
  const pitchCanvas = document.getElementById('pitchCanvas');
  const matchBannerOverlay = document.getElementById('matchBannerOverlay');
  const chargeGaugeBox = document.getElementById('chargeGaugeBox');
  const chargeLabel = document.getElementById('chargeLabel');
  const chargeFill = document.getElementById('chargeFill');

  const hudHomeName = document.getElementById('hudHomeName');
  const hudAwayName = document.getElementById('hudAwayName');
  const hudHomeScore = document.getElementById('hudHomeScore');
  const hudAwayScore = document.getElementById('hudAwayScore');
  const hudHalfBadge = document.getElementById('hudHalfBadge');
  const hudMatchClock = document.getElementById('hudMatchClock');
  const hudRoomTag = document.getElementById('hudRoomTag');
  const hudControlledPlayer = document.getElementById('hudControlledPlayer');
  const hudSideNote = document.getElementById('hudSideNote');
  const toggleCameraModeBtn = document.getElementById('toggleCameraModeBtn');
  const toggleNamesBtn = document.getElementById('toggleNamesBtn');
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

  // 화면 전환 및 렌더링 루프 제어
  function switchView(viewName) {
    lobbyView.classList.add('hidden');
    roomView.classList.add('hidden');
    matchView.classList.add('hidden');

    if (viewName === 'match') {
      mainContainer.classList.add('match-active');
      matchView.classList.remove('hidden');
      fpsCounter.classList.remove('hidden');
      if (inputController) {
        inputController.setEnabled(mySlot === 1 || mySlot === 2);
      }
      startRenderLoop();
    } else {
      stopRenderLoop();
      if (inputController) {
        inputController.setEnabled(false);
      }
      mainContainer.classList.remove('match-active');
      fpsCounter.classList.add('hidden');
      if (viewName === 'lobby') lobbyView.classList.remove('hidden');
      if (viewName === 'room') roomView.classList.remove('hidden');
    }
  }

  // 2D Canvas 엔진 초기화 및 리사이즈
  function ensureGraphicsEngine(pitchConfig) {
    if (!camera && window.OF7Camera) {
      camera = new window.OF7Camera(pitchConfig);
    }
    if (!renderer && window.OF7Renderer && camera) {
      renderer = new window.OF7Renderer(pitchCanvas, camera);
    }
    if (camera && pitchConfig) {
      camera.setPitchConfig(pitchConfig);
    }
    resizePitchCanvas();
  }

  function resizePitchCanvas() {
    if (!renderer || !canvasWrapper || matchView.classList.contains('hidden')) return;
    const rect = canvasWrapper.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      renderer.resize(rect.width, rect.height);
    }
  }

  window.addEventListener('resize', resizePitchCanvas);

  function formatMatchTime(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.floor(totalSeconds % 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function updateMatchHud(match) {
    if (!match) return;

    if (match.teams) {
      hudHomeName.textContent = match.teams[1].name;
      hudAwayName.textContent = match.teams[2].name;
    }
    if (match.score) {
      hudHomeScore.textContent = String(match.score[1]);
      hudAwayScore.textContent = String(match.score[2]);
    }

    hudHalfBadge.textContent = match.half === 1 ? '전반 1H' : '후반 2H';

    const clockStr = formatMatchTime(match.clockSeconds || 0);
    if (clockStr !== lastClockStr) {
      hudMatchClock.textContent = clockStr;
      lastClockStr = clockStr;
    }

    if (match.roomId) {
      hudRoomTag.textContent = `ROOM ${match.roomId}`;
    }

    const myControlledId = match.controlledPlayerIds ? match.controlledPlayerIds[mySlot] : null;
    const myPlayer = match.players ? match.players.find((p) => p.id === myControlledId) : null;
    if (myPlayer) {
      const ctrlLabel = `${myPlayer.label} (${myPlayer.position})`;
      if (ctrlLabel !== lastControlledLabel) {
        hudControlledPlayer.textContent = ctrlLabel;
        lastControlledLabel = ctrlLabel;
      }
    }

    const isLeftSide = (mySlot === 1 && match.half === 1) || (mySlot === 2 && match.half === 2);
    hudSideNote.textContent = mySlot === 1
      ? `PLAYER 1 · 홈팀 (${isLeftSide ? '왼쪽 진영' : '오른쪽 진영'})`
      : `PLAYER 2 · 원정팀 (${isLeftSide ? '왼쪽 진영' : '오른쪽 진영'})`;

    // 중앙 골 / 하프타임 / 종료 안내 배너 갱신
    const banner = match.bannerText || null;
    if (banner !== lastBannerStr) {
      lastBannerStr = banner;
      if (banner) {
        matchBannerOverlay.textContent = banner;
        matchBannerOverlay.classList.remove('hidden');
      } else {
        matchBannerOverlay.classList.add('hidden');
      }
    }
  }

  // 서버 30Hz 스냅샷을 현재 경기 상태에 병합 (보간용 목표 좌표 저장)
  function applyMatchSnapshot(snapshot) {
    if (!activeMatchState || !snapshot) return;

    activeMatchState.half = snapshot.half;
    activeMatchState.clockSeconds = snapshot.clockSeconds;
    activeMatchState.score = snapshot.score;
    activeMatchState.controlledPlayerIds = snapshot.controlledPlayerIds;
    activeMatchState.bannerText = snapshot.bannerText;

    if (snapshot.ball && activeMatchState.ball) {
      activeMatchState.ball.serverX = snapshot.ball.x;
      activeMatchState.ball.serverY = snapshot.ball.y;
      activeMatchState.ball.serverZ = snapshot.ball.z;
      activeMatchState.ball.vx = snapshot.ball.vx;
      activeMatchState.ball.vy = snapshot.ball.vy;
      activeMatchState.ball.ownerId = snapshot.ball.ownerId;
    }

    if (snapshot.players && activeMatchState.players) {
      for (let i = 0; i < snapshot.players.length; i++) {
        const sp = snapshot.players[i];
        const localP = activeMatchState.players[i];
        if (localP && localP.id === sp.id) {
          localP.serverX = sp.x;
          localP.serverY = sp.y;
          localP.facing = sp.facing;
          localP.stamina = sp.stamina;
        }
      }
    }

    updateMatchHud(activeMatchState);
  }

  // 30Hz 서버 좌표 사이를 60FPS 화면 주사율에 맞춰 부드럽게 보간
  function interpolateEntities(dt) {
    if (!activeMatchState) return;
    const smooth = 1 - Math.exp(-22 * Math.min(dt, 0.05));

    const ball = activeMatchState.ball;
    if (ball && typeof ball.serverX === 'number') {
      const dist = Math.hypot(ball.serverX - ball.x, ball.serverY - ball.y);
      if (dist > 5.0) {
        ball.x = ball.serverX;
        ball.y = ball.serverY;
        ball.z = ball.serverZ || 0;
      } else {
        ball.x += (ball.serverX - ball.x) * smooth;
        ball.y += (ball.serverY - ball.y) * smooth;
        ball.z += ((ball.serverZ || 0) - (ball.z || 0)) * smooth;
      }
    }

    const players = activeMatchState.players;
    if (players) {
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (typeof p.serverX === 'number') {
          const dist = Math.hypot(p.serverX - p.x, p.serverY - p.y);
          if (dist > 4.5) {
            p.x = p.serverX;
            p.y = p.serverY;
          } else {
            p.x += (p.serverX - p.x) * smooth;
            p.y += (p.serverY - p.y) * smooth;
          }
        }
      }
    }
  }

  // 키보드 입력 샘플링 및 서버 전송
  function processAndSendInputs(now) {
    if (!inputController || !activeMatchState || (mySlot !== 1 && mySlot !== 2)) return;

    const flipSides = camera ? camera.flipSides : false;
    const st = inputController.sample(flipSides);

    // 게이지 UI 갱신
    const showGauge = Boolean(st.chargingAction);
    if (showGauge !== lastChargeVisible) {
      lastChargeVisible = showGauge;
      chargeGaugeBox.classList.toggle('hidden', !showGauge);
    }
    if (showGauge) {
      const pct = Math.round(st.chargePower * 100);
      if (pct !== lastChargePercent) {
        lastChargePercent = pct;
        chargeLabel.textContent = ACTION_LABELS[st.chargingAction] || 'POWER';
        chargeFill.style.width = `${pct}%`;
      }
    } else {
      lastChargePercent = -1;
    }

    // 패스/슈팅/태클 단발성 액션 즉시 전송
    const pendingAction = inputController.consumePendingAction();
    if (pendingAction) {
      socket.emit('player_action', pendingAction);
    }

    // 방향키/달리기 상태 변경 시 또는 100ms 간격으로 전송
    const sig = `${st.moveX},${st.moveY},${st.sprint ? 1 : 0},${st.qMod ? 1 : 0},${st.zMod ? 1 : 0},${st.jockey ? 1 : 0}`;
    if (sig !== lastSentInputSig || now - lastInputEmitTime >= 100) {
      lastSentInputSig = sig;
      lastInputEmitTime = now;
      socket.emit('player_input', {
        moveX: st.moveX,
        moveY: st.moveY,
        sprint: st.sprint,
        qMod: st.qMod,
        zMod: st.zMod,
        jockey: st.jockey
      });
    }
  }

  function startRenderLoop() {
    if (rafId !== null) return;
    lastFrameTime = performance.now();
    fpsFrameCount = 0;
    fpsLastReportTime = lastFrameTime;

    const tick = (now) => {
      const dt = (now - lastFrameTime) / 1000;
      lastFrameTime = now;

      // FPS 계측 (크롬북 성능 모니터링)
      fpsFrameCount++;
      if (now - fpsLastReportTime >= 1000) {
        const currentFps = Math.round((fpsFrameCount * 1000) / (now - fpsLastReportTime));
        fpsCounter.textContent = `${currentFps} FPS`;
        fpsFrameCount = 0;
        fpsLastReportTime = now;
      }

      if (activeMatchState && camera && renderer) {
        processAndSendInputs(now);
        interpolateEntities(dt);

        const myControlledId = activeMatchState.controlledPlayerIds
          ? activeMatchState.controlledPlayerIds[mySlot]
          : null;
        let controlledPlayer = null;
        for (let i = 0; i < activeMatchState.players.length; i++) {
          if (activeMatchState.players[i].id === myControlledId) {
            controlledPlayer = activeMatchState.players[i];
            break;
          }
        }

        camera.update(dt, activeMatchState.ball, controlledPlayer);
        renderer.render(activeMatchState, mySlot);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  }

  function stopRenderLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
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

  function syncBrowserUrl(roomId) {
    const targetPath = roomId ? `/room/${roomId}` : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }

  function buildInviteUrl(roomId) {
    return `${window.location.origin}/room/${roomId}`;
  }

  // 대기실 및 경기 상태 렌더링 (room.status === 'STARTED' 기준)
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

    if (room.status === 'STARTED' && room.match) {
      const wasInMatch = Boolean(activeMatchState);
      activeMatchState = room.match;
      switchView('match');
      ensureGraphicsEngine(activeMatchState.pitch);
      updateMatchHud(activeMatchState);
      if (!wasInMatch && camera) {
        camera.snapTo(0, 0);
      }
    } else {
      activeMatchState = null;
      lastClockStr = '';
      lastBannerStr = null;
      lastControlledLabel = '';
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

  socket.on('match_state', (snapshot) => {
    applyMatchSnapshot(snapshot);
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
    showAlert('경기가 시작되었습니다! 방향키와 패스·슈팅 키로 플레이하세요.', 'success', 3000);
    renderRoom(room);
  });

  socket.on('returned_to_lobby', (room) => {
    showAlert('대기실로 돌아왔습니다.', 'info', 3000);
    renderRoom(room);
  });

  socket.on('session_replaced', ({ message }) => {
    currentRoomId = null;
    mySlot = null;
    activeMatchState = null;
    syncBrowserUrl(null);
    switchView('lobby');
    showAlert(message, 'error', 0);
  });

  socket.on('room_error', ({ code, message }) => {
    showAlert(message, 'error', 6000);
    if (code === 'ROOM_NOT_FOUND' || code === 'ROOM_FULL' || code === 'INVALID_ROOM_ID') {
      currentRoomId = null;
      mySlot = null;
      activeMatchState = null;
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

  toggleCameraModeBtn.addEventListener('click', () => {
    if (!camera) return;
    const mode = camera.toggleMode();
    toggleCameraModeBtn.textContent = mode === 'BROADCAST' ? '카메라: 중계 시점' : '카메라: 전체 경기장';
  });

  toggleNamesBtn.addEventListener('click', () => {
    if (!renderer) return;
    const nextState = !renderer.showPlayerNames;
    renderer.setShowPlayerNames(nextState);
    toggleNamesBtn.textContent = nextState ? '선수 이름: ON' : '선수 이름: OFF';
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
    activeMatchState = null;
    syncBrowserUrl(null);
    hideAlert();
    switchView('lobby');
  });
})();
