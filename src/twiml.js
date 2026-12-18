'use strict';
/**
 * TwiML for the incoming-call webhook.
 *
 * Protocol verified against Twilio's official docs (checked 2026-12-18):
 *  - <ConversationRelay> sits inside <Connect>; `url` (wss://) is required.
 *  - Attributes used here: welcomeGreeting, language, dtmfDetection,
 *    interruptible ("any" | "speech" | "dtmf" | "none"), hints.
 *  - <Parameter name="..." value="..."/> children arrive in the WebSocket
 *    `setup` message under `customParameters`.
 * Sources:
 *  https://www.twilio.com/docs/voice/twiml/connect/conversationrelay
 *  https://www.twilio.com/docs/voice/conversationrelay/websocket-messages
 */

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const WELCOME_GREETING =
  'Good day, this is ButlerLine, your butler for deadlines. ' +
  'Ask me what is expiring soon, or say, remind me about the free trial tomorrow. ' +
  'Press 0 at any time and I will explain the options.';

function buildTwiml({ wsUrl, language = 'en-US', welcomeGreeting = WELCOME_GREETING }) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    '  <Connect>',
    `    <ConversationRelay url="${escapeXml(wsUrl)}"`,
    `      welcomeGreeting="${escapeXml(welcomeGreeting)}"`,
    `      language="${escapeXml(language)}"`,
    '      dtmfDetection="true"',
    '      interruptible="any"',
    '      hints="reminder,deadline,expiring,free trial,coupon,game claim">',
    '      <Parameter name="app" value="butlerline"/>',
    '    </ConversationRelay>',
    '  </Connect>',
    '</Response>',
    '',
  ].join('\n');
}

module.exports = { buildTwiml, escapeXml, WELCOME_GREETING };
