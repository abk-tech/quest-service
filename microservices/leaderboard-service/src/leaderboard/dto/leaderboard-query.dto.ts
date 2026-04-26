import { IsEnum, IsOptional, IsInt, Min, Max } from 'class-validator';
import { LeaderboardCategory, TimePeriod } from '../entities';

export class GetLeaderboardQueryDto {
  @IsEnum(LeaderboardCategory)
  @IsOptional()
  category?: LeaderboardCategory;

  @IsEnum(TimePeriod)
  @IsOptional()
  timePeriod?: TimePeriod;

  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number = 10;
}