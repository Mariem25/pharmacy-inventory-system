// Each category's accent colour and icon on the customer pages
// (DESIGN.md, "Storefront style"). One table, so a category looks the same
// on its tile, in the category bar, on a product card and on the product page.
import { Activity, Citrus, Droplet, HeartPulse, LayoutGrid, Pill, Soup, Thermometer, Wind } from 'lucide-react';

// The three accents, in the order given to categories this table does not know.
const ACCENTS = ['peach', 'lavender', 'mint'];

// By category name (the seed's names; they are not translated).
const BY_NAME = {
  'Pain relief and fever': { accent: 'peach', icon: Thermometer },
  'Cold and allergy': { accent: 'peach', icon: Wind },
  'Digestive health': { accent: 'peach', icon: Soup },
  'Vitamins and supplements': { accent: 'lavender', icon: Citrus },
  'Skin care': { accent: 'lavender', icon: Droplet },
  Antibiotics: { accent: 'mint', icon: Pill },
  'Heart and blood pressure': { accent: 'mint', icon: HeartPulse },
  'Chronic care': { accent: 'mint', icon: Activity },
};

// categoryAccent({ id, name }) -> { accent: 'peach' | 'lavender' | 'mint', icon }
export function categoryAccent(category) {
  if (!category) return { accent: 'mint', icon: LayoutGrid };
  return BY_NAME[category.name] || { accent: ACCENTS[(Number(category.id) || 0) % ACCENTS.length], icon: Pill };
}

export const ALL_CATEGORIES_ICON = LayoutGrid;
