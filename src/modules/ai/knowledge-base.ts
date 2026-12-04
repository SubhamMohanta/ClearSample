/**
 * ClearSample help documents for the AI assistant.
 *
 * These are the only "GUIDE" sources the assistant may cite. Every statement
 * here mirrors a rule enforced in code (state-machine.ts, licensing.service.ts,
 * verification.service.ts, samples.service.ts), so the assistant is grounded
 * in how the product really behaves. When a rule changes, change it here too
 * and run `npm run ai:index`.
 *
 * This file is pure data and pure functions: no database, no network.
 */

export type GuideDocument = {
  /** Stable id, stored as the chunk's sourceId. Never rename without re-indexing. */
  slug: string;
  title: string;
  content: string;
};

export const GUIDE_DOCUMENTS: readonly GuideDocument[] = [
  {
    slug: "licensing-workflow",
    title: "How a licensing request moves through ClearSample",
    content: `A licensing request is how a producer asks a rights holder for permission to use a published sample. Every request has exactly one status, and it can only change along the allowed paths below. Each change is recorded in the audit log with who made it.

PENDING: the producer has sent the request with an intended usage, a project description, a requested license type (non-exclusive or exclusive) and a proposed price. Only the rights holder can move it forward by starting a review (UNDER_REVIEW) or rejecting it (REJECTED). The producer can cancel it (CANCELLED).

UNDER_REVIEW: the rights holder is looking at the request. From here the rights holder can approve the producer's proposed price as it stands (APPROVED), answer with different terms by sending an offer (OFFER_SENT), or reject it (REJECTED). The producer can still cancel.

OFFER_SENT: the rights holder made an offer with a price and written terms. The producer can accept that offer (APPROVED) or answer with a counteroffer (COUNTER_OFFERED). The rights holder can still reject, and the producer can still cancel.

COUNTER_OFFERED: the producer made a counteroffer. Only the rights holder can accept it (APPROVED), send a new offer (OFFER_SENT) or reject the request. A producer can never approve terms they wrote themselves: whoever wrote the open offer cannot accept it.

Final states: APPROVED, REJECTED, CANCELLED and EXPIRED are terminal. Nothing can follow them.

EXPIRED: an open request that nobody answers expires automatically 30 days after it was sent, and every new offer or counteroffer gives the other side a fresh 30 days. Silence is never consent: an unanswered request is not permission to use the sample.

Only one offer is open at a time. A new offer supersedes the previous one, and the full negotiation history is kept.`,
  },
  {
    slug: "approval-and-licenses",
    title: "Approval, license records and who can decide",
    content: `Only the two participants of a request can change it: the producer who sent it and the rights holder who owns the sample. Admins can read every request but take no part in a negotiation.

A request can only be approved when the rights holder is verified. This also applies when a producer accepts a rights holder's offer: an offer is only as good as the party who made it.

When a request is approved, ClearSample issues a license record. The agreed price, the license type and the terms are copied into the license at that moment, so later edits to the sample cannot change what was agreed. If the approval accepted an offer, the license uses that offer's price and terms; if the rights holder approved straight from review, it uses the producer's proposed price and the sample's licensing conditions.

An admin can revoke a license when resolving a dispute. A revoked license is no longer active.

Approving, rejecting, cancelling, making offers and accepting offers are always actions a person takes in the ClearSample workspace. The AI assistant cannot take any of these actions on anyone's behalf.`,
  },
  {
    slug: "master-vs-publishing-rights",
    title: "Master recording rights versus publishing rights",
    content: `A piece of recorded music usually carries two separate sets of rights.

Master rights cover the recording itself: the specific audio file, as performed and produced. They usually belong to whoever paid for or made the recording, such as an artist, a producer or a record label.

Publishing rights (also called composition rights) cover the underlying song: the melody, the lyrics and the musical work, independent of any particular recording. They usually belong to the songwriters and their music publishers.

These rights can belong to different people. Clearing a sample normally needs permission for both the master and the publishing side of whatever you use.

Every ClearSample sample states which rights its rights holder claims to control: MASTER only, PUBLISHING only, or MASTER_AND_PUBLISHING. If a sample lists only one kind, a license from that rights holder covers only that kind, and the other rights may still need to be cleared with someone else. ClearSample shows this split on every sample so it is never hidden.`,
  },
  {
    slug: "rights-holder-verification",
    title: "Verified and unverified rights holders",
    content: `Anyone can register as a rights holder, so a rights holder's account on its own only shows a claim of ownership, not proof.

To become verified, a rights holder submits a written description of their ownership evidence. An admin, who is a person and not an automated system, reviews it and either approves or rejects it, with review notes. The badge changes only through that human decision, and the decision is recorded with the admin who made it.

Badges:
- VERIFIED: an admin reviewed the ownership evidence and approved it.
- PENDING: evidence was submitted and is waiting for review.
- UNVERIFIED: no evidence has been approved yet. The ownership claim has not been checked.
- REJECTED: the last evidence was rejected. The rights holder can submit new evidence.

Only verified rights holders can publish samples or approve licensing requests. Verification means an admin reviewed the evidence; it is not a legal guarantee that the rights holder owns the rights. ClearSample always shows the verification status next to a rights holder's samples, and an unverified claim is never presented as verified.`,
  },
  {
    slug: "assistant-policy",
    title: "What the ClearSample assistant can and cannot do",
    content: `The ClearSample assistant helps with discovery and workflow guidance. It can search published samples, explain how licensing works, list the signed-in user's own licensing requests, and summarise the terms of a request the user takes part in.

It does not provide legal advice. It cannot say that a sample is legally cleared, that a use is lawful, or who legally owns a recording or composition. For those questions, talk to a qualified music lawyer.

It cannot take actions. It never approves, rejects, cancels or changes a licensing request, makes or accepts offers, verifies rights holders or changes any data. Those decisions are always made by people in the ClearSample workspace.

It only reports rights holders and samples that exist in ClearSample's records and never invents them. An approved request or license record in ClearSample is not, by itself, proof of ownership or a legally sufficient agreement.

Guests can search published samples and read these guides. Licensing requests are private: only the people involved in a request, and admins, can see it.`,
  },
  {
    slug: "disputes",
    title: "Disputes about a licensing request",
    content: `If something goes wrong with a licensing request, either of its two participants can raise a dispute with a written reason. A dispute is reviewed by an admin, who can mark it under review, resolve it or dismiss it, with resolution notes. When resolving, an admin can revoke the license that the request produced. Like verification, the outcome of a dispute is always a human decision recorded with the admin who made it.`,
  },
];

export type TextChunk = { index: number; content: string };

/**
 * Splits text into chunks of at most `maxChars` characters for embedding.
 *
 * Paragraphs are kept whole when they fit; a paragraph that is too long is
 * split on sentence boundaries, and a single over-long sentence on word
 * boundaries. Each chunk after the first starts with the last `overlap`
 * characters of the previous one (cut at a word boundary), so a fact that
 * spans a boundary can still be retrieved. The output is deterministic.
 */
export function chunkText(
  text: string,
  options: { maxChars?: number; overlap?: number } = {},
): TextChunk[] {
  const maxChars = options.maxChars ?? 1200;
  const overlap = Math.min(options.overlap ?? 150, Math.floor(maxChars / 3));
  if (maxChars < 50) throw new Error("maxChars must be at least 50.");

  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  // Break the text into pieces that each fit within maxChars.
  const pieces: string[] = [];
  for (const paragraph of normalized.split(/\n\s*\n/)) {
    const clean = paragraph.trim();
    if (!clean) continue;
    if (clean.length <= maxChars) {
      pieces.push(clean);
      continue;
    }
    for (const sentence of clean.split(/(?<=[.!?])\s+/)) {
      if (sentence.length <= maxChars) {
        pieces.push(sentence);
        continue;
      }
      let current = "";
      for (const word of sentence.split(/\s+/)) {
        if (current && current.length + 1 + word.length > maxChars) {
          pieces.push(current);
          current = "";
        }
        current = current ? `${current} ${word}` : word.slice(0, maxChars);
      }
      if (current) pieces.push(current);
    }
  }

  // Pack pieces into chunks, carrying a small overlap between chunks.
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    const candidate = current ? `${current}\n\n${piece}` : piece;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    const tail = overlapTail(current, overlap);
    current = tail && tail.length + 2 + piece.length <= maxChars ? `${tail}\n\n${piece}` : piece;
  }
  if (current) chunks.push(current);

  return chunks.map((content, index) => ({ index, content }));
}

/** The last `size` characters of `text`, starting at a word boundary. */
function overlapTail(text: string, size: number): string {
  if (size <= 0 || !text) return "";
  if (text.length <= size) return text;
  const slice = text.slice(-size);
  const firstSpace = slice.search(/\s/);
  return firstSpace === -1 ? "" : slice.slice(firstSpace).trim();
}

// ─────────────────────────── Keyword relevance ───────────────────────────

const KEYWORD_STOP_WORDS = new Set([
  "the", "and", "for", "are", "can", "does", "how", "what", "when", "which", "who", "why", "with", "that", "this",
  "from", "into", "your", "you", "its", "has", "have", "was", "were", "will", "would", "should", "could", "about",
  "there", "their", "they", "them", "than", "then", "also", "only", "any", "all", "not", "but", "our", "out", "get",
]);

/** Lower-case word stems: short words as they are, longer ones cut to 6 letters ("approved" ~ "approval"). */
function keywordTerms(text: string): Set<string> {
  const terms = new Set<string>();
  for (const word of text.toLowerCase().match(/[a-z0-9_]{3,}/g) ?? []) {
    if (!KEYWORD_STOP_WORDS.has(word)) terms.add(word.length > 6 ? word.slice(0, 6) : word);
  }
  return terms;
}

let guideTermIdf: Map<string, number> | undefined;

/** Inverse document frequency of every term over the guide chunks: rare words weigh more. */
function getGuideTermIdf(): Map<string, number> {
  if (guideTermIdf) return guideTermIdf;
  const documents = GUIDE_DOCUMENTS.flatMap((guide) =>
    chunkText(guide.content).map((chunk) => keywordTerms(`${guide.title} ${chunk.content}`)),
  );
  const frequency = new Map<string, number>();
  for (const terms of documents) for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  guideTermIdf = new Map(
    [...frequency].map(([term, count]) => [term, Math.log(1 + documents.length / count)]),
  );
  return guideTermIdf;
}

/**
 * How much of the question's distinctive vocabulary a passage contains, from
 * 0 to 1, weighted by how rare each word is across the guides. Used next to
 * vector similarity (hybrid retrieval), so a passage that shares the rare,
 * specific words of a question ("silence", "PENDING") outranks one that only
 * shares common ones ("licensing request").
 */
export function keywordRelevance(question: string, passage: string): number {
  const idf = getGuideTermIdf();
  const passageTerms = keywordTerms(passage);
  let matched = 0;
  let possible = 0;
  for (const term of keywordTerms(question)) {
    const weight = idf.get(term);
    if (weight === undefined) continue; // Not in any guide: no evidence either way.
    possible += weight;
    if (passageTerms.has(term)) matched += weight;
  }
  return possible === 0 ? 0 : matched / possible;
}

/** Keyword fallback over the guides, used when the vector index is empty. */
export function searchGuidesByKeyword(
  query: string,
  limit: number,
): { guide: GuideDocument; chunk: TextChunk; score: number }[] {
  const words = new Set((query.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []));
  if (words.size === 0) return [];
  const results: { guide: GuideDocument; chunk: TextChunk; score: number }[] = [];
  for (const guide of GUIDE_DOCUMENTS) {
    for (const chunk of chunkText(guide.content)) {
      const haystack = `${guide.title} ${chunk.content}`.toLowerCase();
      let score = 0;
      for (const word of words) if (haystack.includes(word)) score += 1;
      if (score > 0) results.push({ guide, chunk, score: score / words.size });
    }
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}
