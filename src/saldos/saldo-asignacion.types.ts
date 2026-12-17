export type SaldoClientId = string;

export interface SaldoAsignacionStatus {
  id: SaldoClientId;
  name: string;
  idCliente: number;
  enabled: boolean;
  running: boolean;
  sentCount: number;
  lastMonto: number | null;
  lastExecutedAt: string | null;
  nextRunAt: string | null;
  lastError: string | null;
  lastResult: unknown;
  lastPayload: Record<string, unknown> | null;
}
