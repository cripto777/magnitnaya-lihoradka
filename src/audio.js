// ============================================================================
//  ЗВУК БЕЗ ФАЙЛОВ. Всё синтезируется через WebAudio: всплеск, звон металла,
//  треск верёвки, барабан лебёдки. Так игра весит считанные килобайты и не
//  тянет mp3 из сети. Контекст создаётся только после первого касания —
//  этого требуют Safari и Telegram iOS.
// ============================================================================

export class AudioKit {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.alarmTimer = null;
    this.heatAlarmTimer = null;
  }

  // Тревога при нулевом здоровье: короткий двойной сигнал каждую секунду.
  // Игра сама включает и выключает её, когда силы вернулись.
  startAlarm() {
    this.unlock();
    if (this.alarmTimer) return;
    const beat = () => {
      if (this.muted) return;
      this.tone({ freq: 880, to: 640, dur: 0.16, type: 'square', gain: 0.07 });
      this.tone({ freq: 520, to: 400, dur: 0.2, type: 'triangle', gain: 0.06, delay: 0.2 });
    };
    beat();
    this.alarmTimer = setInterval(beat, 1000);
  }

  stopAlarm() {
    if (!this.alarmTimer) return;
    clearInterval(this.alarmTimer);
    this.alarmTimer = null;
  }

  // Перегрев на Мальдивах: быстрый высокий тройной писк. Он не похож на
  // низкий двойной сигнал нулевого здоровья, чтобы их нельзя было спутать.
  startHeatAlarm() {
    this.unlock();
    if (this.heatAlarmTimer) return;
    const beat = () => {
      if (this.muted) return;
      for (let i = 0; i < 3; i++) {
        this.tone({ freq: 1320, to: 1180, dur: 0.07, type: 'square', gain: 0.055, delay: i * 0.11 });
      }
    };
    beat();
    this.heatAlarmTimer = setInterval(beat, 900);
  }

  stopHeatAlarm() {
    if (!this.heatAlarmTimer) return;
    clearInterval(this.heatAlarmTimer);
    this.heatAlarmTimer = null;
  }

  unlock() {
    // На iPhone звук страницы зависит от аудиосессии. Режим playback играет
    // даже при включённом бесшумном переключателе.
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch {}
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);

      // Буфер белого шума для всплесков и разрывов.
      const len = Math.floor(this.ctx.sampleRate * 0.8);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      // Пустой буфер в первом касании разблокирует звук в Safari и Telegram iOS.
      try {
        const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.ctx.destination);
        src.start(0);
      } catch {}
    }
    // Safari и Telegram iOS создают контекст в suspended, а после звонка или
    // сворачивания он может стать interrupted. Будим контекст в обоих случаях.
    if (this.ctx.state !== 'running') {
      try {
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      } catch {}
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  get ready() {
    if (!this.ctx || this.muted) return false;
    // Контекст мог уснуть после сворачивания Telegram — будим его перед звуком.
    if (this.ctx.state !== 'running') {
      try {
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      } catch {}
    }
    return true;
  }

  // --- примитивы ---------------------------------------------------------

  tone({ freq = 440, to = null, dur = 0.2, type = 'sine', gain = 0.1, delay = 0 }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  noise({ dur = 0.3, from = 3000, to = 300, gain = 0.16, type = 'lowpass', delay = 0 }) {
    if (!this.ready || !this.noiseBuf) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(from, t);
    filt.frequency.exponentialRampToValueAtTime(Math.max(60, to), t + dur);
    filt.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // --- игровые события ---------------------------------------------------

  ui() {
    this.tone({ freq: 620, to: 880, dur: 0.08, type: 'triangle', gain: 0.05 });
  }

  // Звон монет при покупке.
  buy() {
    [660, 880, 1320].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.16, type: 'triangle', gain: 0.055, delay: i * 0.06 })
    );
    this.tone({ freq: 1760, dur: 0.28, type: 'sine', gain: 0.03, delay: 0.12 });
  }

  whoosh() {
    this.noise({ dur: 0.34, from: 900, to: 2600, gain: 0.09, type: 'bandpass' });
  }

  splash(big = false) {
    this.noise({ dur: big ? 0.55 : 0.42, from: 2400, to: 240, gain: big ? 0.3 : 0.2 });
    this.tone({ freq: 220, to: 70, dur: 0.24, type: 'sine', gain: 0.12 });
  }

  // Кряканье утки.
  quack(delay = 0) {
    this.tone({ freq: 430, to: 220, dur: 0.13, type: 'sawtooth', gain: 0.05, delay });
    this.tone({ freq: 320, to: 540, dur: 0.1, type: 'square', gain: 0.028, delay: delay + 0.1 });
    this.noise({ dur: 0.09, from: 1700, to: 480, gain: 0.04, type: 'bandpass', delay });
  }

  // Кваканье болотной лягушки: короткий низкий «ква» с горловым отзвуком.
  croak(delay = 0) {
    this.tone({ freq: 180, to: 96, dur: 0.12, type: 'sawtooth', gain: 0.045, delay });
    this.tone({ freq: 132, to: 88, dur: 0.09, type: 'square', gain: 0.026, delay: delay + 0.1 });
    this.noise({ dur: 0.08, from: 900, to: 420, gain: 0.022, type: 'bandpass', delay });
  }

  // Карканье вороны: два резких хриплых выкрика.
  caw(delay = 0) {
    this.tone({ freq: 660, to: 300, dur: 0.19, type: 'sawtooth', gain: 0.04, delay });
    this.tone({ freq: 540, to: 250, dur: 0.17, type: 'sawtooth', gain: 0.032, delay: delay + 0.24 });
    this.noise({ dur: 0.14, from: 2200, to: 700, gain: 0.026, type: 'bandpass', delay });
  }

  // Бобр грызёт дерево: серия сухих щелчков.
  gnaw(delay = 0) {
    for (let i = 0; i < 3; i++) {
      this.noise({ dur: 0.07, from: 2100, to: 900, gain: 0.038, type: 'bandpass', delay: delay + i * 0.1 });
      this.tone({ freq: 260 - i * 18, to: 140, dur: 0.06, type: 'triangle', gain: 0.025, delay: delay + i * 0.1 });
    }
  }

  // Низкий удар затонувшего колокола: гул уходит под воду.
  bell() {
    const notes = [196, 294, 392, 588];
    notes.forEach((f, i) =>
      this.tone({ freq: f, to: f * 0.97, dur: 1.9 - i * 0.2, type: 'sine', gain: 0.06 - i * 0.008, delay: i * 0.015 })
    );
    this.noise({ dur: 0.5, from: 700, to: 160, gain: 0.08, type: 'lowpass' });
  }

  // Сирена спасательной станции: протяжный вой вверх-вниз.
  // Два расстроенных генератора дают «толстый» звук, который слышно
  // и на тихом динамике телефона.
  siren() {
    this.unlock();
    if (!this.ready) return;
    const t0 = this.ctx.currentTime;
    const dur = 2.7;

    for (const detune of [0, 8]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.detune.value = detune;
      osc.frequency.setValueAtTime(470, t0);
      for (let i = 0; i < 3; i++) {
        const a = t0 + i * 0.9;
        osc.frequency.linearRampToValueAtTime(1080, a + 0.42);
        osc.frequency.linearRampToValueAtTime(470, a + 0.9);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.08);
      g.gain.setValueAtTime(0.16, t0 + dur - 0.32);
      g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }

    // Низкий гул под воем — сирена «издалека».
    this.tone({ freq: 165, to: 118, dur, type: 'triangle', gain: 0.06 });
  }

  bubbles() {
    for (let i = 0; i < 3; i++) {
      this.tone({
        freq: 280 + Math.random() * 260,
        to: 620 + Math.random() * 300,
        dur: 0.1,
        type: 'sine',
        gain: 0.035,
        delay: i * 0.09,
      });
    }
  }

  plop() {
    this.tone({ freq: 180, to: 520, dur: 0.1, type: 'sine', gain: 0.06 });
  }

  // Металлический звон прилипших находок.
  clank(count = 1) {
    const n = Math.min(4, Math.max(1, count));
    for (let i = 0; i < n; i++) {
      const base = 720 + Math.random() * 900;
      this.tone({
        freq: base,
        to: base * 0.86,
        dur: 0.26,
        type: 'triangle',
        gain: 0.05,
        delay: i * 0.045,
      });
      this.tone({
        freq: base * 2.02,
        dur: 0.16,
        type: 'sine',
        gain: 0.025,
        delay: i * 0.045,
      });
    }
    this.noise({ dur: 0.12, from: 2000, to: 500, gain: 0.05, type: 'bandpass' });
  }

  // Щелчок лебёдки во время сматывания.
  reel() {
    this.tone({ freq: 1500, to: 900, dur: 0.035, type: 'square', gain: 0.018 });
    this.noise({ dur: 0.04, from: 1800, to: 700, gain: 0.018, type: 'bandpass' });
  }

  creak() {
    this.tone({ freq: 120, to: 86, dur: 0.5, type: 'sawtooth', gain: 0.035 });
    this.tone({ freq: 180, to: 132, dur: 0.42, type: 'triangle', gain: 0.02, delay: 0.06 });
  }

  snap() {
    this.noise({ dur: 0.16, from: 7000, to: 900, gain: 0.34, type: 'highpass' });
    this.tone({ freq: 300, to: 55, dur: 0.5, type: 'sawtooth', gain: 0.12 });
    this.tone({ freq: 1400, to: 320, dur: 0.3, type: 'square', gain: 0.04, delay: 0.01 });
  }

  // Раскат грома в шторм Занзибара.
  thunder() {
    this.noise({ dur: 1.5, from: 340, to: 55, gain: 0.3, type: 'lowpass' });
    this.tone({ freq: 72, to: 36, dur: 1.15, type: 'sine', gain: 0.16 });
    this.noise({ dur: 0.45, from: 1700, to: 220, gain: 0.13, type: 'bandpass', delay: 0.04 });
    this.tone({ freq: 1100, to: 300, dur: 0.13, type: 'sawtooth', gain: 0.05, delay: 0.01 });
  }

  success() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) =>
      this.tone({ freq: f, dur: 0.3, type: 'triangle', gain: 0.075, delay: i * 0.085 })
    );
    this.tone({ freq: 130.8, dur: 0.5, type: 'sine', gain: 0.06, delay: 0.05 });
  }

  fail() {
    const notes = [392, 311, 233];
    notes.forEach((f, i) =>
      this.tone({ freq: f, to: f * 0.98, dur: 0.34, type: 'triangle', gain: 0.06, delay: i * 0.13 })
    );
  }
}
