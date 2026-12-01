import { IsIn, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { REOPENABLE } from './reopen.service.js';

export class ReopenDto {
  @IsIn(REOPENABLE)
  subject!: string;

  @IsUUID()
  subjectId!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}
