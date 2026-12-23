import { BadRequestException } from '@nestjs/common';

/** Reads "fail-provider=<name>". Names can be separated by commas to fail several. */
export function parseChaos(header: string | string[] | undefined, providers: string[]): Set<string> {
  if (header === undefined) return new Set();
  const names = /^\s*fail-provider\s*=(.+)$/i.exec(String(header))?.[1].split(',').map((name) => name.trim().toLowerCase());
  if (!names || names.some((name) => !providers.includes(name))) {
    throw new BadRequestException(`X-Tomato-Chaos must be fail-provider=<name>, where <name> is one of: ${providers.join(', ')}`);
  }
  return new Set(names);
}
