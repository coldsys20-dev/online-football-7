// FC 온라인 스타일 키보드 입력 모듈 (크롬북 한/영 상태 무관 e.code 기준)
(function () {
  const CHARGE_MAX_MS = 700;
  const ACTION_KEY_MAP = {
    KeyS: 'PASS_SHORT',
    KeyW: 'PASS_THROUGH',
    KeyA: 'PASS_LOB',
    KeyD: 'SHOOT'
  };
  const PREVENT_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'
  ]);

  class OF7Input {
    constructor() {
      this.enabled = false;
      this.keys = new Set();
      this.chargingAction = null;
      this.chargingKey = null;
      this.chargeStartTime = 0;
      this.pendingAction = null;
      this.lastFlipSides = false;

      this._onKeyDown = this.handleKeyDown.bind(this);
      this._onKeyUp = this.handleKeyUp.bind(this);
      this._onBlur = this.reset.bind(this);

      window.addEventListener('keydown', this._onKeyDown, { passive: false });
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      if (!this.enabled) {
        this.reset();
      }
    }

    reset() {
      this.keys.clear();
      this.chargingAction = null;
      this.chargingKey = null;
      this.chargeStartTime = 0;
      this.pendingAction = null;
    }

    isTypingTarget(target) {
      if (!target || !target.tagName) return false;
      const tag = target.tagName.toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    }

    getMoveVector(flipSides) {
      let mx = 0;
      let my = 0;
      if (this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('ArrowRight')) mx += 1;
      if (this.keys.has('ArrowUp')) my -= 1;
      if (this.keys.has('ArrowDown')) my += 1;

      if (flipSides) {
        mx = -mx;
        my = -my;
      }

      const len = Math.hypot(mx, my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }
      return { moveX: mx, moveY: my };
    }

    getChargePower() {
      if (!this.chargingAction) return 0;
      const elapsed = performance.now() - this.chargeStartTime;
      const ratio = elapsed / CHARGE_MAX_MS;
      return Math.max(0.18, Math.min(1.0, ratio));
    }

    handleKeyDown(e) {
      if (!this.enabled || this.isTypingTarget(e.target)) return;

      const code = e.code;
      if (PREVENT_KEYS.has(code)) {
        e.preventDefault();
      }

      if (e.repeat) return;

      this.keys.add(code);

      if (code === 'Space') {
        const dir = this.getMoveVector(this.lastFlipSides);
        this.pendingAction = {
          type: 'SKILL',
          dirX: dir.moveX,
          dirY: dir.moveY,
          power: 0.6,
          q: this.keys.has('KeyQ'),
          z: this.keys.has('KeyZ')
        };
        return;
      }

      const actionType = ACTION_KEY_MAP[code];
      if (actionType && !this.chargingAction) {
        this.chargingAction = actionType;
        this.chargingKey = code;
        this.chargeStartTime = performance.now();
      }
    }

    handleKeyUp(e) {
      const code = e.code;
      this.keys.delete(code);

      if (!this.enabled) return;

      if (this.chargingAction && this.chargingKey === code) {
        const dir = this.getMoveVector(this.lastFlipSides);
        const power = this.getChargePower();
        this.pendingAction = {
          type: this.chargingAction,
          dirX: dir.moveX,
          dirY: dir.moveY,
          power,
          q: this.keys.has('KeyQ'),
          z: this.keys.has('KeyZ')
        };
        this.chargingAction = null;
        this.chargingKey = null;
        this.chargeStartTime = 0;
      }
    }

    sample(flipSides) {
      this.lastFlipSides = Boolean(flipSides);
      const dir = this.getMoveVector(this.lastFlipSides);
      return {
        moveX: dir.moveX,
        moveY: dir.moveY,
        sprint: this.keys.has('KeyE'),
        qMod: this.keys.has('KeyQ'),
        zMod: this.keys.has('KeyZ'),
        jockey: this.keys.has('KeyC') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
        chargingAction: this.chargingAction,
        chargePower: this.getChargePower()
      };
    }

    consumePendingAction() {
      const act = this.pendingAction;
      this.pendingAction = null;
      return act;
    }
  }

  window.OF7Input = OF7Input;
})();
