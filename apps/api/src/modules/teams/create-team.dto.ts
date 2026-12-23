import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { normaliseEmail } from '../auth/login.dto.js';
import { POLICIES, type Policy } from '../gateway/routing/policy.js';

export class CreateTeamDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 80)
  name: string;

  @IsInt()
  @Min(1)
  @Max(100_000)
  rpm: number;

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

  @IsOptional()
  @IsIn(POLICIES)
  routing_policy?: Policy;

  /** First login for the team's dashboard. */
  @Transform(normaliseEmail)
  @IsEmail()
  email: string;

  @IsString()
  @Length(10, 200)
  password: string;
}
