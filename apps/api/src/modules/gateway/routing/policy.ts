import { priceOf, type Target } from '../providers/catalogue.js';

export const POLICIES = ['cheapest', 'fastest', 'best_quality'] as const;
export type Policy = (typeof POLICIES)[number];

const isPolicy = (name: string): name is Policy => (POLICIES as readonly string[]).includes(name);

/** Typical chat traffic has about three input tokens for each output token. */
const blendedPrice = (target: Target) => {
  const { input, output } = priceOf(target);
  return (3 * input + output) / 4;
};

export function rank(targets: Target[], policy: Policy, latencyMs: (target: Target) => number): Target[] {
  const score = {
    cheapest: blendedPrice,
    fastest: latencyMs,
    best_quality: (target: Target) => -target.quality,
  }[policy];
  return targets.toSorted((a, b) => score(a) - score(b));
}

export interface Route {
  name: string;
  /** First choice first. The rest are fallbacks. */
  candidates: Target[];
}

/**
 * - A known model: that model first, then the team's policy decides the fallbacks.
 * - A policy name such as "fastest": that policy, for this request only.
 * - Anything else, including "auto": the team's policy.
 */
export function resolveRoute(model: string, teamPolicy: Policy, targets: Target[], latencyMs: (target: Target) => number): Route {
  const requested = targets.find((target) => target.model === model);
  const policy = isPolicy(model) ? model : teamPolicy;
  const ranked = rank(targets, policy, latencyMs);
  return requested
    ? { name: `model:${model}`, candidates: [requested, ...ranked.filter((target) => target !== requested)] }
    : { name: policy, candidates: ranked };
}
