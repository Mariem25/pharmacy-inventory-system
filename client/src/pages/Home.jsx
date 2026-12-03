// / — the public home page: the one page anyone can open without logging in.
// The pharmacy's name and mark, one sentence on what it offers, today's
// hours and duty status, where to find it, the category tiles, and the
// way in (log in or create an account). Logged-in users go straight to
// their own first page, as before.
//
// Built with the tasteskill kit (DESIGN.md, Storefront style, "Public home
// page"; DECISIONS.md, Change 15). The kit's files live in public/assets/,
// unchanged, and are loaded only while this page is open: useDesignKit()
// adds them when the page opens and takes them away when it closes, so no
// other page ever sees the kit's CSS.
//
// Every fact comes from the database through two public routes:
// GET /api/pharmacy and GET /api/categories.
import { useLayoutEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { homeFor } from '../store/authSlice';
import { ErrorState, SkeletonBlocks } from '../components/States';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { LogoMark, PHARMACY_NAME } from '../components/PharmacyLogo';
import { ALL_CATEGORIES_STYLE, categoryStyle } from '../categoryStyle';
import { CategoryTile } from './Catalog';
import { dayName, mapUrl, todayHours, todayNumber } from './PharmacyInfo';
import { t } from '../i18n';

// ---------------------------------------------------------------------------
// The design kit, for this page only
// ---------------------------------------------------------------------------
const KIT_STYLES = ['/assets/system.css', '/assets/motion/motion.css', '/assets/layout/layout.css'];
const KIT_SCRIPTS = ['/assets/system.js', '/assets/motion/motion.js', '/assets/layout/layout.js'];
// What the kit reads on <html> (tasteskill: a "place" page, short, soft corners, arrow buttons).
const HTML_ATTRIBUTES = { 'data-type': 'place', 'data-page-mode': 'short', 'data-radius': 'soft', 'data-buttons': 'arrow', 'data-motion': '' };
const META = {
  'page-type': 'place',
  'site-kind': 'other',
  'page-kind': 'place',
};
// A module runs its own init() the first time it is imported; after that
// (coming back to this page) we call init() ourselves.
const importedOnce = new Set();

async function runKitScripts() {
  for (const path of KIT_SCRIPTS) {
    const url = new URL(path, window.location.origin).href;
    const module = await import(/* @vite-ignore */ url);
    if (importedOnce.has(path)) module.default?.init?.();
    importedOnce.add(path);
  }
}

// Adds the kit's stylesheets, <html> attributes and <meta> tags; removes
// them all when the page closes. Returns true once the styles have loaded,
// so the page never shows unstyled for a moment.
function useDesignKit(description) {
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const html = document.documentElement;
    const added = [];
    let waiting = KIT_STYLES.length;

    for (const href of KIT_STYLES) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = link.onerror = () => {
        waiting -= 1;
        if (waiting === 0) setReady(true);
      };
      document.head.appendChild(link);
      added.push(link);
    }
    for (const [name, content] of Object.entries({ ...META, description })) {
      const meta = document.createElement('meta');
      meta.name = name;
      meta.content = content;
      document.head.appendChild(meta);
      added.push(meta);
    }
    for (const [name, value] of Object.entries(HTML_ATTRIBUTES)) html.setAttribute(name, value);
    html.classList.add('home'); // scopes styles/home.css

    return () => {
      added.forEach((element) => element.remove());
      for (const name of Object.keys(HTML_ATTRIBUTES)) html.removeAttribute(name);
      html.classList.remove('home', 'm-enter', 'm-enter-done');
    };
  }, [description]);

  return ready;
}

// The address's first part (the street) is set large; the rest stays small.
function splitAddress(address) {
  const comma = address.indexOf(',');
  return comma === -1 ? [address, ''] : [address.slice(0, comma), address.slice(comma + 1).trim()];
}

// "mon", "tue"... for the kit's hours list, which marks today's row itself.
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// One line about today, built from the opening hours in the database.
function todayLine(today) {
  if (!today) return '';
  const hours = today.is_open ? t('Open today from {from} to {to}.', { from: today.opens_at, to: today.closes_at }) : t('Closed today.');
  return today.is_on_duty ? `${hours} ${t('The pharmacy is on duty (de garde) today.')}` : hours;
}

export default function Home() {
  const { user, status } = useSelector((state) => state.auth);
  const pharmacy = useApi(() => api.get('/pharmacy'), []);
  const categories = useApi(() => api.get('/categories'), []);
  const kitReady = useDesignKit(t('Order medicines online and collect them at the counter.'));
  const dataReady = Boolean(pharmacy.data && categories.data);

  // The hero's entrance (the kit's motion layer) needs html.m-enter before
  // the hero is painted, then the kit's scripts. Runs once the page is drawn.
  useLayoutEffect(() => {
    if (!kitReady || !dataReady) return undefined;
    const html = document.documentElement;
    html.classList.add('m-enter');
    const timer = setTimeout(() => html.classList.add('m-enter-done'), 700);
    runKitScripts().catch((error) => console.warn('Design kit not loaded', error));
    return () => clearTimeout(timer);
  }, [kitReady, dataReady]);

  // Logged in: this page has nothing for you; go to your own first page.
  if (status === 'loading') return null;
  if (user) return <Navigate to={homeFor(user)} replace />;
  if (!kitReady) return null;

  if (pharmacy.error || categories.error) {
    return (
      <main className="home-state">
        <ErrorState
          error={pharmacy.error || categories.error}
          onRetry={() => {
            pharmacy.reload();
            categories.reload();
          }}
        />
      </main>
    );
  }
  if (!dataReady) {
    return (
      <main className="home-state" aria-label={t('Loading')}>
        <SkeletonBlocks count={4} />
      </main>
    );
  }

  const info = pharmacy.data.pharmacy;
  const hours = pharmacy.data.hours;
  const today = todayHours(hours);
  const [street, rest] = splitAddress(info.address);
  // Opens a map search for the address as written (no coordinates in the link).
  const mapsLink = `https://www.openstreetmap.org/search?query=${encodeURIComponent(info.address)}`;
  // A tile leads to the customer login, which returns to that category afterwards.
  const tileLink = (to) => ({ to: '/login?role=customer', state: { from: to } });

  // No wrapper element: the kit expects header.nav, main and footer.closing at the top.
  return (
    <>
      <a className="skip-link" href="#main">
        {t('Skip to content')}
      </a>

      <header className="nav">
        <div className="wrap nav__bar">
          <a className="nav__logo" href="#main">
            <LogoMark size={28} />
            <span>{info.name || PHARMACY_NAME}</span>
          </a>
          <nav className="nav__links" aria-label={t('Main')}>
            <div className="nav__item">
              <a className="nav__link" href="#visit">
                {t('Hours and address')}
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#categories">
                {t('Medicines')}
              </a>
            </div>
          </nav>
          <div className="nav__actions">
            <LanguageSwitcher compact />
            <Link className="nav__link" to="/login">
              {t('Log in')}
            </Link>
          </div>
          {/* On a phone the links and the language switcher move into a sheet (the kit's system.js). */}
          <button className="nav__toggle" type="button" aria-expanded="false" aria-label={t('Menu')}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <main id="main">
        {/* Screen 1: who and what, today's hours, the way in. */}
        <section className="hero hero--statement ground-brand" data-enter aria-labelledby="hero-h" style={{ '--h': 1 }}>
          <div className="wrap">
            <div className="hero-text hero__in">
              <div>
                <span className="home-mark">
                  <LogoMark size={56} inverse />
                </span>
                <h1 id="hero-h">{info.name}</h1>
                <p className="hero__lead">
                  {t('Reserve medicines online and collect them at the counter. Items without a prescription can also be delivered.')}
                </p>
                <p className="home-today" data-today={today?.is_open ? 'open' : 'closed'}>
                  {todayLine(today)}
                </p>
                <div className="btn-row">
                  <Link className="btn btn--primary" to="/register">
                    {t('Create an account')}
                  </Link>
                  <Link className="btn btn--secondary" to="/login">
                    {t('Log in')}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Screen 2: where it is and when it is open. */}
        <section className="section" id="visit" data-place="visit" aria-labelledby="visit-h" style={{ '--h': 1 }}>
          <div className="wrap">
            <div className="section-head">
              <h2 id="visit-h">{t('Opening hours and address')}</h2>
            </div>
            <p className="type-moment">
              <a href={mapsLink} target="_blank" rel="noopener noreferrer">
                {street}
              </a>
            </p>
            {rest && <p className="home-address-rest">{rest}</p>}

            <div className="grid home-visit">
              <div className="span-6 visit">
                <div className="visit__head">
                  <p className="t-label muted">{t('Opening hours')}</p>
                </div>
                <dl className="hours" data-tz="Africa/Tunis">
                  {hours.map((day) => (
                    <div key={day.day_of_week} className="home-hours-row">
                      <dt data-days={DAY_KEYS[day.day_of_week - 1]}>
                        {dayName(day.day_of_week)}
                        {day.day_of_week === todayNumber() && <span className="sr-only"> ({t('Today')})</span>}
                      </dt>
                      <dd>
                        {day.is_open ? `${day.opens_at} – ${day.closes_at}` : t('Closed')}
                        {day.is_on_duty && <span className="home-duty"> · {t('On duty')}</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
                {info.hours_note && <p className="home-note">{info.hours_note}</p>}
              </div>
              <div className="span-6 start-7 home-map">
                <iframe
                  title={t('Map showing {name}', { name: info.name })}
                  src={mapUrl(info.latitude, info.longitude)}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Screen 3: what it sells, by category. */}
        <section className="section" id="categories" aria-labelledby="categories-h" style={{ '--h': 1 }}>
          <div className="wrap">
            <div className="section-head">
              <h2 id="categories-h">{t('Medicines and care products by category')}</h2>
              <p>{t('Log in to see prices and stock, and to order.')}</p>
            </div>
            <div className="home-tiles">
              <CategoryTile
                {...tileLink('/products?category=all')}
                name={t('All categories')}
                count={categories.data.total_products}
                look={ALL_CATEGORIES_STYLE}
                storefront
              />
              {categories.data.categories.map((category) => (
                <CategoryTile
                  key={category.id}
                  {...tileLink(`/products?category=${category.id}`)}
                  name={category.name}
                  count={category.product_count}
                  look={categoryStyle(category)}
                  storefront
                />
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* The close: the way in again, then the footer. */}
      <footer className="footer closing" aria-labelledby="close-h">
        <div className="wrap">
          <div className="closing__cta">
            <div className="section-head">
              <h2 id="close-h">{t('Order online, collect at the counter')}</h2>
              <p>{t('Your account keeps your orders, repeat orders and waiting list in one place.')}</p>
            </div>
            <div className="btn-row">
              <Link className="btn btn--primary" to="/register">
                {t('Create an account')}
              </Link>
            </div>
          </div>
          <div className="closing__links">
            <div className="grid">
              <div className="span-6 stack-5">
                <a className="nav__logo" href="#main">
                  <LogoMark size={28} />
                  <span>{info.name}</span>
                </a>
              </div>
              <div className="span-3 start-7 footer__col">
                <h3 className="t-label">{t('Pharmacy')}</h3>
                <ul>
                  <li>
                    <a className="link" href="#visit">
                      {t('Opening hours and address')}
                    </a>
                  </li>
                  <li>
                    <a className="link" href="#categories">
                      {t('Medicines')}
                    </a>
                  </li>
                </ul>
              </div>
              <div className="span-3 footer__col">
                <h3 className="t-label">{t('Account')}</h3>
                <ul>
                  <li>
                    <Link className="link" to="/login">
                      {t('Log in')}
                    </Link>
                  </li>
                  <li>
                    <Link className="link" to="/register">
                      {t('Create an account')}
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
            <div className="footer__legal">
              <span>{info.name}</span>
              <span>{t('Map data from OpenStreetMap.')}</span>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
