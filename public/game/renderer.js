// ONLINE FOOTBALL 7 — 독립형 경량 2D 경기장 렌더러 (호환 안전 버전)
(function () {
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const pickColor = (team, fallback) =>
    (team && (team.primaryColor || team.kitColor || team.color || team.jerseyColor)) || fallback;

  class OF7Renderer {
    constructor(canvas) {
      this.canvas = canvas || document.getElementById('pitchCanvas');
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.showNames = true;
      this.camX = 0;
      this.camY = 0;
      this.camScale = 0;
      this.lastTime = 0;
    }

    setShowNames(flag) {
      this.showNames = Boolean(flag);
    }

    resize(w, h, dpr) {
      if (!this.canvas) return;
      const safeDpr = Math.min(Math.max(Number(dpr) || window.devicePixelRatio || 1, 1), 2);
      const cw = Math.max(200, Math.round(Number(w) || 800));
      const ch = Math.max(150, Math.round(Number(h) || 450));
      const tw = Math.round(cw * safeDpr);
      const th = Math.round(ch * safeDpr);
      if (this.canvas.width !== tw || this.canvas.height !== th) {
        this.canvas.width = tw;
        this.canvas.height = th;
      }
    }

    _syncSize() {
      const parent = this.canvas.parentElement || this.canvas;
      const rect = parent.getBoundingClientRect();
      const w = Math.round(rect.width) || parent.clientWidth || 800;
      const h = Math.round(rect.height) || parent.clientHeight || 450;
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
      const tw = Math.max(200, Math.round(w * dpr));
      const th = Math.max(150, Math.round(h * dpr));
      if (this.canvas.width !== tw || this.canvas.height !== th) {
        this.canvas.width = tw;
        this.canvas.height = th;
      }
      return { w, h, dpr };
    }

    render(snap, arg2, arg3) {
      if (!this.canvas) this.canvas = document.getElementById('pitchCanvas');
      if (!this.canvas) return;
      if (!this.ctx) this.ctx = this.canvas.getContext('2d');
      const ctx = this.ctx;
      if (!ctx) return;

      let opts = {};
      if (arg3 && typeof arg3 === 'object') opts = arg3;
      else if (arg2 && typeof arg2 === 'object' && ('mySlot' in arg2 || 'cameraMode' in arg2 || 'showNames' in arg2 || 'flipSides' in arg2)) {
        opts = arg2;
      }

      const { w, h, dpr } = this._syncSize();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 배경
      ctx.fillStyle = '#0d2b1c';
      ctx.fillRect(0, 0, w, h);

      if (!snap) {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('경기 데이터 대기 중...', w * 0.5, h * 0.5);
        return;
      }

      const now = performance.now();
      const dt = this.lastTime ? Math.min((now - this.lastTime) / 1000, 0.05) : 0.016;
      this.lastTime = now;

      const rp = snap.pitch || {};
      const pitch = {
        length: Number(rp.length) > 10 ? Number(rp.length) : 68,
        width: Number(rp.width) > 10 ? Number(rp.width) : 44,
        goalWidth: Number(rp.goalWidth) > 2 ? Number(rp.goalWidth) : 9
      };
      const halfL = pitch.length * 0.5;
      const halfW = pitch.width * 0.5;
      const flip = Boolean(opts.flipSides);
      const cameraMode = opts.cameraMode === 'full' ? 'full' : 'broadcast';
      const showNames = typeof opts.showNames === 'boolean' ? opts.showNames : this.showNames;

      const fit = Math.min((w - 56) / (pitch.length + 6), (h - 44) / (pitch.width + 5));
      const safeFit = Number.isFinite(fit) && fit > 1 ? fit : 10;
      const targetScale = cameraMode === 'broadcast' ? safeFit * 1.24 : safeFit;

      const bxW = Number.isFinite(Number(snap.ball?.x)) ? Number(snap.ball.x) : 0;
      const byW = Number.isFinite(Number(snap.ball?.y)) ? Number(snap.ball.y) : 0;
      const tx = cameraMode === 'broadcast' ? clamp((flip ? -bxW : bxW) * 0.36, -halfL * 0.34, halfL * 0.34) : 0;
      const ty = cameraMode === 'broadcast' ? clamp((flip ? -byW : byW) * 0.28, -halfW * 0.25, halfW * 0.25) : 0;

      const k = 1 - Math.exp(-8 * dt);
      if (this.camScale <= 0 || !Number.isFinite(this.camScale)) {
        this.camScale = targetScale;
        this.camX = tx;
        this.camY = ty;
      } else {
        this.camScale += (targetScale - this.camScale) * k;
        this.camX += (tx - this.camX) * k;
        this.camY += (ty - this.camY) * k;
      }

      const sc = this.camScale;
      const toSX = (wx) => w * 0.5 + (((flip ? -wx : wx) - this.camX) * sc);
      const toSY = (wy) => h * 0.5 + (((flip ? -wy : wy) - this.camY) * sc);

      const left = toSX(-halfL);
      const right = toSX(halfL);
      const top = toSY(-halfW);
      const bottom = toSY(halfW);
      const fw = right - left;
      const fh = bottom - top;
      const mx = toSX(0);
      const my = toSY(0);

      // 외곽 잔디 여백
      const apron = 2.6 * sc;
      ctx.fillStyle = '#125027';
      ctx.fillRect(left - apron, top - apron, fw + apron * 2, fh + apron * 2);

      // 잔디 줄무늬
      const stripes = 12;
      const sw = fw / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#1d7e3f' : '#187036';
        ctx.fillRect(left + i * sw, top, sw + 0.6, fh);
      }

      // 경기장 흰 라인
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(left, top, fw, fh);

      ctx.beginPath();
      ctx.moveTo(mx, top);
      ctx.lineTo(mx, bottom);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(mx, my, 6.2 * sc, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(2.6, 0.34 * sc), 0, Math.PI * 2);
      ctx.fill();

      // 페널티 박스 / 골 에어리어 / 페널티 스팟
      const penL = 10.5 * sc;
      const penH = 21 * sc;
      const gaL = 4.2 * sc;
      const gaH = 12 * sc;
      ctx.strokeRect(left, my - penH * 0.5, penL, penH);
      ctx.strokeRect(right - penL, my - penH * 0.5, penL, penH);
      ctx.strokeRect(left, my - gaH * 0.5, gaL, gaH);
      ctx.strokeRect(right - gaL, my - gaH * 0.5, gaL, gaH);

      ctx.beginPath();
      ctx.arc(left + 7.2 * sc, my, Math.max(2, 0.25 * sc), 0, Math.PI * 2);
      ctx.arc(right - 7.2 * sc, my, Math.max(2, 0.25 * sc), 0, Math.PI * 2);
      ctx.fill();

      // 코너 아크
      const cR = 1.2 * sc;
      ctx.beginPath(); ctx.arc(left, top, cR, 0, Math.PI * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(right, top, cR, Math.PI * 0.5, Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(right, bottom, cR, Math.PI, Math.PI * 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(left, bottom, cR, Math.PI * 1.5, Math.PI * 2); ctx.stroke();

      // 골대 그물
      const gh = pitch.goalWidth * 0.5;
      const gd = 1.9 * sc;
      const gyT = toSY(-gh);
      const gyH = toSY(gh) - gyT;
      const drawNet = (gx) => {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.14)';
        ctx.fillRect(gx, gyT, gd, gyH);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let r = 1; r < 5; r++) {
          const y = gyT + (gyH * r) / 5;
          ctx.moveTo(gx, y);
          ctx.lineTo(gx + gd, y);
        }
        ctx.moveTo(gx + gd * 0.5, gyT);
        ctx.lineTo(gx + gd * 0.5, gyT + gyH);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(gx, gyT, gd, gyH);
      };
      drawNet(left - gd);
      drawNet(right);

      // 세트피스 강조 원
      if (snap.setPiece) {
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(toSX(bxW), toSY(byW), Math.max(10, (1.1 + Math.sin(now * 0.008) * 0.28) * sc), 0, Math.PI * 2);
        ctx.stroke();
      }

      // 선수 렌더링
      const homeColor = pickColor(snap.teams?.[1], '#2563eb');
      const awayColor = pickColor(snap.teams?.[2], '#ef4444');
      const me = opts.mySlot === 2 ? 2 : 1;
      const myCtrlId = snap.controlledPlayerIds?.[me];
      const oppCtrlId = snap.controlledPlayerIds?.[me === 1 ? 2 : 1];
      const bob = Math.sin(now * 0.008) * 2;
      const players = Array.isArray(snap.players)
        ? snap.players.slice().sort((a, b) => (Number(a.y) || 0) - (Number(b.y) || 0))
        : [];

      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        const px = Number(p.x);
        const py = Number(p.y);
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

        const sx = toSX(px);
        const sy = toSY(py);
        const pr = Math.max(8.5, 0.62 * sc);
        const isMe = p.id === myCtrlId;
        const isOpp = p.id === oppCtrlId;
        const isGk = String(p.position || '').toUpperCase() === 'GK';

        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.beginPath();
        ctx.ellipse(sx, sy + pr * 0.72, pr * 0.92, pr * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isMe) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(sx, sy, pr + 4.5, 0, Math.PI * 2);
          ctx.stroke();

          const tip = sy - pr - 7 + bob;
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(sx, tip);
          ctx.lineTo(sx - 5.5, tip - 8);
          ctx.lineTo(sx + 5.5, tip - 8);
          ctx.closePath();
          ctx.fill();
        } else if (isOpp) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(sx, sy, pr + 3.2, 0, Math.PI * 2);
          ctx.stroke();
        }

        const ang = (Number(p.facing) || 0) + (flip ? Math.PI : 0);
        ctx.fillStyle = isMe ? '#fde047' : 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(sx + Math.cos(ang) * (pr + 2), sy + Math.sin(ang) * (pr + 2), 2.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = p.slot === 1 ? homeColor : awayColor;
        ctx.beginPath();
        ctx.arc(sx, sy, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isGk ? '#fbbf24' : '#ffffff';
        ctx.lineWidth = isGk ? 2.5 : 1.6;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.max(9, Math.round(pr * 0.96))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(p.number ?? ''), sx, sy + 0.5);

        if (isMe) {
          const sr = clamp((Number(p.stamina) || 0) / 100, 0, 1);
          const bw = pr * 2.1;
          const by = sy + pr + (showNames ? 18 : 5);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(sx - bw * 0.5, by, bw, 4);
          ctx.fillStyle = sr > 0.45 ? '#22c55e' : sr > 0.2 ? '#facc15' : '#ef4444';
          ctx.fillRect(sx - bw * 0.5, by, bw * sr, 4);
        }

        if (showNames) {
          const txt = p.label || p.position || '';
          if (txt) {
            ctx.font = '600 10px system-ui, sans-serif';
            const tw = ctx.measureText(txt).width + 8;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.74)';
            ctx.fillRect(sx - tw * 0.5, sy + pr + 3, tw, 13);
            ctx.fillStyle = '#f8fafc';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(txt, sx, sy + pr + 9.5);
          }
        }
      }

      // 공 렌더링
      if (snap.ball) {
        const bz = Math.max(0, Number(snap.ball.z) || 0);
        const bx = toSX(bxW);
        const by = toSY(byW);
        const br = Math.max(4.5, 0.34 * sc) + Math.min(4.8, bz * 0.85);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.ellipse(bx, by + 2.5, Math.max(3.5, br * 0.85), Math.max(2, br * 0.48), 0, 0, Math.PI * 2);
        ctx.fill();

        const ly = by - bz * sc * 0.65;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, ly, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(bx + br * 0.25, ly - br * 0.2, Math.max(1.2, br * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  window.OF7Renderer = OF7Renderer;
})();
