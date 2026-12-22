import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'cheerio';
import { live } from './cms.mjs';
import { company } from './structured.mjs';

const root='dist';
const publication=JSON.parse(await readFile(join(root,'publication.json'),'utf8'));
const paths=new Set(['/',...publication.pages.map(p=>p.path),...(publication.notes||[])]);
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
    for(const id of ['fabrics','how','contact'])assert.equal($('#'+id).length,1,`Home section #${id}`);
    assert.equal($('.hero h1').length,1);
    assert($('#fabrics .fabric-group').length>=1,'The catalogue is grouped by womenswear and menswear');
    assert($('.trade-terms').length===1&&$('.sticky-cta a[href^="https://wa.me/"]').length===1);
  }
}
// Structured data: company details on every home page, product details on every product page, never a price.
const structured=async(path,{home,product})=>{
  const $=load(await readFile(join(root,path,'index.html'),'utf8'));
  assert.equal($('.trade-terms').length,home||product?1:0,`Order basics on ${path}`);
  const scripts=$('script[type="application/ld+json"]');
  const note=$('article.note').length>0;
  if(note){
    assert.equal(scripts.length,1);
    const [article]=JSON.parse(scripts.html())['@graph'];
    assert.equal(article['@type'],'Article');
    assert.equal(article.headline,$('main h1').text());
    assert.equal(article.url,new URL(path,live).href);
    assert.equal(article.inLanguage,$('html').attr('lang'));
    assert.equal(new URL(article.image).origin,live);
    media.add(new URL(article.image).pathname);
    assert.equal($('main .note-contact a[href^="https://wa.me/"]').length,1);
    const enquiry=new URL($('.note-contact a').attr('href')).searchParams.get('text').split('\n');
    assert.equal(enquiry.length,5,'Article asks about availability and includes references on a separate line');
    assert.equal(enquiry[1],$('.note-contact p[dir="auto"]').text(),'Sample descriptions match the enquiry');
    assert(enquiry[0].includes('GH-Fabric'));
    for (const el of $('.note-samples figcaption').toArray()) {
      const code=$(el).find('strong').text();
      const link=new URL($(el).find('a').attr('href'));
      assert.equal(link.host,'wa.me');
      assert(link.searchParams.get('text').includes(code),'Incorrect swatch request for '+code);
    }
    assert.equal($('meta[property="og:type"]').attr('content'),'article');
    return;
  }
  if(!home&&!product){assert.equal(scripts.length,0,`No structured data expected on ${path}`);return;}
  assert.equal(scripts.length,1,`One structured data block on ${path}`);
  const graph=JSON.parse(scripts.html())['@graph'];
  assert(!JSON.stringify(graph).match(/"(?:offers?|price|priceCurrency|aggregateRating|review)"/),`Prices and ratings stay out of structured data on ${path}`);
  const kinds=graph.map(node=>node['@type']);
  if(home){
    assert.deepEqual(kinds.filter(kind=>kind!=='Product'),['Organization','WebSite'],`Company data on ${path}`);
    const org=graph.find(node=>node['@type']==='Organization');
    assert.equal(org.email,company.email);
    assert.equal(org.telephone,company.telephone);
    assert.equal(new URL($('footer a[href^="https://wa.me/"]').attr('href')).pathname,'/'+company.telephone.replace(/\D/g,''),`Footer phone matches the company data on ${path}`);
    assert($('footer').text().includes(company.address.streetAddress),`Footer address matches the company data on ${path}`);
  }
  if(product){
    const item=graph.find(node=>node['@type']==='Product');
    assert(item,`Product data on ${path}`);
    assert.equal(item.name,$('main h1').text().replace(/\s+/g,' ').trim());
    assert.equal(item.url,$('link[rel="canonical"]').attr('href'));
    assert(item.description&&item.image,`Description and image in the product data on ${path}`);
  }
};
for(const path of paths)await structured(path,{home:path==='/',product:publication.products.includes(path)});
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
  await structured(page.path,{home:page.source==='/',product:publication.products.includes(page.source)});
  const own=await hreflangs(page.path);
  assert(own.some(a=>a.hreflang===language.htmlLang&&a.href===url),`Self link on ${page.path}`);
  assert(own.some(a=>a.hreflang==='en'&&a.href===new URL(page.source,live).href),`English link on ${page.path}`);
  assert(own.some(a=>a.hreflang==='x-default'),`Default link on ${page.path}`);
  const source=await hreflangs(page.source);
  assert(source.some(a=>a.hreflang===language.htmlLang&&a.href===url),`English page ${page.source} does not link to ${page.path}`);
  assert.deepEqual(own.map(a=>a.href).sort(),source.map(a=>a.href).sort(),`Same language links on ${page.path} and ${page.source}`);
}
// Promises to the owner: no page mentions Algeria, and no price is ever shown (prices change with every order).
const forbidden=[[/alg[eé]r|argelia|الجزائر/i,'Algeria'],[/(?:US\$|[$€£¥]|\b(?:USD|EUR|RMB|CNY)\b)\s?\d|\d\s?(?:USD|EUR|RMB|CNY)\b/i,'a price']];
for(const path of [...paths,...i18n.pages.map(p=>p.path)]) {
  const $=load(await readFile(join(root,path,'index.html'),'utf8'));
  const meta=$('meta[name="description"],meta[property="og:description"],meta[property="og:title"]').toArray().map(m=>$(m).attr('content')).join(' ');
  $('script,style').remove();
  for(const [pattern,what] of forbidden)assert(!pattern.test($.text()+' '+meta),`${path} must not mention ${what}`);
}
for(const language of i18n.languages)assert(i18n.pages.some(p=>p.lang===language.code&&p.source==='/'),`${language.code} home page`);
for (const path of publication.notes || []) {
  const editions=i18n.pages.filter(page=>page.source===path);
  assert.equal(editions.length,i18n.languages.length,'Missing translation of '+path);
  for (const url of [path,...editions.map(p=>p.path)]) {
    const $=load(await readFile(join(root,url,'index.html'),'utf8'));
    assert.equal($('header.site-head a[aria-current]').length,1);
    assert.equal($('article.note, .journal').length,1);
    for(const link of $('a[href^="/"]').toArray()){
      const dest=new URL($(link).attr('href'),live).pathname;
      await access(join(root,dest,'index.html'));
    }
  }
}
await Promise.all([...media].map(p=>access(join(root,p))));
console.log(`Verified ${paths.size} public pages, ${i18n.pages.length} translated pages, ${publication.products.length} catalogue entries and ${media.size} local image variants.`);
