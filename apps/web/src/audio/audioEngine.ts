import type { MutableRefObject } from 'react';

export type UiSfxKind = 'discover' | 'elevator' | 'gavel' | 'pass' | 'interrupt';

const TARGET_CAPTURE_RATE = 16000;
const PLAYBACK_SAMPLE_RATE = 24000;
const CHUNK_SAMPLES_16K = 1600; // 100ms at 16kHz

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
}

function downsampleTo16kInt16(input: Float32Array, inputRate: number): Int16Array {
  if (inputRate === TARGET_CAPTURE_RATE) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputRate / TARGET_CAPTURE_RATE;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outputLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < outputLength) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i += 1) {
      accum += input[i];
      count += 1;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }

  return out;
}

class FinalRoundAudioEngine {
  private playbackCtx: AudioContext | null = null;
  private playbackGain: GainNode | null = null;
  private playbackAnalyser: AnalyserNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextPlaybackTime = 0;
  private flushedGenerations = new Set<number>();
  private volume = 0.85;

  private captureCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private captureSource: MediaStreamAudioSourceNode | null = null;
  private captureProcessor: ScriptProcessorNode | null = null;
  private captureSink: GainNode | null = null;
  private pcmBuffer: Int16Array = new Int16Array(0);
  private muted = false;

  private mouthOpenRef: MutableRefObject<number> = { current: 0 };
  private rafId: number | null = null;
  private analyserData = new Float32Array(256);

  // Procedural Neo-Noir / Acid-Jazz Lounge BGM (Web Audio API)
  private bgmEnabled = true;
  private bgmDesired = false;
  private bgmGain: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private bgmNoiseBuffer: AudioBuffer | null = null;
  private bgmTimer: number | null = null;
  private bgmStep = 0;

  bindMouthOpenRef(ref: MutableRefObject<number>): void {
    this.mouthOpenRef = ref;
  }

  unlockPlayback(): void {
    this.ensurePlaybackContext();
  }

  getMouthOpenRef(): MutableRefObject<number> {
    return this.mouthOpenRef;
  }

  private ensurePlaybackContext(): AudioContext {
    if (!this.playbackCtx || this.playbackCtx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.playbackCtx = new AudioCtx();
      this.playbackGain = this.playbackCtx.createGain();
      this.playbackGain.gain.value = this.volume;

      this.playbackAnalyser = this.playbackCtx.createAnalyser();
      this.playbackAnalyser.fftSize = 256;
      this.playbackAnalyser.smoothingTimeConstant = 0.45;
      this.analyserData = new Float32Array(this.playbackAnalyser.fftSize);

      this.playbackGain.connect(this.playbackAnalyser);
      this.playbackAnalyser.connect(this.playbackCtx.destination);
    }
    if (this.playbackCtx.state === 'suspended') {
      void this.playbackCtx.resume();
    }
    return this.playbackCtx;
  }

  async requestMicPermission(): Promise<{ granted: boolean; error?: string }> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { granted: false, error: 'Browser does not support microphone capture. Use Text Mode.' };
    }
    try {
      if (this.micStream && this.micStream.active) {
        return { granted: true };
      }
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      return { granted: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Microphone permission denied.';
      return { granted: false, error: message };
    }
  }

  startMicLevelTest(onLevel: (level: number) => void): () => void {
    if (!this.micStream || !this.micStream.active) {
      onLevel(0);
      return () => {};
    }
    const ctx = this.ensurePlaybackContext();
    const src = ctx.createMediaStreamSource(this.micStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);

    const data = new Float32Array(analyser.fftSize);
    let stopped = false;
    let frame = 0;

    const tick = () => {
      if (stopped) return;
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        sum += data[i] * data[i];
      }
      const rms = Math.sqrt(sum / data.length);
      onLevel(Math.min(1, rms * 4.5));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      try {
        src.disconnect();
        analyser.disconnect();
      } catch {
        // ignore disconnect errors
      }
    };
  }

  async startCapture(
    onPcm16Chunk: (base64: string) => void,
    onSpeechActivity?: (speaking: boolean, rms: number) => void
  ): Promise<boolean> {
    this.stopCapture(false);

    if (!this.micStream || !this.micStream.active) {
      const perm = await this.requestMicPermission();
      if (!perm.granted || !this.micStream) {
        return false;
      }
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.captureCtx = new AudioCtx();
    if (this.captureCtx.state === 'suspended') {
      await this.captureCtx.resume();
    }

    this.captureSource = this.captureCtx.createMediaStreamSource(this.micStream);
    // 4096 buffer gives reliable cross-browser framing (~85ms at 48kHz)
    this.captureProcessor = this.captureCtx.createScriptProcessor(4096, 1, 1);
    this.captureSink = this.captureCtx.createGain();
    this.captureSink.gain.value = 0;
    this.pcmBuffer = new Int16Array(0);

    const inputRate = this.captureCtx.sampleRate;

    this.captureProcessor.onaudioprocess = (event) => {
      const channel = event.inputBuffer.getChannelData(0);
      if (this.muted) {
        onSpeechActivity?.(false, 0);
        return;
      }

      // Compute RMS for local VAD / speaking duration tracker
      let sum = 0;
      for (let i = 0; i < channel.length; i += 1) {
        sum += channel[i] * channel[i];
      }
      const rms = Math.sqrt(sum / channel.length);
      const speaking = rms > 0.042;
      onSpeechActivity?.(speaking, rms);

      const downsampled = downsampleTo16kInt16(channel, inputRate);
      const merged = new Int16Array(this.pcmBuffer.length + downsampled.length);
      merged.set(this.pcmBuffer, 0);
      merged.set(downsampled, this.pcmBuffer.length);
      this.pcmBuffer = merged;

      while (this.pcmBuffer.length >= CHUNK_SAMPLES_16K) {
        const chunk = this.pcmBuffer.slice(0, CHUNK_SAMPLES_16K);
        this.pcmBuffer = this.pcmBuffer.slice(CHUNK_SAMPLES_16K);
        const bytes = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
        onPcm16Chunk(uint8ToBase64(bytes));
      }
    };

    this.captureSource.connect(this.captureProcessor);
    this.captureProcessor.connect(this.captureSink);
    this.captureSink.connect(this.captureCtx.destination);
    return true;
  }

  stopCapture(releaseMic = false): void {
    try {
      this.captureProcessor?.disconnect();
      this.captureSource?.disconnect();
      this.captureSink?.disconnect();
    } catch {
      // ignore
    }
    if (this.captureProcessor) {
      this.captureProcessor.onaudioprocess = null;
    }
    this.captureProcessor = null;
    this.captureSource = null;
    this.captureSink = null;
    this.pcmBuffer = new Int16Array(0);

    if (this.captureCtx && this.captureCtx.state !== 'closed') {
      void this.captureCtx.close();
    }
    this.captureCtx = null;

    if (releaseMic && this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.playbackGain && this.playbackCtx) {
      this.playbackGain.gain.setTargetAtTime(this.volume, this.playbackCtx.currentTime, 0.02);
    }
    if (this.bgmGain && this.playbackCtx && this.bgmDesired && this.bgmEnabled) {
      this.bgmGain.gain.setTargetAtTime(this.volume * 0.16, this.playbackCtx.currentTime, 0.15);
    }
  }

  setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    this.syncBgmState();
  }

  setBgmActive(active: boolean): void {
    this.bgmDesired = active;
    this.syncBgmState();
  }

  private ensureBgmNodes(ctx: AudioContext): { gain: GainNode; filter: BiquadFilterNode } {
    if (!this.bgmFilter) {
      this.bgmFilter = ctx.createBiquadFilter();
      this.bgmFilter.type = 'lowpass';
      this.bgmFilter.frequency.value = 2400;
      this.bgmFilter.Q.value = 0.7;
    }
    if (!this.bgmGain) {
      this.bgmGain = ctx.createGain();
      this.bgmGain.gain.value = 0.0001;
      this.bgmFilter.connect(this.bgmGain);
      this.bgmGain.connect(ctx.destination);
    }
    if (!this.bgmNoiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.25);
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.92 * b0 + white * 0.08;
        data[i] = (b0 * 2.5 + white * 0.35) * 0.5;
      }
      this.bgmNoiseBuffer = buf;
    }
    return { gain: this.bgmGain, filter: this.bgmFilter };
  }

  private scheduleBgmStep(): void {
    if (!this.bgmDesired || !this.bgmEnabled || !this.playbackCtx || this.playbackCtx.state !== 'running') {
      return;
    }
    const ctx = this.playbackCtx;
    const { filter } = this.ensureBgmNodes(ctx);
    const now = ctx.currentTime + 0.03;

    // 4-bar Persona 5 / Noir acid-jazz progression: Dm9 -> G13 -> Cmaj9 -> A7b13
    const beat = this.bgmStep % 16;
    const bar = Math.floor(beat / 4);
    const beatInBar = beat % 4;
    this.bgmStep += 1;

    // 1. Warm Fender Rhodes chords
    const chords: number[][] = [
      [293.66, 349.23, 440.0, 523.25, 659.25], // Dm9
      [246.94, 329.63, 349.23, 440.0, 587.33], // G13
      [261.63, 329.63, 392.0, 493.88, 587.33], // Cmaj9
      [220.0, 277.18, 349.23, 392.0, 523.25],  // A7b13
    ];

    const playRhodes = (freqs: number[], startTime: number, dur: number, amp: number) => {
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const g = ctx.createGain();
        const t0 = startTime + idx * 0.016;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(f * 2, t0);

        const g2 = ctx.createGain();
        g2.gain.value = 0.14;

        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(amp, t0 + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

        osc.connect(g);
        osc2.connect(g2);
        g2.connect(g);
        g.connect(filter);

        osc.start(t0);
        osc2.start(t0);
        osc.stop(t0 + dur + 0.04);
        osc2.stop(t0 + dur + 0.04);
      });
    };

    if (beatInBar === 0) {
      playRhodes(chords[bar], now, 1.9, 0.14);
    } else if (beatInBar === 2) {
      playRhodes(chords[bar].slice(1), now + 0.28, 0.9, 0.075);
    }

    // 2. Walking upright bass
    const bassWalk: number[][] = [
      [73.42, 87.31, 98.0, 103.83],
      [98.0, 110.0, 123.47, 116.54],
      [130.81, 123.47, 110.0, 98.0],
      [110.0, 98.0, 87.31, 82.41],
    ];
    const bassFreq = bassWalk[bar][beatInBar];
    {
      const bOsc = ctx.createOscillator();
      const bFilter = ctx.createBiquadFilter();
      const bGain = ctx.createGain();
      bOsc.type = 'triangle';
      bOsc.frequency.setValueAtTime(bassFreq, now);
      bFilter.type = 'lowpass';
      bFilter.frequency.value = 340;
      bGain.gain.setValueAtTime(0.0001, now);
      bGain.gain.linearRampToValueAtTime(0.42, now + 0.02);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
      bOsc.connect(bFilter);
      bFilter.connect(bGain);
      bGain.connect(filter);
      bOsc.start(now);
      bOsc.stop(now + 0.6);
    }

    // 3. Soft brushed ride cymbal / jazz snare groove
    if (this.bgmNoiseBuffer) {
      const playBrush = (startTime: number, freq: number, amp: number, dur: number) => {
        const src = ctx.createBufferSource();
        src.buffer = this.bgmNoiseBuffer!;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freq;
        bp.Q.value = 1.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, startTime);
        g.gain.linearRampToValueAtTime(amp, startTime + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
        src.connect(bp);
        bp.connect(g);
        g.connect(filter);
        src.start(startTime);
        src.stop(startTime + dur + 0.02);
      };
      playBrush(now, 3600, beatInBar % 2 === 1 ? 0.09 : 0.055, 0.14);
      if (beatInBar === 1 || beatInBar === 3) {
        playBrush(now + 0.41, 4100, 0.045, 0.09);
      }
    }

    // 4. Subtle nocturnal velvet melody motif
    const motif: Record<number, number> = {
      1: 659.25,
      3: 587.33,
      5: 523.25,
      9: 587.33,
      11: 493.88,
      14: 440.0,
    };
    if (motif[beat] && Math.floor(this.bgmStep / 16) % 2 === 0) {
      const mOsc = ctx.createOscillator();
      const mGain = ctx.createGain();
      mOsc.type = 'sine';
      mOsc.frequency.setValueAtTime(motif[beat], now + 0.08);
      mGain.gain.setValueAtTime(0.0001, now + 0.08);
      mGain.gain.linearRampToValueAtTime(0.065, now + 0.14);
      mGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      mOsc.connect(mGain);
      mGain.connect(filter);
      mOsc.start(now + 0.08);
      mOsc.stop(now + 0.76);
    }
  }

  private syncBgmState(): void {
    const shouldRun = this.bgmDesired && this.bgmEnabled && this.volume > 0.01;
    if (!shouldRun) {
      if (this.bgmGain && this.playbackCtx) {
        this.bgmGain.gain.setTargetAtTime(0.0001, this.playbackCtx.currentTime, 0.25);
      }
      if (this.bgmTimer !== null) {
        window.clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
      return;
    }

    const ctx = this.ensurePlaybackContext();
    const { gain } = this.ensureBgmNodes(ctx);
    gain.gain.setTargetAtTime(this.volume * 0.16, ctx.currentTime, 0.45);

    if (this.bgmTimer === null) {
      this.scheduleBgmStep();
      this.bgmTimer = window.setInterval(() => this.scheduleBgmStep(), 625);
    }
  }

  private startMouthLoop(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      if (this.activeSources.size === 0 || !this.playbackAnalyser) {
        this.mouthOpenRef.current = 0;
        this.rafId = null;
        return;
      }
      this.playbackAnalyser.getFloatTimeDomainData(this.analyserData);
      let sum = 0;
      for (let i = 0; i < this.analyserData.length; i += 1) {
        const s = this.analyserData[i];
        sum += s * s;
      }
      const rms = Math.sqrt(sum / this.analyserData.length);
      const target = Math.min(1, rms * 5.2);
      // Smooth lip movement
      this.mouthOpenRef.current = this.mouthOpenRef.current * 0.45 + target * 0.55;
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  playPcm24Chunk(base64: string, generationId: number): void {
    if (this.flushedGenerations.has(generationId)) {
      return;
    }
    const ctx = this.ensurePlaybackContext();
    if (!this.playbackGain) return;

    const pcm16 = base64ToInt16(base64);
    if (pcm16.length === 0) return;

    const float32 = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i += 1) {
      float32[i] = pcm16[i] / 0x8000;
    }

    const scheduleBuffer = () => {
      if (!this.playbackGain || this.flushedGenerations.has(generationId)) return;
      const buffer = ctx.createBuffer(1, float32.length, PLAYBACK_SAMPLE_RATE);
      buffer.copyToChannel(float32, 0);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.playbackGain);

      const now = ctx.currentTime;
      const jitterLead = 0.035;
      if (this.nextPlaybackTime < now) {
        this.nextPlaybackTime = now + jitterLead;
      }
      const startAt = this.nextPlaybackTime;
      this.nextPlaybackTime = startAt + buffer.duration;

      this.activeSources.add(src);
      src.onended = () => {
        this.activeSources.delete(src);
        if (this.activeSources.size === 0) {
          this.mouthOpenRef.current = 0;
        }
      };

      src.start(startAt);
      this.startMouthLoop();
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(scheduleBuffer).catch(() => {});
    } else {
      scheduleBuffer();
    }
  }

  flushPlayback(flushedGenerationId?: number): void {
    if (typeof flushedGenerationId === 'number' && flushedGenerationId > 0) {
      this.flushedGenerations.add(flushedGenerationId);
      if (this.flushedGenerations.size > 32) {
        const oldest = this.flushedGenerations.values().next().value;
        if (typeof oldest === 'number') this.flushedGenerations.delete(oldest);
      }
    }

    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    this.nextPlaybackTime = 0;
    this.mouthOpenRef.current = 0;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  playUiSfx(kind: UiSfxKind): void {
    if (this.volume <= 0.01) return;
    const ctx = this.ensurePlaybackContext();
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = this.volume * 0.22;
    master.connect(ctx.destination);

    const tone = (
      freq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType = 'sine',
      endFreq?: number
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + startOffset + duration);
      }
      g.gain.setValueAtTime(0.001, now + startOffset);
      g.gain.linearRampToValueAtTime(0.8, now + startOffset + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(g);
      g.connect(master);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    switch (kind) {
      case 'discover':
        tone(523.25, 0, 0.12, 'triangle');
        tone(783.99, 0.08, 0.18, 'triangle');
        break;
      case 'elevator':
        tone(659.25, 0, 0.24, 'sine');
        tone(880, 0.18, 0.36, 'sine');
        break;
      case 'gavel':
        tone(180, 0, 0.14, 'sawtooth', 65);
        tone(140, 0.18, 0.16, 'sawtooth', 52);
        break;
      case 'pass':
        tone(440, 0, 0.12, 'triangle');
        tone(554.37, 0.1, 0.14, 'triangle');
        tone(659.25, 0.2, 0.28, 'triangle');
        break;
      case 'interrupt':
        tone(310, 0, 0.12, 'square', 220);
        break;
    }
  }
}

export const audioEngine = new FinalRoundAudioEngine();
