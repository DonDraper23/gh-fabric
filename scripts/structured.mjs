import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'cheerio';
import { live } from './cms.mjs';

// Facts shown in the footer of every page. check.mjs compares them with the markup.
export const company = {
  name: 'GH-Fabric',
  email: 'info@gh-fabric.com',
  telephone: '+86 139 6754 9919',
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Room 710, Yinan Center, 1088 Jinkeqiao Avenue',
    addressLocality: 'Keqiao, Shaoxing',
    addressRegion: 'Zhejiang',
    addressCountry: 'CN'
  },
  sameAs: ['https://www.instagram.com/ghfabric2011/', 'https://www.facebook.com/profile.php?id=61557913450707']
};

const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const absolute = value => value ? new URL(value, live).href : undefined;
const isCode = value => /^[A-Z]{2,}[A-Z0-9-]*\d{3,}$/.test(value);

// Fabric details are written as <p><strong>Label</strong><br>Value</p>.
function details($) {
  const pairs = [];
  $('main p').each((_, node) => {
    if ($(node).closest('.trade-terms').length) return;
    const el = $(node), label = clean(el.children('strong').first().text());
    if (!label || !el.children('br').length) return;
    const value = clean(el.clone().children('strong').remove().end().text());
    if (value) pairs.push({label, value});
  });
  return pairs;
}

function organization($, url) {
  const logo = $('link[rel="icon"]').attr('href');
  return {
    '@type': 'Organization',
    '@id': new URL('/#organization', live).href,
    name: company.name,
    url: new URL('/', live).href,
    ...(logo ? {logo: absolute(logo)} : {}),
    email: company.email,
    telephone: company.telephone,
    address: company.address,
    sameAs: company.sameAs
  };
}

function website($, languages, url) {
  return {
    '@type': 'WebSite',
    '@id': new URL('/#website', live).href,
    url: new URL('/', live).href,
    name: company.name,
    description: clean($('meta[name="description"]').attr('content')),
    inLanguage: languages,
    publisher: {'@id': new URL('/#organization', live).href}
  };
}

// Prices change from order to order, so a product never carries an offer or price.
function product($, url) {
  const name = clean($('main h1').first().text());
  const pairs = details($).filter(pair => pair.value !== name);
  const sku = pairs.find(pair => isCode(pair.value))?.value;
  const image = $('meta[property="og:image"]').attr('content');
  return {
    '@type': 'Product',
    '@id': url + '#product',
    name,
    description: clean($('meta[name="description"]').attr('content')),
    url,
    ...(image ? {image: absolute(image)} : {}),
    ...(sku ? {sku} : {}),
    brand: {'@type': 'Brand', name: company.name},
    ...(pairs.length ? {additionalProperty: pairs.map(({label, value}) => ({'@type': 'PropertyValue', name: label, value}))} : {})
  };
}

export async function addStructuredData({root}) {
  const publication = JSON.parse(await readFile(join(root, 'publication.json'), 'utf8'));
  const report = JSON.parse(await readFile(join(root, 'i18n.json'), 'utf8').catch(() => '{"languages":[],"pages":[]}'));
  const languages = ['en', ...report.languages.map(l => l.htmlLang)];
  const pages = [
    ...['/', ...publication.pages.map(p => p.path)].map(path => ({path, source: path})),
    ...(publication.notes || []).map(path => ({path, source: path})),
    ...report.pages.map(p => ({path: p.path, source: p.source}))
  ];
  const products = new Set(publication.products);
  const homes = new Set(['/', ...report.pages.filter(p => p.source === '/').map(p => p.path)]);
  for (const {path, source} of new Map(pages.map(p => [p.path, p])).values()) {
    const file = join(root, path, 'index.html');
    const $ = load(await readFile(file, 'utf8'));
    const url = new URL(path, live).href;
    const graph = [];
    if (homes.has(path)) graph.push(organization($, url), website($, languages, url));
    if (products.has(source)) graph.push(product($, url));
    if (publication.notes?.includes(source) && $('article.note').length) {
      graph.push({
        '@type': 'Article', url, mainEntityOfPage: url, inLanguage: $('html').attr('lang'),
        headline: clean($('main h1').text()),
        description: $('meta[name="description"]').attr('content'),
        image: $('meta[property="og:image"]').attr('content'),
        author: {'@type': 'Organization', name: company.name, url: absolute('/')}
      });
    }
    if (!graph.length) continue;
    $('script[type="application/ld+json"]').remove();
    const json = JSON.stringify({'@context': 'https://schema.org', '@graph': graph}).replace(/</g, '\\u003c');
    $('head').append(`<script type="application/ld+json">${json}</script>`);
    await writeFile(file, $.html());
  }
}
