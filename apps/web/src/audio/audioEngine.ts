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
  private minGenerationId = 0;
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
      const speaking = rms > 0.018;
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
    if (generationId < this.minGenerationId) {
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
  }

  flushPlayback(nextGenerationId?: number): void {
    if (typeof nextGenerationId === 'number') {
      this.minGenerationId = Math.max(this.minGenerationId, nextGenerationId);
    } else {
      this.minGenerationId += 1;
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
