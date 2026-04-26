import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn, UpdateDateColumn, JoinColumn } from 'typeorm';
import { Leaderboard } from './leaderboard.entity';

@Entity('ranks')
export class Rank {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  leaderboardId: string;

  @ManyToOne(() => Leaderboard, (leaderboard) => leaderboard.ranks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'leaderboardId' })
  leaderboard: Leaderboard;

  @Column({ type: 'uuid' })
  playerId: string;

  @Column({ type: 'int' })
  rank: number;

  @Column({ type: 'bigint' })
  score: number;

  @Column({ type: 'int', default: 0 })
  previousRank: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}