import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TaeApiClient } from '../api/tae-api.client';
import {
  BOTOP_DEFAULT_PASSWORD,
  BotId,
  getBotDefinition,
} from '../config/bots.config';
import { SqliteService } from '../storage/sqlite.service';

const TOKEN_STORE_KEY = 'auth.tokens';

@Injectable()
export class AuthTokenService {
  private readonly logger = new Logger(AuthTokenService.name);
  private readonly tokens = new Map<BotId, string>();
  /** Un solo login en vuelo por bot. */
  private readonly inflight = new Map<BotId, Promise<string>>();
  private loginSlots = 0;
  private readonly loginWaiters: Array<() => void> = [];
  private readonly maxConcurrentLogins = 10;

  constructor(
    private readonly api: TaeApiClient,
    private readonly config: ConfigService,
    private readonly db: SqliteService,
  ) {
    const saved = this.db.getSetting<Record<string, string>>(TOKEN_STORE_KEY, {});
    for (const [id, token] of Object.entries(saved || {})) {
      if (token) this.tokens.set(id, token);
    }
    if (this.tokens.size) {
      this.logger.log(`Tokens restaurados: ${this.tokens.size}`);
    }
  }

  hasToken(botId: BotId): boolean {
    return this.tokens.has(botId);
  }

  /**
   * Inicia sesión de todos los bots que aún no tienen token.
   * Reutiliza tokens en memoria / SQLite; no vuelve a loguear si ya hay uno.
   */
  async warmup(botIds: BotId[]): Promise<{ ok: BotId[]; failed: Array<{ id: BotId; error: string }> }> {
    const unique = [...new Set(botIds)];
    const missing = unique.filter((id) => !this.tokens.has(id));
    this.logger.log(
      `Warmup auth: ${unique.length} bots, ${unique.length - missing.length} con token, ${missing.length} por login`,
    );

    const failed: Array<{ id: BotId; error: string }> = [];
    const loginOne = async (id: BotId) => {
      try {
        await this.getToken(id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failed.push({ id, error: message });
        this.logger.error(`Warmup login ${id}: ${message}`);
      }
    };

    await Promise.all(missing.map((id) => loginOne(id)));

    if (failed.length) {
      const retry = failed.splice(0, failed.length).map((f) => f.id);
      this.logger.warn(`Reintentando login de ${retry.length} bots`);
      await Promise.all(retry.map((id) => loginOne(id)));
    }

    const ok = unique.filter((id) => this.tokens.has(id));
    this.logger.log(`Warmup auth listo: ${ok.length}/${unique.length} con token`);
    return { ok, failed };
  }

  async getToken(botId: BotId, forceRefresh = false): Promise<string> {
    if (!forceRefresh) {
      const cached = this.tokens.get(botId);
      if (cached) return cached;
      const pending = this.inflight.get(botId);
      if (pending) return pending;
    }

    const job = this.login(botId);
    this.inflight.set(botId, job);
    try {
      return await job;
    } finally {
      if (this.inflight.get(botId) === job) {
        this.inflight.delete(botId);
      }
    }
  }

  clearToken(botId: BotId): void {
    this.tokens.delete(botId);
    this.persist();
  }

  private persist(): void {
    const obj: Record<string, string> = {};
    for (const [id, token] of this.tokens.entries()) {
      obj[id] = token;
    }
    this.db.setSetting(TOKEN_STORE_KEY, obj);
  }

  private async login(botId: BotId): Promise<string> {
    const def = getBotDefinition(botId);
    if (!def) throw new Error(`Bot desconocido: ${botId}`);

    const { username, password } = this.resolveCredentials(def);

    await this.acquireLoginSlot();
    try {
      this.logger.log(`Login ${botId} (${username})`);
      const result = await this.api.login(username, password);
      if (!result?.token) {
        throw new Error(`Login fallido para ${botId}: sin token`);
      }
      this.tokens.set(botId, result.token);
      this.persist();
      return result.token;
    } finally {
      this.releaseLoginSlot();
    }
  }

  private acquireLoginSlot(): Promise<void> {
    if (this.loginSlots < this.maxConcurrentLogins) {
      this.loginSlots += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.loginWaiters.push(() => {
        this.loginSlots += 1;
        resolve();
      });
    });
  }

  private releaseLoginSlot(): void {
    this.loginSlots = Math.max(0, this.loginSlots - 1);
    const next = this.loginWaiters.shift();
    if (next) next();
  }

  private resolveCredentials(def: {
    id: BotId;
    username?: string;
    password?: string;
    usernameEnv?: string;
    passwordEnv?: string;
  }): { username: string; password: string } {
    if (def.username) {
      const password =
        this.config.get<string>('BOTOP_PASSWORD')?.trim() ||
        def.password ||
        BOTOP_DEFAULT_PASSWORD;
      return { username: def.username, password };
    }

    const username = this.config.get<string>(def.usernameEnv ?? '', '')?.trim();
    const password =
      this.config.get<string>(def.passwordEnv ?? '', '') ||
      (def.id === 'bot1' || def.id === 'bot2'
        ? 'P@ssw0rd.'
        : BOTOP_DEFAULT_PASSWORD);

    if (!username) {
      throw new Error(`Falta ${def.usernameEnv} en .env para ${def.id}`);
    }
    return { username, password };
  }
}
