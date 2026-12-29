// Page text in English and Indonesian.
export type Lang = 'en' | 'id';

const en = {
  title: 'Steam Island', back: 'Gidion\u2019s portfolio', language: 'Language',
  loading: 'Building the island…',
  failed: 'The island could not be drawn. This demo needs WebGL.',
  stage: '3D view of a floating island with a steam train and three stations: Robotics, Metering and Personal blog. Drag to look around, scroll or pinch to zoom.',
  hint: 'Drag to look around. Scroll or pinch to zoom.',
  controls: 'Train controls',
  speed: 'Speed', kmh: 'km/h', stop: 'Stop', go: 'Go',
  view: 'View', views: { orbit: 'Island', chase: 'Follow', cab: 'Cab' },
  night: 'Night', whistle: 'Whistle',
  stations: 'Stations',
  station: {
    robotics: { name: 'Robotics', project: 'Virtual gimbal' },
    metering: { name: 'Metering', project: 'Virtual meter' },
    blog: { name: 'Personal blog', project: 'Coming soon' }
  }
};

export type Dict = typeof en;

const id: Dict = {
  title: 'Steam Island', back: 'Portfolio Gidion', language: 'Bahasa',
  loading: 'Membangun pulau…',
  failed: 'Pulau tidak bisa digambar. Demo ini membutuhkan WebGL.',
  stage: 'Tampilan 3D pulau melayang dengan kereta uap dan tiga stasiun: Robotika, Metering, dan Blog pribadi. Seret untuk melihat sekeliling, gulir atau cubit untuk memperbesar.',
  hint: 'Seret untuk melihat sekeliling. Gulir atau cubit untuk memperbesar.',
  controls: 'Kendali kereta',
  speed: 'Kecepatan', kmh: 'km/jam', stop: 'Berhenti', go: 'Jalan',
  view: 'Tampilan', views: { orbit: 'Pulau', chase: 'Ikuti', cab: 'Kabin' },
  night: 'Malam', whistle: 'Peluit',
  stations: 'Stasiun',
  station: {
    robotics: { name: 'Robotika', project: 'Virtual gimbal' },
    metering: { name: 'Metering', project: 'Virtual meter' },
    blog: { name: 'Blog pribadi', project: 'Segera hadir' }
  }
};

export const DICT: Record<Lang, Dict> = { en, id };

export function firstLang(): Lang {
  let saved: string | null = null;
  try { saved = localStorage.getItem('lang'); } catch { /* storage can be blocked */ }
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'id' || asked === 'en') saved = asked;
  return saved === 'id' ? 'id' : 'en';
}
