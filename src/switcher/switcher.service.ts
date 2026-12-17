import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isAxiosError } from 'axios';
import { AuthTokenService } from '../auth/auth-token.service';
import { TaeApiClient } from '../api/tae-api.client';
import { BotId } from '../config/bots.config';
import { SqliteService } from '../storage/sqlite.service';
import {
  SWITCHER_PAIRS,
  SwitcherHistoryEntry,
  SwitcherPairConfig,
  SwitcherPairId,
  SwitcherPairStatus,
  SwitcherPersistedState,
} from './switcher.types';

interface PairRuntime {
  config: SwitcherPairConfig;
  running: boolean;
  activeId: number;
  switchCount: number;
  lastExecutedAt: string | null;
  nextRunAt: string | null;
  lastError: string | null;
  lastPayloads: Array<{ Id: number; Estado: 0 | 1 }>;
  history: SwitcherHistoryEntry[];
  timer: NodeJS.Timeout | null;
}

@Injectable()
export class SwitcherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SwitcherService.name);
  private readonly minIntervalMs: number;
  private readonly maxIntervalMs: number;
  private readonly pairs = new Map<SwitcherPairId, PairRuntime>();
  private readonly maxHistory = 100;

  constructor(
    private readonly auth: AuthTokenService,
    private readonly api: TaeApiClient,
    private readonly config: ConfigService,
    private readonly db: SqliteService,
  ) {
    this.minIntervalMs = Number(
      this.config.get('SWITCHER_MIN_INTERVAL_MS') ?? 60_000,
    );
    this.maxIntervalMs = Number(
      this.config.get('SWITCHER_MAX_INTERVAL_MS') ?? 300_000,
    );

    const persisted = this.db.getSwitcherPairs();
    for (const config of SWITCHER_PAIRS) {
      const activeId = persisted.pairs[config.id] ?? config.initialActiveId;
      const history = this.db.getSwitcherHistoryForPair(config.id, this.maxHistory);
      this.pairs.set(config.id, {
        config,
        running: false,
        activeId,
        switchCount: history.filter((h) => h.ok).length,
        lastExecutedAt: history[0]?.at ?? null,
        nextRunAt: null,
        lastError: null,
        lastPayloads: [],
        history,
        timer: null,
      });
    }
    this.persistAll();
  }

  /** Historial reciente de todos los pares (más nuevo primero). */
  getHistory(): SwitcherHistoryEntry[] {
    return this.db.getSwitcherHistory(this.maxHistory * SWITCHER_PAIRS.length);
  }

  onModuleInit(): void {
    const autoStart =
      (this.config.get('SWITCHER_AUTO_START') ?? 'false').toLowerCase() ===
      'true';
    if (autoStart) {
      this.startAll();
    }
  }

  onModuleDestroy(): void {
    this.stopAll();
  }

  getStatus(): SwitcherPairStatus[] {
    return Array.from(this.pairs.values()).map((pair) => this.toStatus(pair));
  }

  startAll(): SwitcherPairStatus[] {
    const bot2Enabled =
      (this.config.get('BOT2_ENABLED') ?? 'false').toLowerCase() === 'true';
    for (const id of this.pairs.keys()) {
      if (id === 'servicios' && !bot2Enabled) continue;
      this.start(id);
    }
    return this.getStatus();
  }

  stopAll(): SwitcherPairStatus[] {
    for (const id of this.pairs.keys()) {
      this.stop(id);
    }
    return this.getStatus();
  }

  start(id: SwitcherPairId): SwitcherPairStatus {
    const pair = this.require(id);
    const bot2Enabled =
      (this.config.get('BOT2_ENABLED') ?? 'false').toLowerCase() === 'true';
    if (id === 'servicios' && !bot2Enabled) {
      throw new Error('Switcher servicios está en pausa (BOT2_ENABLED=false)');
    }
    if (pair.running) return this.toStatus(pair);
    pair.running = true;
    pair.lastError = null;
    this.logger.log(
      `Switcher ${id} iniciado. Activo=${pair.activeId} inactivo=${this.inactiveOf(pair)}`,
    );
    this.scheduleNext(id);
    return this.toStatus(pair);
  }

  stop(id: SwitcherPairId): SwitcherPairStatus {
    const pair = this.require(id);
    pair.running = false;
    pair.nextRunAt = null;
    if (pair.timer) {
      clearTimeout(pair.timer);
      pair.timer = null;
    }
    this.logger.log(`Switcher ${id} detenido`);
    return this.toStatus(pair);
  }

  private toStatus(pair: PairRuntime): SwitcherPairStatus {
    const bot2Enabled =
      (this.config.get('BOT2_ENABLED') ?? 'false').toLowerCase() === 'true';
    const enabled = pair.config.id !== 'servicios' || bot2Enabled;
    return {
      id: pair.config.id,
      label: pair.config.label,
      enabled,
      running: pair.running,
      activeId: pair.activeId,
      inactiveId: this.inactiveOf(pair),
      switchCount: pair.switchCount,
      lastExecutedAt: pair.lastExecutedAt,
      nextRunAt: pair.nextRunAt,
      lastError: pair.lastError,
      lastPayloads: [...pair.lastPayloads],
      history: [...pair.history],
    };
  }

  private require(id: SwitcherPairId): PairRuntime {
    const pair = this.pairs.get(id);
    if (!pair) throw new Error(`Switcher desconocido: ${id}`);
    return pair;
  }

  private inactiveOf(pair: PairRuntime): number {
    const { initialActiveId, initialInactiveId } = pair.config;
    return pair.activeId === initialActiveId
      ? initialInactiveId
      : initialActiveId;
  }

  private persistAll(): void {
    const pairs = {} as Record<SwitcherPairId, number>;
    for (const [id, pair] of this.pairs.entries()) {
      pairs[id] = pair.activeId;
    }
    this.db.saveSwitcherPairs({ pairs } satisfies SwitcherPersistedState);
  }

  private randomDelayMs(): number {
    const min = Math.max(5_000, this.minIntervalMs);
    const max = Math.max(min, this.maxIntervalMs);
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  private scheduleNext(id: SwitcherPairId): void {
    const pair = this.require(id);
    if (pair.timer) clearTimeout(pair.timer);
    if (!pair.running) return;

    const delay = this.randomDelayMs();
    pair.nextRunAt = new Date(Date.now() + delay).toISOString();
    pair.timer = setTimeout(() => {
      void this.tick(id);
    }, delay);
  }

  private async tick(id: SwitcherPairId): Promise<void> {
    const pair = this.require(id);
    if (!pair.running) return;

    const from = pair.activeId;
    const to = this.inactiveOf(pair);
    const botId = pair.config.botId;

    const payloads = [
      { id: from, estado: 0 as const, botId },
      { id: to, estado: 1 as const, botId },
    ];
    pair.lastPayloads = payloads.map((p) => ({ Id: p.id, Estado: p.estado }));
    this.logger.log(
      `Switch ${id}: ${from}→off, ${to}→on payload=${JSON.stringify(pair.lastPayloads)}`,
    );

    try {
      for (const item of payloads) {
        await this.putEstatus(item.botId, item.id, item.estado);
      }
      pair.activeId = to;
      pair.switchCount += 1;
      pair.lastExecutedAt = new Date().toISOString();
      pair.lastError = null;
      this.pushHistory(pair, {
        at: pair.lastExecutedAt,
        pairId: id,
        fromId: from,
        toId: to,
        ok: true,
      });
      this.persistAll();
      this.logger.log(`Switch ${id} ok. Activo ahora=${to}`);
    } catch (error) {
      pair.lastExecutedAt = new Date().toISOString();
      pair.lastError = this.formatError(error);
      this.pushHistory(pair, {
        at: pair.lastExecutedAt,
        pairId: id,
        fromId: from,
        toId: to,
        ok: false,
        error: pair.lastError,
      });
      this.logger.error(
        `Switch ${id} falló, se mantiene ${from}: ${pair.lastError}`,
      );
    }

    this.scheduleNext(id);
  }

  private pushHistory(
    pair: PairRuntime,
    entry: SwitcherHistoryEntry,
  ): void {
    pair.history.unshift(entry);
    if (pair.history.length > this.maxHistory) {
      pair.history.length = this.maxHistory;
    }
    this.db.appendSwitcherHistory(entry, this.maxHistory);
  }

  private async putEstatus(
    botId: BotId,
    id: number,
    estado: 0 | 1,
  ): Promise<unknown> {
    let token = await this.auth.getToken(botId);
    const run = (authToken: string) =>
      this.api.setProductoProveedorEstatus(authToken, id, estado);

    try {
      return await run(token);
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 401) {
        this.auth.clearToken(botId);
        token = await this.auth.getToken(botId, true);
        return run(token);
      }
      throw error;
    }
  }

  private formatError(error: unknown): string {
    if (isAxiosError(error)) {
      const status = error.response?.status;
      const data = error.response?.data;
      const detail =
        typeof data === 'string' ? data : JSON.stringify(data ?? error.message);
      return status ? `HTTP ${status}: ${detail}` : detail;
    }
    if (error instanceof Error) return error.message;
    return String(error);
  }
}
