// Languages published in addition to English (English stays at the site root).
// Each language reads its dictionary from i18n/<code>.json and is built under /<code>/.
// To add a language, add an entry here and create the matching dictionary.
// leadGroup lists that fabric group first on the home page (the English page and the others lead with womenswear):
// French is read mostly in Morocco, where the TR menswear fabric is the main interest.
export const locales = [
  {code: 'es', htmlLang: 'es', ogLocale: 'es_LA', dir: 'ltr', name: 'Español'},
  {code: 'fr', htmlLang: 'fr', ogLocale: 'fr_FR', dir: 'ltr', name: 'Français', leadGroup: 'menswear'},
  {code: 'ar', htmlLang: 'ar', ogLocale: 'ar_AR', dir: 'rtl', name: 'العربية'}
];

// Pages that stay English-only: the archive is just a picture and has no words to translate.
export const englishOnly = new Set(['/new-collection/']);

// Text that is the same in every language (names, addresses, contact details).
export const invariant = new Set([
  'GH-Fabric',
  'SPH PD DRM251105 / Plasma Satin GHBY25801',
  'Plasma Satin',
  'SPH PD · 150 cm · 135 g/m²',
  'Plasma Satin · 150 cm · 170 g/m²',
  'Instagram',
  'Facebook',
  'info@gh-fabric.com',
  'WhatsApp +86 139 6754 9919',
  'Keqiao · Shaoxing',
  'Room 710, Yinan Center, 1088 Jinkeqiao Avenue',
  'Keqiao, Shaoxing, Zhejiang, China'
]);
