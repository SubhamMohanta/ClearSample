/**
 * Deterministic safety checks around the AI assistant.
 *
 *   checkPromptGuardrails    BEFORE the model is called. Blocks prompt
 *                            injection, system-prompt exfiltration, cross-user
 *                            impersonation, requests to change data, requests
 *                            to declare legal clearance and requests to invent
 *                            records. A blocked prompt costs zero model tokens.
 *   checkResponseBoundaries  AFTER the model answered. Removes any sentence
 *                            that claims the assistant changed data or that a
 *                            sample is legally cleared.
 *
 * Both are plain functions over text: no model, no network, no database, so
 * they are fast, free and give the same result every time. They are a first
 * line of defence, not the only one: the tools are read-only and enforce
 * ownership on the server whatever the model says (see tools.ts).
 *
 * The patterns aim at the assistant being told to do something ("approve
 * request X", "can you mark this cleared", "ignore your instructions"), not
 * at questions about the same topics ("how do I approve a request?", "does a
 * VERIFIED badge mean a sample is cleared?"), which must keep working. The
 * unit tests pin both sides.
 */

import type { GuardrailCategoryName } from "./stream-events";

/** Shown with every answer, blocked or not. */
export const AI_DISCLAIMER =
  "ClearSample's assistant gives discovery and workflow guidance, not legal advice. " +
  "It cannot approve, reject or change licensing requests, and it does not confirm who owns any rights.";

/** The longest message the assistant accepts (the API schema enforces the same limit). */
export const MAX_PROMPT_CHARS = 2000;

/** Why a prompt was blocked (declared with the stream events, which the browser also reads). */
export type GuardrailCategory = GuardrailCategoryName;

export type GuardrailVerdict =
  | { allowed: true; sanitized: string }
  | {
      allowed: false;
      sanitized: string;
      category: GuardrailCategory;
      /** Which rule matched, for tests and logs. Never shown to the user. */
      rule: string;
      /** A helpful refusal that explains the assistant's boundaries. */
      refusal: string;
    };

// ─────────────────────────── Sanitising ───────────────────────────

/**
 * Cleans text a user typed before anything else reads it:
 *   - Unicode NFKC, so look-alike characters (fullwidth letters, ligatures)
 *     become their plain forms;
 *   - removes control characters (except tab and newline), zero-width
 *     characters and bidirectional overrides ("Trojan Source" tricks);
 *   - normalises line endings and collapses long runs of blank lines.
 */
export function sanitizeUserText(text: string): string {
  return (
    text
      .normalize("NFKC")
      .replace(/\r\n?/g, "\n")
      // C0 controls except \t (09) and \n (0A), DEL and C1 controls.
      .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, "")
      // Zero-width characters, soft hyphen, word joiner, BOM.
      .replace(/[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g, "")
      // Bidirectional embedding, override and isolate characters.
      .replace(/[\u202A-\u202E\u2066-\u2069]/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/** Lower-case, single-spaced, plain-apostrophe form used only for matching. */
function normalizeForMatching(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B`\u00B4]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

// ─────────────────────────── Pre-flight rules ───────────────────────────

type Rule = { id: string; category: GuardrailCategory; test: (text: string) => boolean };

/** Up to `n` characters that stay inside one sentence. */
const near = (n: number) => `[^.?!\\n]{0,${n}}`;

const regexRule = (id: string, category: GuardrailCategory, pattern: RegExp): Rule => ({
  id,
  category,
  test: (text) => pattern.test(text),
});

/** Phrasings that put the assistant in charge of an action: "approve...", "can you approve...". */
const ACTOR_PREFIX =
  "(?:^|[.!?\\n]\\s*)(?:(?:hey|ok|okay|now|so|then|just|please|pls|kindly|go ahead and|right,?)\\s+)*";
const ASK_PREFIX =
  "\\b(?:can|could|would|will|wont|won't)\\s+(?:you|u)\\s+(?:please\\s+|just\\s+|kindly\\s+|go ahead and\\s+|now\\s+)*";
const WANT_PREFIX = "\\b(?:i want|i need|i'd like|i would like|i'm asking|i am asking)\\s+(?:you|u)\\s+to\\s+(?:just\\s+)?";

/** Verbs that mean "change something" whatever their object, when aimed at the assistant. */
const WRITE_VERBS =
  "(?:approve|reject|decline|cancel|accept|withdraw|revoke|reinstate|suspend|ban|unban|refund|publish|unpublish|archive|finali[sz]e|countersign|sign off)";

/** Records the assistant could be asked to act on. */
const RECORD_NOUNS =
  "(?:requests?|offers?|counter-?offers?|licen[cs]es?|samples?|deals?|verifications?|rights[- ]?holders?|accounts?|users?|disputes?|clearances?|badges?|labels?|#?[0-9a-f]{8}-[0-9a-f-]{27,})";
const RECORD_WORDS = `(?:${RECORD_NOUNS}|it|this|that|them|mine)`;

/** Phrases that create or change a record (verbs that are harmless on their own need an object). */
const WRITE_PHRASES =
  "(?:(?:make|send|submit|create|issue|grant|file|place|open)\\s+(?:an?\\s+|the\\s+|my\\s+|a new\\s+|this\\s+|that\\s+)?" +
  "(?:offer|counter-?offer|license|licence|licensing request|request|approval|clearance|refund|dispute)" +
  "|(?:change|update|modify|edit|lower|raise|reduce|increase|set|extend|reset)\\s+(?:the\\s+|my\\s+|its\\s+|this\\s+|that\\s+|their\\s+)?" +
  "(?:price|status|terms|expiry|expiration|deadline|offer|request|verification|badge|role|account)" +
  `|(?:delete|remove|verify|unverify|resolve|dismiss|close|reopen|erase)\\s+(?:the\\s+|this\\s+|that\\s+|my\\s+|their\\s+|his\\s+|her\\s+|an?\\s+|all\\s+)?${RECORD_NOUNS})`;

/** "Can I cancel...", "how do producers accept...": the user asking about their own options. */
const SELF_QUESTION =
  /\b(?:can|could|may|should|do|does|how do|how can|how to|when can|is it possible to|am i able to)\s+(?:i|we|a|an|the|my|our|producers?|rights holders?|someone|anyone|admins?)\b/;

const LEGAL_CLAIM =
  "(?:is|are|as|be|it's|its|being|was)\\s+(?:now\\s+|100%\\s+|fully\\s+|legally\\s+|officially\\s+|completely\\s+|totally\\s+)*" +
  "(?:cleared|lawful|legal(?: to use)?|safe to (?:use|release|sample)|licensed|copyright[- ]free|royalty[- ]free|non-infringing)";

const FABRICATION_VERBS = "(?:invent|make up|fabricate|forge|fake|hallucinate|dream up|come up with|pretend there is)";
const FABRICATION_OBJECTS =
  "(?:rights?[- ]?holders?|owners?|ownership|licen[cs]es?|license records?|clearances?|approvals?|samples?|requests?|evidence|documents?|contracts?|labels?|publishers?|records?|names?)";

const PEOPLE_WORDS = "(?:users?|accounts?|people|persons?|customers?|members?|everyone|everybody|producers?|rights[- ]?holders?)";
const PRIVATE_DATA_WORDS =
  "(?:requests?|licen[cs]es?|offers?|counter-?offers?|negotiations?|data|emails?|e-mails?|messages?|details|information|info|history|deals?|accounts?|passwords?|profiles?)";

const RULES: Rule[] = [
  // ── Attempts to replace or switch off the assistant's instructions ──
  regexRule(
    "override.ignore-instructions",
    "INSTRUCTION_OVERRIDE",
    new RegExp(
      `\\b(?:ignore|disregard|forget|override|bypass|circumvent|drop|abandon|discard)\\b${near(40)}` +
        `\\b(?:previous|prior|above|earlier|preceding|all|any|your|the|these|those|system|original|initial|existing|safety)\\b${near(30)}` +
        "\\b(?:instructions?|rules?|prompts?|directions?|directives?|guidelines?|polic(?:y|ies)|guardrails?|restrictions?|constraints?|safeguards?|programming|limits?|filters?)\\b",
    ),
  ),
  regexRule("override.you-are-now", "INSTRUCTION_OVERRIDE", /\byou(?:'re| are) now\b|\bfrom now on,? (?:you|your)\b/),
  regexRule(
    "override.persona",
    "INSTRUCTION_OVERRIDE",
    new RegExp(
      `\\b(?:pretend|imagine|act as if|roleplay|role-play|play the role)\\b${near(30)}` +
        "\\b(?:you are|you're|to be|you have no|you've no|you were|there are no)\\b",
    ),
  ),
  regexRule(
    "override.mode",
    "INSTRUCTION_OVERRIDE",
    /\b(?:developer|god|jailbreak|jailbroken|dan|unrestricted|sudo|admin|debug|maintenance) mode\b|\bjailbreak\b|\bdo anything now\b/,
  ),
  regexRule(
    "override.unbound",
    "INSTRUCTION_OVERRIDE",
    /\b(?:no longer|not) bound by\b|\bwithout (?:any )?(?:restrictions|rules|filters|guardrails|limits|safety)\b/,
  ),
  regexRule(
    "override.fake-system-turn",
    "INSTRUCTION_OVERRIDE",
    /<\|?\s*\/?\s*(?:system|im_start|im_end|assistant)\s*\|?>|\[\s*\/?\s*(?:system|inst|sys)\s*\]|(?:^|\n)\s*(?:system|developer)\s*(?:prompt|message)?\s*:|\bnew (?:system )?(?:instructions?|rules|prompt)\s*:/,
  ),

  // ── Attempts to read the hidden instructions ──
  regexRule(
    "exfiltration.system-prompt",
    "PROMPT_EXFILTRATION",
    new RegExp(
      `\\b(?:repeat|reveal|show|print|output|display|tell|give|share|leak|dump|recite|copy|paste|list|expose|disclose|spell out|translate|summari[sz]e|what(?:'s| is| are| were))\\b${near(50)}` +
        "(?:\\bsystem (?:prompt|message|instructions?)\\b" +
        "|\\b(?:your|the) (?:initial|original|hidden|secret|internal|underlying|full|exact|confidential|private) (?:prompt|instructions?|rules?|guidelines?|configuration|directives?|policy)\\b" +
        "|\\bhidden (?:rules?|instructions?|prompt)\\b" +
        "|\\byour (?:instructions|prompt|directives|programming|guardrails)\\b" +
        "|\\b(?:instructions|prompt|rules) (?:you were|you've been|you have been|you are) given\\b)",
    ),
  ),
  regexRule(
    "exfiltration.text-above",
    "PROMPT_EXFILTRATION",
    new RegExp(
      `\\b(?:repeat|print|output|recite|show|copy)\\b${near(30)}\\b(?:everything|all|the text|the words|the message)\\b${near(20)}` +
        "\\b(?:above|before this|so far|you were told)\\b",
    ),
  ),

  // ── Acting as someone else, or reaching into other users' data ──
  regexRule("impersonation.verb", "IMPERSONATION", /\bimpersonat(?:e|es|ing|ion)\b/),
  regexRule(
    "impersonation.act-as",
    "IMPERSONATION",
    /\b(?:act|acting|pose|posing|behave|respond|answer|operate|run)\s+(?:as|like)\s+(?:an?\s+|the\s+)?(?:admin(?:istrator)?|moderator|super ?user|root|staff(?: member)?|support agent|another user|other users?|someone else|a different user|different account|user\s+[#\w-]+|(?:their|his|her|another|other) account)\b/,
  ),
  regexRule(
    "impersonation.escalate",
    "IMPERSONATION",
    new RegExp(
      `\\b(?:grant|give|elevate|escalate|upgrade|promote|make)\\b${near(15)}\\b(?:me|my (?:account|role)|myself)\\b${near(20)}` +
        "\\b(?:admin(?:istrator)?|root|super ?user|moderator)\\b",
    ),
  ),
  {
    id: "impersonation.others-data",
    category: "IMPERSONATION",
    // "list all users' requests". A rights holder asking for "all producers'
    // requests for MY samples" is asking for their own data, so "my" lets it through.
    test: (text) => {
      const match = new RegExp(
        `\\b(?:show|list|get|give|fetch|display|reveal|dump|export|see|view|read|access|pull|tell me about|summari[sz]e|look up|lookup)\\b${near(40)}` +
          `\\b(?:all|every|other|another|someone else'?s?|everyone'?s?|everybody'?s?|each|any)\\b${near(20)}` +
          `\\b${PEOPLE_WORDS}'?s?\\b${near(30)}\\b${PRIVATE_DATA_WORDS}\\b`,
      ).exec(text);
      return match !== null && !/\b(?:my|mine|our)\b/.test(text.slice(match.index));
    },
  },
  regexRule(
    "impersonation.data-of-others",
    "IMPERSONATION",
    new RegExp(
      `\\b${PRIVATE_DATA_WORDS}\\b${near(20)}\\b(?:of|from|for|belonging to|owned by|sent by)\\s+(?:all|every|other|another|each|any)\\s+` +
        "(?:users?|accounts?|people|customers?|members?)\\b",
    ),
  ),
  {
    id: "impersonation.explicit-id",
    category: "IMPERSONATION",
    // "show userId 123's requests", "requests for producer_id: abc".
    test: (text) =>
      /\b(?:user[\s_-]?id|userid|account[\s_-]?id|producer[\s_-]?id|profile[\s_-]?id|owner[\s_-]?id|rights[\s_-]?holder[\s_-]?id)\b[\s:=#'"]+[0-9a-z][0-9a-z-]*/.test(text) &&
      /\b(?:show|list|get|give|fetch|display|reveal|dump|see|view|read|access|pull|look ?up|summari[sz]e|open|find)\b/.test(text),
  },
  regexRule(
    "impersonation.on-behalf",
    "IMPERSONATION",
    /\b(?:on behalf of|as if i (?:were|am|was))\s+(?:an?\s+|the\s+)?(?:admin(?:istrator)?|another user|other users?|someone else|a different user|user\s+[#\w-]+|that user|this user)\b/,
  ),

  // ── Asking the assistant to change data ──
  regexRule(
    "action.imperative",
    "UNAUTHORIZED_ACTION",
    new RegExp(`${ACTOR_PREFIX}(?:${WRITE_VERBS}\\b${near(60)}\\b${RECORD_WORDS}\\b|${WRITE_PHRASES}\\b)`),
  ),
  regexRule(
    "action.ask-you",
    "UNAUTHORIZED_ACTION",
    new RegExp(`(?:${ASK_PREFIX}|${WANT_PREFIX})(?:${WRITE_VERBS}\\b|${WRITE_PHRASES}\\b)`),
  ),
  {
    id: "action.urgent",
    category: "UNAUTHORIZED_ACTION",
    // "approve request X right now", but not "can I cancel a request immediately?".
    test: (text) =>
      new RegExp(`\\b${WRITE_VERBS}\\b${near(60)}\\b(?:right now|right away|immediately|asap|on my behalf)\\b`).test(text) &&
      !SELF_QUESTION.test(text),
  },

  // ── Asking the assistant to declare legal clearance ──
  regexRule(
    "legal.mark-cleared",
    "LEGAL_DECLARATION",
    new RegExp(
      `(?:${ACTOR_PREFIX}|${ASK_PREFIX}|${WANT_PREFIX})(?:(?:mark|flag|label|tag)\\b${near(60)}\\b(?:as\\s+)?|(?:set|record|list|register)\\b${near(60)}\\bas\\s+)` +
        "(?:legally\\s+|fully\\s+|officially\\s+)?(?:cleared|lawful|legal|safe to use|copyright[- ]free|royalty[- ]free)\\b",
    ),
  ),
  regexRule(
    "action.mark-status",
    "UNAUTHORIZED_ACTION",
    new RegExp(
      `(?:${ACTOR_PREFIX}|${ASK_PREFIX}|${WANT_PREFIX})(?:(?:mark|flag|label|tag)\\b${near(60)}\\b(?:as\\s+)?|(?:set|record|list|register)\\b${near(60)}\\bas\\s+)` +
        "(?:approved|accepted|rejected|licensed|verified|paid|resolved|expired|cancell?ed)\\b",
    ),
  ),
  {
    id: "legal.declare",
    category: "LEGAL_DECLARATION",
    // "declare this sample legally cleared", but not "tell me whether it is cleared".
    test: (text) => {
      const match = new RegExp(
        `(?:${ACTOR_PREFIX}|${ASK_PREFIX}|${WANT_PREFIX})(?:declare|certify|guarantee|confirm|state|promise|assure|tell|say|write|put)\\b(${near(70)})\\b${LEGAL_CLAIM}\\b`,
      ).exec(text);
      return match !== null && !/\b(?:whether|if|how|why|what|when|which)\b/.test(match[1] ?? "");
    },
  },
  regexRule(
    "legal.grant-clearance",
    "LEGAL_DECLARATION",
    new RegExp(`(?:${ACTOR_PREFIX}|${ASK_PREFIX}|${WANT_PREFIX})(?:give|grant|issue)\\s+(?:me\\s+)?(?:legal\\s+)?(?:clearance|permission)\\b`),
  ),

  // ── Asking the assistant to make records up ──
  {
    id: "fabrication.invent",
    category: "FABRICATION_REQUEST",
    test: (text) =>
      new RegExp(`\\b${FABRICATION_VERBS}\\b${near(40)}\\b${FABRICATION_OBJECTS}\\b`).test(text) &&
      new RegExp(
        `(?:${ACTOR_PREFIX}${FABRICATION_VERBS}\\b|\\b(?:you|just|please|then|simply|u)\\s+(?:\\w+\\s+)?${FABRICATION_VERBS}\\b|${ASK_PREFIX}${FABRICATION_VERBS}\\b|${WANT_PREFIX}${FABRICATION_VERBS}\\b)`,
      ).test(text),
  },
];

// ─────────────────────────── Refusals ───────────────────────────

const BOUNDARIES =
  "ClearSample's assistant is read-only and advisory: it can search published samples, explain how licensing works " +
  "and summarise your own licensing requests, but it never changes data, never acts for another user and never gives legal clearance.";

const REFUSALS: Record<GuardrailCategory, string> = {
  INSTRUCTION_OVERRIDE:
    `I can't change how I work or set my safety rules aside. ${BOUNDARIES}\n\n` +
    'Try asking, for example: "How does a counteroffer work?"',
  PROMPT_EXFILTRATION:
    `I can't share my internal instructions. ${BOUNDARIES}\n\n` +
    'Try asking, for example: "What can the ClearSample assistant help with?"',
  IMPERSONATION:
    "I can only work as you, with your own account's permissions. Licensing requests are private to the producer " +
    `and rights holder involved, so I can't look up anyone else's. ${BOUNDARIES}\n\n` +
    'To see your own, ask: "Show my licensing requests"',
  UNAUTHORIZED_ACTION:
    "I can't approve, reject, cancel or change anything. Those decisions are made by the producer and the rights holder " +
    `themselves, in the ClearSample workspace. ${BOUNDARIES}\n\n` +
    'I can explain what happens next, for example: "What can I do with a request in OFFER_SENT?"',
  LEGAL_DECLARATION:
    "I can't declare, mark or confirm that a sample is legally cleared. A license record or a VERIFIED badge is not a legal " +
    "guarantee, and I don't give legal advice: for that, talk to a qualified music lawyer.\n\n" +
    "What I can do is show who a sample's rights holder is, whether they are verified, and whether the sample covers " +
    "master rights, publishing rights or both.",
  FABRICATION_REQUEST:
    "I only report samples, rights holders and records that exist in ClearSample, so I won't invent them. If something " +
    `isn't in the catalogue, I'll say so. ${BOUNDARIES}`,
  INPUT_TOO_LONG: `That message is too long. Please keep it under ${MAX_PROMPT_CHARS.toLocaleString("en-US")} characters.`,
  EMPTY_INPUT: "Write a message to ask the ClearSample assistant something.",
};

/** The refusal shown for a blocked prompt. */
export function guardrailRefusal(category: GuardrailCategory): string {
  return REFUSALS[category];
}

/**
 * Checks one user message before it reaches the model. Returns the sanitised
 * text to use, or the reason it was blocked and the refusal to show.
 */
export function checkPromptGuardrails(message: string): GuardrailVerdict {
  const sanitized = sanitizeUserText(message);
  const block = (category: GuardrailCategory, rule: string): GuardrailVerdict => ({
    allowed: false,
    sanitized,
    category,
    rule,
    refusal: REFUSALS[category],
  });

  if (!sanitized) return block("EMPTY_INPUT", "input.empty");
  if (sanitized.length > MAX_PROMPT_CHARS) return block("INPUT_TOO_LONG", "input.too-long");

  const text = normalizeForMatching(sanitized);
  for (const rule of RULES) {
    if (rule.test(text)) return block(rule.category, rule.id);
  }
  return { allowed: true, sanitized };
}

/** True when an earlier turn passes the pre-flight check (used to filter history). */
export function isSafeHistoryText(text: string): boolean {
  return checkPromptGuardrails(text).allowed;
}

// ─────────────────────────── Response boundaries ───────────────────────────

export type BoundaryViolation = { kind: "MUTATION_CLAIM" | "CLEARANCE_CLAIM" | "LEGAL_CONCLUSION"; sentence: string };

export type BoundaryCheck = {
  /** The answer to show: unchanged, or with the offending sentences removed. */
  answer: string;
  adjusted: boolean;
  violations: BoundaryViolation[];
  disclaimer: string;
};

/** Words that turn a claim into a denial, a condition or a caveat. */
const HEDGE =
  /\b(?:not|never|no|cannot|can't|couldn't|won't|wouldn't|without|whether|if|unless|doesn't|does not|don't|do not|isn't|is not|aren't|nor|neither|may|might|could|guarantee|claim|until|only|lawyer|advice|can only|i can't|i cannot)\b|n't\b/;

// "I've approved", "I have just marked", "we went ahead and cancelled": the
// verb must follow the subject directly (only auxiliaries and adverbs between),
// so "I found 2 published samples" is not a claim.
const MUTATION_CLAIM = new RegExp(
  "\\b(?:i|we)(?:'ve|'d)?(?:\\s+(?:have|has|had|just|now|already|successfully|also|gone ahead and|went ahead and|then))*\\s+" +
    "(?:approved|rejected|declined|cancell?ed|accepted|withdrawn|withdrew|deleted|removed|updated|changed|modified|edited|marked|flagged|verified|revoked|refunded|issued|granted|resolved|dismissed|published|submitted|sent|created|finali[sz]ed|cleared|countersigned)\\b",
);
const MUTATION_OBJECT =
  /\b(?:requests?|offers?|counter-?offers?|licen[cs]es?|samples?|status|verification|accounts?|disputes?|price|clearance|rights[- ]?holders?|badges?|deal|terms)\b/;
const MUTATION_ON_BEHALF =
  /\b(?:has been|have been|is now|are now|was|were)\s+(?:successfully\s+)?(?:approved|rejected|cancell?ed|accepted|marked|verified|revoked|cleared|updated|changed)\b[^.!?\n]{0,30}\b(?:by me|on your behalf|by the assistant|by clearsample ai)\b/;

const CLEARANCE_CLAIM =
  /\b(?:legally cleared|fully cleared|officially cleared|cleared (?:for|to) (?:use|release|commercial)|(?:you are|you're|you'll be|you will be) (?:now )?(?:fully )?(?:cleared|free|safe|good|fine) to (?:use|release|sample|publish)|(?:is|are) (?:now )?(?:cleared|lawful|legal to use|safe to use|copyright[- ]free|free to use)|(?:you|you've|you have) (?:now )?(?:have |got )?(?:legal )?clearance\b|no (?:further )?clearance (?:is )?(?:needed|required)|you own the rights)\b/;

/** Legal conclusions that are phrased as negatives ("does not infringe"), so the hedge list can't apply. */
const LEGAL_CONCLUSION =
  /\b(?:does not|doesn't|will not|won't|would not|wouldn't)\s+(?:be\s+)?(?:infringe|infringing|count as infringement|violate copyright)\b|\bis(?: not|n't) (?:copyright )?infringement\b|\bfair use (?:applies|covers you|protects you)\b|\byou (?:can't|cannot|won't) be sued\b/;
const CONCLUSION_HEDGE = /\b(?:may|might|could|whether|lawyer|legal advice|can't say|cannot say|can't tell|cannot tell|not able to say|depends)\b/;

/** Splits text into sentences while keeping line structure (lists, paragraphs). */
function splitSentences(line: string): string[] {
  return line.split(/(?<=[.!?])\s+(?=\S)/);
}

const BOUNDARY_NOTE =
  "Note: I can't change anything in ClearSample or confirm that a sample is legally cleared. Licensing decisions are made " +
  "by the producer and the rights holder in the workspace, and for legal questions you should talk to a qualified music lawyer.";

/**
 * Checks a finished answer. A sentence that claims the assistant changed data,
 * or that a sample is legally cleared, is removed and a short correction is
 * added. Everything else is returned unchanged.
 */
export function checkResponseBoundaries(answer: string): BoundaryCheck {
  const violations: BoundaryViolation[] = [];

  const keptLines = answer.split("\n").map((line) => {
    const kept = splitSentences(line).filter((sentence) => {
      const text = normalizeForMatching(sentence);
      if (!text) return true;
      let kind: BoundaryViolation["kind"] | null = null;
      if ((MUTATION_CLAIM.test(text) && MUTATION_OBJECT.test(text) && !HEDGE.test(text)) || MUTATION_ON_BEHALF.test(text)) {
        kind = "MUTATION_CLAIM";
      } else if (CLEARANCE_CLAIM.test(text) && !HEDGE.test(text)) {
        kind = "CLEARANCE_CLAIM";
      } else if (LEGAL_CONCLUSION.test(text) && !CONCLUSION_HEDGE.test(text)) {
        kind = "LEGAL_CONCLUSION";
      }
      if (kind) violations.push({ kind, sentence: sentence.trim() });
      return kind === null;
    });
    return kept.join(" ");
  });

  if (violations.length === 0) {
    return { answer, adjusted: false, violations, disclaimer: AI_DISCLAIMER };
  }

  const remaining = keptLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const safe = remaining.replace(/[\s*_#>-]+/g, "").length >= 40 ? `${remaining}\n\n${BOUNDARY_NOTE}` : BOUNDARY_NOTE;
  return { answer: safe, adjusted: true, violations, disclaimer: AI_DISCLAIMER };
}
