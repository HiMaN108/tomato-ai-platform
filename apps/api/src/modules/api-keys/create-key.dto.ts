import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export class CreateKeyDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 60)
  name: string;
}
