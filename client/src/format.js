// One way to show money, dates and statuses everywhere in the app.
// Every label goes through t(), so it appears in the user's language.
import { getCurrentLanguage, t } from './i18n';

// The number style of each language, always with Western digits (0-9), as in
// Tunisia: 3,697.050 (English), 3 697,050 (French), 3.697,050 (Arabic).
const NUMBER_LOCALES = { en: 'en-US', fr: 'fr-FR', ar: 'ar-TN-u-nu-latn' };
const moneyFormats = {};

function moneyFormat(language) {
  if (!moneyFormats[language]) {
    moneyFormats[language] = new Intl.NumberFormat(NUMBER_LOCALES[language] || 'en-US', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    });
  }
  return moneyFormats[language];
}

// Plain numbers in the same style: formatNumber(1234.5, 1) -> "1,234.5" (English),
// "1 234,5" (French), "1.234,5" (Arabic). `decimals` is the most shown.
export function formatNumber(value, decimals = 0) {
  return new Intl.NumberFormat(NUMBER_LOCALES[getCurrentLanguage()] || 'en-US', {
    maximumFractionDigits: decimals,
  }).format(Number(value));
}

// 3697.05 -> "3,697.050 TND" in English, "3 697,050 TND" in French
// (the dinar has three decimals; one format in the whole app, DESIGN.md).
export const formatMoney = (amount) => t('{amount} TND', { amount: moneyFormat(getCurrentLanguage()).format(Number(amount)) });

// "2027-02-10 14:30:00" -> "2027-02-10" (DESIGN.md: one date format everywhere)
export const formatDate = (value) => (value ? String(value).slice(0, 10) : '—');

// "2027-02-10 14:30:00" -> "2027-02-10 14:30"
export const formatDateTime = (value) => (value ? String(value).slice(0, 16) : '—');

// pluralize(3, 'box', 'boxes') -> "3 boxes" (translated: the dictionaries
// hold the sentences "{count} box" and "{count} boxes").
export const pluralize = (count, word, plural = `${word}s`) =>
  t(count === 1 ? `{count} ${word}` : `{count} ${plural}`, { count });

// Builds { key: { label, color } } where `label` is a getter: it is
// translated each time it is read, so it always follows the current language.
function labelled(entries) {
  const result = {};
  for (const [key, [label, color]] of Object.entries(entries)) {
    result[key] = {
      color,
      get label() {
        return t(label);
      },
    };
  }
  return result;
}

// Order status -> badge text and color (DESIGN.md, status badges table).
export const ORDER_STATUS = labelled({
  pending: ['Pending', 'yellow'],
  approved: ['Approved', 'blue'],
  ready: ['Ready for pickup', 'blue'],
  completed: ['Completed', 'green'],
  rejected: ['Rejected', 'red'],
  cancelled: ['Cancelled', 'gray'],
  not_collected: ['Not collected', 'red'],
  out_for_delivery: ['Out for delivery', 'blue'],
  delivered: ['Delivered', 'green'],
});

// Deposit status -> badge text and color.
export const DEPOSIT_STATUS = labelled({
  paid: ['Deposit paid', 'blue'],
  deducted: ['Deposit deducted at pickup', 'green'],
  refunded: ['Deposit refunded', 'gray'],
  forfeited: ['Deposit forfeited', 'red'],
});

export const PURCHASE_ORDER_STATUS = labelled({
  draft: ['Draft', 'gray'],
  sent: ['Sent', 'blue'],
  received: ['Received', 'green'],
});

// ROLE_LABELS.cashier -> "Cashier" (or "Caissier", "أمين الصندوق").
export const ROLE_LABELS = {
  get customer() {
    return t('Customer');
  },
  get cashier() {
    return t('Cashier');
  },
  get pharmacist() {
    return t('Pharmacist');
  },
  get admin() {
    return t('Admin');
  },
};

// Badge for a batch, from the number of days until it expires.
export function expiryBadge(daysLeft) {
  if (daysLeft < 0) return { label: t('Expired'), color: 'red' };
  if (daysLeft === 0) return { label: t('Expires today'), color: 'orange' };
  if (daysLeft <= 30) return { label: t('Expiring in {days}', { days: pluralize(daysLeft, 'day') }), color: 'orange' };
  return null;
}

// Badge for a product's stock level (staff view).
export function stockBadge(product) {
  if (product.available <= 0) return { label: t('Out of stock'), color: 'red' };
  if (product.available < product.low_stock_threshold) return { label: t('Low stock'), color: 'orange' };
  return { label: t('In stock'), color: 'green' };
}

// "08:00–19:30" kept left to right inside Arabic text (Unicode isolate marks),
// so a right-to-left sentence does not show it as "19:30–08:00".
export const timeRange = (from, to) => `\u2066${from}–${to}\u2069`;

// A code, lot number or date kept left to right inside a sentence that may be
// Arabic: ltr('2027-06-23') never shows as 23-06-2027.
export const ltr = (value) => `\u2066${value}\u2069`;
