// The frame of the public pages (login, register): the form on the start
// side, the pharmacy panel on the end side (DESIGN.md, "Public pages").
//
// The panel says what the app does, in facts the app keeps, and shows one
// object from the pharmacy's world: a pickup slip, drawn in code with lines
// from the demo data (order 813, its two medicines and their batches).
// It is an illustration, so screen readers skip it.
import { Check } from 'lucide-react';
import { PharmacyLogo } from './PharmacyLogo';
import { LanguageSwitcher } from './LanguageSwitcher';
import { formatMoney, ltr } from '../format';
import { t } from '../i18n';

const SLIP_LINES = [
  { name: 'Amlor 5 mg', price: 11.2, lot: 'AML-2506', expiry: '2027-06-23' },
  { name: 'Glucophage 850 mg', price: 5.8, lot: 'GLU-2505', expiry: '2027-06-03' },
];
const SLIP_DEPOSIT = 4;

function PickupSlip() {
  const total = SLIP_LINES.reduce((sum, line) => sum + line.price, 0);
  return (
    <div className="slip" aria-hidden="true">
      <div className="slip-head">
        <span className="slip-title">{t('Order #{id}', { id: 813 })}</span>
        <span className="badge badge-blue">{t('Ready for pickup')}</span>
      </div>
      <ul className="slip-lines">
        {SLIP_LINES.map((line) => (
          <li key={line.lot} className="slip-line">
            <span className="slip-name">
              1 × {line.name} <span className="badge badge-blue">Rx</span>
            </span>
            <span className="slip-price">{formatMoney(line.price)}</span>
            <span className="stamp">{t('Lot {lot} · EXP {date}', { lot: ltr(line.lot), date: ltr(line.expiry) })}</span>
          </li>
        ))}
      </ul>
      <div className="slip-total">
        <span>{t('To pay at pickup')}</span>
        <span className="slip-price">{formatMoney(total - SLIP_DEPOSIT)}</span>
      </div>
    </div>
  );
}

const FACTS = [
  'Prescription medicines wait for a pharmacist’s approval before they are packed.',
  'Items without a prescription can be delivered, cash on delivery.',
  'Every box is sold from the batch that expires first.',
];

export function AuthShell({ children, wide = false }) {
  return (
    <div className="auth-shell">
      <div className="auth-main">
        <header className="auth-top">
          <PharmacyLogo size={28} />
          <LanguageSwitcher />
        </header>
        <main className={`auth-body ${wide ? 'auth-body-wide' : ''}`}>{children}</main>
      </div>

      <aside className="auth-panel" aria-labelledby="auth-panel-title">
        <div className="auth-panel-inner">
          <h2 id="auth-panel-title" className="auth-panel-title">
            {t('Order online, collect at the counter')}
          </h2>
          <ul className="auth-facts">
            {FACTS.map((fact) => (
              <li key={fact}>
                <Check size={18} aria-hidden="true" />
                <span>{t(fact)}</span>
              </li>
            ))}
          </ul>
          <PickupSlip />
        </div>
      </aside>
    </div>
  );
}
