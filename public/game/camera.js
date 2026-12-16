(function (global) {
  'use strict';

  class BroadcastCamera {
    constructor(pitchConfig) {
      this.pitch = pitchConfig || { length: 68, width: 46 };
      this.x = 0;
      this.y = 0;
      this.targetX = 0;
      this.targetY = 0;
      this.zoom = 1.0;
      this.targetZoom = 1.0;

      // 'BROADCAST' (공+조작선수 추적 중계 시점) | 'FULL_PITCH' (전체 경기장 조망)
      this.mode = 'BROADCAST';
      this.flipSides = false; // 후반전 진영 교대 시 시점 반전용

      this.viewportWidth = 960;
      this.viewportHeight = 540;
      this.basePixelsPerMeter = 16;

      // 크롬북 4GB RAM 가비지 컬렉션(GC) 방지를 위한 재사용 투영 버퍼
      this._projOut = { sx: 0, sy: 0, scale: 1 };
    }

    setPitchConfig(pitchConfig) {
      if (pitchConfig) {
        this.pitch = pitchConfig;
      }
    }

    setMode(mode) {
      this.mode = mode === 'FULL_PITCH' ? 'FULL_PITCH' : 'BROADCAST';
    }

    toggleMode() {
      this.mode = this.mode === 'BROADCAST' ? 'FULL_PITCH' : 'BROADCAST';
      return this.mode;
    }

    resize(viewportWidth, viewportHeight) {
      this.viewportWidth = Math.max(320, viewportWidth);
      this.viewportHeight = Math.max(240, viewportHeight);

      const padLength = this.pitch.length + 10;
      const padWidth = this.pitch.width + 10;
      const scaleX = this.viewportWidth / padLength;
      const scaleY = (this.viewportHeight * 1.16) / padWidth;
      this.basePixelsPerMeter = Math.min(scaleX, scaleY);
    }

    snapTo(x, y) {
      this.x = x;
      this.y = y;
      this.targetX = x;
      this.targetY = y;
    }

    update(dt, ball, controlledPlayer) {
      const safeDt = Math.min(Math.max(dt || 0.016, 0.001), 0.1);

      if (this.mode === 'FULL_PITCH') {
        this.targetX = 0;
        this.targetY = 0;
        this.targetZoom = 1.0;
      } else {
        // 중계형 카메라: 공(70%)과 직접 조작 선수(30%)의 가중 중심 추적
        const bx = ball ? ball.x : 0;
        const by = ball ? ball.y : 0;
        const px = controlledPlayer ? controlledPlayer.x : bx;
        const py = controlledPlayer ? controlledPlayer.y : by;

        const desiredX = bx * 0.7 + px * 0.3;
        const desiredY = by * 0.7 + py * 0.3;

        // 과도한 확대·축소 금지 (1.04 ~ 1.18 범위 내 완만한 조절)
        const dist = Math.hypot(bx - px, by - py);
        const dynamicZoom = 1.16 - Math.min(dist / 45, 1) * 0.10;
        this.targetZoom = Math.max(1.04, Math.min(1.18, dynamicZoom));

        // 경기장 경계를 벗어나지 않도록 카메라 이동 범위 제한
        const effectivePpm = this.basePixelsPerMeter * this.targetZoom;
        const halfViewW = (this.viewportWidth * 0.5) / effectivePpm;
        const halfViewH = (this.viewportHeight * 0.5) / (effectivePpm * 0.84);

        const maxCamX = Math.max(0, this.pitch.length * 0.5 + 4.5 - halfViewW);
        const maxCamY = Math.max(0, this.pitch.width * 0.5 + 3.5 - halfViewH);

        this.targetX = Math.max(-maxCamX, Math.min(maxCamX, desiredX));
        this.targetY = Math.max(-maxCamY, Math.min(maxCamY, desiredY));
      }

      // 부드러운 지수 감쇠 보간 (순간이동 방지)
      const smoothFactor = 1 - Math.exp(-6.5 * safeDt);
      this.x += (this.targetX - this.x) * smoothFactor;
      this.y += (this.targetY - this.y) * smoothFactor;
      this.zoom += (this.targetZoom - this.zoom) * smoothFactor;
    }

    /**
     * 월드 좌표(미터) -> 화면 픽셀 좌표 변환 (재사용 버퍼 반환)
     */
    worldToScreen(wx, wy, out) {
      const target = out || this._projOut;
      const dir = this.flipSides ? -1 : 1;

      const relX = (wx - this.x) * dir;
      const relY = (wy - this.y) * dir;

      const halfDepth = this.pitch.width * 0.5;
      const depthNorm = Math.max(-1.2, Math.min(1.2, (wy * dir) / halfDepth));
      const perspectiveFactor = 1.0 + depthNorm * 0.065;
      const verticalTilt = 0.84;

      const ppm = this.basePixelsPerMeter * this.zoom;
      target.sx = this.viewportWidth * 0.5 + relX * ppm * perspectiveFactor;
      target.sy = this.viewportHeight * 0.5 + relY * ppm * verticalTilt;
      target.scale = (ppm / 16) * perspectiveFactor;
      return target;
    }
  }

  global.OF7Camera = BroadcastCamera;
})(window);
