import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Redis from 'ioredis';
import { Leaderboard, Rank, Score, LeaderboardCategory, TimePeriod } from './entities';
import { UpdateScoreDto } from './dto';

@Injectable()
export class LeaderboardService implements OnModuleInit {
  private readonly logger = new Logger(LeaderboardService.name);
  private redis: Redis;

  constructor(
    @InjectRepository(Leaderboard)
    private leaderboardRepo: Repository<Leaderboard>,
    @InjectRepository(Rank)
    private rankRepo: Repository<Rank>,
    @InjectRepository(Score)
    private scoreRepo: Repository<Score>,
  ) {
    const redisUrl = process.env.REDIS_URL || 'redis://redis:6379';
    this.redis = new Redis(redisUrl, {
      maxRetriesPerRequest: process.env.NODE_ENV === 'production' ? 20 : 3,
      enableReadyCheck: true,
      enableOfflineQueue: true,
    });
  }

  async onModuleInit() {
    try {
      await this.redis.ping();
      this.logger.log('Connected to Redis');
    } catch (err) {
      this.logger.error('Redis connection failed', err as any);
    }
  }

  // Redis key helpers
  private getLeaderboardKey(category: string, period: string): string {
    return `leaderboard:${category}:${period}`;
  }

  private getPlayerScoreKey(playerId: string, category: string, period: string): string {
    return `player:${playerId}:${category}:${period}`;
  }

  // Get or create leaderboard
  async getOrCreateLeaderboard(category: LeaderboardCategory, period: TimePeriod): Promise<Leaderboard> {
    let leaderboard = await this.leaderboardRepo.findOne({
      where: { category, timePeriod: period },
    });
    if (!leaderboard) {
      leaderboard = this.leaderboardRepo.create({
        name: `${category}_${period}`,
        category,
        timePeriod: period,
        isActive: true,
      });
      await this.leaderboardRepo.save(leaderboard);
    }
    return leaderboard;
  }

  // Update player score - main entry point
  async updateScore(dto: UpdateScoreDto): Promise<Rank> {
    const { playerId, category, score } = dto;
    const period = TimePeriod.ALL_TIME; // Default to all_time

    const leaderboard = await this.getOrCreateLeaderboard(category, period);

    // Update Redis sorted set
    const leaderboardKey = this.getLeaderboardKey(category, period);
    await this.redis.zadd(leaderboardKey, score, playerId);

    // Store previous rank
    const previousRank = await this.redis.zrevrank(leaderboardKey, playerId);

    // Update database
    let rank = await this.rankRepo.findOne({
      where: { leaderboardId: leaderboard.id, playerId },
    });

    const newRank = await this.redis.zrevrank(leaderboardKey, playerId) + 1;

    if (rank) {
      rank.score = BigInt(score);
      rank.previousRank = previousRank ? previousRank + 1 : newRank;
      rank.rank = newRank;
    } else {
      rank = this.rankRepo.create({
        leaderboardId: leaderboard.id,
        playerId,
        score: BigInt(score),
        rank: newRank,
        previousRank: newRank,
      });
    }
    await this.rankRepo.save(rank);

    // Store score history
    await this.scoreRepo.save({
      playerId,
      category,
      value: BigInt(score),
      periodStart: new Date(),
    } as any);

    return rank;
  }

  // Get leaderboard rankings with pagination
  async getLeaderboard(
    category: LeaderboardCategory,
    period: TimePeriod,
    page: number = 1,
    limit: number = 10,
  ): Promise<{ data: Rank[]; total: number; page: number; limit: number }> {
    const leaderboardKey = this.getLeaderboardKey(category, period);
    const cacheKey = `cache:${leaderboardKey}:${page}:${limit}`;

    // Try cache first
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const leaderboard = await this.getOrCreateLeaderboard(category, period);
    const offset = (page - 1) * limit;

    // Get from Redis
    const [scores, total] = await Promise.all([
      this.redis.zrevrange(leaderboardKey, offset, offset + limit - 1, 'WITHSCORES'),
      this.redis.zcard(leaderboardKey),
    ]);

    // Build ranks from Redis
    const ranks: Rank[] = [];
    for (let i = 0; i < scores.length; i += 2) {
      const playerId = scores[i];
      const score = parseInt(scores[i + 1], 10);
      const rank = offset + Math.floor(i / 2) + 1;

      ranks.push({
        id: '',
        leaderboardId: leaderboard.id,
        playerId,
        rank,
        score: BigInt(score),
        previousRank: rank,
        leaderboard: null as any,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    const result = { data: ranks, total, page, limit };

    // Cache for 30 seconds
    await this.redis.set(cacheKey, JSON.stringify(result), 'EX', 30);

    return result;
  }

  // Get player rank
  async getPlayerRank(
    playerId: string,
    category?: LeaderboardCategory,
    period: TimePeriod = TimePeriod.ALL_TIME,
  ): Promise<{ rank: number; score: number; category: string; period: string } | null> {
    const cat = category || LeaderboardCategory.XP;
    const leaderboardKey = this.getLeaderboardKey(cat, period);

    const [rank, score] = await Promise.all([
      this.redis.zrevrank(leaderboardKey, playerId),
      this.redis.zscore(leaderboardKey, playerId),
    ]);

    if (rank === null) return null;

    return {
      rank: rank + 1,
      score: parseInt(score || '0', 10),
      category: cat,
      period,
    };
  }

  // Get top N players
  async getTopPlayers(category: LeaderboardCategory, period: TimePeriod, limit: number = 10): Promise<Array<{ playerId: string; score: number; rank: number }>> {
    const leaderboardKey = this.getLeaderboardKey(category, period);
    const scores = await this.redis.zrevrange(leaderboardKey, 0, limit - 1, 'WITHSCORES');

    const result = [];
    for (let i = 0; i < scores.length; i += 2) {
      result.push({
        playerId: scores[i],
        score: parseInt(scores[i + 1], 10),
        rank: Math.floor(i / 2) + 1,
      });
    }
    return result;
  }

  // Recalculate rankings from database
  async recalculateRankings(category: LeaderboardCategory, period: TimePeriod): Promise<void> {
    const leaderboard = await this.getOrCreateLeaderboard(category, period);
    const leaderboardKey = this.getLeaderboardKey(category, period);

    // Get all scores from database
    const scores = await this.scoreRepo
      .createQueryBuilder('s')
      .where('s.category = :category', { category })
      .orderBy('s.value', 'DESC')
      .getMany();

    // Rebuild Redis sorted set
    await this.redis.del(leaderboardKey);
    for (const score of scores) {
      await this.redis.zadd(leaderboardKey, Number(score.value), score.playerId);
    }

    this.logger.log(`Recalculated rankings for ${category}:${period}`);
  }

  // Reset daily/weekly leaderboards (called by scheduler)
  async resetLeaderboard(period: TimePeriod): Promise<void> {
    const leaderboards = await this.leaderboardRepo.find({
      where: { timePeriod: period, isActive: true },
    });

    for (const lb of leaderboards) {
      const key = this.getLeaderboardKey(lb.category, period);
      await this.redis.del(key);
      await this.rankRepo.delete({ leaderboardId: lb.id });
    }

    this.logger.log(`Reset ${period} leaderboards`);
  }
}