import { IsIn, IsInt, IsNumber, IsOptional, Max, Min, ValidateIf } from 'class-validator';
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
