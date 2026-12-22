import { readFileSync } from 'node:fs';
import { esc, orderBasics, swatch } from './markup.mjs';

// The home page is written here, in content/home.json, rather than in WordPress: it is the page that
// explains who the site is for. Only the photographs and the fabric catalogue still come from WordPress.
// Anything left empty in the file (for example trust.items) is not shown at all.
const copy = JSON.parse(readFileSync(new URL('../content/home.json', import.meta.url), 'utf8'));
export const homeMeta = copy.meta;
export const menswearPages = new Set(copy.catalogue.menswearPages);

const picture = (image, {alt = '', sizes, eager = false} = {}) => image
  ? `<img src="${image.src}" srcset="${image.srcset}" sizes="${sizes}" width="${image.width}" height="${image.height}" alt="${esc(alt)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async"${eager ? ' fetchpriority="high"' : ''}>`
  : '';

const plainCard = card => `<article class="fabric-card fabric-card-plain"><div class="plain-tile" aria-hidden="true">${esc(card.tile)}</div><div><p class="card-label">${esc(card.label)}</p><h4>${esc(card.name)}</h4><p>${esc(card.text)}</p><a href="${esc(swatch(card.name))}">${esc(card.link)}</a></div></article>`;

const group = (id, heading, cards) => cards.length
  ? `<div class="fabric-group" data-group="${id}"><h3 class="group-title">${esc(heading)}</h3><div class="fabric-grid">${cards.join('')}</div></div>`
  : '';

// hero: {image, alt, href, caption}; swatches: {image, alt}; womenswear / menswear: finished catalogue cards.
export function homeBody({hero, swatches, womenswear, menswear, notes = ''}) {
  const c = copy;
  const heroFigure = hero?.image
    ? `<figure class="hero-figure">${hero.href ? `<a href="${esc(hero.href)}">` : ''}${picture(hero.image, {alt: hero.alt, sizes: '(max-width: 781px) 90vw, 520px', eager: true})}${hero.href ? '</a>' : ''}${hero.caption ? `<figcaption>${hero.href ? `<a href="${esc(hero.href)}">${esc(hero.caption)}</a>` : esc(hero.caption)}</figcaption>` : ''}</figure>`
    : '';
  const menCards = [...menswear, ...c.catalogue.menswearCards.map(plainCard)];
  const trust = c.trust.items.length
    ? `<section class="trust"><div class="inner"><h2>${esc(c.trust.title)}</h2><div class="trust-grid">${c.trust.items.map(item => `<div><p class="step-title">${esc(item.title)}</p><p>${esc(item.text)}</p></div>`).join('')}</div></div></section>`
    : '';
  return [
    `<section class="hero"><div class="inner hero-inner"><div class="hero-copy"><p class="eyebrow">${esc(c.hero.eyebrow)}</p><h1>${esc(c.hero.title)}</h1><p class="lead">${esc(c.hero.lead)}</p><div class="actions"><a class="button" href="${esc(swatch())}">${esc(c.hero.button)}</a><a href="#fabrics">${esc(c.hero.link)}</a></div></div>${heroFigure}</div></section>`,
    orderBasics('band'),
    `<section class="audience"><div class="inner audience-inner"><div><h2>${esc(c.audience.title)}</h2><p>${esc(c.audience.text)}</p></div><div class="audience-boxes"><div class="box"><p class="box-title">${esc(c.audience.fit.title)}</p><p>${esc(c.audience.fit.text)}</p></div><div class="box box-quiet"><p class="box-title">${esc(c.audience.other.title)}</p><p>${esc(c.audience.other.text)}</p></div></div></div></section>`,
    `<section id="fabrics" class="fabrics"><div class="inner"><h2>${esc(c.catalogue.title)}</h2><p class="section-intro">${esc(c.catalogue.intro)}</p>${group('womenswear', c.catalogue.womenswear, womenswear)}${group('menswear', c.catalogue.menswear, menCards)}</div></section>`,
    notes,
    `<section id="how" class="how"><div class="inner"><h2>${esc(c.how.title)}</h2><ol class="steps">${c.how.steps.map((step, i) => `<li><span class="step-no" aria-hidden="true">${i + 1}</span><p class="step-title">${esc(step.title)}</p><p>${esc(step.text)}</p></li>`).join('')}</ol></div></section>`,
    trust,
    `<section id="contact" class="contact"><div class="inner contact-inner">${swatches?.image ? `<div class="contact-photo">${picture(swatches.image, {alt: swatches.alt, sizes: '(max-width: 781px) 90vw, 440px'})}</div>` : ''}<div class="contact-copy"><h2>${esc(c.contact.title)}</h2><p>${esc(c.contact.text)}</p><p><a class="button button-light" href="${esc(swatch())}">${esc(c.contact.button)}</a></p><p class="contact-lines"><a href="${esc(swatch())}">WhatsApp +86 139 6754 9919</a><br><a href="mailto:info@gh-fabric.com">info@gh-fabric.com</a></p><p class="contact-note">${esc(c.contact.note)}</p></div></div></section>`,
    `<div class="sticky-cta"><a class="button" href="${esc(swatch())}">${esc(c.contact.button)}</a></div>`
  ].join('');
}
