'use strict';

// Indonesian page text. The English text is in index.html, matched by data-i.
const PAGE_ID = {
  skip:'Langsung ke isi', navDemos:'Demo', navWork:'Pekerjaan', navSkills:'Keahlian', navContact:'Kontak',
  h1:'Sistem Anda rumit? Saya buat jadi sederhana.',
  lead:'Saya Gidion, embedded systems engineer. Dari firmware di dalam chip sampai aplikasi di layar, saya kerjakan semuanya: mikrokontroler, embedded Linux, dan otomasi pengujian. Tim Anda mendapat satu orang yang paham seluruh sistemnya.',
  email:'Ajak saya bergabung',
  demoH:'Coba di browser Anda', demoP:'Virtual meter menjalankan kode C sungguhan yang di-compile ke WebAssembly. Tidak perlu memasang apa pun.',
  workH:'Proyek kerja', workP:'Dari perangkat sampai sistem yang mengelolanya. Detail klien dan internal tidak ditampilkan.',
  skH:'Yang saya gunakan', skHw:'Prosesor', skSw:'Perangkat lunak', skOs:'Sistem operasi',
  skFw:'Bahasa, sisi perangkat', skTl:'Bahasa, alat dan aplikasi', skPr:'Protokol',
  ctH:'Mencari engineer embedded?', ctP:'Saya sedang mencari peran berikutnya. Ceritakan perangkat yang sedang Anda bangun.'
};
const PAGE_EN = {};
document.querySelectorAll('[data-i]').forEach(e => PAGE_EN[e.dataset.i] = e.textContent);

const LABELS = { en:{ role:'My role: ', demo:'Open live demo', code:'Source code' }, id:{ role:'Peran saya: ', demo:'Buka demo langsung', code:'Kode sumber' } };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// Projects with a demo become cards, the others become rows.
function drawCatalog(lang) {
  const say = v => typeof v === 'string' ? v : v[lang], label = LABELS[lang];
  const link = (p, k, className = '') => {
    const a = el('a', { href:p[k], className, textContent:label[k] });
    a.setAttribute('aria-label', label[k] + ': ' + say(p.title));
    return a;
  };
  const picture = p => el('picture', {}, ...p.imageDark ? [el('source', { srcset:p.imageDark, media:'(prefers-color-scheme:dark)' })] : [], el('img', { src:p.image, alt:'', loading:'lazy' }));
  document.querySelector('#cards').replaceChildren(...PROJECTS.filter(p => p.demo && !p.hidden).map(p => {
    const shot = el('a', { href:p.demo, className:'shot', tabIndex:-1 }, ...p.image ? [picture(p)] : []);
    shot.setAttribute('aria-hidden', 'true');
    return el('div', { className:'card' }, shot, el('h3', { textContent:say(p.title) }), el('p', { className:'stack', textContent:say(p.stack) }),
      ...p.text.map(x => el('p', { textContent:say(x) })), el('p', { className:'actions' }, link(p, 'demo', 'btn'), ...p.code ? [link(p, 'code', 'btn ghost')] : []));
  }));
  document.querySelector('#catalog').replaceChildren(...PROJECTS.filter(p => !p.demo && !p.hidden).map(p => {
    const side = el('div', {}, el('h3', { textContent:say(p.title) }), el('p', { className:'stack', textContent:say(p.stack) }));
    if (p.role) side.append(el('p', { className:'stack', textContent:label.role + say(p.role) }));
    const main = el('div', {}, ...p.text.map(x => el('p', { textContent:say(x) })));
    if (p.image) main.prepend(picture(p));
    if (p.flow) main.append(el('ol', { className:'flow' }, ...p.flow.map(x => el('li', { textContent:say(x) }))));
    if (p.code) main.append(el('p', { className:'links' }, link(p, 'code')));
    return el('article', {}, side, main);
  }));
}

function setLang(lang) {
  document.documentElement.lang = lang;
  const page = lang === 'id' ? PAGE_ID : PAGE_EN;
  document.querySelectorAll('[data-i]').forEach(e => e.textContent = page[e.dataset.i]);
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  try { localStorage.setItem('lang', lang); } catch {}
  drawCatalog(lang);
}
document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => setLang(b.dataset.lang));

let saved; try { saved = localStorage.getItem('lang'); } catch {}
if (new URLSearchParams(location.search).get('lang') === 'id') saved = 'id';
setLang(saved === 'id' ? 'id' : 'en');
