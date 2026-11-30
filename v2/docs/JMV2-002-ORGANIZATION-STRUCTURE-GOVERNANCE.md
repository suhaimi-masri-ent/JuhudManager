# JUHUDMANAGER V2 — ORGANIZATION STRUCTURE & GOVERNANCE

| Attribute | Details |
|---|---|
| Document ID | JMV2-002 |
| Version | 1.3 — Consolidated Working Baseline |
| Status | REQUIREMENTS BASELINE — FOR REVIEW |
| Scope | Organization Structure, Country Administration, Leadership and Governance |
| Repository Path | `v2/docs/JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md` |
| Last Updated | 1 December 2026 |

---

## 1. Purpose

Dokumen ini menetapkan keperluan struktur organisasi dan tadbir urus JuhudManager V2.

Skop utama:

1. Struktur organisasi mengikut negara.
2. Hubungan antara unit organisasi.
3. Penempatan Ahbab dan hubungan keahlian.
4. Pentadbiran negara.
5. Hubungan negara naungan.
6. Pemisahan system role daripada jawatan organisasi.
7. Pelantikan kepimpinan dan pentadbir.
8. Delegation dan pemangkuan.
9. Proses cadangan dan keputusan.
10. Bantuan silang organisasi.
11. Pelaporan organisasi.
12. Audit dan sejarah perubahan.

Dokumen ini menetapkan keperluan tadbir urus. Ia tidak bermaksud semua struktur atau workflow telah dilaksanakan.

### 1.1 Core Principles

1. Setiap unit organisasi mesti mempunyai identiti dan negara yang jelas.
2. Struktur organisasi mesti menyokong konfigurasi mengikut negara.
3. Hubungan parent-child mesti sah dan boleh disahkan.
4. Negara kekal sebagai entiti berasingan walaupun mempunyai hubungan naungan.
5. System role, jawatan organisasi, appointment dan delegation ialah konsep berasingan.
6. Kuasa pentadbiran mesti mengikut authorization dan skop yang diluluskan.
7. Akses silang organisasi mesti mempunyai asas kuasa yang jelas.
8. Perubahan struktur tidak boleh memadam sejarah operasi.
9. Pelantikan dan keputusan penting mesti direkodkan.
10. Perkara yang belum diputuskan mesti kekal sebagai `OPEN`, `PENDING` atau `PROVISIONAL` mengikut keadaan sebenar.

---

## 2. Organization Structure

### 2.1 Flexible Organization Hierarchy

Struktur organisasi mesti boleh dikonfigurasi mengikut keperluan setiap negara.

Struktur rujukan yang dikenal pasti ialah:

1. Ahbab / Individu
2. Mohallah
3. Halqah
4. Zone
5. Markaz Negeri
6. Markaz Negara

Senarai ini bukan hierarki wajib bagi semua negara.

Sesebuah negara boleh:

- Menggunakan semua peringkat yang berkaitan.
- Tidak menggunakan peringkat tertentu.
- Mempunyai peringkat tambahan yang diluluskan.
- Menggunakan susunan pentadbiran yang berbeza.

Sistem tidak boleh menganggap semua negara menggunakan struktur yang sama.

### 2.2 Organization Configuration by Country

Setiap unit organisasi mesti dikaitkan dengan negara yang sah.

Baseline V2:

- `country_id` menggunakan `country_code`.
- Setiap unit organisasi mempunyai identiti negara yang jelas.
- Hubungan parent-child mesti mengikut konfigurasi negara.
- Satu unit organisasi hanya boleh mempunyai satu parent aktif pada satu-satu masa, kecuali hubungan khas yang diluluskan.
- Unit organisasi tidak boleh dipindahkan ke negara lain melalui perubahan parent biasa.
- Perubahan hierarki mesti mengekalkan sejarah.
- Konfigurasi satu negara tidak boleh mengubah struktur negara lain tanpa authorization yang sah.

Hierarki akhir bagi setiap negara masih memerlukan pengesahan dan keputusan rasmi.

### 2.3 Parent-Child Relationship

Sistem mesti memastikan:

1. Parent organisasi wujud dan sah.
2. Child organisasi berada di bawah parent yang dibenarkan.
3. Hubungan tidak menghasilkan circular hierarchy.
4. Unit organisasi tidak mempunyai lebih daripada satu parent aktif kecuali dibenarkan secara rasmi.
5. Perubahan parent mempunyai tarikh kuat kuasa.
6. Perubahan parent merekodkan pihak yang bertindak dan sebab perubahan.
7. Rekod operasi terdahulu kekal terikat kepada organisasi asal.

### 2.4 Hierarchy Configuration Governance

Perubahan konfigurasi hierarki mesti dilakukan oleh pihak yang mempunyai kuasa.

Proses perubahan perlu mengenal pasti:

- Negara yang terlibat.
- Struktur asal.
- Struktur baharu.
- Unit organisasi yang terkesan.
- Pihak yang mencadangkan.
- Pihak yang meluluskan.
- Tarikh kuat kuasa.
- Sebab perubahan.
- Kesan terhadap hubungan dan rekod sedia ada.

Perubahan struktur tidak boleh secara automatik memindahkan pemilikan sejarah operasi.

### 2.5 Open Hierarchy Decisions

Perkara berikut kekal terbuka sehingga keputusan rasmi dibuat:

- Hierarki standard yang dicadangkan.
- Peringkat wajib dan pilihan.
- Kebenaran mewujudkan peringkat tambahan.
- Kuasa meluluskan perubahan hierarki.
- Hubungan antara peringkat organisasi dan kuasa pentadbiran.
- Kesan perubahan hierarki terhadap rekod sedia ada.

Rujukan: `OPEN-DECISIONS-REGISTER.md`, ODR-002.

---

## 3. Ahbab Membership and Placement

### 3.1 Ahbab and Mohallah

Hubungan Ahbab dengan Mohallah ialah hubungan keahlian organisasi.

Baseline:

- Seorang Ahbab hanya boleh mempunyai satu Mohallah aktif pada satu-satu masa.
- Ahbab boleh berpindah ke Mohallah lain melalui proses yang sah.
- Sistem mesti mengekalkan sejarah keahlian.
- Keahlian Mohallah lama ditamatkan mengikut proses perpindahan yang sah.
- Keahlian baharu diwujudkan mengikut proses penempatan yang ditetapkan.
- Tarikh kuat kuasa dan sejarah perpindahan mesti dikekalkan.
- Rekod aktiviti terdahulu kekal terikat kepada organisasi tempat aktiviti itu berlaku.

Perubahan penempatan tidak boleh memadam atau memindahkan rekod sejarah operasi ke organisasi baharu.

### 3.2 Residential Address Relationship

Alamat kediaman dan keahlian Mohallah ialah rekod yang berbeza.

Prinsip:

1. Ahbab boleh mempunyai lebih daripada satu rekod alamat.
2. Hanya satu alamat kediaman boleh menjadi alamat aktif pada satu-satu masa.
3. Ahbab memilih alamat aktif.
4. Alamat aktif boleh digunakan untuk membantu mengenal pasti Mohallah.
5. Sistem tidak boleh menetapkan Mohallah melalui tekaan.
6. Perubahan alamat tidak boleh memadam sejarah keahlian.
7. Perubahan alamat tidak semestinya bermaksud keahlian baharu telah diluluskan.

Perincian pengurusan alamat dirujuk kepada:

`JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`

### 3.3 Pending Mohallah Assignment

Jika sistem tidak dapat mengenal pasti Mohallah dengan yakin:

- Alamat masih boleh diaktifkan, tertakluk kepada validasi.
- Status penempatan boleh menjadi `PENDING MOHALLAH ASSIGNMENT`.
- Admin yang berkaitan dimaklumkan.
- Admin yang mempunyai kuasa boleh menyelesaikan penempatan.
- Tarikh dan pihak yang menyelesaikan penempatan direkodkan.
- Sejarah perubahan mesti dikekalkan.

`PENDING MOHALLAH ASSIGNMENT` ialah status penempatan, bukan status akaun.

Ia tidak boleh mengubah secara automatik:

- Account status.
- Registration status.
- Access level.
- Role.
- Login eligibility.

### 3.4 Mohallah and Halqah

Bagi negara yang menggunakan Halqah:

- Setiap Mohallah hanya boleh berada di bawah satu Halqah aktif pada satu-satu masa.
- Penempatan Mohallah mesti dilakukan oleh pihak yang mempunyai kuasa.
- Penempatan boleh berubah mengikut keputusan organisasi yang sah.
- Sejarah penempatan mesti dikekalkan.
- Sejarah sekurang-kurangnya mengandungi tarikh kuat kuasa, pihak yang membuat perubahan dan sebab perubahan.

Apabila Ahbab berpindah ke Mohallah lain, konteks Halqah mengikuti penempatan Mohallah baharu mengikut konfigurasi negara.

### 3.5 Halqah and Zone

Bagi negara yang menggunakan Zone:

- Halqah boleh ditempatkan di bawah satu Zone.
- Negara yang tidak menggunakan Zone tidak boleh dipaksa menggunakan peringkat tersebut.
- Penempatan Halqah mesti dilakukan oleh Admin yang mempunyai kuasa.
- Perubahan Zone mesti direkodkan.
- Sejarah penempatan mesti dikekalkan.

### 3.6 Zone and Markaz Negeri

Bagi negara yang menggunakan Zone dan Markaz Negeri:

- Zone mesti mempunyai parent yang sah.
- Zone tidak boleh mempunyai parent daripada negara yang tidak dibenarkan.
- Pemindahan Zone memerlukan kuasa yang sah.
- Sejarah perpindahan dan tarikh kuat kuasa mesti dikekalkan.

### 3.7 Markaz Negeri and Markaz Negara

Bagi negara yang menggunakan kedua-dua peringkat:

- Markaz Negeri berada di bawah satu Markaz Negara aktif.
- Markaz Negeri boleh mempunyai Halqah secara langsung jika konfigurasi negara membenarkannya.
- Setiap Markaz Negara mempunyai identiti negara tersendiri.
- Hubungan pentadbiran dengan negara lain tidak menggabungkan identiti atau data negara.

Peraturan hubungan negara naungan diterangkan dalam Seksyen 5.

---

## 4. System Administration and Organizational Governance

### 4.1 Separation of Concepts

Sistem mesti membezakan:

| Concept | Purpose |
|---|---|
| System Role | Menentukan kuasa pentadbiran sistem |
| Organizational Position | Menentukan jawatan kepimpinan dalam organisasi |
| Appointment | Merekodkan pelantikan seseorang kepada tanggungjawab tertentu |
| Delegation | Memberikan kuasa tertentu kepada pihak lain |
| Acting Appointment | Memberikan kuasa memangku bagi tempoh atau keadaan tertentu |
| Organizational Membership | Merekodkan hubungan individu dengan unit organisasi |

Seseorang yang mempunyai system role tidak secara automatik menjadi pemegang jawatan organisasi.

Pemegang jawatan organisasi juga tidak secara automatik mempunyai semua kuasa pentadbiran sistem.

### 4.2 SUPER_ADMIN

`SUPER_ADMIN` mempunyai skop pentadbiran sistem global mengikut UAC.

Tanggungjawab dan kuasa yang dibenarkan termasuk:

- Mengurus konfigurasi sistem global.
- Mengurus baseline organisasi global.
- Mengakses rekod seluruh negara mengikut kawalan keselamatan.
- Mengurus konfigurasi yang dikhaskan kepada kuasa global.
- Mengurus Global Baseline Syukbah.
- Menyelia pentadbiran sistem.
- Melaksanakan tindakan global yang dibenarkan oleh UAC.

Prinsip:

1. Semua tindakan sensitif mesti diaudit.
2. Akses global tidak menghapuskan keperluan authorization.
3. SUPER_ADMIN tidak secara automatik menjadi Amer Negara, Faisalah atau pemegang jawatan organisasi.
4. SUPER_ADMIN tidak boleh menggunakan akses global untuk mengabaikan kawalan keselamatan.
5. Perubahan konfigurasi global mesti mempunyai rekod dan justifikasi yang sesuai.

### 4.3 Country ADMIN

`ADMIN` mempunyai skop pentadbiran mengikut negara yang ditugaskan.

Prinsip:

- Admin hanya mempunyai kuasa dalam negara yang diberikan.
- Admin tidak mempunyai kuasa terhadap negara lain secara automatik.
- Backend mesti mengesahkan skop negara daripada rekod authorization.
- Pelantikan dan penamatan tugas Admin mesti direkodkan.
- Admin tidak boleh mengubah konfigurasi global yang dikhaskan kepada SUPER_ADMIN.
- Admin tidak secara automatik mempunyai semua kuasa kepimpinan organisasi.
- Admin tidak boleh memberikan kuasa kepada dirinya sendiri melalui input client.

Country ADMIN mesti tertakluk kepada country scope yang sah.

### 4.4 Relationship-Based Ahbab Access

Hubungan Ahbab dengan organisasi tidak boleh dianggap sebagai system role.

Contoh:

- Ahbab yang menjadi ahli Mohallah mempunyai hubungan keahlian dengan Mohallah tersebut.
- Hubungan keahlian tidak secara automatik menjadikan Ahbab sebagai Admin.
- Keahlian tidak secara automatik memberikan akses pentadbiran.
- Perubahan keahlian tidak secara automatik mengubah system role.

Akses kepada rekod organisasi mesti ditentukan oleh UAC dan hubungan yang sah.

### 4.5 Admin Scope Enforcement

Semua API dan operasi data mesti menguatkuasakan authorization di backend.

Sekurang-kurangnya:

1. Sahkan identiti pengguna melalui session yang sah.
2. Dapatkan role daripada rekod database.
3. Dapatkan country scope daripada rekod database.
4. Sahkan hubungan pengguna dengan organisasi yang diminta.
5. Sahkan resource-level authorization.
6. Tolak permintaan yang berada di luar skop.
7. Rekodkan tindakan sensitif.

Client-supplied country, role atau organization ID tidak boleh dianggap sebagai bukti authorization.

Rujukan terperinci: `UAC-MATRIX.md`.

---

## 5. Country Administration and Sponsorship

### 5.1 Country as a Separate Entity

Setiap negara kekal sebagai entiti berasingan dalam sistem.

Prinsip:

- Setiap negara mempunyai identiti sendiri.
- Rekod organisasi kekal dikenal pasti mengikut negara.
- Hubungan naungan tidak menggabungkan data negara.
- Pertukaran hubungan naungan tidak memindahkan sejarah operasi secara automatik.
- Akses silang negara memerlukan asas authorization yang jelas.
- Perubahan hubungan naungan mesti direkodkan.

### 5.2 Sponsored Country Relationship

Jika sesebuah negara belum mempunyai Markaz Negara sendiri, negara tersebut boleh mempunyai hubungan naungan dengan Markaz Negara negara lain melalui proses yang diluluskan.

Negara naungan:

- Kekal sebagai entiti negara berasingan.
- Mengekalkan identiti dan rekod organisasinya.
- Boleh mempunyai pentadbiran tempatan mengikut keputusan yang diluluskan.
- Tidak dianggap sebahagian daripada negara penaung dari segi pemilikan data.
- Boleh menukar hubungan naungan melalui proses yang sah.

Istilah rasmi bagi hubungan ini masih belum dimuktamadkan.

### 5.3 Sponsoring Markaz Authority

Kuasa Markaz Negara yang menaungi negara lain mesti ditentukan secara jelas.

Perlu dibezakan antara:

- Penyeliaan.
- Nasihat dan bimbingan.
- Kelulusan tertentu.
- Pentadbiran operasi tempatan.
- Pelantikan Admin tempatan.
- Akses kepada rekod negara naungan.

Kuasa penyeliaan tidak secara automatik memberikan semua kuasa operasi tempatan.

### 5.4 Change of Sponsorship Relationship

Perubahan hubungan naungan mesti mengenal pasti:

- Negara yang terlibat.
- Hubungan asal.
- Hubungan baharu.
- Pihak yang mencadangkan.
- Pihak yang meluluskan.
- Tarikh kuat kuasa.
- Sebab perubahan.
- Kesan terhadap pentadbiran dan appointment sedia ada.

Perubahan hubungan naungan tidak boleh secara automatik:

- Menggabungkan rekod negara.
- Memindahkan sejarah operasi.
- Memindahkan semua role.
- Mengaktifkan atau menamatkan appointment.
- Mengubah country identity.

### 5.5 Open Sponsorship Decisions

Perkara berikut masih memerlukan keputusan:

- Istilah rasmi hubungan negara naungan.
- Kuasa penyeliaan Markaz Negara penaung.
- Kuasa pentadbiran tempatan.
- Mekanisme pertukaran hubungan naungan.
- Kelulusan yang diperlukan.
- Had akses silang negara.

---

## 6. Leadership Structure

### 6.1 General Leadership Principles

Struktur kepimpinan organisasi mesti mengikut konfigurasi dan keputusan rasmi bagi peringkat berkenaan.

Baseline kepimpinan yang dikenal pasti:

- Chief Admin.
- Deputy Chief Admin.

Prinsip:

1. Hanya seorang Chief Admin aktif bagi setiap unit organisasi pada satu-satu masa.
2. Bilangan Deputy Chief Admin tidak dihadkan kepada seorang, tertakluk kepada polisi organisasi.
3. Pelantikan dan penamatan jawatan mesti mempunyai sejarah.
4. Jawatan organisasi tidak boleh disamakan dengan system role.
5. Gelaran jawatan tidak secara automatik memberikan semua kuasa pentadbiran.

### 6.2 Leadership Titles

Gelaran yang telah dikenal pasti:

- Markaz Negeri: Chief Admin dikenali sebagai `Faisalah`.
- Markaz Negara: model kepimpinan akhir masih belum diputuskan.
- Peringkat lain menggunakan struktur kepimpinan yang diluluskan bagi negara berkenaan.

Penggunaan gelaran tidak boleh digunakan untuk membuat andaian tentang kuasa yang belum diluluskan.

### 6.3 Markaz Negara Governance Options

**Status: OPEN DECISION**

Dua pilihan tadbir urus telah dikenal pasti.

**Option A — Amer Negara**

- Amer Negara menjadi pihak yang mempunyai kuasa keputusan akhir.
- Struktur keputusan akhir tidak memerlukan Faisalah berasingan bagi fungsi yang sama.

**Option B — Ahli Syura with Faisalah**

- Beberapa Admin membentuk Ahli Syura.
- Ahli Syura memberikan pandangan, nasihat dan cadangan.
- Salah seorang dilantik sebagai Faisalah.
- Faisalah mempunyai kuasa keputusan akhir.

Kedua-dua pilihan ialah alternatif.

Sistem tidak boleh menganggap kedua-duanya digunakan serentak sebagai model keputusan akhir.

Keputusan rasmi mesti direkodkan sebelum workflow khusus dibangunkan.

Rujukan: `OPEN-DECISIONS-REGISTER.md`, ODR-001.

### 6.4 Separation of Leadership and Administration

Sistem mesti membezakan:

- Chief Admin.
- Deputy Chief Admin.
- Amer.
- Supervisor.
- Admin Markaz.
- Admin Syukbah.
- Admin Takaza.
- Moderator.
- Delegated authority.
- Temporary acting authority.

Pelantikan kepada satu jawatan tidak secara automatik memberikan semua kuasa jawatan lain.

---

## 7. Chief Admin

### 7.1 Responsibilities

Chief Admin bertanggungjawab terhadap penyelarasan organisasi dalam skop yang diluluskan.

Tanggungjawab umum termasuk:

- Menyelaras Admin Markaz.
- Menyelaras hubungan pentadbiran dengan Admin Syukbah.
- Memantau aktiviti dan laporan organisasi.
- Mengagihkan tugas pentadbiran.
- Memastikan keputusan yang diluluskan dilaksanakan.
- Memantau perkembangan organisasi.
- Menyediakan atau menyelaras laporan kepada peringkat lebih tinggi.
- Mengurus tindakan organisasi mengikut kuasa yang diberikan.
- Memberikan persetujuan bagi bantuan silang organisasi jika mempunyai kuasa.
- Memantau pelaksanaan delegation.

Chief Admin tidak secara automatik mempunyai semua kuasa Admin Syukbah atau Admin Takaza.

Kuasa sebenar mesti ditentukan melalui UAC dan keputusan tadbir urus.

### 7.2 Authority Boundaries

Chief Admin:

- Tidak boleh memberikan kuasa di luar bidang kuasanya.
- Tidak boleh mengatasi system authorization.
- Tidak boleh mengubah konfigurasi global tanpa kuasa.
- Tidak boleh menganggap jawatan organisasi sebagai system role.
- Tidak boleh meluluskan tindakan yang dikhaskan kepada pihak lain tanpa delegation yang sah.

---

## 8. Deputy Chief Admin and Acting Authority

### 8.1 Deputy Responsibilities

Deputy Chief Admin:

- Membantu Chief Admin.
- Menjalankan tugas yang diwakilkan.
- Boleh memangku tugas apabila keadaan dan proses yang sah membenarkannya.
- Tidak memperoleh semua kuasa Chief Admin secara automatik.
- Tidak boleh membuat keputusan di luar skop delegation.

### 8.2 Delegation Record

Delegation mesti merekodkan:

- Pihak yang memberikan delegation.
- Pihak yang menerima delegation.
- Organisasi yang terlibat.
- Skop kuasa.
- Tindakan yang dibenarkan.
- Had kuasa.
- Tarikh mula.
- Tarikh tamat jika berkenaan.
- Sebab atau justifikasi.
- Status delegation.

Delegation yang tamat atau dibatalkan tidak boleh terus memberikan kuasa.

### 8.3 Acting Appointment

Pemangkuan mesti mempunyai rekod khusus.

Maklumat yang perlu direkodkan:

- Deputy atau individu yang memangku.
- Jawatan yang dipangku.
- Organisasi yang berkaitan.
- Pihak yang meluluskan pemangkuan.
- Skop kuasa.
- Tempoh pemangkuan.
- Tarikh mula dan tamat.
- Sebab pemangkuan jika diperlukan.
- Status pemangkuan.

Tindakan yang dibuat semasa pemangkuan mesti boleh dikenal pasti sebagai tindakan pemangku.

### 8.4 Open Acting Authority Decisions

Perkara yang masih perlu dimuktamadkan:

- Siapa boleh melantik pemangku.
- Keadaan yang membenarkan pemangkuan.
- Skop kuasa yang boleh dipangku.
- Kuasa yang tidak boleh dipangku.
- Tempoh maksimum.
- Proses penamatan.
- Keperluan kelulusan peringkat lebih tinggi.

Rujukan: `OPEN-DECISIONS-REGISTER.md`, ODR-009.

---

## 9. Proposal and Decision Governance

### 9.1 General Workflow

Proses cadangan dan keputusan mesti mengikut struktur tadbir urus yang telah diluluskan.

Aliran umum:

1. Cadangan dikemukakan oleh pihak yang layak.
2. Cadangan direkodkan.
3. Pihak berkaitan menyemak cadangan.
4. Ahli Syura memberikan pandangan atau nasihat jika struktur tersebut telah diluluskan.
5. Pihak yang mempunyai kuasa keputusan akhir membuat keputusan.
6. Keputusan direkodkan.
7. Pihak berkaitan dimaklumkan.
8. Admin yang diberi kuasa melaksanakan keputusan.
9. Pelaksanaan dan tindakan susulan direkodkan.

Sistem tidak boleh menentukan pemutus akhir berdasarkan andaian apabila model tadbir urus belum diluluskan.

### 9.2 Decision Status

Status keputusan yang dikenal pasti:

- `APPROVED`
- `REJECTED`
- `RETURNED`

Maksud dan transisi status mesti konsisten dalam workflow yang menggunakannya.

### 9.3 Decision Record

Rekod keputusan hendaklah mengandungi:

- Kandungan cadangan.
- Pihak yang mengemukakan cadangan.
- Pihak yang menyemak.
- Pandangan dan nasihat jika berkenaan.
- Keputusan akhir.
- Sebab keputusan.
- Pihak yang membuat keputusan.
- Tarikh dan masa.
- Status keputusan.
- Tindakan susulan.
- Rekod pindaan atau pembatalan jika berlaku.

### 9.4 Final Decision Authority

Kuasa keputusan akhir mesti mengikut struktur yang telah diluluskan.

Bagi model Markaz Negara yang masih OPEN, sistem tidak boleh menganggap salah satu pilihan sebagai model rasmi.

### 9.5 Amendment and Cancellation

Keputusan yang telah disahkan boleh dipinda atau dibatalkan oleh pihak yang mempunyai kuasa.

Sistem mesti:

1. Meminta sebab pindaan atau pembatalan.
2. Mengekalkan keputusan asal.
3. Menyimpan keputusan baharu.
4. Merekodkan pihak yang membuat perubahan.
5. Merekodkan tarikh dan masa.
6. Mengekalkan sejarah keseluruhan keputusan.

Pindaan tidak boleh memadam keputusan asal daripada sejarah.

---

## 10. Administrative Appointments

### 10.1 General Appointment Rules

Pelantikan Admin mesti mengikut:

- Skop organisasi.
- Jenis Admin.
- Kuasa pihak yang melantik.
- Kelayakan calon.
- Persetujuan calon jika diwajibkan.
- Tempoh pelantikan jika berkenaan.
- Rekod keputusan.
- Audit trail.

Jenis Admin yang perlu dibezakan:

- Admin Markaz.
- Admin Syukbah.
- Admin Takaza.

Pelantikan satu jenis Admin tidak secara automatik memberikan kuasa jenis Admin yang lain.

### 10.2 Chief Admin and Deputy Appointment

**Status: OPEN DECISION**

Mekanisme khusus masih belum dimuktamadkan.

Perkara yang perlu diputuskan:

- Pihak yang boleh mencalonkan.
- Pihak yang boleh memilih.
- Pihak yang meluluskan.
- Kelayakan calon.
- Persetujuan calon.
- Tempoh jawatan.
- Penamatan dan penggantian.
- Mekanisme pemangkuan.
- Pengendalian kekosongan jawatan.

Konfigurasi teknikal tidak boleh menggantikan keputusan tadbir urus yang belum diluluskan.

Rujukan: ODR-009.

### 10.3 Admin Syukbah Appointment

Admin Syukbah ialah fungsi pentadbiran yang berasingan daripada Admin Markaz.

Kuasa pelantikan dan penamatan mesti mengikut keputusan tadbir urus dan UAC.

Jangan menganggap Chief Admin mempunyai kuasa mutlak untuk melantik atau menamatkan semua Admin Syukbah tanpa merujuk kepada skop kuasa yang diluluskan.

Perincian dirujuk kepada:

- `JMV2-003-SYUKBAH-MANAGEMENT.md`
- `OPEN-DECISIONS-REGISTER.md`

### 10.4 Admin Takaza Appointment

Admin Takaza ialah peranan khusus untuk pengurusan Takaza.

Kuasa dan tanggungjawabnya ditentukan oleh:

- `JMV2-004-TAKAZA-MANAGEMENT.md`
- `UAC-MATRIX.md`

Pelantikan Admin Takaza tidak menjadikannya Admin Markaz atau Admin Syukbah secara automatik.

### 10.5 Appointment Lifecycle

Setiap appointment perlu mengenal pasti:

- Individu yang dilantik.
- Jawatan atau tanggungjawab.
- Organisasi atau unit berkaitan.
- Skop kuasa.
- Pihak yang melantik.
- Tarikh mula.
- Tarikh tamat jika berkenaan.
- Status.
- Sebab atau justifikasi jika diperlukan.

Appointment yang telah tamat atau dibatalkan tidak boleh terus memberikan kuasa.

---

## 11. Admin Markaz and Admin Syukbah Separation

Admin Markaz dan Admin Syukbah mempunyai tanggungjawab pentadbiran yang berbeza.

### 11.1 Admin Markaz

Admin Markaz bertanggungjawab terhadap urusan pentadbiran organisasi dalam skop yang diberikan.

### 11.2 Admin Syukbah

Admin Syukbah bertanggungjawab terhadap urusan Syukbah masing-masing mengikut spesifikasi Syukbah.

### 11.3 Separation Rules

1. Kedua-dua fungsi tidak boleh dianggap sama.
2. Pelantikan satu fungsi tidak memberikan kuasa fungsi yang lain.
3. Akses ditentukan melalui UAC.
4. Semua tindakan penting direkodkan.
5. Admin Syukbah tidak secara automatik mempunyai kuasa mengubah struktur Markaz.
6. Admin Markaz tidak secara automatik mempunyai semua kuasa operasi dalaman Syukbah.
7. Delegation antara kedua-dua fungsi mesti mempunyai skop yang jelas.

Perincian pengurusan Syukbah dirujuk kepada `JMV2-003-SYUKBAH-MANAGEMENT.md`.

### 11.4 Moderator

Moderator ialah permission khusus untuk ruang perbincangan Syukbah.

Baseline:

- Admin Syukbah menjadi Moderator bagi ruang perbincangan Syukbah sendiri.
- Admin Syukbah boleh melantik atau membatalkan Moderator tambahan mengikut peraturan modul.
- Moderator hanya mempunyai permission perbincangan yang ditetapkan.
- Moderator tidak secara automatik mempunyai kuasa pentadbiran rekod Syukbah.

Moderator tidak boleh dianggap sebagai Admin Syukbah.

Perincian dirujuk kepada JMV2-003 dan UAC Matrix.

---

## 12. Cross-Organization Assistance

Admin daripada organisasi lain boleh membantu organisasi lain melalui proses bantuan silang yang sah.

Bantuan silang bukan pertukaran jawatan atau pelantikan Admin kekal.

### 12.1 Approval Requirements

Baseline bantuan silang memerlukan:

1. Persetujuan Chief Admin organisasi pemberi bantuan.
2. Persetujuan Chief Admin organisasi penerima bantuan.
3. Skop tugasan yang jelas.
4. Tempoh bantuan yang jelas.
5. Akses sistem terhad kepada tugasan yang diluluskan.
6. Akses kepada data sensitif hanya jika diperlukan.
7. Rekod persetujuan dan tindakan.

Jika persetujuan yang diwajibkan tiada, bantuan silang tidak boleh diaktifkan.

### 12.2 Assistance Record

Rekod bantuan silang perlu mengandungi:

- Organisasi pemberi bantuan.
- Organisasi penerima bantuan.
- Negara yang terlibat.
- Admin yang terlibat.
- Tugasan.
- Skop akses.
- Tarikh mula.
- Tarikh tamat.
- Persetujuan kedua-dua Chief Admin.
- Pihak yang memberikan akses.
- Sebab bantuan.
- Sejarah perubahan.
- Sebab penamatan jika berkaitan.

### 12.3 Duration and Termination

- Akses sementara tamat apabila tempoh atau tugasan berakhir.
- Akses boleh ditamatkan lebih awal oleh pihak yang mempunyai kuasa.
- Penamatan mesti direkodkan.
- Sistem mesti memastikan akses sementara tidak kekal selepas tempoh sah.
- Bantuan silang tidak boleh memberikan kuasa melebihi skop yang diluluskan.
- Bantuan silang tidak boleh memintas pengasingan data negara.

### 12.4 Cross-Country Assistance

Bantuan silang antara negara memerlukan kawalan tambahan.

Prinsip:

- Negara pemberi dan penerima kekal berasingan.
- Akses mesti mempunyai justifikasi.
- Skop data yang boleh dicapai mesti dinyatakan.
- Tempoh akses mesti jelas.
- Kelulusan yang diperlukan mesti direkodkan.
- Semua tindakan mesti diaudit.
- Akses tidak boleh digunakan untuk memintas country scope.

---

## 13. Organizational Reporting

Laporan organisasi bergerak secara bottom-up mengikut struktur yang digunakan oleh negara.

Struktur rujukan:

- Ahbab / Individu.
- Mohallah.
- Halqah.
- Zone.
- Markaz Negeri.
- Markaz Negara.

Negara yang menggunakan hierarki berbeza mesti mengikut konfigurasi masing-masing.

### 13.1 Reporting Principles

1. Laporan mesti terikat kepada organisasi yang berkaitan.
2. Rekod sejarah laporan mesti kekal terikat kepada organisasi dan tempoh asal.
3. Perubahan hierarki tidak boleh memindahkan sejarah laporan secara automatik.
4. Hubungan negara naungan tidak menggabungkan laporan negara.
5. Akses laporan mesti mengikut UAC dan skop organisasi.
6. Laporan tidak boleh didedahkan kepada Admin di luar bidang kuasanya tanpa authorization yang sah.

### 13.2 Reporting Details

Perincian berikut perlu diselaraskan dalam spesifikasi laporan yang berkaitan:

- Jenis laporan.
- Kekerapan laporan.
- Pengesahan laporan.
- Tempoh edit.
- Penutupan laporan.
- Pembetulan laporan.
- Ranking.
- Statistik.
- Pelaporan antara peringkat.

Perkara yang belum diputuskan tidak boleh dianggap sebagai workflow yang telah diluluskan.

---

## 14. Audit and Organizational History

Sistem mesti merekodkan tindakan tadbir urus yang penting.

### 14.1 Auditable Events

Sekurang-kurangnya:

- Penciptaan unit organisasi.
- Perubahan struktur organisasi.
- Penamatan unit organisasi.
- Perpindahan organisasi.
- Perubahan hubungan negara naungan.
- Pelantikan dan penamatan jawatan.
- Pemangkuan.
- Delegation.
- Perubahan kuasa.
- Cadangan dan keputusan.
- Pindaan atau pembatalan keputusan.
- Pelantikan Admin.
- Penamatan tugas Admin.
- Bantuan silang.
- Akses sementara.
- Persetujuan Chief Admin.
- Tindakan pentadbiran sensitif.

### 14.2 Audit Record

Rekod audit hendaklah mengandungi, jika berkaitan:

- Actor.
- Jenis tindakan.
- Rekod yang terlibat.
- Organisasi dan negara berkaitan.
- Nilai lama dan baharu.
- Tarikh dan masa.
- Sebab atau justifikasi.
- Keputusan dan status selepas tindakan.
- Skop kuasa yang digunakan.
- Correlation atau request reference.

### 14.3 Audit Integrity

- Rekod audit tidak boleh diubah atau dipadam melalui operasi biasa.
- Tindakan sensitif mesti mempunyai audit trail.
- Audit mesti membezakan tindakan pengguna, Admin dan sistem.
- Permohonan belum diluluskan tidak boleh direkodkan sebagai keputusan yang telah diluluskan.
- Sejarah pelantikan dan keputusan mesti kekal boleh dirujuk.
- Akses kepada Audit Log mesti mengikut UAC.

Seni bina audit terperinci dirujuk kepada `AUDIT-NOTIFICATION-SPEC.md`.

---

## 15. Open Governance Decisions

Perkara berikut mesti kekal terbuka sehingga keputusan rasmi direkodkan.

| Reference | Subject | Status |
|---|---|---|
| ODR-001 | Model tadbir urus Markaz Negara | OPEN |
| ODR-002 | Hierarki organisasi mengikut negara | OPEN |
| ODR-003 | Kuasa pelantikan Admin Syukbah | OPEN |
| ODR-009 | Pelantikan dan pemangkuan Chief Admin / Deputy | OPEN |
| ODR-011 | Kelayakan atau proses berkaitan Admin Syukbah | OPEN |
| ODR-012 | Delegation dan kuasa berkaitan Admin Syukbah | OPEN |
| Governance | Kuasa penyeliaan negara naungan | OPEN |
| Governance | Istilah rasmi hubungan negara naungan | OPEN |
| Governance | Skop kuasa setiap jawatan | NEEDS FURTHER DEFINITION |
| Governance | Proses bantuan silang antara negara | NEEDS FURTHER DEFINITION |
| Reporting | Aliran laporan dan pengesahan | NEEDS FURTHER DEFINITION |

Status dalam jadual ini mesti diselaraskan dengan `OPEN-DECISIONS-REGISTER.md`.

Dokumen ini tidak boleh menutup atau mengubah keputusan terbuka secara unilateral.

---

## 16. Functional Acceptance Criteria

### 16.1 Organization Structure

- [ ] Sistem menyokong konfigurasi hierarki mengikut negara.
- [ ] Sistem tidak memaksa semua negara menggunakan hierarki yang sama.
- [ ] Setiap unit organisasi mempunyai country identity yang sah.
- [ ] `country_id` menggunakan `country_code` mengikut baseline V2.
- [ ] Hubungan parent-child disahkan oleh backend.
- [ ] Circular hierarchy ditolak.
- [ ] Perubahan struktur mengekalkan sejarah.
- [ ] Perubahan struktur tidak memindahkan sejarah operasi secara automatik.

### 16.2 Membership and Placement

- [ ] Ahbab mempunyai satu Mohallah aktif pada satu-satu masa.
- [ ] Sejarah perpindahan Mohallah dikekalkan.
- [ ] Alamat dan keahlian organisasi ialah rekod berasingan.
- [ ] Mohallah tidak ditentukan melalui tekaan.
- [ ] Pending Mohallah Assignment tidak mengubah account status.
- [ ] Perubahan penempatan mengikuti konfigurasi negara.

### 16.3 Country Administration

- [ ] SUPER_ADMIN mempunyai skop global mengikut UAC.
- [ ] Country ADMIN hanya mempunyai skop negara yang ditugaskan.
- [ ] Backend tidak mempercayai country atau role yang dihantar oleh client.
- [ ] Hubungan negara naungan tidak menggabungkan data.
- [ ] Akses silang negara memerlukan authorization.
- [ ] Perubahan hubungan naungan direkodkan.

### 16.4 Leadership and Appointment

- [ ] System role dan jawatan organisasi dibezakan.
- [ ] Appointment mempunyai skop dan status.
- [ ] Appointment tamat tidak terus memberikan kuasa.
- [ ] Delegation mempunyai skop dan tempoh.
- [ ] Acting appointment mempunyai rekod khusus.
- [ ] Deputy tidak memperoleh semua kuasa Chief Admin secara automatik.
- [ ] Pelantikan Admin mengikut keputusan dan authorization yang sah.

### 16.5 Governance and Decisions

- [ ] Cadangan dan keputusan mempunyai rekod.
- [ ] Pihak yang membuat keputusan dikenal pasti.
- [ ] Kuasa keputusan akhir mengikut struktur yang diluluskan.
- [ ] Keputusan asal dikekalkan apabila dipinda.
- [ ] Pindaan dan pembatalan mempunyai sebab serta audit.
- [ ] Sistem tidak menganggap keputusan terbuka sebagai telah diluluskan.

### 16.6 Cross-Organization Assistance

- [ ] Bantuan silang mempunyai persetujuan yang diwajibkan.
- [ ] Skop tugasan direkodkan.
- [ ] Tempoh bantuan direkodkan.
- [ ] Akses terhad kepada skop yang diluluskan.
- [ ] Akses sementara tamat apabila tempoh atau tugasan berakhir.
- [ ] Bantuan silang tidak memintas country scope.
- [ ] Semua tindakan direkodkan.

### 16.7 Audit and Data Integrity

- [ ] Perubahan struktur dan appointment diaudit.
- [ ] Keputusan tadbir urus diaudit.
- [ ] Actor, action dan timestamp direkodkan.
- [ ] Audit membezakan permohonan dan keputusan.
- [ ] Sejarah organisasi tidak dipadam melalui operasi biasa.
- [ ] Unauthorized actions ditolak.
- [ ] Kegagalan database tidak dipaparkan sebagai data kosong.
- [ ] Akses laporan mengikut UAC dan skop organisasi.

---

## 17. Implementation Status

Status pelaksanaan mesti disahkan berdasarkan kod, database, API, ujian dan bukti operasi sebenar.

| Component | Status |
|---|---|
| Organization hierarchy foundation | NEEDS VERIFICATION |
| Country-specific hierarchy configuration | NEEDS VERIFICATION |
| Country identity enforcement | NEEDS VERIFICATION |
| Parent-child validation | NEEDS VERIFICATION |
| Ahbab-Mohallah relationship | NEEDS VERIFICATION |
| Mohallah placement history | NEEDS VERIFICATION |
| Pending Mohallah Assignment | NEEDS VERIFICATION |
| Country ADMIN scope enforcement | NEEDS VERIFICATION |
| SUPER_ADMIN global scope | NEEDS VERIFICATION |
| Sponsorship relationship | NEEDS VERIFICATION |
| Leadership appointment | NEEDS VERIFICATION |
| Deputy delegation | NEEDS VERIFICATION |
| Acting appointment | NEEDS VERIFICATION |
| Governance decision workflow | NEEDS VERIFICATION |
| Cross-organization assistance | NEEDS VERIFICATION |
| Organizational reporting scope | NEEDS VERIFICATION |
| Governance audit events | NEEDS VERIFICATION |

Dokumentasi ini bukan bukti bahawa fungsi telah dilaksanakan.

Status teknikal hendaklah diselaraskan dengan:

`PROJECT-IMPLEMENTATION-STATUS.md`

Tiada fungsi boleh ditandakan `IMPLEMENTED` tanpa bukti kod dan ujian yang berkaitan.

---

## 18. Related Documents

Dokumen ini mesti diselaraskan dengan:

1. `MASTER-DECISION-REGISTER.md`
2. `OPEN-DECISIONS-REGISTER.md`
3. `UAC-MATRIX.md`
4. `AUTH.md`
5. `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
6. `JMV2-003-SYUKBAH-MANAGEMENT.md`
7. `JMV2-004-TAKAZA-MANAGEMENT.md`
8. `REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`
9. `AUDIT-NOTIFICATION-SPEC.md`
10. `PROJECT-IMPLEMENTATION-STATUS.md`
11. QA documents under `qa/`

### 18.1 Document Responsibilities

| Document | Responsibility |
|---|---|
| Master Decision Register | Approved decisions |
| Open Decisions Register | Unresolved decisions |
| UAC Matrix | Roles, permissions and authorization scope |
| AUTH | Authentication and identity verification |
| JMV2-001 | Ahbab profile and identity maintenance |
| JMV2-003 | Syukbah operations |
| JMV2-004 | Takaza operations |
| Lifecycle Spec | Registration and account lifecycle |
| Audit-Notification Spec | Audit and notification architecture |
| Implementation Status | Verified implementation position |

Jika terdapat percanggahan:

1. Keputusan yang diluluskan dalam Master Decision Register menjadi rujukan.
2. Open Decisions Register menjadi rujukan perkara belum diputuskan.
3. UAC Matrix menentukan authorization dan skop akses.
4. Dokumen ini menentukan baseline struktur dan tadbir urus.
5. Dokumen modul berkaitan menentukan workflow operasi khusus.
6. Perkara yang masih OPEN atau PENDING mesti mengekalkan status tersebut.

---

## 19. Working Rules

1. Jangan menganggap semua negara menggunakan hierarki organisasi yang sama.
2. Jangan mencampurkan identiti negara melalui hubungan naungan.
3. Jangan memindahkan sejarah operasi apabila struktur berubah.
4. Jangan mencampurkan system role dengan jawatan organisasi.
5. Jangan mencampurkan Country ADMIN dengan Chief Admin.
6. Jangan mencampurkan Admin Markaz, Admin Syukbah dan Admin Takaza.
7. Jangan menganggap Deputy mempunyai semua kuasa Chief Admin secara automatik.
8. Jangan mengaktifkan delegation tanpa skop dan tempoh yang sah.
9. Jangan membenarkan akses silang organisasi tanpa authorization dan persetujuan yang diwajibkan.
10. Jangan menggunakan frontend sebagai satu-satunya kawalan authorization.
11. Jangan menerima role, country atau organization scope daripada client sebagai bukti kuasa.
12. Jangan menganggap hubungan Ahbab dengan organisasi sebagai system role.
13. Jangan menganggap perubahan alamat secara automatik meluluskan keahlian baharu.
14. Jangan menetapkan Mohallah melalui tekaan.
15. Jangan menganggap negara naungan kehilangan identiti negara sendiri.
16. Jangan menganggap gelaran jawatan memberikan kuasa yang belum diluluskan.
17. Jangan membangunkan workflow keputusan akhir berdasarkan model tadbir urus yang masih OPEN.
18. Jangan membina semula jadual database yang telah wujud tanpa audit schema.
19. Jangan menyatakan fungsi sebagai IMPLEMENTED tanpa bukti kod dan ujian.
20. Semua perubahan penting mesti mempunyai sejarah dan audit trail.
21. V1 mesti kekal tidak terjejas oleh perubahan V2.
22. Semua perkara yang belum diputuskan mesti kekal OPEN, PENDING atau PROVISIONAL mengikut status sebenar.

---

## Document Control

**Document ID:** JMV2-002  
**Version:** 1.3  
**Status:** Requirements Baseline — For Review  
**Repository Path:** `v2/docs/JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md`

**Implementation Notice:**

This document does not authorize code changes, database migrations, production deployment or automatic modification of existing organizational records.

**End of Document**
