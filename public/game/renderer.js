// ONLINE FOOTBALL 7 — 2D 경기장 렌더러 (확장 구장·피파식 절반 시야 추적 카메라·페널티 아크)
(function () {
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  function isLightHex(hex) {
    if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return false;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (r * 0.299 + g * 0.587 + b * 0.114) > 195;
  }

  class OF7Renderer {
    constructor(canvas) {
      this.canvas = canvas || document.getElementById('pitchCanvas');
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.showNames = true;
      this.camX = 0;
      this.camY = 0;
      this.leadX = 0;
      this.leadY = 0;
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

    render(snap, opts = {}) {
      if (!this.canvas) this.canvas = document.getElementById('pitchCanvas');
      if (!this.canvas) return;
      if (!this.ctx) this.ctx = this.canvas.getContext('2d');
      const ctx = this.ctx;
      if (!ctx) return;

      const { w, h, dpr } = this._syncSize();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 스타디움 외곽 배경
      ctx.fillStyle = '#0b2416';
      ctx.fillRect(0, 0, w, h);
      if (!snap) return;

      const now = performance.now();
      const dt = this.lastTime ? Math.min((now - this.lastTime) / 1000, 0.05) : 0.016;
      this.lastTime = now;

      const rp = snap.pitch || {};
      const pitch = {
        length: Number(rp.length) > 10 ? Number(rp.length) : 96,
        width: Number(rp.width) > 10 ? Number(rp.width) : 52,
        goalWidth: Number(rp.goalWidth) > 2 ? Number(rp.goalWidth) : 9.8
      };
      const isBig = pitch.length >= 84;
      const halfL = pitch.length * 0.5;
      const halfW = pitch.width * 0.5;
      const flip = Boolean(opts.flipSides);
      const cameraMode = opts.cameraMode === 'full' ? 'full' : 'broadcast';
      const showNames = typeof opts.showNames === 'boolean' ? opts.showNames : this.showNames;

      const apronWorld = 3.8;
      const fit = Math.min(
        (w - 36) / (pitch.length + apronWorld * 2),
        (h - 28) / (pitch.width + apronWorld * 2)
      );
      const safeFit = Number.isFinite(fit) && fit > 1 ? fit : 9;

      // 브로드캐스트 카메라: 경기장 절반~68% 정도만 큼직하게 보여주고 공 흐름을 추적
      const broadcastVisW = pitch.length * 0.60;
      const broadcastVisH = pitch.width * 0.58;
      const broadcastScale = Math.max(
        safeFit * 1.15,
        Math.min(w / broadcastVisW, h / broadcastVisH)
      );
      const targetScale = cameraMode === 'broadcast' ? broadcastScale : safeFit;

      const kScale = 1 - Math.exp(-6.5 * dt);
      if (this.camScale <= 0 || !Number.isFinite(this.camScale)) {
        this.camScale = targetScale;
      } else {
        this.camScale += (targetScale - this.camScale) * kScale;
      }
      const sc = this.camScale;

      // 뷰포트 크기 대비 카메라 이동 범위 제한 (경기장 밖 빈 여백 방지)
      const viewHalfW = w / (2 * sc);
      const viewHalfH = h / (2 * sc);
      const maxCamX = Math.max(0, (halfL + apronWorld) - viewHalfW);
      const maxCamY = Math.max(0, (halfW + apronWorld) - viewHalfH);

      const bxW = Number.isFinite(Number(snap.ball?.x)) ? Number(snap.ball.x) : 0;
      const byW = Number.isFinite(Number(snap.ball?.y)) ? Number(snap.ball.y) : 0;
      const bvxW = Number.isFinite(Number(snap.ball?.vx)) ? Number(snap.ball.vx) : 0;
      const bvyW = Number.isFinite(Number(snap.ball?.vy)) ? Number(snap.ball.vy) : 0;

      const me = opts.mySlot === 2 ? 2 : 1;
      const myCtrlId = snap.controlledPlayerIds?.[me];
      const oppCtrlId = snap.controlledPlayerIds?.[me === 1 ? 2 : 1];
      const playersArr = Array.isArray(snap.players) ? snap.players : [];

      let ownerObj = null;
      let myCtrlObj = null;
      const ownerId = snap.ball?.ownerId || null;
      for (let i = 0; i < playersArr.length; i++) {
        const p = playersArr[i];
        if (ownerId && p.id === ownerId) ownerObj = p;
        if (myCtrlId && p.id === myCtrlId) myCtrlObj = p;
      }

      // 공 위치·속도·진행 방향 기반 시야 선행 이동 (Look-ahead)
      let rawLeadX = 0;
      let rawLeadY = 0;
      if (cameraMode === 'broadcast') {
        const sbvx = flip ? -bvxW : bvxW;
        const sbvy = flip ? -bvyW : bvyW;
        if (ownerObj) {
          const ang = (Number(ownerObj.facing) || 0) + (flip ? Math.PI : 0);
          const ovx = flip ? -(Number(ownerObj.vx) || 0) : (Number(ownerObj.vx) || 0);
          const ovy = flip ? -(Number(ownerObj.vy) || 0) : (Number(ownerObj.vy) || 0);
          rawLeadX = clamp(ovx * 0.45 + Math.cos(ang) * 2.8, -7.0, 7.0);
          rawLeadY = clamp(ovy * 0.28 + Math.sin(ang) * 1.4, -3.8, 3.8);
        } else {
          rawLeadX = clamp(sbvx * 0.36, -8.5, 8.5);
          rawLeadY = clamp(sbvy * 0.22, -4.2, 4.2);
        }
      }

      const kLead = 1 - Math.exp(-3.6 * dt);
      if (!Number.isFinite(this.leadX) || !Number.isFinite(this.leadY)) {
        this.leadX = rawLeadX;
        this.leadY = rawLeadY;
      } else {
        this.leadX += (rawLeadX - this.leadX) * kLead;
        this.leadY += (rawLeadY - this.leadY) * kLead;
      }

      let tx = 0;
      let ty = 0;
      if (cameraMode === 'broadcast') {
        let focusX = flip ? -bxW : bxW;
        let focusY = flip ? -byW : byW;

        // 조작 중인 선수가 공 근처에 있으면 살짝 함께 담아 시야 확보
        if (myCtrlObj && Number.isFinite(Number(myCtrlObj.x)) && Number.isFinite(Number(myCtrlObj.y))) {
          const mDist = Math.hypot(Number(myCtrlObj.x) - bxW, Number(myCtrlObj.y) - byW);
          if (mDist < 24) {
            const mxW = flip ? -Number(myCtrlObj.x) : Number(myCtrlObj.x);
            const myW = flip ? -Number(myCtrlObj.y) : Number(myCtrlObj.y);
            focusX = focusX * 0.88 + mxW * 0.12;
            focusY = focusY * 0.88 + myW * 0.12;
          }
        }

        tx = clamp(focusX + this.leadX, -maxCamX, maxCamX);
        ty = clamp(focusY + this.leadY, -maxCamY, maxCamY);
      }

      const kPos = 1 - Math.exp(-5.4 * dt);
      if (!Number.isFinite(this.camX) || !Number.isFinite(this.camY)) {
        this.camX = tx;
        this.camY = ty;
      } else {
        this.camX = clamp(this.camX + (tx - this.camX) * kPos, -maxCamX, maxCamX);
        this.camY = clamp(this.camY + (ty - this.camY) * kPos, -maxCamY, maxCamY);
      }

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

      // 외곽 잔디 여백 & 경기장 테두리
      const apron = apronWorld * sc;
      ctx.fillStyle = '#125027';
      ctx.fillRect(left - apron, top - apron, fw + apron * 2, fh + apron * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(left - apron, top - apron, fw + apron * 2, fh + apron * 2);

      // 잔디 줄무늬 (확장 구장 16줄)
      const stripes = isBig ? 16 : 12;
      const sw = fw / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#1d7e3f' : '#187036';
        ctx.fillRect(left + i * sw, top, sw + 0.6, fh);
      }

      // 경기장 라인 & 센터 서클
      const dims = isBig
        ? { penLen: 14.5, penH: 26.0, gaLen: 5.5, gaH: 14.8, penSpot: 9.8, penArcR: 7.2, centerR: 8.2 }
        : { penLen: 10.5, penH: 21.0, gaLen: 4.2, gaH: 12.0, penSpot: 7.2, penArcR: 5.4, centerR: 6.2 };

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(left, top, fw, fh);
      ctx.beginPath(); ctx.moveTo(mx, top); ctx.lineTo(mx, bottom); ctx.stroke();
      ctx.beginPath(); ctx.arc(mx, my, dims.centerR * sc, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(mx, my, Math.max(2.6, 0.30 * sc), 0, Math.PI * 2); ctx.fill();

      // 페널티 박스 · 골 에어리어 · 스팟 · 페널티 아크(D존)
      const penL = dims.penLen * sc;
      const penH = dims.penH * sc;
      const gaL = dims.gaLen * sc;
      const gaH = dims.gaH * sc;
      const spotOff = dims.penSpot * sc;
      const arcR = dims.penArcR * sc;
      const arcAng = Math.acos(clamp((dims.penLen - dims.penSpot) / dims.penArcR, -1, 1));

      ctx.strokeRect(left, my - penH * 0.5, penL, penH);
      ctx.strokeRect(right - penL, my - penH * 0.5, penL, penH);
      ctx.strokeRect(left, my - gaH * 0.5, gaL, gaH);
      ctx.strokeRect(right - gaL, my - gaH * 0.5, gaL, gaH);

      ctx.beginPath();
      ctx.arc(left + spotOff, my, arcR, -arcAng, arcAng);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(right - spotOff, my, arcR, Math.PI - arcAng, Math.PI + arcAng);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(left + spotOff, my, Math.max(2, 0.24 * sc), 0, Math.PI * 2);
      ctx.arc(right - spotOff, my, Math.max(2, 0.24 * sc), 0, Math.PI * 2);
      ctx.fill();

      // 코너 아크 & 코너 깃발
      const cR = 1.3 * sc;
      ctx.beginPath(); ctx.arc(left, top, cR, 0, Math.PI * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(right, top, cR, Math.PI * 0.5, Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(right, bottom, cR, Math.PI, Math.PI * 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(left, bottom, cR, Math.PI * 1.5, Math.PI * 2); ctx.stroke();

      const flags = [[left, top], [right, top], [right, bottom], [left, bottom]];
      ctx.fillStyle = '#facc15';
      for (let i = 0; i < flags.length; i++) {
        ctx.beginPath();
        ctx.arc(flags[i][0], flags[i][1], Math.max(2.6, 0.22 * sc), 0, Math.PI * 2);
        ctx.fill();
      }

      // 양쪽 골대 & 그물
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
          ctx.moveTo(gx, y); ctx.lineTo(gx + gd, y);
        }
        ctx.moveTo(gx + gd * 0.5, gyT); ctx.lineTo(gx + gd * 0.5, gyT + gyH);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(gx, gyT, gd, gyH);
      };
      drawNet(left - gd);
      drawNet(right);

      if (snap.setPiece) {
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(toSX(bxW), toSY(byW), Math.max(10, (1.1 + Math.sin(now * 0.008) * 0.28) * sc), 0, Math.PI * 2);
        ctx.stroke();
      }

      // 선수 렌더링 (국가대표 홈/원정·줄무늬·GK 색상 반영)
      const teams = snap.teams || {};
      const bob = Math.sin(now * 0.008) * 2;
      const players = playersArr.slice().sort((a, b) => (Number(a.y) || 0) - (Number(b.y) || 0));

      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        const px = Number(p.x);
        const py = Number(p.y);
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

        const sx = toSX(px);
        const sy = toSY(py);
        const pr = Math.max(8.5, 0.58 * sc);
        if (sx < -48 || sx > w + 48 || sy < -48 || sy > h + 48) continue;

        const isMe = p.id === myCtrlId;
        const isOpp = p.id === oppCtrlId;
        const isGk = String(p.position || '').toUpperCase() === 'GK';
        const team = p.slot === 1 ? teams[1] : teams[2];
        const fillCol = isGk
          ? (team?.gkColor || '#eab308')
          : (team?.primaryColor || (p.slot === 1 ? '#dc2626' : '#1e3a8a'));
        const numCol = isGk
          ? (team?.gkTextColor || '#0f172a')
          : (team?.textColor || (isLightHex(fillCol) ? '#0f172a' : '#ffffff'));
        const stripeCol = !isGk && team?.stripeColor ? team.stripeColor : null;
        const ringCol = isGk ? '#fbbf24' : (isLightHex(fillCol) ? '#0f172a' : '#ffffff');

        // 그림자
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.beginPath(); ctx.ellipse(sx, sy + pr * 0.72, pr * 0.92, pr * 0.42, 0, 0, Math.PI * 2); ctx.fill();

        // 조작 커서
        if (isMe) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(sx, sy, pr + 4.5, 0, Math.PI * 2); ctx.stroke();
          const tip = sy - pr - 7 + bob;
          ctx.fillStyle = '#fde047';
          ctx.beginPath(); ctx.moveTo(sx, tip); ctx.lineTo(sx - 5.5, tip - 8); ctx.lineTo(sx + 5.5, tip - 8); ctx.closePath(); ctx.fill();
        } else if (isOpp) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(sx, sy, pr + 3.2, 0, Math.PI * 2); ctx.stroke();
        }

        // 시선 방향 점
        const ang = (Number(p.facing) || 0) + (flip ? Math.PI : 0);
        ctx.fillStyle = isMe ? '#fde047' : 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath(); ctx.arc(sx + Math.cos(ang) * (pr + 2.2), sy + Math.sin(ang) * (pr + 2.2), 2.5, 0, Math.PI * 2); ctx.fill();

        // 유니폼 원형 & 세로 줄무늬
        ctx.save();
        ctx.beginPath(); ctx.arc(sx, sy, pr, 0, Math.PI * 2);
        ctx.fillStyle = fillCol; ctx.fill();
        if (stripeCol) {
          ctx.clip();
          const stripeW = pr * 0.42;
          ctx.fillStyle = stripeCol;
          ctx.fillRect(sx - stripeW * 1.5, sy - pr, stripeW * 0.85, pr * 2);
          ctx.fillRect(sx + stripeW * 0.65, sy - pr, stripeW * 0.85, pr * 2);
        }
        ctx.restore();

        ctx.strokeStyle = ringCol;
        ctx.lineWidth = isGk ? 2.5 : (isLightHex(fillCol) ? 1.9 : 1.5);
        ctx.beginPath(); ctx.arc(sx, sy, pr, 0, Math.PI * 2); ctx.stroke();

        // 등번호
        ctx.fillStyle = numCol;
        ctx.font = `800 ${Math.max(9, Math.round(pr * 0.94))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(p.number ?? ''), sx, sy + 0.5);

        // 조작 선수 체력 바
        if (isMe) {
          const sr = clamp((Number(p.stamina) || 0) / 100, 0, 1);
          const bw = pr * 2.1;
          const by = sy + pr + (showNames ? 18 : 5);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(sx - bw * 0.5, by, bw, 4);
          ctx.fillStyle = sr > 0.45 ? '#22c55e' : sr > 0.2 ? '#facc15' : '#ef4444';
          ctx.fillRect(sx - bw * 0.5, by, bw * sr, 4);
        }

        // 이름 라벨
        if (showNames) {
          const txt = p.label || p.position || '';
          if (txt) {
            ctx.font = '600 10px system-ui, sans-serif';
            const tw = ctx.measureText(txt).width + 8;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
            ctx.fillRect(sx - tw * 0.5, sy + pr + 3, tw, 13);
            ctx.fillStyle = '#f8fafc';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(txt, sx, sy + pr + 9.5);
          }
        }
      }

      // 공 렌더링 (+ 화면 밖 이탈 시 가장자리 방향 화살표)
      if (snap.ball) {
        const bz = Math.max(0, Number(snap.ball.z) || 0);
        const bx = toSX(bxW);
        const by = toSY(byW);
        const br = Math.max(4.5, 0.30 * sc) + Math.min(4.8, bz * 0.85);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath(); ctx.ellipse(bx, by + 2.5, Math.max(3.5, br * 0.85), Math.max(2, br * 0.48), 0, 0, Math.PI * 2); ctx.fill();
        const ly = by - bz * sc * 0.65;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(bx, ly, br, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#1e293b';
        ctx.beginPath(); ctx.arc(bx + br * 0.25, ly - br * 0.2, Math.max(1.2, br * 0.28), 0, Math.PI * 2); ctx.fill();

        if (bx < 12 || bx > w - 12 || ly < 12 || ly > h - 12) {
          const ex = clamp(bx, 18, w - 18);
          const ey = clamp(ly, 18, h - 18);
          const ang = Math.atan2(ly - ey, bx - ex);
          ctx.save();
          ctx.translate(ex, ey);
          ctx.rotate(ang);
          ctx.fillStyle = '#fde047';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(9, 0);
          ctx.lineTo(-6, -6);
          ctx.lineTo(-6, 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  window.OF7Renderer = OF7Renderer;
})();
