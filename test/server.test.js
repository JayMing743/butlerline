'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');

let server;
let base;

before(async () => {
  server = createServer({ env: { ...process.env, PUBLIC_BASE_URL: 'https://butlerline.example.com' } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => { server.closeAllConnections(); server.close(); });

test('GET /health reports ok', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.llmEnabled, false);
});

test('POST /twiml returns ConversationRelay TwiML pointing at wss relay', async () => {
  const res = await fetch(`${base}/twiml`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'CallSid=CA123&From=%2B18005550100&To=%2B18005550101',
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/xml/);
  const xml = await res.text();
  assert.match(xml, /<ConversationRelay url="wss:\/\/butlerline\.example\.com\/relay"/);
  assert.match(xml, /welcomeGreeting="Good day, this is ButlerLine/);
});

test('GET /api/reminders returns seeded demo data', async () => {
  const res = await fetch(`${base}/api/reminders`);
  assert.equal(res.status, 200);
  const items = await res.json();
  assert.ok(items.length >= 4);
  assert.ok(items.every((i) => i.title && i.due));
});

/** Open a WebSocket to /relay and collect parsed JSON messages. */
function connectRelay() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/relay`);
    const messages = [];
    const waiters = [];
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      messages.push(msg);
      waiters.splice(0).forEach((w) => w());
    });
    ws.addEventListener('error', reject);
    ws.addEventListener('open', () => {
      const waitFor = (predicate, timeoutMs = 3000) => new Promise((res2, rej2) => {
        const check = () => {
          const found = messages.find(predicate);
          if (found) return res2(found);
          return false;
        };
        if (check()) return;
        const timer = setTimeout(() => rej2(new Error('timed out waiting for message: ' + JSON.stringify(messages))), timeoutMs);
        const onMsg = () => { if (check()) clearTimeout(timer); else waiters.push(onMsg); };
        waiters.push(onMsg);
      });
      resolve({ ws, messages, waitFor });
    });
  });
}

const send = (ws, obj) => ws.send(JSON.stringify(obj));

test('Conversation Relay flow: setup -> prompt -> text reply', async () => {
  const { ws, waitFor } = await connectRelay();
  send(ws, {
    type: 'setup', sessionId: 'VX123', accountSid: 'AC123', callSid: 'CA123',
    from: '+18005550100', to: '+18005550101', direction: 'inbound',
    callStatus: 'RINGING', customParameters: { app: 'butlerline' },
  });
  send(ws, { type: 'prompt', voicePrompt: 'What is expiring soon?', lang: 'en-US', last: true });
  const reply = await waitFor((m) => m.type === 'text');
  assert.equal(reply.last, true);
  assert.match(reply.token, /coming due this week/);
  ws.close();
});

test('partial prompts (last=false) get no reply; final prompt does', async () => {
  const { ws, messages, waitFor } = await connectRelay();
  send(ws, { type: 'setup', callSid: 'CA124', customParameters: {} });
  send(ws, { type: 'prompt', voicePrompt: 'What is expir', lang: 'en-US', last: false });
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(messages.length, 0);
  send(ws, { type: 'prompt', voicePrompt: 'What is due today?', lang: 'en-US', last: true });
  const reply = await waitFor((m) => m.type === 'text');
  assert.match(reply.token, /Due today|Nothing is due today/);
  ws.close();
});

test('add reminder over the wire, then list shows it', async () => {
  const { ws, waitFor } = await connectRelay();
  send(ws, { type: 'setup', callSid: 'CA125', customParameters: {} });
  send(ws, { type: 'prompt', voicePrompt: 'Remind me about the visa appointment in 5 days', lang: 'en-US', last: true });
  const reply = await waitFor((m) => m.type === 'text' && /Noted/.test(m.token));
  assert.match(reply.token, /visa appointment/);
  const items = await (await fetch(`${base}/api/reminders`)).json();
  assert.ok(items.some((i) => i.title.includes('visa appointment')));
  ws.close();
});

test('dtmf digit 1 lists deadlines; digit 9 ends session', async () => {
  const { ws, waitFor } = await connectRelay();
  send(ws, { type: 'setup', callSid: 'CA126', customParameters: {} });
  send(ws, { type: 'dtmf', digit: '1' });
  const list = await waitFor((m) => m.type === 'text');
  assert.match(list.token, /coming due/);
  send(ws, { type: 'dtmf', digit: '9' });
  const end = await waitFor((m) => m.type === 'end');
  assert.equal(JSON.parse(end.handoffData).reason, 'caller-finished');
  ws.close();
});

test('interrupt + error messages do not break the session', async () => {
  const { ws, waitFor } = await connectRelay();
  send(ws, { type: 'setup', callSid: 'CA127', customParameters: {} });
  send(ws, { type: 'interrupt', utteranceUntilInterrupt: 'Here is what is', durationUntilInterruptMs: 460 });
  send(ws, { type: 'error', description: 'simulated relay error' });
  send(ws, { type: 'prompt', voicePrompt: 'help', lang: 'en-US', last: true });
  const reply = await waitFor((m) => m.type === 'text');
  assert.match(reply.token, /At your service/);
  ws.close();
});

test('saying goodbye sends text then end', async () => {
  const { ws, messages, waitFor } = await connectRelay();
  send(ws, { type: 'setup', callSid: 'CA128', customParameters: {} });
  send(ws, { type: 'prompt', voicePrompt: 'Goodbye', lang: 'en-US', last: true });
  await waitFor((m) => m.type === 'end');
  assert.equal(messages[0].type, 'text');
  assert.match(messages[0].token, /Goodbye/);
  assert.equal(messages[1].type, 'end');
  ws.close();
});
