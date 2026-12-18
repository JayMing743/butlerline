'use strict';
/**
 * Optional LLM fallback. Disabled unless LLM_ENABLED=true AND LLM_API_KEY is
 * set in the environment. No key is ever hard-coded. Works with any
 * OpenAI-compatible /chat/completions endpoint.
 */

const SYSTEM_PROMPT =
  'You are ButlerLine, a courteous butler speaking on a phone call. ' +
  'Reply in one or two short spoken sentences, plain text only, no markdown, no lists. ' +
  'You help with deadline reminders, free trials, coupons and game claims. ' +
  'If asked to add, list or complete a reminder, tell the caller to phrase it as ' +
  '"remind me about X tomorrow" or "what is expiring", because a deterministic ' +
  'engine handles those actions. Never invent deadlines.';

class LlmFallback {
  constructor(env = process.env) {
    this.enabled = env.LLM_ENABLED === 'true' && Boolean(env.LLM_API_KEY);
    this.baseUrl = (env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    this.apiKey = env.LLM_API_KEY || '';
    this.model = env.LLM_MODEL || 'gpt-4o-mini';
    this.timeoutMs = 8000;
  }

  async reply(history) {
    if (!this.enabled) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...history.slice(-8)],
          max_tokens: 120,
          temperature: 0.4,
        }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      return text || null;
    } finally {
      clearTimeout(timer);
    }
  }
}

module.exports = { LlmFallback, SYSTEM_PROMPT };
