import { readFile } from 'node:fs/promises';
import { deliveryEnquiry, esc, sampleEnquiry, swatch } from './markup.mjs';

const base = '/fabric-notes/';
const route = story => base + story.slug + '/';

// Runs in the browser only on the weight guide. The worked example also stands on its own.
function enableComparison() {
  const panel = document.querySelector('.cut-comparison');
  const field = panel.querySelector('input');
  const results = panel.querySelectorAll('output');
  const format = new Intl.NumberFormat(document.documentElement.lang, {maximumFractionDigits: 3});
  function calculate() {
    const valid = field.validity.valid;
    field.setAttribute('aria-invalid', String(!valid));
    panel.querySelector('[role="alert"]').hidden = valid;
    const area = field.valueAsNumber * 1.5;
    results.forEach(result => {
      const grams = Number(result.dataset.gsm) * area;
      result.textContent = !valid ? '—' : grams < 1000
        ? format.format(grams) + ' g'
        : format.format(grams / 1000) + ' kg';
    });
  }
  field.addEventListener('input', calculate);
  calculate();
  panel.hidden = false;
}

function comparison(c) {
  const row = (label, gsm) => `<div><dt>${esc(label)}</dt><dd><output dir="ltr" data-gsm="${gsm}" for="cut-length"></output></dd></div>`;
  return `<section class="cut-comparison" hidden>
    <h3>${esc(c.title)}</h3>
    <label for="cut-length">${esc(c.label)}</label>
    <input id="cut-length" dir="ltr" type="number" min="0.01" max="100000" step="any" inputmode="decimal" required value="3" aria-describedby="cut-hint">
    <p role="alert" hidden>${esc(c.invalid)}</p>
    <dl>${row('SPH PD',135)}${row('Plasma Satin',170)}${row(c.difference,35)}</dl>
    <p id="cut-hint">${esc(c.hint)}</p>
  </section><script>(${enableComparison.toString()})();</script>`;
}

function dateTable({head, rows}) {
  return `<table class="note-dates"><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([from, to]) => `<tr><th scope="row">${esc(from)}</th><td>${esc(to)}</td></tr>`).join('')}</tbody></table>`;
}

export async function buildNotes(media) {
  const copy = JSON.parse(await readFile(new URL('../content/notes.json', import.meta.url), 'utf8'));
  const { stories } = copy;
  if (!stories.length || new Set(stories.map(route)).size !== stories.length) throw Error('Missing or duplicate Fabric Notes entries');
  const images = new Map();
  for (const story of stories) {
    if (!/^[a-z0-9-]+$/.test(story.slug)) throw Error('Invalid Fabric Notes path');
    const photos = [story, ...story.blocks.flatMap(b => [...(b.samples || []), ...(b.figure ? [b.figure] : [])])];
    for (const {image, alt} of photos) {
      if (!/^[a-z0-9-]+$/.test(image) || !alt) throw Error('Check image and alt text in ' + story.slug);
      if (images.has(image)) continue;
      const bytes = await readFile(new URL('../content/notes/' + image + '.jpg', import.meta.url));
      images.set(image, await media.render(bytes));
    }
  }

  function picture(item, priority = false) {
    const img = images.get(item.image);
    return `<img width="${img.width}" height="${img.height}" src="${img.src}" srcset="${img.srcset}" sizes="(max-width: 780px) 90vw, ${priority ? '660px' : '430px'}" alt="${esc(item.alt)}" decoding="async" ${priority ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'}>`;
  }

  function teaser(story, featured = false, home = false) {
    const tag = home ? 'h3' : 'h2';
    return `<article class="note-teaser${featured ? ' note-lead' : ''}">
      <a href="${route(story)}">
        ${picture(story,featured)}
        <div><p class="eyebrow">${esc(story.category)}</p>
        <${tag}>${esc(story.title)}</${tag}>
        ${home ? '' : `<p>${esc(story.intro)}</p>`}
        ${featured ? `<span class="note-action">${esc(copy.read)}</span>` : ''}</div>
      </a>
    </article>`;
  }

  function block(b) {
    const samples = b.samples?.map(s => `<figure>${picture(s)}<figcaption dir="ltr"><strong>${esc(s.ref)}</strong><span>${esc(s.spec)}</span><a dir="auto" href="${esc(swatch(s.ref))}">Request this swatch on WhatsApp</a></figcaption></figure>`).join('');
    return `<section class="note-section${b.figure ? ' illustrated' : ''}">
      <div><h2>${esc(b.heading)}</h2><p>${esc(b.text)}</p></div>
      ${b.figure ? `<figure>${picture(b.figure)}<figcaption>${esc(b.figure.caption)}</figcaption></figure>` : ''}
      ${samples ? `<div class="note-samples">${samples}</div>` : ''}
      ${b.dates ? dateTable(b.dates) : ''}
      ${b.calculator ? comparison(copy.calculator) : ''}
      ${b.aside ? `<aside>${esc(b.aside)}</aside>` : ''}
    </section>`;
  }

  // Most articles ask about samples. One about timing sets "enquiry": "delivery" and asks for a date instead.
  const ask = s => s.enquiry === 'delivery'
    ? {...copy.delivery, href: deliveryEnquiry(s.request)}
    : {caption: copy.caption, contact: copy.contact, href: sampleEnquiry(s.request)};
  const nextStory = i => stories[(i + 1) % stories.length];
  const articles = stories.map((s, i) => ({
    path: route(s), title: s.title, description: s.intro, share: images.get(s.image).social,
    body: `<article class="note inner">
      <header class="note-hero">
        <div><p class="eyebrow"><a href="${base}">${esc(copy.title)}</a><span>${esc(s.category)}</span></p>
        <h1>${esc(s.title)}</h1><p class="note-intro">${esc(s.intro)}</p></div>${picture(s,true)}
      </header>
      ${s.blocks.map(block).join('')}
      <section class="note-contact"><p class="eyebrow">${esc(ask(s).caption)}</p>
        <p dir="auto">${esc(s.request)}</p><a class="button" href="${esc(ask(s).href)}">${esc(ask(s).contact)}</a>
      </section>
      <nav class="note-next"><a href="${base}">${esc(copy.browse)}</a>
        <a class="note-action" href="${route(nextStory(i))}"><span>${esc(copy.next)}</span> <strong>${esc(nextStory(i).title)}</strong></a></nav>
    </article>`
  }));
  const index = {
    path: base, title: copy.title, description: copy.intro, share: articles[0].share,
    body: `<section class="journal inner"><div class="journal-title"><h1>${esc(copy.title)}</h1><p>${esc(copy.intro)}</p></div>
      ${teaser(stories[0],true)}
      <div class="note-grid">${stories.slice(1).map(s=>teaser(s)).join('')}</div></section>`
  };
  const home = `<section class="home-notes inner"><div><h2>${esc(copy.title)}</h2><a class="note-action" href="${base}">${esc(copy.browse)}</a></div>
    <div class="note-grid">${stories.slice(0,3).map(s=>teaser(s,false,true)).join('')}</div></section>`;
  return {pages:[index, ...articles], home, imageCount:images.size};
}
