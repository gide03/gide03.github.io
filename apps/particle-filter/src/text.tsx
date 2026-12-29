// Page text in English and Indonesian. The labels of the simulation are in Demo.tsx.
import type { ReactNode } from 'react';

export type Lang = 'en' | 'id';
interface Text { skip: string; home: string; story: string; language: string; title: string; intro: ReactNode; body: ReactNode }

const CODE = `for (const s of seen) {
  const dx = marks[s.id].x - x[i], dy = marks[s.id].y - y[i];
  const er = (s.range - Math.hypot(dx, dy)) / rangeNoise;
  const eb = wrap(s.bearing - (Math.atan2(dy, dx) - a[i])) / bearingNoise;
  e += er * er + eb * eb;
}
w[i] *= Math.exp(-0.5 * trust * e);`;

const en: Text = {
  skip: 'Skip to content', home: 'Portfolio', story: 'The soccer robots', language: 'Language',
  title: 'Where is the robot?',
  intro: <>
    <p>The white robot is the real one, and it doesn’t know where it is. It has wheels that count and a camera that sees four coloured posts. The <b>orange</b> ghost trusts only the wheels. The <b>blue</b> ghost is the answer of a <b>particle filter</b>, and the small arrows are its guesses.</p>
  </>,
  body: <>
    <h2>Things to try</h2>
    <ul>
      <li><b>Watch the start.</b> The particles are everywhere. One post leaves a whole ring of possible places. As the robot drives on and sees more, the particles agree.</li>
      <li><b>Switch the camera off.</b> The cloud grows until the filter is no longer sure, and the blue ghost disappears. Switch it on again and the cloud pulls together.</li>
      <li><b>Kidnap the robot.</b> It is put down somewhere else and no sensor reports it. The encoders never recover. The filter notices that the camera no longer fits, and searches again.</li>
      <li><b>Lower the number of particles</b>, and forget the position. With few guesses there may be none near the truth, so it can take longer.</li>
    </ul>

    <h2>A year of dead reckoning</h2>
    <p>I know the orange ghost well. When I worked on the positioning of our soccer robots at university, I spent a year on dead reckoning: count how far each wheel turns, add it all up, and hope that the sum is where the robot is.</p>
    <p>It never quite is. A wheel slips a little, or is slightly larger than you think, and every small error stays in the sum. The robot drives on, completely sure of itself, a bit further from the truth with every metre.</p>
    <p>Then came the particle filter, and it did not come easily. I wrote it from scratch, without ROS, and I struggled with it for a long time. But the idea has never let go of me. It doesn’t pretend to know. It admits that it could be wrong, keeps hundreds of possibilities alive, and lets the evidence decide. I still admire it today, and that is why I made this page.</p>

    <h2>How it works</h2>
    <p>Each particle is one guess: a place and a direction. The filter repeats three steps.</p>
    <ol>
      <li><b>Predict.</b> The encoders say the robot moved. Move every particle the same way, each with a slightly different random error. The cloud spreads out.</li>
      <li><b>Weigh.</b> The camera sees a post. For each particle, ask: if the robot were here, would the camera see that? The better it fits, the higher the weight.</li>
      <li><b>Resample.</b> Draw a new set of particles. Heavy ones are picked several times, light ones disappear.</li>
    </ol>
    <p>The heart of it is the weighing step:</p>
    <pre><code>{CODE}</code></pre>
    <p><code>trust</code> is small, because two pictures shortly after each other often have the same error. If each one counts in full, the filter becomes sure too early, and sometimes of the wrong place.</p>

    <h2>What is simulated</h2>
    <p>This is new code, not the code of our robot, and the robot is a simple one with two wheels and a camera that looks forward. The colour filter really runs on the pixels of the small picture: it finds the posts, and their height in pixels gives the distance.</p>
    <p>A real field is harder. Here the posts always have the same colour, nothing stands in the way, and the filter is told how large the errors of its sensors are.</p>
    <p><a href="../blog/soccer-robots/">Read about the soccer robots and the team</a></p>
  </>
};

const id: Text = {
  skip: 'Langsung ke isi', home: 'Portfolio', story: 'Robot sepak bola', language: 'Bahasa',
  title: 'Di mana robotnya?',
  intro: <>
    <p>Robot putih adalah robot yang sebenarnya, dan ia tidak tahu sedang berada di mana. Ia punya roda yang menghitung putaran dan kamera yang melihat empat tiang berwarna. Bayangan <b>oranye</b> hanya percaya pada roda. Bayangan <b>biru</b> adalah jawaban <b>particle filter</b>, dan panah-panah kecil adalah tebakannya.</p>
  </>,
  body: <>
    <h2>Yang bisa dicoba</h2>
    <ul>
      <li><b>Perhatikan awalnya.</b> Partikelnya tersebar di mana-mana. Satu tiang masih menyisakan kemungkinan berbentuk cincin. Semakin jauh robot berjalan dan melihat, partikelnya semakin sepakat.</li>
      <li><b>Matikan kamera.</b> Awan partikel melebar sampai filter tidak yakin lagi, dan bayangan biru menghilang. Nyalakan lagi dan awannya merapat.</li>
      <li><b>Culik robotnya.</b> Robot dipindahkan ke tempat lain dan tidak ada sensor yang melaporkannya. Encoder tidak pernah pulih. Filter menyadari bahwa gambar kamera tidak cocok lagi, lalu mencari ulang.</li>
      <li><b>Kurangi jumlah partikel</b>, lalu lupakan posisinya. Dengan sedikit tebakan, mungkin tidak ada yang dekat dengan posisi sebenarnya, jadi pencariannya bisa lebih lama.</li>
    </ul>

    <h2>Setahun bersama dead reckoning</h2>
    <p>Saya kenal betul bayangan oranye itu. Saat mengerjakan positioning robot sepak bola kami semasa kuliah, saya menghabiskan satu tahun dengan dead reckoning: hitung seberapa jauh tiap roda berputar, jumlahkan semuanya, lalu berharap hasilnya sama dengan posisi robot.</p>
    <p>Hasilnya tidak pernah benar-benar sama. Roda sedikit selip, atau sedikit lebih besar dari perkiraan, dan setiap error kecil tetap tinggal di dalam jumlahnya. Robot terus melaju dengan penuh keyakinan, sambil sedikit demi sedikit menjauh dari kenyataan.</p>
    <p>Lalu datang particle filter, dan datangnya tidak mudah. Saya menulisnya dari nol, tanpa ROS, dan lama berjerih payah sampai bisa menerapkannya. Tetapi idenya tidak pernah lepas dari saya. Ia tidak berpura-pura tahu. Ia mengakui bahwa ia bisa salah, menjaga ratusan kemungkinan tetap hidup, dan membiarkan bukti yang memutuskan. Sampai sekarang saya masih mengagumi teknik ini, dan itulah alasan halaman ini ada.</p>

    <h2>Cara kerjanya</h2>
    <p>Setiap partikel adalah satu tebakan: letak dan arah. Filter mengulangi tiga langkah.</p>
    <ol>
      <li><b>Prediksi.</b> Encoder bilang robot bergerak. Gerakkan semua partikel dengan cara yang sama, masing-masing dengan error acak yang sedikit berbeda. Awannya melebar.</li>
      <li><b>Beri bobot.</b> Kamera melihat sebuah tiang. Untuk tiap partikel, tanyakan: kalau robot ada di sini, apakah kamera akan melihat itu? Semakin cocok, semakin tinggi bobotnya.</li>
      <li><b>Resample.</b> Ambil sekumpulan partikel baru. Yang bobotnya tinggi terpilih beberapa kali, yang rendah menghilang.</li>
    </ol>
    <p>Intinya ada di langkah pemberian bobot:</p>
    <pre><code>{CODE}</code></pre>
    <p><code>trust</code> nilainya kecil, karena dua gambar yang berdekatan waktunya sering punya error yang sama. Kalau masing-masing dihitung penuh, filter terlalu cepat yakin, dan kadang yakin pada tempat yang salah.</p>

    <h2>Yang disimulasikan</h2>
    <p>Ini kode baru, bukan kode robot kami, dan robotnya sederhana: dua roda dan kamera yang menghadap ke depan. Filter warnanya benar-benar bekerja pada piksel di gambar kecil: ia mencari tiangnya, lalu tinggi tiang dalam piksel memberi jaraknya.</p>
    <p>Lapangan sungguhan lebih sulit. Di sini warna tiang selalu sama, tidak ada yang menghalangi, dan filter sudah diberi tahu seberapa besar error sensornya.</p>
    <p><a href="../blog/soccer-robots/">Baca cerita tentang robot sepak bola dan timnya</a></p>
  </>
};

export const TEXT: Record<Lang, Text> = { en, id };

export function firstLang(): Lang {
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'en' || asked === 'id') return asked;
  try { return localStorage.getItem('lang') === 'id' ? 'id' : 'en'; } catch { return 'en'; }
}
