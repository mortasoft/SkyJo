const MUSIC_KEY = 'skyjo_music_enabled';
const SFX_KEY = 'skyjo_sfx_enabled';

const MUSIC_MASTER_GAIN = 0.048;
const SFX_MASTER_GAIN = 0.9;
const STEP_DURATION_SEC = 60 / 92 / 2; // ~92 BPM eighth-note grid (0.326s)
const LOOP_STEPS = 32; // 4 bars of 4/4 (8 eighth notes per bar)

// Cozy tabletop progression: Cmaj7 -> Am7 -> Fmaj7 -> G6
const CHORDS: ReadonlyArray<{ bass: number; pad: readonly number[]; arp: readonly (number | null)[] }> = [
  {
    bass: 130.81, // C3
    pad: [261.63, 329.63, 392.0, 493.88], // C4 E4 G4 B4
    arp: [523.25, null, 659.25, 587.33, 493.88, null, 392.0, null],
  },
  {
    bass: 110.0, // A2
    pad: [220.0, 261.63, 329.63, 392.0], // A3 C4 E4 G4
    arp: [523.25, null, 493.88, 440.0, 392.0, null, 440.0, null],
  },
  {
    bass: 174.61, // F3
    pad: [261.63, 329.63, 349.23, 440.0], // C4 E4 F4 A4
    arp: [440.0, null, 523.25, 659.25, 587.33, null, 523.25, null],
  },
  {
    bass: 196.0, // G3
    pad: [246.94, 293.66, 329.63, 392.0], // B3 D4 E4 G4
    arp: [493.88, null, 587.33, 493.88, 392.0, null, 440.0, 493.88],
  },
];

function readBool(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === 'true') return true;
    if (val === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function writeBool(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // ignore storage errors
  }
}

class SoundManager {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private musicEnabled: boolean;
  private sfxEnabled: boolean;
  private unlocked = false;

  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private listenersAttached = false;

  constructor() {
    this.musicEnabled = readBool(MUSIC_KEY, true);
    this.sfxEnabled = readBool(SFX_KEY, true);

    if (typeof window !== 'undefined') {
      this.attachGlobalListeners();
    }
  }

  private attachGlobalListeners(): void {
    if (this.listenersAttached) return;
    this.listenersAttached = true;

    const handleUnlock = () => {
      this.unlock();
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };

    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopMusicLoop(true);
      } else if (this.unlocked && this.musicEnabled) {
        this.startMusicLoop();
      }
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 1400;
      this.musicFilter.Q.value = 0.7;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.0001;
      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = SFX_MASTER_GAIN;
      this.sfxGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer) {
      const sampleRate = ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.25);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  public unlock(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.musicEnabled && !document.hidden) {
      this.startMusicLoop();
    }
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    writeBool(MUSIC_KEY, enabled);
    if (enabled) {
      this.unlocked = true;
      this.startMusicLoop();
    } else {
      this.stopMusicLoop(false);
    }
  }

  public isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    writeBool(SFX_KEY, enabled);
  }

  private startMusicLoop(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || !this.musicFilter) return;

    const now = ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(Math.max(0.0001, this.musicGain.gain.value), now);
    this.musicGain.gain.linearRampToValueAtTime(MUSIC_MASTER_GAIN, now + 0.4);

    if (this.schedulerTimer) return;

    this.nextStepTime = ctx.currentTime + 0.08;
    this.schedulerTimer = setInterval(() => this.scheduleMusic(), 180);
  }

  private stopMusicLoop(immediate: boolean): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(Math.max(0.0001, this.musicGain.gain.value), now);
    this.musicGain.gain.linearRampToValueAtTime(0.0001, now + (immediate ? 0.06 : 0.25));
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    const filter = this.musicFilter;
    if (!ctx || !filter || !this.musicEnabled || document.hidden) return;
    if (ctx.state !== 'running') return;

    const lookahead = 0.35;
    while (this.nextStepTime < ctx.currentTime + lookahead) {
      const barIndex = Math.floor(this.currentStep / 8) % CHORDS.length;
      const stepInBar = this.currentStep % 8;
      const chord = CHORDS[barIndex];
      const t = this.nextStepTime;

      // Soft warm pad chord on bar downbeat
      if (stepInBar === 0) {
        for (const freq of chord.pad) {
          this.musicNote(ctx, filter, freq, t, STEP_DURATION_SEC * 7.6, 'sine', 0.17, 0.35);
        }
        // Soft sub-bass pulse on beat 1
        this.musicNote(ctx, filter, chord.bass, t, STEP_DURATION_SEC * 3.8, 'triangle', 0.32, 0.06);
      }

      // Secondary gentle bass pulse on beat 3
      if (stepInBar === 4) {
        this.musicNote(ctx, filter, chord.bass, t, STEP_DURATION_SEC * 3.4, 'sine', 0.22, 0.05);
      }

      // Sparse marimba-like plucked melody note
      const arpFreq = chord.arp[stepInBar];
      if (arpFreq !== null) {
        this.musicNote(ctx, filter, arpFreq, t, STEP_DURATION_SEC * 1.6, 'triangle', 0.18, 0.015);
      }

      this.currentStep = (this.currentStep + 1) % LOOP_STEPS;
      this.nextStepTime += STEP_DURATION_SEC;
    }
  }

  private musicNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    attack: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0,
    freqEnd?: number
  ): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(
    duration: number,
    filterFreq: number,
    q: number,
    volume: number,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass'
  ): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public uiClick(): void {
    this.tone(620, 0.045, 'triangle', 0.045, 0, 500);
  }

  public flip(): void {
    this.noiseBurst(0.06, 1900, 1.8, 0.09, 0);
    this.tone(420, 0.08, 'triangle', 0.065, 0.005, 700);
  }

  public draw(): void {
    this.noiseBurst(0.09, 1400, 1.2, 0.075, 0, 'highpass');
    this.tone(310, 0.09, 'sine', 0.055, 0.01, 530);
  }

  public swap(): void {
    this.noiseBurst(0.05, 1600, 1.6, 0.065, 0);
    this.tone(520, 0.065, 'triangle', 0.065, 0, 390);
    this.noiseBurst(0.05, 2200, 1.8, 0.06, 0.06);
    this.tone(660, 0.095, 'sine', 0.06, 0.06, 820);
  }

  public discard(): void {
    this.noiseBurst(0.085, 1100, 1.1, 0.07, 0);
    this.tone(360, 0.11, 'sine', 0.055, 0, 200);
  }

  public botMove(): void {
    this.noiseBurst(0.045, 1500, 1.5, 0.032, 0);
    this.tone(380, 0.05, 'sine', 0.024, 0, 440);
  }

  public clearColumn(): void {
    this.tone(523.25, 0.14, 'triangle', 0.09, 0);
    this.tone(659.25, 0.14, 'triangle', 0.09, 0.07);
    this.tone(783.99, 0.18, 'triangle', 0.1, 0.14);
    this.tone(1046.5, 0.3, 'sine', 0.11, 0.21);
  }

  public turnNotify(): void {
    this.tone(587.33, 0.11, 'triangle', 0.06, 0);
    this.tone(880, 0.16, 'sine', 0.06, 0.09);
  }

  public finalRound(): void {
    this.tone(440, 0.14, 'triangle', 0.08, 0);
    this.tone(554.37, 0.14, 'triangle', 0.08, 0.09);
    this.tone(659.25, 0.22, 'triangle', 0.09, 0.18);
  }

  public roundEnd(): void {
    this.tone(523.25, 0.16, 'triangle', 0.08, 0);
    this.tone(493.88, 0.16, 'triangle', 0.075, 0.1);
    this.tone(659.25, 0.28, 'sine', 0.09, 0.2);
  }

  public gameOver(isWinner: boolean): void {
    if (isWinner) {
      this.tone(523.25, 0.14, 'triangle', 0.09, 0);
      this.tone(659.25, 0.14, 'triangle', 0.09, 0.1);
      this.tone(783.99, 0.16, 'triangle', 0.1, 0.2);
      this.tone(1046.5, 0.42, 'sine', 0.11, 0.32);
    } else {
      this.tone(440, 0.18, 'triangle', 0.08, 0);
      this.tone(392.0, 0.2, 'triangle', 0.075, 0.14);
      this.tone(329.63, 0.34, 'sine', 0.08, 0.28);
    }
  }

  public timerTick(): void {
    this.tone(920, 0.04, 'triangle', 0.055, 0, 740);
  }

  public reaction(): void {
    this.tone(700, 0.075, 'sine', 0.05, 0, 980);
  }
}

export const sound = new SoundManager();
