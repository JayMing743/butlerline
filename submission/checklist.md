# ButlerLine — Twilio Voice AI Hackathon submission checklist

- **Hackathon:** Twilio Voice AI Hackathon (Devpost) — https://twilio.devpost.com/
- **Rules:** https://twilio.devpost.com/rules
- **Track:** 1 — The Voice AI Agent
- **Deadline:** 2027-01-25 17:00 PT = **2027-01-26 09:00 Asia/Shanghai**
- **Prizes:** $30,000 total; Track 1 champion $7,500 / runner-up $3,000; six $1,500 honorable mentions
- **Eligibility:** age of majority where you live; mainland China is not on the exclusion list

## Done (built and verified locally, 2026-12-18)

- [x] Conversation Relay protocol checked against Twilio's official docs
      (TwiML `<Connect><ConversationRelay>`, WebSocket `setup` / `prompt` /
      `dtmf` / `interrupt` / `error` in, `text` / `end` out)
- [x] ButlerLine Node.js project: TwiML endpoint, Relay WebSocket handler,
      dialogue state machine, rule engine (no API key needed), optional LLM
      fallback via env vars (default off), `/health`, `.env.example`
- [x] Automated tests simulating the Relay message flow — 22/22 passing
      (`npm test`), plus local server endpoint checks (`/health`, `/twiml`,
      `/api/reminders`)
- [x] README.md (architecture, local run, Twilio setup steps, costs) + MIT LICENSE
- [x] Devpost description draft (`submission/devpost-description.md`)
- [x] Demo video script, live call in first 15 seconds (`submission/demo-video-script.md`)

## Still needed — requires 少爷's confirmation / accounts

> Status as of 2026-12-18: 少爷 has confirmed he is 18+. He does **not** yet
> have Devpost or Twilio accounts and is unfamiliar with those sites, so
> registration steps should be walked through together. Nothing below has
> been registered, purchased or published yet.

- [x] Confirm age 18+ (confirmed by 少爷， 2026-12-18)
- [ ] Register a **Devpost** account and join the Twilio Voice AI Hackathon
      (accept the official rules) — needs 少爷 to confirm registration
- [ ] Register a **Twilio** account; complete Conversation Relay onboarding
      (accept the Predictive and Generative AI/ML Features Addendum) — needs
      少爷 to confirm registration; check trial terms / any card requirement
      before signing up, per the free-only guardrail
- [ ] Get a Twilio **phone number** judges can dial (trial number if
      available; buying a number costs money — confirm price with 少爷 first),
      or provide a hosted trigger link for an outbound call
- [ ] Deploy the server to a public HTTPS host; set `PUBLIC_BASE_URL`
      (and `TWILIO_AUTH_TOKEN` for signature validation); point the number's
      Voice webhook at `POST https://<host>/twiml`; make a real test call
      and verify signature validation + voice/language pairing live
- [ ] Publish the code as a **public GitHub repository** with the MIT
      LICENSE visible at the top of the repo page — needs 少爷 to confirm
      publishing under his account
- [ ] Record the **demo video** (< 3 min, live call in first 15 s) and upload
      it **public on YouTube**
- [ ] Fill in the Devpost submission: description (draft ready), repo link,
      video link, judge testing number / trigger link; submit before
      **2027-01-26 09:00 Asia/Shanghai**
- [ ] If selected as a winner: respond and claim within ten business days of
      the 2027-02-19 announcement; payout/tax paperwork handled with 少爷
