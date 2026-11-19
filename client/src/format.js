// One way to show money, dates and statuses everywhere in the app.

// 27.5 -> "27.500 TND" (the dinar has three decimals)
export const formatMoney = (amount) => `${Number(amount).toFixed(3)} TND`;

// "2027-02-10 14:30:00" -> "2027-02-10" (DESIGN.md: one date format everywhere)
export const formatDate = (value) => (value ? String(value).slice(0, 10) : '—');

// "2027-02-10 14:30:00" -> "2027-02-10 14:30"
export const formatDateTime = (value) => (value ? String(value).slice(0, 16) : '—');

export const pluralize = (count, word, plural = `${word}s`) => `${count} ${count === 1 ? word : plural}`;

// Order status -> badge text and color (DESIGN.md, status badges table).
export const ORDER_STATUS = {
  pending: { label: 'Pending', color: 'yellow' },
  approved: { label: 'Approved', color: 'blue' },
  ready: { label: 'Ready for pickup', color: 'blue' },
  completed: { label: 'Completed', color: 'green' },
  rejected: { label: 'Rejected', color: 'red' },
  cancelled: { label: 'Cancelled', color: 'gray' },
  not_collected: { label: 'Not collected', color: 'red' },
  out_for_delivery: { label: 'Out for delivery', color: 'blue' },
  delivered: { label: 'Delivered', color: 'green' },
};

// Deposit status -> badge text and color.
export const DEPOSIT_STATUS = {
  paid: { label: 'Deposit paid', color: 'blue' },
  deducted: { label: 'Deposit deducted at pickup', color: 'green' },
  refunded: { label: 'Deposit refunded', color: 'gray' },
  forfeited: { label: 'Deposit forfeited', color: 'red' },
};

export const PURCHASE_ORDER_STATUS = {
  draft: { label: 'Draft', color: 'gray' },
  sent: { label: 'Sent', color: 'blue' },
  received: { label: 'Received', color: 'green' },
};

export const ROLE_LABELS = {
  customer: 'Customer',
  cashier: 'Cashier',
  pharmacist: 'Pharmacist',
  admin: 'Admin',
};

// Badge for a batch, from the number of days until it expires.
export function expiryBadge(daysLeft) {
  if (daysLeft < 0) return { label: 'Expired', color: 'red' };
  if (daysLeft === 0) return { label: 'Expires today', color: 'orange' };
  if (daysLeft <= 30) return { label: `Expiring in ${pluralize(daysLeft, 'day')}`, color: 'orange' };
  return null;
}

// Badge for a product's stock level (staff view).
export function stockBadge(product) {
  if (product.available <= 0) return { label: 'Out of stock', color: 'red' };
  if (product.available < product.low_stock_threshold) return { label: 'Low stock', color: 'orange' };
  return { label: 'In stock', color: 'green' };
}
