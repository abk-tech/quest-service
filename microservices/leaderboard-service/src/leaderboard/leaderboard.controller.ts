import { Controller, Get, Post, Body, Query, Param, HttpCode, HttpStatus } from '@nestjs/common';
import { LeaderboardService } from './leaderboard.service';
import { GetLeaderboardQueryDto, UpdateScoreDto } from './dto';
import { LeaderboardCategory, TimePeriod } from './entities';

@Controller('leaderboard')
export class LeaderboardController {
  constructor(private readonly leaderboardService: LeaderboardService) {}

  @Get()
  async getLeaderboard(
    @Query() query: GetLeaderboardQueryDto,
  ) {
    const category = query.category || LeaderboardCategory.XP;
    const period = query.timePeriod || TimePeriod.ALL_TIME;
    return this.leaderboardService.getLeaderboard(category, period, query.page, query.limit);
  }

  @Get('player/:playerId')
  async getPlayerRank(
    @Param('playerId') playerId: string,
    @Query('category') category?: LeaderboardCategory,
    @Query('timePeriod') timePeriod?: TimePeriod,
  ) {
    return this.leaderboardService.getPlayerRank(playerId, category, timePeriod || TimePeriod.ALL_TIME);
  }

  @Get('top')
  async getTopPlayers(
    @Query('category') category: LeaderboardCategory = LeaderboardCategory.XP,
    @Query('timePeriod') timePeriod: TimePeriod = TimePeriod.ALL_TIME,
    @Query('limit') limit: string = '10',
  ) {
    return this.leaderboardService.getTopPlayers(category, timePeriod, parseInt(limit, 10));
  }

  @Post('score')
  @HttpCode(HttpStatus.OK)
  async updateScore(@Body() dto: UpdateScoreDto) {
    return this.leaderboardService.updateScore(dto);
  }

  @Post('reset/:period')
  @HttpCode(HttpStatus.OK)
  async resetLeaderboard(@Param('period') period: TimePeriod) {
    await this.leaderboardService.resetLeaderboard(period);
    return { message: `${period} leaderboards reset successfully` };
  }
}