// All text of the page, in English and Indonesian. Both languages have the same shape.

export type Lang = 'en' | 'id';
export type AlertKind = 1 | 2 | 4 | 8 | 16 | 'command' | 'silent';
export type PoleState = 'on' | 'off' | 'lost' | 'dead';
export type RowKey = 'mode' | 'light' | 'contactor' | 'volt' | 'amp' | 'watt' | 'energy' | 'hours' | 'signal';
type Pair = readonly [title: string, text: string];
type Five = readonly [string, string, string, string, string];

export interface Dict {
  // The page
  skip: string; navBack: string; language: string; h1: string; lead: string;
  map: string; time: string; saving: string; speed: string; restart: string;
  lgRoute: string; lgOn: string; lgOff: string; lgLost: string; lgDead: string; lgCommand: string; lgAlert: string;
  alertH: string; alertP: string; radioP: string; howH: string;
  /** Title and text of each decision, in the order of the page. */
  how: readonly Pair[];
  honest: string; srcMesh: string; srcNode: string; srcGateway: string;
  // The simulation
  pause: string; pole(n: number): string; gateway: string; poleState(n: number, s: string): string;
  on: string; off: string; lost: string; dead: string;
  summary(routes: number, poles: number, on: number, kw: string): string;
  noRoute: string; noPower: string;
  mode: string; light: string; contactor: string; closed: string; open: string;
  volt: string; amp: string; watt: string; energy: string; hours: string; signal: string;
  lastReport(s: string): string; silent(s: string): string; never: string;
  cut: string;
  radio(n: number): string; noFrames: string;
  beacon(cost: number, hops: number, parent: string): string; retract: string;
  report(origin: number, own: boolean, dst: string): string; ack(dst: string): string;
  command: string; modes: readonly [string, string, string]; modeText: readonly [string, string, string]; savingMode: string;
  commandState: readonly [string, (tries: number) => string, string, string];
  savingState(n: number, all: number): string; commandFrame(origin: number, dst: string): string;
  breakIt: string; faults: Five; repair: string; waiting: Five;
  found: string; noAlerts: string; since: string;
  alerts: Record<AlertKind, Pair>;
  fail: string;
}

const en: Dict = {
  skip:'Skip to content', navBack:"Gidion's portfolio", language:'Language',
  h1:'Street lights that build their own network',
  lead:"Each pole senses the light, switches its lamp, measures its power and passes on its neighbours' messages. Move the time to dusk, then select a pole to switch it from the gateway or to break something.",
  map:'Map', time:'Time of day', saving:'Night saving: every second lamp off from 00:00 to 04:30', speed:'Speed', restart:'Restart the network',
  lgRoute:'Route to the gateway', lgOn:'Lamp on', lgOff:'Lamp off', lgLost:'No route', lgDead:'No power', lgCommand:'Command on its way', lgAlert:'Alert',
  alertH:'Alerts at the gateway', alertP:'The gateway knows only what the poles report, so a fault shows up after the node has checked it.',
  radioP:'The latest frames from the selected pole. Pause the time to read them.',
  howH:'How a node decides',
  how:[
    ['When to switch the lamp', "On below 15 lux and off above 45 lux, and only after 60 seconds without a change. Headlights, a passing cloud or the lamp's own light do not make it flicker."],
    ['Which neighbour to use', 'The one with the lowest expected number of transmissions to the gateway. A node learns this from signal strength and from how often its messages are confirmed.'],
    ['When a neighbour disappears', 'After five tries without an answer it looks for another route. It only accepts one that cannot lead back to itself, so messages never go round in circles.'],
    ['How a command gets there', "The gateway knows each pole's parent from the reports, so it writes the whole route into the frame. It repeats the command until the pole confirms it, for about two minutes. A lamp switched by hand returns to automatic after an hour, so a forgotten command does no harm."],
    ['How a node knows the time', 'The gateway puts the time of day in its beacons. Between beacons each node counts on with its own, slightly wrong crystal.'],
    ['What counts as a fault', 'A difference between the command and the measurement that lasts a minute: contactor closed without power, with too little power, or open while current still flows. Lamp hours only say when to plan a replacement.'],
    ['When the light sensor fails', 'Every beacon says whether its pole sees darkness. A node that disagrees with most neighbours for 20 minutes reports its own sensor and follows them instead. With one neighbour in range it waits an hour.'],
    ['What survives a power cut', 'Energy and lamp hours are saved every 15 minutes, which keeps the wear on the flash memory low.']
  ],
  honest:'The node firmware is real C code, and every pole runs its own copy, compiled to WebAssembly. Daylight, lamps and radio are simulated: the radio model has distance, obstacles and random loss, but no collisions. Commands are not encrypted or signed here; a real network needs both.',
  srcMesh:'Mesh source', srcNode:'Node source', srcGateway:'Gateway source',

  pause:'Pause', pole:n => `Pole ${n}`, gateway:'gateway', poleState:(n, s) => `Pole ${n}, ${s}`,
  on:'lamp on', off:'lamp off', lost:'no route', dead:'no power',
  summary:(r, n, on, kw) => `${r} of ${n} poles have a route. ${on} lamps on, ${kw} kW.`,
  noRoute:'Looking for a route to the gateway.', noPower:'This pole has no power. The values are from its last report.',
  mode:'Mode', light:'Light', contactor:'Contactor', closed:'closed', open:'open', volt:'Voltage', amp:'Current', watt:'Power', energy:'Energy', hours:'Lamp hours', signal:'Signal',
  lastReport:s => `Last report to the gateway: ${s} ago.`, silent:s => `The gateway has heard nothing for ${s}.`, never:'The gateway has not heard from this pole yet.',
  cut:'Cut the power',
  radio:n => `Radio frames from pole ${n}`, noFrames:'Nothing sent yet.',
  beacon:(c, h, p) => `Beacon to everyone: gateway in ${h} ${h === 1 ? 'hop' : 'hops'} via ${p}, path cost ${c}`, retract:'Beacon to everyone: I have lost my route',
  report:(o, own, d) => `Report to ${d}${own ? '' : `, passed on for pole ${o}`}`, ack:d => `Confirmation to ${d}`,
  command:'Command from the gateway', modes:['Automatic', 'On', 'Off'], modeText:['automatic', 'on by command', 'off by command'], savingMode:'night saving',
  commandState:['Switched by hand, a lamp returns to automatic after 60 minutes.', n => `Sent. Waiting for the pole to confirm${n > 1 ? `, try ${n}` : ''}.`, 'Confirmed by the pole.', 'Not confirmed. The pole does not answer.'],
  savingState:(n, all) => n === all ? `Confirmed by all ${all} poles.` : `Confirmed by ${n} of ${all} poles.`, commandFrame:(o, d) => `Command for pole ${o}, sent to ${d}`,
  breakIt:'Break something', faults:['', 'Lamp dead', 'Half the lamp dead', 'Contactor stuck closed', 'Light sensor covered'], repair:'Repair and restart the node',
  waiting:['', 'The node can only notice this while the lamp should be on.', 'The node can only notice this while the lamp should be on.', 'The node can only notice this while the lamp should be off.', 'The node needs 20 minutes or more of disagreement with its neighbours, so by night it notices nothing.'],
  found:'The node has reported this fault.', noAlerts:'No alerts. Select a pole on the map and break something.', since:'Since',
  alerts:{
    1:['Lamp is out', 'The contactor is closed, but no power is used. Check the lamp, its driver and the wiring.'],
    2:['Lamp is weak', 'It uses far less power than its rating. Part of the lamp has failed.'],
    4:['Contactor is stuck', 'It should be open, but current still flows. The lamp burns all day.'],
    8:['Light sensor is wrong', 'It disagrees with the neighbours. The pole follows them for now.'],
    16:['Lamp is old', 'It has burned for 50,000 hours. Plan a replacement.'],
    command:['Command not confirmed', 'The pole did not answer for two minutes. Settings are sent again when it returns, lamp commands are not.'],
    silent:['No contact', 'No report for five minutes. The pole has no power, or its radio has failed.']
  },
  fail:'The simulation could not start in this browser.'
};

const id: Dict = {
  skip:'Langsung ke isi', navBack:'Portfolio Gidion', language:'Bahasa',
  h1:'Lampu jalan yang membangun jaringannya sendiri',
  lead:'Setiap tiang membaca cahaya, mengatur lampunya, mengukur dayanya, dan meneruskan pesan tetangganya. Geser waktu ke senja, lalu pilih satu tiang untuk mengaturnya dari gateway atau merusak sesuatu.',
  map:'Peta', time:'Waktu', saving:'Hemat malam: lampu selang-seling mati dari 00:00 sampai 04:30', speed:'Kecepatan', restart:'Mulai ulang jaringan',
  lgRoute:'Rute ke gateway', lgOn:'Lampu menyala', lgOff:'Lampu mati', lgLost:'Tanpa rute', lgDead:'Tanpa listrik', lgCommand:'Perintah dalam perjalanan', lgAlert:'Peringatan',
  alertH:'Peringatan di gateway', alertP:'Gateway hanya tahu apa yang dilaporkan tiang, jadi kerusakan baru muncul setelah node memeriksanya.',
  radioP:'Frame terbaru dari tiang yang dipilih. Jeda waktunya untuk membaca.',
  howH:'Cara node mengambil keputusan',
  how:[
    ['Kapan lampu dinyalakan', 'Menyala di bawah 15 lux dan mati di atas 45 lux, dan hanya setelah 60 detik tanpa perubahan. Sorot mobil, awan lewat, atau cahaya lampunya sendiri tidak membuatnya berkedip.'],
    ['Tetangga mana yang dipakai', 'Yang perkiraan jumlah pengirimannya ke gateway paling sedikit. Node mengetahuinya dari kekuatan sinyal dan dari seberapa sering pesannya dikonfirmasi.'],
    ['Saat tetangga menghilang', 'Setelah lima kali mencoba tanpa jawaban, node mencari rute lain. Ia hanya menerima rute yang tidak mungkin kembali ke dirinya, jadi pesan tidak pernah berputar-putar.'],
    ['Cara perintah sampai ke tiang', 'Gateway mengetahui induk setiap tiang dari laporannya, jadi ia menulis seluruh rute di dalam frame. Perintah diulang sampai tiangnya mengonfirmasi, selama sekitar dua menit. Lampu yang diatur manual kembali otomatis setelah satu jam, jadi perintah yang terlupa tidak berbahaya.'],
    ['Cara node mengetahui waktu', 'Gateway menaruh jam di beacon-nya. Di antara beacon, setiap node menghitung sendiri dengan kristalnya yang sedikit meleset.'],
    ['Yang dianggap kerusakan', 'Perbedaan antara perintah dan hasil ukur yang bertahan satu menit: kontaktor tertutup tanpa daya, dayanya terlalu kecil, atau kontaktor terbuka tetapi arus masih mengalir. Jam nyala hanya menunjukkan kapan penggantian perlu direncanakan.'],
    ['Saat sensor cahaya rusak', 'Setiap beacon menyebutkan apakah tiangnya melihat gelap. Node yang berbeda dengan sebagian besar tetangganya selama 20 menit melaporkan sensornya sendiri dan mengikuti mereka. Kalau hanya satu tetangga yang terjangkau, ia menunggu satu jam.'],
    ['Yang bertahan saat listrik padam', 'Energi dan jam nyala disimpan setiap 15 menit, sehingga memori flash tidak cepat aus.']
  ],
  honest:'Firmware node adalah kode C sungguhan, dan setiap tiang menjalankan salinannya sendiri, di-compile ke WebAssembly. Cahaya, lampu, dan radionya disimulasikan: model radionya punya jarak, penghalang, dan kehilangan acak, tetapi tanpa tabrakan. Perintah di sini tidak dienkripsi atau ditandatangani; jaringan sungguhan membutuhkan keduanya.',
  srcMesh:'Kode mesh', srcNode:'Kode node', srcGateway:'Kode gateway',

  pause:'Jeda', pole:n => `Tiang ${n}`, gateway:'gateway', poleState:(n, s) => `Tiang ${n}, ${s}`,
  on:'lampu menyala', off:'lampu mati', lost:'tanpa rute', dead:'tanpa listrik',
  summary:(r, n, on, kw) => `${r} dari ${n} tiang punya rute. ${on} lampu menyala, ${kw} kW.`,
  noRoute:'Sedang mencari rute ke gateway.', noPower:'Tiang ini tidak mendapat listrik. Angkanya dari laporan terakhir.',
  mode:'Mode', light:'Cahaya', contactor:'Kontaktor', closed:'tertutup', open:'terbuka', volt:'Tegangan', amp:'Arus', watt:'Daya', energy:'Energi', hours:'Jam nyala', signal:'Sinyal',
  lastReport:s => `Laporan terakhir ke gateway: ${s} yang lalu.`, silent:s => `Gateway tidak mendengar apa pun selama ${s}.`, never:'Gateway belum pernah mendengar tiang ini.',
  cut:'Putuskan listrik',
  radio:n => `Frame radio dari tiang ${n}`, noFrames:'Belum ada yang dikirim.',
  beacon:(c, h, p) => `Beacon ke semua: gateway ${h} lompatan lewat ${p}, biaya jalur ${c}`, retract:'Beacon ke semua: rute saya hilang',
  report:(o, own, d) => `Laporan ke ${d}${own ? '' : `, diteruskan untuk tiang ${o}`}`, ack:d => `Konfirmasi ke ${d}`,
  command:'Perintah dari gateway', modes:['Otomatis', 'Nyala', 'Mati'], modeText:['otomatis', 'nyala lewat perintah', 'mati lewat perintah'], savingMode:'hemat malam',
  commandState:['Lampu yang diatur manual kembali otomatis setelah 60 menit.', n => `Terkirim. Menunggu konfirmasi tiang${n > 1 ? `, percobaan ${n}` : ''}.`, 'Sudah dikonfirmasi tiang.', 'Tidak dikonfirmasi. Tiang tidak menjawab.'],
  savingState:(n, all) => n === all ? `Dikonfirmasi semua ${all} tiang.` : `Dikonfirmasi ${n} dari ${all} tiang.`, commandFrame:(o, d) => `Perintah untuk tiang ${o}, dikirim ke ${d}`,
  breakIt:'Rusak sesuatu', faults:['', 'Lampu mati total', 'Lampu mati sebagian', 'Kontaktor lengket', 'Sensor cahaya tertutup'], repair:'Perbaiki dan mulai ulang node',
  waiting:['', 'Node baru bisa menyadarinya saat lampu seharusnya menyala.', 'Node baru bisa menyadarinya saat lampu seharusnya menyala.', 'Node baru bisa menyadarinya saat lampu seharusnya mati.', 'Node perlu berbeda dengan tetangganya selama 20 menit atau lebih, jadi pada malam hari ia tidak menyadari apa pun.'],
  found:'Node sudah melaporkan kerusakan ini.', noAlerts:'Tidak ada peringatan. Pilih satu tiang di peta dan rusak sesuatu.', since:'Sejak',
  alerts:{
    1:['Lampu tidak menyala', 'Kontaktor tertutup, tetapi tidak ada daya terpakai. Periksa lampu, driver, dan kabelnya.'],
    2:['Lampu lemah', 'Dayanya jauh di bawah seharusnya. Sebagian lampu rusak.'],
    4:['Kontaktor lengket', 'Seharusnya terbuka, tetapi arus masih mengalir. Lampu menyala seharian.'],
    8:['Sensor cahaya keliru', 'Hasilnya berbeda dengan tetangga. Untuk sementara tiang ini mengikuti mereka.'],
    16:['Lampu sudah tua', 'Sudah menyala 50.000 jam. Rencanakan penggantian.'],
    command:['Perintah tidak dikonfirmasi', 'Tiang tidak menjawab selama dua menit. Pengaturan dikirim lagi saat ia kembali, perintah lampu tidak.'],
    silent:['Tidak ada kontak', 'Tidak ada laporan selama lima menit. Tiang tanpa listrik, atau radionya rusak.']
  },
  fail:'Simulasi tidak bisa berjalan di browser ini.'
};

export const DICT: Record<Lang, Dict> = { en, id };

// Numbers and times
export const num = (lang: Lang, v: number, digits = 0) =>
  v.toLocaleString(lang === 'id' ? 'id-ID' : 'en-GB', { minimumFractionDigits:digits, maximumFractionDigits:digits });
/** Seconds as hh:mm:ss */
export const clock = (s: number) => [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
export const ago = (lang: Lang, ms: number) =>
  ms < 90000 ? `${Math.round(ms / 1000)} s` : ms < 5400000 ? `${Math.round(ms / 60000)} min` : `${num(lang, ms / 3600000, 1)} h`;
