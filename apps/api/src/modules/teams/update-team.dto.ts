import { IsIn } from 'class-validator';
import { POLICIES, type Policy } from '../gateway/routing/policy.js';

export class UpdateTeamDto {
  @IsIn(POLICIES)
  routing_policy: Policy;
}
