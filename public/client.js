// ONLINE FOOTBALL 7 — 메인 클라이언트 컨트롤러 (5단계: 미니맵·효과음·결과창·재경기)
(function () {
  const TOKEN_KEY = 'of7_player_token';
  const INPUT_SEND_INTERVAL_MS = 33; // 약 30Hz
  const SERVER_TICK_MS = 1000 / 30;

  const SET_PIECE_LABELS = {
    THROW_IN: '스로인',
    CORNER: '코너킥',
    GOAL_KICK: '골킥'
  };

  const CHARGE_LABELS = {
    SHOOT: 'SHOOT',
    PASS_SHORT: 'PASS',
    PASS_THROUGH: 'THROUGH',
    PASS_LOB: 'LOB / CROSS'
  };

  const el = {
    fpsCounter: document.getElementById('fpsCounter'),
    serverStatusBadge: document.getElementById('serverStatusBadge'),
    serverStatusText: document.getElementById('serverStatusText'),
    alertBanner: document.getElementById('alertBanner'),

    lobbyView: document.getElementById('lobbyView'),
    createRoomBtn: document.getElementById('createRoomBtn'),
    joinRoomForm: document.getElementById('joinRoomForm'),
    roomCodeInput: document.getElementById('roomCodeInput'),
    joinRoomBtn: document.getElementById('joinRoomBtn'),

    roomView: document.getElementById('roomView'),
    displayRoomId: document.getElementById('displayRoomId'),
    mySlotBadge: document.getElementById('mySlotBadge'),
    leaveRoomBtn: document.getElementById('leaveRoomBtn'),
    inviteLinkInput: document.getElementById('inviteLinkInput'),
    copyInviteBtn: document.getElementById('copyInviteBtn'),

    player1Card: document.getElementById('player1Card'),
    p1MeTag: document.getElementById('p1MeTag'),
    p1ConnDot: document.getElementById('p1ConnDot'),
    p1ConnText: document.getElementById('p1ConnText'),
    p1ReadyBadge: document.getElementById('p1ReadyBadge'),

    player2Card: document.getElementById('player2Card'),
    p2MeTag: document.getElementById('p2MeTag'),
    p2ConnDot: document.getElementById('p2ConnDot'),
    p2ConnText: document.getElementById('p2ConnText'),
    p2ReadyBadge: document.getElementById('p2ReadyBadge'),

    toggleReadyBtn: document.getElementById('toggleReadyBtn'),
    startMatchBtn: document.getElementById('startMatchBtn'),
    startHintText: document.getElementById('startHintText'),

    matchView: document.getElementById('matchView'),
    hudHomeName: document.getElementById('hudHomeName'),
    hudHomeScore: document.getElementById('hudHomeScore'),
    hudHalfBadge: document.getElementById('hudHalfBadge'),
    hudMatchClock: document.getElementById('hudMatchClock'),
    hudRoomTag: document.getElementById('hudRoomTag'),
    hudAwayScore: document.getElementById('hudAwayScore'),
    hudAwayName: document.getElementById('hudAwayName'),

    canvasWrapper: document.getElementById('canvasWrapper'),
    pitchCanvas: document.getElementById('pitchCanvas'),
    setPieceBadge: document.getElementById('setPieceBadge'),
    matchBannerOverlay: document.getElementById('matchBannerOverlay'),
    chargeGaugeBox: document.getElementById('chargeGaugeBox'),
    chargeLabel: document.getElementById('chargeLabel'),
    chargeFill: document.getElementById('chargeFill'),

    minimapContainer: document.getElementById('minimapContainer'),
    minimapCanvas: document.getElementById('minimapCanvas'),

    resultOverlay: document.getElementById('resultOverlay'),
    resultSubtitle: document.getElementById('resultSubtitle'),
    resultTitle: document.getElementById('resultTitle'),
    resultHomeName: document.getElementById('resultHomeName'),
    resultHomeScore: document.getElementById('resultHomeScore'),
    resultAwayScore: document.getElementById('resultAwayScore'),
    resultAwayName: document.getElementById('resultAwayName'),

    statPoss1: document.getElementById('statPoss1'),
    statPoss2: document.getElementById('statPoss2'),
    barPoss1: document.getElementById('barPoss1'),
    barPoss2: document.getElementById('barPoss2'),
    statShots1: document.getElementById('statShots1'),
    statShots2: document.getElementById('statShots2'),
    barShots1: document.getElementById('barShots1'),
    barShots2: document.getElementById('barShots2'),
    statPasses1: document.getElementById('statPasses1'),
    statPasses2: document.getElementById('statPasses2'),
    barPasses1: document.getElementById('barPasses1'),
    barPasses2: document.getElementById('barPasses2'),
    statTackles1: document.getElementById('statTackles1'),
    statTackles2: document.getElementById('statTackles2'),
    barTackles1: document.getElementById('barTackles1'),
    barTackles2: document.getElementById('barTackles2'),

    rematchStatusText: document.getElementById('rematchStatusText'),
    rematchBtn: document.getElementById('rematchBtn'),
    resultBackLobbyBtn: document.getElementById('resultBackLobbyBtn'),

    hudControlledPlayer: document.getElementById('hudControlledPlayer'),
    hudSideNote: document.getElementById('hudSideNote'),
    toggleSoundBtn: document.getElementById('toggleSoundBtn'),
    toggleMinimapBtn: document.getElementById('toggleMinimapBtn'),
    toggleCameraModeBtn: document.getElementById('toggleCameraModeBtn'),
    toggleNamesBtn: document.getElementById('toggleNamesBtn'),
    backToLobbyBtn: document.getElementById('backToLobbyBtn')
  };

  // 플레이어 고유 토큰 생성/복원 (탭 단위 분리로 단독 2탭 테스트 가능)
  function getOrCreatePlayerToken() {
    try {
      let token = window.sessionStorage.getItem(TOKEN_KEY);
      if (!token) {
        token = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
        window.sessionStorage.setItem(TOKEN_KEY, token);
      }
      return token;
    } catch (e) {
      return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
  }

  function extractRoomIdFromPath() {
    const match = window.location.pathname.match(/^\/room\/([A-Za-z0-9]+)/i);
    return match ? match[1].toUpperCase() : null;
  }

  function safeUpdateUrl(path) {
    try {
      if (window.location.pathname !== path) {
        window.history.replaceState(null, '', path);
      }
    } catch (e) {
      // 무시
    }
  }

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function lerpAngle(a, b, t) {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  function formatClock(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function pickTeamColor(team, fallback) {
    if (!team) return fallback;
    return team.primaryColor || team.kitColor || team.color || team.jerseyColor || fallback;
  }

  function setBarPair(v1, v2, leftEl, rightEl) {
    const total = v1 + v2;
    const p1 = total > 0 ? Math.round((v1 / total) * 100) : 50;
    const p2 = 100 - p1;
    if (leftEl) leftEl.style.width = `${p1}%`;
    if (rightEl) rightEl.style.width = `${p2}%`;
  }

  // 상태 변수
  const playerToken = getOrCreatePlayerToken();
  const state = {
    connected: false,
    roomId: null,
    mySlot: null,
    room: null,
    match: null,
    matchPhase: null,
    rematchVotes: { 1: false, 2: false },
    pendingInviteRoomId: extractRoomIdFromPath(),

    prevSnapshot: null,
    currSnapshot: null,
    lastSnapshotAt: 0,
    lastSeenEventId: 0,
    eventInitialized: false,

    cameraMode: 'broadcast', // 'broadcast' | 'full'
    showNames: true,
    minimapVisible: true,
    flipSides: false,

    lastInputSentAt: 0,
    lastInputSignature: '',
    renderLoopRunning: false,
    lastFrameTime: 0,
    fpsFrames: 0,
    fpsUpdatedAt: 0,
    alertTimer: null,
    rendererMode: null // 'opts' | 'cam_opts' | 'match_only' | 'fallback'
  };

  // 서브 모듈 초기화
  const input = window.OF7Input ? new window.OF7Input() : null;
  const sound = window.OF7Sound ? new window.OF7Sound() : null;
  const minimap = window.OF7Minimap && el.minimapCanvas ? new window.OF7Minimap(el.minimapCanvas) : null;
  const pitchCtx = el.pitchCanvas ? el.pitchCanvas.getContext('2d') : null;

  let camera = null;
  if (window.OF7Camera) {
    try {
      camera = new window.OF7Camera();
    } catch (e) {
      camera = null;
    }
  }

  let renderer = null;
  if (window.OF7Renderer && el.pitchCanvas) {
    try {
      renderer = new window.OF7Renderer(el.pitchCanvas, camera);
    } catch (e) {
      renderer = null;
    }
  }

  // Socket.io 연결
  const socket = io({
    transports: ['websocket', 'polling']
  });

  // 알림 배너
  function showAlert(message, type = 'info', durationMs = 3500) {
    if (!el.alertBanner) return;
    if (state.alertTimer) {
      clearTimeout(state.alertTimer);
      state.alertTimer = null;
    }
    el.alertBanner.textContent = message;
    el.alertBanner.className = `alert-banner ${type}`;
    if (durationMs > 0) {
      state.alertTimer = setTimeout(() => {
        el.alertBanner.classList.add('hidden');
      }, durationMs);
    }
  }

  function hideAlert() {
    if (state.alertTimer) {
      clearTimeout(state.alertTimer);
      state.alertTimer = null;
    }
    if (el.alertBanner) el.alertBanner.classList.add('hidden');
  }

  function setActiveView(viewName) {
    el.lobbyView.classList.toggle('hidden', viewName !== 'lobby');
    el.roomView.classList.toggle('hidden', viewName !== 'room');
    el.matchView.classList.toggle('hidden', viewName !== 'match');
    el.fpsCounter.classList.toggle('hidden', viewName !== 'match');
  }

  function updateServerBadge(status, text) {
    el.serverStatusBadge.className = `connection-badge ${status}`;
    el.serverStatusText.textContent = text;
  }

  function syncToggleButtons() {
    if (el.toggleSoundBtn && sound) {
      el.toggleSoundBtn.textContent = `효과음: ${sound.isEnabled() ? 'ON' : 'OFF'}`;
      el.toggleSoundBtn.classList.toggle('btn-secondary', sound.isEnabled());
      el.toggleSoundBtn.classList.toggle('btn-ghost', !sound.isEnabled());
    }
    if (el.toggleMinimapBtn) {
      el.toggleMinimapBtn.textContent = `미니맵: ${state.minimapVisible ? 'ON' : 'OFF'}`;
      el.toggleMinimapBtn.classList.toggle('btn-secondary', state.minimapVisible);
      el.toggleMinimapBtn.classList.toggle('btn-ghost', !state.minimapVisible);
    }
    if (el.minimapContainer) {
      el.minimapContainer.classList.toggle('hidden', !state.minimapVisible);
    }
    if (el.toggleCameraModeBtn) {
      el.toggleCameraModeBtn.textContent =
        state.cameraMode === 'full' ? '카메라: 전체 보기' : '카메라: 중계 시점';
    }
    if (el.toggleNamesBtn) {
      el.toggleNamesBtn.textContent = `선수 이름: ${state.showNames ? 'ON' : 'OFF'}`;
    }
  }

  // 대기실 UI 렌더링
  function updatePlayerCard(slot, player) {
    const isP1 = slot === 1;
    const card = isP1 ? el.player1Card : el.player2Card;
    const meTag = isP1 ? el.p1MeTag : el.p2MeTag;
    const dot = isP1 ? el.p1ConnDot : el.p2ConnDot;
    const connText = isP1 ? el.p1ConnText : el.p2ConnText;
    const readyBadge = isP1 ? el.p1ReadyBadge : el.p2ReadyBadge;

    const isMe = state.mySlot === slot;
    meTag.classList.toggle('hidden', !isMe);
    card.classList.toggle('is-me', isMe);

    if (!player) {
      dot.className = 'status-dot offline';
      connText.textContent = isP1 ? '접속 대기 중' : '상대방 입장 대기 중...';
      readyBadge.className = 'ready-badge not-ready';
      readyBadge.textContent = '미입장';
      card.classList.remove('is-ready');
      return;
    }

    if (player.reconnecting) {
      dot.className = 'status-dot reconnecting';
      connText.textContent = '재접속 대기 중...';
    } else if (player.connected) {
      dot.className = 'status-dot online';
      connText.textContent = isMe ? '접속됨 (나)' : '접속됨';
    } else {
      dot.className = 'status-dot offline';
      connText.textContent = '연결 끊김';
    }

    if (player.ready) {
      readyBadge.className = 'ready-badge ready';
      readyBadge.textContent = '준비 완료';
      card.classList.add('is-ready');
    } else {
      readyBadge.className = 'ready-badge not-ready';
      readyBadge.textContent = '준비 대기';
      card.classList.remove('is-ready');
    }
  }

  function renderRoomView() {
    if (!state.room) return;
    const room = state.room;

    el.displayRoomId.textContent = room.roomId;
    el.inviteLinkInput.value = `${window.location.origin}/room/${room.roomId}`;
    el.mySlotBadge.textContent =
      state.mySlot === 1
        ? '내 위치: PLAYER 1 (HOME)'
        : state.mySlot === 2
          ? '내 위치: PLAYER 2 (AWAY)'
          : '내 위치 확인 중';

    updatePlayerCard(1, room.players[1]);
    updatePlayerCard(2, room.players[2]);

    const myPlayer = state.mySlot ? room.players[state.mySlot] : null;
    const isMyReady = Boolean(myPlayer && myPlayer.ready);
    el.toggleReadyBtn.textContent = isMyReady ? '준비 해제' : '준비 완료';
    el.toggleReadyBtn.classList.toggle('active', isMyReady);
    el.toggleReadyBtn.disabled = !state.connected || !myPlayer;

    const p1 = room.players[1];
    const p2 = room.players[2];
    const bothConnected = Boolean(p1 && p2 && p1.connected && p2.connected);
    const bothReady = Boolean(bothConnected && p1.ready && p2.ready);

    el.startMatchBtn.disabled = !bothReady;

    if (!bothConnected) {
      el.startHintText.textContent = '상대방이 초대 링크로 입장하면 경기를 준비할 수 있습니다.';
    } else if (!bothReady) {
      el.startHintText.textContent = "두 플레이어 모두 '준비 완료'를 누르면 경기 시작 버튼이 활성화됩니다.";
    } else {
      el.startHintText.textContent = "양쪽 모두 준비 완료! '경기 시작' 버튼을 눌러 킥오프하세요.";
    }
  }

  function updateTeamNamesAndSwatches() {
    const teams = state.match?.teams || {};
    const homeName = teams[1]?.name || 'HOME TEAM';
    const awayName = teams[2]?.name || 'AWAY TEAM';
    const homeColor = pickTeamColor(teams[1], '#2563eb');
    const awayColor = pickTeamColor(teams[2], '#ef4444');

    el.hudHomeName.textContent = homeName;
    el.hudAwayName.textContent = awayName;
    el.resultHomeName.textContent = homeName;
    el.resultAwayName.textContent = awayName;

    document.documentElement.style.setProperty('--home', homeColor);
    document.documentElement.style.setProperty('--away', awayColor);
  }

  function updateRematchUI() {
    const votes = state.rematchVotes || { 1: false, 2: false };
    const mySlot = state.mySlot === 2 ? 2 : 1;
    const oppSlot = mySlot === 1 ? 2 : 1;
    const oppPlayer = state.room?.players?.[oppSlot];
    const oppConnected = Boolean(oppPlayer && oppPlayer.connected);

    if (!oppConnected) {
      el.rematchBtn.disabled = true;
      el.rematchBtn.textContent = '상대 오프라인';
      el.rematchStatusText.textContent = '상대방 연결이 끊겨 재경기할 수 없습니다. 대기실로 돌아가 주세요.';
      return;
    }

    if (votes[mySlot] && !votes[oppSlot]) {
      el.rematchBtn.disabled = true;
      el.rematchBtn.textContent = '상대 동의 대기 중...';
      el.rematchStatusText.textContent = "상대방이 '바로 재경기'를 누르면 대기실 없이 바로 다음 경기가 시작됩니다.";
    } else if (!votes[mySlot] && votes[oppSlot]) {
      el.rematchBtn.disabled = false;
      el.rematchBtn.textContent = '바로 재경기 수락!';
      el.rematchStatusText.textContent = '상대방이 재경기를 요청했습니다. 버튼을 누르면 즉시 시작됩니다!';
    } else if (votes[mySlot] && votes[oppSlot]) {
      el.rematchBtn.disabled = true;
      el.rematchBtn.textContent = '경기 시작 중...';
      el.rematchStatusText.textContent = '잠시 후 킥오프됩니다!';
    } else {
      el.rematchBtn.disabled = false;
      el.rematchBtn.textContent = '바로 재경기';
      el.rematchStatusText.textContent = "양쪽 모두 '바로 재경기'를 누르면 대기실 없이 즉시 다음 경기가 시작됩니다.";
    }
  }

  function updateResultOverlay(snapshot) {
    const isFinished = state.matchPhase === 'FINISHED';
    el.resultOverlay.classList.toggle('hidden', !isFinished);
    if (!isFinished) return;

    const score = snapshot.score || { 1: 0, 2: 0 };
    const mySlot = state.mySlot === 2 ? 2 : 1;
    const oppSlot = mySlot === 1 ? 2 : 1;
    const myScore = score[mySlot] || 0;
    const oppScore = score[oppSlot] || 0;

    el.resultHomeScore.textContent = String(score[1] || 0);
    el.resultAwayScore.textContent = String(score[2] || 0);

    if (myScore > oppScore) {
      el.resultTitle.textContent = '승리! (VICTORY)';
      el.resultSubtitle.textContent = 'FULL TIME · WIN';
    } else if (myScore < oppScore) {
      el.resultTitle.textContent = '아쉬운 패배 (DEFEAT)';
      el.resultSubtitle.textContent = 'FULL TIME · LOSS';
    } else {
      el.resultTitle.textContent = '무승부 (DRAW)';
      el.resultSubtitle.textContent = 'FULL TIME · DRAW';
    }

    const s1 = snapshot.stats?.[1] || { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 };
    const s2 = snapshot.stats?.[2] || { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 };

    const possTotal = (s1.possessionSec || 0) + (s2.possessionSec || 0);
    const poss1 = possTotal > 0 ? Math.round((s1.possessionSec / possTotal) * 100) : 50;
    const poss2 = 100 - poss1;

    el.statPoss1.textContent = `${poss1}%`;
    el.statPoss2.textContent = `${poss2}%`;
    setBarPair(poss1, poss2, el.barPoss1, el.barPoss2);

    el.statShots1.textContent = `${s1.shots} (${s1.onTarget})`;
    el.statShots2.textContent = `${s2.shots} (${s2.onTarget})`;
    setBarPair(s1.shots, s2.shots, el.barShots1, el.barShots2);

    el.statPasses1.textContent = String(s1.passes);
    el.statPasses2.textContent = String(s2.passes);
    setBarPair(s1.passes, s2.passes, el.barPasses1, el.barPasses2);

    el.statTackles1.textContent = String(s1.tackles);
    el.statTackles2.textContent = String(s2.tackles);
    setBarPair(s1.tackles, s2.tackles, el.barTackles1, el.barTackles2);

    updateRematchUI();
  }

  function updateMatchHud(snapshot) {
    if (!snapshot) return;

    const score = snapshot.score || { 1: 0, 2: 0 };
    el.hudHomeScore.textContent = String(score[1] || 0);
    el.hudAwayScore.textContent = String(score[2] || 0);
    el.hudMatchClock.textContent = formatClock(snapshot.clockSeconds);
    el.hudRoomTag.textContent = `ROOM ${state.roomId || '-----'}`;

    if (snapshot.matchPhase === 'FINISHED') {
      el.hudHalfBadge.textContent = '경기 종료';
    } else if (snapshot.half === 2) {
      el.hudHalfBadge.textContent = '후반 2H';
    } else {
      el.hudHalfBadge.textContent = '전반 1H';
    }

    // 조작 선수 표시
    const mySlot = state.mySlot === 2 ? 2 : 1;
    const ctrlId = snapshot.controlledPlayerIds?.[mySlot];
    const ctrlPlayer = (snapshot.players || []).find((p) => p.id === ctrlId);
    if (ctrlPlayer) {
      const teamLabel = mySlot === 1 ? 'HOME' : 'AWAY';
      el.hudControlledPlayer.textContent =
        `${teamLabel} #${ctrlPlayer.number} (${ctrlPlayer.position})`;
    }
    el.hudSideNote.textContent =
      mySlot === 1 ? 'PLAYER 1 · 홈팀' : 'PLAYER 2 · 원정팀';

    // 세트피스 상단 배지
    const sp = snapshot.setPiece;
    if (sp && snapshot.matchPhase !== 'FINISHED') {
      const label = SET_PIECE_LABELS[sp.type] || '세트피스';
      const sec = Number(sp.timer || 0).toFixed(1);
      el.setPieceBadge.textContent =
        sp.slot === mySlot
          ? `${label} · 방향키 조준 후 S/W/A/D (${sec}s)`
          : `상대 ${label} 대기 중 (${sec}s)`;
      el.setPieceBadge.classList.remove('hidden');
    } else {
      el.setPieceBadge.classList.add('hidden');
    }

    // 중앙 배너 (결과창이 떠 있으면 숨김)
    if (snapshot.bannerText && snapshot.matchPhase !== 'FINISHED') {
      el.matchBannerOverlay.textContent = snapshot.bannerText;
      el.matchBannerOverlay.classList.remove('hidden');
    } else {
      el.matchBannerOverlay.classList.add('hidden');
    }

    updateResultOverlay(snapshot);
  }

  function processSoundEvents(snapshot, isReconnectJoin) {
    const events = snapshot.recentEvents;
    if (!Array.isArray(events) || events.length === 0) return;

    if (!state.eventInitialized) {
      state.eventInitialized = true;
      if (isReconnectJoin) {
        state.lastSeenEventId = events[events.length - 1].id || 0;
        return;
      }
    }

    const fresh = [];
    let maxId = state.lastSeenEventId;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev || typeof ev.id !== 'number') continue;
      if (ev.id > state.lastSeenEventId) {
        fresh.push(ev);
        if (ev.id > maxId) maxId = ev.id;
      }
    }
    state.lastSeenEventId = maxId;

    if (!sound || fresh.length === 0) return;
    // 한 틱에 밀린 이벤트가 몰려도 마지막 2개만 재생
    const toPlay = fresh.length > 2 ? fresh.slice(-2) : fresh;
    for (let i = 0; i < toPlay.length; i++) {
      sound.play(toPlay[i].type);
    }
  }

  function enterMatchMode(room, isReconnectJoin) {
    state.room = room;
    state.roomId = room.roomId;
    state.match = room.match || state.match;
    state.matchPhase = room.matchPhase || 'FIRST_HALF';
    state.rematchVotes = room.rematchVotes || { 1: false, 2: false };

    state.prevSnapshot = null;
    state.currSnapshot = null;
    state.lastSnapshotAt = 0;
    state.lastSeenEventId = 0;
    state.eventInitialized = !isReconnectJoin;
    state.lastInputSignature = '';

    setActiveView('match');
    el.resultOverlay.classList.add('hidden');
    el.matchBannerOverlay.classList.add('hidden');
    el.setPieceBadge.classList.add('hidden');
    el.chargeGaugeBox.classList.add('hidden');
    updateTeamNamesAndSwatches();
    syncToggleButtons();

    if (input) {
      input.reset();
      input.setEnabled(state.matchPhase !== 'FINISHED');
    }

    if (state.match) {
      updateMatchHud({
        matchPhase: state.matchPhase,
        half: state.match.half || 1,
        clockSeconds: state.match.clockSeconds || 0,
        score: state.match.score || { 1: 0, 2: 0 },
        controlledPlayerIds: state.match.controlledPlayerIds || {},
        bannerText: state.match.bannerText || null,
        setPiece: state.match.setPiece || null,
        stats: state.match.stats || null,
        players: state.match.players || []
      });
    }

    if (el.pitchCanvas && typeof el.pitchCanvas.focus === 'function') {
      el.pitchCanvas.focus({ preventScroll: true });
    }
    startRenderLoop();
  }

  // 스냅샷 보간 (30Hz 서버 상태 -> 60 FPS 부드러운 렌더링)
  function buildInterpolatedSnapshot(now) {
    const curr = state.currSnapshot;
    if (!curr) {
      if (!state.match) return null;
      return {
        ...state.match,
        matchPhase: state.matchPhase,
        pitch: state.match.pitch || { length: 68, width: 44, goalWidth: 9 },
        teams: state.match.teams || {}
      };
    }

    const prev = state.prevSnapshot;
    const alpha = prev ? clamp((now - state.lastSnapshotAt) / SERVER_TICK_MS, 0, 1.15) : 1;
    const baseMatch = state.match || {};
    const pitch = baseMatch.pitch || { length: 68, width: 44, goalWidth: 9 };
    const teams = baseMatch.teams || {};

    if (!prev || alpha >= 1) {
      return {
        ...curr,
        pitch,
        teams
      };
    }

    // 공 보간 (킥오프 등 큰 점프는 즉시 스냅)
    const bJump = Math.hypot(curr.ball.x - prev.ball.x, curr.ball.y - prev.ball.y);
    const ball = bJump > 10
      ? { ...curr.ball }
      : {
          ...curr.ball,
          x: prev.ball.x + (curr.ball.x - prev.ball.x) * alpha,
          y: prev.ball.y + (curr.ball.y - prev.ball.y) * alpha,
          z: prev.ball.z + (curr.ball.z - prev.ball.z) * alpha
        };

    const prevMap = new Map();
    if (Array.isArray(prev.players)) {
      for (let i = 0; i < prev.players.length; i++) {
        prevMap.set(prev.players[i].id, prev.players[i]);
      }
    }

    const players = (curr.players || []).map((p) => {
      const pp = prevMap.get(p.id);
      if (!pp) return p;
      const jump = Math.hypot(p.x - pp.x, p.y - pp.y);
      if (jump > 8) return p;
      return {
        ...p,
        x: pp.x + (p.x - pp.x) * alpha,
        y: pp.y + (p.y - pp.y) * alpha,
        facing: lerpAngle(pp.facing || 0, p.facing || 0, alpha)
      };
    });

    return {
      ...curr,
      pitch,
      teams,
      ball,
      players
    };
  }

  // 캔버스 DPR 크기 동기화
  function ensurePitchCanvasSize() {
    if (!el.pitchCanvas) return { w: 0, h: 0, dpr: 1 };
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = el.pitchCanvas.getBoundingClientRect();
    const cssW = Math.round(rect.width) || el.canvasWrapper.clientWidth || 800;
    const cssH = Math.round(rect.height) || el.canvasWrapper.clientHeight || 450;
    const targetW = Math.max(200, Math.round(cssW * dpr));
    const targetH = Math.max(150, Math.round(cssH * dpr));

    if (el.pitchCanvas.width !== targetW || el.pitchCanvas.height !== targetH) {
      el.pitchCanvas.width = targetW;
      el.pitchCanvas.height = targetH;
      if (renderer && typeof renderer.resize === 'function') {
        try { renderer.resize(cssW, cssH, dpr); } catch (e) { /* 무시 */ }
      }
    }
    return { w: cssW, h: cssH, dpr };
  }

  // 예비 2D 축구장 렌더러 (기존 renderer.js 시그니처 불일치 시 자동 전환)
  function fallbackRenderPitch(ctx, w, h, dpr, snap, opts) {
    if (!ctx || !snap) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pitch = snap.pitch || { length: 68, width: 44, goalWidth: 9 };
    const halfL = pitch.length * 0.5;
    const halfW = pitch.width * 0.5;
    const flip = Boolean(opts.flipSides);

    // 배경 외곽 트랙
    ctx.fillStyle = '#0f3d23';
    ctx.fillRect(0, 0, w, h);

    // 카메라 스케일 및 중심
    const fitScale = Math.min((w - 56) / (pitch.length + 5), (h - 46) / (pitch.width + 4));
    let scale = fitScale;
    let camX = 0;
    let camY = 0;

    if (opts.cameraMode === 'broadcast') {
      scale = fitScale * 1.24;
      const ballX = (flip ? -1 : 1) * (snap.ball?.x || 0);
      const ballY = (flip ? -1 : 1) * (snap.ball?.y || 0);
      camX = clamp(ballX * 0.38, -halfL * 0.35, halfL * 0.35);
      camY = clamp(ballY * 0.32, -halfW * 0.28, halfW * 0.28);
    }

    const toSX = (wx) => w * 0.5 + (((flip ? -wx : wx) - camX) * scale);
    const toSY = (wy) => h * 0.5 + (((flip ? -wy : wy) - camY) * scale);

    const left = toSX(-halfL);
    const right = toSX(halfL);
    const top = toSY(-halfW);
    const bottom = toSY(halfW);
    const fieldW = right - left;
    const fieldH = bottom - top;

    // 잔디 줄무늬
    const stripes = 12;
    const sw = fieldW / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#1d7a3c' : '#186a34';
      ctx.fillRect(left + i * sw, top, sw + 0.5, fieldH);
    }

    // 라인
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, fieldW, fieldH);

    // 하프라인 & 센터 서클
    const midX = toSX(0);
    const midY = toSY(0);
    ctx.beginPath();
    ctx.moveTo(midX, top);
    ctx.lineTo(midX, bottom);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(midX, midY, 6.2 * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(midX, midY, Math.max(2.5, 0.32 * scale), 0, Math.PI * 2);
    ctx.fill();

    // 페널티 박스
    const penL = 10.5 * scale;
    const penH = 21 * scale;
    ctx.strokeRect(left, midY - penH * 0.5, penL, penH);
    ctx.strokeRect(right - penL, midY - penH * 0.5, penL, penH);

    // 골문
    const goalHalf = pitch.goalWidth * 0.5;
    const goalDepth = 1.9 * scale;
    const gyTop = toSY(-goalHalf);
    const gyH = toSY(goalHalf) - gyTop;
    ctx.fillStyle = 'rgba(248, 250, 252, 0.16)';
    ctx.fillRect(left - goalDepth, gyTop, goalDepth, gyH);
    ctx.fillRect(right, gyTop, goalDepth, gyH);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(left - goalDepth, gyTop, goalDepth, gyH);
    ctx.strokeRect(right, gyTop, goalDepth, gyH);

    // 선수 렌더링
    const homeColor = pickTeamColor(snap.teams?.[1], '#2563eb');
    const awayColor = pickTeamColor(snap.teams?.[2], '#ef4444');
    const mySlot = opts.mySlot === 2 ? 2 : 1;
    const myCtrlId = snap.controlledPlayerIds?.[mySlot];
    const oppCtrlId = snap.controlledPlayerIds?.[mySlot === 1 ? 2 : 1];

    const players = snap.players || [];
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const sx = toSX(p.x);
      const sy = toSY(p.y);
      const pr = Math.max(8, 0.62 * scale);
      const isMyCtrl = p.id === myCtrlId;
      const isOppCtrl = p.id === oppCtrlId;
      const isGk = String(p.position || '').toUpperCase() === 'GK';

      // 바닥 그림자
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + pr * 0.72, pr * 0.9, pr * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      // 조작 커서 링 & 삼각형
      if (isMyCtrl) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(sx, sy, pr + 4.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(sx, sy - pr - 7);
        ctx.lineTo(sx - 5.5, sy - pr - 15);
        ctx.lineTo(sx + 5.5, sy - pr - 15);
        ctx.closePath();
        ctx.fill();
      } else if (isOppCtrl) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, pr + 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 바라보는 방향 표시
      const ang = flip ? p.facing + Math.PI : p.facing;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(sx + Math.cos(ang) * (pr + 2), sy + Math.sin(ang) * (pr + 2), 2.5, 0, Math.PI * 2);
      ctx.fill();

      // 유니폼 원형
      ctx.fillStyle = p.slot === 1 ? homeColor : awayColor;
      ctx.beginPath();
      ctx.arc(sx, sy, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isGk ? '#fbbf24' : '#ffffff';
      ctx.lineWidth = isGk ? 2.4 : 1.5;
      ctx.stroke();

      // 등번호
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(9, Math.round(pr * 0.95))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.number ?? ''), sx, sy + 0.5);

      // 선수 이름
      if (opts.showNames) {
        const text = p.label || `${p.position}`;
        ctx.font = '600 10px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        const tw = ctx.measureText(text).width + 6;
        ctx.fillRect(sx - tw * 0.5, sy + pr + 3, tw, 13);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(text, sx, sy + pr + 9.5);
      }
    }

    // 공 렌더링 (높이에 따른 그림자 분리 & 확대)
    if (snap.ball) {
      const bz = Math.max(0, snap.ball.z || 0);
      const bx = toSX(snap.ball.x);
      const by = toSY(snap.ball.y);
      const br = Math.max(4.5, 0.34 * scale) + Math.min(4.5, bz * 0.8);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(bx, by + 2, br * 0.85, br * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const liftY = by - bz * scale * 0.65;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, liftY, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  function renderPitchFrame(snap, dt, w, h, dpr) {
    const opts = {
      mySlot: state.mySlot || 1,
      showNames: state.showNames,
      cameraMode: state.cameraMode,
      flipSides: state.flipSides,
      camera
    };

    if (camera) {
      try {
        if (typeof camera.setMode === 'function') camera.setMode(state.cameraMode);
        if (typeof camera.update === 'function') {
          camera.update(snap.ball || { x: 0, y: 0 }, dt, w, h, snap.pitch);
        }
      } catch (e) {
        // 기존 camera.js 시그니처 불일치 시 무시
      }
    }

    if (renderer && typeof renderer.render === 'function' && state.rendererMode !== 'fallback') {
      if (typeof renderer.setShowNames === 'function') {
        try { renderer.setShowNames(state.showNames); } catch (e) { /* 무시 */ }
      }

      const tryCall = (mode) => {
        if (mode === 'opts') renderer.render(snap, opts);
        else if (mode === 'cam_opts') renderer.render(snap, camera, opts);
        else if (mode === 'match_only') renderer.render(snap);
      };

      if (state.rendererMode) {
        try {
          tryCall(state.rendererMode);
          return;
        } catch (e) {
          state.rendererMode = 'fallback';
        }
      } else {
        const order = renderer.render.length >= 3
          ? ['cam_opts', 'opts', 'match_only']
          : ['opts', 'cam_opts', 'match_only'];
        for (let i = 0; i < order.length; i++) {
          try {
            tryCall(order[i]);
            state.rendererMode = order[i];
            return;
          } catch (e) {
            // 다음 시그니처 시도
          }
        }
        state.rendererMode = 'fallback';
      }
    }

    fallbackRenderPitch(pitchCtx, w, h, dpr, snap, opts);
  }

  function updateChargeGauge(sampled) {
    const canShow =
      state.matchPhase !== 'FINISHED' &&
      sampled &&
      sampled.chargingAction;

    if (!canShow) {
      el.chargeGaugeBox.classList.add('hidden');
      return;
    }

    el.chargeLabel.textContent = CHARGE_LABELS[sampled.chargingAction] || 'POWER';
    el.chargeFill.style.width = `${Math.round(clamp(sampled.chargePower || 0, 0, 1) * 100)}%`;
    el.chargeGaugeBox.classList.remove('hidden');
  }

  function maybeSendInput(sampled, now) {
    if (!state.connected || !state.roomId || state.matchPhase === 'FINISHED') return;

    const sig = `${sampled.moveX.toFixed(2)},${sampled.moveY.toFixed(2)},${sampled.sprint ? 1 : 0},${sampled.qMod ? 1 : 0},${sampled.zMod ? 1 : 0},${sampled.jockey ? 1 : 0}`;
    const changed = sig !== state.lastInputSignature;
    const due = now - state.lastInputSentAt >= INPUT_SEND_INTERVAL_MS;

    if (changed || due) {
      state.lastInputSignature = sig;
      state.lastInputSentAt = now;
      socket.emit('player_input', {
        moveX: sampled.moveX,
        moveY: sampled.moveY,
        sprint: sampled.sprint,
        qMod: sampled.qMod,
        zMod: sampled.zMod,
        jockey: sampled.jockey
      });
    }
  }

  function renderLoop(now) {
    if (!state.renderLoopRunning) return;
    requestAnimationFrame(renderLoop);

    const dt = state.lastFrameTime ? Math.min((now - state.lastFrameTime) / 1000, 0.05) : 0.016;
    state.lastFrameTime = now;

    // FPS 표시 갱신
    state.fpsFrames += 1;
    if (!state.fpsUpdatedAt) state.fpsUpdatedAt = now;
    if (now - state.fpsUpdatedAt >= 500) {
      const fps = Math.round((state.fpsFrames * 1000) / (now - state.fpsUpdatedAt));
      el.fpsCounter.textContent = `${fps} FPS`;
      state.fpsFrames = 0;
      state.fpsUpdatedAt = now;
    }

    if (el.matchView.classList.contains('hidden')) return;

    // 입력 샘플링 & 서버 전송
    if (input) {
      const sampled = input.sample(state.flipSides);
      updateChargeGauge(sampled);
      maybeSendInput(sampled, now);

      const pendingAction = input.consumePendingAction();
      if (pendingAction && state.connected && state.matchPhase !== 'FINISHED') {
        socket.emit('player_action', pendingAction);
      }
    }

    // 캔버스 & 미니맵 렌더링
    const snap = buildInterpolatedSnapshot(now);
    if (!snap) return;

    const { w, h, dpr } = ensurePitchCanvasSize();
    if (w > 0 && h > 0) {
      renderPitchFrame(snap, dt, w, h, dpr);
    }

    if (minimap && state.minimapVisible && state.matchPhase !== 'FINISHED') {
      minimap.render(snap, {
        pitch: snap.pitch,
        teams: snap.teams,
        mySlot: state.mySlot || 1,
        flipSides: state.flipSides
      });
    }
  }

  function startRenderLoop() {
    if (state.renderLoopRunning) return;
    state.renderLoopRunning = true;
    state.lastFrameTime = performance.now();
    requestAnimationFrame(renderLoop);
  }

  // ===== UI 버튼 이벤트 =====
  el.createRoomBtn.addEventListener('click', () => {
    if (sound) sound.unlock();
    hideAlert();
    socket.emit('create_room', { playerToken });
  });

  el.joinRoomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (sound) sound.unlock();
    const raw = el.roomCodeInput.value.trim();
    if (!raw) {
      showAlert('방 번호 또는 초대 링크를 입력해 주세요.', 'warning');
      return;
    }
    hideAlert();
    socket.emit('join_room', { roomId: raw, playerToken });
  });

  el.copyInviteBtn.addEventListener('click', async () => {
    const link = el.inviteLinkInput.value;
    if (!link) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        el.inviteLinkInput.select();
        document.execCommand('copy');
      }
      showAlert('초대 링크가 복사되었습니다! 친구에게 보내 주세요.', 'success', 2500);
    } catch (e) {
      el.inviteLinkInput.select();
      showAlert('복사 버튼을 지원하지 않는 환경입니다. 링크를 직접 복사해 주세요.', 'warning');
    }
  });

  el.toggleReadyBtn.addEventListener('click', () => {
    if (sound) sound.unlock();
    if (!state.roomId) return;
    socket.emit('toggle_ready', { roomId: state.roomId, playerToken });
  });

  el.startMatchBtn.addEventListener('click', () => {
    if (sound) sound.unlock();
    if (!state.roomId) return;
    socket.emit('start_match', { roomId: state.roomId, playerToken });
  });

  el.leaveRoomBtn.addEventListener('click', () => {
    if (state.roomId) {
      socket.emit('leave_room', { roomId: state.roomId, playerToken });
    }
    state.roomId = null;
    state.mySlot = null;
    state.room = null;
    state.match = null;
    if (input) input.setEnabled(false);
    safeUpdateUrl('/');
    setActiveView('lobby');
  });

  function requestReturnToLobby() {
    if (sound) sound.unlock();
    if (!state.roomId) return;
    socket.emit('return_to_lobby', { roomId: state.roomId, playerToken });
  }

  el.backToLobbyBtn.addEventListener('click', requestReturnToLobby);
  el.resultBackLobbyBtn.addEventListener('click', requestReturnToLobby);

  el.rematchBtn.addEventListener('click', () => {
    if (sound) sound.unlock();
    if (!state.roomId) return;
    socket.emit('request_rematch', { roomId: state.roomId, playerToken });
  });

  el.toggleSoundBtn.addEventListener('click', () => {
    if (!sound) return;
    sound.toggle();
    syncToggleButtons();
  });

  el.toggleMinimapBtn.addEventListener('click', () => {
    state.minimapVisible = !state.minimapVisible;
    syncToggleButtons();
  });

  el.toggleCameraModeBtn.addEventListener('click', () => {
    state.cameraMode = state.cameraMode === 'broadcast' ? 'full' : 'broadcast';
    syncToggleButtons();
  });

  el.toggleNamesBtn.addEventListener('click', () => {
    state.showNames = !state.showNames;
    syncToggleButtons();
  });

  // 경기장 클릭 시 키보드 포커스 확보 & 사운드 잠금 해제
  if (el.canvasWrapper) {
    el.canvasWrapper.addEventListener('pointerdown', () => {
      if (sound) sound.unlock();
      if (el.pitchCanvas && typeof el.pitchCanvas.focus === 'function') {
        el.pitchCanvas.focus({ preventScroll: true });
      }
    });
  }

  // 탭 전환/창 포커스 이탈 시 달리기 멈춤 전송
  window.addEventListener('blur', () => {
    if (state.connected && state.roomId && state.room?.status === 'STARTED') {
      state.lastInputSignature = '';
      socket.emit('player_input', {
        moveX: 0, moveY: 0, sprint: false, qMod: false, zMod: false, jockey: false
      });
    }
  });

  // ===== Socket.io 수신 이벤트 =====
  socket.on('connect', () => {
    state.connected = true;
    updateServerBadge('connected', '서버 연결됨');
    el.createRoomBtn.disabled = false;
    el.joinRoomBtn.disabled = false;

    if (state.roomId) {
      socket.emit('join_room', { roomId: state.roomId, playerToken });
    } else if (state.pendingInviteRoomId) {
      const targetId = state.pendingInviteRoomId;
      state.pendingInviteRoomId = null;
      socket.emit('join_room', { roomId: targetId, playerToken });
    }
  });

  socket.on('disconnect', () => {
    state.connected = false;
    updateServerBadge('disconnected', '연결 끊김 · 재연결 중');
    el.createRoomBtn.disabled = true;
    el.joinRoomBtn.disabled = true;
  });

  socket.on('connect_error', () => {
    updateServerBadge('disconnected', '서버 깨우는 중...');
  });

  socket.on('room_joined', ({ mySlot, room, reconnected }) => {
    hideAlert();
    state.mySlot = mySlot;
    state.roomId = room.roomId;
    state.room = room;
    state.match = room.match || null;
    state.matchPhase = room.matchPhase || null;
    state.rematchVotes = room.rematchVotes || { 1: false, 2: false };
    safeUpdateUrl(`/room/${room.roomId}`);

    if (room.status === 'STARTED') {
      enterMatchMode(room, Boolean(reconnected));
      if (reconnected) {
        showAlert('경기에 다시 연결되었습니다!', 'success', 2500);
      }
    } else {
      if (input) input.setEnabled(false);
      setActiveView('room');
      renderRoomView();
    }
  });

  socket.on('room_updated', (room) => {
    state.room = room;
    state.rematchVotes = room.rematchVotes || state.rematchVotes;
    if (room.status === 'WAITING') {
      if (!el.roomView.classList.contains('hidden')) {
        renderRoomView();
      }
    } else if (state.matchPhase === 'FINISHED') {
      updateRematchUI();
    }
  });

  socket.on('match_started', ({ room, rematch }) => {
    hideAlert();
    if (rematch) {
      showAlert('재경기가 시작되었습니다!', 'success', 2200);
    }
    enterMatchMode(room, false);
  });

  socket.on('match_state', (snapshot) => {
    if (!snapshot || el.matchView.classList.contains('hidden')) return;

    state.prevSnapshot = state.currSnapshot;
    state.currSnapshot = snapshot;
    state.lastSnapshotAt = performance.now();
    state.matchPhase = snapshot.matchPhase;
    if (snapshot.rematchVotes) state.rematchVotes = snapshot.rematchVotes;

    if (input) {
      input.setEnabled(snapshot.matchPhase !== 'FINISHED');
    }

    processSoundEvents(snapshot, false);
    updateMatchHud(snapshot);
  });

  socket.on('rematch_updated', ({ rematchVotes, requestedBy }) => {
    state.rematchVotes = rematchVotes || { 1: false, 2: false };
    if (requestedBy && requestedBy !== state.mySlot) {
      showAlert("상대방이 '바로 재경기'를 요청했습니다!", 'info', 3000);
    }
    updateRematchUI();
  });

  socket.on('returned_to_lobby', (room) => {
    state.room = room;
    state.match = null;
    state.matchPhase = null;
    state.currSnapshot = null;
    state.prevSnapshot = null;
    state.rematchVotes = { 1: false, 2: false };
    if (input) {
      input.reset();
      input.setEnabled(false);
    }
    el.resultOverlay.classList.add('hidden');
    el.chargeGaugeBox.classList.add('hidden');
    setActiveView('room');
    renderRoomView();
    showAlert('대기실로 복귀했습니다.', 'info', 2500);
  });

  socket.on('opponent_joined', () => {
    showAlert('상대방이 경기방에 입장했습니다!', 'success', 2500);
  });

  socket.on('opponent_left', () => {
    showAlert('상대방이 방을 나갔습니다.', 'warning', 3500);
    if (state.matchPhase === 'FINISHED') updateRematchUI();
  });

  socket.on('opponent_disconnected', ({ graceSeconds }) => {
    showAlert(`상대방 연결이 일시적으로 끊겼습니다. (${graceSeconds}초간 재접속 대기)`, 'warning', 4500);
    if (state.matchPhase === 'FINISHED') updateRematchUI();
  });

  socket.on('opponent_reconnected', () => {
    showAlert('상대방이 다시 접속했습니다!', 'success', 2500);
    if (state.matchPhase === 'FINISHED') updateRematchUI();
  });

  socket.on('session_replaced', ({ message }) => {
    if (input) input.setEnabled(false);
    showAlert(message || '다른 탭에서 접속해 현재 탭 연결이 종료되었습니다.', 'error', 0);
  });

  socket.on('room_error', ({ code, message }) => {
    showAlert(message || '요청을 처리하지 못했습니다.', 'error', 4000);
    if (code === 'ROOM_NOT_FOUND' || code === 'ROOM_FULL') {
      state.pendingInviteRoomId = null;
      safeUpdateUrl('/');
      setActiveView('lobby');
    }
  });

  // 초기 버튼 상태 반영
  syncToggleButtons();
  setActiveView('lobby');
})();
