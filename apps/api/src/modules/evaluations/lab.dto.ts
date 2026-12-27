import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class SavePromptDto {
  @IsString()
  name: string;

  @IsInt()
  @Min(0)
  @Max(2_147_483_646)
  base_version: number;

  @IsString()
  instructions = '';

  @IsString()
  template: string;
}

export class PromoteDto {
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  version: number;
}

export class SaveDatasetDto {
  @IsString()
  @MaxLength(80)
  name: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  items: { variables: unknown; expected: string }[];
}

export class StartRunDto {
  @IsUUID()
  prompt_id: string;

  @IsUUID()
  dataset_id: string;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2_147_483_647, { each: true })
  versions: number[];

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsString({ each: true })
  models: string[];
}

export class PlaygroundDto {
  @IsString()
  @MaxLength(100)
  model: string;

  @IsOptional()
  @IsObject()
  prompt?: object;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  message?: string;

  @IsOptional()
  @IsBoolean()
  cache?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  fail_provider?: string;
}
