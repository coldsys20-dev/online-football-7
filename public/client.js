// ONLINE FOOTBALL 7 — 메인 클라이언트 (6단계: 매치데이 대기실·6개국 선택)
(function () {
  const TOKEN_KEY = 'of7_player_token';
  const INPUT_INTERVAL_MS = 33;
  const SERVER_TICK_MS = 1000 / 30;
  const SET_PIECE_LABELS = { THROW_IN: '스로인', CORNER: '코너킥', GOAL_KICK: '골킥' };
  const CHARGE_LABELS = { SHOOT: 'SHOOT', PASS_SHORT: 'PASS', PASS_THROUGH: 'THROUGH', PASS_LOB: 'LOB / CROSS' };
  const FALLBACK_TEAMS = [
    { code: 'KOR', name: '대한민국', shortName: 'KOR', tag: '고속 역습 · 활동량', primaryColor: '#dc2626', secondaryColor: '#1e3a8a', stripeColor: null, stats: { atk: 84, mid: 82, def: 80, spd: 89 } },
    { code: 'BRA', name: '브라질', shortName: 'BRA', tag: '개인기 · 화력', primaryColor: '#facc15', secondaryColor: '#1d4ed8', stripeColor: null, stats: { atk: 92, mid: 87, def: 82, spd: 90 } },
    { code: 'ARG', name: '아르헨티나', shortName: 'ARG', tag: '패스 · 결정력', primaryColor: '#38bdf8', secondaryColor: '#1e3a8a', stripeColor: '#ffffff', stats: { atk: 91, mid: 90, def: 84, spd: 85 } },
    { code: 'FRA', name: '프랑스', shortName: 'FRA', tag: '스피드 · 피지컬', primaryColor: '#1e3a8a', secondaryColor: '#f8fafc', stripeColor: null, stats: { atk: 90, mid: 86, def: 88, spd: 93 } },
    { code: 'ENG', name: '잉글랜드', shortName: 'ENG', tag: '밸런스 · 크로스', primaryColor: '#f8fafc', secondaryColor: '#dc2626', stripeColor: null, stats: { atk: 87, mid: 86, def: 87, spd: 86 } },
    { code: 'JPN', name: '일본', shortName: 'JPN', tag: '조직력 · 빠른 전개', primaryColor: '#2563eb', secondaryColor: '#f8fafc', stripeColor: null, stats: { atk: 83, mid: 88, def: 82, spd: 88 } }
  ];

  const id = (s) => document.getElementById(s);
  const el = {
    fpsCounter: id('fpsCounter'), serverStatusBadge: id('serverStatusBadge'), serverStatusText: id('serverStatusText'),
    alertBanner: id('alertBanner'), lobbyView: id('lobbyView'), createRoomBtn: id('createRoomBtn'),
    joinRoomForm: id('joinRoomForm'), roomCodeInput: id('roomCodeInput'), joinRoomBtn: id('joinRoomBtn'),
    roomView: id('roomView'), displayRoomId: id('displayRoomId'), mySlotBadge: id('mySlotBadge'),
    leaveRoomBtn: id('leaveRoomBtn'), inviteLinkInput: id('inviteLinkInput'), copyInviteBtn: id('copyInviteBtn'),
    player1Card: id('player1Card'), p1MeTag: id('p1MeTag'), p1Flag: id('p1Flag'), p1TeamName: id('p1TeamName'),
    p1KitSwatch: id('p1KitSwatch'), p1TeamTag: id('p1TeamTag'), p1TeamStats: id('p1TeamStats'),
    p1ConnDot: id('p1ConnDot'), p1ConnText: id('p1ConnText'), p1ReadyBadge: id('p1ReadyBadge'),
    player2Card: id('player2Card'), p2MeTag: id('p2MeTag'), p2Flag: id('p2Flag'), p2TeamName: id('p2TeamName'),
    p2KitSwatch: id('p2KitSwatch'), p2AwayKitTag: id('p2AwayKitTag'), p2TeamTag: id('p2TeamTag'), p2TeamStats: id('p2TeamStats'),
    p2ConnDot: id('p2ConnDot'), p2ConnText: id('p2ConnText'), p2ReadyBadge: id('p2ReadyBadge'),
    sameTeamNotice: id('sameTeamNotice'), mySelectedTeamLabel: id('mySelectedTeamLabel'), teamGrid: id('teamGrid'),
    toggleReadyBtn: id('toggleReadyBtn'), startMatchBtn: id('startMatchBtn'), startHintText: id('startHintText'),
    matchView: id('matchView'), hudHomeFlag: id('hudHomeFlag'), hudHomeSwatch: id('hudHomeSwatch'),
    hudHomeName: id('hudHomeName'), hudHomeScore: id('hudHomeScore'), hudHalfBadge: id('hudHalfBadge'),
    hudMatchClock: id('hudMatchClock'), hudRoomTag: id('hudRoomTag'), hudAwayScore: id('hudAwayScore'),
    hudAwayName: id('hudAwayName'), hudAwaySwatch: id('hudAwaySwatch'), hudAwayFlag: id('hudAwayFlag'),
    canvasWrapper: id('canvasWrapper'), pitchCanvas: id('pitchCanvas'), setPieceBadge: id('setPieceBadge'),
    matchBannerOverlay: id('matchBannerOverlay'), chargeGaugeBox: id('chargeGaugeBox'), chargeLabel: id('chargeLabel'),
    chargeFill: id('chargeFill'), minimapContainer: id('minimapContainer'), minimapCanvas: id('minimapCanvas'),
    resultOverlay: id('resultOverlay'), resultSubtitle: id('resultSubtitle'), resultTitle: id('resultTitle'),
    resultHomeFlag: id('resultHomeFlag'), resultHomeSwatch: id('resultHomeSwatch'), resultHomeName: id('resultHomeName'),
    resultHomeScore: id('resultHomeScore'), resultAwayScore: id('resultAwayScore'),
    resultAwayName: id('resultAwayName'), resultAwaySwatch: id('resultAwaySwatch'), resultAwayFlag: id('resultAwayFlag'),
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
  const applyKitBackground = (target, primary, stripe) => {
    if (!target) return;
    target.style.background = stripe
      ? `linear-gradient(90deg, ${primary} 0 34%, ${stripe} 34% 66%, ${primary} 66% 100%)`
      : primary;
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
    availableTeams: FALLBACK_TEAMS.slice(), rematchVotes: { 1: false, 2: false }, pendingInviteRoomId: extractRoomId(),
    prevSnapshot: null, currSnapshot: null, lastSnapshotAt: 0, lastSeenEventId: 0, eventInitialized: false,
    cameraMode: 'broadcast', showNames: true, minimapVisible: true, flipSides: false,
    lastInputSentAt: 0, lastInputSig: '', renderLoopRunning: false,
    lastFrameTime: 0, fpsFrames: 0, fpsUpdatedAt: 0, alertTimer: null
  };

  const input = window.OF7Input ? new window.OF7Input() : null;
  const sound = window.OF7Sound ? new window.OF7Sound() : null;
  const minimap = window.OF7Minimap && el.minimapCanvas ? new window.OF7Minimap(el.minimapCanvas) : null;
  const renderer = window.OF7Renderer && el.pitchCanvas ? new window.OF7Renderer(el.pitchCanvas) : null;
  const socket = io({ transports: ['websocket', 'polling'] });

  const getTeamByCode = (code) =>
    state.availableTeams.find((t) => t.code === code) ||
    FALLBACK_TEAMS.find((t) => t.code === code) ||
    FALLBACK_TEAMS[0];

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

  function renderMiniStats(container, team) {
    if (!container || !team?.stats) return;
    const rows = [['ATK', team.stats.atk], ['MID', team.stats.mid], ['DEF', team.stats.def], ['SPD', team.stats.spd]];
    container.innerHTML = rows.map(([lbl, val]) => {
      const pct = clamp(Number(val) || 75, 0, 100);
      return `<div class="mini-stat-item"><span class="mini-stat-label">${lbl}</span><div class="mini-stat-bar"><div class="mini-stat-fill" style="width:${pct}%"></div></div><strong class="mini-stat-val">${pct}</strong></div>`;
    }).join('');
  }

  function updatePlayerCard(slot, player, team, useAwayKit) {
    const isP1 = slot === 1;
    const card = isP1 ? el.player1Card : el.player2Card;
    const meTag = isP1 ? el.p1MeTag : el.p2MeTag;
    const flagEl = isP1 ? el.p1Flag : el.p2Flag;
    const nameEl = isP1 ? el.p1TeamName : el.p2TeamName;
    const swatchEl = isP1 ? el.p1KitSwatch : el.p2KitSwatch;
    const tagEl = isP1 ? el.p1TeamTag : el.p2TeamTag;
    const statsEl = isP1 ? el.p1TeamStats : el.p2TeamStats;
    const dot = isP1 ? el.p1ConnDot : el.p2ConnDot;
    const txt = isP1 ? el.p1ConnText : el.p2ConnText;
    const badge = isP1 ? el.p1ReadyBadge : el.p2ReadyBadge;
    const isMe = state.mySlot === slot;

    meTag.classList.toggle('hidden', !isMe);
    card.classList.toggle('is-me', isMe);
    if (team) {
      flagEl.className = `flag-chip flag-lg flag-${team.code}`;
      nameEl.textContent = team.name;
      tagEl.textContent = team.tag || '';
      applyKitBackground(swatchEl, useAwayKit ? team.secondaryColor : team.primaryColor, useAwayKit ? null : team.stripeColor);
      renderMiniStats(statsEl, team);
    }
    if (!isP1 && el.p2AwayKitTag) el.p2AwayKitTag.classList.toggle('hidden', !useAwayKit);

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

  function renderTeamGrid(myCode, oppCode, canSelect) {
    if (!el.teamGrid) return;
    const list = state.availableTeams.length ? state.availableTeams : FALLBACK_TEAMS;
    el.teamGrid.innerHTML = list.map((t) => {
      const isMe = t.code === myCode;
      const isOpp = t.code === oppCode;
      const cls = `team-option-card${isMe ? ' is-my-pick' : ''}${isOpp ? ' is-opp-pick' : ''}`;
      const swatchStyle = t.stripeColor
        ? `background:linear-gradient(90deg, ${t.primaryColor} 0 34%, ${t.stripeColor} 34% 66%, ${t.primaryColor} 66% 100%);`
        : `background:${t.primaryColor};`;
      const badges = `${isMe ? '<span class="pick-badge me">내 팀</span>' : ''}${isOpp ? '<span class="pick-badge opp">상대</span>' : ''}`;
      const st = t.stats || { atk: 0, spd: 0 };
      return `<button type="button" class="${cls}" data-team-code="${t.code}" ${canSelect ? '' : 'disabled'}>` +
        `<div class="team-option-top"><span class="flag-chip flag-${t.code}"></span>` +
        `<div class="team-option-titles"><strong>${t.name}</strong><span class="team-option-tag">${t.tag || ''}</span></div>` +
        `<span class="kit-dot" style="${swatchStyle}"></span></div>` +
        `<div class="team-option-bottom"><div class="team-option-ovr"><span>ATK ${st.atk}</span><span>SPD ${st.spd}</span></div>` +
        `<div class="team-option-badges">${badges}</div></div></button>`;
    }).join('');
  }

  function renderRoomView() {
    if (!state.room) return;
    const r = state.room;
    const sel = r.selectedTeams || { 1: 'KOR', 2: 'FRA' };
    const t1 = getTeamByCode(sel[1]);
    const t2 = getTeamByCode(sel[2]);
    const sameTeam = t1.code === t2.code;
    const mySlot = state.mySlot === 2 ? 2 : 1;
    const myTeam = mySlot === 1 ? t1 : t2;
    const oppCode = mySlot === 1 ? t2.code : t1.code;
    const me = state.mySlot ? r.players[state.mySlot] : null;

    el.displayRoomId.textContent = r.roomId;
    el.inviteLinkInput.value = `${window.location.origin}/room/${r.roomId}`;
    el.mySlotBadge.textContent = state.mySlot === 1 ? '내 위치: PLAYER 1 (HOME)' : state.mySlot === 2 ? '내 위치: PLAYER 2 (AWAY)' : '내 위치 확인 중';
    el.mySelectedTeamLabel.textContent = `내 팀: ${myTeam.name}`;
    el.sameTeamNotice.classList.toggle('hidden', !sameTeam);

    updatePlayerCard(1, r.players[1], t1, false);
    updatePlayerCard(2, r.players[2], t2, sameTeam);
    renderTeamGrid(myTeam.code, oppCode, Boolean(state.connected && me));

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
      : !bothReady ? "국가를 고른 뒤 두 플레이어 모두 '준비 완료'를 누르면 경기 시작이 활성화됩니다."
      : "양쪽 모두 준비 완료! '경기 시작' 버튼을 눌러 킥오프하세요.";
  }

  function updateTeamNamesAndSwatches() {
    const teams = state.match?.teams || {};
    const t1 = teams[1] || { code: 'KOR', name: 'HOME TEAM', primaryColor: '#dc2626', stripeColor: null };
    const t2 = teams[2] || { code: 'FRA', name: 'AWAY TEAM', primaryColor: '#1e3a8a', stripeColor: null };

    el.hudHomeName.textContent = t1.name; el.hudAwayName.textContent = t2.name;
    el.resultHomeName.textContent = t1.name; el.resultAwayName.textContent = t2.name;
    if (t1.code) {
      el.hudHomeFlag.className = `flag-chip flag-${t1.code}`;
      el.resultHomeFlag.className = `flag-chip flag-${t1.code}`;
    }
    if (t2.code) {
      el.hudAwayFlag.className = `flag-chip flag-${t2.code}`;
      el.resultAwayFlag.className = `flag-chip flag-${t2.code}`;
    }
    document.documentElement.style.setProperty('--home', t1.primaryColor || '#dc2626');
    document.documentElement.style.setProperty('--away', t2.primaryColor || '#1e3a8a');
    applyKitBackground(el.hudHomeSwatch, t1.primaryColor || '#dc2626', t1.stripeColor);
    applyKitBackground(el.hudAwaySwatch, t2.primaryColor || '#1e3a8a', t2.stripeColor);
    applyKitBackground(el.resultHomeSwatch, t1.primaryColor || '#dc2626', t1.stripeColor);
    applyKitBackground(el.resultAwaySwatch, t2.primaryColor || '#1e3a8a', t2.stripeColor);
  }

  function updateRematchUI() {
    const v = state.rematchVotes || { 1: false, 2: false };
    const me = state.mySlot === 2 ? 2 : 1;
    const opp = me === 1 ? 2 : 1;
    if (!state.room?.players?.[opp]?.connected) {
      el.rematchBtn.disabled = true; el.rematchBtn.textContent = '상대 오프라인';
      el.rematchStatusText.textContent = '상대방 연결이 끊겨 재경기할 수 없습니다. 대기실로 돌아가 주세요.';
    } else if (v[me] && !v[opp]) {
      el.rematchBtn.disabled = true; el.rematchBtn.textContent = '상대 동의 대기 중...';
      el.rematchStatusText.textContent = "상대방이 '바로 재경기'를 누르면 즉시 다음 경기가 시작됩니다.";
    } else if (!v[me] && v[opp]) {
      el.rematchBtn.disabled = false; el.rematchBtn.textContent = '바로 재경기 수락!';
      el.rematchStatusText.textContent = '상대방이 재경기를 요청했습니다. 버튼을 누르면 즉시 시작됩니다!';
    } else if (v[me] && v[opp]) {
      el.rematchBtn.disabled = true; el.rematchBtn.textContent = '경기 시작 중...';
      el.rematchStatusText.textContent = '잠시 후 킥오프됩니다!';
    } else {
      el.rematchBtn.disabled = false; el.rematchBtn.textContent = '바로 재경기';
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
    const myTeamName = state.match?.teams?.[me]?.name || (me === 1 ? 'HOME' : 'AWAY');
    const cp = (snap.players || []).find((p) => p.id === snap.controlledPlayerIds?.[me]);
    if (cp) el.hudControlledPlayer.textContent = `${cp.label || `${myTeamName} #${cp.number}`} (${cp.position})`;
    el.hudSideNote.textContent = `${me === 1 ? 'PLAYER 1 · 홈팀' : 'PLAYER 2 · 원정팀'} · ${myTeamName}`;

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

  function buildSnapshot(now) {
    const curr = state.currSnapshot;
    const base = state.match || {};
    const pitch = getSafePitch(base.pitch);
    const teams = base.teams || {};
    if (!curr) return state.match ? { ...state.match, matchPhase: state.matchPhase, pitch, teams } : null;

    const prev = state.prevSnapshot;
    const a = prev ? clamp((now - state.lastSnapshotAt) / SERVER_TICK_MS, 0, 1.15) : 1;
    if (!prev || !prev.ball || !curr.ball || a >= 1) return { ...curr, pitch, teams };

    const cx = Number(curr.ball.x) || 0, cy = Number(curr.ball.y) || 0, cz = Number(curr.ball.z) || 0;
    const px = Number(prev.ball.x) || 0, py = Number(prev.ball.y) || 0, pz = Number(prev.ball.z) || 0;
    const ball = Math.hypot(cx - px, cy - py) > 10
      ? { ...curr.ball, x: cx, y: cy, z: cz }
      : { ...curr.ball, x: px + (cx - px) * a, y: py + (cy - py) * a, z: pz + (cz - pz) * a };

    const prevMap = new Map((prev.players || []).map((p) => [p.id, p]));
    const players = (curr.players || []).map((p) => {
      const pp = prevMap.get(p.id);
      if (!pp) return p;
      const nx = Number(p.x) || 0, ny = Number(p.y) || 0, ox = Number(pp.x) || 0, oy = Number(pp.y) || 0;
      if (Math.hypot(nx - ox, ny - oy) > 8) return p;
      return { ...p, x: ox + (nx - ox) * a, y: oy + (ny - oy) * a, facing: lerpAngle(Number(pp.facing) || 0, Number(p.facing) || 0, a) };
    });
    return { ...curr, pitch, teams, ball, players };
  }

  function renderLoop(now) {
    if (!state.renderLoopRunning) return;
    requestAnimationFrame(renderLoop);
    state.lastFrameTime = now;

    state.fpsFrames += 1;
    if (!state.fpsUpdatedAt) state.fpsUpdatedAt = now;
    if (now - state.fpsUpdatedAt >= 500) {
      el.fpsCounter.textContent = `${Math.round((state.fpsFrames * 1000) / (now - state.fpsUpdatedAt))} FPS`;
      state.fpsFrames = 0; state.fpsUpdatedAt = now;
    }
    if (el.matchView.classList.contains('hidden')) return;

    if (input) {
      const s = input.sample(state.flipSides);
      const showGauge = state.matchPhase !== 'FINISHED' && s && s.chargingAction;
      el.chargeGaugeBox.classList.toggle('hidden', !showGauge);
      if (showGauge) {
        el.chargeLabel.textContent = CHARGE_LABELS[s.chargingAction] || 'POWER';
        el.chargeFill.style.width = `${Math.round(clamp(s.chargePower || 0, 0, 1) * 100)}%`;
      }
      if (state.connected && state.roomId && state.matchPhase !== 'FINISHED') {
        const sig = `${s.moveX.toFixed(2)},${s.moveY.toFixed(2)},${s.sprint ? 1 : 0},${s.qMod ? 1 : 0},${s.zMod ? 1 : 0},${s.jockey ? 1 : 0}`;
        if (sig !== state.lastInputSig || now - state.lastInputSentAt >= INPUT_INTERVAL_MS) {
          state.lastInputSig = sig; state.lastInputSentAt = now;
          socket.emit('player_input', { moveX: s.moveX, moveY: s.moveY, sprint: s.sprint, qMod: s.qMod, zMod: s.zMod, jockey: s.jockey });
        }
      }
      const act = input.consumePendingAction();
      if (act && state.connected && state.matchPhase !== 'FINISHED') socket.emit('player_action', act);
    }

    const snap = buildSnapshot(now);
    if (!snap) return;
    if (renderer) {
      renderer.render(snap, {
        mySlot: state.mySlot || 1,
        showNames: state.showNames,
        cameraMode: state.cameraMode,
        flipSides: state.flipSides
      });
    }
    if (minimap && state.minimapVisible && state.matchPhase !== 'FINISHED') {
      minimap.render(snap, { pitch: snap.pitch, teams: snap.teams, mySlot: state.mySlot || 1, flipSides: state.flipSides });
    }
  }

  el.createRoomBtn.addEventListener('click', () => { if (sound) sound.unlock(); hideAlert(); socket.emit('create_room', { playerToken }); });
  el.joinRoomForm.addEventListener('submit', (e) => {
    e.preventDefault(); if (sound) sound.unlock();
    const raw = el.roomCodeInput.value.trim();
    if (!raw) return showAlert('방 번호 또는 초대 링크를 입력해 주세요.', 'warning');
    hideAlert(); socket.emit('join_room', { roomId: raw, playerToken });
  });
  el.copyInviteBtn.addEventListener('click', async () => {
    const link = el.inviteLinkInput.value;
    if (!link) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(link);
      else { el.inviteLinkInput.select(); document.execCommand('copy'); }
      showAlert('초대 링크가 복사되었습니다! 친구에게 보내 주세요.', 'success', 2500);
    } catch (e) {
      el.inviteLinkInput.select(); showAlert('복사 버튼을 지원하지 않는 환경입니다. 직접 복사해 주세요.', 'warning');
    }
  });
  if (el.teamGrid) {
    el.teamGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.team-option-card');
      if (!btn || btn.disabled || !state.roomId) return;
      if (sound) sound.unlock();
      const teamCode = btn.getAttribute('data-team-code');
      if (teamCode) socket.emit('select_team', { roomId: state.roomId, playerToken, teamCode });
    });
  }
  el.toggleReadyBtn.addEventListener('click', () => { if (sound) sound.unlock(); if (state.roomId) socket.emit('toggle_ready', { roomId: state.roomId, playerToken }); });
  el.startMatchBtn.addEventListener('click', () => { if (sound) sound.unlock(); if (state.roomId) socket.emit('start_match', { roomId: state.roomId, playerToken }); });
  el.leaveRoomBtn.addEventListener('click', () => {
    if (state.roomId) socket.emit('leave_room', { roomId: state.roomId, playerToken });
    state.roomId = null; state.mySlot = null; state.room = null; state.match = null;
    if (input) input.setEnabled(false);
    safeUpdateUrl('/'); setActiveView('lobby');
  });
  const returnLobby = () => { if (sound) sound.unlock(); if (state.roomId) socket.emit('return_to_lobby', { roomId: state.roomId, playerToken }); };
  el.backToLobbyBtn.addEventListener('click', returnLobby);
  el.resultBackLobbyBtn.addEventListener('click', returnLobby);
  el.rematchBtn.addEventListener('click', () => { if (sound) sound.unlock(); if (state.roomId) socket.emit('request_rematch', { roomId: state.roomId, playerToken }); });
  el.toggleSoundBtn.addEventListener('click', () => { if (sound) { sound.toggle(); syncToggleButtons(); } });
  el.toggleMinimapBtn.addEventListener('click', () => { state.minimapVisible = !state.minimapVisible; syncToggleButtons(); });
  el.toggleCameraModeBtn.addEventListener('click', () => { state.cameraMode = state.cameraMode === 'broadcast' ? 'full' : 'broadcast'; syncToggleButtons(); });
  el.toggleNamesBtn.addEventListener('click', () => { state.showNames = !state.showNames; syncToggleButtons(); });
  if (el.canvasWrapper) {
    el.canvasWrapper.addEventListener('pointerdown', () => {
      if (sound) sound.unlock();
      if (el.pitchCanvas && el.pitchCanvas.focus) el.pitchCanvas.focus({ preventScroll: true });
    });
  }
  window.addEventListener('blur', () => {
    if (state.connected && state.roomId && state.room?.status === 'STARTED') {
      state.lastInputSig = '';
      socket.emit('player_input', { moveX: 0, moveY: 0, sprint: false, qMod: false, zMod: false, jockey: false });
    }
  });

  socket.on('connect', () => {
    state.connected = true; updateServerBadge('connected', '서버 연결됨');
    el.createRoomBtn.disabled = false; el.joinRoomBtn.disabled = false;
    if (state.roomId) socket.emit('join_room', { roomId: state.roomId, playerToken });
    else if (state.pendingInviteRoomId) {
      const target = state.pendingInviteRoomId; state.pendingInviteRoomId = null;
      socket.emit('join_room', { roomId: target, playerToken });
    }
  });
  socket.on('disconnect', () => {
    state.connected = false; updateServerBadge('disconnected', '연결 끊김 · 재연결 중');
    el.createRoomBtn.disabled = true; el.joinRoomBtn.disabled = true;
  });
  socket.on('connect_error', () => updateServerBadge('disconnected', '서버 깨우는 중...'));
  socket.on('room_joined', ({ mySlot, room, availableTeams, reconnected }) => {
    hideAlert(); state.mySlot = mySlot; state.roomId = room.roomId; state.room = room;
    state.match = room.match || null; state.matchPhase = room.matchPhase || null;
    state.rematchVotes = room.rematchVotes || { 1: false, 2: false };
    if (Array.isArray(availableTeams) && availableTeams.length) state.availableTeams = availableTeams;
    safeUpdateUrl(`/room/${room.roomId}`);
    if (room.status === 'STARTED') {
      enterMatchMode(room, Boolean(reconnected));
      if (reconnected) showAlert('경기에 다시 연결되었습니다!', 'success', 2500);
    } else {
      if (input) input.setEnabled(false);
      setActiveView('room'); renderRoomView();
    }
  });
  socket.on('room_updated', (room) => {
    state.room = room; state.rematchVotes = room.rematchVotes || state.rematchVotes;
    if (room.status === 'WAITING' && !el.roomView.classList.contains('hidden')) renderRoomView();
    else if (state.matchPhase === 'FINISHED') updateRematchUI();
  });
  socket.on('match_started', ({ room, rematch }) => {
    hideAlert(); if (rematch) showAlert('재경기가 시작되었습니다!', 'success', 2200);
    enterMatchMode(room, false);
  });
  socket.on('match_state', (snap) => {
    if (!snap || el.matchView.classList.contains('hidden')) return;
    state.prevSnapshot = state.currSnapshot; state.currSnapshot = snap; state.lastSnapshotAt = performance.now();
    state.matchPhase = snap.matchPhase;
    if (snap.rematchVotes) state.rematchVotes = snap.rematchVotes;
    if (input) input.setEnabled(snap.matchPhase !== 'FINISHED');
    processSoundEvents(snap, false); updateMatchHud(snap);
  });
  socket.on('rematch_updated', ({ rematchVotes, requestedBy }) => {
    state.rematchVotes = rematchVotes || { 1: false, 2: false };
    if (requestedBy && requestedBy !== state.mySlot) showAlert("상대방이 '바로 재경기'를 요청했습니다!", 'info', 3000);
    updateRematchUI();
  });
  socket.on('returned_to_lobby', (room) => {
    state.room = room; state.match = null; state.matchPhase = null;
    state.currSnapshot = null; state.prevSnapshot = null; state.rematchVotes = { 1: false, 2: false };
    if (input) { input.reset(); input.setEnabled(false); }
    el.resultOverlay.classList.add('hidden'); el.chargeGaugeBox.classList.add('hidden');
    setActiveView('room'); renderRoomView(); showAlert('대기실로 복귀했습니다.', 'info', 2500);
  });
  socket.on('opponent_joined', () => showAlert('상대방이 경기방에 입장했습니다!', 'success', 2500));
  socket.on('opponent_left', () => { showAlert('상대방이 방을 나갔습니다.', 'warning', 3500); if (state.matchPhase === 'FINISHED') updateRematchUI(); });
  socket.on('opponent_disconnected', ({ graceSeconds }) => {
    showAlert(`상대방 연결이 일시적으로 끊겼습니다. (${graceSeconds}초간 재접속 대기)`, 'warning', 4500);
    if (state.matchPhase === 'FINISHED') updateRematchUI();
  });
  socket.on('opponent_reconnected', () => { showAlert('상대방이 다시 접속했습니다!', 'success', 2500); if (state.matchPhase === 'FINISHED') updateRematchUI(); });
  socket.on('session_replaced', ({ message }) => { if (input) input.setEnabled(false); showAlert(message || '다른 탭에서 접속해 현재 탭 연결이 종료되었습니다.', 'error', 0); });
  socket.on('room_error', ({ code, message }) => {
    showAlert(message || '요청을 처리하지 못했습니다.', 'error', 4000);
    if (code === 'ROOM_NOT_FOUND' || code === 'ROOM_FULL') { state.pendingInviteRoomId = null; safeUpdateUrl('/'); setActiveView('lobby'); }
  });

  syncToggleButtons();
  setActiveView('lobby');
})();
