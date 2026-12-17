import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isAxiosError } from 'axios';
import { AuthTokenService } from '../auth/auth-token.service';
import { TaeApiClient } from '../api/tae-api.client';
import {
  BotId,
  listOperationalClienteIds,
  saldoAuthBotForCliente,
} from '../config/bots.config';
import {
  SaldoAsignacionStatus,
  SaldoClientId,
} from './saldo-asignacion.types';

type SaldoTemplate = {
  name: string;
  botId: BotId;
  bags: Array<{
    label: string;
    idMarca: number;
    idRegion: number;
  }>;
  base: Record<string, unknown>;
  /** Si true, se respeta BOT2_ENABLED. */
  optional?: boolean;
};

const OP_REGIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11];
const OP_MARCAS = [1, 6];

function bagsMarcasRegiones(
  marcas: number[],
  regions: number[],
): Array<{ label: string; idMarca: number; idRegion: number }> {
  const bags: Array<{ label: string; idMarca: number; idRegion: number }> = [];
  for (const idMarca of marcas) {
    for (const idRegion of regions) {
      bags.push({
        label: `Marca${idMarca}-R${idRegion}`,
        idMarca,
        idRegion,
      });
    }
  }
  return bags;
}

function buildOperationalSaldoTemplates(): Record<string, SaldoTemplate> {
  const out: Record<string, SaldoTemplate> = {};
  for (const idCliente of listOperationalClienteIds()) {
    const botId = saldoAuthBotForCliente(idCliente);
    if (!botId) continue;
    const key = `cliente${idCliente}`;
    out[key] = {
      name: `Cliente ${idCliente} — BotOP (marcas 1,6 × R1-9,11)`,
      botId,
      bags: bagsMarcasRegiones(OP_MARCAS, OP_REGIONS),
      base: {
        idCliente,
        idCadena: null,
        idSucursal: null,
        idCaja: null,
        nivelBolsa: 1,
        idDeposito: null,
      },
    };
  }
  return out;
}

const TEMPLATES: Record<string, SaldoTemplate> = {
  cliente33: {
    name: 'Cliente 33 — Bot 1',
    botId: 'bot1',
    bags: [
      { label: 'ATT — 6647271614', idMarca: 1, idRegion: 1 },
      { label: 'Marca6-R2', idMarca: 6, idRegion: 2 },
      { label: 'SL200 — 6144639339', idMarca: 6, idRegion: 3 },
      { label: 'PA80 — 7221738872', idMarca: 6, idRegion: 9 },
    ],
    base: {
      idCliente: 33,
      idCadena: null,
      idSucursal: null,
      idCaja: null,
      nivelBolsa: 1,
      idDeposito: null,
    },
  },
  cliente34: {
    name: 'Cliente 34 — Bot 2',
    botId: 'bot2',
    optional: true,
    bags: [{ label: 'CFE', idMarca: 9, idRegion: 11 }],
    base: {
      idCliente: 34,
      idCadena: null,
      idSucursal: null,
      idCaja: null,
      nivelBolsa: 1,
      idDeposito: null,
    },
  },
  ...buildOperationalSaldoTemplates(),
};

@Injectable()
export class SaldoAsignacionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SaldoAsignacionService.name);
  private readonly timers = new Map<SaldoClientId, NodeJS.Timeout>();
  private readonly bagIndex = new Map<SaldoClientId, number>();
  private readonly minIntervalMs: number;
  private readonly maxIntervalMs: number;
  private readonly states = new Map<SaldoClientId, SaldoAsignacionStatus>();

  constructor(
    private readonly auth: AuthTokenService,
    private readonly api: TaeApiClient,
    private readonly config: ConfigService,
  ) {
    this.minIntervalMs = Number(
      this.config.get('SALDO_MIN_INTERVAL_MS') ?? 60_000,
    );
    this.maxIntervalMs = Number(
      this.config.get('SALDO_MAX_INTERVAL_MS') ?? 300_000,
    );

    const bot2Enabled =
      (this.config.get('BOT2_ENABLED') ?? 'false').toLowerCase() === 'true';
    for (const id of Object.keys(TEMPLATES)) {
      const template = TEMPLATES[id];
      this.bagIndex.set(id, 0);
      this.states.set(id, {
        id,
        name: template.name,
        idCliente: Number(template.base.idCliente),
        enabled: !template.optional || bot2Enabled,
        running: false,
        sentCount: 0,
        lastMonto: null,
        lastExecutedAt: null,
        nextRunAt: null,
        lastError: null,
        lastResult: null,
        lastPayload: null,
      });
    }
  }

  onModuleInit(): void {
    const autoStart =
      (this.config.get('SALDO_AUTO_START') ?? 'false').toLowerCase() === 'true';
    if (autoStart) {
      this.startAll();
    }
  }

  onModuleDestroy(): void {
    this.stopAll();
  }

  getAllStatus(): SaldoAsignacionStatus[] {
    const bot2Enabled =
      (this.config.get('BOT2_ENABLED') ?? 'false').toLowerCase() === 'true';
    return Array.from(this.states.values()).map((s) => {
      const template = TEMPLATES[s.id];
      return {
        ...s,
        enabled: !template?.optional || bot2Enabled,
      };
    });
  }

  startAll(): SaldoAsignacionStatus[] {
    for (const id of this.states.keys()) {
      const template = TEMPLATES[id];
      if (template?.optional) {
        const bot2Enabled =
          (this.config.get('BOT2_ENABLED') ?? 'false').toLowerCase() === 'true';
        if (!bot2Enabled) continue;
      }
      try {
        this.start(id);
      } catch (e) {
        this.logger.error(`Start saldo ${id}: ${String(e)}`);
      }
    }
    return this.getAllStatus();
  }

  stopAll(): SaldoAsignacionStatus[] {
    for (const id of this.states.keys()) {
      this.stop(id);
    }
    return this.getAllStatus();
  }

  start(id: SaldoClientId): SaldoAsignacionStatus {
    const state = this.require(id);
    const template = TEMPLATES[id];
    if (template?.optional) {
      const bot2Enabled =
        (this.config.get('BOT2_ENABLED') ?? 'false').toLowerCase() === 'true';
      if (!bot2Enabled) {
        throw new Error(`${id} está en pausa (BOT2_ENABLED=false)`);
      }
    }
    if (state.running) return { ...state };
    state.running = true;
    state.lastError = null;
    this.logger.log(
      `Iniciando asignación saldo ${id} (${template.bags.length} bolsas)`,
    );
    this.scheduleNext(id, true);
    return { ...state };
  }

  stop(id: SaldoClientId): SaldoAsignacionStatus {
    const state = this.require(id);
    state.running = false;
    state.nextRunAt = null;
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    this.logger.log(`Detenida asignación saldo ${id}`);
    return { ...state };
  }

  isKnownClient(id: string): boolean {
    return Object.prototype.hasOwnProperty.call(TEMPLATES, id);
  }

  private require(id: SaldoClientId): SaldoAsignacionStatus {
    const state = this.states.get(id);
    if (!state) throw new Error(`Cliente saldo desconocido: ${id}`);
    return state;
  }

  private randomMonto(): number {
    return Math.floor(Math.random() * (100_000 - 1_000 + 1)) + 1_000;
  }

  private randomDelayMs(): number {
    const min = Math.max(5_000, this.minIntervalMs);
    const max = Math.max(min, this.maxIntervalMs);
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  private scheduleNext(id: SaldoClientId, immediate = false): void {
    const existing = this.timers.get(id);
    if (existing) clearTimeout(existing);

    const state = this.require(id);
    if (!state.running) return;

    const delay = immediate ? 2_000 : this.randomDelayMs();
    state.nextRunAt = new Date(Date.now() + delay).toISOString();

    const timer = setTimeout(() => {
      void this.tick(id);
    }, delay);
    this.timers.set(id, timer);
  }

  private async tick(id: SaldoClientId): Promise<void> {
    const state = this.require(id);
    if (!state.running) return;

    const template = TEMPLATES[id];
    const idx = this.bagIndex.get(id) ?? 0;
    const bag = template.bags[idx % template.bags.length];
    this.bagIndex.set(id, idx + 1);

    const monto = this.randomMonto();
    const payload = {
      ...template.base,
      idMarca: bag.idMarca,
      idRegion: bag.idRegion,
      monto,
    };
    state.lastPayload = payload;
    state.lastMonto = monto;

    try {
      let token = await this.auth.getToken(template.botId);
      const run = async (authToken: string) =>
        this.api.asignarSaldo(authToken, payload);

      let result: unknown;
      try {
        result = await run(token);
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 401) {
          this.auth.clearToken(template.botId);
          token = await this.auth.getToken(template.botId, true);
          result = await run(token);
        } else {
          throw error;
        }
      }

      state.sentCount += 1;
      state.lastExecutedAt = new Date().toISOString();
      state.lastResult = result;
      state.lastError = null;
      this.logger.log(
        `${id} asignarSaldo ok bolsa=${bag.label} marca=${bag.idMarca} region=${bag.idRegion} monto=${monto}`,
      );
    } catch (error) {
      state.lastExecutedAt = new Date().toISOString();
      state.lastError = this.formatError(error);
      this.logger.error(`${id} asignarSaldo: ${state.lastError}`);
    }

    this.scheduleNext(id);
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
