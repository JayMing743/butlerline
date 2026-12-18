# ButlerLine — demo video script (under 3 minutes, target ≈ 2:30)

Rules reminder: public YouTube video, under 3 minutes, show a live call
working in the first 10–15 seconds. Record the phone on speaker next to the
screen showing the server log / `/api/reminders` page. Restart the server
right before recording so the seeded demo deadlines are fresh.

---

**[0:00–0:15] Cold open — the live call (no intro slides)**

*Dial the ButlerLine number on speaker. It answers immediately.*

> **ButlerLine:** "Good day, this is ButlerLine, your butler for deadlines.
> Ask me what is expiring soon, or say, remind me about the free trial tomorrow…"
>
> **Caller:** "What is expiring soon?"
>
> **ButlerLine:** "Here is what is coming due this week. 1. Coffee shop
> coupon, due today… 2. Free game claim on the game store, due tomorrow…"

**[0:15–0:35] The problem (voice-over, keep the call screen visible)**

> "Free trials that turn into paid plans. Coupons that expire. Free games
> that vanish at midnight. ButlerLine is a hotline you call — no app, no
> login, no screen — and a butler keeps the book for you."

**[0:35–1:10] Add a reminder by voice, with a follow-up question**

> **Caller:** "Remind me about the gym membership trial."
>
> **ButlerLine:** "I have gym membership trial. When is it due?"
>
> **Caller:** "In three days."
>
> **ButlerLine:** "Noted. I will remind you about gym membership trial, due
> in 3 days…"
>
> **Caller:** "Note that the passport is in the blue folder."
>
> **ButlerLine:** "Noted: the passport is in the blue folder. I have it in the book."

*Cut to the browser: refresh `/api/reminders` — the new item is there.*

**[1:10–1:40] Keypad + barge-in**

> **Caller:** *(presses 2)* 
>
> **ButlerLine:** "Due today: 1. Coffee shop coupon… Your latest note: the
> passport is in the blue folder."
>
> **Caller:** *(interrupts mid-list)* "Mark the coffee shop coupon done."
>
> **ButlerLine:** "Marked done: coffee shop coupon. Well handled."

**[1:40–2:10] How it works (screen: README architecture diagram / code)**

> "Twilio Conversation Relay does the speech recognition, text-to-speech and
> turn-taking, and streams JSON — setup, prompt, dtmf, interrupt — to our
> WebSocket server. The brain is a dialogue state machine and rule engine in
> Node.js with zero dependencies, so it runs with no API key and never
> hallucinates a deadline. An LLM fallback is optional and off by default.
> Twenty-two automated tests simulate the full Relay message flow."

*Show `npm test` passing, briefly.*

**[2:10–2:30] Close**

> **Caller:** "That is all, goodbye."
>
> **ButlerLine:** "Very good. ButlerLine is always here when you need me. Goodbye."
>
> **Voice-over:** "ButlerLine — call your butler, and nothing expires
> unnoticed. Thank you."

---

## Recording checklist

- [ ] Server deployed at a public HTTPS URL, `PUBLIC_BASE_URL` set
- [ ] Twilio number's Voice webhook → `POST https://<host>/twiml`
- [ ] Restart server just before recording (fresh seed dates)
- [ ] Phone on speaker, quiet room, test call first
- [ ] Total runtime < 3:00; live call audible within first 15 seconds
- [ ] Upload public on YouTube; paste link into Devpost submission
