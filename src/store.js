'use strict';
/**
 * In-memory reminder store. Deliberately tiny: the hackathon demo must run
 * with zero setup and zero cost. Swap this module for a database later —
 * the butler only uses the small interface below.
 */

let nextId = 1;

function daysFromNow(days, now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 0, 0);
  return d;
}

class ReminderStore {
  constructor({ seed = true, now = new Date() } = {}) {
    this.reminders = [];
    this.notes = [];
    if (seed) {
      // Demo data so a judge can ask "what is expiring?" on the first call
      // and hear a real answer. Dates are relative to server start.
      this.add({ title: 'coffee shop coupon', kind: 'coupon', due: daysFromNow(0, now) });
      this.add({ title: 'free game claim on the game store', kind: 'game', due: daysFromNow(1, now) });
      this.add({ title: 'streaming service free trial', kind: 'trial', due: daysFromNow(3, now) });
      this.add({ title: 'cloud storage free tier renewal check', kind: 'trial', due: daysFromNow(6, now) });
    }
  }

  add({ title, kind = 'deadline', due }) {
    const item = { id: nextId++, title: String(title).trim(), kind, due: new Date(due), done: false };
    this.reminders.push(item);
    this.reminders.sort((a, b) => a.due - b.due);
    return item;
  }

  list({ includeDone = false } = {}) {
    return this.reminders.filter((r) => includeDone || !r.done);
  }

  dueWithin(days, now = new Date()) {
    const limit = daysFromNow(days, now);
    return this.list().filter((r) => r.due <= limit);
  }

  dueToday(now = new Date()) {
    return this.dueWithin(0, now);
  }

  completeByKeyword(keyword) {
    const kw = String(keyword).toLowerCase();
    const item = this.list().find((r) => r.title.toLowerCase().includes(kw));
    if (item) item.done = true;
    return item || null;
  }

  addNote(text) {
    const note = { id: nextId++, text: String(text).trim(), at: new Date() };
    this.notes.push(note);
    return note;
  }

  listNotes() {
    return [...this.notes];
  }
}

module.exports = { ReminderStore, daysFromNow };
