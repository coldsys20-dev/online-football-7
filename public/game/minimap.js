// 하단 중계 스타일 7대7 경량 미니맵(레이더) 모듈 (슬림·반투명 버전)
(function () {
  function pickTeamColor(team, fallback) {
    if (!team) return fallback;
    return team.primaryColor || team.kitColor || team.color || team.jerseyColor || fallback;
  }

  class OF7Minimap {
    constructor(canvas) {
      this.canvas = canvas || null;
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.bgCanvas = document.createElement('canvas');
      this.bgCtx = this.bgCanvas.getContext('2d');
      this.lastBgKey = '';
    }

    _ensureSize() {
      if (!this.canvas) return { w: 0, h: 0 };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = this.canvas.getBoundingClientRect();
      const cssW = Math.round(rect.width) || this.canvas.clientWidth || 154;
      const cssH = Math.round(rect.height) || this.canvas.clientHeight || 80;
      const targetW = Math.max(100, Math.round(cssW * dpr));
      const targetH = Math.max(55, Math.round(cssH * dpr));

      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }

      if (this.ctx) {
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      return { w: cssW, h: cssH, dpr };
    }

    _buildPitchBackground(w, h, dpr, pitch) {
      const key = `${w}x${h}x${dpr}_${pitch.length}_${pitch.width}_${pitch.goalWidth}`;
      if (this.lastBgKey === key) return;
      this.lastBgKey = key;

      this.bgCanvas.width = Math.max(100, Math.round(w * dpr));
      this.bgCanvas.height = Math.max(55, Math.round(h * dpr));

      const ctx = this.bgCtx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const padX = 6;
      const padY = 5;
      const drawW = w - padX * 2;
      const drawH = h - padY * 2;

      // 뒤쪽 선수가 그대로 비치도록 옅은 반투명 베이스
      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(0, 0, w, h, 7);
      } else {
        ctx.rect(0, 0, w, h);
      }
      ctx.fill();

      // 아주 옅은 잔디 줄무늬
      const stripes = 8;
      const stripeW = drawW / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(22, 101, 52, 0.16)' : 'rgba(15, 75, 38, 0.16)';
        ctx.fillRect(padX + i * stripeW, padY, stripeW + 0.5, drawH);
      }

      // 경기장 라인
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(padX, padY, drawW, drawH);

      // 하프라인
      const midX = padX + drawW * 0.5;
      const midY = padY + drawH * 0.5;
      ctx.beginPath();
      ctx.moveTo(midX, padY);
      ctx.lineTo(midX, padY + drawH);
      ctx.stroke();

      // 센터 서클 & 센터 스팟
      const circleR = Math.min(drawW, drawH) * 0.16;
      ctx.beginPath();
      ctx.arc(midX, midY, circleR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(241, 245, 249, 0.6)';
      ctx.beginPath();
      ctx.arc(midX, midY, 1.2, 0, Math.PI * 2);
      ctx.fill();

      // 페널티 박스 (양쪽)
      const penW = drawW * 0.155;
      const penH = drawH * 0.48;
      ctx.strokeRect(padX, midY - penH * 0.5, penW, penH);
      ctx.strokeRect(padX + drawW - penW, midY - penH * 0.5, penW, penH);

      // 골문 표시 (양쪽)
      const goalH = Math.max(9, (pitch.goalWidth / pitch.width) * drawH);
      const goalD = 3;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.62)';
      ctx.strokeRect(padX - goalD, midY - goalH * 0.5, goalD, goalH);
      ctx.strokeRect(padX + drawW, midY - goalH * 0.5, goalD, goalH);
    }

    render(snapshot, options) {
      if (!this.canvas || !this.ctx || !snapshot || !Array.isArray(snapshot.players) || !snapshot.ball) {
        return;
      }

      const opts = options || {};
      const { w, h, dpr } = this._ensureSize();
      if (w <= 0 || h <= 0) return;

      const rawPitch = opts.pitch || snapshot.pitch || {};
      const pitch = {
        length: rawPitch.length || 68,
        width: rawPitch.width || 44,
        goalWidth: rawPitch.goalWidth || 9
      };

      this._buildPitchBackground(w, h, dpr, pitch);

      const ctx = this.ctx;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(this.bgCanvas, 0, 0, w, h);

      const padX = 6;
      const padY = 5;
      const drawW = w - padX * 2;
      const drawH = h - padY * 2;
      const halfL = pitch.length * 0.5;
      const halfW = pitch.width * 0.5;
      const flip = Boolean(opts.flipSides);

      const toScreenX = (wx) => padX + (((flip ? -wx : wx) + halfL) / pitch.length) * drawW;
      const toScreenY = (wy) => padY + (((flip ? -wy : wy) + halfW) / pitch.width) * drawH;

      const teams = opts.teams || snapshot.teams || {};
      const homeColor = opts.homeColor || pickTeamColor(teams[1], '#2563eb');
      const awayColor = opts.awayColor || pickTeamColor(teams[2], '#ef4444');
      const mySlot = opts.mySlot === 2 ? 2 : 1;
      const controlled = snapshot.controlledPlayerIds || {};
      const myCtrlId = controlled[mySlot];
      const oppCtrlId = controlled[mySlot === 1 ? 2 : 1];

      const players = snapshot.players;
      const drawDot = (p, isMyCtrl, isOppCtrl) => {
        const sx = toScreenX(p.x);
        const sy = toScreenY(p.y);
        const isGk = String(p.position || '').toUpperCase() === 'GK';
        const r = isMyCtrl ? 4.0 : isGk ? 3.3 : 3.0;

        if (isMyCtrl) {
          ctx.beginPath();
          ctx.arc(sx, sy, r + 2.0, 0, Math.PI * 2);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else if (isOppCtrl) {
          ctx.beginPath();
          ctx.arc(sx, sy, r + 1.3, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fillStyle = p.slot === 1 ? homeColor : awayColor;
        ctx.fill();

        ctx.lineWidth = isGk ? 1.3 : 0.7;
        ctx.strokeStyle = isGk ? '#fbbf24' : 'rgba(15, 23, 42, 0.6)';
        ctx.stroke();
      };

      let myCtrlPlayer = null;
      let oppCtrlPlayer = null;
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (p.id === myCtrlId) {
          myCtrlPlayer = p;
        } else if (p.id === oppCtrlId) {
          oppCtrlPlayer = p;
        } else {
          drawDot(p, false, false);
        }
      }
      if (oppCtrlPlayer) drawDot(oppCtrlPlayer, false, true);
      if (myCtrlPlayer) drawDot(myCtrlPlayer, true, false);

      // 공 위치 표시
      const ball = snapshot.ball;
      const bx = toScreenX(ball.x);
      const by = toScreenY(ball.y);
      const heightBoost = Math.min(1.1, Math.max(0, (ball.z || 0) * 0.2));
      const br = 2.2 + heightBoost;

      if (snapshot.setPiece) {
        const pulse = 4.4 + Math.sin(performance.now() * 0.008) * 1.3;
        ctx.beginPath();
        ctx.arc(bx, by, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  window.OF7Minimap = OF7Minimap;
})();
