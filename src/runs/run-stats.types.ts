import { BotId } from '../config/bots.config';

export type RunMode = 'manual' | 'scheduled';

export interface RunBotTotals {
  txCount: number;
  totalMonto: number;
  okCount: number;
  rejectCount: number;
}

export interface RunOutcome {
  botId: BotId;
  externalId: string;
  monto: number;
  codigo: string;
  message: string;
  at: string;
  /** true si hubo código de negocio (00, NA, 01, 02, …); false solo HTTP_ERROR/?? */
  ok: boolean;
}

export interface RunStats {
  id: string;
  mode: RunMode;
  startedAt: string;
  endedAt: string | null;
  active: boolean;
  /** HTTP respondió OK (incluye rechazos de negocio). */
  txCount: number;
  totalMonto: number;
  /** Respuestas con código de negocio (00, NA, 01, 02, …) */
  okCount: number;
  /** Casos sin código de negocio usable (casi no debería usarse) */
  rejectCount: number;
  /** Fallos de red/HTTP (no cuentan en txCount). */
  errorCount: number;
  /** Conteos por código de respuesta. */
  byCodigo: Record<string, number>;
  byBot: Record<string, RunBotTotals>;
  /** Detalle por externalId para cruzar vs API. */
  outcomes: RunOutcome[];
}

export interface RunsOverview {
  current: RunStats | null;
  history: RunStats[];
}

export function emptyBotTotals(): RunBotTotals {
  return { txCount: 0, totalMonto: 0, okCount: 0, rejectCount: 0 };
}
