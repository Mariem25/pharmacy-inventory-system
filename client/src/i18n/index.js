// Interface languages: English, French, Arabic.
//
// How it works (small enough to explain at the demo):
//   * Every text on screen goes through t('English text').
//   * The English sentence IS the key. fr.js and ar.js map each English
//     sentence to its translation. A sentence missing from a dictionary
//     is shown in English, so nothing ever disappears.
//   * Values are put into sentences with {placeholders}:
//       t('Order #{id} placed', { id: 12 })
//   * The current language lives in Redux (store/languageSlice.js). App.jsx
//     calls setCurrentLanguage() on every render and remounts the pages
//     when it changes, so every t() call runs again in the new language.
//   * Arabic is written right to left: App.jsx sets <html dir="rtl">, and
//     the CSS uses "start"/"end" instead of "left"/"right".
//
// Product names, doses and the seed data are not translated (real names).
import fr from './fr.js';
import ar from './ar.js';

export const LANGUAGES = {
  en: { label: 'English', dir: 'ltr' },
  fr: { label: 'Français', dir: 'ltr' },
  ar: { label: 'العربية', dir: 'rtl' },
};

const DICTIONARIES = { en: {}, fr, ar };

let current = 'en';

export function setCurrentLanguage(language) {
  current = LANGUAGES[language] ? language : 'en';
}

export const getCurrentLanguage = () => current;

// Puts the values into the {placeholders} of a sentence.
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? vars[name] : match));

// Translates one English sentence into the current language.
export function t(text, vars = {}) {
  return fill(DICTIONARIES[current][text] ?? text, vars);
}

// The language a visitor chose before logging in, remembered in this browser.
const STORAGE_KEY = 'pharmacy-language';

export function loadSavedLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES[saved] ? saved : null;
  } catch {
    return null;
  }
}

export function saveLanguage(language) {
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Storage blocked: the language still works until the page is closed.
  }
}

// Server errors in the user's language.
// The server answers in English. Field messages come with a template
// (details_i18n) that we translate here. For the main message: a fixed
// sentence is looked up as is; a sentence with names or numbers inside
// gets a general translation chosen by its error code.
const GENERAL_MESSAGE_BY_CODE = {
  INSUFFICIENT_STOCK: 'Not enough stock for this quantity.',
  INVALID_TRANSITION: 'This action is not possible in the current state.',
  FORBIDDEN: 'Your role is not allowed to do this.',
  NOT_FOUND: 'Not found.',
  PRODUCT_INACTIVE: 'One of the products is no longer sold.',
  PRODUCT_IN_STOCK: 'This product is in stock. You can order it now.',
  DUPLICATE_BATCH: 'This batch number already exists for this product.',
  DEPOSIT_REQUIRED: 'A refundable deposit is required to place an online order.',
  VALIDATION_ERROR: 'Some fields need fixing.',
};

export function translateServerError(code, message, details = {}, detailsI18n = {}, messageI18n = null) {
  const translatedDetails = {};
  for (const [field, text] of Object.entries(details || {})) {
    const template = detailsI18n?.[field];
    translatedDetails[field] = template ? t(template.template, template.vars) : t(text);
  }
  if (current === 'en') return { message, details: translatedDetails };

  const dictionary = DICTIONARIES[current];
  let translatedMessage = message;
  if (messageI18n?.template) translatedMessage = t(messageI18n.template, messageI18n.vars);
  else if (dictionary[message]) translatedMessage = dictionary[message];
  else if (GENERAL_MESSAGE_BY_CODE[code]) translatedMessage = t(GENERAL_MESSAGE_BY_CODE[code]);
  return { message: translatedMessage, details: translatedDetails };
}
