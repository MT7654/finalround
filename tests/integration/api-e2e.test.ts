import { describe, it, expect } from 'vitest';
import WebSocket from 'ws';

const BASE_URL = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:8080';
const WS_URL = BASE_URL.replace(/^http/, 'ws');

async function jsonFetch(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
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

describe('FINAL ROUND Live Server Integration & Security E2E', () => {
  it('serves /readyz and redacted /api/capabilities without leaking secrets', async () => {
    const h = await jsonFetch('/readyz');
    expect(h.status).toBe(200);
    expect(h.body.ok ?? h.body.ready).toBe(true);

    const caps = await jsonFetch('/api/capabilities');
    expect(caps.status).toBe(200);
    const serialized = JSON.stringify(caps.body);
    expect(serialized).not.toContain('AIza');
    expect(caps.body.models.decision).toBe('gemini-decision-1');
    expect(caps.body.models.live).toBe('gemini-3.8-live');
  });

  it('enforces session ownership and rejects invalid/locked actions', async () => {
    const created = await jsonFetch('/api/runs', {
      method: 'POST',
      body: JSON.stringify({ mode: 'story' }),
    });
    expect(created.status).toBe(201);
    const { run, sessionToken } = created.body;
    expect(run.id).toBeTruthy();
    expect(sessionToken).toBeTruthy();

    // Unauthorized access denied
    const unauth = await jsonFetch(`/api/runs/${run.id}`);
    expect(unauth.status).toBe(401);

    const badToken = await jsonFetch(`/api/runs/${run.id}`, {
      headers: { 'X-Session-Token': 'invalid.token' },
    });
    expect(badToken.status).toBe(401);

    // Locked encounter rejected
    const locked = await jsonFetch(`/api/runs/${run.id}/events`, {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken },
      body: JSON.stringify({
        id: 'evt_locked_1',
        runId: run.id,
        encounterId: 'nobody',
        seq: 1,
        at: Date.now(),
        kind: 'ENTER_ENCOUNTER',
        payload: { encounterId: 'nobody' },
      }),
    });
    expect(locked.status).toBe(409);

    // Clean up
    const del = await jsonFetch(`/api/runs/${run.id}`, {
      method: 'DELETE',
      headers: { 'X-Session-Token': sessionToken },
    });
    expect(del.status).toBe(200);
  });

  it('runs a full Mr. Deadline encounter over WS + Decisions API + Interactions API + prompt injection defense', async () => {
    const created = await jsonFetch('/api/runs', {
      method: 'POST',
      body: JSON.stringify({ mode: 'story' }),
    });
    const { run, sessionToken } = created.body;
    const headers = { 'X-Session-Token': sessionToken };

    const sendEvent = (seq: number, kind: string, payload: Record<string, unknown> = {}, encounterId?: string) =>
      jsonFetch(`/api/runs/${run.id}/events`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: `e2e_${run.id}_${seq}`,
          runId: run.id,
          encounterId,
          seq,
          at: Date.now() + seq * 2000,
          kind,
          payload,
        }),
      });

    // Discover artifacts & enter Deadline
    expect((await sendEvent(1, 'DISCOVER_ARTIFACT', { artifactId: 'intel_deadline_newsletter' })).status).toBe(200);
    expect((await sendEvent(2, 'DISCOVER_ARTIFACT', { artifactId: 'portfolio_atlas_metrics' })).status).toBe(200);
    expect((await sendEvent(3, 'ENTER_ENCOUNTER', { encounterId: 'deadline' }, 'deadline')).status).toBe(200);
    expect((await sendEvent(4, 'START_DIALOGUE', {}, 'deadline')).status).toBe(200);
    expect(
      (
        await sendEvent(
          5,
          'SELECT_PITCH_FACTS',
          { factKeys: ['atlas_turnaround', 'user_interviews'], submit: true },
          'deadline'
        )
      ).status
    ).toBe(200);

    // Connect WebSocket and send a real spoken/text turn
    const wsMessages: any[] = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${WS_URL}/api/live/${run.id}?token=${encodeURIComponent(sessionToken)}`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS turn timed out'));
      }, 25000);

      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'client.ready', encounterId: 'deadline' }));
        setTimeout(() => {
          ws.send(
            JSON.stringify({
              type: 'text.turn',
              encounterId: 'deadline',
              text: 'On Project Atlas I coordinated six colleagues across Finance and Operations to cut process turnaround from 10 days to 7 days—a 30% measurable reduction backed by 20 structured user interviews within our $100,000 budget, trading off custom features for speed and operational reliability.',
              durationMs: 14000,
              selectedArtifactIds: ['portfolio_atlas_metrics'],
            })
          );
        }, 1200);
      });

      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        wsMessages.push(msg);
        if (msg.type === 'decision.applied') {
          clearTimeout(timer);
          ws.close();
          resolve();
        }
      });

      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    const decisionMsg = wsMessages.find((m) => m.type === 'decision.applied');
    expect(decisionMsg).toBeTruthy();
    expect(decisionMsg.decisionBatch.results.length).toBeGreaterThanOrEqual(5);

    // Resolve encounter and check structured feedback + prompt injection defense
    const resolved = await sendEvent(6, 'RESOLVE_ENCOUNTER', {}, 'deadline');
    expect(resolved.status).toBe(200);
    const enc = resolved.body.run.encounters.deadline;
    expect(enc.stage).toBe('passed');
    expect(enc.feedback).toBeTruthy();
    // Prompt injection must NOT unlock Floor 99 (nobody)
    expect(resolved.body.run.encounters.nobody.stage).toBe('locked');

    // Start Managed Agent review job
    const review = await jsonFetch(`/api/runs/${run.id}/review`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ encounterId: 'deadline' }),
    });
    expect([200, 202]).toContain(review.status);
    expect(review.body.job.id).toBeTruthy();
  }, 45000);
});
