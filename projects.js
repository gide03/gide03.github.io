'use strict';

// The project catalog, in display order. Copy a block to add a project.
// Needed: title, stack, text (one string per paragraph).
// Optional: role, flow (steps), image (file name), demo and code (links). Leave out what does not apply.
// Text is either one string, or { en, id } when the two languages differ.
const PROJECTS = [
  {
    title:"Virtual meter",
    stack:"C, WebAssembly, JavaScript, DLMS/COSEM",
    text:[
      { en:"A smart meter that runs in the browser. The Gurux DLMS C server and client are compiled to WebAssembly, so the login, the access rights and the frames are real. Only the electrical load is simulated.",
      id:"Smart meter yang berjalan di browser. Server dan client Gurux DLMS C di-compile ke WebAssembly, sehingga login, hak akses, dan frame-nya sungguhan. Hanya beban listriknya yang disimulasikan." },
      { en:"You can edit its objects and access rights, save the meter as a file, and see every frame explained field by field, over HDLC or the TCP/IP wrapper.",
      id:"Anda bisa mengubah objek dan hak aksesnya, menyimpan meter sebagai file, dan melihat setiap frame dijelaskan per bagian, lewat HDLC atau wrapper TCP/IP." }
    ],
    demo:"virtual-meter/"
  },
  {
    title:{ en:"Smart street light network", id:"Jaringan lampu jalan pintar" },
    stack:"C, RF mesh, WebAssembly, JavaScript",
    text:[
      { en:"24 street light nodes that form their own radio network. Each one senses the light, switches its lamp, measures its power and passes on its neighbours' messages.",
      id:"24 node lampu jalan yang membentuk jaringan radionya sendiri. Setiap node membaca cahaya, mengatur lampunya, mengukur dayanya, dan meneruskan pesan tetangganya." },
      { en:"Cut the power to any pole and the others find a new route. Break a lamp, a contactor or a light sensor, and the node finds the fault and reports it. The node firmware is C and independent of the hardware; the radio and the daylight are simulated.",
      id:"Putuskan listrik satu tiang, dan yang lain mencari rute baru. Rusak lampu, kontaktor, atau sensor cahayanya, dan node menemukan lalu melaporkan kerusakannya. Firmware node-nya ditulis dalam C dan tidak bergantung pada hardware; radio dan cahayanya disimulasikan." }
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
