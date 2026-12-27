import { IsBoolean, IsIn, Matches } from 'class-validator';

export class ResolveDto {
  @Matches(/^TMT-\d{4}$/)
  order_id: string;

  @IsIn(['damaged', 'cold', 'wrong item', 'missing item'])
  reason: string;

  @IsBoolean()
  approve: boolean;
}
