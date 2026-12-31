// Page text in English and Indonesian.
export type Lang = 'en' | 'id';

const en = {
  title: 'Steam Island', back: 'Gidion\u2019s portfolio', language: 'Language',
  loading: 'Bringing in the island…', building: 'Laying the last rails…',
  failed: 'The island could not be drawn. This demo needs WebGL.',
  stage: '3D view of a floating island with a steam train and three stations: Robotics, Metering and Personal blog. Drag to look around, scroll or pinch to zoom.',
  hint: 'Drag to look around. Scroll or pinch to zoom.',
  controls: 'Train controls',
  speed: 'Speed', kmh: 'km/h', stop: 'Stop', go: 'Go',
  view: 'View', views: { orbit: 'Island', chase: 'Follow', cab: 'Cab' },
  sky: 'Time of day', auto: (time: string) => `Auto: ${time}`, times: { morning: 'Morning', day: 'Day', evening: 'Evening', night: 'Night' }, whistle: 'Whistle', sound: '\u266a Sound', tapForSound: '\u266a Tap',
  photos: 'Photos', album: 'Photos on the rope bridge', wedding: 'Our wedding, 20 December 2025', prevPhoto: 'Previous photo', nextPhoto: 'Next photo', closeAlbum: 'Back', zoom: 'Scroll or pinch to come closer.',
  stations: 'Stations', tour: 'Tour of the stations',
  heading: (name: string) => `On the way to ${name}`, enjoy: 'Enjoy the ride. The train stops by itself.', onTheWay: 'On the way…',
  next: (name: string) => `Next: ${name} \u2192`, again: (name: string) => `Back to ${name} \u2192`,
  openDemo: 'Open the demo', openBlog: 'Read the blog', ongoing: 'Ongoing', explore: 'Explore freely', back2tour: 'Station tour',
  station: {
    metering: { name: 'Metering', project: 'Virtual meter', title: 'Virtual Meter', about: 'A smart electricity meter in your browser. Log in, read its values, and see every DLMS/COSEM frame explained.' },
    robotics: { name: 'Robotics', project: 'Particle filter', title: 'Particle Filter', about: 'A robot that has lost its position finds it again with wheel encoders and a camera. Kidnap it and watch it search.' },
    blog: { name: 'Personal blog', project: 'Soccer robots', title: 'Personal blog', about: 'Notes on what I make and learn. The first post is about building soccer robots at university.' }
  }
};

export type Dict = typeof en;

const id: Dict = {
  title: 'Steam Island', back: 'Portfolio Gidion', language: 'Bahasa',
  loading: 'Mengangkut pulaunya…', building: 'Memasang rel terakhir…',
  failed: 'Pulau tidak bisa digambar. Demo ini membutuhkan WebGL.',
  stage: 'Tampilan 3D pulau melayang dengan kereta uap dan tiga stasiun: Robotika, Metering, dan Blog pribadi. Seret untuk melihat sekeliling, gulir atau cubit untuk memperbesar.',
  hint: 'Seret untuk melihat sekeliling. Gulir atau cubit untuk memperbesar.',
  controls: 'Kendali kereta',
  speed: 'Kecepatan', kmh: 'km/jam', stop: 'Berhenti', go: 'Jalan',
  view: 'Tampilan', views: { orbit: 'Pulau', chase: 'Ikuti', cab: 'Kabin' },
  sky: 'Waktu', auto: time => `Auto: ${time}`, times: { morning: 'Pagi', day: 'Siang', evening: 'Sore', night: 'Malam' }, whistle: 'Peluit', sound: '\u266a Suara', tapForSound: '\u266a Ketuk',
  photos: 'Foto', album: 'Foto di jembatan tali', wedding: 'Pernikahan kami, 20 Desember 2025', prevPhoto: 'Foto sebelumnya', nextPhoto: 'Foto berikutnya', closeAlbum: 'Kembali', zoom: 'Gulir atau cubit untuk mendekat.',
  stations: 'Stasiun', tour: 'Tur stasiun',
  heading: name => `Menuju ${name}`, enjoy: 'Nikmati perjalanannya. Kereta berhenti sendiri.', onTheWay: 'Dalam perjalanan…',
  next: name => `Berikutnya: ${name} \u2192`, again: name => `Kembali ke ${name} \u2192`,
  openDemo: 'Buka demo', openBlog: 'Baca blog', ongoing: 'Sedang dikerjakan', explore: 'Jelajah bebas', back2tour: 'Tur stasiun',
  station: {
    metering: { name: 'Metering', project: 'Virtual meter', title: 'Virtual Meter', about: 'Meter listrik pintar di browser. Login, baca nilainya, dan lihat penjelasan setiap frame DLMS/COSEM.' },
    robotics: { name: 'Robotika', project: 'Particle filter', title: 'Particle Filter', about: 'Robot yang kehilangan posisinya menemukannya kembali dengan encoder roda dan kamera. Culik robotnya dan lihat ia mencari.' },
    blog: { name: 'Blog pribadi', project: 'Robot sepak bola', title: 'Blog pribadi', about: 'Catatan tentang yang saya buat dan pelajari. Tulisan pertama tentang membangun robot sepak bola semasa kuliah.' }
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
