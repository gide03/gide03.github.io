---
title: Lima tahun di PT Mecoindo (Itron)
date: 2026-12-31
summary: Dari 2020 sampai 2025 saya bekerja di PT Mecoindo, perusahaan Itron di Indonesia, di lingkungan meter listrik dan pengetesannya. Ini sedikit cerita dan orang-orangnya.
stack: Python, OpenCV, TensorFlow
---

Dari tahun 2020 sampai 2025 saya bekerja di **PT Mecoindo**, perusahaan **Itron** di Indonesia. Di sanalah saya mengenal meter listrik: alat yang ada di hampir setiap rumah, tetapi jarang dipikirkan orang.

![Kartu pegawai saya](badge-tall.jpg)
![Di depan ruang Research & Development](rnd-tall.jpg)

## Dari robot ke meter listrik

Sebelumnya saya membuat [robot sepak bola semasa kuliah](../soccer-robots/). Meter listrik kelihatannya jauh dari robot, tetapi ternyata banyak yang terbawa: elektronika, pemrograman, dan kamera yang harus mengerti apa yang dilihatnya.

## Test station

Pekerjaan yang paling ingin saya ceritakan adalah **test station**, alat yang mengetes firmware meter secara otomatis. Saya membangun sistem pengetesannya dari nol, dan ceritanya ada di tulisan tersendiri: [menghidupkan test station untuk meter listrik](../test-station/).

Salah satu bagiannya adalah kamera yang membaca LCD meter. Video ini dari Oktober 2023:

![Huruf berjalan di LCD meter. Kotak merah adalah huruf yang ditemukan, dan huruf biru adalah hasil bacaannya](ocr.mp4)

Cara kerjanya dua langkah. OpenCV memisahkan huruf dari latarnya dan mencari kotak setiap huruf. Lalu sebuah model TensorFlow menebak huruf apa yang ada di dalam tiap kotak. Semasa kuliah, vision saya hanya memakai filter warna; di sini saya mulai memakai neural network.

## Orang-orangnya

Yang paling saya ingat bukan alatnya, melainkan orang-orangnya. Ini foto-foto terakhir saya bersama teman-teman di sana.

![Bersama di depan kantor](team-outside-wide.jpg)
![Di area pengetesan. Di kanan, meter-meter yang terpasang di rak](team-lab-wide.jpg)

Terima kasih untuk semuanya, teman-teman.
