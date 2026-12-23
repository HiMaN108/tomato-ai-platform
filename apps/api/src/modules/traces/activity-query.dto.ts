import { IsIn, IsOptional } from 'class-validator';

export const RANGES = {
  '1h': { length: '1 hour', step: '5 minutes' },
  '24h': { length: '24 hours', step: '1 hour' },
  '7d': { length: '7 days', step: '6 hours' },
} as const;

export class ActivityQueryDto {
  @IsOptional()
  @IsIn(Object.keys(RANGES))
  range: keyof typeof RANGES = '24h';

  /** "problems" leaves out requests that went well the first time. */
  @IsOptional()
  @IsIn(['all', 'problems'])
  show: 'all' | 'problems' = 'all';

  /** Teams made by automated tests are hidden unless asked for. */
  @IsOptional()
  @IsIn(['hide', 'show'])
  tests: 'hide' | 'show' = 'hide';
}
