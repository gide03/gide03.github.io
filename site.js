'use strict';

// Indonesian page text. The English text is in index.html, matched by data-i.
const PAGE_ID = {
  skip:'Langsung ke isi', navProjects:'Proyek', navSkills:'Keahlian', navContact:'Kontak',
  h1:'Saya membuat firmware di dalam smart meter, dan alat yang berkomunikasi dengannya.',
  lead:'Saya Gidion, embedded systems engineer. Saya bekerja mulai dari mikrokontroler: firmware meter, pengujian integrasi otomatis, sampai perangkat lunak head-end yang mengendalikan dan memantau meter di lapangan.',
  email:'Kirim email', demo:'Smart meter yang berjalan di browser Anda dan menjawab permintaan DLMS/COSEM sungguhan.', openDemo:'Buka demo langsung',
  projH:'Proyek', projP:'Smart metering dan lampu jalan, dari perangkat sampai jaringannya. Detail klien dan internal dari proyek kantor tidak ditampilkan.',
  skH:'Yang saya gunakan', skHw:'Prosesor', skSw:'Perangkat lunak', skOs:'Sistem operasi',
  skFw:'Bahasa, sisi perangkat', skTl:'Bahasa, alat dan aplikasi', skPr:'Protokol metering',
  ctH:'Mencari engineer embedded?', ctP:'Saya sedang mencari peran berikutnya. Ceritakan perangkat yang sedang Anda bangun.'
};
const PAGE_EN = {};
document.querySelectorAll('[data-i]').forEach(e => PAGE_EN[e.dataset.i] = e.textContent);

const LABELS = { en:{ role:'My role: ', demo:'Open live demo', code:'Source code' }, id:{ role:'Peran saya: ', demo:'Buka demo langsung', code:'Kode sumber' } };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

function drawCatalog(lang) {
  const say = v => typeof v === 'string' ? v : v[lang], label = LABELS[lang];
  document.querySelector('#catalog').replaceChildren(...PROJECTS.map(p => {
    const side = el('div', {}, el('h3', { textContent:say(p.title) }), el('p', { className:'stack', textContent:say(p.stack) }));
    if (p.role) side.append(el('p', { className:'stack', textContent:label.role + say(p.role) }));
    const main = el('div', {}, ...p.text.map(x => el('p', { textContent:say(x) })));
    if (p.image) main.prepend(el('img', { src:p.image, alt:'', loading:'lazy' }));
    if (p.flow) main.append(el('ol', { className:'flow' }, ...p.flow.map(x => el('li', { textContent:say(x) }))));
    const links = ['demo', 'code'].filter(k => p[k]).map(k => {
      const a = el('a', { href:p[k], textContent:label[k] });
      a.setAttribute('aria-label', label[k] + ': ' + say(p.title));
      return a;
    });
    if (links.length) main.append(el('p', { className:'links' }, ...links));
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
