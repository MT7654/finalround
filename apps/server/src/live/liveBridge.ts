import crypto from 'node:crypto';
import type http from 'node:http';
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai';
import {
  ARTIFACTS,
  BOSSES,
  CANDIDATE_PROFILE,
  HYDRA_PANELISTS,
  reduceRunState,
  type ClientWsMessage,
  type EncounterId,
  type RunState,
  type ServerWsMessage,
} from '@final-round/shared';
import { WebSocket, WebSocketServer } from 'ws';
import { config } from '../config.js';
import { evaluateTurnWithDecisions } from '../decisions/evaluator.js';
import { generateTextFallbackReply } from '../interactions/coach.js';
import { store } from '../persistence/store.js';
import {
  acquireWsSlot,
  releaseWsSlot,
  sanitizeText,
  verifySessionToken,
} from '../security/session.js';

function sendWs(ws: WebSocket, msg: ServerWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function buildSystemInstruction(run: RunState, encounterId: EncounterId): string {
  const boss = BOSSES[encounterId];
  const enc = run.encounters[encounterId];

  const dossierLines = CANDIDATE_PROFILE.facts
    .map((f) => `- ${f.label}: ${f.trueClaim}`)
    .join('\n');

  const discoveredLines = run.discoveredArtifacts
    .map((id) => ARTIFACTS.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a))
    .map((a) => `- ${a.title}: ${a.evidenceFacts.join(' ')}`)
    .join('\n');

  const extraContext: string[] = [
    boss.personaPrompt,
    `\nVERIFIED CANDIDATE DOSSIER (${CANDIDATE_PROFILE.name}, ${CANDIDATE_PROFILE.role} applicant at ${CANDIDATE_PROFILE.company}):\n${dossierLines}`,
  ];

  if (discoveredLines) {
    extraContext.push(`\nDISCOVERED LOBBY INTEL & PORTFOLIO EXHIBITS:\n${discoveredLines}`);
  }
  if (encounterId === 'deadline' && enc?.selectedPitchFacts.length) {
    extraContext.push(`\nCANDIDATE SELECTED PITCH FACTS: ${enc.selectedPitchFacts.join(', ')}`);
  }
  if (encounterId === 'hydra' && enc) {
    extraContext.push(
      `\nCURRENT $100K BUDGET ALLOCATION: Efficiency=${enc.hydraAllocation.efficiency}%, Growth=${enc.hydraAllocation.growth}%, Resilience=${enc.hydraAllocation.resilience}%`
    );
  }

  return extraContext.join('\n');
}

function getActiveSpeakerMeta(run: RunState, encounterId: EncounterId): { speakerId: string; speakerName: string } {
  const enc = run.encounters[encounterId];
  const speakerId = enc?.activeSpeakerId ?? encounterId;
  const npc = enc?.npcs[speakerId];
  if (npc) {
    return { speakerId: npc.id, speakerName: npc.name };
  }
  const boss = BOSSES[encounterId];
  return { speakerId, speakerName: boss.name };
}

export function attachLiveWebSocketServer(httpServer: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const urlStr = req.url ?? '';
    const parsedUrl = new URL(urlStr, 'http://localhost');
    const match = parsedUrl.pathname.match(/^\/api\/live\/([^/]+)$/);
    if (!match) {
      socket.destroy();
      return;
    }

    const runId = decodeURIComponent(match[1]);
    const token = parsedUrl.searchParams.get('token');
    const claims = verifySessionToken(token);
    if (!claims || claims.runId !== runId) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const run = store.getRun(runId);
    if (!run) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    if (!acquireWsSlot(claims.sessionId)) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, { runId, sessionId: claims.sessionId });
    });
  });

  wss.on(
    'connection',
    (ws: WebSocket, _req: http.IncomingMessage, ctx: { runId: string; sessionId: string }) => {
      const { runId, sessionId } = ctx;
      let liveSession: Session | null = null;
      let activeEncounterId: EncounterId =
        store.getRun(runId)?.currentEncounter ?? 'deadline';
      let mode: 'live' | 'text_fallback' = 'text_fallback';
      let muted = false;
      let generationId = 1;
      let pendingUserTranscript = '';
      let pendingModelTranscript = '';
      let userSpeechStartedAt = 0;
      let lastEvaluatedTurnId: string | null = null;
      let isClosing = false;

      const closeLiveSession = () => {
        if (liveSession) {
          try {
            liveSession.close();
          } catch {
            // ignore close error
          }
          liveSession = null;
        }
      };

      const evaluateAndApplyTurn = async (
        transcript: string,
        durationMs: number,
        selectedArtifactIds: string[],
        npcReply?: string
      ): Promise<{ turnId: string; run: RunState } | null> => {
        const currentRun = store.getRun(runId);
        if (!currentRun) return null;

        const cleanTranscript = sanitizeText(transcript, 2000);
        if (!cleanTranscript) return null;

        const turnId = `turn_${crypto.randomUUID()}`;
        lastEvaluatedTurnId = turnId;
        const { speakerId } = getActiveSpeakerMeta(currentRun, activeEncounterId);

        const batch = await evaluateTurnWithDecisions({
          turnId,
          run: currentRun,
          encounterId: activeEncounterId,
          speakerId,
          transcript: cleanTranscript,
          selectedArtifactIds,
          durationMs,
        });

        // Re-fetch latest run state before reducing
        const latestRun = store.getRun(runId);
        if (!latestRun) return null;

        const reduced = reduceRunState(latestRun, {
          id: `evt_${turnId}`,
          runId,
          encounterId: activeEncounterId,
          seq: latestRun.revision + 1,
          turnId,
          kind: 'APPLY_TURN_EVALUATION',
          at: Date.now(),
          payload: {
            turnId,
            speakerId,
            transcript: cleanTranscript,
            npcReply,
            durationMs,
            selectedArtifactIds,
            decisionBatch: batch,
          },
        });

        if (reduced.accepted) {
          store.setRun(reduced.state);
          const enc = reduced.state.encounters[activeEncounterId];
          sendWs(ws, { type: 'decision.applied', decisionBatch: batch });
          if (enc) {
            sendWs(ws, { type: 'npc.state', npcStates: enc.npcs });
          }
          sendWs(ws, { type: 'run.state', runState: reduced.state });
          return { turnId, run: reduced.state };
        }

        return { turnId, run: latestRun };
      };

      const handleLiveMessage = (message: LiveServerMessage) => {
        if (isClosing) return;
        const content = message.serverContent;
        if (!content) return;

        const currentRun = store.getRun(runId);
        const speakerMeta = currentRun
          ? getActiveSpeakerMeta(currentRun, activeEncounterId)
          : { speakerId: activeEncounterId, speakerName: BOSSES[activeEncounterId].name };

        // 1. Interruption / barge-in signal
        if (content.interrupted) {
          generationId += 1;
          pendingModelTranscript = '';
          sendWs(ws, { type: 'audio.flush', generationId });
          sendWs(ws, { type: 'server.status', status: muted ? 'muted' : 'listening' });
        }

        // 2. Input audio transcription (user speech)
        if (content.inputTranscription?.text) {
          if (!userSpeechStartedAt) {
            userSpeechStartedAt = Date.now();
          }
          pendingUserTranscript += content.inputTranscription.text;
          sendWs(ws, {
            type: 'transcript.partial',
            isUser: true,
            text: pendingUserTranscript.trim(),
          });
        }

        // 3. Model turn parts (audio chunks)
        if (content.modelTurn?.parts && content.modelTurn.parts.length > 0) {
          // If user finished speaking and model starts responding, finalize & evaluate user turn
          if (pendingUserTranscript.trim().length > 0) {
            const finalizedUserText = pendingUserTranscript.trim();
            const speechDurationMs = userSpeechStartedAt
              ? Math.max(1000, Date.now() - userSpeechStartedAt)
              : 5000;
            pendingUserTranscript = '';
            userSpeechStartedAt = 0;

            sendWs(ws, {
              type: 'transcript.final',
              isUser: true,
              text: finalizedUserText,
            });
            void evaluateAndApplyTurn(finalizedUserText, speechDurationMs, []);
          }

          let hasAudio = false;
          for (const part of content.modelTurn.parts) {
            if (part.inlineData?.data) {
              hasAudio = true;
              sendWs(ws, {
                type: 'audio.chunk',
                data: part.inlineData.data,
                generationId,
                speakerId: speakerMeta.speakerId,
                speakerName: speakerMeta.speakerName,
              });
            }
          }
          if (hasAudio) {
            sendWs(ws, {
              type: 'server.status',
              status: 'speaking',
              speakerId: speakerMeta.speakerId,
              speakerName: speakerMeta.speakerName,
            });
          }
        }

        // 4. Output audio transcription (boss speech)
        if (content.outputTranscription?.text) {
          pendingModelTranscript += content.outputTranscription.text;
          sendWs(ws, {
            type: 'transcript.partial',
            isUser: false,
            text: pendingModelTranscript.trim(),
            speakerId: speakerMeta.speakerId,
            speakerName: speakerMeta.speakerName,
          });
        }

        // 5. Turn complete
        if (content.turnComplete) {
          const finalReply = pendingModelTranscript.trim();
          pendingModelTranscript = '';
          if (finalReply) {
            sendWs(ws, {
              type: 'transcript.final',
              isUser: false,
              text: finalReply,
              speakerId: speakerMeta.speakerId,
              speakerName: speakerMeta.speakerName,
            });
            // Attach boss reply to the last evaluated turn if available
            const latest = store.getRun(runId);
            if (latest && lastEvaluatedTurnId) {
              const turn = latest.turns.find((t) => t.turnId === lastEvaluatedTurnId);
              if (turn && !turn.npcReply) {
                turn.npcReply = finalReply;
                store.setRun(latest);
              }
            }
          }
          generationId += 1;
          sendWs(ws, {
            type: 'server.status',
            status: muted ? 'muted' : 'listening',
            speakerId: speakerMeta.speakerId,
            speakerName: speakerMeta.speakerName,
          });
        }
      };

      const initLiveConnection = async (encounterId: EncounterId) => {
        activeEncounterId = encounterId;
        closeLiveSession();

        const currentRun = store.getRun(runId);
        if (!currentRun) {
          sendWs(ws, { type: 'error', code: 'run_not_found', message: 'Run not found.' });
          return;
        }

        const boss = BOSSES[encounterId];
        const speakerMeta = getActiveSpeakerMeta(currentRun, encounterId);

        if (!config.hasGeminiApiKey || !config.features.liveApi) {
          mode = 'text_fallback';
          sendWs(ws, {
            type: 'server.status',
            status: 'text_fallback',
            speakerId: speakerMeta.speakerId,
            speakerName: speakerMeta.speakerName,
            message: 'Live audio unavailable; text interview mode active.',
          });
          sendWs(ws, { type: 'run.state', runState: currentRun });
          return;
        }

        sendWs(ws, { type: 'server.status', status: 'connecting' });

        try {
          const aiLive = new GoogleGenAI({
            apiKey: config.geminiApiKey,
            apiVersion: 'v1beta',
          });

          const systemInstructionText = buildSystemInstruction(currentRun, encounterId);

          liveSession = await aiLive.live.connect({
            model: config.models.live,
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: boss.voiceName },
                },
              },
              systemInstruction: {
                parts: [{ text: systemInstructionText }],
              },
            },
            callbacks: {
              onopen: () => {
                if (isClosing) return;
                mode = 'live';
                sendWs(ws, {
                  type: 'server.status',
                  status: muted ? 'muted' : 'listening',
                  speakerId: speakerMeta.speakerId,
                  speakerName: speakerMeta.speakerName,
                });
                const latest = store.getRun(runId);
                if (latest) {
                  sendWs(ws, { type: 'run.state', runState: latest });
                }
              },
              onmessage: handleLiveMessage,
              onerror: (err) => {
                if (isClosing) return;
                console.warn('[live] Gemini Live error, switching to text_fallback:', err?.message ?? err);
                mode = 'text_fallback';
                closeLiveSession();
                sendWs(ws, {
                  type: 'server.status',
                  status: 'text_fallback',
                  speakerId: speakerMeta.speakerId,
                  speakerName: speakerMeta.speakerName,
                  message: 'Live voice stream interrupted; switched to text mode.',
                });
              },
              onclose: () => {
                if (isClosing) return;
                if (mode === 'live') {
                  mode = 'text_fallback';
                  liveSession = null;
                  sendWs(ws, {
                    type: 'server.status',
                    status: 'text_fallback',
                    speakerId: speakerMeta.speakerId,
                    speakerName: speakerMeta.speakerName,
                    message: 'Live voice session closed; text mode active.',
                  });
                }
              },
            },
          });
        } catch (err) {
          console.warn('[live] Failed to connect to Gemini Live, using text_fallback:', (err as Error)?.message ?? err);
          mode = 'text_fallback';
          liveSession = null;
          sendWs(ws, {
            type: 'server.status',
            status: 'text_fallback',
            speakerId: speakerMeta.speakerId,
            speakerName: speakerMeta.speakerName,
            message: 'Live audio unavailable; text interview mode active.',
          });
          sendWs(ws, { type: 'run.state', runState: currentRun });
        }
      };

      ws.on('message', async (rawData) => {
        let msg: ClientWsMessage;
        try {
          msg = JSON.parse(rawData.toString('utf8')) as ClientWsMessage;
        } catch {
          sendWs(ws, { type: 'error', code: 'invalid_json', message: 'Invalid WebSocket JSON payload.' });
          return;
        }

        const currentRun = store.getRun(runId);
        if (!currentRun) {
          sendWs(ws, { type: 'error', code: 'run_not_found', message: 'Run no longer exists.' });
          ws.close();
          return;
        }

        if (msg.encounterId && BOSSES[msg.encounterId]) {
          activeEncounterId = msg.encounterId;
        } else if (currentRun.currentEncounter) {
          activeEncounterId = currentRun.currentEncounter;
        }

        switch (msg.type) {
          case 'client.ready': {
            await initLiveConnection(activeEncounterId);
            break;
          }

          case 'audio.chunk': {
            if (muted || mode !== 'live' || !liveSession || !msg.data) return;
            if (!userSpeechStartedAt) {
              userSpeechStartedAt = Date.now();
            }
            try {
              liveSession.sendRealtimeInput({
                audio: {
                  data: msg.data,
                  mimeType: 'audio/pcm;rate=16000',
                },
              });
            } catch (err) {
              console.warn('[live] audio.chunk forward error:', (err as Error)?.message);
            }
            break;
          }

          case 'audio.end': {
            if (mode !== 'live' || !liveSession) return;
            try {
              liveSession.sendRealtimeInput({ audioStreamEnd: true });
            } catch {
              // ignore
            }
            break;
          }

          case 'text.turn': {
            const text = sanitizeText(msg.text, 2000);
            if (!text) return;

            const selectedArtifacts = Array.isArray(msg.selectedArtifactIds)
              ? msg.selectedArtifactIds.filter((id): id is string => typeof id === 'string')
              : [];
            const durationMs = typeof msg.durationMs === 'number' && msg.durationMs > 0 ? msg.durationMs : 6000;
            const speakerMeta = getActiveSpeakerMeta(currentRun, activeEncounterId);

            sendWs(ws, { type: 'transcript.final', isUser: true, text });
            sendWs(ws, {
              type: 'server.status',
              status: 'thinking',
              speakerId: speakerMeta.speakerId,
              speakerName: speakerMeta.speakerName,
            });

            if (mode === 'live' && liveSession) {
              // Evaluate turn via Decisions API and forward text to Gemini Live for spoken response
              void evaluateAndApplyTurn(text, durationMs, selectedArtifacts);
              const exhibitNote =
                selectedArtifacts.length > 0
                  ? ` [Candidate presented exhibits: ${selectedArtifacts.join(', ')}]`
                  : '';
              try {
                liveSession.sendRealtimeInput({ text: `${text}${exhibitNote}` });
              } catch (err) {
                console.warn('[live] text.turn live forward failed, using text fallback:', (err as Error)?.message);
                const fallback = await generateTextFallbackReply(
                  currentRun,
                  activeEncounterId,
                  text,
                  selectedArtifacts
                );
                sendWs(ws, {
                  type: 'transcript.final',
                  isUser: false,
                  text: fallback.reply,
                  speakerId: speakerMeta.speakerId,
                  speakerName: speakerMeta.speakerName,
                });
                sendWs(ws, { type: 'server.status', status: 'text_fallback' });
              }
            } else {
              // Pure text fallback mode: evaluate turn + generate boss reply in parallel
              const [evalRes, replyRes] = await Promise.all([
                evaluateAndApplyTurn(text, durationMs, selectedArtifacts),
                generateTextFallbackReply(currentRun, activeEncounterId, text, selectedArtifacts),
              ]);

              if (evalRes) {
                const latest = store.getRun(runId);
                if (latest) {
                  const turn = latest.turns.find((t) => t.turnId === evalRes.turnId);
                  if (turn) {
                    turn.npcReply = replyRes.reply;
                    store.setRun(latest);
                  }
                }
              }

              sendWs(ws, {
                type: 'transcript.final',
                isUser: false,
                text: replyRes.reply,
                speakerId: speakerMeta.speakerId,
                speakerName: speakerMeta.speakerName,
              });
              sendWs(ws, {
                type: 'server.status',
                status: 'text_fallback',
                speakerId: speakerMeta.speakerId,
                speakerName: speakerMeta.speakerName,
              });
            }
            break;
          }

          case 'interrupt.npc': {
            const reason = sanitizeText(msg.text ?? 'Candidate spoke past time threshold', 200);
            const speakerMeta = getActiveSpeakerMeta(currentRun, activeEncounterId);

            const reduced = reduceRunState(currentRun, {
              id: `evt_int_${crypto.randomUUID()}`,
              runId,
              encounterId: activeEncounterId,
              seq: currentRun.revision + 1,
              kind: 'TRIGGER_INTERRUPTION',
              at: Date.now(),
              payload: { reason },
            });

            if (reduced.accepted) {
              store.setRun(reduced.state);
              const enc = reduced.state.encounters[activeEncounterId];
              sendWs(ws, {
                type: 'interruption',
                speakerId: speakerMeta.speakerId,
                speakerName: speakerMeta.speakerName,
                reason,
              });
              if (enc) {
                sendWs(ws, { type: 'npc.state', npcStates: enc.npcs });
              }
              sendWs(ws, { type: 'run.state', runState: reduced.state });
            }

            const interruptLine =
              activeEncounterId === 'deadline'
                ? 'Stop—we are passing Floor 14. Give me one hard metric, ten words or less.'
                : 'Hold on—get straight to the verifiable evidence.';

            if (mode === 'live' && liveSession) {
              try {
                liveSession.sendClientContent({
                  turns: [
                    {
                      role: 'user',
                      parts: [
                        {
                          text: `[GAME INTERRUPTION CUE: Candidate rambled past 38s. Interrupt crisply in under 15 words right now: "${interruptLine}"]`,
                        },
                      ],
                    },
                  ],
                  turnComplete: true,
                });
              } catch {
                sendWs(ws, {
                  type: 'transcript.final',
                  isUser: false,
                  text: interruptLine,
                  speakerId: speakerMeta.speakerId,
                  speakerName: speakerMeta.speakerName,
                });
              }
            } else {
              sendWs(ws, {
                type: 'transcript.final',
                isUser: false,
                text: interruptLine,
                speakerId: speakerMeta.speakerId,
                speakerName: speakerMeta.speakerName,
              });
            }
            break;
          }

          case 'player.action': {
            if (mode === 'live' && liveSession && msg.action) {
              const summary = `[GAME STATE UPDATE: Player action ${msg.action.kind} ${JSON.stringify(msg.action.payload ?? {})}]`;
              try {
                liveSession.sendClientContent({
                  turns: [{ role: 'user', parts: [{ text: summary }] }],
                  turnComplete: false,
                });
              } catch {
                // non-fatal context sync
              }
            }
            if (msg.action?.kind === 'SET_ACTIVE_SPEAKER' && activeEncounterId === 'hydra') {
              const speakerId = String(msg.action.payload?.speakerId ?? '');
              const panelist = HYDRA_PANELISTS.find((p) => p.id === speakerId);
              if (panelist && mode === 'live' && liveSession) {
                try {
                  liveSession.sendClientContent({
                    turns: [
                      {
                        role: 'user',
                        parts: [
                          {
                            text: `[ACTIVE SPEAKER CHANGED TO: ${panelist.name} (${panelist.role}). Concern: ${panelist.concernText}]`,
                          },
                        ],
                      },
                    ],
                    turnComplete: false,
                  });
                } catch {
                  // non-fatal
                }
              }
            }
            break;
          }

          case 'mute': {
            muted = Boolean(msg.muted);
            sendWs(ws, {
              type: 'server.status',
              status: muted ? 'muted' : mode === 'live' ? 'listening' : 'text_fallback',
            });
            break;
          }

          case 'stop': {
            closeLiveSession();
            sendWs(ws, { type: 'server.status', status: 'ended' });
            break;
          }
        }
      });

      ws.on('close', () => {
        isClosing = true;
        closeLiveSession();
        releaseWsSlot(sessionId);
      });

      ws.on('error', () => {
        isClosing = true;
        closeLiveSession();
        releaseWsSlot(sessionId);
      });
    }
  );

  return wss;
}
