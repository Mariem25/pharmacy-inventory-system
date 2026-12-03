// Storefront style (DESIGN.md, "Category tints"): each category keeps the
// same tint and icon on every customer page. One table, used by the
// category tiles, the catalog cards, the product page and the cart.
import {
  Apple,
  CalendarClock,
  Citrus,
  Droplet,
  HeartPulse,
  LayoutGrid,
  ShieldPlus,
  Tag,
  Thermometer,
  Wind,
} from 'lucide-react';

// The six tints, in the order used for categories this table does not know.
export const TINTS = ['mint', 'sky', 'peach', 'lavender', 'yellow', 'rose'];

// Keyed by the category name in the database (the seed names are English
// and are not translated, see DECISIONS.md, Change 11).
const BY_NAME = {
  'antibiotics': { tint: 'mint', icon: ShieldPlus },
  'chronic care': { tint: 'lavender', icon: CalendarClock },
  'cold and allergy': { tint: 'sky', icon: Wind },
  'digestive health': { tint: 'peach', icon: Apple },
  'heart and blood pressure': { tint: 'rose', icon: HeartPulse },
  'pain relief and fever': { tint: 'yellow', icon: Thermometer },
  'skin care': { tint: 'lavender', icon: Droplet },
  'vitamins and supplements': { tint: 'mint', icon: Citrus },
};

// The "All categories" tile: white with the grid icon, no tint.
export const ALL_CATEGORIES_STYLE = { tint: 'none', icon: LayoutGrid };

// categoryStyle({ id: 3, name: 'Digestive health' }) -> { tint: 'peach', icon: Apple }
// An admin-added category gets a tint from its id and the plain tag icon.
// Without an id (an old cart line saved before this change): no tint.
export function categoryStyle({ id, name } = {}) {
  const known = BY_NAME[String(name || '').trim().toLowerCase()];
  if (known) return known;
  if (!id) return { tint: 'none', icon: Tag };
  return { tint: TINTS[(Number(id) - 1) % TINTS.length], icon: Tag };
}
