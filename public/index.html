<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ONLINE FOOTBALL 7</title>
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <header class="top-bar">
    <div class="brand">
      <span class="brand-badge">7 vs 7</span>
      <h1>ONLINE FOOTBALL 7</h1>
    </div>
    <div class="header-right">
      <span id="fpsCounter" class="fps-badge hidden">60 FPS</span>
      <div id="serverStatusBadge" class="connection-badge connecting">
        <span class="dot"></span>
        <span id="serverStatusText">서버 연결 중...</span>
      </div>
    </div>
  </header>

  <main class="container" id="mainContainer">
    <!-- 알림 메시지 배너 -->
    <div id="alertBanner" class="alert-banner hidden" role="alert"></div>

    <!-- 화면 1: 메인 로비 (온라인 경기 / 방 만들기 / 방 참가) -->
    <section id="lobbyView" class="card view-section">
      <div class="section-header">
        <span class="step-pill">온라인 경기</span>
        <h2>친구와 실시간 1:1 온라인 대전</h2>
        <p class="subtitle">별도 프로그램 설치 없이 초대 링크만으로 서로 다른 크롬북에서 바로 접속할 수 있습니다.</p>
      </div>

      <div class="lobby-grid">
        <div class="panel">
          <h3>새 경기방 만들기</h3>
          <p class="panel-desc">고유한 경기방 번호와 초대 링크를 발급받아 친구에게 공유합니다.</p>
          <button id="createRoomBtn" class="btn btn-primary btn-large" disabled>
            방 만들기
          </button>
        </div>

        <div class="panel">
          <h3>초대 코드로 방 참가</h3>
          <p class="panel-desc">친구에게 받은 5자리 방 번호 또는 초대 링크 전체를 입력하세요.</p>
          <form id="joinRoomForm" class="join-form">
            <input
              type="text"
              id="roomCodeInput"
              class="input-field"
              placeholder="예: A82K9 또는 초대 링크 붙여넣기"
              autocomplete="off"
              spellcheck="false"
            />
            <button type="submit" id="joinRoomBtn" class="btn btn-secondary" disabled>
              방 참가
            </button>
          </form>
        </div>
      </div>

      <div class="spec-footer">
        <span>7대7 실시간 온라인 축구 · 본 게임은 EA SPORTS FC ONLINE 또는 넥슨과 제휴·연관되지 않은 독립 프로젝트입니다.</span>
      </div>
    </section>

    <!-- 화면 2: 온라인 대기실 -->
    <section id="roomView" class="card view-section hidden">
      <div class="room-top">
        <div>
          <span class="step-pill">온라인 대기실</span>
          <div class="room-code-row">
            <span class="label">경기방 번호</span>
            <strong id="displayRoomId" class="room-code">-----</strong>
            <span id="mySlotBadge" class="my-slot-tag">내 위치 확인 중</span>
          </div>
        </div>
        <button id="leaveRoomBtn" class="btn btn-ghost">방 나가기</button>
      </div>

      <div class="invite-box">
        <label for="inviteLinkInput" class="invite-label">친구 초대 링크 (링크를 복사해 친구에게 전달하세요)</label>
        <div class="invite-row">
          <input
            type="text"
            id="inviteLinkInput"
            class="input-field invite-input"
            readonly
          />
          <button id="copyInviteBtn" class="btn btn-primary">
            초대 링크 복사
          </button>
        </div>
      </div>

      <div class="players-grid">
        <div id="player1Card" class="player-card">
          <div class="player-card-header">
            <span class="player-title">PLAYER 1 (HOME)</span>
            <span id="p1MeTag" class="me-tag hidden">나 (ME)</span>
          </div>
          <div class="status-row">
            <span id="p1ConnDot" class="status-dot offline"></span>
            <span id="p1ConnText" class="status-text">접속 대기 중</span>
          </div>
          <div id="p1ReadyBadge" class="ready-badge not-ready">준비 대기</div>
        </div>

        <div class="vs-divider">VS</div>

        <div id="player2Card" class="player-card">
          <div class="player-card-header">
            <span class="player-title">PLAYER 2 (AWAY)</span>
            <span id="p2MeTag" class="me-tag hidden">나 (ME)</span>
          </div>
          <div class="status-row">
            <span id="p2ConnDot" class="status-dot offline"></span>
            <span id="p2ConnText" class="status-text">상대방 입장 대기 중...</span>
          </div>
          <div id="p2ReadyBadge" class="ready-badge not-ready">준비 대기</div>
        </div>
      </div>

      <div class="room-actions">
        <button id="toggleReadyBtn" class="btn btn-ready btn-large">
          준비 완료
        </button>
        <button id="startMatchBtn" class="btn btn-start btn-large" disabled>
          경기 시작
        </button>
      </div>
      <p id="startHintText" class="hint-text">
        PLAYER 1과 PLAYER 2가 모두 접속하고 '준비 완료'를 누르면 경기 시작 버튼이 활성화됩니다.
      </p>
    </section>

    <!-- 화면 3: 2D Canvas 7대7 경기장 화면 -->
    <section id="matchView" class="match-shell hidden">
      <div class="scoreboard-bar">
        <div class="team-box home">
          <span class="team-kit-swatch home-swatch"></span>
          <strong id="hudHomeName">HOME TEAM</strong>
          <span id="hudHomeScore" class="score-num">0</span>
        </div>

        <div class="clock-box">
          <span id="hudHalfBadge" class="half-badge">전반 1H</span>
          <strong id="hudMatchClock" class="match-clock">00:00</strong>
          <span id="hudRoomTag" class="room-mini-tag">ROOM -----</span>
        </div>

        <div class="team-box away">
          <span id="hudAwayScore" class="score-num">0</span>
          <strong id="hudAwayName">AWAY TEAM</strong>
          <span class="team-kit-swatch away-swatch"></span>
        </div>
      </div>

      <div id="canvasWrapper" class="canvas-wrapper">
        <canvas id="pitchCanvas"></canvas>

        <!-- 골 / 후반 시작 / 경기 종료 중앙 안내 배너 -->
        <div id="matchBannerOverlay" class="match-banner-overlay hidden">GOAL!!</div>

        <!-- 패스·슈팅 힘 게이지 -->
        <div id="chargeGaugeBox" class="charge-gauge-box hidden">
          <span id="chargeLabel" class="charge-label">SHOOT</span>
          <div class="charge-track">
            <div id="chargeFill" class="charge-fill"></div>
          </div>
        </div>
      </div>

      <div class="match-bottom-bar">
        <div class="controlled-info">
          <span class="ctrl-pill">직접 조작 선수</span>
          <strong id="hudControlledPlayer">HOME #8 (MF)</strong>
          <span id="hudSideNote" class="side-note">PLAYER 1 · 홈팀</span>
          <span class="key-guide">방향키: 이동 · E: 질주 · S: 패스/선수변경 · W: 스루 · A: 로빙/슬라이딩 · D: 슛/태클</span>
        </div>

        <div class="stage-controls">
          <button id="toggleCameraModeBtn" class="btn btn-small btn-secondary">
            카메라: 중계 시점
          </button>
          <button id="toggleNamesBtn" class="btn btn-small btn-ghost">
            선수 이름: ON
          </button>
          <button id="backToLobbyBtn" class="btn btn-small btn-ghost">
            대기실 복귀
          </button>
        </div>
      </div>
    </section>
  </main>

  <script src="/socket.io/socket.io.js"></script>
  <script src="/game/camera.js"></script>
  <script src="/game/renderer.js"></script>
  <script src="/game/input.js"></script>
  <script src="/client.js"></script>
</body>
</html>
