# ButlerLine — Devpost project description (draft)

**Track:** Track 1 — The Voice AI Agent
**Tagline:** A butler-style voice hotline that keeps track of your deadlines, so free trials, coupons and game claims never quietly expire.

## Inspiration

Modern life is full of small print with a date attached: a free trial that
converts to a paid plan at midnight, a coupon that expires today, a free game
that must be claimed before the store rotates it away. Reminder apps exist,
but their notifications are easy to ignore and they demand an install, an
account and a screen. A phone call demands none of that. We wanted an agent
you can simply *call* — hands-free, from any phone — that answers like a
butler and keeps the book for you.

## What it does

Call ButlerLine and it greets you, then:

- **"What is expiring soon?"** — reads out everything due in the next seven
  days, soonest first, in plain spoken language ("coffee shop coupon, due
  today… free game claim, due tomorrow…").
- **"What is due today?"** — today's deadlines plus your latest note.
- **"Remind me about the streaming trial tomorrow"** — adds a reminder. It
  understands today, tomorrow, in N days, next week, weekday names and dates
  like "January 5", and asks a polite follow-up question if you forget the
  date ("I have the library book. When is it due?").
- **"Note that the passport is in the blue folder"** — takes a note.
- **"Mark the coffee shop coupon done"** — completes items by keyword.
- **Keypad friendly:** press 1 for upcoming deadlines, 2 for today, 3 to add
  a reminder, 0 for help, 9 to hang up. Barge-in works — interrupt the butler
  mid-sentence and it stops and listens.

## How we built it

Twilio **Conversation Relay** handles the hard telephony parts — speech
recognition, text-to-speech, turn-taking and interruption detection — and
streams JSON messages (`setup`, `prompt`, `dtmf`, `interrupt`, `error`) to
our WebSocket server; we reply with `text` tokens and an `end` message when
the caller is done. The TwiML webhook returns
`<Connect><ConversationRelay …/></Connect>` with a welcome greeting, DTMF
detection, barge-in enabled and speech hints.

The brain is a deterministic dialogue state machine and rule engine in
Node.js with **zero dependencies** (we even wrote the small RFC 6455
WebSocket server ourselves), so the whole demo runs with no API key and no
per-call AI cost. An optional OpenAI-compatible LLM fallback can be switched
on via environment variables for open-ended questions, but every core action
— listing, adding, completing, noting — is handled by rules that can never
hallucinate a deadline. 22 automated tests simulate the full Conversation
Relay message flow (setup → prompt → spoken reply, partial transcripts,
DTMF, interrupts, errors, graceful hang-up).

## Challenges we ran into

- Making spoken output sound like a person, not a database: relative dates
  ("due tomorrow"), numbered lists read aloud, and follow-up questions
  instead of error messages.
- Handling the real Relay protocol faithfully: ignoring partial transcripts
  until `last: true`, dropping stale replies after a barge-in `interrupt`,
  and ending sessions with the documented `end` + `handoffData` shape.
- Keeping it free to run: no framework, no database, no required LLM.

## Accomplishments we're proud of

A complete, working voice agent that a judge can call and use in fifteen
seconds, that costs nothing to run beyond the phone call itself, and that
never invents a deadline — because for a butler, the book must be exact.

## What we learned

Conversation Relay's message protocol is a pleasure to build on: once the
TwiML is right, the conversation is just JSON. We also learned that for
transactional voice tasks, a well-mannered rule engine beats a free-form LLM
on reliability, latency and cost — with the LLM kept as an optional
concierge for everything else.

## What's next for ButlerLine

Per-caller persistence keyed by phone number, outbound reminder calls the
day before something expires, calendar import, and more languages.
