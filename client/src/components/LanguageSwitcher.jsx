// Language switcher (top bar, sidebar, login and register pages).
import { useDispatch, useSelector } from 'react-redux';
import { Languages } from 'lucide-react';
import { LANGUAGES, t } from '../i18n';
import { changeLanguage } from '../store/languageSlice';

export function LanguageSwitcher({ compact = false }) {
  const dispatch = useDispatch();
  const language = useSelector((state) => state.language.current);

  return (
    <label className={`language-switcher ${compact ? 'language-switcher-compact' : ''}`} title={t('Language')}>
      <Languages size={16} aria-hidden="true" />
      <span className="visually-hidden">{t('Language')}</span>
      <select className="input input-small" value={language} onChange={(event) => dispatch(changeLanguage(event.target.value))}>
        {Object.entries(LANGUAGES).map(([code, { label }]) => (
          // Each language is written in its own language, so anyone can find theirs.
          <option key={code} value={code} lang={code}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
