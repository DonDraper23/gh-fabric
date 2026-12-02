import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'cheerio';
import { live } from './cms.mjs';

const root='dist';
const publication=JSON.parse(await readFile(join(root,'publication.json'),'utf8'));
const paths=new Set(['/',...publication.pages.map(p=>p.path)]);
const media=new Set();
for(const path of paths) {
  const markup=await readFile(join(root,path,'index.html'),'utf8');
  const $=load(markup);
  assert.equal($('h1').length,1,`One main title on ${path}`);
  assert.equal($('link[rel="canonical"]').attr('href'),new URL(path,live).href);
  assert(!$('script[src*="wp.com"],#marketingbar,.wpcom-site-banner').length);
  for(const el of $('img').toArray()) {
    const src=$(el).attr('src');
    if(src.startsWith('/media/'))media.add(src);
    assert(!/wordpress\.com|\.wp\.com/.test(src),`Source-host image on ${path}`);
    for(const resource of ($(el).attr('srcset')||'').split(',')){
      const file=resource.trim().split(' ')[0];if(file.startsWith('/media/'))media.add(file);
    }
  }
  const wa=$('a[href^="https://wa.me/"]');
  assert(wa.length,`Contact on ${path}`);
  for(const x of wa.toArray())assert.equal(new URL($(x).attr('href')).pathname,'/8613967549919');
  if(publication.products.includes(path)) {
    assert($('main a[href^="https://wa.me/"]').length,`Product contact on ${path}`);
    const og=$('meta[property="og:image"]').attr('content');
    if(og){const u=new URL(og);assert.equal(u.origin,live);media.add(u.pathname);}
  }
  if(path==='/'){
    for(const product of publication.products)assert($('#fabrics a').toArray().some(x=>$(x).attr('href')===product),`Catalogue link ${product}`);
    assert.equal($('#samples').length,1);
  }
}
// Language editions: every one must stand on its own and point at its siblings.
const i18n=JSON.parse(await readFile(join(root,'i18n.json'),'utf8'));
const hreflangs=async path=>{
  const $=load(await readFile(join(root,path,'index.html'),'utf8'));
  return $('link[rel="alternate"][hreflang]').toArray().map(el=>({hreflang:$(el).attr('hreflang'),href:$(el).attr('href')}));
};
for(const page of i18n.pages) {
  const language=i18n.languages.find(l=>l.code===page.lang);
  const url=new URL(page.path,live).href;
  const $=load(await readFile(join(root,page.path,'index.html'),'utf8'));
  assert.equal($('html').attr('lang'),language.htmlLang,`Language of ${page.path}`);
  assert.equal($('html').attr('dir'),language.dir,`Direction of ${page.path}`);
  assert.equal($('h1').length,1,`One main title on ${page.path}`);
  assert.equal($('link[rel="canonical"]').attr('href'),url);
  assert.equal($('meta[property="og:url"]').attr('content'),url);
  assert.equal($('.lang-switch').length,1,`Language links on ${page.path}`);
  assert(!$('script[src*="wp.com"],#marketingbar,.wpcom-site-banner').length);
  for(const el of $('img').toArray()) {
    const src=$(el).attr('src');
    if(src.startsWith('/media/'))media.add(src);
    assert(!/wordpress\.com|\.wp\.com/.test(src),`Source-host image on ${page.path}`);
    for(const resource of ($(el).attr('srcset')||'').split(',')){
      const file=resource.trim().split(' ')[0];if(file.startsWith('/media/'))media.add(file);
    }
  }
  const wa=$('a[href^="https://wa.me/"]');
  assert(wa.length,`Contact on ${page.path}`);
  for(const x of wa.toArray())assert.equal(new URL($(x).attr('href')).pathname,'/8613967549919');
  for(const link of $('a[href^="/"]').toArray()) {
    const target=new URL($(link).attr('href'),live).pathname;
    if(!target.startsWith('/media/')&&target!=='/site.css')await access(join(root,target,'index.html'));
  }
  const own=await hreflangs(page.path);
  assert(own.some(a=>a.hreflang===language.htmlLang&&a.href===url),`Self link on ${page.path}`);
  assert(own.some(a=>a.hreflang==='en'&&a.href===new URL(page.source,live).href),`English link on ${page.path}`);
  assert(own.some(a=>a.hreflang==='x-default'),`Default link on ${page.path}`);
  const source=await hreflangs(page.source);
  assert(source.some(a=>a.hreflang===language.htmlLang&&a.href===url),`English page ${page.source} does not link to ${page.path}`);
  assert.deepEqual(own.map(a=>a.href).sort(),source.map(a=>a.href).sort(),`Same language links on ${page.path} and ${page.source}`);
}
for(const language of i18n.languages)assert(i18n.pages.some(p=>p.lang===language.code&&p.source==='/'),`${language.code} home page`);
await Promise.all([...media].map(p=>access(join(root,p))));
console.log(`Verified ${paths.size} public pages, ${i18n.pages.length} translated pages, ${publication.products.length} catalogue entries and ${media.size} local image variants.`);
