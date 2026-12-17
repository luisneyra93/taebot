import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'fs';
import { dirname, join } from 'path';
import { DatabaseSync } from 'node:sqlite';
import { ScheduleConfig } from '../schedule/schedule.types';
import { RunStats } from '../runs/run-stats.types';
import {
  SwitcherHistoryEntry,
  SwitcherPairId,
  SwitcherPersistedState,
} from '../switcher/switcher.types';
import {
  BotId,
  DEFAULT_TX_PROFILE_ID,
  TxProfileId,
  getTxProfile,
} from '../config/bots.config';

export type BotRates = Record<BotId, number>;

const DEFAULT_SCHEDULE: ScheduleConfig = {
  enabled: false,
  startTime: '09:00',
  endTime: '18:00',
  rates: { bot1: 6, bot2: 6, operational: 6 },
  includeSwitcher: true,
  includeSaldos: true,
  includeOperational: true,
};

const DEFAULT_RATES: BotRates = { bot1: 6, bot2: 6, operational: 6 };

const DEFAULT_SWITCHER: SwitcherPersistedState = {
  pairs: { pa: 85, tae: 86, att: 87, servicios: 25 },
};

@Injectable()
export class SqliteService implements OnModuleDestroy {
  private readonly logger = new Logger(SqliteService.name);
  private readonly dbPath: string;
  private readonly db: DatabaseSync;

  constructor() {
    const dataDir = join(process.cwd(), 'data');
    if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });
    this.dbPath = join(dataDir, 'taebot.sqlite');
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.initSchema();
    this.migrateLegacySwitcherJson();
    this.logger.log(`SQLite listo: ${this.dbPath}`);
  }

  onModuleDestroy(): void {
    try {
      this.db.close();
    } catch {
      /* already closed */
    }
  }

  getDbPath(): string {
    return this.dbPath;
  }

  // ── settings (JSON kv) ───────────────────────────────────────────

  getSetting<T>(key: string, fallback: T): T {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get(key) as { value: string } | undefined;
    if (!row?.value) return fallback;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return fallback;
    }
  }

  setSetting(key: string, value: unknown): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, JSON.stringify(value), now);
  }

  getScheduleConfig(): ScheduleConfig {
    const raw = this.getSetting<Partial<ScheduleConfig>>(
      'schedule.config',
      {},
    );
    return {
      ...DEFAULT_SCHEDULE,
      ...raw,
      rates: {
        bot1: Number(raw.rates?.bot1 ?? DEFAULT_SCHEDULE.rates.bot1) || 6,
        bot2: Number(raw.rates?.bot2 ?? DEFAULT_SCHEDULE.rates.bot2) || 6,
        operational:
          Number(
            raw.rates?.operational ??
              raw.rates?.bot1 ??
              DEFAULT_SCHEDULE.rates.operational,
          ) || 6,
      },
      includeOperational:
        raw.includeOperational != null
          ? !!raw.includeOperational
          : DEFAULT_SCHEDULE.includeOperational,
    };
  }

  saveScheduleConfig(config: ScheduleConfig): void {
    this.setSetting('schedule.config', config);
  }

  getBotRates(): BotRates {
    const raw = this.getSetting<Partial<BotRates>>('bots.rates', {});
    return {
      bot1: Math.max(1, Math.floor(Number(raw.bot1 ?? DEFAULT_RATES.bot1) || 6)),
      bot2: Math.max(1, Math.floor(Number(raw.bot2 ?? DEFAULT_RATES.bot2) || 6)),
      operational: Math.max(
        1,
        Math.floor(
          Number(raw.operational ?? raw.bot1 ?? DEFAULT_RATES.operational) || 6,
        ),
      ),
    };
  }

  saveBotRates(rates: BotRates): void {
    this.setSetting('bots.rates', {
      bot1: Math.max(1, Math.floor(Number(rates.bot1) || 6)),
      bot2: Math.max(1, Math.floor(Number(rates.bot2) || 6)),
      operational: Math.max(
        1,
        Math.floor(Number(rates.operational ?? rates.bot1) || 6),
      ),
    });
  }

  getActiveTxProfileId(): TxProfileId {
    const raw = this.getSetting<string | null>('tx.profileId', null);
    return getTxProfile(raw).id;
  }

  saveActiveTxProfileId(id: TxProfileId): void {
    this.setSetting('tx.profileId', getTxProfile(id).id);
  }

  /**
   * idExterna único por intento. No usa contador local: el API solo valida
   * ExternalId en la tabla viva (no en histórico), así un consecutivo que se
   * reinicia tras corte/clon de SQLite puede chocar y “ocultar” el 00 viejo.
   * UUID sin guiones no depende de estado fácil de resetear ni de instancia.
   */
  nextExternalId(): string {
    const unique = randomUUID().replace(/-/g, '').toUpperCase();
    return `TBOT${unique}`;
  }

  // ── switcher ─────────────────────────────────────────────────────

  getSwitcherPairs(): SwitcherPersistedState {
    const rows = this.db
      .prepare('SELECT id, active_id FROM switcher_pairs')
      .all() as Array<{ id: string; active_id: number }>;
    if (!rows.length) return { ...DEFAULT_SWITCHER, pairs: { ...DEFAULT_SWITCHER.pairs } };

    const pairs = { ...DEFAULT_SWITCHER.pairs };
    for (const row of rows) {
      if (row.id in pairs) {
        pairs[row.id as SwitcherPairId] = Number(row.active_id);
      }
    }
    return { pairs };
  }

  saveSwitcherPairs(state: SwitcherPersistedState): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO switcher_pairs (id, active_id, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET active_id = excluded.active_id, updated_at = excluded.updated_at`,
    );
    this.db.exec('BEGIN');
    try {
      for (const [id, activeId] of Object.entries(state.pairs)) {
        stmt.run(id, activeId, now);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw error;
    }
  }

  appendSwitcherHistory(entry: SwitcherHistoryEntry, maxKeep = 100): void {
    this.db
      .prepare(
        `INSERT INTO switcher_history (at, pair_id, from_id, to_id, ok, error)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.at,
        entry.pairId,
        entry.fromId,
        entry.toId,
        entry.ok ? 1 : 0,
        entry.error ?? null,
      );

    // Mantener solo los últimos N por par
    this.db
      .prepare(
        `DELETE FROM switcher_history
         WHERE id NOT IN (
           SELECT id FROM switcher_history
           WHERE pair_id = ?
           ORDER BY at DESC, id DESC
           LIMIT ?
         ) AND pair_id = ?`,
      )
      .run(entry.pairId, maxKeep, entry.pairId);
  }

  getSwitcherHistory(limit = 100): SwitcherHistoryEntry[] {
    const rows = this.db
      .prepare(
        `SELECT at, pair_id, from_id, to_id, ok, error
         FROM switcher_history
         ORDER BY at DESC, id DESC
         LIMIT ?`,
      )
      .all(limit) as Array<{
      at: string;
      pair_id: string;
      from_id: number;
      to_id: number;
      ok: number;
      error: string | null;
    }>;

    return rows.map((r) => ({
      at: r.at,
      pairId: r.pair_id as SwitcherPairId,
      fromId: r.from_id,
      toId: r.to_id,
      ok: !!r.ok,
      ...(r.error ? { error: r.error } : {}),
    }));
  }

  getSwitcherHistoryForPair(
    pairId: SwitcherPairId,
    limit = 100,
  ): SwitcherHistoryEntry[] {
    const rows = this.db
      .prepare(
        `SELECT at, pair_id, from_id, to_id, ok, error
         FROM switcher_history
         WHERE pair_id = ?
         ORDER BY at DESC, id DESC
         LIMIT ?`,
      )
      .all(pairId, limit) as Array<{
      at: string;
      pair_id: string;
      from_id: number;
      to_id: number;
      ok: number;
      error: string | null;
    }>;

    return rows.map((r) => ({
      at: r.at,
      pairId: r.pair_id as SwitcherPairId,
      fromId: r.from_id,
      toId: r.to_id,
      ok: !!r.ok,
      ...(r.error ? { error: r.error } : {}),
    }));
  }

  // ── runs ─────────────────────────────────────────────────────────

  saveRun(run: RunStats): void {
    this.db
      .prepare(
        `INSERT INTO runs (id, mode, started_at, ended_at, active, stats_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           ended_at = excluded.ended_at,
           active = excluded.active,
           stats_json = excluded.stats_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        run.id,
        run.mode,
        run.startedAt,
        run.endedAt,
        run.active ? 1 : 0,
        JSON.stringify(run),
        new Date().toISOString(),
      );
  }

  loadRunHistory(max = 20): RunStats[] {
    const rows = this.db
      .prepare(
        `SELECT stats_json FROM runs
         WHERE active = 0
         ORDER BY started_at DESC
         LIMIT ?`,
      )
      .all(max) as Array<{ stats_json: string }>;

    const out: RunStats[] = [];
    for (const row of rows) {
      try {
        out.push(JSON.parse(row.stats_json) as RunStats);
      } catch {
        /* skip corrupt */
      }
    }
    return out;
  }

  loadActiveRun(): RunStats | null {
    const row = this.db
      .prepare(
        `SELECT stats_json FROM runs WHERE active = 1 ORDER BY started_at DESC LIMIT 1`,
      )
      .get() as { stats_json: string } | undefined;
    if (!row?.stats_json) return null;
    try {
      const run = JSON.parse(row.stats_json) as RunStats;
      // Tras reinicio, una corrida “activa” ya no lo está.
      run.active = false;
      if (!run.endedAt) run.endedAt = new Date().toISOString();
      this.saveRun(run);
      return run;
    } catch {
      return null;
    }
  }

  trimRunHistory(max = 20): void {
    this.db
      .prepare(
        `DELETE FROM runs WHERE id NOT IN (
           SELECT id FROM runs ORDER BY started_at DESC LIMIT ?
         )`,
      )
      .run(max);
  }

  // ── internals ────────────────────────────────────────────────────

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS switcher_pairs (
        id TEXT PRIMARY KEY,
        active_id INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS switcher_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT NOT NULL,
        pair_id TEXT NOT NULL,
        from_id INTEGER NOT NULL,
        to_id INTEGER NOT NULL,
        ok INTEGER NOT NULL,
        error TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_switcher_history_pair_at
        ON switcher_history (pair_id, at DESC);

      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        active INTEGER NOT NULL,
        stats_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_runs_started
        ON runs (started_at DESC);
    `);
  }

  /** Migra data/switcher-state.json → SQLite una sola vez. */
  private migrateLegacySwitcherJson(): void {
    const existing = this.db
      .prepare('SELECT COUNT(*) AS n FROM switcher_pairs')
      .get() as { n: number };
    if (existing.n > 0) return;

    const legacyPath = join(process.cwd(), 'data', 'switcher-state.json');
    let state = DEFAULT_SWITCHER;

    if (existsSync(legacyPath)) {
      try {
        const raw = JSON.parse(readFileSync(legacyPath, 'utf8')) as Partial<
          SwitcherPersistedState
        > & { pairs?: Record<string, number> };
        if (raw.pairs) {
          state = {
            pairs: {
              pa: this.mapLegacyId(Number(raw.pairs.pa ?? 85), { 21: 85, 22: 88 }, 85),
              tae: this.mapLegacyId(Number(raw.pairs.tae ?? 86), { 23: 86, 24: 89 }, 86),
              att: this.mapLegacyId(Number(raw.pairs.att ?? 87), { 19: 87, 20: 90 }, 87),
              servicios:
                Number(raw.pairs.servicios) === 13 ||
                Number(raw.pairs.servicios) === 11
                  ? 25
                  : Number(raw.pairs.servicios ?? 25),
            },
          };
          this.logger.log(`Migrado switcher desde ${legacyPath}`);
        }
      } catch (error) {
        this.logger.warn(
          `No se pudo migrar switcher-state.json: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }

      try {
        renameSync(legacyPath, `${legacyPath}.migrated`);
      } catch {
        /* ignore */
      }
    }

    this.saveSwitcherPairs(state);

    // Sembrar defaults de schedule/rates si no existen
    if (!this.getSetting('schedule.config', null as ScheduleConfig | null)) {
      this.saveScheduleConfig(DEFAULT_SCHEDULE);
    }
    if (!this.getSetting('bots.rates', null as BotRates | null)) {
      this.saveBotRates(DEFAULT_RATES);
    }
  }

  private mapLegacyId(
    value: number,
    legacyMap: Record<number, number>,
    fallback: number,
  ): number {
    if (legacyMap[value] != null) return legacyMap[value];
    return Number.isFinite(value) ? value : fallback;
  }
}
