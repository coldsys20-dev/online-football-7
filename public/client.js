// ONLINE FOOTBALL 7 — 메인 클라이언트 컨트롤러 (5단계 수정: 내장 2D 렌더러 안정화)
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

  function getSafePitch(rawPitch) {
    const rp = rawPitch || {};
    const length = Number(rp.length);
    const width = Number(rp.width);
    const goalWidth = Number(rp.goalWidth);
    return {
      length: Number.isFinite(length) && length > 10 ? length : 68,
      width: Number.isFinite(width) && width > 10 ? width : 44,
      goalWidth: Number.isFinite(goalWidth) && goalWidth > 2 ? goalWidth : 9
    };
  }

  function setBarPair(v1, v2, leftEl, rightEl) {
    const total = v1 + v2;
    const p1 = total > 0 ? Math.round((v1 / total) * 100) : 50;
    const p2 = 100 - p1;
    if (leftEl) leftEl.style.width = `${p1}%`;
    if (rightEl) rightEl.style.width = `${p2}%`;
  }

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

    camX: 0,
    camY: 0,
    camScale: 0,

    lastInputSentAt: 0,
    lastInputSignature: '',
    renderLoopRunning: false,
    lastFrameTime: 0,
    fpsFrames: 0,
    fpsUpdatedAt: 0,
    alertTimer: null
  };

  const input = window.OF7Input ? new window.OF7Input() : null;
  const sound = window.OF7Sound ? new window.OF7Sound() : null;
  const minimap = window.OF7Minimap && el.minimapCanvas ? new window.OF7Minimap(el.minimapCanvas) : null;
  const pitchCtx = el.pitchCanvas ? el.pitchCanvas.getContext('2d') : null;

  const socket = io({
    transports: ['websocket', 'polling']
  });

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
    state.camX = 0;
    state.camY = 0;
    state.camScale = 0;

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

  function buildInterpolatedSnapshot(now) {
    const curr = state.currSnapshot;
    const baseMatch = state.match || {};
    const pitch = getSafePitch(baseMatch.pitch);
    const teams = baseMatch.teams || {};

    if (!curr) {
      if (!state.match) return null;
      return {
        ...state.match,
        matchPhase: state.matchPhase,
        pitch,
        teams
      };
    }

    const prev = state.prevSnapshot;
    const alpha = prev ? clamp((now - state.lastSnapshotAt) / SERVER_TICK_MS, 0, 1.15) : 1;

    if (!prev || !prev.ball || !curr.ball || alpha >= 1) {
      return {
        ...curr,
        pitch,
        teams
      };
    }

    const cx = Number(curr.ball.x) || 0;
    const cy = Number(curr.ball.y) || 0;
    const cz = Number(curr.ball.z) || 0;
    const px = Number(prev.ball.x) || 0;
    const py = Number(prev.ball.y) || 0;
    const pz = Number(prev.ball.z) || 0;
    const bJump = Math.hypot(cx - px, cy - py);
    const ball = bJump > 10
      ? { ...curr.ball, x: cx, y: cy, z: cz }
      : {
          ...curr.ball,
          x: px + (cx - px) * alpha,
          y: py + (cy - py) * alpha,
          z: pz + (cz - pz) * alpha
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
      const curX = Number(p.x) || 0;
      const curY = Number(p.y) || 0;
      const prvX = Number(pp.x) || 0;
      const prvY = Number(pp.y) || 0;
      if (Math.hypot(curX - prvX, curY - prvY) > 8) return p;
      return {
        ...p,
        x: prvX + (curX - prvX) * alpha,
        y: prvY + (curY - prvY) * alpha,
        facing: lerpAngle(Number(pp.facing) || 0, Number(p.facing) || 0, alpha)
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

  function ensurePitchCanvasSize() {
    if (!el.pitchCanvas) return { w: 0, h: 0, dpr: 1 };
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const wrapper = el.canvasWrapper;
    const rect = wrapper ? wrapper.getBoundingClientRect() : el.pitchCanvas.getBoundingClientRect();
    const cssW = Math.round(rect.width) || (wrapper ? wrapper.clientWidth : 0) || 800;
    const cssH = Math.round(rect.height) || (wrapper ? wrapper.clientHeight : 0) || 450;
    const targetW = Math.max(200, Math.round(cssW * dpr));
    const targetH = Math.max(150, Math.round(cssH * dpr));

    if (el.pitchCanvas.width !== targetW || el.pitchCanvas.height !== targetH) {
      el.pitchCanvas.width = targetW;
      el.pitchCanvas.height = targetH;
    }
    return { w: cssW, h: cssH, dpr };
  }

  // 검증된 내장 2D 경기장 렌더러 (크롬북 최적화)
  function renderPitchCanvas(ctx, w, h, dpr, snap, dt) {
    if (!ctx || !snap) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pitch = getSafePitch(snap.pitch);
    const halfL = pitch.length * 0.5;
    const halfW = pitch.width * 0.5;
    const flip = Boolean(state.flipSides);

    // 배경 외곽 (스타디움 트랙 느낌)
    ctx.fillStyle = '#0d2b1c';
    ctx.fillRect(0, 0, w, h);

    // 부드러운 카메라 추적 (중계 시점 / 전체 보기)
    const fitScale = Math.min((w - 58) / (pitch.length + 6), (h - 46) / (pitch.width + 5));
    const safeFit = Number.isFinite(fit
