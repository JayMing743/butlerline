'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Butler, parseDatePhrase } = require('../src/butler');
const { ReminderStore } = require('../src/store');
const { buildTwiml } = require('../src/twiml');
const { LlmFallback } = require('../src/llm');

function makeButler() {
  const store = new ReminderStore({ seed: true });
  return { store, butler: new Butler({ store }) };
}

test('parseDatePhrase handles spoken dates', () => {
  const now = new Date('2026-12-18T10:00:00');
  assert.equal(parseDatePhrase('tomorrow', now).due.getDate(), 19);
  assert.equal(parseDatePhrase('in 3 days', now).due.getDate(), 21);
  assert.equal(parseDatePhrase('on January 5', now).due.getMonth(), 0);
  assert.equal(parseDatePhrase('on January 5', now).due.getFullYear(), 2027);
  assert.equal(parseDatePhrase('whenever', now), null);
});

test('lists expiring items from seed data', async () => {
  const { butler } = makeButler();
  const { reply } = await butler.handleUtterance('What is expiring soon?');
  assert.match(reply, /coming due this week/);
  assert.match(reply, /coupon/);
  assert.match(reply, /free game claim/);
});

test('adds a reminder with a date in one utterance', async () => {
  const { store, butler } = makeButler();
  const before = store.list().length;
  const { reply } = await butler.handleUtterance('Remind me about the gym membership trial tomorrow');
  assert.match(reply, /Noted/);
  assert.match(reply, /gym membership trial/);
  assert.equal(store.list().length, before + 1);
  assert.equal(store.list().find((r) => r.title.includes('gym')).kind, 'trial');
});

test('multi-turn: asks for the date, then completes', async () => {
  const { store, butler } = makeButler();
  const first = await butler.handleUtterance('Remind me about the library book');
  assert.match(first.reply, /When is it due/);
  const second = await butler.handleUtterance('in 2 days');
  assert.match(second.reply, /Noted/);
  assert.ok(store.list().some((r) => r.title === 'library book'));
});

test('multi-turn: cancel while awaiting date adds nothing', async () => {
  const { store, butler } = makeButler();
  const before = store.list().length;
  await butler.handleUtterance('Remind me about the dentist');
  const { reply } = await butler.handleUtterance('cancel');
  assert.match(reply, /Cancelled/);
  assert.equal(store.list().length, before);
});

test('takes a note and reads it back in today summary', async () => {
  const { butler } = makeButler();
  const noted = await butler.handleUtterance('Note that the passport is in the blue folder');
  assert.match(noted.reply, /Noted/);
  const today = await butler.handleUtterance('What is due today?');
  assert.match(today.reply, /blue folder/);
});

test('marks an item done by keyword', async () => {
  const { store, butler } = makeButler();
  const { reply } = await butler.handleUtterance('Mark the coffee shop coupon done');
  assert.match(reply, /Marked done/);
  assert.equal(store.list().some((r) => r.title.includes('coffee')), false);
});

test('goodbye ends the session', async () => {
  const { butler } = makeButler();
  const { end } = await butler.handleUtterance('That is all, goodbye');
  assert.equal(end, true);
});

test('unknown utterance falls back gracefully without an LLM', async () => {
  const { butler } = makeButler();
  const { reply } = await butler.handleUtterance('Tell me about quantum chromodynamics');
  assert.match(reply, /outside my current duties/);
});

test('DTMF menu: 1 lists, 2 today, 3 starts add flow, 9 ends', async () => {
  const { butler } = makeButler();
  assert.match(butler.handleDigit('1').reply, /coming due/);
  assert.match(butler.handleDigit('2').reply, /Due today|Nothing is due today/);
  assert.match(butler.handleDigit('3').reply, /What should I remind you about/);
  const added = await butler.handleUtterance('the museum ticket in 4 days');
  assert.match(added.reply, /Noted/);
  assert.equal(butler.handleDigit('9').end, true);
});

test('interrupt is recorded and stays silent', () => {
  const { butler } = makeButler();
  assert.equal(butler.handleInterrupt('Here is what is coming'), null);
  assert.equal(butler.interruptedUtterance, 'Here is what is coming');
});

test('TwiML contains ConversationRelay with wss url and parameters', () => {
  const xml = buildTwiml({ wsUrl: 'wss://example.com/relay', language: 'en-US' });
  assert.match(xml, /<Connect>/);
  assert.match(xml, /<ConversationRelay url="wss:\/\/example\.com\/relay"/);
  assert.match(xml, /welcomeGreeting=/);
  assert.match(xml, /dtmfDetection="true"/);
  assert.match(xml, /<Parameter name="app" value="butlerline"\/>/);
});

test('LLM fallback is disabled by default and without a key', () => {
  assert.equal(new LlmFallback({}).enabled, false);
  assert.equal(new LlmFallback({ LLM_ENABLED: 'true' }).enabled, false);
  assert.equal(new LlmFallback({ LLM_ENABLED: 'true', LLM_API_KEY: 'x' }).enabled, true);
});
