// English labels for the owner area. Each one is translated with t() when it
// is shown, so these tables are read again in the current language every time.
import { t } from '../i18n';

// Keys sent by the server in reports and statistics -> label.
const KEY_LABELS = {
  // sections
  summary: { label: 'Summary' },
  revenue_over_time: { label: 'Revenue over time' },
  by_category: { label: 'By category' },
  top_products: { label: 'Top products' },
  worst_products: { label: 'Products that sold least' },
  by_channel: { label: 'By channel' },
  by_payment: { label: 'By payment method' },
  by_employee: { label: 'By employee' },
  below_threshold: { label: 'Items below threshold' },
  expiring_batches: { label: 'Batches expiring within 30 days' },
  expired_batches: { label: 'Expired batches still in stock' },
  write_offs: { label: 'Write-offs' },
  purchase_orders: { label: 'Purchase orders received' },
  cashiers: { label: 'Cashiers' },
  pharmacists: { label: 'Pharmacists' },
  orders_by_status: { label: 'Orders by status' },
  deposits: { label: 'Deposits' },
  deliveries_by_week: { label: 'Deliveries by week' },
  rating_distribution: { label: 'Distribution of stars' },
  lowest_rated: { label: 'Lowest-rated comments' },
  // numbers and columns
  revenue: { label: 'Revenue' },
  gross_margin: { label: 'Gross margin' },
  margin: { label: 'Margin' },
  margin_percent: { label: 'Margin rate' },
  sales_count: { label: 'Sales' },
  average_basket: { label: 'Average basket' },
  online_orders: { label: 'Online orders' },
  deliveries: { label: 'Deliveries' },
  new_customers: { label: 'New customers' },
  active_customers: { label: 'Active customers' },
  stock_value: { label: 'Stock value' },
  expiring_value: { label: 'Expiring in 30 days' },
  expired_value: { label: 'Expired stock value' },
  forfeited_deposits: { label: 'Forfeited deposits' },
  average_rating: { label: 'Average rating' },
  review_count: { label: 'Reviews' },
  low_stock_count: { label: 'Items below threshold' },
  write_off_value: { label: 'Value written off' },
  purchase_orders_received: { label: 'Purchase orders received' },
  employees: { label: 'Employees' },
  shifts_worked: { label: 'Shifts worked' },
  orders_approved: { label: 'Orders approved' },
  orders_rejected: { label: 'Orders rejected' },
  average_approval_minutes: { label: 'Average approval time (min)' },
  batches_received: { label: 'Batches received' },
  meetings_attended: { label: 'Meetings attended' },
  no_shows: { label: 'Not collected' },
  waiting_list_requests: { label: 'Waiting-list requests' },
  repeat_orders_active: { label: 'Repeat orders active' },
  repeat_orders_paused: { label: 'Repeat orders paused' },
  delivery_orders: { label: 'Delivery orders' },
  delivered: { label: 'Delivered' },
  cancelled: { label: 'Cancelled' },
  still_open: { label: 'Still open' },
  delivery_fees: { label: 'Delivery fees' },
  date: { label: 'Date' },
  week: { label: 'Week' },
  category: { label: 'Category' },
  product: { label: 'Product' },
  quantity: { label: 'Quantity' },
  channel: { label: 'Channel' },
  payment_method: { label: 'Payment' },
  employee: { label: 'Employee' },
  available: { label: 'Available' },
  threshold: { label: 'Threshold' },
  batch_number: { label: 'Batch' },
  expiry_date: { label: 'Expiry date' },
  value: { label: 'Value' },
  reason: { label: 'Reason' },
  purchase_order: { label: 'Purchase order' },
  supplier: { label: 'Supplier' },
  status: { label: 'Status' },
  orders: { label: 'Orders' },
  amount: { label: 'Amount' },
  stars: { label: 'Stars' },
  reviews: { label: 'Reviews' },
  customer: { label: 'Customer' },
  comment: { label: 'Comment' },
  reply: { label: 'Reply' },
};

export const keyLabel = (key) => (KEY_LABELS[key] ? t(KEY_LABELS[key].label) : key);

const CHANNELS = {
  in_store: { label: 'In store' },
  pickup: { label: 'Pickup' },
  delivery: { label: 'Delivery' },
};
export const channelLabel = (key) => t(CHANNELS[key]?.label || key);

const PAYMENTS = {
  cash: { label: 'Cash' },
  card: { label: 'Card' },
};
export const paymentLabel = (key) => t(PAYMENTS[key]?.label || key);

export const SHIFT_TYPES = ['morning', 'afternoon', 'night_duty'];
const SHIFTS = {
  morning: { label: 'Morning' },
  afternoon: { label: 'Afternoon' },
  night_duty: { label: 'Night duty' },
};
export const shiftLabel = (key) => t(SHIFTS[key]?.label || key);

export const EMPLOYMENT_STATUSES = ['active', 'on_leave', 'left'];
const EMPLOYMENT = {
  active: { label: 'Active', color: 'green' },
  on_leave: { label: 'On leave', color: 'yellow' },
  left: { label: 'Left', color: 'gray' },
};
export const employmentLabel = (key) => t(EMPLOYMENT[key]?.label || key);
export const employmentColor = (key) => EMPLOYMENT[key]?.color || 'gray';

export const REPORT_TYPES = ['sales', 'stock', 'employees', 'customers', 'deliveries', 'reviews'];
const REPORTS = {
  sales: { label: 'Sales report' },
  stock: { label: 'Stock report' },
  employees: { label: 'Employee report' },
  customers: { label: 'Customer report' },
  deliveries: { label: 'Deliveries report' },
  reviews: { label: 'Reviews report' },
};
export const reportLabel = (key) => t(REPORTS[key]?.label || key);

// Monday = 0, as sent by the server.
const WEEKDAYS = [
  { label: 'Mon' }, { label: 'Tue' }, { label: 'Wed' }, { label: 'Thu' }, { label: 'Fri' }, { label: 'Sat' }, { label: 'Sun' },
];
export const weekdayLabel = (index) => t(WEEKDAYS[index].label);

const RESPONSES = {
  pending: { label: 'No answer yet', color: 'gray' },
  attending: { label: 'Attending', color: 'green' },
  declined: { label: "Can't attend", color: 'orange' },
};
export const responseLabel = (key) => t(RESPONSES[key]?.label || key);
export const responseColor = (key) => RESPONSES[key]?.color || 'gray';
