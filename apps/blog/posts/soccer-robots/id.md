---
title: Membangun robot sepak bola semasa kuliah
date: 2026-12-29
summary: Dari 2016 sampai 2019 saya ikut membangun robot sepak bola R2C, tim robotik UKSW: ball handler, kicker, vision, dan kadang positioning serta strategi.
stack: C++, OpenCV, Python, STM32F103
---

Semasa kuliah di Universitas Kristen Satya Wacana (UKSW), saya ikut **R2C**, tim robotiknya, dari tahun 2016 sampai 2019. Robot kami bermain sepak bola beroda, di kelas middle size: mencari bola, membawanya, dan menendang ke gawang lawan, semuanya secara otomatis.

Tahun 2017 kami membawanya ke Kontes Robot Indonesia (KRI) di UPI Bandung, dan meraih **juara 2 nasional**.

![Tim R2C di KRI 2017](team.jpg)

Sebelum itu ada babak regional, pada Mei 2017. Di sana kami meraih juara 3 dan penghargaan desain terbaik.

![Dua piala dari babak regional KRI 2017](trophies.jpg)

## Yang saya kerjakan

Dana, waktu, dan anggota kami terbatas, jadi semua orang membantu di mana pun dibutuhkan. Saya mengerjakan sisi elektrikal, mekanik, dan pemrograman. Bagian utama saya:

- **ball handler**
- **ball kicker**
- **machine vision**

Ada kalanya saya juga mengerjakan **strategi** dan **positioning**.

![Di pitstop, menyiapkan robot sebelum berlaga](pit.jpg)

Saya tidak memakai framework seperti ROS. Waktu itu saya belum familier dengannya, jadi saya membuatnya dari nol.

## Ball handler: bagian tersulit

Ball handler menahan bola dengan roda, masing-masing digerakkan motornya sendiri. Bola harus tetap bersama robot saat melaju, berbelok, dan mengerem, sedangkan yang kami kontrol hanya kecepatan tiap roda. Jadi kami melakukan tuning lewat trial and error: ubah kecepatan, jalankan, lihat bolanya lepas, lalu coba lagi. Berkali-kali.

![Uji coba di lab kami, 2018: robot membawa bola](trial.mp4)

## Kicker: 400 volt

Kicker memakai solenoid yang diberi daya dari kapasitor bertegangan tinggi. Baterai tidak bisa langsung memberi daya yang cukup untuk tendangan yang kuat, jadi sebuah rangkaian memompa tegangan kapasitor sampai sekitar **400 V**, lalu tendangan melepas energinya sekaligus. Tegangannya setinggi itu karena energi dalam kapasitor sebanding dengan kuadrat tegangannya: tegangan dua kali lipat memberi energi empat kali lipat.

## Motor dan vision

Motor controller saya buat sebagai modul sendiri, dengan STM32F103. Dengan begitu motor terpisah dari vision dan positioning, dan tiap sisi bisa dibuat dan diubah tanpa menyentuh sisi lainnya.

![Kamera 360°: cermin lengkung di atas lensa yang menghadap ke atas](camera-360-tall.jpg)
![Bagian dasar robot dari atas: empat motor penggerak, dan tiga roda kecil untuk encoder. Mekaniknya hasil karya kawan saya, Johandi](motor-base-tall.jpg)

Untuk vision saya memakai OpenCV di C++. Yang dideteksi adalah **garis** lapangan, **gawang**, dan **robot lawan**, yang saya kenali dari warna nomornya, cyan atau magenta. Programnya mengambil hanya piksel yang warnanya sama dengan warna objek, mencari gumpalan yang tersisa, lalu mengubah letaknya di gambar menjadi koordinat relatif terhadap robot. Tidak ada neural network di dalamnya. Kelemahan filter warna adalah cahaya: objek yang sama berubah warnanya di tempat teduh. Karena itu warnanya kami kalibrasi lagi di lapangan.

![Kalibrasi bola: pandangan kamera 360°, dan di kanan piksel yang lolos filter](calibrate-ball-wide.jpg)
![Kalibrasi gawang: yang tersisa seharusnya hanya rangka putihnya](calibrate-goal-wide.jpg)

> Ya, beberapa fotonya buram, padahal sudah dipertajam. Waktu itu saya lebih memilih membeli komponen daripada HP berkamera bagus. Ini pun hanya jepretan seadanya di sela-sela perlombaan. 😅

## Strategi dengan state dan tombol

Waktu itu kami masih mahasiswa, dan untuk pengambilan keputusan kami belum mengenal metode seperti dynamic programming atau probabilistic programming. Kami memakai yang kami pahami: strategi yang tersusun dari **state**. Di setiap state robot melakukan satu hal, sampai ada kejadian yang memindahkannya ke state berikutnya.

Kami membuat beberapa strategi, untuk robot striker dan robot back. Tombol di robot menentukan strategi mana yang dimainkan.

![Panel robot: sakelar daya, dan tombol serbaguna untuk reset robot, ganti mode strategi, dan lain-lain](panel.jpg)

## Di mana robotnya?

Positioning berarti robot tahu, setiap saat, ia ada di mana di lapangan dan menghadap ke mana. Encoder pada motor DC memberi posisi yang halus tetapi pelan-pelan bergeser. Kamera melihat garis dan gawang yang letaknya tetap, tetapi lebih lambat dan berderau. Saya menggabungkan keduanya dengan **particle filter** yang ditulis dari nol, dan memakai Python untuk menganalisis datanya.

### Salah jalan: lidar tiruan

Tahun 2020 saya sudah bekerja, tetapi masih penasaran dengan particle filter. Jadi saya mencoba sebuah ide: anggap garis lapangan sebagai dinding, dan kamera sebagai lidar. Pancarkan sinar ke segala arah, catat jarak ke garis pertama yang dikenainya, lalu cari tempat di peta yang polanya sama.

![Tahun 2020: lidar tiruan. Di kanan, sinar berhenti di garis lapangan; di kiri, yang "dilihat" robot](lidar.mp4)

Kelihatannya meyakinkan, tetapi untuk lapangan kami cara ini salah untuk menentukan landmark:

- **Garis itu mirip semua.** Satu garis lurus terlihat sama dari banyak tempat, dan lapangannya simetris. Akibatnya banyak partikel yang sama-sama cocok.
- **Hitungannya boros.** Setiap partikel butuh puluhan sinar, berulang-ulang, untuk informasi yang sebagian besar sama.
- **Landmark yang jelas sudah ada.** Gawang mudah dikenali. Deteksi saja langsung: satu jarak dan satu arah memberi tahu partikel lebih banyak daripada puluhan titik di garis.

Ini salah satu kesalahan berpikir saya, tetapi justru menjadi pelajaran penting. Saya sibuk meniru sensornya, padahal particle filter tidak peduli sensor apa yang dipakai. Ia hanya bertanya kepada setiap partikel: *kalau posisimu benar, apa yang seharusnya dilihat robot sekarang?* Partikel yang jawabannya cocok akan bertahan. Dari situlah saya paham ide utama particle filter, dan bahwa pengukuran terbaik adalah yang bisa membedakan tebakan yang benar dari yang salah.

Sampai sekarang saya masih mengagumi teknik ini. Karena itu saya membuatkan halaman tersendiri, dengan simulasi 3D dan cerita jerih payah saya menerapkannya: [lihat particle filter bekerja](../particle-filter/).

## Yang saya bawa pulang

Selama menjadi peneliti robotik, saya mengalami masa susah dan senang, dan banyak hal yang bisa dipelajari dari keduanya. Menurut saya, kesuksesan berawal dari inisiatif masing-masing dan komunikasi yang baik di dalam tim.

Saya merasa lebih puas membagikan ilmu yang saya dapatkan kepada orang lain daripada sekadar memperoleh kemenangan. Saat saya berbagi pengalaman dengan orang lain, kemenangan mereka juga kemenangan saya.
