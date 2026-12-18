'use strict';
/**
 * ButlerLine server.
 *
 * Endpoints:
 *   GET  /health     -> { ok: true, ... } for uptime checks
 *   GET  /           -> tiny status page / instructions for judges
 *   POST /twiml      -> TwiML webhook Twilio calls when the number rings
 *                       (also accepts GET for quick manual checks)
 *   WS   /relay      -> Conversation Relay WebSocket (setup/prompt/dtmf/
 *                       interrupt/error in, text/end out)
 *   GET  /api/reminders -> JSON view of the demo reminder list
 *
 * Conversation Relay message protocol (verified against Twilio docs,
 * 2026-12-18 — https://www.twilio.com/docs/voice/conversationrelay/websocket-messages):
 *   In : {type:"setup", sessionId, callSid, from, to, customParameters, ...}
 *        {type:"prompt", voicePrompt, lang, last}
 *        {type:"dtmf", digit}
 *        {type:"interrupt", utteranceUntilInterrupt, durationUntilInterruptMs}
 *        {type:"error", description}
 *        {type:"info", name, value}            (only if subscribed via events)
 *   Out: {type:"text", token, last, interruptible, preemptible}
 *        {type:"end", handoffData}             (handoffData is a JSON string)
 */
const http = require('node:http');
const crypto = require('node:crypto');
const { handleUpgrade } = require('./ws');
const { buildTwiml } = require('./twiml');
const { ReminderStore } = require('./store');
const { Butler } = require('./butler');
const { LlmFallback } = require('./llm');

function publicBaseUrl(req, env) {
  if (env.PUBLIC_BASE_URL) return env.PUBLIC_BASE_URL.replace(/\/$/, '');
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${proto}://${req.headers.host}`;
}

/**
 * Validate Twilio's X-Twilio-Signature (HMAC-SHA1 over URL + sorted POST
 * params, base64). Only enforced when TWILIO_AUTH_TOKEN is configured.
 * NOTE: verify against a real Twilio request before production use — the
 * exact URL Twilio signs must match PUBLIC_BASE_URL + path.
 */
function validTwilioSignature({ authToken, signature, url, params = {} }) {
  if (!authToken) return true;
  if (!signature) return false;
  let data = url;
  for (const key of Object.keys(params).sort()) data += key + params[key];
  const expected = crypto.createHmac('sha1', authToken).update(data).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(''));
  });
}

function createServer({ env = process.env, store = new ReminderStore(), llm = new LlmFallback(env) } = {}) {
  const language = env.BUTLER_LANGUAGE || 'en-US';
  const timezone = env.BUTLER_TIMEZONE || 'Asia/Shanghai';

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, app: 'butlerline', llmEnabled: llm.enabled, reminders: store.list().length }));
      }
      if (url.pathname === '/api/reminders') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(store.list({ includeDone: true }).map((r) => ({
          id: r.id, title: r.title, kind: r.kind, due: r.due.toISOString(), done: r.done,
        })), null, 2));
      }
      if (url.pathname === '/twiml') {
        const body = req.method === 'POST' ? await readBody(req) : '';
        const params = Object.fromEntries(new URLSearchParams(body));
        const base = publicBaseUrl(req, env);
        const ok = validTwilioSignature({
          authToken: env.TWILIO_AUTH_TOKEN,
          signature: req.headers['x-twilio-signature'],
          url: `${base}/twiml`,
          params,
        });
        if (!ok) {
          res.writeHead(403, { 'Content-Type': 'text/plain' });
          return res.end('Invalid Twilio signature');
        }
        const wsUrl = `${base.replace(/^http/, 'ws')}/relay`;
        res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' });
        return res.end(buildTwiml({ wsUrl, language }));
      }
      if (url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><title>ButlerLine</title>
<h1>ButlerLine</h1>
<p>A butler-style voice hotline on Twilio Conversation Relay. Call the number and ask
&ldquo;what is expiring soon?&rdquo;, or say &ldquo;remind me about the free trial tomorrow&rdquo;.</p>
<p>Health: <a href="/health">/health</a> &middot; Reminders: <a href="/api/reminders">/api/reminders</a></p>`);
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      return res.end('Internal error');
    }
  });

  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/relay') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }
    // Twilio signs the WebSocket handshake too; enforce only when configured.
    const base = publicBaseUrl(req, env);
    const ok = validTwilioSignature({
      authToken: env.TWILIO_AUTH_TOKEN,
      signature: req.headers['x-twilio-signature'],
      url: `${base}/relay`,
      params: {},
    });
    if (!ok) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    const ws = handleUpgrade(req, socket);
    if (!ws) return;
    handleRelayConnection(ws, { store, llm, timezone });
  });

  return server;
}

/** One phone call: Conversation Relay messages in, spoken text out. */
function handleRelayConnection(ws, { store, llm, timezone }) {
  const butler = new Butler({ store, llm, timezone });
  let generation = 0; // bumped on interrupt so stale replies are dropped

  const speak = (text, gen) => {
    if (gen !== undefined && gen !== generation) return;
    ws.send(JSON.stringify({ type: 'text', token: text, last: true, interruptible: true, preemptible: false }));
  };
  const endSession = (reason) => {
    ws.send(JSON.stringify({ type: 'end', handoffData: JSON.stringify({ reason }) }));
    ws.close();
  };

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return; // ignore malformed frames; Twilio only sends JSON
    }
    switch (msg.type) {
      case 'setup':
        // callSid / from / customParameters are available here if needed.
        butler.callSid = msg.callSid || null;
        butler.caller = msg.from || null;
        break;
      case 'prompt': {
        if (msg.last === false) break; // partial transcript; wait for final
        const gen = generation;
        const { reply, end } = await butler.handleUtterance(msg.voicePrompt || '');
        speak(reply, gen);
        if (end) endSession('caller-finished');
        break;
      }
      case 'dtmf': {
        const { reply, end } = butler.handleDigit(String(msg.digit || ''));
        speak(reply);
        if (end) endSession('caller-finished');
        break;
      }
      case 'interrupt':
        generation += 1;
        butler.handleInterrupt(msg.utteranceUntilInterrupt);
        break;
      case 'error':
        console.error('[butlerline] Conversation Relay error:', msg.description || msg);
        break;
      case 'info':
        break; // config-updated notices etc.; nothing to do
      default:
        break;
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  createServer().listen(port, () => {
    console.log(`ButlerLine listening on http://localhost:${port} (health: /health, twiml: /twiml, relay: ws /relay)`);
  });
}

module.exports = { createServer, handleRelayConnection, validTwilioSignature };
