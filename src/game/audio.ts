/**
 * SHAKA SURVIVAL — lightweight procedural audio engine.
 * 100% synthesized with the WebAudio API: zero asset downloads, zero latency,
 * no decoding hitches. Music + ambience run on a look-ahead scheduler.
 */

type Ctx = AudioContext;

class AudioManager {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private musicVol = 0.6;
  private sfxVol = 0.8;

  private schedulerId: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private musicOn = false;
  private ambienceNodes: AudioNode[] = [];
  private stepFoot = 0;
  private lastSfx: Record<string, number> = {};

  get unlocked() {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  init() {
    if (!this.ctx) {
      const AC: typeof AudioContext =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;

      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(ctx.destination);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.musicVol;
      this.musicBus.connect(this.master);

      this.ambienceBus = ctx.createGain();
      this.ambienceBus.gain.value = this.musicVol * 0.5;
      this.ambienceBus.connect(this.master);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.sfxVol;
      this.sfxBus.connect(this.master);

      // Shared noise buffer (1s) reused by every noise-based voice.
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        d[i] = white * 0.6 + last * 2.2;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  /** Re-arm the context after the OS suspends it (app backgrounded on mobile). */
  resume() {
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMusicVolume(v: number) {
    this.musicVol = Math.min(1, Math.max(0, v));
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.03);
    }
    if (this.ambienceBus && this.ctx) {
      this.ambienceBus.gain.setTargetAtTime(this.musicVol * 0.5, this.ctx.currentTime, 0.03);
    }
  }

  setSoundVolume(v: number) {
    this.sfxVol = Math.min(1, Math.max(0, v));
    if (this.sfxBus && this.ctx) this.sfxBus.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.03);
  }

  private now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private noise(dest: AudioNode, dur: number, when: number) {
    if (!this.ctx || !this.noiseBuffer) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.connect(dest);
    src.start(when);
    src.stop(when + dur);
    return src;
  }

  private env(dur: number, peak: number, when: number, attack = 0.004) {
    if (!this.ctx) return null;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    return g;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    dur: number,
    peak: number,
    type: OscillatorType,
    when: number,
    dest?: AudioNode
  ) {
    if (!this.ctx || !this.sfxBus) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, when);
    if (freqEnd !== freqStart) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), when + dur);
    const g = this.env(dur, peak, when);
    if (!g) return;
    osc.connect(g).connect(dest ?? this.sfxBus);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  /** Simple rate limiter so rapid events never clip the bus. */
  private throttle(key: string, ms: number) {
    const t = performance.now();
    if ((this.lastSfx[key] ?? -9999) + ms > t) return false;
    this.lastSfx[key] = t;
    return true;
  }

  // ------------------------------------------------------------ SFX
  footstep() {
    if (!this.ctx || !this.sfxBus || !this.throttle("step", 60)) return;
    const t = this.now();
    this.stepFoot ^= 1;
    const g = this.env(0.11, 0.34, t, 0.002);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = this.stepFoot ? 780 : 620;
    filter.Q.value = 1.1;
    if (!g) return;
    filter.connect(g).connect(this.sfxBus);
    this.noise(filter, 0.11, t);
    this.tone(this.stepFoot ? 132 : 116, 62, 0.09, 0.13, "sine", t);
  }

  jump() {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(300, 760, 0.17, 0.3, "square", t);
    this.tone(150, 380, 0.2, 0.16, "sine", t);
  }

  land() {
    if (!this.ctx || !this.sfxBus || !this.throttle("land", 90)) return;
    const t = this.now();
    const g = this.env(0.17, 0.4, t, 0.002);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + 0.16);
    if (!g) return;
    filter.connect(g).connect(this.sfxBus);
    this.noise(filter, 0.17, t);
    this.tone(160, 70, 0.15, 0.22, "sine", t);
  }

  slide() {
    if (!this.ctx || !this.sfxBus || !this.throttle("slide", 200)) return;
    const t = this.now();
    const g = this.env(0.42, 0.26, t, 0.03);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, t);
    filter.frequency.exponentialRampToValueAtTime(420, t + 0.4);
    filter.Q.value = 0.8;
    if (!g) return;
    filter.connect(g).connect(this.sfxBus);
    this.noise(filter, 0.42, t);
  }

  coin(pitchStep = 0) {
    if (!this.ctx) return;
    const t = this.now();
    const base = 1046.5 * Math.pow(2, Math.min(pitchStep, 8) / 12);
    this.tone(base, base, 0.07, 0.24, "triangle", t);
    this.tone(base * 1.5, base * 1.5, 0.16, 0.2, "triangle", t + 0.055);
  }

  hit() {
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    const g = this.env(0.34, 0.5, t, 0.002);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + 0.3);
    if (!g) return;
    filter.connect(g).connect(this.sfxBus);
    this.noise(filter, 0.34, t);
    this.tone(210, 48, 0.36, 0.34, "sawtooth", t);
  }

  click() {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(880, 1320, 0.05, 0.16, "square", t);
    this.tone(440, 440, 0.09, 0.1, "sine", t + 0.02);
  }

  hover() {
    if (!this.ctx || !this.throttle("hover", 70)) return;
    this.tone(1200, 1500, 0.04, 0.05, "sine", this.now());
  }

  gameOver() {
    if (!this.ctx) return;
    const t = this.now();
    const notes = [523.25, 466.16, 392.0, 311.13];
    notes.forEach((f, i) => {
      this.tone(f, f * 0.995, 0.34, 0.18, "triangle", t + i * 0.15);
      this.tone(f / 2, f / 2, 0.4, 0.1, "sine", t + i * 0.15);
    });
  }

  // ------------------------------------------------------------ Music + ambience
  private scheduleStep(time: number) {
    if (!this.ctx || !this.musicBus) return;
    const s = this.step % 32;
    // Tribal kick / log-drum pulse
    if (s % 4 === 0) {
      const g = this.env(0.22, 0.5, time, 0.003);
      if (g) {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(48, time + 0.2);
        osc.connect(g).connect(this.musicBus);
        osc.start(time);
        osc.stop(time + 0.24);
      }
    }
    // Shaker
    if (s % 2 === 1) {
      const g = this.env(0.06, 0.1, time, 0.002);
      const filt = this.ctx.createBiquadFilter();
      filt.type = "highpass";
      filt.frequency.value = 5200;
      if (g) {
        filt.connect(g).connect(this.musicBus);
        this.noise(filt, 0.06, time);
      }
    }
    // Marimba melody — E minor pentatonic, gentle and loopable
    const mel = [
      659.25, 0, 587.33, 0, 493.88, 0, 587.33, 0, 659.25, 0, 783.99, 0, 659.25, 0, 587.33, 0, 493.88, 0, 440.0, 0,
      493.88, 0, 587.33, 0, 659.25, 0, 587.33, 0, 493.88, 0, 440.0, 0,
    ];
    const f = mel[s];
    if (f) {
      const g = this.env(0.5, 0.16, time, 0.006);
      if (g) {
        const osc = this.ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, time);
        const osc2 = this.ctx.createOscillator();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(f * 2, time);
        const g2 = this.ctx.createGain();
        g2.gain.value = 0.35;
        osc.connect(g);
        osc2.connect(g2).connect(g);
        g.connect(this.musicBus);
        osc.start(time);
        osc2.start(time);
        osc.stop(time + 0.55);
        osc2.stop(time + 0.55);
      }
    }
    // Bass every bar
    if (s % 8 === 0) {
      const bass = s % 16 === 0 ? 82.41 : 110.0;
      const g = this.env(0.62, 0.2, time, 0.02);
      if (g) {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(bass, time);
        osc.connect(g).connect(this.musicBus);
        osc.start(time);
        osc.stop(time + 0.66);
      }
    }
    this.step++;
  }

  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.nextNoteTime = this.now() + 0.08;
    const secondsPerStep = 60 / 108 / 2; // 108 BPM, 8th notes
    const tick = () => {
      if (!this.ctx || !this.musicOn) return;
      while (this.nextNoteTime < this.ctx.currentTime + 0.25) {
        this.scheduleStep(this.nextNoteTime);
        this.nextNoteTime += secondsPerStep;
      }
    };
    tick();
    this.schedulerId = window.setInterval(tick, 40);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  startAmbience() {
    if (!this.ctx || !this.ambienceBus || this.ambienceNodes.length) return;
    const t = this.now();
    // Wind / leaves bed
    const g = this.ctx.createGain();
    g.gain.value = 0.16;
    const filt = this.ctx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = 900;
    filt.Q.value = 0.5;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 420;
    lfo.connect(lfoGain).connect(filt.frequency);
    lfo.start(t);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.connect(filt).connect(g).connect(this.ambienceBus);
    src.start(t);
    this.ambienceNodes.push(src, lfo);

    // Occasional bird chirps
    const chirp = () => {
      if (!this.ctx || !this.ambienceBus || !this.ambienceNodes.length) return;
      const now = this.now();
      const base = 1500 + Math.random() * 1400;
      for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
        this.tone(base, base * 1.4, 0.07, 0.05, "sine", now + i * 0.1, this.ambienceBus);
      }
      this.chirpTimer = window.setTimeout(chirp, 3500 + Math.random() * 6000);
    };
    this.chirpTimer = window.setTimeout(chirp, 2200);
  }

  private chirpTimer: number | null = null;

  stopAmbience() {
    this.ambienceNodes.forEach((n) => {
      const s = n as AudioScheduledSourceNode;
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      n.disconnect();
    });
    this.ambienceNodes = [];
    if (this.chirpTimer !== null) {
      window.clearTimeout(this.chirpTimer);
      this.chirpTimer = null;
    }
  }

  /** Duck everything (used while paused). */
  setPausedDuck(paused: boolean) {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(paused ? 0.35 : 0.9, this.ctx.currentTime, 0.05);
  }

  disposeAll() {
    this.stopMusic();
    this.stopAmbience();
  }
}

export const audio = new AudioManager();
