---
title: Lima tahun di PT Mecoindo (Itron)
date: 2026-12-31
summary: Dari 2020 sampai 2025 saya bekerja di PT Mecoindo, perusahaan Itron di Indonesia. Di sana saya belajar embedded kelas industri - STM32MP151, STM32L562, LoRa, Zigbee, DLMS - dan bertemu orang-orangnya.
stack: C, STM32, LoRa, Zigbee, DLMS/COSEM, Python, OpenCV
---

Dari tahun 2020 sampai 2025 saya bekerja di **PT Mecoindo**, perusahaan **Itron** di Indonesia. Di sanalah saya mengenal meter listrik: alat yang ada di hampir setiap rumah, tetapi jarang dipikirkan orang.

![Kartu pegawai saya](badge-tall.jpg)
![Di depan ruang Research & Development](rnd-tall.jpg)

## Dari praktikum ke kelas industri

Saya mengenal embedded system seperti kebanyakan mahasiswa: lewat praktikum, lalu tugas akhir. Nyalakan LED, baca sensor, gerakkan motor. Di [robot sepak bola](soccer-robots/) saya memakai STM32F103, chip sederhana yang bisa dipahami sampai ke register. Kalau alatnya jalan saat didemokan, selesai.

Di Mecoindo pertanyaannya berubah. Bukan lagi "apakah ini jalan?", melainkan "apakah ini masih jalan bertahun-tahun lagi, di tempat yang tidak bisa saya datangi?"

| Di kampus | Di industri |
|---|---|
| Jalan saat demo | Jalan terus, tanpa ada yang menunggui |
| Kalau macet, tekan reset | Harus pulih sendiri |
| Listrik selalu ada | Listrik bisa padam di tengah penulisan data |
| Protokol buatan sendiri | Protokol standar, karena alatnya harus cocok dengan buatan orang lain |
| Dites sekali oleh pembuatnya | Dites lagi setiap kali kodenya berubah |

Di sana pula saya bertemu chip, radio, dan protokol yang belum saya kenal semasa kuliah.

### STM32MP151: mikrokontroler bertemu Linux

STM32MP151, dari keluarga STM32MP1, berisi dua jenis prosesor dalam satu chip. **Cortex-A7** menjalankan Linux: jaringan, berkas, aplikasi. **Cortex-M4** menjalankan firmware seperti mikrokontroler biasa, untuk pekerjaan yang waktunya harus tepat. Pertanyaan barunya adalah *siapa mengerjakan apa*, karena Linux tidak menjamin sebuah tugas berjalan tepat pada mikrodetik tertentu.

### STM32L562: hemat daya dan aman

STM32L562, dari keluarga STM32L5, memakai **Cortex-M33** dengan **TrustZone**, dan dirancang untuk daya yang sangat rendah. Di perangkat berbaterai, umurnya ditentukan oleh seberapa lama ia bisa tidur. TrustZone membagi chip menjadi sisi aman dan sisi biasa, sehingga kunci rahasia terpisah dari aplikasi. Chip ini juga punya perangkat keras khusus untuk enkripsi AES.

### LoRa dan Zigbee: jauh atau ramai

**LoRa** menjangkau jauh, bisa sampai beberapa kilometer, dengan daya kecil. Bayarannya adalah kecepatan: datanya sedikit dan lambat. **Zigbee** jangkauannya pendek, tetapi perangkatnya membentuk **RF mesh**: setiap node bisa meneruskan pesan tetangganya, dan kalau satu node mati, jaringan mencari jalan lain. Pada keduanya, pesan bisa hilang, terlambat, atau datang dua kali, dan firmware harus siap untuk itu.

### DLMS: bahasa yang sama untuk semua meter

Meter dari satu pabrik harus bisa dibaca oleh sistem buatan pabrik lain. Untuk itulah ada **DLMS/COSEM**, standar komunikasi untuk meter. Semua yang ada di dalam meter adalah objek dengan kodenya sendiri: energi, tegangan, jam, relai. Siapa yang boleh membaca dan mengubahnya juga diatur, lengkap dengan autentikasi dan enkripsi.

Kalau ingin melihatnya bekerja, saya membuat [meter virtual](../virtual-meter/) yang setiap frame DLMS-nya bisa diikuti di browser.

## Test station

Pekerjaan yang paling ingin saya ceritakan adalah **test station**, alat yang mengetes firmware meter secara otomatis. Saya membangun sistem pengetesannya dari nol, dan ceritanya ada di tulisan tersendiri: [menghidupkan test station untuk meter listrik](test-station/).

Salah satu bagiannya adalah kamera yang membaca LCD meter. Video ini dari Oktober 2023:

![Huruf berjalan di LCD meter. Kotak merah adalah huruf yang ditemukan, dan huruf biru adalah hasil bacaannya](ocr.mp4)

Cara kerjanya dua langkah. OpenCV memisahkan huruf dari latarnya dan mencari kotak setiap huruf. Lalu sebuah model TensorFlow menebak huruf apa yang ada di dalam tiap kotak. Semasa kuliah, vision saya hanya memakai filter warna; di sini saya mulai memakai neural network.

## Orang-orangnya

Yang paling saya ingat bukan alatnya, melainkan orang-orangnya. Mecoindo adalah tempat di mana saya diterima, dan di mana kami saling mendukung. Saya beruntung pernah berada di tengah begitu banyak orang baik.

Justru karena itu, pergi dari sana tidak mudah. Namun saya harus berkembang lebih jauh, dan pada tahun 2025 saya melanjutkan langkah. Ini foto-foto terakhir saya bersama teman-teman di sana.

![Bersama di depan kantor](team-outside-wide.jpg)
![Di area pengetesan. Di kanan, meter-meter yang terpasang di rak](team-lab-wide.jpg)

Terima kasih untuk semuanya, teman-teman.
