// Small pieces used only on the customer pages (DESIGN.md, "Storefront style").
import { Store, Truck, Wallet } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { categoryAccent } from '../categoryAccent';
import { formatMoney } from '../format';
import { t } from '../i18n';

// The small coloured dot before a category name. Decorative: the name is always next to it.
export function CategoryDot({ category }) {
  const { accent } = categoryAccent(category);
  return <span className={`cat-dot cat-dot-${accent}`} aria-hidden="true" />;
}

// A category name with its dot, for cards and the product page.
export function CategoryLabel({ category }) {
  return (
    <span className="cat-label">
      <CategoryDot category={category} />
      {category.name}
    </span>
  );
}

// A row of facts, each an icon in a mint circle, a bold line and a second line
// (Parapharmacie.tn). facts: [{ icon, title, text, href? }]; with href the title is a link.
export function ServiceFacts({ facts, label }) {
  return (
    <ul className="service-facts" aria-label={label}>
      {facts.map(({ icon: Icon, title, text, href }) => (
        <li key={title} className="service-fact">
          <span className="service-fact-icon" aria-hidden="true">
            <Icon size={20} />
          </span>
          <span>
            <strong>{href ? <a href={href}>{title}</a> : title}</strong>
            <span className="service-fact-text">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// How ordering works, from the server's own rules (deposit, delivery fee,
// pickup window). Shown under the cart and on the empty cart.
export function OrderServiceFacts() {
  const { data } = useApi(() => api.get('/orders/checkout-info'), []);
  if (!data) return null;
  return (
    <ServiceFacts
      label={t('How ordering works')}
      facts={[
        { icon: Store, title: t('Pickup at the counter'), text: t('Ready once a pharmacist has approved your order.') },
        { icon: Wallet, title: t('Refundable deposit'), text: t('{amount} paid now, deducted from what you pay.', { amount: formatMoney(data.deposit_amount) }) },
        { icon: Truck, title: t('Delivery'), text: t('Items without a prescription, {fee}, cash on delivery.', { fee: formatMoney(data.delivery_fee) }) },
      ]}
    />
  );
}
