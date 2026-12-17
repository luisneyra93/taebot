import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthTokenService } from '../auth/auth-token.service';
import { TaeApiClient } from '../api/tae-api.client';
import { RunStatsService } from '../runs/run-stats.service';
import { SqliteService } from '../storage/sqlite.service';
import {
  BOT2_FIXED,
  BOT_DEFINITIONS,
  BotId,
  RANDOM_AMOUNTS,
  TX_PROFILES,
  TxProfileId,
  buildTxCycle,
  getBotDefinition,
  getTxProfile,
  isKnownBotId,
  listTxProfileBotIds,
} from '../config/bots.config';
import { BotStatus, CreateTransactionBody, TxProfilesStatus } from './bot.types';
import { isAxiosError } from 'axios';

@Injectable()
export class BotRunnerService implements OnModuleDestroy {
  private readonly logger = new Logger(BotRunnerService.name);
  private readonly timers = new Map<BotId, NodeJS.Timeout>();
  private readonly aborts = new Map<BotId, AbortController>();
  private readonly skuIndex = new Map<BotId, number>();
  private readonly bot2Enabled: boolean;
  private readonly states = new Map<BotId, BotStatus>();
  private activeTxProfileId: TxProfileId;
  private operationalStartGen = 0;
  private readonly inFlight = new Map<BotId, number>();
  private readonly pendingTicks = new Map<BotId, number>();
  private globalInFlight = 0;
  /** Concurrencia acotada: suficiente para cubrir la latencia sin crecer sin límite. */
  private readonly maxInFlightPerBot = 6;
  private readonly maxGlobalInFlight = 480;
  private readonly maxPendingPerBot = 12;

  constructor(
    private readonly auth: AuthTokenService,
    private readonly api: TaeApiClient,
    private readonly config: ConfigService,
    private readonly runs: RunStatsService,
    private readonly db: SqliteService,
  ) {
    this.bot2Enabled =
      (this.config.get('BOT2_ENABLED') ?? 'false').toLowerCase() === 'true';

    this.activeTxProfileId = this.db.getActiveTxProfileId();
    const rates = this.db.getBotRates();
    const schedule = this.db.getScheduleConfig();
    const profile = getTxProfile(this.activeTxProfileId);

    for (const def of BOT_DEFINITIONS) {
      const enabled = def.optional ? this.bot2Enabled : true;
      let rate = 6;
      if (def.id === 'bot1') {
        rate = schedule.rates?.bot1 ?? rates.bot1 ?? 6;
      } else if (def.id === 'bot2') {
        rate = schedule.rates?.bot2 ?? rates.bot2 ?? 6;
      } else {
        rate = schedule.rates?.operational ?? rates.operational ?? rates.bot1 ?? 6;
      }

      const name =
        def.kind === 'tx-profile' && (def.id === 'bot1' || def.id.startsWith('op'))
          ? `${def.name} — ${profile.name}`
          : def.name;

      this.states.set(def.id, {
        id: def.id,
        name,
        enabled,
        running: false,
        ratePerMinute: rate,
        sentCount: 0,
        lastError: null,
        lastResult: null,
        lastPayload: null,
        lastSentAt: null,
      });
      if (def.kind === 'tx-profile') {
        this.skuIndex.set(def.id, 0);
      }
    }
  }

  getTxProfiles(): TxProfilesStatus {
    const active = getTxProfile(this.activeTxProfileId);
    return {
      activeId: active.id,
      profiles: TX_PROFILES.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        products: p.products.map((prod) => ({
          id: prod.id,
          label: prod.label,
          referencia: prod.referencia,
          skus: prod.skus.map((s) => ({ ...s })),
        })),
      })),
    };
  }

  setTxProfile(id: string): TxProfilesStatus {
    const profile = getTxProfile(id);
    if (profile.id !== id) {
      throw new Error(`Perfil de transacciones desconocido: ${id}`);
    }
    const running = listTxProfileBotIds().some(
      (botId) => this.states.get(botId)?.running,
    );
    if (running) {
      throw new Error(
        'Detén los bots de transacciones (bot1 / operacionales) antes de cambiar el perfil',
      );
    }
    this.activeTxProfileId = profile.id;
    this.db.saveActiveTxProfileId(profile.id);
    for (const botId of listTxProfileBotIds()) {
      this.skuIndex.set(botId, 0);
      const state = this.states.get(botId);
      const def = getBotDefinition(botId);
      if (state && def) {
        state.name = `${def.name} — ${profile.name}`;
      }
    }
    this.logger.log(`Perfil TX activo: ${profile.id} (${profile.name})`);
    return this.getTxProfiles();
  }

  onModuleDestroy(): void {
    for (const id of this.states.keys()) {
      this.stop(id);
    }
  }

  getAllStatus(): BotStatus[] {
    return Array.from(this.states.values()).map((s) => ({ ...s }));
  }

  getStatus(botId: BotId): BotStatus {
    return { ...this.requireState(botId) };
  }

  /** Ids de bots operacionales (op*). */
  listOperationalIds(): BotId[] {
    return BOT_DEFINITIONS.filter((b) => b.id.startsWith('op')).map((b) => b.id);
  }

  setRate(botId: BotId, ratePerMinute: number): BotStatus {
    if (!Number.isFinite(ratePerMinute) || ratePerMinute < 1) {
      throw new Error('ratePerMinute debe ser >= 1');
    }
    const state = this.requireState(botId);
    state.ratePerMinute = Math.floor(ratePerMinute);
    this.persistRates();
    if (state.running) {
      this.startTicker(botId);
    }
    return this.getStatus(botId);
  }

  /** Aplica el mismo rate a todos los bots operacionales. */
  setOperationalRate(ratePerMinute: number): BotStatus[] {
    const rate = Math.max(1, Math.floor(ratePerMinute));
    for (const id of this.listOperationalIds()) {
      const state = this.states.get(id);
      if (!state) continue;
      state.ratePerMinute = rate;
      if (state.running) this.startTicker(id);
    }
    this.persistRates();
    return this.listOperationalIds().map((id) => this.getStatus(id));
  }

  async warmupForRun(options: {
    includeBot1?: boolean;
    includeBot2?: boolean;
    includeOperational?: boolean;
  }): Promise<void> {
    const ids: BotId[] = [];
    if (options.includeBot1 !== false) ids.push('bot1');
    if (options.includeBot2 !== false && this.bot2Enabled) ids.push('bot2');
    if (options.includeOperational !== false) {
      ids.push(...this.listOperationalIds());
    }
    const result = await this.auth.warmup(ids);
    for (const fail of result.failed) {
      const state = this.states.get(fail.id);
      if (state) state.lastError = fail.error;
    }
  }

  async start(botId: BotId): Promise<BotStatus> {
    const state = this.requireState(botId);
    if (!state.enabled) {
      throw new Error(`${botId} está en pausa (BOT2_ENABLED=false)`);
    }
    if (state.running) return this.getStatus(botId);
    try {
      await this.auth.getToken(botId);
    } catch (error) {
      state.lastError =
        error instanceof Error ? error.message : String(error);
      throw error;
    }
    if (state.running) return this.getStatus(botId);
    this.runs.ensureManualRun();
    state.running = true;
    state.lastError = null;
    this.aborts.set(botId, new AbortController());
    this.logger.log(`Iniciando ${botId} @ ${state.ratePerMinute}/min`);
    this.startTicker(botId);
    return this.getStatus(botId);
  }

  /** Arranca sin esperar login: el token ya debe estar en caché. */
  startReady(botId: BotId): BotStatus {
    const state = this.requireState(botId);
    if (!state.enabled) {
      throw new Error(`${botId} está en pausa (BOT2_ENABLED=false)`);
    }
    if (state.running) return this.getStatus(botId);
    if (!this.auth.hasToken(botId)) {
      throw new Error(`${botId} sin token; warmup incompleto`);
    }
    this.runs.ensureManualRun();
    state.running = true;
    state.lastError = null;
    this.aborts.set(botId, new AbortController());
    this.logger.log(`Iniciando ${botId} @ ${state.ratePerMinute}/min`);
    this.startTicker(botId);
    return this.getStatus(botId);
  }

  stop(botId: BotId): BotStatus {
    const state = this.requireState(botId);
    state.running = false;
    this.pendingTicks.delete(botId);
    this.clearTicker(botId);
    const abort = this.aborts.get(botId);
    if (abort) {
      abort.abort();
      this.aborts.delete(botId);
    }
    this.logger.log(`Detenido ${botId} (timer + peticiones en vuelo canceladas)`);
    const anyRunning = Array.from(this.states.values()).some((s) => s.running);
    if (!anyRunning) {
      this.runs.endRun();
    }
    return this.getStatus(botId);
  }

  startOperationalAll(): BotStatus[] {
    const ids = this.listOperationalIds();
    this.operationalStartGen += 1;
    for (const id of ids) {
      try {
        this.startReady(id);
      } catch (e) {
        this.logger.error(`Start ${id}: ${String(e)}`);
      }
    }
    return ids.map((id) => this.getStatus(id));
  }

  stopOperationalAll(): BotStatus[] {
    this.operationalStartGen += 1;
    for (const id of this.listOperationalIds()) {
      this.stop(id);
    }
    return this.listOperationalIds().map((id) => this.getStatus(id));
  }

  assertBotId(id: string): BotId {
    if (!isKnownBotId(id)) throw new Error(`Bot desconocido: ${id}`);
    return id;
  }

  private persistRates(): void {
    const bot1 = this.states.get('bot1')?.ratePerMinute ?? 6;
    const bot2 = this.states.get('bot2')?.ratePerMinute ?? 6;
    const op = this.listOperationalIds()[0];
    const operational = this.states.get(op)?.ratePerMinute ?? bot1;
    this.db.saveBotRates({ bot1, bot2, operational });
  }

  private requireState(botId: BotId): BotStatus {
    const state = this.states.get(botId);
    if (!state) throw new Error(`Bot desconocido: ${botId}`);
    return state;
  }

  private clearTicker(botId: BotId): void {
    const timer = this.timers.get(botId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(botId);
    }
  }

  private startTicker(botId: BotId): void {
    this.clearTicker(botId);
    const state = this.requireState(botId);
    if (!state.running) return;

    const everyMs = Math.max(1, Math.floor(60000 / state.ratePerMinute));
    void this.tick(botId);
    const timer = setInterval(() => {
      void this.tick(botId);
    }, everyMs);
    this.timers.set(botId, timer);
  }

  private async tick(botId: BotId): Promise<void> {
    const state = this.requireState(botId);
    if (!state.running) return;
    const signal = this.aborts.get(botId)?.signal;
    if (!signal || signal.aborted) return;

    const flying = this.inFlight.get(botId) ?? 0;
    if (flying >= this.maxInFlightPerBot || this.globalInFlight >= this.maxGlobalInFlight) {
      const queued = this.pendingTicks.get(botId) ?? 0;
      if (queued < this.maxPendingPerBot) {
        this.pendingTicks.set(botId, queued + 1);
      }
      return;
    }
    this.inFlight.set(botId, flying + 1);
    this.globalInFlight += 1;

    try {
      const { result, monto, externalId } = await this.sendOne(botId, signal);
      if (!this.requireState(botId).running || signal.aborted) return;
      state.sentCount += 1;
      state.lastResult = this.summarizeResult(result);
      state.lastError = null;
      state.lastSentAt = new Date().toISOString();
      const { codigo, message } = this.extractOutcome(result);
      this.runs.recordOutcome({
        botId,
        monto,
        externalId,
        codigo,
        message,
      });
    } catch (error) {
      if (!this.requireState(botId).running || signal.aborted) return;
      if (this.isAbortError(error)) return;
      const message = this.formatError(error);
      state.lastError = message;
      this.runs.recordError(botId, message);
      if (state.ratePerMinute <= 60) {
        this.logger.error(`${botId}: ${message}`);
      } else if (state.sentCount % 50 === 0) {
        this.logger.error(`${botId}: ${message}`);
      }
    } finally {
      this.inFlight.set(botId, Math.max(0, (this.inFlight.get(botId) ?? 1) - 1));
      this.globalInFlight = Math.max(0, this.globalInFlight - 1);
      const queued = this.pendingTicks.get(botId) ?? 0;
      if (queued > 0 && this.requireState(botId).running) {
        this.pendingTicks.set(botId, queued - 1);
        void this.tick(botId);
      }
    }
  }

  private summarizeResult(result: unknown): unknown {
    if (!result || typeof result !== 'object') return result ?? null;
    const r = result as Record<string, unknown>;
    return {
      codigo: r.codigo ?? null,
      message: r.message ?? r.mensaje ?? r.mensajeError ?? null,
    };
  }

  private extractOutcome(result: unknown): { codigo: string; message: string } {
    if (!result || typeof result !== 'object') {
      return { codigo: '??', message: String(result ?? '') };
    }
    const r = result as Record<string, unknown>;
    const nested =
      r.respuestaSaleRequest && typeof r.respuestaSaleRequest === 'object'
        ? (r.respuestaSaleRequest as Record<string, unknown>)
        : null;
    const data =
      r.data && typeof r.data === 'object'
        ? (r.data as Record<string, unknown>)
        : null;
    const codigo = String(
      r.codigo ??
        nested?.codigo ??
        data?.codigo ??
        r.Codigo ??
        nested?.Codigo ??
        data?.Codigo ??
        '??',
    );
    let message = String(
      r.mensajeError ??
        r.mensaje ??
        r.descripcion ??
        nested?.mensajeError ??
        nested?.mensaje ??
        nested?.descripcion ??
        data?.mensajeError ??
        data?.mensaje ??
        '',
    );
    if (!message.trim()) {
      try {
        message = JSON.stringify(result).slice(0, 240);
      } catch {
        message = '(sin mensaje)';
      }
    }
    return { codigo, message };
  }

  private async sendOne(
    botId: BotId,
    signal: AbortSignal,
  ): Promise<{ result: unknown; monto: number; externalId: string }> {
    let token = await this.auth.getToken(botId);

    // Un solo id por intento de envío: reintentos 401/red reutilizan el mismo
    // idExterna (no regenerar; evita dobles si el primer POST sí llegó al API).
    const idExterna = this.db.nextExternalId();
    const run = async (authToken: string) => {
      const body = this.buildBody(botId, idExterna);
      this.requireState(botId).lastPayload = body;
      const state = this.requireState(botId);
      if (state.ratePerMinute <= 60) {
        this.logger.log(
          `${botId} POST /transacciones/transaccion idExterna=${idExterna} monto=${body.monto}`,
        );
      }
      const result = await this.api.createTransaction(authToken, body, signal);
      return { result, monto: body.monto, externalId: idExterna };
    };

    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await run(token);
      } catch (error) {
        lastError = error;
        if (this.isAbortError(error) || signal.aborted) throw error;
        if (isAxiosError(error) && error.response?.status === 401) {
          this.auth.clearToken(botId);
          token = await this.auth.getToken(botId, true);
          continue;
        }
        if (attempt < 2 && this.isTransientNetworkError(error)) {
          await this.delay(250 * (attempt + 1));
          continue;
        }
        throw error;
      }
    }
    throw lastError;
  }

  private isTransientNetworkError(error: unknown): boolean {
    const message = this.formatError(error);
    return /TLS connection|socket hang up|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|socket disconnected|EPIPE/i.test(
      message,
    );
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private buildBody(botId: BotId, idExterna: string): CreateTransactionBody {
    const def = getBotDefinition(botId);
    if (def?.kind === 'tx-profile') {
      const cycle = buildTxCycle(getTxProfile(this.activeTxProfileId));
      const idx = this.skuIndex.get(botId) ?? 0;
      const item = cycle[idx % cycle.length];
      this.skuIndex.set(botId, idx + 1);
      return {
        referencia: item.referencia,
        sku: item.sku,
        nip: '',
        esFavorito: 0,
        monto: item.monto,
        idExterna,
      };
    }

    const monto =
      RANDOM_AMOUNTS[Math.floor(Math.random() * RANDOM_AMOUNTS.length)];
    return {
      ...BOT2_FIXED,
      monto,
      idExterna,
    };
  }

  private isAbortError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const err = error as { code?: string; name?: string; message?: string };
    return (
      err.code === 'ERR_CANCELED' ||
      err.name === 'CanceledError' ||
      err.name === 'AbortError' ||
      /aborted|canceled|cancelled/i.test(String(err.message ?? ''))
    );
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
