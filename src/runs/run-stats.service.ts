import { Injectable, Logger } from '@nestjs/common';
import { BotId } from '../config/bots.config';
import { SqliteService } from '../storage/sqlite.service';
import {
  emptyBotTotals,
  RunMode,
  RunOutcome,
  RunStats,
  RunsOverview,
} from './run-stats.types';

@Injectable()
export class RunStatsService {
  private readonly logger = new Logger(RunStatsService.name);
  private current: RunStats | null = null;
  private readonly history: RunStats[] = [];
  private readonly maxHistory = 20;
  private readonly maxOutcomes = 1500;
  private outcomesSinceFlush = 0;

  constructor(private readonly db: SqliteService) {
    const closedActive = this.db.loadActiveRun();
    if (closedActive) {
      this.history.unshift(closedActive);
      this.logger.log(
        `Corrida activa recuperada como cerrada: ${closedActive.id}`,
      );
    }
    for (const run of this.db.loadRunHistory(this.maxHistory)) {
      if (!this.history.some((h) => h.id === run.id)) {
        this.history.push(run);
      }
    }
    if (this.history.length > this.maxHistory) {
      this.history.length = this.maxHistory;
    }
  }

  getOverview(): RunsOverview {
    return {
      current: this.current ? this.clone(this.current) : null,
      history: this.history.map((r) => this.cloneSummary(r)),
    };
  }

  getRun(runId: string): RunStats | null {
    if (this.current?.id === runId) return this.clone(this.current);
    const found = this.history.find((r) => r.id === runId);
    return found ? this.clone(found) : null;
  }

  /** Inicia corrida nueva. Si ya hay una activa, la cierra primero. */
  beginRun(mode: RunMode): RunStats {
    if (this.current?.active) {
      this.endRun();
    }
    this.current = {
      id: `${mode}-${Date.now()}`,
      mode,
      startedAt: new Date().toISOString(),
      endedAt: null,
      active: true,
      txCount: 0,
      totalMonto: 0,
      okCount: 0,
      rejectCount: 0,
      errorCount: 0,
      byCodigo: {},
      byBot: {},
      outcomes: [],
    };
    this.outcomesSinceFlush = 0;
    this.db.saveRun(this.clone(this.current));
    return this.clone(this.current);
  }

  /** Asegura corrida activa (manual): crea una si no existe. */
  ensureManualRun(): RunStats {
    if (this.current?.active) return this.clone(this.current);
    return this.beginRun('manual');
  }

  /** @deprecated usar recordOutcome */
  recordTransaction(botId: BotId, monto: number): void {
    this.recordOutcome({
      botId,
      monto,
      externalId: '',
      codigo: '00',
      message: '',
    });
  }

  recordOutcome(input: {
    botId: BotId;
    monto: number;
    externalId: string;
    codigo: string;
    message?: string;
  }): void {
    if (!this.current?.active) {
      this.beginRun('manual');
    }
    if (!this.current) return;

    const codigo = String(input.codigo ?? '').trim() || '??';
    // Cualquier código de negocio cuenta (00, NA, 01, 02, …).
    // Solo HTTP_ERROR queda fuera del conteo de enviadas.
    const ok = this.isBusinessCodigo(codigo);
    const amount = Number(input.monto) || 0;

    this.current.txCount += 1;
    this.current.totalMonto += amount;
    this.current.byCodigo[codigo] = (this.current.byCodigo[codigo] || 0) + 1;
    if (!this.current.byBot[input.botId]) {
      this.current.byBot[input.botId] = emptyBotTotals();
    }
    this.current.byBot[input.botId].txCount += 1;
    this.current.byBot[input.botId].totalMonto += amount;

    if (ok) {
      this.current.okCount += 1;
      this.current.byBot[input.botId].okCount += 1;
    } else {
      this.current.rejectCount += 1;
      this.current.byBot[input.botId].rejectCount += 1;
    }

    if (this.current.outcomes.length < this.maxOutcomes) {
      const outcome: RunOutcome = {
        botId: input.botId,
        externalId: input.externalId || '—',
        monto: amount,
        codigo,
        message: input.message || '',
        at: new Date().toISOString(),
        ok,
      };
      this.current.outcomes.push(outcome);
    }

    this.outcomesSinceFlush += 1;
    if (this.outcomesSinceFlush >= 25) {
      this.outcomesSinceFlush = 0;
      this.db.saveRun(this.clone(this.current));
    }
  }

  /** 00, NA, 01, 02, etc. — cualquier respuesta de negocio válida. */
  private isBusinessCodigo(codigo: string): boolean {
    const c = String(codigo || '').trim().toUpperCase();
    if (!c || c === 'HTTP_ERROR' || c === '??') return false;
    if (c === 'NA' || c === 'N/A') return true;
    if (c === '00' || /^\d+$/.test(c)) return true;
    // Otros códigos alfanuméricos de negocio también cuentan
    return true;
  }

  recordError(botId: BotId, message: string): void {
    if (!this.current?.active) {
      this.beginRun('manual');
    }
    if (!this.current) return;
    this.current.errorCount += 1;
    if (this.current.outcomes.length < this.maxOutcomes) {
      this.current.outcomes.push({
        botId,
        externalId: '—',
        monto: 0,
        codigo: 'HTTP_ERROR',
        message: message || 'error',
        at: new Date().toISOString(),
        ok: false,
      });
    }
  }

  endRun(): RunStats | null {
    if (!this.current?.active)
      return this.current ? this.clone(this.current) : null;
    this.current.active = false;
    this.current.endedAt = new Date().toISOString();
    const closed = this.clone(this.current);
    this.history.unshift(closed);
    if (this.history.length > this.maxHistory) {
      this.history.length = this.maxHistory;
    }
    this.db.saveRun(closed);
    this.db.trimRunHistory(this.maxHistory);
    this.outcomesSinceFlush = 0;
    this.current = null;
    return closed;
  }

  private cloneSummary(run: RunStats): RunStats {
    const cloned = this.clone(run);
    cloned.outcomes = (run.outcomes || [])
      .filter((o) => o.codigo === 'HTTP_ERROR')
      .slice(-200);
    return cloned;
  }

  private clone(run: RunStats): RunStats {
    const byBot: RunStats['byBot'] = {};
    for (const [id, totals] of Object.entries(run.byBot || {})) {
      byBot[id] = { ...totals };
    }
    return {
      ...run,
      byCodigo: { ...run.byCodigo },
      byBot,
      outcomes: run.outcomes.map((o) => ({ ...o })),
    };
  }
}
