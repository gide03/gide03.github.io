---
title: Menghidupkan test station untuk meter listrik
date: 2026-12-31
summary: Saya membangun dari nol sistem pengetesan untuk firmware meter listrik. Mekaniknya bukan buatan saya; yang saya buat adalah semua yang membuatnya bekerja, dari akuisisi data sampai kamera yang membaca LCD.
stack: Python, OpenCV, Azure Pipelines
---

Firmware meter listrik berubah terus selama dikembangkan, dan setiap perubahan bisa merusak sesuatu yang kemarin masih benar. Mengeceknya dengan tangan, satu meter demi satu meter, lambat dan mudah terlewat. Karena itu di pekerjaan saya ada **test station**: sebuah alat yang memegang meter, menyambung ke titik-titik ujinya, lalu mengetesnya sendiri.

Mekanik station itu bukan buatan saya. Bagian saya adalah menghidupkannya: sistem pengetesannya saya buat dari nol, lengkap dengan semua servis yang dibutuhkannya.

![Dari atas: jarum-jarum pegas menembus pelat akrilik menuju papan meter. Setiap kabel bernomor](probes-top-tall.jpg)
![Dari samping: ujung jarum yang akan menekan titik uji di papan](probes-tips-tall.jpg)
![Relai di panel station. Nomor di setiap kabel memudahkan penelusuran saat ada masalah](relays-tall.jpg)

## Untuk apa

Station ini dipakai selama pengembangan firmware meter, untuk dua macam tes:

- **Sanity test**: apakah firmware yang baru masih melakukan hal-hal dasarnya dengan benar?
- **Regression test**: apakah yang kemarin sudah benar masih benar setelah ada perubahan?

Station ini terintegrasi dengan **pipeline CI di Azure**. Jadi pengetesan di meter sungguhan menjadi bagian dari pipeline, bukan pekerjaan yang harus diingat seseorang.

## Servis di dalamnya

Station tanpa perangkat lunak hanyalah penjepit dengan banyak kabel. Yang membuatnya bisa mengetes adalah servis-servis ini:

- **Akuisisi data**: mengambil data dari station selama tes berjalan.
- **Deteksi IO**: membaca keadaan masukan dan keluaran.
- **Komunikasi**: berbicara dengan meter yang sedang dites.
- **Injeksi firmware**: memasang firmware yang akan dites ke meter, tanpa tangan manusia.

Dan masih ada beberapa servis lain di sekelilingnya. Tiap servis mengerjakan satu hal, lalu tes menyusunnya menjadi satu urutan: pasang firmware, jalankan meter, beri perintah, lihat hasilnya.

## Kamera yang membaca LCD

Sebagian hal hanya bisa dilihat di layar meter. Untuk itu saya mengembangkan bagian vision dengan **Python dan OpenCV**, yang mengerjakan dua hal:

- **OCR**: membaca tulisan di LCD.
- **Deteksi kejadian**: mengenali kapan sesuatu terjadi di layar.

![Di jendela "LCD", teks sedang berjalan di layar meter, dan huruf merah adalah huruf yang dikenali program. Di kiri, kata-kata yang terbaca dari setiap frame](ocr-wide.jpg)

Di foto itu teks "Hello world. 1" sedang berjalan dari kanan ke kiri. Program membacanya frame demi frame, sekitar 9 frame per detik. Di terminal terlihat katanya tumbuh huruf demi huruf saat masuk ke layar, lalu terpotong lagi saat keluar di sisi kiri: `'worl'` menjadi `'world'`, dan `'Hello'` menjadi `'ello'`, lalu `'llo'`.

Saya sudah pernah memakai OpenCV, di [robot sepak bola semasa kuliah](../soccer-robots/). Dulu untuk mencari bola dan gawang, sekarang untuk membaca layar.

## Listriknya juga

Meter listrik bekerja dengan listrik PLN, jadi station ini pun begitu. Karena sistem pengetesannya saya buat dari nol, saya tahu jalur-jalurnya. Kalau ada gangguan di sisi kelistrikan, saya bisa menanganinya sendiri lebih dulu, sebelum harus memanggil teknisi.

## Yang saya bawa pulang

Pekerjaan ini mengajari saya bahwa mengetes firmware bukan hanya soal menulis kasus uji. Ada alatnya, ada listriknya, ada kameranya, dan ada pipeline yang menjalankan semuanya. Tes baru bisa dipercaya kalau semua bagian itu bekerja bersama.
