(function (global) {
  'use strict';

  // FC 온라인 표준 키보드 매핑 정의
  const ACTION_KEYS = {
    KeyS: 'PASS_SHORT',   // 공격: 짧은 패스 / 수비: 커서(선수) 변경
    KeyA: 'PASS_LOB',     // 공격: 로빙 패스·크로스 / 수비: 슬라이딩 태클
    KeyW: 'PASS_THROUGH', // 공격: 스루 패스 / 수비: 골키퍼 전진
    KeyD: 'SHOOT',        // 공격: 슈팅·걷어내기 / 수비: 스탠딩 태클·압박
    Space: 'SKILL'        // 개인기 / 특수 동작
  };

  const PREVENT_SCROLL_CODES = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space'
  ]);

  class KeyboardInputController {
    constructor() {
      this.enabled = false;
      this.keysDown = new Set();

      // 재사용 입력 상태 버퍼 (Zero-Allocation)
      this.state = {
        moveX: 0,
        moveY: 0,
        sprint: false,   // E 키 (전력 질주)
        qMod: false,     // Q 키 (침투 지시 / 로빙 스루 / 개인기 보조)
        zMod: false,     // Z 키 (감아차기 / 땅볼 강패스 보조)
        jockey: false,   // C 키 (수비 견제 / 볼 키핑)
        chargingAction: null,
        chargePower: 0
      };

      this._chargeStartTime = 0;
      this._maxChargeMs = 850; // 0.85초 누르면 게이지 100%
      this._pendingAction = null;

      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onBlur = this._handleBlur.bind(this);

      window.addEventListener('keydown', this._onKeyDown, { passive: false });
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      if (!this.enabled) {
        this._resetAll();
      }
    }

    _resetAll() {
      this.keysDown.clear();
      this.state.moveX = 0;
      this.state.moveY = 0;
      this.state.sprint = false;
      this.state.qMod = false;
      this.state.zMod = false;
      this.state.jockey = false;
      this.state.chargingAction = null;
      this.state.chargePower = 0;
      this._chargeStartTime = 0;
      this._pendingAction = null;
    }

    _isTypingTarget(target) {
      if (!target) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    }

    _handleKeyDown(e) {
      if (!this.enabled || this._isTypingTarget(e.target)) return;

      if (PREVENT_SCROLL_CODES.has(e.code)) {
        e.preventDefault();
      }

      if (e.repeat) return;
      this.keysDown.add(e.code);

      // 패스·슈팅 등 게이지 기반 액션 키를 누르기 시작한 시점 기록
      const actionType = ACTION_KEYS[e.code];
      if (actionType && !this.state.chargingAction) {
        this.state.chargingAction = actionType;
        this._chargeStartTime = performance.now();
        this.state.chargePower = 0.15;
      }
    }

    _handleKeyUp(e) {
      this.keysDown.delete(e.code);

      const actionType = ACTION_KEYS[e.code];
      if (actionType && this.state.chargingAction === actionType) {
        const elapsed = Math.max(0, performance.now() - this._chargeStartTime);
        const power = Math.min(1.0, Math.max(0.18, elapsed / this._maxChargeMs));

        this._pendingAction = {
          type: actionType,
          power: Number(power.toFixed(2)),
          q: this.keysDown.has('KeyQ'),
          z: this.keysDown.has('KeyZ'),
          e: this.keysDown.has('KeyE'),
          c: this.keysDown.has('KeyC'),
          dirX: this.state.moveX,
          dirY: this.state.moveY
        };

        this.state.chargingAction = null;
        this.state.chargePower = 0;
        this._chargeStartTime = 0;
      }
    }

    _handleBlur() {
      this._resetAll();
    }

    /**
     * 매 프레임 호출하여 현재 이동 벡터, 보조 키, 게이지 충전량을 갱신
     */
    sample(flipSides) {
      if (!this.enabled) {
        return this.state;
      }

      let rawX = 0;
      let rawY = 0;
      if (this.keysDown.has('ArrowLeft')) rawX -= 1;
      if (this.keysDown.has('ArrowRight')) rawX += 1;
      if (this.keysDown.has('ArrowUp')) rawY -= 1;
      if (this.keysDown.has('ArrowDown')) rawY += 1;

      // 대각선 이동 시 속도가 빨라지지 않도록 단위 벡터 정규화
      if (rawX !== 0 && rawY !== 0) {
        const inv = 0.70710678;
        rawX *= inv;
        rawY *= inv;
      }

      // 후반전 진영 교대로 화면 시점이 반전된 경우 조작 방향도 화면 기준으로 맞춤
      const sign = flipSides ? -1 : 1;
      this.state.moveX = Number((rawX * sign).toFixed(3));
      this.state.moveY = Number((rawY * sign).toFixed(3));

      this.state.sprint = this.keysDown.has('KeyE');
      this.state.qMod = this.keysDown.has('KeyQ');
      this.state.zMod = this.keysDown.has('KeyZ');
      this.state.jockey = this.keysDown.has('KeyC');

      if (this.state.chargingAction) {
        const elapsed = Math.max(0, performance.now() - this._chargeStartTime);
        this.state.chargePower = Math.min(1.0, Math.max(0.15, elapsed / this._maxChargeMs));
      } else {
        this.state.chargePower = 0;
      }

      return this.state;
    }

    /**
     * 떼는 순간 확정된 패스/슈팅 액션을 1회 꺼냄
     */
    consumePendingAction() {
      const act = this._pendingAction;
      this._pendingAction = null;
      return act;
    }
  }

  global.OF7Input = KeyboardInputController;
})(window);
