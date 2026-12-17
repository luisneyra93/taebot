import { BotId, Bot1ProductId, TxProfileId } from '../config/bots.config';

export interface BotStatus {
  id: BotId;
  name: string;
  enabled: boolean;
  running: boolean;
  ratePerMinute: number;
  sentCount: number;
  lastError: string | null;
  lastResult: unknown;
  lastPayload: CreateTransactionBody | null;
  lastSentAt: string | null;
}

export interface TxProfilesStatus {
  activeId: TxProfileId;
  profiles: Array<{
    id: TxProfileId;
    name: string;
    description: string;
    products: Array<{
      id: Bot1ProductId;
      label: string;
      referencia: string;
      skus: Array<{ sku: string; monto: number }>;
    }>;
  }>;
}

export interface CreateTransactionBody {
  referencia: string;
  sku: string;
  nip: string;
  esFavorito: number;
  monto: number;
  idExterna: string;
}

export interface ListTransactionsBody {
  fechaInicio: string;
  fechaFin: string;
  page: number;
  limit: number;
}
