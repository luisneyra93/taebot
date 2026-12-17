export interface ScheduleConfig {
  enabled: boolean;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  rates: {
    bot1: number;
    bot2: number;
    /** Rate para los 20 bots operacionales (cajas BotOP). */
    operational: number;
  };
  includeSwitcher: boolean;
  includeSaldos: boolean;
  /** Si true, arranca también los bots operacionales en la ventana. */
  includeOperational: boolean;
}

export interface ScheduleStatus extends ScheduleConfig {
  inWindow: boolean;
  windowActive: boolean;
  lastStartedAt: string | null;
  lastStoppedAt: string | null;
  nextStartAt: string | null;
  nextEndAt: string | null;
  /** Fin de la ventana activa (ISO); null si no está enviando. */
  windowEndsAt: string | null;
  /** Segundos restantes de envío; 0 si no está activa. */
  remainingSeconds: number;
  message: string;
}
