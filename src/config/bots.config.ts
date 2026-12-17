/** Bots clásicos + operacionales (cajas BotOP 1–80). */
export type BotId = string;

export type BotKind = 'tx-profile' | 'cfe';

export interface BotDefinition {
  id: BotId;
  name: string;
  kind: BotKind;
  /** Si true, se puede pausar con BOT2_ENABLED=false (solo bot2). */
  optional?: boolean;
  /** Credenciales fijas (bots operacionales). Si faltan, se leen de .env. */
  username?: string;
  password?: string;
  /** Env keys para bots clásicos. */
  usernameEnv?: string;
  passwordEnv?: string;
  /** Cliente al que pertenece (para saldos / etiquetas). */
  idCliente?: number;
}

export type Bot1ProductId = 'pa' | 'tae' | 'att' | 'sl' | 'pa80';

export type TxProfileId = 'pa-tae-att' | 'att-all';

export interface Bot1Product {
  id: Bot1ProductId;
  label: string;
  referencia: string;
  skus: Array<{ sku: string; monto: number }>;
}

export interface TxProfile {
  id: TxProfileId;
  name: string;
  description: string;
  products: Bot1Product[];
}

const ATT_REF = '6647271614';
const PA_REF = '6722289963';
const TAE_REF = '7772596563';
const SL_REF = '6144639339';
const PA80_REF = '7221738872';

const PA_SKUS = [{ sku: 'PA10', monto: 10 }];
const TAE_SKUS = [
  { sku: 'TAE080', monto: 80 },
  { sku: 'TAE100', monto: 100 },
  { sku: 'TAE030', monto: 30 },
  { sku: 'TAE020', monto: 20 },
];
const ATT_SKUS = [
  { sku: 'ATT120', monto: 120 },
  { sku: 'ATT020', monto: 20 },
  { sku: 'ATT015', monto: 15 },
];

/** Perfiles de ciclo Bot 1 / bots operacionales. El activo se guarda en SQLite. */
export const TX_PROFILES: TxProfile[] = [
  {
    id: 'pa-tae-att',
    name: 'PA + TAE + ATT (actual)',
    description:
      'PA 6722289963 · TAE 7772596563 · ATT 6647271614 — mix original.',
    products: [
      {
        id: 'pa',
        label: 'PA — 6722289963',
        referencia: PA_REF,
        skus: PA_SKUS,
      },
      {
        id: 'tae',
        label: 'TAE — 7772596563',
        referencia: TAE_REF,
        skus: TAE_SKUS,
      },
      {
        id: 'att',
        label: 'ATT — 6647271614',
        referencia: ATT_REF,
        skus: ATT_SKUS,
      },
    ],
  },
  {
    id: 'att-all',
    name: 'ATT + SL200 + PA80',
    description:
      'ATT 6647271614 · SL200 6144639339 ($200) · PA80 7221738872 ($80).',
    products: [
      {
        id: 'att',
        label: 'ATT — 6647271614',
        referencia: ATT_REF,
        skus: ATT_SKUS,
      },
      {
        id: 'sl',
        label: 'SL200 — 6144639339',
        referencia: SL_REF,
        skus: [{ sku: 'SL200', monto: 200 }],
      },
      {
        id: 'pa80',
        label: 'PA80 — 7221738872',
        referencia: PA80_REF,
        skus: [{ sku: 'PA80', monto: 80 }],
      },
    ],
  },
];

export const DEFAULT_TX_PROFILE_ID: TxProfileId = 'pa-tae-att';

export function getTxProfile(id: string | null | undefined): TxProfile {
  const found = TX_PROFILES.find((p) => p.id === id);
  return found ?? TX_PROFILES[0];
}

export function buildTxCycle(
  profile: TxProfile,
): Array<{
  productId: Bot1ProductId;
  referencia: string;
  sku: string;
  monto: number;
}> {
  return profile.products.flatMap((product) =>
    product.skus.map((item) => ({
      productId: product.id,
      referencia: product.referencia,
      sku: item.sku,
      monto: item.monto,
    })),
  );
}

export const BOT1_PRODUCTS = getTxProfile(DEFAULT_TX_PROFILE_ID).products;
export const BOT1_TX_CYCLE = buildTxCycle(getTxProfile(DEFAULT_TX_PROFILE_ID));

export const RANDOM_AMOUNTS = [10, 20, 30, 50, 80, 100, 150, 200, 300, 500];

export const BOT2_FIXED = {
  referencia: '1234',
  sku: 'CFE',
  nip: '',
  esFavorito: 0,
};

/** Contraseña default de bots operacionales (doc 2026-12-08). Override: BOTOP_PASSWORD. */
export const BOTOP_DEFAULT_PASSWORD = 'P@ssw0rd';

export type OpBot = {
  op: number;
  idCliente: number;
};

/** Lotes BotOP: ir agregando { op, idCliente } conforme lleguen más cajas. */
const OPERATIONAL_CLIENTS: OpBot[] = [
  // Lote 1–5 (2026-12-08)
  { op: 1, idCliente: 38 },
  { op: 2, idCliente: 39 },
  { op: 3, idCliente: 40 },
  { op: 4, idCliente: 41 },
  { op: 5, idCliente: 42 },
  // Lote 6–10 (2026-12-09)
  { op: 6, idCliente: 43 },
  { op: 7, idCliente: 44 },
  { op: 8, idCliente: 45 },
  { op: 9, idCliente: 46 },
  { op: 10, idCliente: 47 },
  // Lote 11–20 (2026-12-10)
  { op: 11, idCliente: 48 },
  { op: 12, idCliente: 49 },
  { op: 13, idCliente: 50 },
  { op: 14, idCliente: 51 },
  { op: 15, idCliente: 52 },
  { op: 16, idCliente: 53 },
  { op: 17, idCliente: 54 },
  { op: 18, idCliente: 55 },
  { op: 19, idCliente: 56 },
  { op: 20, idCliente: 57 },
  // Lote 21–40 (2026-12-10)
  { op: 21, idCliente: 58 },
  { op: 22, idCliente: 59 },
  { op: 23, idCliente: 60 },
  { op: 24, idCliente: 61 },
  { op: 25, idCliente: 62 },
  { op: 26, idCliente: 63 },
  { op: 27, idCliente: 64 },
  { op: 28, idCliente: 65 },
  { op: 29, idCliente: 66 },
  { op: 30, idCliente: 67 },
  { op: 31, idCliente: 68 },
  { op: 32, idCliente: 69 },
  { op: 33, idCliente: 70 },
  { op: 34, idCliente: 71 },
  { op: 35, idCliente: 72 },
  { op: 36, idCliente: 73 },
  { op: 37, idCliente: 74 },
  { op: 38, idCliente: 75 },
  { op: 39, idCliente: 76 },
  { op: 40, idCliente: 77 },
  // Lote 41–80 (2026-12-11)
  { op: 41, idCliente: 78 },
  { op: 42, idCliente: 79 },
  { op: 43, idCliente: 80 },
  { op: 44, idCliente: 81 },
  { op: 45, idCliente: 82 },
  { op: 46, idCliente: 83 },
  { op: 47, idCliente: 84 },
  { op: 48, idCliente: 85 },
  { op: 49, idCliente: 86 },
  { op: 50, idCliente: 87 },
  { op: 51, idCliente: 88 },
  { op: 52, idCliente: 89 },
  { op: 53, idCliente: 90 },
  { op: 54, idCliente: 91 },
  { op: 55, idCliente: 92 },
  { op: 56, idCliente: 93 },
  { op: 57, idCliente: 94 },
  { op: 58, idCliente: 95 },
  { op: 59, idCliente: 96 },
  { op: 60, idCliente: 97 },
  { op: 61, idCliente: 98 },
  { op: 62, idCliente: 99 },
  { op: 63, idCliente: 100 },
  { op: 64, idCliente: 101 },
  { op: 65, idCliente: 102 },
  { op: 66, idCliente: 103 },
  { op: 67, idCliente: 104 },
  { op: 68, idCliente: 105 },
  { op: 69, idCliente: 106 },
  { op: 70, idCliente: 107 },
  { op: 71, idCliente: 108 },
  { op: 72, idCliente: 109 },
  { op: 73, idCliente: 110 },
  { op: 74, idCliente: 111 },
  { op: 75, idCliente: 112 },
  { op: 76, idCliente: 113 },
  { op: 77, idCliente: 114 },
  { op: 78, idCliente: 115 },
  { op: 79, idCliente: 116 },
  { op: 80, idCliente: 117 },
];

/** Reserva para futuros lotes en espera. */
export const OPERATIONAL_CLIENTS_STANDBY: OpBot[] = [];

const OP_CAJAS = [1, 2] as const;
const OP_USERS = [1, 2] as const;

function buildOperationalBots(): BotDefinition[] {
  const out: BotDefinition[] = [];
  for (const client of OPERATIONAL_CLIENTS) {
    for (const caja of OP_CAJAS) {
      for (const user of OP_USERS) {
        const id = `op${client.op}c${caja}u${user}`;
        out.push({
          id,
          name: `BotOP ${client.op} · Caja ${caja} · U${user} (cli ${client.idCliente})`,
          kind: 'tx-profile',
          username: `caja${caja}u${user}.botop${client.op}@gmail.com`,
          password: BOTOP_DEFAULT_PASSWORD,
          idCliente: client.idCliente,
        });
      }
    }
  }
  return out;
}

/** Ids de cliente BotOP (para saldos). */
export function listOperationalClienteIds(): number[] {
  return OPERATIONAL_CLIENTS.map((c) => c.idCliente);
}

export function countOperationalBots(): number {
  return OPERATIONAL_CLIENTS.length * OP_CAJAS.length * OP_USERS.length;
}

export const BOT_DEFINITIONS: BotDefinition[] = [
  {
    id: 'bot1',
    name: 'Bot 1 — PA / TAE / ATT',
    kind: 'tx-profile',
    usernameEnv: 'BOT1_USERNAME',
    passwordEnv: 'BOT1_PASSWORD',
  },
  {
    id: 'bot2',
    name: 'Bot 2 — CFE',
    kind: 'cfe',
    optional: true,
    usernameEnv: 'BOT2_USERNAME',
    passwordEnv: 'BOT2_PASSWORD',
  },
  ...buildOperationalBots(),
];

export function getBotDefinition(id: BotId): BotDefinition | undefined {
  return BOT_DEFINITIONS.find((b) => b.id === id);
}

export function isKnownBotId(id: string): boolean {
  return BOT_DEFINITIONS.some((b) => b.id === id);
}

export function listTxProfileBotIds(): BotId[] {
  return BOT_DEFINITIONS.filter((b) => b.kind === 'tx-profile').map((b) => b.id);
}

/** Primer bot de caja de un cliente operacional (auth para saldos). */
export function saldoAuthBotForCliente(idCliente: number): BotId | undefined {
  const found = BOT_DEFINITIONS.find(
    (b) => b.idCliente === idCliente && b.id.endsWith('c1u1'),
  );
  return found?.id;
}
