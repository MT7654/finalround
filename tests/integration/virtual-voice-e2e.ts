import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const BASE_URL = process.env.TEST_BASE_URL ?? 'https://final-round-978251696100.asia-southeast1.run.app';
const WS_URL = BASE_URL.replace(/^http/, 'ws');

async function jsonFetch(urlPath: string, init?: RequestInit) {
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

function synthesize16kMonoPcm(sentence: string): Buffer {
  const tmpWav = path.join(os.tmpdir(), `final-round-virtual-voice-${Date.now()}.wav`);
  const safeSentence = sentence.replace(/'/g, "''");
  const psScript = `
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$synth.SetOutputToWaveFile('${tmpWav.replace(/\\/g, '\\\\')}', $fmt)
$synth.Rate = 1
$synth.Speak('${safeSentence}')
$synth.Dispose()
`;
  execSync(`powershell -NoProfile -Command "${psScript.replace(/\r?\n/g, '; ')}"`, { stdio: 'pipe' });
  const wav = fs.readFileSync(tmpWav);
  try {
    fs.unlinkSync(tmpWav);
  } catch {}
  // Find 'data' chunk in WAV header
  const dataIdx = wav.indexOf(Buffer.from('data'));
  const pcmStart = dataIdx >= 0 ? dataIdx + 8 : 44;
  return wav.subarray(pcmStart);
}

async function main() {
  console.log(`=== VIRTUAL VOICE PCM INJECTION TEST -> ${BASE_URL} ===`);
  const pitchText =
    'On Project Atlas, I coordinated six colleagues to cut process turnaround from ten days to seven days, a thirty percent improvement backed by twenty user interviews under a one hundred thousand dollar budget.';

  const pcm = synthesize16kMonoPcm(pitchText);
  console.log(`Synthesized virtual voice PCM: ${pcm.length} bytes (${(pcm.length / 32000).toFixed(2)}s @ 16kHz 16-bit mono)`);

  // 1. Create run & enter Deadline
  const created = await jsonFetch('/api/runs', { method: 'POST', body: JSON.stringify({ mode: 'story' }) });
  if (created.status !== 201) throw new Error(`Create run failed: ${created.status}`);
  const { run, sessionToken } = created.body;
  const headers = { 'X-Session-Token': sessionToken };

  const postEvt = (seq: number, kind: string, payload: Record<string, unknown> = {}, encounterId?: string) =>
    jsonFetch(`/api/runs/${run.id}/events`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: `vv_${run.id}_${seq}`,
        runId: run.id,
        encounterId,
        seq,
        at: Date.now() + seq * 1000,
        kind,
        payload,
      }),
    });

  await postEvt(1, 'DISCOVER_ARTIFACT', { artifactId: 'portfolio_atlas_metrics' });
  await postEvt(2, 'ENTER_ENCOUNTER', { encounterId: 'deadline' }, 'deadline');
  await postEvt(3, 'START_DIALOGUE', {}, 'deadline');
  await postEvt(4, 'SELECT_PITCH_FACTS', { factKeys: ['atlas_turnaround', 'user_interviews'], submit: true }, 'deadline');

  // 2. Connect to live WSS proxy and stream 16kHz PCM chunks in real time
  const report = {
    wsConnected: false,
    liveStatusHistory: [] as string[],
    inputTranscript: '',
    outputTranscript: '',
    outputAudioBytes: 0,
    firstOutputAudioMs: -1,
    decisionReceived: false,
    decisionSource: '',
    decisionLatencyMs: -1,
    npcStateAfter: null as any,
    errors: [] as string[],
  };

  await new Promise<void>((resolve) => {
    const ws = new WebSocket(`${WS_URL}/api/live/${run.id}?encounterId=deadline&token=${encodeURIComponent(sessionToken)}`);
    let streamFinishedAt = 0;
    const hardTimeout = setTimeout(() => {
      report.errors.push('Hard timeout (30s) waiting for full voice round-trip');
      ws.close();
      resolve();
    }, 30000);

    ws.on('open', async () => {
      report.wsConnected = true;
      ws.send(JSON.stringify({ type: 'client.ready', encounterId: 'deadline' }));

      // Wait briefly for Gemini Live session setup
      await new Promise((r) => setTimeout(r, 1500));

      // Stream 100ms chunks (3200 bytes @ 16kHz 16-bit mono)
      const chunkSize = 3200;
      for (let offset = 0; offset < pcm.length; offset += chunkSize) {
        if (ws.readyState !== WebSocket.OPEN) break;
        const slice = pcm.subarray(offset, Math.min(offset + chunkSize, pcm.length));
        ws.send(
          JSON.stringify({
            type: 'audio.chunk',
            encounterId: 'deadline',
            data: slice.toString('base64'),
          })
        );
        await new Promise((r) => setTimeout(r, 60));
      }

      // Send 600ms of silence + audio.end so VAD finalizes turn cleanly
      const silence = Buffer.alloc(3200);
      for (let i = 0; i < 4; i++) {
        if (ws.readyState !== WebSocket.OPEN) break;
        ws.send(JSON.stringify({ type: 'audio.chunk', encounterId: 'deadline', data: silence.toString('base64') }));
        await new Promise((r) => setTimeout(r, 80));
      }
      if (ws.readyState === WebSocket.OPEN) {
        streamFinishedAt = Date.now();
        ws.send(JSON.stringify({ type: 'audio.end', encounterId: 'deadline' }));
      }
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'server.status' && msg.status) {
        report.liveStatusHistory.push(msg.status);
      } else if (msg.type === 'transcript.final' || msg.type === 'transcript.partial') {
        if (msg.isUser && msg.text) report.inputTranscript += (report.inputTranscript ? ' ' : '') + msg.text;
        if (!msg.isUser && msg.text) report.outputTranscript += (report.outputTranscript ? ' ' : '') + msg.text;
      } else if (msg.type === 'audio.chunk' && msg.data) {
        if (report.firstOutputAudioMs < 0 && streamFinishedAt > 0) {
          report.firstOutputAudioMs = Date.now() - streamFinishedAt;
        }
        report.outputAudioBytes += Buffer.from(msg.data, 'base64').length;
      } else if (msg.type === 'decision.applied' && msg.decisionBatch) {
        report.decisionReceived = true;
        report.decisionSource = msg.decisionBatch.source;
        report.decisionLatencyMs = msg.decisionBatch.latencyMs;
      } else if (msg.type === 'npc.state' && msg.npcStates) {
        report.npcStateAfter = msg.npcStates.deadline;
      } else if (msg.type === 'error') {
        report.errors.push(msg.message ?? JSON.stringify(msg));
      }

      // Once we have both NPC audio output AND decision.applied, wait 1.5s for trailing transcript and finish
      if (report.outputAudioBytes > 0 && report.decisionReceived) {
        setTimeout(() => {
          clearTimeout(hardTimeout);
          ws.close();
          resolve();
        }, 1500);
      }
    });

    ws.on('error', (err) => {
      report.errors.push(err.message);
      clearTimeout(hardTimeout);
      resolve();
    });
  });

  console.log('\n=== VIRTUAL VOICE INJECTION DIAGNOSTIC REPORT ===');
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('VIRTUAL VOICE TEST ERROR:', err);
  process.exit(1);
});
