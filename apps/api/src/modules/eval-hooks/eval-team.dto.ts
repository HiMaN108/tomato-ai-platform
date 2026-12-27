import { ArrayMaxSize, MaxLength, IsArray, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class EvalTeamDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100_000)
  rpm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10_000_000)
  budget_inr?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000_000)
  budget_tokens?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @MaxLength(80, { each: true })
  @IsString({ each: true })
  blocked_topics?: string[];
}
