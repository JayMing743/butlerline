# ButlerLine

**A butler-style voice hotline that keeps track of your deadlines — by phone.**

Call the number and ButlerLine answers like a courteous butler. Ask *"What is
expiring soon?"* and it reads out your free trials, coupons, game claims and
other deadlines that are coming due. Say *"Remind me about the streaming trial
tomorrow"* and it writes it in the book. It can also take notes, read today's
agenda, mark things done, and works with the keypad (DTMF) if you would rather
press buttons than talk.

Built for the **Twilio Voice AI Hackathon** (Track 1: The Voice AI Agent) on
**Twilio Conversation Relay**.

## Why a phone call?

Deadlines are exactly the kind of thing people forget while an app badge sits
unopened. A hotline needs no install, no login and no screen — it works from
any phone, hands-free, in about fifteen seconds. ButlerLine is aimed at the
small print of modern life: free trials that quietly convert to paid plans,
coupons that expire, free-game claims that vanish at midnight, renewals and
appointments.

## What it can do on a call

| Say this | ButlerLine does |
| --- | --- |
| "What is expiring soon?" | Reads everything due in the next 7 days, soonest first |
| "What is due today?" | Today's deadlines plus your latest note |
| "Remind me about the gym trial tomorrow" | Adds a reminder (understands today / tomorrow / in N days / next week / weekdays / "January 5" / ISO dates; asks a follow-up if the date is missing) |
| "Note that the passport is in the blue folder" | Takes a note |
| "Mark the coffee shop coupon done" | Completes a reminder by keyword |
| "Help" / press `0` | Explains the options |
| Press `1` / `2` / `3` / `9` | Upcoming deadlines / today / add a reminder / hang up politely |
| "Goodbye" | Ends the call gracefully |

Chinese keywords are also recognised for the main intents (到期、提醒我、记一下、今天、再见).

## Architecture

```
Caller ──PSTN──▶ Twilio number
                   │  POST /twiml            (this server)
                   ▼
              TwiML: <Connect><ConversationRelay url="wss://…/relay" …/>
                   │
                   ▼
        Conversation Relay (Twilio)  ── speech-to-text / text-to-speech,
                   │                    turn-taking, barge-in detection
                   │  WebSocket, JSON messages
                   ▼
        ButlerLine server (this repo, Node.js, zero dependencies)
          ├─ src/server.js   HTTP endpoints + Relay message routing
          ├─ src/butler.js   dialogue state machine + rule engine
          ├─ src/store.js    in-memory reminder store (seeded demo data)
          ├─ src/llm.js      optional LLM fallback (off by default)
          ├─ src/twiml.js    TwiML builder
          └─ src/ws.js       minimal RFC 6455 WebSocket server
```

### Conversation Relay protocol used

Verified against Twilio's official documentation on 2026-12-18
([WebSocket messages](https://www.twilio.com/docs/voice/conversationrelay/websocket-messages),
[`<ConversationRelay>` TwiML](https://www.twilio.com/docs/voice/twiml/connect/conversationrelay)):

- **TwiML:** `<ConversationRelay>` inside `<Connect>`; `url` must be `wss://`.
  We set `welcomeGreeting`, `language`, `dtmfDetection="true"`,
  `interruptible="any"`, `hints`, and one `<Parameter name="app" …/>` child
  (delivered in `setup.customParameters`).
- **Incoming:** `setup` (`sessionId`, `callSid`, `from`, `to`,
  `customParameters`, …), `prompt` (`voicePrompt`, `lang`, `last`),
  `dtmf` (`digit`), `interrupt` (`utteranceUntilInterrupt`,
  `durationUntilInterruptMs`), `error` (`description`), `info`.
  Partial transcripts (`last: false`) are ignored until the final prompt.
- **Outgoing:** `text` (`token`, `last`, `interruptible`, `preemptible`) to
  speak, and `end` (`handoffData` as a JSON string) to hand the call back.

**To verify on a real Twilio account before relying on it in production**
(not yet exercised against live Twilio traffic):

- `X-Twilio-Signature` validation for the WebSocket handshake — implemented
  (HMAC-SHA1 over URL + sorted params) and enforced only when
  `TWILIO_AUTH_TOKEN` is set; the exact signed URL must match
  `PUBLIC_BASE_URL`, so confirm with a real call and adjust if needed.
- Conversation Relay onboarding: the account must complete Twilio's
  onboarding and accept the Predictive and Generative AI/ML Features
  Addendum before calls will connect.
- Voice/language pairing if you change `BUTLER_LANGUAGE` away from `en-US`.

## Run locally (zero cost, no API key)

Requires Node.js 18+. There are **no dependencies to install**.

```bash
npm test        # 22 automated tests, incl. simulated Conversation Relay flows
npm start       # listens on PORT (default 8080)
curl localhost:8080/health
curl -X POST localhost:8080/twiml
```

The rule engine handles the entire demo on its own — no LLM key, no Twilio
account needed to develop and test. The store is seeded with demo deadlines
relative to server start, so *"what is expiring?"* works on the first call.

### Optional LLM fallback

For utterances the rules don't understand, an OpenAI-compatible LLM can reply
instead. It is **off by default** and never required:

```bash
LLM_ENABLED=true LLM_API_KEY=… LLM_MODEL=gpt-4o-mini npm start
```

See `.env.example` for all settings. No key is hard-coded anywhere.

## Connect it to a real Twilio number

> Not done yet for this submission draft — these are the steps once an
> account and number exist. Nothing in this repo registers accounts or buys
> numbers.

1. Deploy this server somewhere with a public HTTPS URL (any Node host, or a
   tunnel such as ngrok for testing). Set `PUBLIC_BASE_URL=https://your-host`.
2. In the Twilio Console, complete Conversation Relay onboarding for the
   account (accept the AI/ML addendum).
3. Buy or use a Twilio phone number and set its **Voice webhook** to
   `POST https://your-host/twiml`.
4. Optionally set `TWILIO_AUTH_TOKEN` on the server to enforce signature
   validation.
5. Call the number. ButlerLine should greet you and answer questions.

## Costs

- **This code:** $0. No dependencies, no required API keys; the rule engine
  is the whole brain by default.
- **Twilio usage (only once a real number is connected):** per-minute Voice
  + Conversation Relay charges and the monthly number rental apply at
  Twilio's published rates. A hackathon trial account may cover initial
  testing; check current pricing and trial terms before registering.
- **Optional LLM:** only if you enable it; then your provider's per-token
  pricing applies. Replies are capped at 120 tokens.

## Known limitations / next steps

- Reminders live in memory and reset on restart; per-caller persistence
  (keyed by the `from` number in `setup`) is the first production step.
- Date maths uses server-local time; spoken dates use `BUTLER_TIMEZONE`.
- Outbound reminder calls ("your trial expires tomorrow") are designed for
  but not implemented — inbound only for now.

## License

MIT — see [LICENSE](LICENSE).
