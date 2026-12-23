// Client-side food lookup: Open Food Facts (barcode) + USDA FoodData Central (unbranded search).
// Licensing: Open Food Facts data is ODbL (attribute "Open Food Facts", share-alike on derived databases).
// USDA FoodData Central is CC0 / public domain (attribution appreciated).

export type NutrientKey = 'calories' | 'proteinG' | 'carbsG' | 'fatG' | 'fiberG';
export const NUTRIENT_LABEL: Record<NutrientKey, string> = {
  calories: 'calories',
  proteinG: 'protein',
  carbsG: 'carbs',
  fatG: 'fat',
  fiberG: 'fiber',
};

export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
  source: 'Open Food Facts' | 'USDA FoodData Central';
  /** Serving size in grams if the source states one. */
  servingG?: number;
  servingLabel?: string;
  /** Per 100 g; undefined = source has no data (never guessed). */
  per100g: Partial<Record<NutrientKey, number>>;
}

const KEYS: NutrientKey[] = ['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG'];
const toNum = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? parseFloat(v) : (v as number);
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined;
};

export function missingNutrients(item: FoodItem): NutrientKey[] {
  return KEYS.filter((k) => item.per100g[k] === undefined);
}

export async function lookupBarcode(code: string): Promise<FoodItem | null> {
  const clean = code.replace(/\D/g, '');
  if (clean.length < 8) throw new Error('Barcode must be 8-14 digits.');
  const url = `https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=product_name,brands,serving_size,serving_quantity,nutriments`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Open Food Facts is unavailable right now.');
  const j = await res.json();
  if (j.status !== 1 || !j.product) return null;
  const p = j.product;
  const n = p.nutriments ?? {};
  return {
    id: `off:${clean}`,
    name: p.product_name || 'Unnamed product',
    brand: p.brands || undefined,
    source: 'Open Food Facts',
    servingG: toNum(p.serving_quantity),
    servingLabel: p.serving_size || undefined,
    per100g: {
      calories: toNum(n['energy-kcal_100g']),
      proteinG: toNum(n['proteins_100g']),
      carbsG: toNum(n['carbohydrates_100g']),
      fatG: toNum(n['fat_100g']),
      fiberG: toNum(n['fiber_100g']),
    },
  };
}

const USDA_NUTRIENT: Record<string, NutrientKey> = {
  '208': 'calories',
  '203': 'proteinG',
  '205': 'carbsG',
  '204': 'fatG',
  '291': 'fiberG',
};

export async function searchUsda(query: string, apiKey: string): Promise<FoodItem[]> {
  const q = query.trim();
  if (!q) return [];
  const url =
    'https://api.nal.usda.gov/fdc/v1/foods/search?' +
    new URLSearchParams({
      query: q,
      dataType: 'Foundation,SR Legacy',
      pageSize: '10',
      api_key: apiKey || 'DEMO_KEY',
    });
  const res = await fetch(url);
  if (res.status === 429) throw new Error('USDA rate limit hit. Add your own free API key (api.data.gov/signup).');
  if (res.status === 403) throw new Error('USDA API key rejected.');
  if (!res.ok) throw new Error('USDA FoodData Central is unavailable right now.');
  const j = await res.json();
  return (j.foods ?? []).map((f: any): FoodItem => {
    const per100g: FoodItem['per100g'] = {};
    for (const fn of f.foodNutrients ?? []) {
      const k = USDA_NUTRIENT[String(fn.nutrientNumber)];
      const v = toNum(fn.value);
      if (k && v !== undefined) per100g[k] = v;
    }
    return { id: `usda:${f.fdcId}`, name: f.description, brand: f.brandOwner, source: 'USDA FoodData Central', per100g };
  });
}

/** Scale per-100g values to grams. Missing nutrients stay undefined. */
export function scaleNutrients(item: FoodItem, grams: number): Partial<Record<NutrientKey, number>> {
  const out: Partial<Record<NutrientKey, number>> = {};
  for (const k of KEYS) {
    const v = item.per100g[k];
    if (v !== undefined) out[k] = Math.round(((v * grams) / 100) * 10) / 10;
  }
  return out;
}

export const USDA_KEY_STORAGE = 'vitalis.usdaKey';
