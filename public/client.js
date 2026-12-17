// ONLINE FOOTBALL 7 — 메인 클라이언트 컨트롤러
(function () {
  const TOKEN_KEY = 'of7_player_token';
  const INPUT_INTERVAL_MS = 33;
  const SERVER_TICK_MS = 1000 / 30;
  const SET_PIECE_LABELS = { THROW_IN: '스로인', CORNER: '코너킥', GOAL_KICK: '골킥' };
  const CHARGE_LABELS = { SHOOT: 'SHOOT', PASS_SHORT: 'PASS', PASS_THROUGH: 'THROUGH', PASS_LOB: 'LOB / CROSS' };

  const id = (s) => document.getElementById(s);
  const el = {
    fpsCounter: id('fpsCounter'), serverStatusBadge: id('serverStatusBadge'), serverStatusText: id('serverStatusText'),
    alertBanner: id('alertBanner'), lobbyView: id('lobbyView'), createRoomBtn: id('createRoomBtn'),
    joinRoomForm: id('joinRoomForm'), roomCodeInput: id('roomCodeInput'), joinRoomBtn: id('joinRoomBtn'),
    roomView: id('roomView'), displayRoomId: id('displayRoomId'), mySlotBadge: id('mySlotBadge'),
    leaveRoomBtn: id('leaveRoomBtn'), inviteLinkInput: id('inviteLinkInput'), copyInviteBtn: id('copyInviteBtn'),
    player1Card: id('player1Card'), p1MeTag: id('p1MeTag'), p1ConnDot: id('p1ConnDot'), p1ConnText: id('p1ConnText'), p1ReadyBadge: id('p1ReadyBadge'),
    player2Card: id('player2Card'), p2MeTag: id('p2MeTag'), p2ConnDot: id('p2ConnDot'), p2ConnText: id('p2ConnText'), p2ReadyBadge: id('p2ReadyBadge'),
    toggleReadyBtn: id('toggleReadyBtn'), startMatchBtn: id('startMatchBtn'), startHintText: id('startHintText'),
    matchView: id('matchView'), hudHomeName: id('hudHomeName'), hudHomeScore: id('hudHomeScore'),
    hudHalfBadge: id('hudHalfBadge'), hudMatchClock: id('hudMatchClock'), hudRoomTag: id('hudRoomTag'),
    hudAwayScore: id('hudAwayScore'), hudAwayName: id('hudAwayName'), canvasWrapper: id('canvasWrapper'),
    pitchCanvas: id('pitchCanvas'), setPieceBadge: id('setPieceBadge'), matchBannerOverlay: id('matchBannerOverlay'),
    chargeGaugeBox: id('chargeGaugeBox'), chargeLabel: id('chargeLabel'), chargeFill: id('chargeFill'),
    minimapContainer: id('minimapContainer'), minimapCanvas: id('minimapCanvas'),
    resultOverlay: id('resultOverlay'), resultSubtitle: id('resultSubtitle'), resultTitle: id('resultTitle'),
    resultHomeName: id('resultHomeName'), resultHomeScore: id('resultHomeScore'),
    resultAwayScore: id('resultAwayScore'), resultAwayName: id('resultAwayName'),
    statPoss1: id('statPoss1'), statPoss2: id('statPoss2'), barPoss1: id('barPoss1'), barPoss2: id('barPoss2'),
    statShots1: id('statShots1'), statShots2: id('statShots2'), barShots1: id('barShots1'), barShots2: id('barShots2'),
    statPasses1: id('statPasses1'), statPasses2: id('statPasses2'), barPasses1: id('barPasses1'), barPasses2: id('barPasses2'),
    statTackles1: id('statTackles1'), statTackles2: id('statTackles2'), barTackles1: id('barTackles1'), barTackles2: id('barTackles2'),
    rematchStatusText: id('rematchStatusText'), rematchBtn: id('rematchBtn'), resultBackLobbyBtn: id('resultBackLobbyBtn'),
    hudControlledPlayer: id('hudControlledPlayer'), hudSideNote: id('hudSideNote'),
    toggleSoundBtn: id('toggleSoundBtn'), toggleMinimapBtn: id('toggleMinimapBtn'),
    toggleCameraModeBtn: id('toggleCameraModeBtn'), toggleNamesBtn: id('toggleNamesBtn'), backToLobbyBtn: id('backToLobbyBtn')
  };

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const lerpAngle = (a, b, t) => {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  };
  const formatClock = (sec) => {
    const t = Math.max(0, Math.floor(Number(sec) || 0));
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  const pickTeamColor = (team, fallback) =>
    (team && (team.primaryColor || team.kitColor || team.color || team.jerseyColor)) || fallback;
  const getSafePitch = (rp) => ({
    length: Number(rp?.length) > 10 ? Number(rp.length) : 68,
    width: Number(rp?.width) > 10 ? Number(rp.width) : 44,
    goalWidth: Number(rp?.goalWidth) > 2 ? Number(rp.goalWidth) : 9
  });
  const setBarPair = (v1, v2, leftEl, rightEl) => {
    const total = v1 + v2;
    const p1 = total > 0 ? Math.round((v1 / total) * 100) : 50;
    if (leftEl) leftEl.style.width = `${p1}%`;
    if (rightEl) rightEl.style.width = `${100 - p1}%`;
  };
  const getOrCreateToken = () => {
    try {
      let tk = window.sessionStorage.getItem(TOKEN_KEY);
      if (!tk) {
        tk = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
        window.sessionStorage.setItem(TOKEN_KEY, tk);
      }
      return tk;
    } catch (e) {
      return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
  };
  const extractRoomId = () => {
    const m = window.location.pathname.match(/^\/room\/([A-Za-z0-9]+)/i);
    return m ? m[1].toUpperCase() : null;
  };
  const safeUpdateUrl = (path) => {
    try { if (window.location.pathname !== path) window.history.replaceState(null, '', path); } catch (e) {}
  };

  const playerToken = getOrCreateToken();
  const state = {
    connected: false, roomId: null, mySlot: null, room: null, match: null, matchPhase: null,
    rematchVotes: { 1: false, 2: false }, pendingInviteRoomId: extractRoomId(),
    prevSnapshot: null, currSnapshot: null, lastSnapshotAt: 0, lastSeenEventId: 0, eventInitialized: false,
    cameraMode: 'broadcast', showNames: true, minimapVisible: true, flipSides: false,
    camX: 0, camY: 0, camScale: 0,
    lastInputSentAt: 0, lastInputSig: '', renderLoopRunning: false,
    lastFrameTime: 0, fpsFrames: 0, fpsUpdatedAt: 0, alertTimer: null
  };

  const input = window.OF7Input ? new window.OF7Input() : null;
  const sound = window.OF7Sound ? new window.OF7Sound() : null;
  const minimap = window.OF7Minimap && el.minimapCanvas ? new window.OF7Minimap(el.minimapCanvas) : null;
  const pitchCtx = el.pitchCanvas ? el.pitchCanvas.getContext('2d') : null;
  const socket = io({ transports: ['websocket', 'polling'] });

  function showAlert(msg, type = 'info', ms = 3500) {
    if (!el.alertBanner) return;
    if (state.alertTimer) clearTimeout(state.alertTimer);
    el.alertBanner.textContent = msg;
    el.alertBanner.className = `alert-banner ${type}`;
    if (ms > 0) state.alertTimer = setTimeout(() => el.alertBanner.classList.add('hidden'), ms);
  }
  function hideAlert() {
    if (state.alertTimer) clearTimeout(state.alertTimer);
    if (el.alertBanner) el.alertBanner.classList.add('hidden');
  }
  function setActiveView(name) {
    el.lobbyView.classList.toggle('hidden', name !== 'lobby');
    el.roomView.classList.toggle('hidden', name !== 'room');
    el.matchView.classList.toggle('hidden', name !== 'match');
    el.fpsCounter.classList.toggle('hidden', name !== 'match');
  }
  function updateServerBadge(cls, text) {
    el.serverStatusBadge.className = `connection-badge ${cls}`;
    el.serverStatusText.textContent = text;
  }
  function syncToggleButtons() {
    if (el.toggleSoundBtn && sound) {
      const on = sound.isEnabled();
      el.toggleSoundBtn.textContent = `효과음: ${on ? 'ON' : 'OFF'}`;
      el.toggleSoundBtn.classList.toggle('btn-secondary', on);
      el.toggleSoundBtn.classList.toggle('btn-ghost', !on);
    }
    if (el.toggleMinimapBtn) {
      el.toggleMinimapBtn.textContent = `미니맵: ${state.minimapVisible ? 'ON' : 'OFF'}`;
      el.toggleMinimapBtn.classList.toggle('btn-secondary', state.minimapVisible);
      el.toggleMinimapBtn.classList.toggle('btn-ghost', !state.minimapVisible);
    }
    el.minimapContainer.classList.toggle('hidden', !state.minimapVisible);
    el.toggleCameraModeBtn.textContent = state.cameraMode === 'full' ? '카메라: 전체 보기' : '카메라: 중계 시점';
    el.toggleNamesBtn.textContent = `선수 이름: ${state.showNames ? 'ON' : 'OFF'}`;
  }

  function updatePlayerCard(slot, player) {
    const isP1 = slot === 1;
    const card = isP1 ? el.player1Card : el.player2Card;
    const meTag = isP1 ? el.p1MeTag : el.p2MeTag;
    const dot = isP1 ? el.p1ConnDot : el.p2ConnDot;
    const txt = isP1 ? el.p1ConnText : el.p2ConnText;
    const badge = isP1 ? el.p1ReadyBadge : el.p2ReadyBadge;
    const isMe = state.mySlot === slot;

    meTag.classList.toggle('hidden', !isMe);
    card.classList.toggle('is-me', isMe);
    if (!player) {
      dot.className = 'status-dot offline';
      txt.textContent = isP1 ? '접속 대기 중' : '상대방 입장 대기 중...';
      badge.className = 'ready-badge not-ready';
      badge.textContent = '미입장';
      card.classList.remove('is-ready');
      return;
    }
    dot.className = `status-dot ${player.reconnecting ? 'reconnecting' : player.connected ? 'online' : 'offline'}`;
    txt.textContent = player.reconnecting ? '재접속 대기 중...' : player.connected ? (isMe ? '접속됨 (나)' : '접속됨') : '연결 끊김';
    badge.className = `ready-badge ${player.ready ? 'ready' : 'not-ready'}`;
    badge.textContent = player.ready ? '준비 완료' : '준비 대기';
    card.classList.toggle('is-ready', Boolean(player.ready));
  }

  function renderRoomView() {
    if (!state.room) return;
    const r = state.room;
    el.displayRoomId.textContent = r.roomId;
    el.inviteLinkInput.value = `${window.location.origin}/room/${r.roomId}`;
    el.mySlotBadge.textContent = state.mySlot === 1 ? '내 위치: PLAYER 1 (HOME)' : state.mySlot === 2 ? '내 위치: PLAYER 2 (AWAY)' : '내 위치 확인 중';
    updatePlayerCard(1, r.players[1]);
    updatePlayerCard(2, r.players[2]);

    const me = state.mySlot ? r.players[state.mySlot] : null;
    const myReady = Boolean(me && me.ready);
    el.toggleReadyBtn.textContent = myReady ? '준비 해제' : '준비 완료';
    el.toggleReadyBtn.classList.toggle('active', myReady);
    el.toggleReadyBtn.disabled = !state.connected || !me;

    const p1 = r.players[1], p2 = r.players[2];
    const bothOn = Boolean(p1 && p2 && p1.connected && p2.connected);
    const bothReady = Boolean(bothOn && p1.ready && p2.ready);
    el.startMatchBtn.disabled = !bothReady;
    el.startHintText.textContent = !bothOn
      ? '상대방이 초대 링크로 입장하면 경기를 준비할 수 있습니다.'
      : !bothReady ? "두 플레이어 모두 '준비 완료'를 누르면 경기 시작 버튼이 활성화됩니다."
      : "양쪽 모두 준비 완료! '경기 시작' 버튼을 눌러 킥오프하세요.";
  }

  function updateTeamNamesAndSwatches() {
    const teams = state.match?.teams || {};
    const hName = teams[1]?.name || 'HOME TEAM';
    const aName = teams[2]?.name || 'AWAY TEAM';
    el.hudHomeName.textContent = hName;
    el.hudAwayName.textContent = aName;
    el.resultHomeName.textContent = hName;
    el.resultAwayName.textContent = aName;
    document.documentElement.style.setProperty('--home', pickTeamColor(teams[1], '#2563eb'));
    document.documentElement.style.setProperty('--away', pickTeamColor(teams[2], '#ef4444'));
  }

  function updateRematchUI() {
    const v = state.rematchVotes || { 1: false, 2: false };
    const me = state.mySlot === 2 ? 2 : 1;
    const opp = me === 1 ? 2 : 1;
    if (!state.room?.players?.[opp]?.connected) {
      el.rematchBtn.disabled = true;
      el.rematchBtn.textContent = '상대 오프라인';
      el.rematchStatusText.textContent = '상대방 연결이 끊겨 재경기할 수 없습니다. 대기실로 돌아가 주세요.';
    } else if (v[me] && !v[opp]) {
      el.rematchBtn.disabled = true;
      el.rematchBtn.textContent = '상대 동의 대기 중...';
      el.rematchStatusText.textContent = "상대방이 '바로 재경기'를 누르면 즉시 다음 경기가 시작됩니다.";
    } else if (!v[me] && v[opp]) {
      el.rematchBtn.disabled = false;
      el.rematchBtn.textContent = '바로 재경기 수락!';
      el.rematchStatusText.textContent = '상대방이 재경기를 요청했습니다. 버튼을 누르면 즉시 시작됩니다!';
    } else if (v[me] && v[opp]) {
      el.rematchBtn.disabled = true;
      el.rematchBtn.textContent = '경기 시작 중...';
      el.rematchStatusText.textContent = '잠시 후 킥오프됩니다!';
    } else {
      el.rematchBtn.disabled = false;
      el.rematchBtn.textContent = '바로 재경기';
      el.rematchStatusText.textContent = "양쪽 모두 '바로 재경기'를 누르면 대기실 없이 즉시 다음 경기가 시작됩니다.";
    }
  }

  function updateResultOverlay(snap) {
    const done = state.matchPhase === 'FINISHED';
    el.resultOverlay.classList.toggle('hidden', !done);
    if (!done) return;

    const sc = snap.score || { 1: 0, 2: 0 };
    const me = state.mySlot === 2 ? 2 : 1;
    const myS = sc[me] || 0, oppS = sc[me === 1 ? 2 : 1] || 0;
    el.resultHomeScore.textContent = String(sc[1] || 0);
    el.resultAwayScore.textContent = String(sc[2] || 0);
    el.resultTitle.textContent = myS > oppS ? '승리! (VICTORY)' : myS < oppS ? '아쉬운 패배 (DEFEAT)' : '무승부 (DRAW)';
    el.resultSubtitle.textContent = myS > oppS ? 'FULL TIME · WIN' : myS < oppS ? 'FULL TIME · LOSS' : 'FULL TIME · DRAW';

    const def = { shots: 0, onTarget: 0, passes: 0, tackles: 0, possessionSec: 0 };
    const s1 = snap.stats?.[1] || def, s2 = snap.stats?.[2] || def;
    const pTot = (s1.possessionSec || 0) + (s2.possessionSec || 0);
    const p1 = pTot > 0 ? Math.round((s1.possessionSec / pTot) * 100) : 50;
    el.statPoss1.textContent = `${p1}%`; el.statPoss2.textContent = `${100 - p1}%`;
    setBarPair(p1, 100 - p1, el.barPoss1, el.barPoss2);
    el.statShots1.textContent = `${s1.shots} (${s1.onTarget})`; el.statShots2.textContent = `${s2.shots} (${s2.onTarget})`;
    setBarPair(s1.shots, s2.shots, el.barShots1, el.barShots2);
    el.statPasses1.textContent = String(s1.passes); el.statPasses2.textContent = String(s2.passes);
    setBarPair(s1.passes, s2.passes, el.barPasses1, el.barPasses2);
    el.statTackles1.textContent = String(s1.tackles); el.statTackles2.textContent = String(s2.tackles);
    setBarPair(s1.tackles, s2.tackles, el.barTackles1, el.barTackles2);
    updateRematchUI();
  }

  function updateMatchHud(snap) {
    if (!snap) return;
    const sc = snap.score || { 1: 0, 2: 0 };
    el.hudHomeScore.textContent = String(sc[1] || 0);
    el.hudAwayScore.textContent = String(sc[2] || 0);
    el.hudMatchClock.textContent = formatClock(snap.clockSeconds);
    el.hudRoomTag.textContent = `ROOM ${state.roomId || '-----'}`;
    el.hudHalfBadge.textContent = snap.matchPhase === 'FINISHED' ? '경기 종료' : snap.half === 2 ? '후반 2H' : '전반 1H';

    const me = state.mySlot === 2 ? 2 : 1;
    const ctrlId = snap.controlledPlayerIds?.[me];
    const cp = (snap.players || []).find((p) => p.id === ctrlId);
    if (cp) el.hudControlledPlayer.textContent = `${me === 1 ? 'HOME' : 'AWAY'} #${cp.number} (${cp.position})`;
    el.hudSideNote.textContent = me === 1 ? 'PLAYER 1 · 홈팀' : 'PLAYER 2 · 원정팀';

    const sp = snap.setPiece;
    if (sp && snap.matchPhase !== 'FINISHED') {
      const lbl = SET_PIECE_LABELS[sp.type] || '세트피스';
      const sec = Number(sp.timer || 0).toFixed(1);
      el.setPieceBadge.textContent = sp.slot === me ? `${lbl} · 방향키 조준 후 S/W/A/D (${sec}s)` : `상대 ${lbl} 대기 중 (${sec}s)`;
      el.setPieceBadge.classList.remove('hidden');
    } else {
      el.setPieceBadge.classList.add('hidden');
    }

    if (snap.bannerText && snap.matchPhase !== 'FINISHED') {
      el.matchBannerOverlay.textContent = snap.bannerText;
      el.matchBannerOverlay.classList.remove('hidden');
    } else {
      el.matchBannerOverlay.classList.add('hidden');
    }
    updateResultOverlay(snap);
  }

  function processSoundEvents(snap, isReconnect) {
    const events = snap.recentEvents;
    if (!Array.isArray(events) || !events.length) return;
    if (!state.eventInitialized) {
      state.eventInitialized = true;
      if (isReconnect) { state.lastSeenEventId = events[events.length - 1].id || 0; return; }
    }
    const fresh = [];
    let maxId = state.lastSeenEventId;
    for (const ev of events) {
      if (ev && typeof ev.id === 'number' && ev.id > state.lastSeenEventId) {
        fresh.push(ev);
        if (ev.id > maxId) maxId = ev.id;
      }
    }
    state.lastSeenEventId = maxId;
    if (!sound || !fresh.length) return;
    for (const ev of fresh.slice(-2)) sound.play(ev.type);
  }

  function enterMatchMode(room, isReconnect) {
    state.room = room; state.roomId = room.roomId; state.match = room.match || state.match;
    state.matchPhase = room.matchPhase || 'FIRST_HALF';
    state.rematchVotes = room.rematchVotes || { 1: false, 2: false };
    state.prevSnapshot = null; state.currSnapshot = null; state.lastSnapshotAt = 0;
    state.lastSeenEventId = 0; state.eventInitialized = !isReconnect; state.lastInputSig = '';
    state.camX = 0; state.camY = 0; state.camScale = 0;

    setActiveView('match');
    el.resultOverlay.classList.add('hidden');
    el.matchBannerOverlay.classList.add('hidden');
    el.setPieceBadge.classList.add('hidden');
    el.chargeGaugeBox.classList.add('hidden');
    updateTeamNamesAndSwatches();
    syncToggleButtons();

    if (input) { input.reset(); input.setEnabled(state.matchPhase !== 'FINISHED'); }
    if (state.match) {
      updateMatchHud({
        matchPhase: state.matchPhase, half: state.match.half || 1, clockSeconds: state.match.clockSeconds || 0,
        score: state.match.score || { 1: 0, 2: 0 }, controlledPlayerIds: state.match.controlledPlayerIds || {},
        bannerText: state.match.bannerText || null, setPiece: state.match.setPiece || null,
        stats: state.match.stats || null, players: state.match.players || []
      });
    }
    if (el.pitchCanvas && el.pitchCanvas.focus) el.pitchCanvas.focus({ preventScroll: true });
    if (!state.renderLoopRunning) {
      state.renderLoopRunning = true;
      state.lastFrameTime = performance.now();
      requestAnimationFrame(renderLoop);
    }
  }
