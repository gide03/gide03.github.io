// Page text in English and Indonesian.
export type Lang = 'en' | 'id';

const en = {
  skip: 'Skip to the controls', back: 'Gidion\u2019s portfolio', language: 'Language',
  loading: 'Loading the control core…',
  introH: 'Your phone is the gimbal handle',
  introP: 'Hold the phone upright and tilt it. The handle on the screen follows your hand, and a control loop drives two motors to keep the camera level.',
  introReal: 'The sensors and the control code are real: C compiled to WebAssembly, 1000 steps per second. The motors and the camera are simulated.',
  startPhone: 'Start with motion sensors', startDrag: 'Start without sensors',
  introAsk: 'The phone may ask for permission to read its motion sensors.',
  introQr: 'On a computer you can drag the handle. It is better on a phone: scan the code to open this page there.',
  qrAlt: 'QR code with the address of this page',
  problem: {
    insecure: 'Motion sensors need HTTPS. A recorded hand moves the handle instead.',
    unsupported: 'This browser has no motion sensors. A recorded hand moves the handle instead.',
    denied: 'Motion access was denied. A recorded hand moves the handle instead. To allow it, reload the page and start again.',
    silent: 'No sensor data arrived. A recorded hand moves the handle instead.'
  },
  dismiss: 'OK',
  stage: '3D view of the gimbal. Drag or use the arrow keys to tilt the handle.',
  cameraView: 'Camera view', handle: 'Handle', camera: 'Camera', rollPitch: 'roll, pitch',
  mode: 'Input', modes: { phone: 'Phone', drag: 'Drag', demo: 'Recorded' },
  hint: { phone: 'Tilt and shake the phone.', drag: 'Drag here to tilt the handle.', demo: 'A recorded hand moves the handle.', calibrating: 'Hold still…' },
  centre: 'Centre',
  stabilise: 'Stabilise', on: 'On', off: 'Off', step: 'Step', tune: 'Tune', about: 'About',
  stepTitle: 'Command a 10 degree step of the roll target',
  tabs: { motion: 'Motion', filter: 'Filter', step: 'Step' }, plots: 'Plots',
  legend: { handle: 'handle', camera: 'camera', accel: 'accelerometer', gyro: 'gyro alone', filter: 'filter', truth: 'true' },
  plot: { roll: 'roll', pitch: 'pitch', noStep: 'Press Step', seconds: 's' },
  stepNone: 'Press Step to measure the response.',
  stepOff: 'Switch Stabilise on to command a step.',
  overshoot: 'Overshoot', settling: 'settled in', never: 'not settled in 2 s', rise: 'rise', error: 'error',
  gains: 'Angle loop gains',
  kp: 'Kp', ki: 'Ki', kd: 'Kd', delay: 'Delay', ms: 'ms',
  filterLabel: 'Filter', complementary: 'Complementary', kalman: 'Kalman', reset: 'Reset',
  tuneHint: 'Raise Kp until the camera shakes, then find the fastest setting without overshoot.',
  close: 'Close',
  aboutH: 'What this is',
  about1: 'A two-axis camera gimbal, held by you. Your hand is the disturbance. The loop reads the tilt of the handle from the accelerometer and the gyroscope, and turns the two motors so that the camera stays level.',
  about2: 'The accelerometer is noisy but does not drift. The gyroscope is smooth but drifts. The filter combines them: open the Filter plot to see all three. Each axis then has two loops: the angle loop asks for a rate, the rate loop asks for torque.',
  about3: 'Switch Stabilise off and the camera is locked to the handle. Press Step to see how fast the loop reaches a new angle. Change the gains to make it better, or unstable.',
  simH: 'What is simulated',
  sim: [
    'The motors, the camera and the joints. The model has inertia, friction, a torque limit, a delay and end stops.',
    'With Drag and Recorded, the sensor too: gravity, the acceleration of the hand, noise and a gyro bias are added to a known motion.',
    'There is no yaw axis. Gravity says nothing about the heading, so gyro drift there cannot be corrected without a compass.',
    'A phone gives about 60 samples per second. A gimbal reads its sensor 1000 times per second or more, so it removes fast shakes better.',
    'The inertial sensor of a real gimbal sits on the camera. Here it sits on the handle, because the phone is the handle. Motor encoders give the rest.',
    'The code has not run on a real board yet.'
  ],
  phoneH: 'Open on your phone',
  sensorH: 'Sensor',
  sensorNone: 'No phone sensor in use.',
  sensorLine: (rate: number, sign: number, map: string, checked: boolean, angle: number) =>
    `${rate} samples/s, accelerometer sign ${sign > 0 ? '+' : '−'}, gyro axes ${map}${checked ? ' (checked)' : ' (not checked yet)'}, screen at ${angle}°`,
  invert: 'Invert the accelerometer (if the handle hangs upside down)',
  fps: (n: number) => `${n} frames/s`,
  source: 'Source', srcControl: 'Controller', srcFusion: 'Filter', srcPlant: 'Plant model'
};

export type Dict = typeof en;

const id: Dict = {
  skip: 'Langsung ke kontrol', back: 'Portfolio Gidion', language: 'Bahasa',
  loading: 'Memuat inti kontrol…',
  introH: 'Ponsel Anda adalah gagang gimbal',
  introP: 'Pegang ponsel tegak lalu miringkan. Gagang di layar mengikuti tangan Anda, dan loop kontrol menggerakkan dua motor agar kamera tetap rata.',
  introReal: 'Sensor dan kode kontrolnya sungguhan: C yang di-compile ke WebAssembly, 1000 langkah per detik. Motor dan kameranya disimulasikan.',
  startPhone: 'Mulai dengan sensor gerak', startDrag: 'Mulai tanpa sensor',
  introAsk: 'Ponsel mungkin meminta izin untuk membaca sensor geraknya.',
  introQr: 'Di komputer, gagangnya bisa diseret. Lebih baik di ponsel: pindai kode ini untuk membuka halaman ini di sana.',
  qrAlt: 'Kode QR berisi alamat halaman ini',
  problem: {
    insecure: 'Sensor gerak membutuhkan HTTPS. Gagang digerakkan oleh rekaman tangan.',
    unsupported: 'Browser ini tidak punya sensor gerak. Gagang digerakkan oleh rekaman tangan.',
    denied: 'Akses sensor gerak ditolak. Gagang digerakkan oleh rekaman tangan. Untuk mengizinkannya, muat ulang halaman dan mulai lagi.',
    silent: 'Tidak ada data sensor yang masuk. Gagang digerakkan oleh rekaman tangan.'
  },
  dismiss: 'OK',
  stage: 'Tampilan 3D gimbal. Seret atau pakai tombol panah untuk memiringkan gagang.',
  cameraView: 'Tampilan kamera', handle: 'Gagang', camera: 'Kamera', rollPitch: 'roll, pitch',
  mode: 'Masukan', modes: { phone: 'Ponsel', drag: 'Seret', demo: 'Rekaman' },
  hint: { phone: 'Miringkan dan goyangkan ponsel.', drag: 'Seret di sini untuk memiringkan gagang.', demo: 'Rekaman tangan menggerakkan gagang.', calibrating: 'Tahan diam…' },
  centre: 'Tengah',
  stabilise: 'Stabilkan', on: 'Hidup', off: 'Mati', step: 'Step', tune: 'Atur', about: 'Info',
  stepTitle: 'Perintahkan step 10 derajat pada target roll',
  tabs: { motion: 'Gerak', filter: 'Filter', step: 'Step' }, plots: 'Grafik',
  legend: { handle: 'gagang', camera: 'kamera', accel: 'akselerometer', gyro: 'giroskop saja', filter: 'filter', truth: 'sebenarnya' },
  plot: { roll: 'roll', pitch: 'pitch', noStep: 'Tekan Step', seconds: 'dtk' },
  stepNone: 'Tekan Step untuk mengukur respons.',
  stepOff: 'Hidupkan Stabilkan untuk memberi step.',
  overshoot: 'Overshoot', settling: 'tenang dalam', never: 'belum tenang dalam 2 dtk', rise: 'naik', error: 'galat',
  gains: 'Gain loop sudut',
  kp: 'Kp', ki: 'Ki', kd: 'Kd', delay: 'Tunda', ms: 'md',
  filterLabel: 'Filter', complementary: 'Komplementer', kalman: 'Kalman', reset: 'Reset',
  tuneHint: 'Naikkan Kp sampai kamera bergetar, lalu cari setelan tercepat tanpa overshoot.',
  close: 'Tutup',
  aboutH: 'Apa ini',
  about1: 'Gimbal kamera dua sumbu yang Anda pegang. Tangan Anda adalah gangguannya. Loop membaca kemiringan gagang dari akselerometer dan giroskop, lalu memutar dua motor agar kamera tetap rata.',
  about2: 'Akselerometer berderau tetapi tidak bergeser. Giroskop halus tetapi bergeser. Filter menggabungkan keduanya: buka grafik Filter untuk melihat ketiganya. Setiap sumbu lalu punya dua loop: loop sudut meminta kecepatan putar, loop kecepatan meminta torsi.',
  about3: 'Matikan Stabilkan dan kamera terkunci ke gagang. Tekan Step untuk melihat seberapa cepat loop mencapai sudut baru. Ubah gain untuk membuatnya lebih baik, atau tidak stabil.',
  simH: 'Apa yang disimulasikan',
  sim: [
    'Motor, kamera, dan sendinya. Modelnya punya inersia, gesekan, batas torsi, tundaan, dan batas putar.',
    'Pada Seret dan Rekaman, sensornya juga: gravitasi, percepatan tangan, derau, dan bias giroskop ditambahkan ke gerak yang diketahui.',
    'Tidak ada sumbu yaw. Gravitasi tidak memberi tahu arah hadap, jadi geseran giroskop di sana tidak bisa dikoreksi tanpa kompas.',
    'Ponsel memberi sekitar 60 sampel per detik. Gimbal membaca sensornya 1000 kali per detik atau lebih, jadi goyangan cepat lebih baik diredamnya.',
    'Sensor inersia pada gimbal sungguhan ada di kamera. Di sini ada di gagang, karena ponselnya adalah gagang. Sisanya dari encoder motor.',
    'Kode ini belum pernah berjalan di papan sungguhan.'
  ],
  phoneH: 'Buka di ponsel',
  sensorH: 'Sensor',
  sensorNone: 'Sensor ponsel tidak dipakai.',
  sensorLine: (rate, sign, map, checked, angle) =>
    `${rate} sampel/dtk, tanda akselerometer ${sign > 0 ? '+' : '−'}, sumbu giroskop ${map}${checked ? ' (sudah dicek)' : ' (belum dicek)'}, layar pada ${angle}°`,
  invert: 'Balik akselerometer (jika gagang tergantung terbalik)',
  fps: n => `${n} frame/dtk`,
  source: 'Kode sumber', srcControl: 'Pengontrol', srcFusion: 'Filter', srcPlant: 'Model plant'
};

export const DICT: Record<Lang, Dict> = { en, id };

export function firstLang(): Lang {
  let saved: string | null = null;
  try { saved = localStorage.getItem('lang'); } catch { /* storage can be blocked */ }
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'id' || asked === 'en') saved = asked;
  return saved === 'id' ? 'id' : 'en';
}
