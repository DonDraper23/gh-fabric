import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'cheerio';
import { localize } from './localize.mjs';
import { buildNotes } from './notes.mjs';
import { imageLibrary } from './media.mjs';
import { layout, orderBasics } from './markup.mjs';
import { addStructuredData } from './structured.mjs';

// Runs the language editions against saved copies of the English pages (test/fixtures/dist),
// so no WordPress access is needed. Run with: npm test
const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '../test/fixtures/dist');
const read = (dist, path) => readFile(join(dist, path, 'index.html'), 'utf8').then(html => load(html));
const whatsapp = $ => $('a[href^="https://wa.me/"]').toArray().map(a => new URL($(a).attr('href')).searchParams.get('text'));

async function prepare() {
  const work = await mkdtemp(join(tmpdir(), 'gh-i18n-'));
  const dist = join(work, 'dist');
  await cp(fixtures, dist, {recursive: true});
  const publication = JSON.parse(await readFile(join(dist, 'publication.json'), 'utf8'));
  const paths = ['/', ...publication.pages.map(p => p.path)];
  // The home page already carries its order basics; the build adds them to every product before localizing.
  for (const path of publication.products) {
    const file = join(dist, path, 'index.html');
    await writeFile(file, (await readFile(file, 'utf8')).replace('</main>', orderBasics() + '</main>'));
  }
  // check.mjs also confirms that every referenced image exists.
  for (const path of paths) {
    const html = await readFile(join(dist, path, 'index.html'), 'utf8');
    for (const ref of new Set(html.match(/\/media\/[\w.-]+/g) || [])) {
      await mkdir(dirname(join(dist, ref)), {recursive: true});
      await writeFile(join(dist, ref), '');
    }
  }
  return {work, dist, paths};
}

// 1. The saved pages are fully translated in every language.
{
  const {work, dist, paths} = await prepare();
  try {
    const summary = await localize({root: dist, paths, strict: true});
    assert.equal(summary.pages.length, 12, 'four pages in each of three languages');
    assert.deepEqual(summary.untranslated, {});
    await addStructuredData({root: dist});

    const es = await read(dist, '/es/');
    assert.equal(es('html').attr('lang'), 'es');
    assert.equal(es('html').attr('dir'), 'ltr');
    assert.equal(es('h1').text(), 'Telas para fabricantes de ropa de mujer y de hombre');
    assert.equal(es('link[rel="canonical"]').attr('href'), 'https://gh-fabric.com/es/');
    assert.equal(es('.brand').attr('href'), '/es/');
    assert(es('#fabrics a').toArray().some(a => es(a).attr('href') === '/es/plasma-two-tone/'), 'cards link to the Spanish product pages');
    assert.equal(es('footer a[href="/new-collection/"]').text(), 'Archivo de colecciones', 'the archive stays English-only');
    assert(whatsapp(es).every(text => text.startsWith('Hola GH-Fabric, quisiera solicitar')));

    const esPlasma = await read(dist, '/es/plasma-two-tone/');
    assert.equal(esPlasma('main a[href="/es/#fabrics"]').first().text(), '← Todas las telas');
    assert(whatsapp(esPlasma).some(text => text.includes('Color / foto: Foto de pliegues violeta')));
    assert(whatsapp(esPlasma).some(text => text.includes('muestra de Plasma bicolor.')));

    assert.match(es('.trade-terms').text(), /Pedido mínimoUnos 2000 m por color/);
    assert.match(es('.trade-terms').text(), /Normalmente 30 días/);
    assert.match(esPlasma('.trade-terms').text(), /Envío por cuenta del destinatario/);

    const frBlush = await read(dist, '/fr/blush-floral-rayon-yjaedf0058/');
    assert.match(frBlush('.trade-terms').text(), /Commande minimaleEnviron 2000 m par coloris/);
    assert.equal(frBlush('title').text(), 'Viscose fleurie rose poudré – YJAEDF0058 – GH-Fabric');
    assert(whatsapp(frBlush).every(text => text.startsWith('Bonjour GH-Fabric, je souhaite demander un échantillon')));
    assert(whatsapp(frBlush).some(text => text.startsWith('Bonjour GH-Fabric, je souhaite demander un échantillon de Viscose fleurie rose poudré – YJAEDF0058.')));
    assert.equal(frBlush('img[alt]').first().attr('alt').startsWith('Fiche de motif originale'), true);
    assert.match(frBlush.text(), /Fiche de motif originale · YJAEDF0058/);

    // Home page: audience first, womenswear and menswear groups, and the TR menswear card in every language.
    const groups = $ => $('.fabric-group').toArray().map(g => $(g).attr('data-group'));
    assert.deepEqual(groups(es), ['womenswear', 'menswear'], 'Spanish leads with womenswear');
    const fr = await read(dist, '/fr/');
    assert.equal(fr('h1').text(), 'Tissus pour fabricants de vêtements homme et femme');
    assert.deepEqual(groups(fr), ['menswear', 'womenswear'], 'French leads with the TR menswear fabric');
    assert.match(fr('[data-group="menswear"]').text(), /Tissu TR.*Tissu polyester-viscose pour vêtements homme/);
    assert(whatsapp(fr).some(text => text.startsWith('Bonjour GH-Fabric, je souhaite demander un échantillon de Tissu TR.')));
    assert.deepEqual(['#fabrics', '#how', '#contact'].map(id => fr(id).length), [1, 1, 1]);
    assert.equal(fr('.sticky-cta a').length, 1);
    const arHome = await read(dist, '/ar/');
    assert.equal(arHome('html').attr('dir'), 'rtl');
    assert.deepEqual(groups(arHome), ['womenswear', 'menswear']);
    assert.match(arHome('[data-group="menswear"]').text(), /قماش TR/);
    assert.match(arHome('.trade-terms').text(), /نحو 2000 متر لكل لون/);
    assert.equal(es('.hero .button').first().text(), 'Solicitar muestras por WhatsApp');
    assert.deepEqual(es('header nav div').first().find('a').toArray().map(a => es(a).attr('href')), ['/es/#fabrics', '/es/#how', '/es/#contact']);
    assert(!/Algeri|Algérie|Argelia|الجزائر/i.test(fr.text() + es.text() + arHome.text()), 'no edition mentions Algeria');

    const ar = await read(dist, '/ar/sand-botanical-rayon-yjaedx7089/');
    assert.equal(ar('html').attr('lang'), 'ar');
    assert.equal(ar('html').attr('dir'), 'rtl');
    assert.match(ar('.trade-terms h2').text(), /أساسيات الطلب/);
    assert.equal(ar('footer a[href^="mailto:"]').attr('dir'), 'ltr');
    assert.equal(ar('main a[href="/ar/#fabrics"]').first().text(), '→ جميع الأقمشة');
    assert.equal(ar('.lang-switch [aria-current]').text(), 'العربية');
    assert.equal(ar('.lang-switch a').length, 3);

    const home = await read(dist, '/');
    assert.equal(home('html').attr('lang'), 'en');
    assert.deepEqual(home('link[rel="alternate"]').toArray().map(l => home(l).attr('hreflang')), ['en', 'es', 'fr', 'ar', 'x-default']);
    assert.deepEqual(home('.lang-switch a').toArray().map(a => home(a).attr('href')), ['/es/', '/fr/', '/ar/']);
    const archive = await read(dist, '/new-collection/');
    assert.equal(archive('link[rel="alternate"]').length, 0, 'the archive has no translations to point at');
    assert.deepEqual(archive('.lang-switch a').toArray().map(a => archive(a).attr('href')), ['/es/', '/fr/', '/ar/']);

    const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8');
    assert(sitemap.includes('<loc>https://gh-fabric.com/ar/plasma-two-tone/</loc>'));
    assert(sitemap.includes('hreflang="x-default" href="https://gh-fabric.com/plasma-two-tone/"'));
    assert(sitemap.includes('<loc>https://gh-fabric.com/new-collection/</loc></url>'));

    const graph = $ => JSON.parse($('script[type="application/ld+json"]').html())['@graph'];
    const enHome = graph(home);
    assert.deepEqual(enHome.map(n => n['@type']), ['Organization', 'WebSite']);
    assert.equal(enHome[0].telephone, '+86 139 6754 9919');
    assert.equal(enHome[0].address.addressCountry, 'CN');
    assert.deepEqual(enHome[1].inLanguage, ['en', 'es', 'fr', 'ar']);
    const blush = graph(await read(dist, '/blush-floral-rayon-yjaedf0058/'))[0];
    assert.equal(blush['@type'], 'Product');
    assert.equal(blush.name, 'Blush Floral Rayon');
    assert.equal(blush.sku, 'YJAEDF0058');
    assert.equal(blush.url, 'https://gh-fabric.com/blush-floral-rayon-yjaedf0058/');
    assert(blush.image.startsWith('https://gh-fabric.com/media/'));
    assert(blush.additionalProperty.some(p => p.name === 'Published swatch weight' && p.value === '110 g/m²'));
    assert(!('offers' in blush), 'prices change per order, so no offer is published');
    assert(!blush.additionalProperty.some(p => /Minimum|Price|Samples|lead time/i.test(p.name)), 'order terms are not product properties');
    const esBlush = graph(await read(dist, '/es/blush-floral-rayon-yjaedf0058/'))[0];
    assert.equal(esBlush.name, 'Rayón floral rosa pálido');
    assert.equal(esBlush.sku, 'YJAEDF0058');
    assert(esBlush.additionalProperty.length >= 2);
    const plasma = graph(await read(dist, '/plasma-two-tone/'))[0];
    assert.equal(plasma.sku, undefined, 'no design code, no sku');
    assert.equal(archive('script[type="application/ld+json"]').length, 0, 'the archive has no structured data');

    execFileSync(process.execPath, [join(here, 'check.mjs')], {cwd: work, stdio: 'inherit'});
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

// 2. A product added in WordPress before it has been translated stays English-only and never blocks publishing.
{
  const {work, dist, paths} = await prepare();
  try {
    const html = (await readFile(join(dist, 'plasma-two-tone/index.html'), 'utf8')).replace(/Plasma Two-Tone/g, 'Brand New Fabric');
    await mkdir(join(dist, 'brand-new-fabric'), {recursive: true});
    await writeFile(join(dist, 'brand-new-fabric/index.html'), html.replace('https://gh-fabric.com/plasma-two-tone/', 'https://gh-fabric.com/brand-new-fabric/'));
    const summary = await localize({root: dist, paths: [...paths, '/brand-new-fabric/'], strict: false});
    assert.equal(summary.pages.length, 12);
    assert(!summary.pages.some(page => page.source === '/brand-new-fabric/'));
    const esHome = await read(dist, '/es/');
    assert.equal(esHome('link[rel="alternate"]').length, 5);
    const fresh = await read(dist, '/brand-new-fabric/');
    assert.equal(fresh('link[rel="alternate"]').length, 0);
    assert.deepEqual(fresh('.lang-switch a').toArray().map(a => fresh(a).attr('href')), ['/es/', '/fr/', '/ar/']);
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

// 3. Generate the journal alongside the saved catalogue without reaching WordPress.
{
  const {work, dist, paths} = await prepare();
  try {
    const notes = await buildNotes(imageLibrary(dist));
    const publication = JSON.parse(await readFile(join(dist,'publication.json'),'utf8'));
    publication.notes = notes.pages.map(n => n.path);
    await writeFile(join(dist,'publication.json'),JSON.stringify(publication));
    const home = await read(dist, '/');
    home('main').append(notes.home);
    await writeFile(join(dist,'index.html'), home.html());
    for (const page of notes.pages) {
      await mkdir(join(dist,page.path),{recursive:true});
      await writeFile(join(dist,page.path,'index.html'),layout(page));
    }
    const all = [...paths,...publication.notes];
    const report = await localize({root:dist,paths:all,strict:true});
    assert.equal(report.pages.length,12 + 3*publication.notes.length);
    await addStructuredData({root:dist});
    for (const prefix of ['', '/fr', '/es', '/ar']) {
      const index = await read(dist,prefix+'/fabric-notes/');
      const links = index('.note-teaser a').toArray().map(a=>index(a).attr('href'));
      assert.deepEqual(links,publication.notes.slice(1).map(path=>prefix+path));
      const front = await read(dist, prefix+'/');
      assert.equal(front('.home-notes .note-action').attr('href'),prefix+'/fabric-notes/');
      const weight = await read(dist,prefix+'/fabric-notes/sph-vs-plasma-satin/');
      assert.deepEqual(weight('output').toArray().map(el=>weight(el).attr('data-gsm')),['135','170','35']);
      assert(whatsapp(weight).some(text=>text.includes('DRM251105') && text.includes('GHBY25801')));
      const lace = await read(dist,prefix+'/fabric-notes/lace-for-lined-dresses/');
      assert.equal(lace('.note-samples a').length,4);
      const expo = await read(dist,prefix+'/fabric-notes/keqiao-autumn-2026/');
      assert(expo('figcaption').text().includes('DRM Textile'));
      assert(whatsapp(expo).some(text=>text.includes('F166')));
      const holiday = await read(dist,prefix+'/fabric-notes/chinese-new-year-2027-fabric-orders/');
      assert.equal(holiday('.note-dates tbody tr').length,4);
      const [asksDate,asksSample] = [holiday,expo].map($=>new URL($('.note-contact a').attr('href')).searchParams.get('text').split('\n')[0]);
      assert(asksDate.includes('GH-Fabric') && asksDate !== asksSample,'The holiday article asks for a delivery date, not a sample');
    }
    assert.equal(publication.products.length,3);
    execFileSync(process.execPath,[join(here,'check.mjs')],{cwd:work,stdio:'inherit'});
  } finally {
    await rm(work,{recursive:true,force:true});
  }
}
console.log('Language editions passed.');
