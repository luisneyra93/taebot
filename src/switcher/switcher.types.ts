export type SwitcherPairId = 'pa' | 'tae' | 'att' | 'servicios';

export interface SwitcherPairConfig {
  id: SwitcherPairId;
  label: string;
  botId: 'bot1' | 'bot2';
  /** Proveedor activo al arrancar (si no hay estado guardado). */
  initialActiveId: number;
  /** Pareja inactiva al arrancar. */
  initialInactiveId: number;
}

export const SWITCHER_PAIRS: SwitcherPairConfig[] = [
  {
    id: 'pa',
    label: 'PA — 6722289963',
    botId: 'bot1',
    initialActiveId: 85,
    initialInactiveId: 88,
  },
  {
    id: 'tae',
    label: 'TAE — 7772596563',
    botId: 'bot1',
    initialActiveId: 86,
    initialInactiveId: 89,
  },
  {
    id: 'att',
    label: 'ATT — 6647271614',
    botId: 'bot1',
    initialActiveId: 87,
    initialInactiveId: 90,
  },
  {
    id: 'servicios',
    label: 'Servicios — bot 2 CFE',
    botId: 'bot2',
    initialActiveId: 25,
    initialInactiveId: 26,
  },
];

export interface SwitcherPersistedState {
  pairs: Record<SwitcherPairId, number>;
}

export interface SwitcherHistoryEntry {
  at: string;
  pairId: SwitcherPairId;
  fromId: number;
  toId: number;
  ok: boolean;
  error?: string;
}

export interface SwitcherPairStatus {
  id: SwitcherPairId;
  label: string;
  enabled: boolean;
  running: boolean;
  activeId: number;
  inactiveId: number;
  switchCount: number;
  lastExecutedAt: string | null;
  nextRunAt: string | null;
  lastError: string | null;
  lastPayloads: Array<{ Id: number; Estado: 0 | 1 }>;
  history: SwitcherHistoryEntry[];
}
