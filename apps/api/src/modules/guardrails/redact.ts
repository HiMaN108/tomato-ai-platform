import { BadRequestException } from '@nestjs/common';
import type { ChatRequest } from '../gateway/chat.types.js';

// Start once per possible address. Long runs of letters must not rescan at every offset.
const EMAIL = /(?<![\p{L}\p{M}\d.!#$%&'*+/=?^_`{|}~-])[\p{L}\p{M}\d.!#$%&'*+/=?^_`{|}~-]+@(?:[\p{L}\p{M}\d-]{1,63}\.)+[\p{L}\p{M}]{2,63}/giu;
const PAN = /(?<![a-z\d])[a-z]{5}[- ]?\d{4}[- ]?[a-z](?![a-z\d])/gi;
const INDIA = /(?<!\d)(?:\+?91|0091)[\s.()-]{0,4}[6-9](?:[\s.()-]{0,3}\d){9}(?!\d)/g;
const PHONE = /(?<!\d)(?:(?:\+?91|0091|0)[\s.()-]{0,4})?(?:\d[\s.()-]{0,3}){9}\d(?!\d)/g;
const AADHAAR = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g;
const INTERNATIONAL = /\+\d(?:[\s().-]{0,3}\d){7,14}(?!\d)/g;
const LOCAL_DIGITS = /[०-९০-৯٠-٩۰-۹]/g;
const digit = (d: string) => String(d.codePointAt(0)! - (d >= '০' ? 0x9e6 : d >= '०' ? 0x966 : d >= '۰' ? 0x6f0 : 0x660));
const WORDS = /(?<![\p{L}\p{M}])(?:(?:शून्य|शुन्य|जीरो|ज़ीरो|सिफर|एक|दो|तीन|चार|पाँच|पांच|छह|छः|छे|सात|आठ|नौ|zero|one|two|three|four|five|six|seven|eight|nine)(?:[\s,-]+|$|(?=[.।!?:;)]))){10,12}/giu;
const API_KEY = /(?:tmt_|sk-|gsk_|AIza)[\w-]{16,}/g;
const ZERO_WIDTH = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const MAX_DEPTH = 30;
const MAX_FIELDS = 20000;

export function normalise(text: string): string {
  return text.normalize('NFKC').replace(ZERO_WIDTH, '').replace(LOCAL_DIGITS, digit).replace(/[\u2010-\u2014\u2212]/g, '-');
}

/** One dictionary per request, never logged or persisted. Matching values get the same placeholder. */
export class Redactor {
  private readonly replaced = new Map<string, string>();
  private readonly counts = new Map<string, number>();
  private fields = 0;

  get found(): boolean {
    return this.replaced.size > 0;
  }

  text(input: string): string {
    const replace = (type: string) => (match: string) => {
      const key = type + ':' + match.trim().toLowerCase();
      const existing = this.replaced.get(key);
      if (existing) return existing;
      const number = (this.counts.get(type) ?? 0) + 1;
      this.counts.set(type, number);
      const placeholder = `[${type}_${number}]`;
      this.replaced.set(key, placeholder);
      return placeholder;
    };
    const normalized = normalise(input.replace(/\\u([\da-f]{4})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))));
    let cleaned = normalized.replace(API_KEY, replace('SECRET'));
    if (cleaned.includes('@')) cleaned = cleaned.replace(EMAIL, replace('EMAIL'));
    if (/\d/.test(cleaned)) cleaned = cleaned
      .replace(PAN, replace('PAN'))
      .replace(INDIA, replace('PHONE'))
      .replace(INTERNATIONAL, replace('PHONE'))
      .replace(AADHAAR, replace('AADHAAR'))
      .replace(PHONE, replace('PHONE'));
    cleaned = cleaned.replace(WORDS, (words) => {
      const suffix = /[\s,-]+$/.exec(words)?.[0] ?? '';
      const number = suffix ? words.slice(0, -suffix.length) : words;
      const kind = number.split(/[\s,-]+/).length === 12 ? 'AADHAAR' : 'PHONE';
      return replace(kind)(number) + suffix;
    });
    // Keep clean multilingual text, markdown and source code byte-for-byte intact.
    return cleaned === normalized ? input : cleaned;
  }

  /** Tool arguments and tool results can be JSON strings containing numeric or escaped identifiers. */
  private string(input: string, depth: number): string {
    if (/^\s*[[{]/.test(input)) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(input);
      } catch {
        return this.text(input);
      }
      // Bound depth before calling JSON.stringify on untrusted nested data.
      const cleaned = this.walk(parsed, depth + 1);
      const after = JSON.stringify(cleaned);
      return JSON.stringify(parsed) === after ? input : after;
    }
    return this.text(input);
  }

  private walk(value: unknown, depth: number): unknown {
    if (++this.fields > MAX_FIELDS || depth > MAX_DEPTH) throw new BadRequestException('Request is too complex');
    if (typeof value === 'string') return this.string(value, depth);
    if (typeof value === 'number' && Number.isInteger(value)) {
      const cleaned = this.text(String(value));
      return cleaned === String(value) ? value : cleaned;
    }
    if (Array.isArray(value)) return value.map((item) => this.walk(item, depth + 1));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => {
      if (this.text(key) !== key) throw new BadRequestException('Remove personal data from field names');
      return [key, this.walk(item, depth + 1)];
    }));
  }

  request(request: ChatRequest): ChatRequest {
    const messages = request.messages.map((message) => {
      // Text parts in a single message can split a phone number or email in two.
      const parts: unknown = message.content;
      if (!Array.isArray(parts) || parts.length < 2) return message;
      const text: string[] = [];
      for (const part of parts as { type?: string; text?: string }[]) {
        if (part?.type === 'text' && typeof part.text === 'string') text.push(part.text);
      }
      if (text.length < 2) return message;
      const joined = text.join('');
      const cleaned = this.text(joined);
      if (joined === cleaned) return message;
      if (text.length !== parts.length) throw new BadRequestException('Separate personal data from non-text content');
      return { ...message, content: [{ type: 'text', text: cleaned }] };
    });
    const safe: ChatRequest = { ...request, messages: this.walk(messages, 0) as ChatRequest['messages'] };
    for (const key of ['tools', 'tool_choice', 'response_format', 'stop', 'reasoning_effort', 'logit_bias']) {
      if (request[key] != null) safe[key] = this.walk(request[key], 0);
    }
    return safe;
  }
}

export function containsPii(input: string): boolean {
  const redactor = new Redactor();
  redactor.text(input);
  return redactor.found;
}
