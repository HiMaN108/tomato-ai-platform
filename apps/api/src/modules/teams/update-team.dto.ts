import { IsBoolean, MaxLength, ArrayMaxSize, IsArray, IsString, IsIn, IsInt, IsNumber, IsOptional, Max, Min, ValidateIf } from 'class-validator';
import { POLICIES, type Policy } from '../gateway/routing/policy.js';

/** Every field is optional: only those sent are changed. For budgets, null removes the limit. */
export class UpdateTeamDto {
  @ValidateIf((dto: UpdateTeamDto) => dto.routing_policy !== undefined)
  @IsIn(POLICIES)
  routing_policy?: Policy;

  @ValidateIf((dto: UpdateTeamDto) => dto.rpm !== undefined)
  @IsInt()
  @Min(1)
  @Max(100_000)
  rpm?: number;

  @ValidateIf((dto: UpdateTeamDto) => dto.blocked_topics !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  blocked_topics?: string[];

  @ValidateIf((dto: UpdateTeamDto) => dto.cache_enabled !== undefined)
  @IsBoolean()
  cache_enabled?: boolean;

  @ValidateIf((dto: UpdateTeamDto) => dto.cache_ttl_seconds !== undefined)
  @IsInt()
  @Min(1)
  @Max(604800)
  cache_ttl_seconds?: number;

  @ValidateIf((dto: UpdateTeamDto) => dto.cache_threshold !== undefined)
  @IsNumber()
  @Min(0.8)
  @Max(1)
  cache_threshold?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(10_000_000)
  budget_inr?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000_000)
  budget_tokens?: number | null;
}
