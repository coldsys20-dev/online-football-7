// 웹 오디오 API 기반 경량 효과음 모듈 (별도 음원 파일 없이 실시간 합성)
(function () {
  const STORAGE_KEY = 'of7_sound_enabled';

  class OF7Sound {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.enabled = this._loadPreference();
      this._boundUnlock = this.unlock.bind(this);

      window.addEventListener('pointerdown', this._boundUnlock, { passive: true });
      window.addEventListener('keydown', this._boundUnlock, { passive: true });
    }

    _loadPreference() {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        return saved === null ? true : saved === '1';
      } catch (e) {
        return true;
      }
    }

    _savePreference() {
      try {
        window.localStorage.setItem(STORAGE_KEY, this.enabled ? '1' : '0');
      } catch (e) {
        // 시크릿 모드·제한 환경 무시
      }
    }

    _ensureContext() {
      if (this.ctx) return this.ctx;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled ? 0.55 : 0.0001;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this._createNoiseBuffer(this.ctx, 1.5);
      } catch (e) {
        this.ctx = null;
        return null;
      }
      return this.ctx;
    }

    _createNoiseBuffer(ctx, seconds) {
      const length = Math.floor(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    unlock() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }

    isEnabled() {
      return this.enabled;
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      this._savePreference();
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(
          this.enabled ? 0.55 : 0.0001,
          this.ctx.currentTime,
          0.02
        );
      }
      if (this.enabled) this.unlock();
    }

    toggle() {
      this.setEnabled(!this.enabled);
      return this.enabled;
    }

    play(type) {
      if (!this.enabled || document.hidden) return;
      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;

      switch (type) {
        case 'PASS':
          this._playKick(185, 58, 0.09, 0.36, 0.14);
          break;
        case 'KICK':
          this._playKick(165, 48, 0.11, 0.42, 0.2);
          break;
        case 'SHOOT':
          this._playKick(225, 44, 0.15, 0.62, 0.35);
          break;
        case 'TACKLE':
          this._playNoise(0.16, 'bandpass', 720, 1.3, 0.28, 0.015, 0);
          this._playKick(120, 42, 0.08, 0.22, 0.05);
          break;
        case 'SAVE':
          this._playKick(150, 52, 0.12, 0.48, 0.26);
          this._playNoise(0.11, 'lowpass', 1100, 0.9, 0.22, 0.01, 0.01);
          break;
        case 'POST':
          this._playPostClang();
          break;
        case 'WHISTLE':
          this._playWhistle(0, 0.22, 0.2);
          break;
        case 'HALFTIME':
          this._playWhistle(0, 0.18, 0.2);
          this._playWhistle(0.26, 0.38, 0.22);
          break;
        case 'FULLTIME':
          this._playWhistle(0, 0.16, 0.2);
          this._playWhistle(0.22, 0.16, 0.2);
          this._playWhistle(0.46, 0.6, 0.24);
          break;
        case 'GOAL':
          this._playGoalCelebration();
          break;
        default:
          break;
      }
    }

    _playKick(startFreq, endFreq, duration, volume, clickVol) {
      const ctx = this.ctx;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);

      if (clickVol > 0) {
        this._playNoise(0.04, 'bandpass', 1400, 1.8, clickVol, 0.003, 0);
      }
    }

    _playNoise(duration, filterType, freq, q, volume, attack, delay) {
      if (!this.noiseBuffer) return;
      const ctx = this.ctx;
      const start = ctx.currentTime + (delay || 0);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, start);
      filter.Q.value = q;

      const gain = ctx.createGain();
      const atk = Math.max(0.002, Math.min(attack || 0.01, duration * 0.45));
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(volume, start + atk);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(start);
      src.stop(start + duration + 0.02);
    }

    _playPostClang() {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const partials = [
        { freq: 620, dur: 0.42, vol: 0.28, type: 'triangle' },
        { freq: 1185, dur: 0.36, vol: 0.22, type: 'sine' },
        { freq: 1960, dur: 0.26, vol: 0.14, type: 'sine' }
      ];

      for (let i = 0; i < partials.length; i++) {
        const p = partials[i];
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = p.type;
        osc.frequency.setValueAtTime(p.freq, now);
        osc.frequency.exponentialRampToValueAtTime(p.freq * 0.985, now + p.dur);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(p.vol, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, now + p.dur);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + p.dur + 0.02);
      }
      this._playNoise(0.03, 'highpass', 1800, 1.0, 0.2, 0.002, 0);
    }

    _playWhistle(delay, duration, volume) {
      const ctx = this.ctx;
      const start = ctx.currentTime + delay;

      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(2680, start);
      carrier.frequency.linearRampToValueAtTime(2780, start + Math.min(0.04, duration));

      // 심판 호루라기 구슬 떨림(트릴) 효과
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 34;
      lfoGain.gain.value = 95;
      lfo.connect(lfoGain);
      lfoGain.connect(carrier.frequency);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.015);
      gain.gain.setValueAtTime(volume, Math.max(start + 0.02, start + duration - 0.03));
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

      carrier.connect(gain);
      gain.connect(this.masterGain);

      carrier.start(start);
      lfo.start(start);
      carrier.stop(start + duration + 0.02);
      lfo.stop(start + duration + 0.02);
    }

    _playGoalCelebration() {
      const ctx = this.ctx;
      const now = ctx.currentTime;

      // 관중 함성 느낌 (필터링 노이즈 스웰)
      this._playNoise(1.45, 'bandpass', 640, 0.65, 0.34, 0.2, 0.02);
      this._playNoise(1.2, 'bandpass', 1250, 0.9, 0.16, 0.25, 0.08);

      // 심판 득점 휘슬
      this._playWhistle(0.02, 0.26, 0.16);

      // 짧은 축하 팡파르 화음 (C5 - E5 - G5 - C6)
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        const t = now + i * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i], t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.58);
      }
    }
  }

  window.OF7Sound = OF7Sound;
})();
