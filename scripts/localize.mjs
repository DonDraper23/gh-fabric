import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { load } from 'cheerio';
import { live } from './cms.mjs';
import { locales, englishOnly, invariant } from '../i18n/locales.mjs';

// Builds the Spanish, French and Arabic editions from the finished English pages.
//
// The English site is generated from WordPress. Rather than copying that content into
// per-language pages by hand, each edition is produced by translating the English HTML
// with the dictionary in i18n/<code>.json: the page structure, images and catalogue
// stay in step with WordPress and only the words are swapped. A page gets a localized
// edition once its headline is in the dictionary; text without a translation stays
// English and is listed in the build log so it can be added.

const WHATSAPP = 'https://wa.me/';
const norm = value => value.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// Reference codes, numbers and units need no translation.
const codeLike = text => /^[A-Z0-9\s.,·\-–—/()+@:²%|&]*$/.test(text.replace(/g\/m²|\bcm\b/g, ''));
const absolute = path => new URL(path, live).href;
const editionPath = (code, path) => `/${code}${path}`;

async function dictionary(locale) {
  const raw = JSON.parse(await readFile(new URL(`../i18n/${locale.code}.json`, import.meta.url), 'utf8'));
  const patterns = (raw.patterns || []).map(p => ({...p, re: new RegExp(p.re)}));
  return {...locale, ...raw, patterns, strings: new Map(Object.entries(raw.strings || {}))};
}

function translator(locale) {
  const missing = new Set();
  const lookup = core => {
    if (locale.strings.has(core)) return locale.strings.get(core);
    for (const p of locale.patterns) {
      const m = core.match(p.re);
      if (!m) continue;
      return p.to.replace(/\{(\d+)\}/g, (_, i) => {
        const value = m[i] ?? '';
        return p.translate?.includes(Number(i)) ? (lookup(value) ?? value) : value;
      });
    }
    return null;
  };
  const note = core => { if (core && !invariant.has(core) && !codeLike(core)) missing.add(core); };
  // Translate one text, keeping the original wording (and noting it) when there is no entry.
  const text = value => {
    const core = norm(value);
    if (!core) return value;
    const hit = lookup(core);
    if (hit != null) return hit;
    note(core);
    return core;
  };
  // Page titles read "Name – Reference – GH-Fabric": translate each part separately.
  const title = value => {
    const core = norm(value);
    const hit = lookup(core);
    if (hit != null) return hit;
    return core.split(' – ').map(part => lookup(part) ?? (note(part), part)).join(' – ');
  };
  return {lookup, note, text, title, missing};
}

function whatsapp(href, tr, locale) {
  const url = new URL(href);
  if (!url.searchParams.has('text')) return href;
  const wa = locale.wa;
  const labels = [
    ['Fabric name, reference or post link: ', wa.reference, false],
    ['Shade / photo: ', wa.shade, true],
    ['Estimated quantity (m): ', wa.quantity, false],
    ['Destination: ', wa.destination, false]
  ];
  const message = url.searchParams.get('text').split('\n');
  const enquiry = {
    'Hi GH-Fabric, could you check sample availability for the following fabrics?': wa.availability,
    'Hi GH-Fabric, could you check the delivery date for the following order?': wa.delivery
  }[message[0]];
  const lines = message.map((line, i) => {
    if (enquiry && i === 0) return enquiry;
    if (enquiry && i === 1) return tr.text(line);
    if (line === 'Hi GH-Fabric, I would like to request a fabric swatch.') return wa.intro;
    const named = line.match(/^Hi GH-Fabric, I would like to request a swatch of (.+)\.$/);
    if (named) return wa.introNamed.replace('{name}', tr.title(named[1]));
    for (const [english, local, translateValue] of labels) {
      if (!line.startsWith(english)) continue;
      const rest = line.slice(english.length);
      return local + (translateValue && rest ? tr.text(rest) : rest);
    }
    tr.note(norm(line));
    return line;
  });
  return `${url.origin}${url.pathname}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function textNodes(root) {
  const found = [];
  (function walk(node) {
    for (const child of node.children || []) {
      if (child.type === 'text') found.push(child);
      else if (child.type === 'tag' && child.name !== 'script' && child.name !== 'style') walk(child);
    }
  })(root);
  return found;
}

export async function localize({root, paths, strict = process.env.GHF_I18N_STRICT === '1'}) {
  const pageFile = path => join(root, path, 'index.html');
  const english = new Map();
  for (const path of paths) english.set(path, await readFile(pageFile(path), 'utf8'));

  const editions = [];
  for (const locale of locales) editions.push({locale: await dictionary(locale)});
  for (const edition of editions) {
    edition.tr = translator(edition.locale);
    edition.pages = new Set();
    for (const [path, html] of english) {
      if (englishOnly.has(path)) continue;
      const heading = norm(load(html)('main h1').first().text());
      if (edition.tr.lookup(heading) != null) edition.pages.add(path);
    }
    if (!edition.pages.has('/')) {
      throw new Error(`The ${edition.locale.code} dictionary has no translation for the home page headline`);
    }
  }
  const available = new Map(editions.map(e => [e.locale.code, e.pages]));

  // Every language version of one page, for hreflang and the sitemap.
  const alternates = path => {
    const list = [{hreflang: 'en', href: absolute(path)}];
    for (const {locale, pages} of editions) {
      if (pages.has(path)) list.push({hreflang: locale.htmlLang, href: absolute(editionPath(locale.code, path))});
    }
    return list.length > 1 ? [...list, {hreflang: 'x-default', href: absolute(path)}] : [];
  };

  const addAlternates = ($, path) => {
    for (const alt of alternates(path)) $('head').append(`<link rel="alternate" hreflang="${alt.hreflang}" href="${esc(alt.href)}">`);
  };
  const switcher = ($, current, path, label) => {
    const choices = [{code: 'en', htmlLang: 'en', name: 'English'}, ...editions.filter(e => e.pages.has('/')).map(e => e.locale)];
    const target = choice => choice.code === 'en' ? path : (available.get(choice.code).has(path) ? editionPath(choice.code, path) : `/${choice.code}/`);
    const items = choices.map(choice => choice.code === current
      ? `<span lang="${choice.htmlLang}" aria-current="true">${esc(choice.name)}</span>`
      : `<a href="${esc(target(choice))}" lang="${choice.htmlLang}" hreflang="${choice.htmlLang}">${esc(choice.name)}</a>`);
    $('.site-head nav').first().append(`<div class="lang-switch" role="group" aria-label="${esc(label)}">${items.join('')}</div>`);
  };

  const written = [];
  const missingReport = {};
  for (const {locale, tr, pages} of editions) {
    const local = href => {
      if (!href || !href.startsWith('/') || href.startsWith('//')) return href;
      const url = new URL(href, live);
      return pages.has(url.pathname) ? editionPath(locale.code, url.pathname) + url.search + url.hash : href;
    };
    for (const path of pages) {
      const $ = load(english.get(path));
      tr.missing.clear();

      $('html').attr({lang: locale.htmlLang, dir: locale.dir});
      const pageTitle = tr.title($('title').text());
      $('title').text(pageTitle);
      $('meta[property="og:title"]').attr('content', pageTitle);
      for (const selector of ['meta[name="description"]', 'meta[property="og:description"]']) {
        $(selector).attr('content', tr.text($(selector).attr('content') || ''));
      }
      const url = absolute(editionPath(locale.code, path));
      $('link[rel="canonical"]').attr('href', url);
      $('meta[property="og:url"]').attr('content', url);
      $('head').append(`<meta property="og:locale" content="${locale.ogLocale}">`);

      for (const node of textNodes($('body')[0])) {
        const core = norm(node.data);
        if (!core) continue;
        const hit = tr.lookup(core);
        if (hit == null) { tr.note(core); continue; }
        node.data = node.data.match(/^\s*/)[0] + hit + node.data.match(/\s*$/)[0];
      }
      $('img[alt]').each((_, el) => { if (norm($(el).attr('alt'))) $(el).attr('alt', tr.text($(el).attr('alt'))); });
      $('[aria-label]').each((_, el) => $(el).attr('aria-label', tr.text($(el).attr('aria-label'))));
      $('a[href]').each((_, el) => {
        const href = $(el).attr('href');
        if (href.startsWith(WHATSAPP)) $(el).attr('href', whatsapp(href, tr, locale));
        else $(el).attr('href', local(href));
      });
      if (locale.dir === 'rtl') $('footer a[href^="mailto:"], footer a[href^="https://wa.me/"]').attr('dir', 'ltr');
      if (locale.leadGroup) {
        const lead = $(`.fabric-group[data-group="${locale.leadGroup}"]`), first = $('.fabric-group').first();
        if (lead.length && first.length && first.attr('data-group') !== locale.leadGroup) lead.insertBefore(first);
      }

      switcher($, locale.code, path, locale.ui?.language || 'Language');
      addAlternates($, path);

      const file = join(root, locale.code, path, 'index.html');
      await mkdir(dirname(file), {recursive: true});
      await writeFile(file, $.html());
      written.push({lang: locale.code, path: editionPath(locale.code, path), source: path});
      if (tr.missing.size) (missingReport[locale.code] ||= {})[path] = [...tr.missing];
    }
  }

  // The English pages gain the language switcher and the hreflang links.
  for (const [path, html] of english) {
    const $ = load(html);
    switcher($, 'en', path, 'Language');
    addAlternates($, path);
    await writeFile(pageFile(path), $.html());
  }

  const urls = [
    ...paths.map(path => ({loc: absolute(path), alts: alternates(path)})),
    ...written.map(page => ({loc: absolute(page.path), alts: alternates(page.source)}))
  ];
  const entry = ({loc, alts}) => `<url><loc>${esc(loc)}</loc>${alts.map(a => `<xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${esc(a.href)}"/>`).join('')}</url>`;
  await writeFile(join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.map(entry).join('')}</urlset>\n`);

  const summary = {
    languages: editions.map(({locale}) => ({code: locale.code, htmlLang: locale.htmlLang, dir: locale.dir})),
    pages: written,
    untranslated: missingReport
  };
  await writeFile(join(root, 'i18n.json'), JSON.stringify(summary) + '\n');

  const lines = [];
  for (const [code, perPage] of Object.entries(missingReport)) {
    for (const [path, strings] of Object.entries(perPage)) {
      for (const s of strings) lines.push(`${code} ${path}: ${s}`);
    }
  }
  for (const {locale, pages} of editions) {
    for (const path of paths) {
      if (!pages.has(path) && !englishOnly.has(path)) lines.push(`${locale.code} ${path}: page has no translation yet and is published in English only`);
    }
  }
  if (lines.length) {
    console.log(`Translations still to add (${lines.length}):\n${lines.map(l => '  ' + l).join('\n')}`);
    if (strict) throw new Error('Untranslated text found and GHF_I18N_STRICT=1');
  }
  console.log(`Localized ${written.length} pages in ${editions.length} languages.`);
  return summary;
}
