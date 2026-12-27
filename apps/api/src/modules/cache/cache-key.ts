import { sha256 } from '../../common/crypto.js';
import type { ChatRequest } from '../gateway/chat.types.js';

export interface CachePolicy {
  cacheEnabled: boolean;
  cacheTtl: number;
  cacheThreshold: number;
  cacheEpoch: string;
}

export interface CacheKey {
  scope: string;
  exact: string;
  critical: string;
  question: string;
}

/** Punctuation that matters in code, maths and quotations. Such a question must match exactly. */
const LITERAL = /[\n\r`"{}<>[\]()+*/=\\!^]/;
/** The answer can change within minutes, or the text carries a credential or an address. */
const VOLATILE = /\b(?:today|tonight|tomorrow|yesterday|now|current|currently|latest|live|recent|recently|weather|news)\b|\b(?:password|passcode|pin|otp|secret|token)\s*(?:is\b|[:=])|https?:|@|\[(?:PHONE|AADHAAR|EMAIL|PAN|SECRET)_|आज|अभी|कल/i;

/** Different ways to ask the same thing. Each rule rewrites only the shape of a question, never its subject. */
const PHRASES: [RegExp, string][] = [
  [/’/g, "'"],
  [/^(?:please |kindly )+/i, ''],
  [/^(?:can|could|would) you (?:please )?(?=(?:tell|explain|show|define)\b)/i, ''],
  [/\bcan't\b/gi, 'can not'], [/\bwon't\b/gi, 'will not'], [/n't\b/gi, ' not'],
  [/^(what|who|where|how|when)'s /i, '$1 is '],
  [/^tell me (what|who|where|when) (.+) (is|are)[?.]?$/i, '$1 $3 $2'],
  [/^(?:tell me |show me |explain )(?=how\b)/i, ''],
  [/\bmy money back\b/gi, 'a refund'], [/\bcapital city\b/gi, 'capital'],
  [/^(?:how (?:do|can) (?:i|we)|how to|what are the steps to) /i, 'howto '],
  [/^how (?:do |does )?(.+) works?[?.]?$/i, 'howworks $1'],
  [/^how (long|much) will /i, 'how $1 does '],
  [/^who (?:is|was) the (?:author|writer) of /i, 'who wrote '],
  [/^which city is the capital of /i, 'what is the capital of '],
  [/^(?:which|what) ([\p{L}]+) (is|are) the ([\p{L}]+est)\b/iu, 'what $2 the $3 $1'],
  [/^what does ([^?]+) mean[?.]?$/i, 'what is $1'],
  [/^(?:tell me about|explain|define|what are) /i, 'what is '],
  // Not "tell me a joke": that asks for one, not for what it is.
  [/^tell me (?=the (?!story|joke)|[\p{L}]+'s )/iu, 'what is '],
  [/^which /i, 'what '],
];
const OPENERS = new Set(['howto', 'howworks', 'what', 'who', 'where', 'when', 'why', 'how', 'is', 'are', 'do', 'does', 'did', 'can', 'could', 'will', 'should', 'was', 'were']);
/** They carry no meaning inside a question. As its first word, "is" or "do" asks for yes or no, so it is kept. */
const FILLER = new Set(['a', 'an', 'the', 'is', 'are', 'do', 'does']);
/** These end a noun phrase, so "A of B" is never joined across them. */
const BREAKS = new Set(['of', 'for', 'to', 'from', 'in', 'on', 'at', 'by', 'with', 'without', 'and', 'or', 'not', 'no', 'than', 'before', 'after', 'between', 'my', 'your', 'our', 'i', 'you', 'we', 'full']);
/** Losing the last letter would change the word. */
const NOT_PLURAL = new Set(['news', 'customs', 'goods', 'arms', 'means', 'savings', 'sales', 'physics', 'maths', 'economics', 'politics', 'always', 'does']);
const TOKEN = /(?<![^\s])[+-]\d[\d.,]*|[\p{L}\p{M}\p{N}]+(?:['-][\p{L}\p{M}\p{N}]+)*|[^\s]/gu;

function singular(word: string): string {
  if (!/^[a-z]{4,}s$/.test(word) || /(?:ss|us|is)$/.test(word) || NOT_PLURAL.has(word)) return word;
  return word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.slice(0, -1);
}

/** "policy for refunds", "refund's policy" and "refund policy" are the same thing. */
function joinNouns(words: (string | null)[]): string[] {
  for (let i = words.length - 2; i > 0; i--) {
    if (words[i] !== 'of' && words[i] !== 'for') continue;
    const inPhrase = (word: string | null | undefined) => word != null && !BREAKS.has(word) && /^[\p{L}\p{M}\p{N}-]+$/u.test(word);
    let start = i;
    while (start > 1 && inPhrase(words[start - 1])) start--;
    let from = i + 1;
    while (words[from] === null) from++;
    let end = from;
    while (inPhrase(words[end])) end++;
    // Only a plain noun phrase, such as "the boiling point of": "milk is bad for cats" is not "cat milk is bad".
    if (start === i || end === from || words[start - 1] !== null || (words[i] === 'for' && i - start > 1)) continue;
    words.splice(start, end - start, ...words.slice(from, end), ...words.slice(start, i));
  }
  return words.filter((word) => word !== null);
}

/**
 * Similar questions can need opposite answers: "after 7 days" and "after 70 days" are 0.97 alike.
 * So a similarity score is never enough. Every number, name, negation and content word must also
 * match, in the same order. When in doubt this gives a miss, which costs one call and no trust.
 */
export function criticalWords(question: string): string {
  // NFC, not NFKC: compatibility forms would turn 5² into 52.
  let text = question.normalize('NFC').trim();
  if (LITERAL.test(text)) return JSON.stringify(['literal', question]);
  text = text.replace(/\s+/g, ' ').replace(/ ?[?.]$/, '');
  for (const [pattern, replacement] of PHRASES) text = text.replace(pattern, replacement);

  const words = (text.match(TOKEN) ?? []).map((word, i) => {
    const lower = word.toLowerCase();
    if (i === 0 && OPENERS.has(lower)) return lower;
    if (FILLER.has(word)) return null;
    return singular(word.replace(/'s$/, ''));
  });
  return JSON.stringify(joinNouns(words));
}

export function cacheKey(request: ChatRequest, route: string, model: string, epoch: string): CacheKey | null {
  const { messages, ...options } = request;
  const last = messages.at(-1);
  // Asking for variety means a stored answer is not what the caller wants.
  if (request.tools || request.tool_choice || request.response_format || Number(request.temperature ?? 0) !== 0 ||
      request.cache === false || last?.role !== 'user' || typeof last.content !== 'string' ||
      !last.content.trim() || last.content.length > 1024 || messages.length > 2 ||
      (messages.length === 2 && !['system', 'developer'].includes(messages[0].role)) ||
      messages.some((m) => m.tool_calls || typeof m.content !== 'string' || Object.keys(m).some((k) => !['role', 'content'].includes(k)))) return null;
  const question = last.content;
  // System instructions need no such check: they are part of the scope, so any change in them is a miss.
  if (VOLATILE.test(question)) return null;
  // JSON object field order should not matter to an otherwise identical request.
  const parameters = Object.keys(options).filter((k) => !['cache', 'stream', 'stream_options', 'temperature'].includes(k) && options[k] != null)
    .sort().map((k) => [k, options[k]]);
  return {
    scope: sha256(JSON.stringify(['minilm-v3', epoch, route, model, messages.slice(0, -1), parameters])),
    exact: sha256(question), critical: sha256(criticalWords(question)), question,
  };
}
