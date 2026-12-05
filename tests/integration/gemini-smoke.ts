import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';

interface SmokeResult {
  surface: string;
  model: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('ERROR: GEMINI_API_KEY is not set');
    process.exit(1);
  }

  const results: SmokeResult[] = [];
  const aiV1 = new GoogleGenAI({ apiKey });
  const aiBeta = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });

  // 1. Gemini 4 Interactions API (gemini-4-hydrogen)
  {
    const t0 = Date.now();
    try {
      const interaction = await aiV1.interactions.create({
        model: 'gemini-4-hydrogen',
        input: 'Return JSON with key "ok": true and "note": "ready".',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              ok: { type: 'boolean' },
              note: { type: 'string' },
            },
            required: ['ok', 'note'],
          },
        },
      });
      const text = interaction.output_text ?? '';
      results.push({
        surface: 'Interactions API (Structured JSON)',
        model: 'gemini-4-hydrogen',
        ok: text.includes('ok'),
        latencyMs: Date.now() - t0,
        detail: `id=${interaction.id} output=${text.slice(0, 120)}`,
      });
    } catch (err: unknown) {
      results.push({
        surface: 'Interactions API (Structured JSON)',
        model: 'gemini-4-hydrogen',
        ok: false,
        latencyMs: Date.now() - t0,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 2. Gemini Decisions API (gemini-decision-1)
  {
    const t0 = Date.now();
    try {
      const decision = await aiBeta.decisions.create({
        model: 'gemini-decision-1',
        input:
          'Question: Why should I hire you?\nCandidate: On Project Atlas, I coordinated six colleagues to cut turnaround from 10 days to 7 days, a 30% improvement under a $100k budget.',
        questions: {
          is_relevant: {
            type: 'noul',
            instructions: 'Does the candidate directly answer why they should be hired for a product/operations role?',
          },
          approach: {
            type: 'choice',
            instructions: 'Classify the candidate communication approach.',
            criteria: {
              direct_answer: 'Directly answers with concrete facts',
              vague_claim: 'Generic or unsupported assertion',
              unrelated: 'Off-topic or evasive',
            },
          },
          specificity: {
            type: 'score',
            instructions: 'Rate specificity and evidence quality from 0 to 4.',
            criteria: [
              'No answer',
              'Vague assertion without metrics',
              'Example without measurable result',
              'Concrete example with action or result',
              'Concrete supported example with action and measurable result',
            ],
          },
        },
      });
      const answers = decision.answers ?? {};
      const rel = answers.is_relevant;
      const app = answers.approach;
      const spec = answers.specificity;
      results.push({
        surface: 'Decisions API (noul + choice + score)',
        model: 'gemini-decision-1',
        ok: Boolean(rel && app && spec),
        latencyMs: Date.now() - t0,
        detail: JSON.stringify({
          is_relevant: rel && rel.type === 'noul' ? { noul: rel.noul, conf: rel.confidence } : null,
          approach: app && app.type === 'choice' ? { choice: app.choice, conf: app.confidence } : null,
          specificity: spec && spec.type === 'score' ? { score: spec.score, conf: spec.confidence } : null,
        }),
      });
    } catch (err: unknown) {
      results.push({
        surface: 'Decisions API (noul + choice + score)',
        model: 'gemini-decision-1',
        ok: false,
        latencyMs: Date.now() - t0,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 3. Gemini Live API (gemini-3.8-live) — real WebSocket connect + text turn -> audio + outputTranscription
  {
    const t0 = Date.now();
    try {
      let audioBytes = 0;
      let transcript = '';
      let firstAudioMs = -1;
      const liveOk = await new Promise<boolean>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Live API timeout after 15s'));
        }, 15000);

        aiBeta.live
          .connect({
            model: 'gemini-3.8-live',
            config: {
              responseModalities: ['AUDIO' as any],
              outputAudioTranscription: {},
              systemInstruction: {
                parts: [{ text: 'You are Mr. Deadline. Say one short 5-word greeting.' }],
              },
            },
            callbacks: {
              onopen: () => {},
              onmessage: (msg: any) => {
                const sc = msg?.serverContent;
                if (sc?.modelTurn?.parts) {
                  for (const p of sc.modelTurn.parts) {
                    if (p.inlineData?.data) {
                      if (firstAudioMs < 0) firstAudioMs = Date.now() - t0;
                      audioBytes += Buffer.from(p.inlineData.data, 'base64').length;
                    }
                  }
                }
                if (sc?.outputTranscription?.text) {
                  transcript += sc.outputTranscription.text;
                }
                if (sc?.turnComplete) {
                  clearTimeout(timeout);
                  resolve(audioBytes > 0);
                }
              },
              onerror: (e: any) => {
                clearTimeout(timeout);
                reject(e instanceof Error ? e : new Error(JSON.stringify(e)));
              },
              onclose: () => {},
            },
          })
          .then((session) => {
            session.sendRealtimeInput({ text: 'Hello Mr. Deadline, ready for the elevator pitch.' });
            setTimeout(() => {
              try {
                session.close();
              } catch {}
            }, 14000);
          })
          .catch((e) => {
            clearTimeout(timeout);
            reject(e);
          });
      });

      results.push({
        surface: 'Gemini Live API (Audio + Transcription)',
        model: 'gemini-3.8-live',
        ok: liveOk,
        latencyMs: firstAudioMs >= 0 ? firstAudioMs : Date.now() - t0,
        detail: `firstAudioMs=${firstAudioMs} audioBytes=${audioBytes} transcript="${transcript.trim().slice(0, 100)}"`,
      });
    } catch (err: unknown) {
      results.push({
        surface: 'Gemini Live API (Audio + Transcription)',
        model: 'gemini-3.8-live',
        ok: false,
        latencyMs: Date.now() - t0,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 4. Gemini Managed Agents (antigravity-preview-09-2026) — start background job and check status
  {
    const t0 = Date.now();
    try {
      const interaction = await aiBeta.interactions.create({
        agent: 'antigravity-preview-09-2026',
        input: 'In one sentence, confirm you are ready to coach an interview candidate.',
        environment: 'remote',
        background: true,
      });
      const initialId = interaction.id;
      let status = interaction.status;
      let output = interaction.output_text ?? '';
      // Poll briefly up to 25s
      for (let i = 0; i < 5 && status !== 'completed' && status !== 'failed' && status !== 'cancelled'; i++) {
        await new Promise((r) => setTimeout(r, 4000));
        const polled = await aiBeta.interactions.get(initialId);
        status = polled.status;
        output = polled.output_text ?? output;
      }
      results.push({
        surface: 'Managed Agents (antigravity-preview-09-2026)',
        model: 'antigravity-preview-09-2026',
        ok: Boolean(initialId) && status !== 'failed',
        latencyMs: Date.now() - t0,
        detail: `id=${initialId} status=${status} output="${output.slice(0, 120)}"`,
      });
    } catch (err: unknown) {
      results.push({
        surface: 'Managed Agents (antigravity-preview-09-2026)',
        model: 'antigravity-preview-09-2026',
        ok: false,
        latencyMs: Date.now() - t0,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  console.log('\n=== GEMINI API SMOKE TEST RESULTS ===');
  for (const r of results) {
    console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.surface} (${r.model}) — ${r.latencyMs}ms\n  ${r.detail}`);
  }
  const allOk = results.every((r) => r.ok);
  console.log(`\nOVERALL: ${allOk ? 'ALL PASSED' : 'SOME FAILED'}`);
  process.exit(allOk ? 0 : 1);
}

main();
