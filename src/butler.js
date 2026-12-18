'use strict';
/**
 * ButlerLine conversation engine.
 *
 * A deterministic rule engine + dialogue state machine, so the full demo
 * works with no API key and zero cost. An optional LLM (see llm.js) is only
 * consulted for utterances the rules do not understand, and only when
 * explicitly enabled via environment variables.
 *
 * The engine is transport-agnostic: server.js feeds it Conversation Relay
 * messages and speaks back whatever `reply` text it returns.
 */

const MONTHS = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};
const WEEKDAYS = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

function endOfDay(d) {
  const x = new Date(d);
  x.setHours(23, 59, 0, 0);
  return x;
}

/** Parse a spoken date phrase. Returns { due, matched } or null. */
function parseDatePhrase(text, now = new Date()) {
  const t = ` ${text.toLowerCase()} `;
  let m;
  if (/\btoday\b|今天/.test(t)) return { due: endOfDay(now), matched: 'today' };
  if (/\btomorrow\b|明天/.test(t)) {
    const d = new Date(now); d.setDate(d.getDate() + 1);
    return { due: endOfDay(d), matched: 'tomorrow' };
  }
  if ((m = t.match(/\bin (\d{1,3}) days?\b|(\d{1,3})天后/))) {
    const n = Number(m[1] || m[2]);
    const d = new Date(now); d.setDate(d.getDate() + n);
    return { due: endOfDay(d), matched: m[0].trim() };
  }
  if ((m = t.match(/\bnext week\b|下周/))) {
    const d = new Date(now); d.setDate(d.getDate() + 7);
    return { due: endOfDay(d), matched: m[0].trim() };
  }
  if ((m = t.match(/\b(?:on\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/))) {
    const d = new Date(now.getFullYear(), MONTHS[m[1]], Number(m[2]));
    if (endOfDay(d) < endOfDay(now)) d.setFullYear(d.getFullYear() + 1);
    return { due: endOfDay(d), matched: m[0].trim() };
  }
  if ((m = t.match(/\b(?:on\s+)?(\d{4})-(\d{1,2})-(\d{1,2})\b/))) {
    return { due: endOfDay(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))), matched: m[0].trim() };
  }
  if ((m = t.match(/\b(?:on\s+|next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/))) {
    const d = new Date(now);
    let delta = (WEEKDAYS[m[1]] - d.getDay() + 7) % 7;
    if (delta === 0) delta = 7;
    d.setDate(d.getDate() + delta);
    return { due: endOfDay(d), matched: m[0].trim() };
  }
  return null;
}

function cleanTitle(raw) {
  return raw
    .replace(/\b(please|for me|thanks|thank you)\b/gi, '')
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function guessKind(title) {
  const t = title.toLowerCase();
  if (/trial|subscription|renew/.test(t)) return 'trial';
  if (/coupon|voucher|discount/.test(t)) return 'coupon';
  if (/game|claim|epic|steam/.test(t)) return 'game';
  return 'deadline';
}

class Butler {
  constructor({ store, llm = null, timezone = 'Asia/Shanghai', now = () => new Date() } = {}) {
    this.store = store;
    this.llm = llm;
    this.timezone = timezone;
    this.now = now;
    this.state = 'idle'; // idle | awaiting_title | awaiting_date
    this.pending = null; // { title } while collecting an add-reminder request
    this.history = [];
    this.interruptedUtterance = null;
  }

  speakDate(date) {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', timeZone: this.timezone,
    }).format(date);
  }

  relativeDay(date) {
    const start = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
    const diff = Math.round((start(date) - start(this.now())) / 86400000);
    if (diff < 0) return `${-diff} day${diff === -1 ? '' : 's'} overdue`;
    if (diff === 0) return 'today';
    if (diff === 1) return 'tomorrow';
    return `in ${diff} days`;
  }

  describeItem(item) {
    return `${item.title}, due ${this.relativeDay(item.due)}, ${this.speakDate(item.due)}`;
  }

  helpText() {
    return 'At your service. You can ask me what is expiring soon, what is due today, ' +
      'or say, remind me about the free trial tomorrow. You can also ask me to take a note, ' +
      'or mark something done. Press 1 for upcoming deadlines, 2 for today, 3 to add a reminder.';
  }

  listReply(items, emptyText, intro) {
    if (!items.length) return emptyText;
    const shown = items.slice(0, 5);
    const parts = shown.map((item, i) => `${i + 1}. ${this.describeItem(item)}.`);
    const extra = items.length > shown.length ? ` And ${items.length - shown.length} more after that.` : '';
    return `${intro} ${parts.join(' ')}${extra}`;
  }

  /** Handle a DTMF digit. Returns reply text or { reply, end }. */
  handleDigit(digit) {
    switch (digit) {
      case '1':
        return { reply: this.listReply(this.store.dueWithin(7, this.now()),
          'Nothing is due in the next seven days. All clear.',
          'Here is what is coming due this week.') };
      case '2':
        return { reply: this.listReply(this.store.dueToday(this.now()),
          'Nothing is due today. Enjoy the quiet.',
          'Due today:') };
      case '3':
        this.state = 'awaiting_title';
        return { reply: 'Certainly. What should I remind you about, and when is it due?' };
      case '0':
        return { reply: this.helpText() };
      case '9':
        return { reply: 'Very good. ButlerLine is always here when you need me. Goodbye.', end: true };
      default:
        return { reply: 'I beg your pardon, that key is not assigned. Press 0 and I will explain the options.' };
    }
  }

  /** Caller barged in over our speech. Note it and wait for their prompt. */
  handleInterrupt(utteranceUntilInterrupt) {
    this.interruptedUtterance = utteranceUntilInterrupt || null;
    return null; // stay silent; Conversation Relay will send their prompt next
  }

  async handleUtterance(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return { reply: 'I did not catch that. Could you say it once more?' };
    const t = text.toLowerCase();
    this.history.push({ role: 'user', content: text });

    const done = (reply, end = false) => {
      this.history.push({ role: 'assistant', content: reply });
      return { reply, end };
    };

    // Multi-turn: we asked "what and when?" after DTMF 3 or a bare "add".
    if (this.state === 'awaiting_title') {
      this.state = 'idle';
      return done(await this.tryAdd(text, true));
    }
    if (this.state === 'awaiting_date' && this.pending) {
      const parsed = parseDatePhrase(text, this.now());
      if (parsed) {
        const item = this.store.add({ title: this.pending.title, kind: guessKind(this.pending.title), due: parsed.due });
        this.pending = null;
        this.state = 'idle';
        return done(`Noted. I will remind you about ${item.title}, due ${this.relativeDay(item.due)}, ${this.speakDate(item.due)}.`);
      }
      if (/\b(cancel|never mind|forget it)\b|取消|算了/.test(t)) {
        this.pending = null;
        this.state = 'idle';
        return done('Cancelled. Nothing was added.');
      }
      return done('Forgive me, I need a date. You can say today, tomorrow, in three days, or a date like January the fifth.');
    }

    if (/\b(goodbye|bye|hang up|that is all|that's all)\b|再见|挂了/.test(t)) {
      return done('Very good. ButlerLine is always here when you need me. Goodbye.', true);
    }
    if (/\b(help|what can you do|options|menu)\b|你能做什么|帮助/.test(t)) {
      return done(this.helpText());
    }
    if (/\b(today|agenda|to.?do)\b|今天|待办/.test(t) && !/\bremind|add|note\b/.test(t)) {
      const today = this.store.dueToday(this.now());
      const notes = this.store.listNotes();
      let reply = this.listReply(today, 'Nothing is due today.', 'Due today:');
      if (notes.length) reply += ` Your latest note: ${notes[notes.length - 1].text}.`;
      return done(reply);
    }
    if (/\b(what.*(due|expir)|expiring|deadlines?|upcoming|coming due)\b|到期|截止|快过期/.test(t)) {
      return done(this.listReply(this.store.dueWithin(7, this.now()),
        'Nothing is due in the next seven days. All clear.',
        'Here is what is coming due this week.'));
    }
    let m;
    if ((m = text.match(/\b(?:note that|take a note|remember that|write down)\b[:\s]*(.+)/i)) ||
        (m = text.match(/记一下[:：\s]*(.+)/))) {
      const note = this.store.addNote(cleanTitle(m[1]));
      return done(`Noted: ${note.text}. I have it in the book.`);
    }
    if ((m = text.match(/\b(?:mark|complete|finish|done with)\b\s+(.+?)(?:\s+done)?$/i)) ||
        (m = text.match(/(.+?)(?:完成了|搞定了|领完了)/))) {
      const keyword = cleanTitle(m[1]).replace(/^(the|my)\s+/i, '');
      const item = this.store.completeByKeyword(keyword.split(' ').slice(0, 3).join(' ')) ||
                   this.store.completeByKeyword(keyword);
      if (item) return done(`Marked done: ${item.title}. Well handled.`);
      return done(`I could not find anything matching ${keyword} on the list. Ask me what is expiring and I will read it out.`);
    }
    if (/\b(remind me|add (a )?reminder|new reminder|set a reminder)\b|提醒我|加个提醒/.test(t)) {
      return done(await this.tryAdd(text, false));
    }
    if (/\b(thank you|thanks)\b|谢谢/.test(t)) {
      return done('You are most welcome. Anything else I can do for you?');
    }
    if (/^(hi|hello|hey)\b|你好/.test(t)) {
      return done(`Good day. ${this.helpText()}`);
    }

    // Unknown utterance: optional LLM, otherwise a graceful rule fallback.
    if (this.llm && this.llm.enabled) {
      try {
        const reply = await this.llm.reply(this.history);
        if (reply) return done(reply);
      } catch { /* fall through to rules */ }
    }
    return done('Forgive me, that is outside my current duties. ' + this.helpText());
  }

  /** Parse "remind me about X tomorrow" style requests. Returns reply text. */
  async tryAdd(text, bareTitle) {
    const parsed = parseDatePhrase(text, this.now());
    let title = text;
    if (!bareTitle) {
      title = text.replace(/.*?\b(?:remind me(?: about| to)?|add (?:a )?reminder(?: for| about)?|new reminder(?: for| about)?|set a reminder(?: for| about)?)\b/i, '');
      title = title.replace(/提醒我|加个提醒/, '');
    }
    if (parsed) {
      // Strip the date phrase (and glue words around it) out of the title.
      title = title.replace(new RegExp(`\\b(?:on|by|due|before)?\\s*${parsed.matched.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '');
      title = title.replace(parsed.matched, '');
    }
    title = cleanTitle(title.trim().replace(/^(about|to|for)\s+/i, '').replace(/^(the|my)\s+/i, ''));
    if (!title) {
      this.state = 'awaiting_title';
      return 'Certainly. What should I remind you about, and when is it due?';
    }
    if (!parsed) {
      this.pending = { title };
      this.state = 'awaiting_date';
      return `I have ${title}. When is it due? You can say today, tomorrow, or in a few days.`;
    }
    const item = this.store.add({ title, kind: guessKind(title), due: parsed.due });
    return `Noted. I will remind you about ${item.title}, due ${this.relativeDay(item.due)}, ${this.speakDate(item.due)}.`;
  }
}

module.exports = { Butler, parseDatePhrase, guessKind };
