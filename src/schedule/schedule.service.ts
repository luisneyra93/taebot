import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { BotRunnerService } from '../bots/bot-runner.service';
import { SaldoAsignacionService } from '../saldos/saldo-asignacion.service';
import { SwitcherService } from '../switcher/switcher.service';
import { RunStatsService } from '../runs/run-stats.service';
import { SqliteService } from '../storage/sqlite.service';
import { ScheduleConfig, ScheduleStatus } from './schedule.types';

@Injectable()
export class ScheduleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduleService.name);
  private timer: NodeJS.Timeout | null = null;
  private windowActive = false;
  private lastStartedAt: string | null = null;
  private lastStoppedAt: string | null = null;

  private config: ScheduleConfig;

  constructor(
    private readonly bots: BotRunnerService,
    private readonly switcher: SwitcherService,
    private readonly saldos: SaldoAsignacionService,
    private readonly runs: RunStatsService,
    private readonly db: SqliteService,
  ) {
    this.config = this.db.getScheduleConfig();
  }

  onModuleInit(): void {
    // 1s para cortar la ventana casi al segundo (antes era 10s).
    this.timer = setInterval(() => this.tick(), 1_000);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.windowActive) {
      void this.stopWindow('shutdown');
    }
  }

  getStatus(): ScheduleStatus {
    const now = new Date();
    const inWindow = this.isInWindow(now);
    const windowEndsAt = this.windowActive ? this.computeWindowEndsAt(now) : null;
    const remainingSeconds = windowEndsAt
      ? Math.max(0, Math.ceil((windowEndsAt.getTime() - now.getTime()) / 1000))
      : 0;
    return {
      ...this.config,
      rates: { ...this.config.rates },
      inWindow,
      windowActive: this.windowActive,
      lastStartedAt: this.lastStartedAt,
      lastStoppedAt: this.lastStoppedAt,
      nextStartAt: this.nextBoundary(this.config.startTime),
      nextEndAt: this.nextBoundary(this.config.endTime),
      windowEndsAt: windowEndsAt ? windowEndsAt.toISOString() : null,
      remainingSeconds,
      message: this.buildMessage(inWindow),
    };
  }

  update(partial: Partial<ScheduleConfig>): ScheduleStatus {
    if (partial.startTime != null) {
      this.assertTime(partial.startTime);
      this.config.startTime = partial.startTime;
    }
    if (partial.endTime != null) {
      this.assertTime(partial.endTime);
      this.config.endTime = partial.endTime;
    }
    if (partial.rates) {
      if (partial.rates.bot1 != null) {
        this.config.rates.bot1 = Math.max(1, Math.floor(partial.rates.bot1));
      }
      if (partial.rates.bot2 != null) {
        this.config.rates.bot2 = Math.max(1, Math.floor(partial.rates.bot2));
      }
      if (partial.rates.operational != null) {
        this.config.rates.operational = Math.max(
          1,
          Math.floor(partial.rates.operational),
        );
      }
    }
    if (partial.includeSwitcher != null) {
      this.config.includeSwitcher = !!partial.includeSwitcher;
    }
    if (partial.includeSaldos != null) {
      this.config.includeSaldos = !!partial.includeSaldos;
    }
    if (partial.includeOperational != null) {
      this.config.includeOperational = !!partial.includeOperational;
    }
    if (partial.enabled != null) {
      this.config.enabled = !!partial.enabled;
      if (!this.config.enabled && this.windowActive) {
        void this.stopWindow('disabled');
      }
    }

    // Aplicar rates de inmediato (aunque aún no esté en ventana).
    try {
      this.bots.setRate('bot1', this.config.rates.bot1);
    } catch {
      /* ignore */
    }
    try {
      this.bots.setRate('bot2', this.config.rates.bot2);
    } catch {
      // bot2 puede estar deshabilitado
    }
    try {
      this.bots.setOperationalRate(this.config.rates.operational);
    } catch {
      /* ignore */
    }

    this.db.saveScheduleConfig(this.config);
    this.tick();
    return this.getStatus();
  }

  private tick(): void {
    if (!this.config.enabled) {
      if (this.windowActive) void this.stopWindow('disabled');
      return;
    }

    const inWindow = this.isInWindow(new Date());
    if (inWindow && !this.windowActive) {
      void this.startWindow();
    } else if (!inWindow && this.windowActive) {
      void this.stopWindow('window-end');
    }
  }

  private async startWindow(): Promise<void> {
    this.windowActive = true;
    this.lastStartedAt = new Date().toISOString();
    this.logger.log(
      `Ventana programada INICIO ${this.config.startTime}-${this.config.endTime}`,
    );

    try {
      this.bots.setRate('bot1', this.config.rates.bot1);
    } catch (e) {
      this.logger.warn(`Rate bot1: ${String(e)}`);
    }
    try {
      this.bots.setRate('bot2', this.config.rates.bot2);
    } catch {
      /* bot2 pausado */
    }
    try {
      this.bots.setOperationalRate(this.config.rates.operational);
    } catch (e) {
      this.logger.warn(`Rate operational: ${String(e)}`);
    }

    try {
      this.logger.log('Login previo: esperando token de todos los bots');
      await this.bots.warmupForRun({
        includeBot1: true,
        includeBot2: true,
        includeOperational: this.config.includeOperational !== false,
      });
    } catch (e) {
      this.logger.error(`Warmup auth: ${String(e)}`);
    }

    if (!this.windowActive) {
      this.logger.warn('Ventana cerrada durante el login; no se inician bots');
      return;
    }

    this.runs.beginRun('scheduled');

    try {
      this.bots.startReady('bot1');
    } catch (e) {
      this.logger.error(`Start bot1: ${String(e)}`);
    }
    try {
      this.bots.startReady('bot2');
    } catch {
      /* bot2 pausado o sin token */
    }
    if (this.config.includeOperational !== false) {
      try {
        this.bots.startOperationalAll();
      } catch (e) {
        this.logger.error(`Start operational: ${String(e)}`);
      }
    }

    if (this.config.includeSwitcher) {
      try {
        this.switcher.startAll();
      } catch (e) {
        this.logger.error(`Start switcher: ${String(e)}`);
      }
    }
    if (this.config.includeSaldos) {
      try {
        this.saldos.startAll();
      } catch (e) {
        this.logger.error(`Start saldos: ${String(e)}`);
      }
    }
  }

  private async stopWindow(reason: string): Promise<void> {
    this.windowActive = false;
    this.lastStoppedAt = new Date().toISOString();
    this.logger.log(`Ventana programada FIN (${reason})`);

    try {
      this.bots.stop('bot1');
    } catch {
      /* ignore */
    }
    try {
      this.bots.stop('bot2');
    } catch {
      /* ignore */
    }
    try {
      this.bots.stopOperationalAll();
    } catch {
      /* ignore */
    }
    try {
      this.switcher.stopAll();
    } catch {
      /* ignore */
    }
    try {
      this.saldos.stopAll();
    } catch {
      /* ignore */
    }

    this.runs.endRun();
  }

  private isInWindow(now: Date): boolean {
    const minutes = now.getHours() * 60 + now.getMinutes();
    const start = this.toMinutes(this.config.startTime);
    const end = this.toMinutes(this.config.endTime);

    if (start === end) return this.config.enabled; // 24h si iguales
    if (start < end) return minutes >= start && minutes < end;
    // Cruza medianoche: ej. 22:00 - 06:00
    return minutes >= start || minutes < end;
  }

  private toMinutes(hhmm: string): number {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  private assertTime(value: string): void {
    if (!/^\d{2}:\d{2}$/.test(value)) {
      throw new Error(`Hora inválida: ${value}. Usa HH:mm`);
    }
    const [h, m] = value.split(':').map(Number);
    if (h < 0 || h > 23 || m < 0 || m > 59) {
      throw new Error(`Hora inválida: ${value}`);
    }
  }

  private nextBoundary(hhmm: string): string {
    const now = new Date();
    const target = new Date(now);
    const [h, m] = hhmm.split(':').map(Number);
    target.setHours(h, m, 0, 0);
    if (target <= now) target.setDate(target.getDate() + 1);
    return target.toISOString();
  }

  /** Instantánea local en la que termina la ventana activa (hora fin). */
  private computeWindowEndsAt(now: Date): Date {
    const start = this.toMinutes(this.config.startTime);
    const end = this.toMinutes(this.config.endTime);
    const [h, m] = this.config.endTime.split(':').map(Number);
    const target = new Date(now);
    target.setHours(h, m, 0, 0);

    if (start === end) {
      // 24h: el “fin” es el próximo startTime (mañana a la misma hora).
      if (target <= now) target.setDate(target.getDate() + 1);
      return target;
    }
    if (start < end) {
      if (target <= now) target.setDate(target.getDate() + 1);
      return target;
    }
    // Cruza medianoche: si ya pasamos start, el fin es mañana si end ya pasó hoy.
    const minutes = now.getHours() * 60 + now.getMinutes();
    if (minutes >= start && target <= now) {
      target.setDate(target.getDate() + 1);
    }
    return target;
  }

  private buildMessage(inWindow: boolean): string {
    if (!this.config.enabled) return 'Programación desactivada';
    if (this.windowActive) return 'Ventana activa: bots/saldos/switcher en marcha';
    if (inWindow) return 'Dentro de ventana (activando…)';
    return `Fuera de ventana. Próximo inicio ~ ${this.config.startTime}`;
  }
}
