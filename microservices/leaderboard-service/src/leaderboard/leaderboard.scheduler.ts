import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { LeaderboardService } from './leaderboard.service';
import { TimePeriod } from './entities';

@Injectable()
export class LeaderboardScheduler {
  private readonly logger = new Logger(LeaderboardScheduler.name);

  constructor(private readonly leaderboardService: LeaderboardService) {}

  // Reset daily leaderboards at midnight
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleDailyReset() {
    this.logger.log('Running daily leaderboard reset');
    await this.leaderboardService.resetLeaderboard(TimePeriod.DAILY);
  }

  // Reset weekly leaderboards on Monday at midnight
  @Cron('0 0 * * 1')
  async handleWeeklyReset() {
    this.logger.log('Running weekly leaderboard reset');
    await this.leaderboardService.resetLeaderboard(TimePeriod.WEEKLY);
  }
}