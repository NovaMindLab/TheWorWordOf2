// 万域争锋 · 音效与背景音乐（全部用 Web Audio 实时合成，不依赖任何外部音频文件）
(function () {
  'use strict';
  const LS_KEY = 'wyzf-audio';
  const settings = { sfx: true, music: true };
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (raw && typeof raw === 'object') { settings.sfx = raw.sfx !== false; settings.music = raw.music !== false; }
  } catch (e) { /* 忽略损坏的本地配置 */ }
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }

  let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { ctx = null; return null; }
    master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = settings.sfx ? 0.6 : 0; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = settings.music ? 0.3 : 0; musicBus.connect(master);
    return ctx;
  }
  function unlock() {
    const c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    startMusic();
  }
  function noiseBuffer() {
    if (noiseBuf || !ctx) return noiseBuf;
    const len = Math.floor(ctx.sampleRate * 2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  // 基础发声单元：振荡器音符
  function tone(freq, dur, opts) {
    if (!ctx) return;
    const o = opts || {};
    const t0 = o.at || ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
    const g = ctx.createGain();
    const peak = o.gain == null ? 0.2 : o.gain;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(o.bus || sfxBus);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }
  // 基础发声单元：滤波噪声（爆炸 / 枪声 / 打击乐）
  function noise(dur, opts) {
    if (!ctx) return;
    const buf = noiseBuffer();
    if (!buf) return;
    const o = opts || {};
    const t0 = o.at || ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.filter || 'lowpass';
    f.frequency.setValueAtTime(o.freq || 1200, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), t0 + dur);
    f.Q.value = o.q == null ? 0.8 : o.q;
    const g = ctx.createGain();
    const peak = o.gain == null ? 0.25 : o.gain;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(o.bus || sfxBus);
    src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05);
  }
  const lastAt = {};
  function throttled(key, ms) {
    const now = performance.now();
    if (lastAt[key] && now - lastAt[key] < ms) return true;
    lastAt[key] = now;
    return false;
  }

  // 音效：click 点击 / deploy 部署建设 / gunfire 交火 / explosion 爆炸 / nuke 核爆 / launch 导弹发射 / victory·defeat·draw 结算
  function sfx(name, opts) {
    if (!settings.sfx) return;
    const c = ensureCtx();
    if (!c || c.state !== 'running') return;
    const o = opts || {};
    const now = c.currentTime;
    switch (name) {
      case 'click':
        if (throttled('click', 40)) return;
        tone(760 + Math.random() * 140, 0.07, { type: 'triangle', gain: 0.16 });
        tone(1520, 0.045, { type: 'sine', gain: 0.06 });
        break;
      case 'deploy':
        if (throttled('deploy', 60)) return;
        tone(520, 0.09, { type: 'triangle', gain: 0.15 });
        tone(780, 0.14, { type: 'triangle', gain: 0.12, at: now + 0.07 });
        break;
      case 'gunfire':
        if (throttled('gunfire', 95)) return;
        noise(0.07, { filter: 'bandpass', freq: 1900 + Math.random() * 700, q: 1.2, gain: 0.1 });
        tone(140, 0.06, { type: 'square', gain: 0.05, to: 60 });
        break;
      case 'explosion': {
        if (throttled('explosion', 70)) return;
        const lvl = o.big ? 1 : 0.6;
        noise(0.55 + lvl * 0.5, { filter: 'lowpass', freq: 900 + Math.random() * 300, to: 60, gain: 0.32 * lvl });
        tone(82, 0.5 + lvl * 0.3, { type: 'sine', gain: 0.28 * lvl, to: 32 });
        break;
      }
      case 'nuke':
        noise(2.4, { filter: 'lowpass', freq: 1400, to: 40, gain: 0.5 });
        tone(64, 2.0, { type: 'sine', gain: 0.4, to: 24 });
        noise(0.5, { filter: 'highpass', freq: 2500, gain: 0.15 });
        break;
      case 'launch':
        if (throttled('launch', 250)) return;
        tone(180, 0.7, { type: 'sawtooth', gain: 0.12, to: 760 });
        noise(0.8, { filter: 'bandpass', freq: 400, to: 1800, q: 0.7, gain: 0.11 });
        break;
      case 'victory':
        [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.2, at: now + i * 0.16 }));
        break;
      case 'defeat':
        [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, { type: 'sawtooth', gain: 0.1, at: now + i * 0.18 }));
        break;
      case 'draw':
        tone(440, 0.3, { type: 'triangle', gain: 0.15 });
        tone(440, 0.3, { type: 'triangle', gain: 0.15, at: now + 0.2 });
        break;
      default:
        break;
    }
  }

  // ---------- 背景音乐：按小节循环的合成旋律（菜单/大厅为舒缓版，进入战斗自动切换为紧张版） ----------
  const MUSIC = {
    menu: { bpm: 88, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], arp: [0, 1, 2, 1, 2, 1, 0, 2], padGain: 0.06, arpGain: 0.055, bassGain: 0.05, hat: false },
    battle: { bpm: 128, chords: [[45, 48, 52], [41, 45, 48], [43, 47, 50], [45, 48, 52]], arp: [0, 2, 1, 2, 0, 2, 1, 2], padGain: 0.05, arpGain: 0.05, bassGain: 0.09, hat: true }
  };
  const midiFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let musicTimer = null, nextStepTime = 0, stepIdx = 0;
  function inBattle() {
    const g = document.getElementById('gameScreen');
    return !!(g && !g.classList.contains('hidden'));
  }
  function startMusic() {
    if (musicTimer || !ctx) return;
    nextStepTime = ctx.currentTime + 0.15;
    musicTimer = setInterval(musicTick, 90);
  }
  function musicTick() {
    if (!ctx || ctx.state !== 'running' || !settings.music) return;
    const cfg = MUSIC[inBattle() ? 'battle' : 'menu'];
    const stepDur = 60 / cfg.bpm / 2; // 八分音符
    if (nextStepTime < ctx.currentTime - 1) nextStepTime = ctx.currentTime + 0.05;
    while (nextStepTime < ctx.currentTime + 0.4) {
      const chord = cfg.chords[Math.floor(stepIdx / 8) % cfg.chords.length];
      const inBar = stepIdx % 8;
      if (inBar === 0) {
        chord.forEach((m) => tone(midiFreq(m + 12), stepDur * 8 * 0.98, { type: 'sine', gain: cfg.padGain, attack: 0.25, at: nextStepTime, bus: musicBus }));
      }
      tone(midiFreq(chord[cfg.arp[inBar] % chord.length] + 12), stepDur * 1.6, { type: cfg.hat ? 'square' : 'triangle', gain: cfg.arpGain, at: nextStepTime, bus: musicBus });
      if (inBar % 2 === 0) tone(midiFreq(chord[0] - 12), stepDur * 1.8, { type: 'triangle', gain: cfg.bassGain, at: nextStepTime, bus: musicBus });
      if (cfg.hat && inBar % 2 === 1) noise(0.04, { filter: 'highpass', freq: 6000, gain: 0.02, at: nextStepTime, bus: musicBus });
      nextStepTime += stepDur;
      stepIdx++;
    }
  }

  function setSfx(on) {
    settings.sfx = !!on; save();
    const c = ensureCtx();
    if (c && sfxBus) sfxBus.gain.value = settings.sfx ? 0.6 : 0;
  }
  function setMusic(on) {
    settings.music = !!on; save();
    const c = ensureCtx();
    if (c && musicBus) musicBus.gain.value = settings.music ? 0.3 : 0;
    if (settings.music) unlock();
  }

  // 全局点击音效：任意按钮 / 卡片 / 选项被按下时发出“咔嗒”声，同时解锁音频（浏览器要求用户交互后才能出声）
  const CLICKABLE = 'button, a, [role="button"], .lang-card, .avatar-cell, .us-chip, input[type="checkbox"], input[type="radio"], select';
  document.addEventListener('pointerdown', (e) => {
    unlock();
    const t = e.target && e.target.closest ? e.target.closest(CLICKABLE) : null;
    if (t) sfx('click');
  }, true);
  window.addEventListener('keydown', unlock, { passive: true });

  window.WYZF_AUDIO = {
    sfx, unlock, startMusic,
    setSfx, setMusic,
    toggleSfx: () => { setSfx(!settings.sfx); return settings.sfx; },
    toggleMusic: () => { setMusic(!settings.music); return settings.music; },
    isSfxOn: () => settings.sfx,
    isMusicOn: () => settings.music
  };
})();
