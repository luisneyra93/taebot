/** Matriz de pruebas (TAEWebApp › Desarrolladores › Transacciones › Matriz de pruebas). */
export interface SimMatrizItem {
  id: number;
  region?: number;
  referencia: string;
  sku: string;
  /** Monto sugerido: sale del número del SKU (ATT120 → 120). */
  monto: number;
  tipo?: 'TAE' | 'DAT';
  tiempo: string;
  resultado: string;
  saldo?: string;
}

function montoDeSku(sku: string, fallback = 10): number {
  const m = sku.match(/(\d+)$/);
  return m ? Number(m[1]) : fallback;
}

const semilla: Array<Omit<SimMatrizItem, 'monto'>> = [
  { id: 1, region: 1, referencia: '6647271614', sku: 'ATT120', tiempo: 'Fijo 1 s', resultado: 'Aleatorio ~10 % rechazo', tipo: 'TAE' },
  { id: 2, region: 2, referencia: '6722289963', sku: 'PA10', tiempo: 'Aleatorio [0, 90)', resultado: 'Aleatorio ~10 % rechazo', tipo: 'DAT' },
  { id: 3, region: 3, referencia: '6144639339', sku: 'SL200', tiempo: 'Fijo 3 s', resultado: 'Aleatorio ~10 % rechazo', tipo: 'DAT' },
  { id: 4, region: 4, referencia: '8994697027', sku: 'PAA270', tiempo: 'Fijo 4 s', resultado: 'Aleatorio ~10 % rechazo', tipo: 'DAT' },
  { id: 5, region: 5, referencia: '3329273853', sku: 'INT30', tiempo: 'Aleatorio [0, 90)', resultado: 'Aleatorio ~10 % rechazo', tipo: 'DAT' },
  { id: 6, region: 6, referencia: '4446700036', sku: 'ATT015', tiempo: 'Aleatorio [0, 90)', resultado: 'Aleatorio ~10 % rechazo', tipo: 'TAE' },
  { id: 7, region: 7, referencia: '9221720961', sku: 'TAE500', tiempo: 'Aleatorio [0, 90)', resultado: 'Aleatorio ~10 % rechazo', tipo: 'TAE' },
  { id: 8, region: 8, referencia: '9988976369', sku: 'ILIM30', tiempo: 'Aleatorio [0, 90)', resultado: 'Aleatorio ~10 % rechazo', tipo: 'DAT' },
  { id: 9, region: 9, referencia: '5540494612', sku: 'ATT070', tiempo: 'Aleatorio [0, 90)', resultado: 'Aleatorio ~10 % rechazo', tipo: 'TAE' },
  { id: 10, region: 9, referencia: '5565063380', sku: 'TAE080', tiempo: 'Fijo 29 s', resultado: 'Aleatorio ~10 % rechazo', tipo: 'TAE' },
  { id: 11, region: 8, referencia: '9844356414', sku: 'INT20', tiempo: 'Fijo 46 s', resultado: 'Aleatorio ~10 % rechazo', tipo: 'DAT' },
  { id: 12, region: 7, referencia: '2831062792', sku: 'TAE100', tiempo: 'Fijo 59 s', resultado: 'Aleatorio ~10 % rechazo', tipo: 'TAE' },
  {
    id: 13,
    region: 6,
    referencia: '4428775670',
    sku: 'TAE300',
    tiempo: 'Fijo 89 s',
    resultado:
      'Aleatorio ~10 % rechazo; /sale responde en espera; saleCheck cierra antes de los 90 s',
    tipo: 'TAE',
  },
  {
    id: 14,
    region: 5,
    referencia: '3320397287',
    sku: 'ILIM10',
    tiempo: 'Fijo 119 s',
    resultado:
      'A los 90 s cierra en conciliación (99) si aún no había resultado definitivo',
    tipo: 'DAT',
  },
  { id: 15, region: 9, referencia: '5568665575', sku: 'TAE500', tiempo: 'Aleatorio [0, 90)', resultado: 'Siempre rechazo 01', tipo: 'TAE' },
  { id: 16, region: 9, referencia: '7221738872', sku: 'PA80', tiempo: 'Fijo 1 s', resultado: 'Siempre rechazo 01', tipo: 'DAT' },
];

const servicios: Array<Omit<SimMatrizItem, 'monto'>> = [
  { id: 1, referencia: '1234', sku: 'CFE', tiempo: 'Fijo 1 s', resultado: 'Aleatorio ~10 % rechazo', saldo: '150.25' },
  { id: 2, referencia: '567890', sku: 'CFE', tiempo: 'Fijo 3 s', resultado: 'Siempre rechazo 01', saldo: '— (saldo null)' },
  { id: 3, referencia: '11112222', sku: 'TELMEX', tiempo: 'Fijo 5 s', resultado: 'Siempre éxito 00', saldo: '890' },
  { id: 4, referencia: '33334444', sku: 'CFE', tiempo: 'Aleatorio [0, 90)', resultado: 'Aleatorio ~10 % rechazo', saldo: '42.5' },
  { id: 5, referencia: '55556666', sku: 'AGUA', tiempo: 'Fijo 8 s', resultado: 'Siempre rechazo 01', saldo: '— (saldo null)' },
  { id: 6, referencia: '77778888', sku: 'CFE', tiempo: 'Fijo 12 s', resultado: 'Siempre éxito 00', saldo: '1200' },
];

export const SIM_MATRIZ = {
  semilla: semilla.map((r) => ({ ...r, monto: montoDeSku(r.sku) })),
  servicios: servicios.map((r) => ({ ...r, monto: 100 })),
};
