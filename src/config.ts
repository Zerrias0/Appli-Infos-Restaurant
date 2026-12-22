/**
 * What the daily sheet contains. Adding an appliance or a column here is enough:
 * the form, the payload and the PDF all follow from these definitions.
 */

export interface Appliance {
  readonly id: string;
  readonly label: string;
  /** Freezers: the sign defaults to minus so the cook just types "18". */
  readonly negativeByDefault: boolean;
}

export const APPLIANCES: readonly Appliance[] = [
  { id: 'frigo_cuisine', label: 'Frigo cuisine', negativeByDefault: false },
  { id: 'chambre_froide', label: 'Chambre froide', negativeByDefault: false },
  { id: 'frigo_legumes', label: 'Frigo légumes', negativeByDefault: false },
  { id: 'frigo_dessert', label: 'Frigo dessert', negativeByDefault: false },
  { id: 'congel_stock', label: 'Congélateur stock', negativeByDefault: true },
  { id: 'congel_glaces', label: 'Congélateur glaces', negativeByDefault: true },
  { id: 'congel_entree', label: 'Congélateur entrée', negativeByDefault: true },
];

export type ColumnType = 'text' | 'number' | 'date' | 'time';

export interface Column {
  readonly key: string;
  readonly label: string;
  readonly type: ColumnType;
}

export type TableKey = 'cuissonBT' | 'remiseTemp' | 'congelateur';

export interface TableDef {
  readonly key: TableKey;
  readonly title: string;
  readonly columns: readonly Column[];
}

export const TABLES: readonly TableDef[] = [
  {
    key: 'cuissonBT',
    title: 'Cuisson basse température',
    columns: [
      { key: 'plat', label: 'Plat', type: 'text' },
      { key: 'quantite', label: 'Quantité', type: 'text' },
      { key: 'temps', label: 'Temps', type: 'text' },
      { key: 'temperature', label: 'Température (°C)', type: 'number' },
    ],
  },
  {
    key: 'remiseTemp',
    title: 'Remise en température',
    columns: [
      { key: 'plat', label: 'Plat', type: 'text' },
      { key: 'quantite', label: 'Quantité', type: 'text' },
      { key: 'tempEntree', label: 'Temp. entrée (°C)', type: 'number' },
      { key: 'tempSortie', label: 'Temp. sortie (°C)', type: 'number' },
      { key: 'heureEntree', label: 'Heure entrée', type: 'time' },
      { key: 'heureSortie', label: 'Heure sortie', type: 'time' },
    ],
  },
  {
    key: 'congelateur',
    title: 'Gestion du congélateur',
    columns: [
      { key: 'dateEntree', label: "Date d'entrée", type: 'date' },
      { key: 'produit', label: 'Produit', type: 'text' },
      { key: 'congelateur', label: 'Congélateur', type: 'text' },
      { key: 'dlc', label: 'DLC de congélation', type: 'date' },
      { key: 'dateSortie', label: 'Date de sortie', type: 'date' },
    ],
  },
];

export const OIL_TEST_LABELS = {
  '': '—',
  ok: 'OK',
  a_changer: 'Non OK — huile à changer',
} as const;

export type OilTest = keyof typeof OIL_TEST_LABELS;
