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

/**
 * Cosine similarity is not sufficient for answers involving entities, dates, directions,
 * amounts or negation. Keep an ordered anchor for every content word, symbol and number.
 * Only remove narrow question boilerplate. Ambiguity costs a miss, never a cheaper guess.
 */
export function criticalWords(question: string): string {
  // Keep case, symbol and word order. Compatibility normalization could turn 5² into 52.
  const text = question.normalize('NFC').trim().replace(/[ \t]+/g, ' ')
    .replace(/^(please )?(can|could|would) you (please )?(?=tell me |explain |show me |define )/i, '')
    .replace(/^please /i, '').replace(/^what['’]s /i, 'what is ')
    .replace(/^which city is the capital of /i, 'what is the capital of ')
    .replace(/\bcapital city of /g, 'capital of ')
    .replace(/^how (do|can) i /i, 'how do I ')
    .replace(/^what does ([\p{L} ]+) mean\??$/iu, 'what is $1?');
  // Restrict punctuation changes to simple informational questions. In code or maths
  // a trailing dot, exclamation mark, or repeated spaces can be significant.
  if (/[\n\r`"{}<>[\]()+*/=\\!^]/.test(question)) return JSON.stringify(['literal', question]);
  const questionType = /^(?:what is|explain|tell me|define) (.+)$/i.exec(text);
  if (questionType) {
    const subject = questionType[1].replace(/[?.]$/, '').replace(/^the (.+) of ([\p{L}]+)$/u, '$2’s $1');
    return JSON.stringify(['definition', subject.replace(/'s /g, '’s ')]);
  }
  return JSON.stringify(['question', text.replace(/\?$/, '')]);
}

export function cacheKey(request: ChatRequest, route: string, model: string, epoch: string): CacheKey | null {
  const { messages, ...options } = request;
  const last = messages.at(-1);
  if (request.stream || request.tools || request.tool_choice || request.response_format || request.temperature !== 0 ||
      request.cache === false || last?.role !== 'user' || typeof last.content !== 'string' ||
      !last.content.trim() || last.content.length > 1024 || messages.length > 2 ||
      (messages.length === 2 && !['system', 'developer'].includes(messages[0].role)) ||
      messages.some((m) => m.tool_calls || typeof m.content !== 'string' || Object.keys(m).some((k) => !['role', 'content'].includes(k)))) return null;
  const question = last.content;
  // Private and time-dependent queries are unsafe even inside a single team.
  const privateContext = /\b(my|mine|our|your|today|tomorrow|yesterday|now|current|latest|live|recent|balance|password|address|account|otp|secret|token|order|tracking|weather)\b|मेरा|मेरी|आज|अभी|खाता|पासवर्ड|https?:|@|\[(?:PHONE|AADHAAR|EMAIL|PAN|SECRET)_/i;
  if (messages.some((message) => privateContext.test(message.content as string))) return null;
  // JSON object field order should not matter to an otherwise identical request.
  const parameters = Object.keys(options).filter((k) => k !== 'cache' && k !== 'stream').sort().map((k) => [k, options[k]]);
  return {
    scope: sha256(JSON.stringify(['minilm-v2', epoch, route, model, messages.slice(0, -1), parameters])),
    exact: sha256(question), critical: sha256(criticalWords(question)), question,
  };
}
