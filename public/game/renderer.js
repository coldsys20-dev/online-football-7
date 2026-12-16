(function (global) {
  'use strict';

  class MatchRenderer {
    constructor(canvas, camera) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.camera = camera;

      this.dpr = 1;
      this.width = 960;
      this.height = 540;
      this.showPlayerNames = true;

      // 크롬북 성능 최적화를 위한 오프스크린 경기장 캐시 캔버스
      this.pitchCache = document.createElement('canvas');
      this.pitchCacheCtx = this.pitchCache.getContext('2d', { alpha: false });
      this.cacheDirty = true;
      this.lastCamX = NaN;
      this.lastCamY = NaN;
      this.lastCamZoom = NaN;
      this.lastFlip = false;

      // Zero-Allocation 재사용 버퍼
      this._p1 = { sx: 0, sy: 0, scale: 1 };
      this._p2 = { sx: 0, sy: 0, scale: 1 };
      this._p3 = { sx: 0, sy: 0, scale: 1 };
      this._p4 = { sx: 0, sy: 0, scale: 1 };
      this._sortedPlayers = [];
    }

    setShowPlayerNames(flag) {
      this.showPlayerNames = Boolean(flag);
    }

    resize(containerWidth, containerHeight) {
      // 크롬북 Celeron N5100 성능 보호를 위해 DPR 상한을 1.5로 제한
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.width = Math.max(320, Math.floor(containerWidth));
      this.height = Math.max(240, Math.floor(containerHeight));

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;

      this.pitchCache.width = this.canvas.width;
      this.pitchCache.height = this.canvas.height;

      this.camera.resize(this.width, this.height);
      this.cacheDirty = true;
    }

    render(matchState, mySlot) {
      if (!matchState) return;

      const ctx = this.ctx;
      const cam = this.camera;

      // 카메라 이동·배율 변경 시에만 오프스크린 경기장 캐시 재구성
      if (
        this.cacheDirty ||
        Math.abs(cam.x - this.lastCamX) > 0.002 ||
        Math.abs(cam.y - this.lastCamY) > 0.002 ||
        Math.abs(cam.zoom - this.lastCamZoom) > 0.0005 ||
        cam.flipSides !== this.lastFlip
      ) {
        this._rebuildPitchCache(matchState.pitch);
        this.lastCamX = cam.x;
        this.lastCamY = cam.y;
        this.lastCamZoom = cam.zoom;
        this.lastFlip = cam.flipSides;
        this.cacheDirty = false;
      }

      // 1. 캐싱된 경기장 배경 복사
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.pitchCache, 0, 0);

      // 논리 픽셀 좌표계 복원
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 2. Y축 깊이 정렬 후 14명 선수 렌더링
      const players = matchState.players || [];
      this._sortedPlayers.length = players.length;
      for (let i = 0; i < players.length; i++) {
        this._sortedPlayers[i] = players[i];
      }
      const dir = cam.flipSides ? -1 : 1;
      this._sortedPlayers.sort((a, b) => a.y * dir - b.y * dir);

      const myControlledId = matchState.controlledPlayerIds
        ? matchState.controlledPlayerIds[mySlot]
        : null;
      const oppSlot = mySlot === 1 ? 2 : 1;
      const oppControlledId = matchState.controlledPlayerIds
        ? matchState.controlledPlayerIds[oppSlot]
        : null;
      const ballOwnerId = matchState.ball ? matchState.ball.ownerId : null;

      for (let i = 0; i < this._sortedPlayers.length; i++) {
        const player = this._sortedPlayers[i];
        const teamInfo = matchState.teams[player.slot];
        const isMyControlled = player.id === myControlledId;
        const isOppControlled = player.id === oppControlledId;
        const hasBall = player.id === ballOwnerId;

        this._drawPlayer(ctx, player, teamInfo, isMyControlled, isOppControlled, hasBall);
      }

      // 3. 공 렌더링
      if (matchState.ball) {
        this._drawBall(ctx, matchState.ball);
      }
    }

    _rebuildPitchCache(pitch) {
      const ctx = this.pitchCacheCtx;
      const cam = this.camera;
      const halfL = pitch.length * 0.5;
      const halfW = pitch.width * 0.5;

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 외곽 스타디움 배경
      ctx.fillStyle = '#0f291e';
      ctx.fillRect(0, 0, this.width, this.height);

      // 잔디 여백 영역
      const bgTL = cam.worldToScreen(-halfL - 3.5, -halfW - 2.5, this._p1);
      const bgTR = cam.worldToScreen(halfL + 3.5, -halfW - 2.5, this._p2);
      const bgBR = cam.worldToScreen(halfL + 3.5, halfW + 2.5, this._p3);
      const bgBL = cam.worldToScreen(-halfL - 3.5, halfW + 2.5, this._p4);

      ctx.beginPath();
      ctx.moveTo(bgTL.sx, bgTL.sy);
      ctx.lineTo(bgTR.sx, bgTR.sy);
      ctx.lineTo(bgBR.sx, bgBR.sy);
      ctx.lineTo(bgBL.sx, bgBL.sy);
      ctx.closePath();
      ctx.fillStyle = '#1b5e36';
      ctx.fill();

      // 잔디 스트라이프 (10개 구간)
      const stripeCount = 10;
      const stripeWidth = pitch.length / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        const x0 = -halfL + i * stripeWidth;
        const x1 = x0 + stripeWidth;
        const tl = cam.worldToScreen(x0, -halfW, this._p1);
        const tr = cam.worldToScreen(x1, -halfW, this._p2);
        const br = cam.worldToScreen(x1, halfW, this._p3);
        const bl = cam.worldToScreen(x0, halfW, this._p4);

        ctx.beginPath();
        ctx.moveTo(tl.sx, tl.sy);
        ctx.lineTo(tr.sx, tr.sy);
        ctx.lineTo(br.sx, br.sy);
        ctx.lineTo(bl.sx, bl.sy);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? '#237a45' : '#28854c';
        ctx.fill();
      }

      // 경기장 라인 스타일
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = Math.max(1.5, 2 * cam.zoom);

      // 1) 외곽선 (터치라인 + 골라인)
      this._strokeQuad(ctx, -halfL, -halfW, halfL, halfW);

      // 2) 중앙선
      this._strokeLine(ctx, 0, -halfW, 0, halfW);

      // 3) 중앙 원 및 센터 스폿
      this._strokeWorldCircle(ctx, 0, 0, pitch.centerCircleRadius, 40);
      this._fillWorldSpot(ctx, 0, 0, 3);

      // 4) 페널티 구역, 골 에어리어, 페널티 스폿 및 아크
      const penHalfW = pitch.penaltyAreaWidth * 0.5;
      const goalAreaHalfW = pitch.goalAreaWidth * 0.5;

      // 왼쪽 진영
      this._strokeQuad(ctx, -halfL, -penHalfW, -halfL + pitch.penaltyAreaDepth, penHalfW);
      this._strokeQuad(ctx, -halfL, -goalAreaHalfW, -halfL + pitch.goalAreaDepth, goalAreaHalfW);
      this._fillWorldSpot(ctx, -halfL + pitch.penaltySpotDist, 0, 2.5);
      this._strokePenaltyArc(ctx, -halfL + pitch.penaltySpotDist, 0, pitch.centerCircleRadius, -halfL + pitch.penaltyAreaDepth, true);

      // 오른쪽 진영
      this._strokeQuad(ctx, halfL - pitch.penaltyAreaDepth, -penHalfW, halfL, penHalfW);
      this._strokeQuad(ctx, halfL - pitch.goalAreaDepth, -goalAreaHalfW, halfL, goalAreaHalfW);
      this._fillWorldSpot(ctx, halfL - pitch.penaltySpotDist, 0, 2.5);
      this._strokePenaltyArc(ctx, halfL - pitch.penaltySpotDist, 0, pitch.centerCircleRadius, halfL - pitch.penaltyAreaDepth, false);

      // 5) 코너 구역 4곳
      const r = pitch.cornerArcRadius;
      this._strokeWorldArc(ctx, -halfL, -halfW, r, 0, Math.PI * 0.5);
      this._strokeWorldArc(ctx, halfL, -halfW, r, Math.PI * 0.5, Math.PI);
      this._strokeWorldArc(ctx, halfL, halfW, r, Math.PI, Math.PI * 1.5);
      this._strokeWorldArc(ctx, -halfL, halfW, r, Math.PI * 1.5, Math.PI * 2);

      // 6) 양쪽 골대
      this._drawGoal(ctx, -halfL, pitch.goalWidth, pitch.goalDepth, true);
      this._drawGoal(ctx, halfL, pitch.goalWidth, pitch.goalDepth, false);
    }

    _strokeLine(ctx, x1, y1, x2, y2) {
      const a = this.camera.worldToScreen(x1, y1, this._p1);
      const b = this.camera.worldToScreen(x2, y2, this._p2);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }

    _strokeQuad(ctx, xMin, yMin, xMax, yMax) {
      const tl = this.camera.worldToScreen(xMin, yMin, this._p1);
      const tr = this.camera.worldToScreen(xMax, yMin, this._p2);
      const br = this.camera.worldToScreen(xMax, yMax, this._p3);
      const bl = this.camera.worldToScreen(xMin, yMax, this._p4);

      ctx.beginPath();
      ctx.moveTo(tl.sx, tl.sy);
      ctx.lineTo(tr.sx, tr.sy);
      ctx.lineTo(br.sx, br.sy);
      ctx.lineTo(bl.sx, bl.sy);
      ctx.closePath();
      ctx.stroke();
    }

    _strokeWorldCircle(ctx, cx, cy, radius, segments) {
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const theta = (i / segments) * Math.PI * 2;
        const p = this.camera.worldToScreen(
          cx + Math.cos(theta) * radius,
          cy + Math.sin(theta) * radius,
          this._p1
        );
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
    }

    _strokeWorldArc(ctx, cx, cy, radius, startAngle, endAngle) {
      const steps = 12;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const theta = startAngle + ((endAngle - startAngle) * i) / steps;
        const p = this.camera.worldToScreen(
          cx + Math.cos(theta) * radius,
          cy + Math.sin(theta) * radius,
          this._p1
        );
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
    }

    _strokePenaltyArc(ctx, spotX, spotY, radius, boxEdgeX, isLeft) {
      const steps = 20;
      let started = false;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const theta = -Math.PI * 0.45 + (Math.PI * 0.9 * i) / steps;
        const wx = spotX + (isLeft ? 1 : -1) * Math.cos(theta) * radius;
        const wy = spotY + Math.sin(theta) * radius;
        const outsideBox = isLeft ? wx >= boxEdgeX : wx <= boxEdgeX;
        if (outsideBox) {
          const p = this.camera.worldToScreen(wx, wy, this._p1);
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
      }
      ctx.stroke();
    }

    _fillWorldSpot(ctx, wx, wy, radiusPx) {
      const p = this.camera.worldToScreen(wx, wy, this._p1);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    _drawGoal(ctx, goalLineX, goalWidth, goalDepth, isLeft) {
      const halfG = goalWidth * 0.5;
      const backX = isLeft ? goalLineX - goalDepth : goalLineX + goalDepth;

      const frontTop = this.camera.worldToScreen(goalLineX, -halfG, this._p1);
      const frontBot = this.camera.worldToScreen(goalLineX, halfG, this._p2);
      const backTop = this.camera.worldToScreen(backX, -halfG, this._p3);
      const backBot = this.camera.worldToScreen(backX, halfG, this._p4);

      ctx.beginPath();
      ctx.moveTo(frontTop.sx, frontTop.sy);
      ctx.lineTo(backTop.sx, backTop.sy);
      ctx.lineTo(backBot.sx, backBot.sy);
      ctx.lineTo(frontBot.sx, frontBot.sy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fill();

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(frontTop.sx, frontTop.sy, 3.2, 0, Math.PI * 2);
      ctx.arc(frontBot.sx, frontBot.sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawPlayer(ctx, player, teamInfo, isMyControlled, isOppControlled, hasBall) {
      const pos = this.camera.worldToScreen(player.x, player.y, this._p1);
      const s = pos.scale;
      const sx = pos.sx;
      const sy = pos.sy;

      const kit = teamInfo.kit;
      const isGK = player.position === 'GK';
      const jerseyColor = isGK ? kit.gkJersey : kit.jersey;
      const shortsColor = isGK ? kit.gkShorts : kit.shorts;
      const socksColor = isGK ? kit.gkSocks : kit.socks;
      const numColor = isGK ? kit.gkNumberColor : kit.numberColor;

      // 1) 발밑 접지 그림자
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2 * s, 9 * s, 4.2 * s, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fill();

      // 2) 선택된 선수 및 공 소유 선수 강조 링
      if (isMyControlled) {
        ctx.beginPath();
        ctx.ellipse(sx, sy + 2 * s, 14 * s, 6.8 * s, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (isOppControlled) {
        ctx.beginPath();
        ctx.ellipse(sx, sy + 2 * s, 13 * s, 6.2 * s, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      if (hasBall) {
        ctx.beginPath();
        ctx.ellipse(sx, sy + 2 * s, 17 * s, 8.2 * s, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 3) 전방 시선 방향 점
      const dir = this.camera.flipSides ? -1 : 1;
      const lookX = Math.cos(player.facing) * dir;
      const lookY = Math.sin(player.facing) * dir;
      const tipX = sx + lookX * 15 * s;
      const tipY = sy + 2 * s + lookY * 7.5 * s;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 2.2 * s, 0, Math.PI * 2);
      ctx.fillStyle = isMyControlled ? '#fde047' : 'rgba(255,255,255,0.65)';
      ctx.fill();

      // 4) 양말 및 축구화
      ctx.fillStyle = socksColor;
      ctx.fillRect(sx - 4.5 * s, sy - 5 * s, 3.2 * s, 6.5 * s);
      ctx.fillRect(sx + 1.3 * s, sy - 5 * s, 3.2 * s, 6.5 * s);

      // 5) 하의 (반바지)
      ctx.fillStyle = shortsColor;
      ctx.fillRect(sx - 6.2 * s, sy - 12 * s, 12.4 * s, 7.5 * s);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx - 6.2 * s, sy - 12 * s, 12.4 * s, 7.5 * s);

      // 6) 상의 (유니폼 저지 + 양쪽 소매)
      ctx.fillStyle = jerseyColor;
      ctx.fillRect(sx - 9.5 * s, sy - 23.5 * s, 3.5 * s, 8.5 * s);
      ctx.fillRect(sx + 6.0 * s, sy - 23.5 * s, 3.5 * s, 8.5 * s);
      ctx.fillRect(sx - 6.8 * s, sy - 24 * s, 13.6 * s, 12.5 * s);
      ctx.strokeStyle = kit.trim;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx - 6.8 * s, sy - 24 * s, 13.6 * s, 12.5 * s);

      // 7) 등번호
      ctx.fillStyle = numColor;
      ctx.font = `bold ${Math.max(9, Math.round(9.5 * s))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(player.number), sx, sy - 17.5 * s);

      // 8) 머리
      ctx.beginPath();
      ctx.arc(sx, sy - 28.5 * s, 4.4 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#f1c27d';
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 9) 내 조작 선수 머리 위 커서
      if (isMyControlled) {
        const curY = sy - 37 * s;
        ctx.beginPath();
        ctx.moveTo(sx, curY + 5 * s);
        ctx.lineTo(sx - 4.5 * s, curY - 2 * s);
        ctx.lineTo(sx + 4.5 * s, curY - 2 * s);
        ctx.closePath();
        ctx.fillStyle = '#fde047';
        ctx.fill();
      }

      // 10) 선수 이름 표시
      if (this.showPlayerNames && player.label) {
        const labelY = sy + 13 * s;
        ctx.font = `600 ${Math.max(10, Math.round(10.5 * s))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const textWidth = ctx.measureText(player.label).width;
        ctx.fillStyle = isMyControlled ? 'rgba(15, 23, 42, 0.85)' : 'rgba(15, 23, 42, 0.6)';
        ctx.fillRect(sx - textWidth * 0.5 - 4, labelY - 7, textWidth + 8, 14);

        ctx.fillStyle = isMyControlled ? '#fde047' : '#f8fafc';
        ctx.fillText(player.label, sx, labelY);
      }
    }

    _drawBall(ctx, ball) {
      const pos = this.camera.worldToScreen(ball.x, ball.y, this._p1);
      const s = pos.scale;
      const sx = pos.sx;
      const sy = pos.sy - (ball.z || 0) * 14 * s;

      // 지면 그림자
      ctx.beginPath();
      ctx.ellipse(pos.sx, pos.sy + 1.5 * s, 5 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fill();

      // 축구공
      const r = Math.max(4, 4.6 * s);
      ctx.beginPath();
      ctx.arc(sx, sy - r * 0.6, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sx, sy - r * 0.6, r * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
    }
  }

  global.OF7Renderer = MatchRenderer;
})(window);
