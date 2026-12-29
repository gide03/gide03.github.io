'use strict';

// The project catalog, in display order. Copy a block to add a project.
// A project with a demo is shown as a card with a picture (5:3), any other as a row.
// Needed: title, stack, text (one string per paragraph).
// Optional: role, flow (steps), image and imageDark (file names), demo and code (links). Leave out what does not apply.
// hidden:true keeps a project off the page.
// Text is either one string, or { en, id } when the two languages differ.
const PROJECTS = [
  {
    title:"Virtual meter",
    stack:"C, WebAssembly, React, DLMS/COSEM",
    image:"virtual-meter-light.webp", imageDark:"virtual-meter-dark.webp",
    text:[
      { en:"A working electricity meter. Its DLMS/COSEM server and client are the Gurux C stack, so the login, the access rights and the frames are real. Edit its objects and follow every frame field by field.",
      id:"Meter listrik yang berfungsi. Server dan client DLMS/COSEM-nya memakai stack C dari Gurux, sehingga login, hak akses, dan frame-nya sungguhan. Ubah objeknya dan ikuti setiap frame bagian demi bagian." }
    ],
    demo:"virtual-meter/"
  },
  {
    title:"Virtual gimbal",
    stack:{ en:"C, WebAssembly, React, three.js, control systems", id:"C, WebAssembly, React, three.js, sistem kontrol" },
    image:"virtual-gimbal.webp",
    text:[
      { en:"Open it on your phone and your phone becomes the handle of a camera gimbal. A filter turns the noisy motion sensors into an angle, and a PID loop keeps the camera level while you shake it. Tune the gains and watch the step response. The sensors and the control code are real, the motors are simulated.",
      id:"Buka di HP, dan HP Anda menjadi gagang gimbal kamera. Filter mengubah sensor gerak yang berderau menjadi sudut, dan loop PID menjaga kamera tetap datar saat Anda menggoyangnya. Atur gain-nya dan lihat step response-nya. Sensor dan kode kontrolnya sungguhan, motornya disimulasikan." }
    ],
    demo:"virtual-gimbal/"
  },
  {
    title:"Particle filter",
    stack:"TypeScript, three.js, React, sensor fusion",
    image:"particle-filter.webp",
    text:[
      { en:"A robot that doesn't know where it is finds its place on the field with wheel encoders and a camera. Kidnap it, switch the camera off, and watch hundreds of guesses agree again. I first wrote this technique for our soccer robots at university, and I still admire it.",
        id:"Robot yang tidak tahu posisinya menemukan tempatnya di lapangan dengan encoder roda dan kamera. Culik robotnya, matikan kameranya, dan lihat ratusan tebakan kembali sepakat. Teknik ini pertama kali saya tulis untuk robot sepak bola kami semasa kuliah, dan sampai sekarang saya mengaguminya." }
    ],
    demo:"particle-filter/"
  },
  {
    title:{ en:"Steam island", id:"Pulau kereta uap" },
    stack:"three.js, React, TypeScript, Blender",
    image:"steam-island.webp",
    text:[
      { en:"A diorama in the browser: a steam train runs around a floating island, through a tunnel and past three stations: Robotics, Metering and Personal blog. Follow the train, ride in the cab, or switch to night. The island model came with a train fused into it, and the train model came as one mesh. Blender scripts cut the old train out and split the new one into four vehicles. The rails are drawn by code.",
      id:"Diorama di browser: kereta uap berkeliling di pulau melayang, masuk terowongan, dan melewati tiga stasiun: Robotika, Metering, dan Blog pribadi. Ikuti keretanya, naik di kabin, atau ganti ke malam. Model pulaunya datang dengan kereta yang menyatu di dalamnya, dan model keretanya datang sebagai satu mesh. Skrip Blender membuang kereta lama dan memisah kereta baru menjadi empat kendaraan. Relnya digambar dengan kode." }
    ],
    demo:"steam-island/"
  },
  {
    hidden:true,
    title:{ en:"Smart street light network", id:"Jaringan lampu jalan pintar" },
    stack:"C, RF mesh, WebAssembly, React",
    image:"virtual-pju.webp",
    text:[
      { en:"24 street light nodes run the same firmware and form their own RF mesh. Cut a pole's power or break its lamp, and watch the network find a new route and report the fault. The radio is simulated.",
      id:"24 node lampu jalan menjalankan firmware yang sama dan membentuk RF mesh sendiri. Putuskan listrik satu tiang atau rusak lampunya, lalu lihat jaringan mencari rute baru dan melaporkan kerusakannya. Radionya disimulasikan." }
    ],
    demo:"virtual-pju/"
  },
  {
    title:{ en:"Three-phase meter firmware",
      id:"Firmware meter tiga fasa" },
    stack:"C, RTOS, DLMS/COSEM",
    text:[
      { en:"Firmware for a utility-grade three-phase electricity meter. It measures voltage, current and energy, keeps billing data and event records, drives the display and relay, and answers remote requests.",
      id:"Firmware untuk meter listrik tiga fasa kelas utilitas. Tugasnya mengukur tegangan, arus, dan energi, menyimpan data tagihan dan catatan kejadian, menggerakkan layar dan relai, serta menjawab permintaan jarak jauh." },
      { en:"The hard part is doing it all at once on a small microcontroller: measurement cannot wait for communication, and stored energy has to survive a power cut.",
      id:"Tantangannya adalah menjalankan semuanya sekaligus di mikrokontroler kecil: pengukuran tidak boleh menunggu komunikasi, dan data energi harus selamat saat listrik padam." }
    ],
    flow:[{ en:"Voltage and current", id:"Tegangan dan arus" }, { en:"Metrology", id:"Metrologi" }, { en:"Meter application", id:"Aplikasi meter" }, "DLMS/COSEM"]
  },
  {
    title:{ en:"QA automation for integration tests",
      id:"Otomasi QA untuk uji integrasi" },
    stack:"C#, TypeScript, DLMS/COSEM",
    text:[
      { en:"A platform that tests a meter's communication from the outside, as a real client would. Testers assemble steps such as connect, associate, read, write and execute, without writing protocol code.",
      id:"Platform yang menguji komunikasi meter dari luar, seperti client sungguhan. Penguji menyusun langkah seperti connect, associate, baca, tulis, dan eksekusi tanpa menulis kode protokol." },
      { en:"Each run reports pass or fail per step with the decoded values, so a failure points to the exact exchange that went wrong.",
      id:"Setiap pengujian melaporkan lulus atau gagal per langkah beserta nilai yang sudah diterjemahkan, sehingga kegagalan langsung menunjuk ke pertukaran data yang bermasalah." }
    ],
    flow:[{ en:"Test script", id:"Skrip uji" }, { en:"Protocol client", id:"Client protokol" }, { en:"Device under test", id:"Perangkat yang diuji" }, { en:"Step-by-step result", id:"Hasil per langkah" }]
  },
  {
    title:"Mini head-end system",
    stack:{ en:"Downlink control, monitoring", id:"Kendali downlink, pemantauan" },
    text:[
      { en:"A compact version of the system a utility uses to operate its meters. It sends commands down to the meter and shows the state that comes back.",
      id:"Versi ringkas dari sistem yang dipakai perusahaan listrik untuk mengoperasikan meter. Sistem ini mengirim perintah ke meter dan menampilkan status yang kembali." },
      { en:"A command is only finished when the meter confirms it. You can try the same exchange in the virtual meter: log in as Operator, open the relay and read the frames.",
      id:"Perintah baru selesai setelah meter mengonfirmasinya. Pertukaran yang sama bisa Anda coba di virtual meter: login sebagai Operator, buka relai, dan baca frame-nya." }
    ],
    flow:[{ en:"Operator command", id:"Perintah operator" }, "Head-end", "Meter", { en:"Confirmed state", id:"Status terkonfirmasi" }]
  }
];
