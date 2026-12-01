# JuhudManager V2 — Authentication & User Registration Specification

| Metadata | Details |
| :--- | :--- |
| **Document ID** | `JMV2-AUTH-001` |
| **Version** | `1.4` — *Registration Policy Consolidation* |
| **Status** | `APPROVED POLICY BASELINE` — *Implementation Pending Verification* |
| **Last Updated** | 1 December 2026 |
| **Repository Path** | [`v2/docs/AUTH.md`](./AUTH.md) |

> [!IMPORTANT]
> **Baseline Status:** This document represents the approved policy baseline (`v1.4`). Implementation details are currently pending verification against QA acceptance criteria.

---

---

## 1. Purpose

Dokumen ini menetapkan polisi dan keperluan bagi:

- User registration;
- Authentication;
- Identity verification;
- Login;
- Password and credential management;
- OTP;
- Registration lifecycle;
- Admin-assisted registration;
- Account recovery;
- Session management;
- Identity conflict;
- Account status and access eligibility.

Authentication bertanggungjawab mengesahkan identiti pengguna dan mengurus sesi.

Authorization menentukan tindakan yang boleh dilakukan berdasarkan role, account status, access level, skop organisasi dan hubungan pengguna dengan rekod.

Authentication dan authorization mesti dilaksanakan secara berasingan.

Dokumen ini menetapkan dua kaedah pendaftaran utama:

- Method A — Registration with Email;
- Method B — Registration without Verified Email.

Kedua-dua kaedah mesti menyokong prinsip satu individu satu User ID.

---

## 2. Core Principles

1. Seorang individu mempunyai satu `user_id` utama.
2. Seseorang boleh mempunyai lebih daripada satu identiti login yang sah.
3. Identiti yang sama tidak boleh menghasilkan akaun kedua.
4. Pertindihan identiti mesti melalui proses semakan.
5. Authentication dan Ahbab Profile ialah komponen berasingan.
6. Registration status, account status, role dan access level ialah konsep berasingan.
7. Pengesahan identiti tidak memberikan role atau kelayakan penyertaan secara automatik.
8. Kelulusan pendaftaran tidak memberikan Super Admin atau Country Admin secara automatik.
9. Pengguna yang belum mendapat kelulusan penuh tidak menerima akses operasi secara automatik.
10. Pengguna yang memenuhi syarat boleh diberikan akses LIMITED.
11. LIMITED bukan role.
12. Backend/API mesti menguatkuasakan authorization.
13. Admin tidak boleh mengetahui password tetap pengguna.
14. Password recovery dan account reactivation ialah proses berasingan.
15. Registration expiry tidak bermaksud semua identity claims dilepaskan secara automatik.
16. Semua tindakan sensitif mesti mempunyai audit trail.
17. Data identiti dan credential mesti dilindungi.
18. Tiada cleanup boleh memadam sejarah audit atau identiti tanpa workflow yang dibenarkan.
19. Email dan telefon bukan syarat universal untuk memiliki akaun JuhudManager.
20. Pengguna Method B mesti boleh terus menggunakan akaun tanpa email atau nombor telefon.

---

## 3. User Account and Identity

### 3.1 User Account

Setiap individu mempunyai satu rekod akaun utama dengan `user_id` unik.

Rekod akaun menjadi rujukan kepada:

- Identiti login;
- Credential;
- Session;
- Ahbab Profile;
- Role;
- Hubungan organisasi;
- Jemaah Membership;
- Takaza Participation;
- Sejarah dan audit.

Pendaftaran berulang, retry atau kegagalan rangkaian tidak boleh menghasilkan akaun kedua.

### 3.2 Identity Types

Jenis identiti yang perlu disokong:

- `NATIONAL_ID`
- `EMAIL`
- `WHATSAPP`
- `PASSPORT`

Kewujudan rekod identiti tidak bermaksud identiti tersebut telah disahkan.

Setiap jenis identiti mempunyai proses pengesahan tersendiri.

### 3.3 Identity Uniqueness

Peraturan:

- National ID dikenal pasti mengikut jenis identiti dan negara pengeluar.
- Passport dikenal pasti mengikut jenis identiti dan negara pengeluar.
- Email dikenal pasti secara global selepas normalisasi.
- WhatsApp dikenal pasti secara global menggunakan format E.164.
- Satu identity claim tidak boleh diikat kepada dua akaun aktif secara senyap.

Sistem mesti menghalang penggunaan identiti yang telah terikat kepada akaun lain untuk mewujudkan akaun baharu.

### 3.4 Identity Conflict

Jika berlaku pertindihan identiti:

1. Tandakan kes sebagai identity conflict.
2. Elakkan pengikatan identiti yang dipertikaikan kepada akaun baharu.
3. Jangan menganggap pendaftar terawal sebagai pemilik sah secara automatik.
4. Jangan membatalkan atau memindahkan identiti sedia ada tanpa proses yang dibenarkan.
5. Rujuk kes kepada Admin yang mempunyai kuasa dan skop berkaitan.
6. Admin membuat semakan berdasarkan bukti yang sesuai.
7. Keputusan, sebab, pelaksana dan masa tindakan direkodkan.
8. Maklumat akaun individu lain tidak boleh didedahkan kepada pemohon.

Respons sistem tidak boleh mendedahkan sama ada sesuatu National ID, email atau nombor telefon dimiliki oleh individu lain secara tidak diperlukan.

### 3.5 Identity Status

Status identiti perlu membezakan keadaan seperti:

- `UNVERIFIED`
- `PENDING`
- `VERIFIED`
- `REVOKED`

Nama dan peralihan status sebenar mesti mengikuti schema dan lifecycle yang dilaksanakan.

Prinsip:

- UNVERIFIED tidak dianggap telah disahkan.
- PENDING masih menunggu pengesahan atau keputusan.
- VERIFIED hanya diberikan selepas proses pengesahan yang sah.
- REVOKED tidak boleh digunakan untuk login atau pengesahan baharu.
- Perubahan status mesti mengekalkan sejarah dan audit.

### 3.6 Identity Reservation

Identity reservation mengelakkan pendaftaran bertindih semasa proses pendaftaran belum selesai.

Prinsip:

1. Reservation mempunyai tujuan dan tempoh sah yang jelas.
2. Reservation tidak membuktikan pemilikan sah identiti.
3. Reservation yang tamat tempoh tidak semestinya melepaskan semua identity claims.
4. Email reservation dan National ID/WhatsApp claims diuruskan mengikut polisi masing-masing.
5. Pelepasan identity claim yang dipertikaikan memerlukan workflow yang dibenarkan.
6. Semua pelepasan mempunyai sebab, actor dan audit trail.
7. Registration expiry tidak menyebabkan sejarah identiti dipadam.

---

## 4. Registration Policy

JuhudManager V2 mesti menyokong dua kaedah pendaftaran.

### 4.1 Method A — Registration with Email

Method A digunakan oleh individu yang mempunyai email yang boleh diakses dan disahkan.

Email ialah identiti awal untuk memulakan pendaftaran.

Keperluan:

1. Pengguna boleh memulakan pendaftaran menggunakan email.
2. Email mesti disahkan melalui OTP.
3. National ID tidak diwajibkan pada peringkat awal pendaftaran.
4. WhatsApp tidak diwajibkan pada peringkat awal pendaftaran.
5. National ID boleh ditambah kemudian melalui workflow pengesahan identiti.
6. WhatsApp boleh ditambah kemudian melalui workflow pengesahan nombor.
7. Pengesahan email tidak secara automatik mengesahkan National ID atau WhatsApp.
8. Pengesahan email tidak memberikan role Admin atau Super Admin.
9. Satu email yang telah terikat kepada akaun lain tidak boleh digunakan untuk menghasilkan akaun kedua.
10. Pengguna boleh menyambung registration draft yang masih sah.

Method A tidak boleh mewajibkan pengguna mempunyai nombor telefon atau WhatsApp.


### 4.1A Bantuan Penyelesaian Pendaftaran Method A

**Status: POLICY CONFIRMED — TECHNICAL IMPLEMENTATION REQUIRES REVIEW**

Bantuan Penyelesaian Pendaftaran Method A ialah proses pentadbiran khusus untuk pemohon Method A atau LEGACY yang tidak dapat menyelesaikan pengesahan email asal.

Proses ini bukan Password Reset dan bukan Admin-Assisted Account Recovery di bawah ODR-016.

#### Kelayakan

Proses ini hanya terpakai apabila:

- Registration method ialah `METHOD_A` atau `LEGACY`.
- Registration status ialah `AWAITING_EMAIL_VERIFICATION`.
- Account status ialah `DISABLED`.
- Tiada active password credential.
- Admin mempunyai authorization dan skop yang berkenaan.

Method B, `PENDING_REVIEW`, `ACTIVE` dan `SUSPENDED` tidak termasuk dalam proses ini.

#### Penilaian dan Pengesahan

Admin mesti memilih satu laluan penilaian:

- `CORRECTION_REQUIRED`
- `NO_CORRECTION_REQUIRED`

Pembetulan identiti dan pengesahan pemilikan oleh pemohon ialah dua tindakan berasingan.

Identiti yang dibetulkan kekal `UNVERIFIED` sehingga melalui proses pengesahan identiti yang berkenaan.

Kaedah, alasan dan keputusan pengesahan mesti direkodkan.

#### Kelulusan dan Tempoh Menunggu

Single Admin Approval dibenarkan bagi fasa semasa.

Tempoh menunggu maklumat pemohon ialah 14 hari secara lalai dan mesti boleh dikonfigurasi.

Admin yang diberi kuasa boleh melanjutkan tempoh tersebut dengan alasan yang direkodkan ketika kes masih menunggu maklumat.

Peringatan hendaklah dihantar sebelum tamat tempoh. Kes yang tidak menerima maklumat sehingga tamat tempoh boleh menjadi `EXPIRED` tanpa memadam pendaftaran asal.

#### Pengesahan Email Gantian

Selepas kelulusan bantuan, pemohon boleh meneruskan proses pengesahan email gantian.

Email baharu hanya menjadi `VERIFIED` selepas OTP yang sah berjaya disahkan.

Tujuan token yang dicadangkan ialah `METHOD_A_EMAIL_CHANGE`, tertakluk kepada semakan dan reka bentuk teknikal.

Kelulusan bantuan sahaja tidak boleh:

- Mengesahkan email baharu.
- Mengesahkan National ID atau WhatsApp.
- Mengaktifkan atau mengaktifkan semula akaun.
- Menetapkan atau menggantikan password.
- Memberikan role atau access level.

#### Pengasingan Status dan Proses

Status kes bantuan mesti diurus secara berasingan daripada registration status dan account status.

Semua perubahan, tindakan Admin, keputusan dan pengesahan mesti direkodkan dalam audit.

ODR-016 kekal berasingan dan OPEN.

Urutan pengaktifan akaun Method A selepas pengesahan email masih tertakluk kepada ODR-017. Proses bantuan ini tidak menyelesaikan ODR-017.


### 4.2 Method B — Password and Account Activation

1. Pengguna tidak perlu menetapkan password kekal semasa menghantar permohonan awal.
2. Permohonan mesti melalui identity verification dan registration approval.
3. Selepas permohonan diluluskan, sistem mewujudkan akaun pengguna.
4. Sistem menyediakan one-time activation code melalui kaedah serahan yang diluluskan.
5. Pengguna menggunakan activation code untuk memulakan proses pengaktifan akaun.
6. Pengguna menetapkan password sendiri melalui proses yang selamat.
7. Admin tidak boleh melihat atau menetapkan password kekal pengguna.
8. Selepas pengaktifan berjaya, akaun bermula dengan:
   - Account Status: `ACTIVE`
   - Access Level: `LIMITED`
9. Role dan akses operasi ditentukan melalui proses semakan serta assignment berasingan oleh Admin yang mempunyai kuasa.
10. Pengaktifan akaun tidak memberikan akses operasi penuh secara automatik.

Butiran keselamatan, expiry, penggunaan semula dan pengeluaran semula activation code mesti mengikuti keputusan dan spesifikasi khusus yang diluluskan.


### 4.3 Method A and Method B Selection

Sistem mesti menyediakan pilihan yang mudah difahami.

Pemilihan kaedah tidak boleh menyebabkan pengguna kehilangan registration draft sedia ada.

Sistem mesti mengelakkan:

- Duplicate registration;
- Duplicate User ID;
- Duplicate National ID claim;
- Duplicate email claim;
- Duplicate WhatsApp claim;
- Identity claim yang bercanggah.

Jika pengguna tersalah memilih kaedah, sistem perlu menyediakan proses pembetulan atau bantuan yang tidak menghasilkan akaun kedua.

### 4.4 Common Registration Requirements

Kedua-dua kaedah mesti:

1. Menyemak pendaftaran sedia ada sebelum mencipta rekod baharu.
2. Mengelakkan penciptaan akaun pendua.
3. Menyemak identity conflict.
4. Menyimpan registration status secara berasingan daripada account status.
5. Menyimpan access level secara berasingan daripada role.
6. Memaparkan kemajuan pendaftaran.
7. Menyediakan registration recovery apabila layak.
8. Menyimpan audit trail.
9. Menguatkuasakan rate limiting.
10. Melindungi data identiti.
11. Menghalang akses operasi sebelum kelulusan yang diperlukan.

---

## 5. Method B — Identity Verification

### 5.1 Approved Verification Methods

Method B menyokong dua kaedah pengesahan:

**A. Face-to-Face Verification**

Pengguna hadir kepada Country Admin atau pegawai pendaftaran yang dilantik secara rasmi.

Proses:

1. Pengguna menunjukkan dokumen pengenalan rasmi yang asal.
2. Pegawai menyemak identiti dan negara pengeluar.
3. Pegawai membandingkan maklumat permohonan dengan dokumen.
4. Pegawai merekodkan kaedah dan keputusan semakan.
5. Jika perlu, kes dirujuk kepada Country Admin.
6. Keputusan pengesahan direkodkan dalam Audit Trail.

**B. Remote Verification**

Pengesahan jarak jauh boleh menggunakan:

- Video langsung; atau
- Penghantaran video dan bukti identiti untuk semakan.

Semua kaedah tertakluk kepada semakan Admin yang diberi kuasa.

Remote verification requirements:

1. Pengguna menunjukkan dokumen pengenalan yang sah.
2. Pegawai membuat semakan identiti secara manual.
3. Video atau bukti yang dihantar tidak boleh menghasilkan kelulusan automatik.
4. Bukti yang tidak mencukupi mesti menyebabkan permohonan ditangguhkan atau memerlukan pengesahan tambahan.
5. Keputusan mesti direkodkan.
6. Kaedah pengesahan mesti direkodkan.
7. Pegawai yang menyemak mesti dikenal pasti.
8. Tiada automated facial recognition dijadikan bukti tunggal pengesahan.
9. Rakaman video tidak disimpan secara automatik tanpa dasar penyimpanan yang diluluskan.


Additional Video Evidence Governance:

1. Keperluan video ditentukan oleh pegawai pengesahan berdasarkan keadaan kes.
2. Penggunaan video tertakluk kepada kelulusan Admin yang mempunyai kuasa.
3. Pegawai mesti merekodkan sebab video diperlukan.
4. Pemohon mesti dimaklumkan tentang tujuan penggunaan video.
5. Video langsung dan video yang dihantar boleh digunakan.
6. Video tidak wajib bagi semua permohonan Method B.
7. Jika pemohon tidak dapat menyediakan video, Admin boleh mempertimbangkan kaedah pengesahan alternatif.
8. Video tidak boleh menghasilkan approval secara automatik.
9. Keputusan akhir tetap tertakluk kepada semakan manusia dan kuasa kelulusan yang sah.
10. Pengumpulan, penyimpanan, akses dan pemadaman video mesti mengikut polisi perlindungan data dan retention yang diluluskan.


### 5.2 Authorized Verification Officers

Pihak yang dibenarkan mengendalikan pengesahan Method B:

- Country Admin; atau
- Pegawai pendaftaran yang dilantik secara rasmi.

Pelantikan pegawai mesti menentukan:

- Identiti pegawai;
- Negara atau skop organisasi;
- Kuasa yang diberikan;
- Tempoh pelantikan;
- Pihak yang melantik;
- Tarikh mula dan tamat;
- Status pelantikan.

Pegawai yang dilantik hanya menerima kuasa yang dinyatakan dalam pelantikan.

Pelantikan sebagai Registration Officer tidak secara automatik memberikan semua kuasa Country Admin.

Jika pegawai diberi kuasa meluluskan permohonan, kuasa kelulusan tersebut mesti dinyatakan secara jelas.

Pegawai tidak boleh meluluskan pendaftaran dirinya sendiri.

### 5.3 Verification and Approval Separation

Pengesahan identiti dan kelulusan pendaftaran ialah dua keputusan berasingan.

Identity verification menentukan sama ada identiti pemohon telah disahkan.

Registration approval menentukan sama ada permohonan boleh diluluskan mengikut polisi dan kuasa yang diberikan.

Sistem mesti merekodkan kedua-dua keputusan secara berasingan.

Jika pengesahan identiti gagal:

- Permohonan tidak boleh diluluskan;
- Pengguna dimaklumkan tentang tindakan seterusnya;
- Sebab kegagalan direkodkan;
- Pengguna boleh melalui proses semakan semula jika dibenarkan.


### 5.4 Method B — Account Activation and Password Establishment

**Status: APPROVED POLICY — SECURITY DETAILS PENDING**

Method B menggunakan proses pengaktifan akaun selepas identity verification dan registration approval.

Urutan wajib:

1. Pemohon melengkapkan proses identity verification.
2. Verifier merekodkan keputusan pengesahan.
3. Admin yang mempunyai kuasa membuat registration approval.
4. Selepas kelulusan, sistem mewujudkan akaun pengguna.
5. Sistem mengeluarkan one-time activation code.
6. Activation code diserahkan melalui kaedah yang diluluskan.
7. Pengguna menggunakan code tersebut untuk membuktikan kelayakan pengaktifan.
8. Pengguna menetapkan password sendiri secara peribadi.
9. Sistem menyimpan password hash.
10. Sistem mengaktifkan akaun sebagai `ACTIVE + LIMITED`.
11. Role dan access assignment diproses secara berasingan.

Admin tidak boleh:

- Menetapkan password kekal pengguna;
- Melihat password yang ditaip pengguna;
- Menyimpan password plaintext;
- Menghantar password pengguna melalui mesej;
- Menggunakan credential Admin untuk mengaktifkan akaun pengguna.

Jika pengesahan dilakukan secara bersemuka, pengguna mesti menetapkan password tanpa Admin melihat input tersebut.

Jika pengesahan dilakukan secara jarak jauh, sistem mesti menyediakan proses susulan yang selamat untuk menyerahkan activation code dan membolehkan pengguna menetapkan password.

Penghantaran gambar, video atau dokumen tidak boleh mengaktifkan akaun secara automatik.

Activation code bukan password dan bukan bukti kelulusan pendaftaran dengan sendirinya.

Keselamatan activation code, termasuk expiry, percubaan maksimum, penggunaan sekali sahaja, revocation dan reissue, mesti diselaraskan dengan `OPEN_DECISIONS_REGISTER.md`.


### 5.5 Method B Notifications

Pengguna Method B boleh menggunakan sistem tanpa email dan nombor telefon.

Notifikasi dan status permohonan mesti boleh diperiksa melalui portal selepas pengguna mempunyai credential yang sah.

Sebelum credential tersedia, sistem perlu menyediakan nombor rujukan permohonan dan proses susulan yang sesuai.

Sistem tidak boleh menganggap email atau SMS sebagai satu-satunya saluran untuk menyampaikan keputusan Method B.

---


## 6. Registration Status

Registration status, account status, access level dan role ialah konsep berasingan.

Status pendaftaran yang digunakan dalam polisi termasuk:

- `AWAITING_EMAIL_VERIFICATION`
- `UNDER_REVIEW`
- `APPROVED`
- `REJECTED`
- `EXPIRED`
- `CANCELLED`

Nama status akhir mesti disahkan terhadap database schema, backend dan migration sebelum sebarang perubahan teknikal dibuat.

Peraturan:

- `AWAITING_EMAIL_VERIFICATION` bermaksud email Method A masih menunggu pengesahan.
- `UNDER_REVIEW` bermaksud permohonan sedang menunggu semakan atau keputusan yang diperlukan.
- `APPROVED` bermaksud proses kelulusan pendaftaran telah selesai.
- `REJECTED` bermaksud permohonan tidak diluluskan.
- `EXPIRED` bermaksud tempoh pendaftaran telah tamat.
- `CANCELLED` bermaksud pendaftaran dibatalkan melalui proses yang dibenarkan.

Bagi Method B:

1. Identity verification mesti selesai sebelum registration approval.
2. Registration approval mesti selesai sebelum akaun diwujudkan.
3. Selepas akaun diwujudkan, pengguna melengkapkan activation code dan password establishment.
4. Selepas pengaktifan berjaya, akaun bermula sebagai `ACTIVE + LIMITED`.
5. Role dan access assignment berlaku secara berasingan.

Method A activation sequence kekal tertakluk kepada ODR-017.

Registration status tidak boleh disamakan dengan `ACTIVE`, `DISABLED` atau `SUSPENDED`.

Perubahan status mesti direkodkan dalam audit trail.

---


## 7. Access Before and After Registration Approval

LIMITED bukan role. Ia ialah access level yang menghadkan fungsi pengguna.

Bagi Method B:

- Selepas identity verification dan registration approval selesai, akaun diwujudkan.
- Pengguna menyelesaikan activation code dan menetapkan password sendiri.
- Selepas pengaktifan berjaya, akaun bermula sebagai `ACTIVE + LIMITED`.
- Admin kemudiannya membuat role dan access assignment mengikut authorization dan skop organisasi.

`ACTIVE + LIMITED` tidak bermaksud pengguna telah mendapat FULL access.

Bagi pengguna yang mempunyai registration status `UNDER_REVIEW` dan access level `LIMITED`, pengguna yang layak boleh mengemas kini empat medan profil berikut sementara menunggu semakan:

- Date of Birth;
- Gender;
- Marital Status;
- Employment Status.

Pengguna LIMITED tidak boleh mengakses modul operasi, fungsi pentadbiran atau data pengguna lain.

Backend/API mesti menguatkuasakan sekatan yang sama seperti frontend.

Akaun `DISABLED` atau `SUSPENDED` tidak boleh login melalui LIMITED.

Method A activation sequence mesti mengikuti keputusan ODR-017 dan tidak boleh dianggap sama dengan Method B tanpa kelulusan.

---

## 8. Registration Lifecycle and Resume

Sistem mesti mengenal pasti pendaftaran belum selesai sebelum mewujudkan pendaftaran baharu bagi identiti atau transaksi yang sama.

Keperluan:

1. Semak pendaftaran sedia ada sebelum penciptaan rekod baharu.
2. Jika pendaftaran yang sah ditemui, arahkan pengguna kepada proses resume.
3. Jangan menghasilkan akaun atau identity claim pendua.
4. Paparkan status dan langkah seterusnya.
5. Maklumat identiti sensitif mesti masked.
6. Resume mesti mengesahkan kelayakan pengguna.
7. Resume tidak boleh mendedahkan maklumat akaun pihak lain.
8. Resume tidak boleh menghidupkan semula pendaftaran yang telah dibatalkan atau ditolak.
9. Registration yang expired mengikuti proses baharu atau recovery yang dibenarkan.
10. Retry akibat network failure mesti selamat.

Pengguna tidak boleh dipaksa memulakan pendaftaran baharu apabila pendaftaran sedia ada masih boleh disambung secara sah.

Method A dan Method B mesti mempunyai mekanisme resume yang sesuai dengan kaedah pengesahan masing-masing.

---

## 9. Registration Expiry and Retention

Tempoh draft registration asas ialah 30 hari.

Tempoh boleh dikonfigurasikan antara 1 hingga 365 hari bagi draft baharu.

Tetapan baharu hanya terpakai kepada draft yang dicipta selepas perubahan berkuat kuasa.

Draft sedia ada mengekalkan expiry yang telah ditetapkan ketika penciptaannya.

Peraturan:

- Expiry mesti direkodkan.
- Cleanup mesti idempotent.
- Expiry tidak boleh memadam audit history.
- Expiry tidak secara automatik melepaskan National ID claim.
- Expiry tidak secara automatik melepaskan WhatsApp claim.
- Email reservation boleh dilepaskan mengikut polisi reservation.
- Identity claim lain memerlukan proses terkawal.
- Retention OTP, idempotency, audit dan registration record mesti dibezakan.

Tempoh penyimpanan rekod selepas draft expired ialah polisi berasingan daripada tempoh draft aktif.

---

## 10. Cancellation and Permanent Removal

Cancellation dan permanent removal ialah tindakan berbeza.

Cancellation menghentikan registration yang tidak diteruskan.

Permanent removal ialah tindakan khas yang memerlukan kuasa lebih ketat.

Prinsip:

- Cancellation mesti direkodkan.
- Cancellation tidak memadam audit history.
- Permanent removal memerlukan kuasa khusus.
- Dependency checks mesti dilaksanakan.
- Rekod yang tertakluk kepada kewajipan audit tidak boleh dipadam sewenang-wenangnya.
- Rekod Super Admin yang dilindungi tidak boleh terjejas.
- Tiada bulk deletion terhadap production registration data sebagai jalan pintas.
- Tiada direct production database deletion untuk menyelesaikan identity conflict.

---

## 11. Login Methods

Sistem perlu membezakan identiti yang disimpan daripada kaedah login yang telah dilaksanakan.

| Identity | Login Method | Policy |
|---|---|---|
| Email | Email + Password | Untuk Method A selepas email disahkan |
| National ID | Country + National ID + Password | Untuk Method B selepas proses pengesahan dan kelulusan yang diperlukan |
| WhatsApp | OTP atau kaedah yang diluluskan | Tidak diwajibkan untuk login |
| Passport | Belum ditetapkan | PENDING |

Peraturan:

1. Identiti yang belum disahkan tidak boleh digunakan untuk login.
2. Login mesti mengenal pasti akaun yang betul.
3. Login tidak boleh menghasilkan akaun baharu.
4. Satu user_id boleh mempunyai beberapa identiti login yang sah.
5. Identity conflict tidak boleh dipintas melalui login.
6. Login mesti memeriksa account status.
7. Login mesti memeriksa registration/access eligibility.
8. Login berjaya tidak bermaksud pengguna mendapat akses operasi penuh.
9. LIMITED hanya menerima akses yang dibenarkan.
10. DISABLED tidak boleh login.
11. SUSPENDED tidak boleh menerima sesi atau akses aplikasi biasa.

Login Method B tidak boleh bergantung kepada email atau SMS.

---

## 12. Password Policy

**Status: AGREED**

- Minimum 12 aksara.
- Password disimpan menggunakan algoritma hashing yang sesuai.
- Argon2id boleh digunakan jika disokong oleh persekitaran pelaksanaan.
- Password plaintext tidak boleh disimpan.
- Admin tidak boleh melihat password pengguna.
- Password sementara, jika digunakan, mesti melalui proses penetapan yang selamat.
- Password tidak boleh dimasukkan dalam log, audit event atau notifikasi.

### 12.1 Password Change

Perubahan password mesti:

- Mengesahkan pengguna yang membuat permintaan;
- Menyimpan hash baharu;
- Membatalkan sesi atau token yang perlu dibatalkan;
- Merekodkan tindakan keselamatan;
- Tidak mendedahkan password lama atau baharu dalam log.

Perubahan password tidak mengubah account status, registration status, role atau access level.

### 12.2 Password Reset — Method A

**Status: REQUIRED — NOT IMPLEMENTED**

Method A Password Reset menggunakan email berdaftar dan disahkan.

OTP policy:

| Setting | Value |
|---|---|
| OTP length | 6 digits |
| Expiry | 5 minutes |
| Maximum attempts | 5 |
| Resend cooldown | 60 seconds |

Email yang belum disahkan tidak boleh digunakan untuk Password Reset.

Password Reset hanya memulihkan credential login.

Selepas berjaya:

1. Password hash baharu disimpan.
2. Semua sesi aktif dibatalkan.
3. Semua refresh token dan token berkaitan dibatalkan.
4. Audit event direkodkan.
5. Notifikasi keselamatan dihantar ke email berdaftar.
6. Pengguna perlu login semula.

Password Reset tidak boleh mengubah:

- Account status;
- Registration status;
- Role;
- Access level;
- Kelayakan penyertaan.

### 12.3 Password Recovery — Method B

**Status: REQUIRED — ADMIN-ASSISTED RECOVERY NOT FULLY IMPLEMENTED**

Method B tidak boleh bergantung kepada email atau SMS untuk pemulihan credential.

Jika pengguna kehilangan password:

1. Pengguna memohon bantuan pemulihan.
2. Country Admin atau pegawai yang dilantik menerima permohonan.
3. Identiti pengguna disahkan semula.
4. Identity conflict diperiksa jika berkaitan.
5. Pegawai merekodkan kaedah dan keputusan pengesahan.
6. Pengguna menetapkan password baharu melalui proses yang selamat.
7. Admin tidak boleh melihat password baharu.
8. Sesi dan token lama dibatalkan.
9. Audit event direkodkan.

Password recovery tidak boleh mengaktifkan semula akaun DISABLED atau SUSPENDED.

Pemulihan credential dan account reactivation ialah proses berasingan.

---

## 13. OTP Policy

**Status: AGREED — CURRENT BASELINE**

| Setting | Value |
|---|---|
| OTP length | 6 digits |
| Expiry | 5 minutes |
| Maximum attempts | 5 |
| Resend cooldown | 60 seconds |
| Email identity reservation | 15 minutes |

Keperluan:

- OTP dijana menggunakan sumber rawak yang selamat.
- OTP disimpan dalam bentuk hash atau perlindungan yang sesuai.
- OTP yang telah digunakan tidak boleh digunakan semula.
- OTP baharu membatalkan OTP terdahulu bagi transaksi yang sama.
- Percubaan berlebihan mesti disekat.
- Rate limiting mesti digunakan.
- OTP tidak boleh dimasukkan dalam log plaintext.
- OTP mesti terikat kepada tujuan dan transaksi yang betul.

### 13.1 Email OTP

Email OTP digunakan untuk pengesahan email Method A.

Production sender:

`noreply@m.juhud.run.place`

Production verification mesti merangkumi:

- Penghantaran;
- Expiry;
- Percubaan salah;
- Resend;
- Penggunaan semula OTP;
- Pengasingan OTP mengikut tujuan;
- Perlindungan enumeration dan penyalahgunaan.

### 13.2 WhatsApp OTP

WhatsApp OTP bukan syarat Method A atau Method B.

Sebarang penggunaan WhatsApp OTP mesti mempunyai spesifikasi dan pengesahan implementasi tersendiri.

Kewujudan nombor WhatsApp tidak bermaksud nombor itu telah disahkan.

### 13.3 Rate Limiting

Rate limiting mesti digunakan pada peringkat route dan service.

Nilai sebenar mesti diselaraskan dengan konfigurasi implementasi.

OTP request service mempunyai kawalan tambahan:

- Maksimum 5 permintaan dalam 15 minit;
- Cooldown 60 saat.

Rate limiting mesti menggunakan identifier yang dilindungi.

---

## 14. Identity Changes

### 14.1 National ID Changes

Ahbab tidak boleh menukar National ID secara terus.

Perubahan memerlukan:

1. Permohonan perubahan;
2. Dokumen pengenalan baharu;
3. Pengesahan Admin yang dibenarkan;
4. Semakan pertindihan identiti;
5. Penamatan identiti lama melalui proses terkawal;
6. Pautan identiti baharu kepada user_id yang sama;
7. Audit trail.

Identiti lama tidak boleh dipadam sehingga kehilangan sejarah.

### 14.2 Email Changes

Perubahan email memerlukan OTP kepada email baharu.

Email lama kekal aktif sehingga pengesahan berjaya.

Email baharu hanya digunakan selepas OTP berjaya disahkan.

Perubahan direkodkan dalam audit.

Email baharu mesti diperiksa bagi mengelakkan pertindihan identiti.

Penambahan email kepada akaun Method B adalah pilihan, bukan syarat untuk mengekalkan akaun.

Penambahan email tidak secara automatik mengubah account status atau access level.

### 14.3 WhatsApp Changes

Perubahan nombor WhatsApp memerlukan pengesahan nombor baharu melalui kaedah yang diluluskan.

Penambahan WhatsApp kepada akaun Method B adalah pilihan.

Nombor yang bertindih dengan akaun lain mesti mengikuti identity conflict workflow.

### 14.4 Passport Changes

Passport boleh ditambah, diganti atau ditamatkan sebagai identiti tambahan.

Perubahan tidak mewujudkan user_id baharu.

Perubahan mesti mengekalkan sejarah identiti dan audit.

---


## 15. Session Management

**Status: AGREED — CURRENT BASELINE**

### 15.1 Session Policy

| Setting | Policy |
|---|---|
| Idle timeout | 30 minutes |
| Maximum lifetime | 12 hours |
| Logout | Revoke current session |
| Logout All Other Sessions | Revoke all other active sessions |
| Account DISABLED | Revoke all sessions and related tokens |
| Account SUSPENDED | Revoke all active sessions and related tokens |
| Successful Password Reset | Revoke all sessions and related tokens |

### 15.2 View Active Sessions

An eligible authenticated user may view their own active sessions, subject to account status, access level and authorization.

Where available, the session listing may display:

- Device or device type.
- Browser or client information.
- Approximate location.
- Session creation or login time.
- Last activity time.
- Current-session indicator.

Requirements:

1. Users must only be able to view their own sessions.
2. Users must not be able to retrieve another user's session information.
3. Session identifiers and authentication tokens must not be exposed.
4. Approximate location must not be presented as an exact location.
5. Unavailable device or location information must not prevent session management.

### 15.3 Terminate an Individual Session

An eligible user may terminate a selected active session belonging to their own account.

Requirements:

1. The backend must verify session ownership.
2. The selected session must be revoked.
3. The revoked session and associated tokens must no longer authorize protected requests.
4. The operation must not change account status, role or access level.
5. The current session must not be terminated through this operation.
6. The result must be recorded in the audit log.

### 15.4 Logout All Other Sessions

An eligible user may terminate all other active sessions while retaining the current session.

Requirements:

1. All other active sessions belonging to the user must be revoked.
2. The current session must remain active.
3. Associated refresh tokens and authentication tokens must be invalidated.
4. Revoked sessions must not be reusable.
5. The operation must be recorded in the audit log.

### 15.5 Access Restrictions

Session listing and session management must follow account eligibility and authorization rules.

- Users may only manage their own sessions.
- `LIMITED` users must not access session listing or token management.
- `DISABLED` accounts must not log in.
- `SUSPENDED` accounts must not establish or retain normal application sessions.
- Administrative access to another user's session information, if permitted, requires explicit UAC authorization and audit logging.

Frontend visibility must not replace backend authorization.

### 15.6 Session Revocation Events

The following events must revoke sessions and related tokens according to the applicable security policy:

- Logout.
- Logout All Other Sessions.
- Password change, where required by the credential security policy.
- Successful Password Reset.
- Account `DISABLED`.
- Account `SUSPENDED`.
- Other approved security actions requiring session invalidation.

Account reactivation must not restore previously revoked sessions or tokens.

### 15.7 Security and Audit

Session management must satisfy these requirements:

- Session tokens and refresh tokens must be protected.
- Plaintext tokens must never be displayed or written to audit logs.
- Revoked sessions must be rejected by backend authorization checks.
- Session revocation must not change account status.
- Session operations must be auditable.
- Audit records should identify the actor, affected session reference, action, timestamp and outcome without exposing secrets.
- Failure to revoke a session must not be reported as a successful operation.

### 15.8 Access and Implementation Status

The implementation must be verified against:

- Session ownership enforcement.
- Account eligibility checks.
- Access-level restrictions.
- Individual session termination.
- Logout All Other Sessions.
- Token invalidation.
- Audit persistence.
- Frontend and backend authorization consistency.

No session-management capability may be marked `IMPLEMENTED` without supporting code and test evidence.


---

## 16. Account Recovery and Reactivation

### 16.1 Recovery Without Email

Pengguna Method B yang tidak mempunyai email mesti boleh mendapatkan bantuan pemulihan credential.

Proses menggunakan pengesahan identiti oleh Country Admin atau pegawai yang dilantik.

Prinsip:

- Identiti mesti disahkan semula.
- Identity conflict mesti disemak jika berkaitan.
- Tindakan direkodkan.
- Admin tidak boleh melihat password pengguna.
- Credential baharu ditetapkan melalui proses selamat.
- Sesi dan token lama dibatalkan.
- Pemulihan tidak boleh memintas UAC.
- Pemulihan tidak mengaktifkan akaun DISABLED atau SUSPENDED secara automatik.

### 16.2 Account Reactivation

Account reactivation ialah proses berasingan.

Prinsip:

- Password Reset tidak mengaktifkan semula akaun.
- OTP tidak mengaktifkan semula akaun.
- Perubahan identiti tidak mengaktifkan semula akaun.
- Admin mesti mempunyai kuasa dan skop yang sah.
- Keputusan, sebab, pelaksana dan masa direkodkan.
- Tiada pengaktifan semula automatik.

---

## 17. Account Status and Authentication

Status akaun yang digunakan dalam reka bentuk:

- `ACTIVE`
- `DISABLED`
- `SUSPENDED`

Status sebenar mesti mengikuti schema yang dilaksanakan.

Prinsip:

- DISABLED tidak boleh login.
- SUSPENDED tidak boleh menerima sesi atau akses aplikasi biasa.
- Akaun yang belum diluluskan tidak menerima akses operasi.
- Pengguna yang layak boleh menerima LIMITED.
- LIMITED bukan role.
- LIMITED tidak mengatasi DISABLED atau SUSPENDED.
- Perubahan status mesti direkodkan.
- Pengaktifan semula memerlukan proses berasingan.

---

## 18. Admin Authority and Audit

Country Admin atau pegawai pendaftaran yang dilantik secara rasmi boleh mengendalikan Method B mengikut skop kuasa.

Pelantikan pegawai mesti direkodkan.

Audit Trail bagi Method B mesti merekodkan:

- Registration reference;
- User ID jika telah diwujudkan;
- Verification method;
- Verification officer ID;
- Country scope;
- Appointment reference jika berkaitan;
- Tarikh dan masa;
- Keputusan pengesahan;
- Keputusan kelulusan;
- Sebab atau catatan;
- Rujukan bukti;
- Perubahan status.

Audit log tidak boleh menyimpan:

- Password;
- OTP plaintext;
- Session token;
- Full National ID tanpa keperluan;
- Rahsia authentication.

Admin tidak boleh meluluskan pendaftarannya sendiri.

Jika polisi organisasi memerlukan pemisahan tugas, verifier dan approver hendaklah individu berbeza.

---

## 19. Proposed Data Responsibilities

Nama jadual sebenar mesti mengikut schema V2.

| Data Area | Responsibility |
|---|---|
| Users | Rekod akaun utama |
| User Roles | Role pengguna |
| Authentication Identities | Identiti login |
| Credentials | Password hash |
| OTP Requests | Kitar hayat OTP |
| Registration Drafts | Pendaftaran belum selesai |
| Identity Reservations / Claims | Reservation dan tuntutan identiti |
| Identity Verification Records | Rekod pengesahan identiti |
| Registration Review Records | Semakan dan keputusan Admin |
| Officer Appointments | Pelantikan pegawai pendaftaran |
| Sessions | Sesi aktif dan dibatalkan |
| Authentication Events | Peristiwa keselamatan |
| Audit Logs | Audit tindakan Admin |

Jadual baharu tidak boleh diwujudkan sebelum schema sedia ada diaudit.

Jangan mewujudkan jadual pendua jika fungsi yang sama sudah diliputi oleh schema semasa.

Sebarang migration mesti mempunyai:

- Tujuan yang jelas;
- Dependency analysis;
- Data integrity checks;
- Rollback atau recovery strategy;
- Ujian;
- Kelulusan berasingan sebelum production execution.

---

## 20. API Responsibilities

API authentication perlu menyokong keperluan berikut:

- Registration Method A;
- Registration Method B;
- Registration status;
- Registration resume;
- Registration cancellation;
- Email OTP request;
- OTP verification;
- Login;
- Logout;
- Session refresh;
- Session listing;
- Session revocation;
- Identity changes;
- Identity conflict handling;
- Method B identity verification;
- Method B remote verification evidence;
- Registration approval/rejection;
- Officer appointment authorization;
- Password Reset request;
- Password Reset OTP verification;
- Password submission;
- Admin-assisted recovery;
- Account reactivation workflow.

Nama endpoint, HTTP method dan request/response schema mesti mengikuti struktur API sebenar.

Endpoint yang dicadangkan bukan bukti bahawa endpoint telah dilaksanakan.

Semua endpoint terlindung mesti menguatkuasakan authentication dan authorization di backend.

Endpoint registration mesti menguatkuasakan:

- Duplicate detection;
- Idempotency;
- Resume eligibility;
- Identity conflict handling;
- Rate limiting;
- Privacy protection;
- Registration expiry.

Endpoint Method B mesti mengesahkan kuasa officer dan skop negara.

---

## 21. Security Requirements

1. Semua komunikasi menggunakan HTTPS.
2. Password disimpan sebagai hash.
3. OTP tidak disimpan dalam plaintext.
4. Token rawak menggunakan sumber kriptografi yang selamat.
5. Session token dilindungi daripada pendedahan.
6. Data identiti sensitif dilindungi.
7. Lookup identiti sensitif menggunakan mekanisme keyed hash yang sesuai.
8. Rate limiting dilaksanakan.
9. Respons tidak mendedahkan identiti pihak lain.
10. Log tidak mendedahkan National ID, password, OTP atau token.
11. Authorization diperiksa pada backend.
12. Semua tindakan sensitif direkodkan.
13. Admin mesti mempunyai kuasa dan skop yang sah.
14. Method B tidak boleh diluluskan secara automatik daripada bukti yang dihantar.
15. Remote verification mesti mempunyai semakan manusia.
16. Password tidak boleh diketahui oleh Admin.
17. Password recovery tidak boleh mengaktifkan semula akaun.
18. LIMITED mesti dikuatkuasakan pada backend.
19. Identity conflict tidak boleh diselesaikan berdasarkan masa pendaftaran.
20. Identity claim tidak boleh dilepaskan secara automatik tanpa workflow.
21. Registration expiry dan identity release ialah tindakan berasingan.
22. Cleanup mesti idempotent dan mengekalkan audit history.
23. Registration submission dan retry mesti selamat daripada penciptaan rekod pendua.
24. Registration resume mesti mengesahkan kelayakan pengguna.
25. Pegawai yang dilantik tidak boleh menggunakan kuasa di luar skop pelantikan.
26. Pengesahan identiti tidak memberikan role atau access level secara automatik.

---

## 22. Implementation Status

Status berikut ialah baseline dokumentasi dan mesti disahkan melalui pemeriksaan kod serta ujian.

| Component | Status |
|---|---|
| Registration backend foundation | PARTIALLY IMPLEMENTED |
| Email OTP registration | PARTIALLY IMPLEMENTED |
| Method A email-only | NEEDS IMPLEMENTATION ALIGNMENT AND VERIFICATION |
| Method B National ID registration | PARTIALLY IMPLEMENTED / NEEDS VERIFICATION |
| Method B face-to-face verification | REQUIRED — NEEDS IMPLEMENTATION / VERIFICATION |
| Method B remote verification | REQUIRED — NEEDS IMPLEMENTATION / VERIFICATION |
| Registration officer appointment | REQUIRED — NEEDS IMPLEMENTATION / VERIFICATION |
| Method B approval workflow | NEEDS IMPLEMENTATION / VERIFICATION |
| Method B login | REQUIRED — NEEDS IMPLEMENTATION / VERIFICATION |
| Method B recovery without email | REQUIRED — NOT FULLY IMPLEMENTED |
| Email delivery | PARTIALLY IMPLEMENTED / NEEDS PRODUCTION VERIFICATION |
| Registration resume | PARTIALLY IMPLEMENTED |
| Duplicate registration detection | PARTIALLY IMPLEMENTED |
| Registration idempotency | PARTIALLY IMPLEMENTED — CONCURRENCY NEEDS VERIFICATION |
| Registration expiry cleanup | PARTIALLY IMPLEMENTED |
| Identity conflict workflow | REQUIRED — NEEDS IMPLEMENTATION / VERIFICATION |
| LIMITED backend enforcement | NEEDS VERIFICATION AGAINST APPROVED SCOPE |
| Session foundation | PARTIALLY IMPLEMENTED |
| Session policy enforcement | NEEDS VERIFICATION |
| Email change | NEEDS VERIFICATION |
| WhatsApp OTP | NOT REQUIRED FOR REGISTRATION BASELINE |
| National ID verification | NEEDS IMPLEMENTATION / VERIFICATION |
| Passport login | PENDING |
| Password Reset / Forgot Password | REQUIRED — NOT IMPLEMENTED |
| Account reactivation workflow | SEPARATE PROCESS — NEEDS VERIFICATION |
| Audit Trail for Method B | REQUIRED — NEEDS IMPLEMENTATION / VERIFICATION |

Tiada fungsi boleh dinaik taraf kepada IMPLEMENTED hanya berdasarkan spesifikasi atau kewujudan endpoint.

Pengesahan perlu dibuat melalui:

- Pemeriksaan kod;
- Unit tests;
- Integration tests;
- Security tests;
- UI/UX tests;
- Bukti operasi yang berkaitan.

---

## 23. Related Documents

Dokumen ini mesti dibaca bersama:

### Governance and Decisions
- `MASTER_DECISION_REGISTER.md`
- `OPEN_DECISIONS_REGISTER.md`

### Registration and User Lifecycle
- `REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`
- `ISSUE-11-REGISTRATION-LIFECYCLE.md`

### Authorization and Module Specifications
- `UAC-MATRIX.md`
- `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
- `JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md`
- `JMV2-003-SYUKBAH-MANAGEMENT.md`
- `JMV2-004-TAKAZA-MANAGEMENT.md`
- `MODULE_REQUIREMENTS.md`

### Supporting Specifications
- `AUDIT-NOTIFICATION-SPEC-V2.md`
- `DASHBOARD-NAVIGATION-SPEC-V2.md`

### Implementation and QA
- `V2_IMPLEMENTATION_STATUS.md`
- `qa/README.md`
- `qa/ACCEPTANCE-CRITERIA.md`
- `qa/TEST-PLAN.md`
- `qa/TEST-CASE-CATALOG.md`
- `qa/TEST-EXECUTION-LOG.md`

Jika terdapat percanggahan:

1. Keputusan terkini yang telah dipersetujui menjadi asas polisi.
2. UAC menjadi rujukan authorization dan access scope.
3. Registration-to-User Lifecycle Specification menjadi rujukan lifecycle terperinci.
4. Schema dan kod sebenar digunakan untuk menilai status implementasi.
5. Perubahan polisi mesti direkodkan dalam decision register berkaitan.

---

## 24. Working Rules

- Jangan mewajibkan National ID atau WhatsApp untuk memulakan Method A.
- Jangan mewajibkan email atau WhatsApp untuk memulakan Method B.
- Jangan mewajibkan pengguna Method B menambah email atau telefon kemudian.
- Jangan menganggap WhatsApp OTP tersedia sebagai login flow lengkap.
- Jangan menganggap Method B telah lengkap sebelum face-to-face dan remote verification diuji.
- Jangan menganggap penghantaran video atau dokumen sebagai pengesahan automatik.
- Jangan memberikan password pengguna kepada Admin.
- Jangan mencampurkan identity verification dengan registration approval.
- Jangan mencampurkan registration status dengan account status.
- Jangan menganggap identity verification memberikan role atau penyertaan.
- Jangan menganggap LIMITED sebagai role.
- Jangan membenarkan LIMITED mengakses modul operasi.
- Jangan menganggap Password Reset sudah tersedia sebelum implementasi dan ujian lengkap.
- Jangan mencampurkan password recovery dengan account reactivation.
- Jangan menganggap OTP atau perubahan identiti boleh mengaktifkan semula akaun.
- Jangan menganggap pendaftar terawal ialah pemilik sah identiti yang dipertikaikan.
- Jangan mendedahkan maklumat akaun pihak lain semasa identity conflict.
- Jangan melepaskan National ID atau WhatsApp claim secara automatik hanya kerana draft expired.
- Jangan memadam audit history melalui cancellation atau cleanup.
- Jangan membina semula jadual yang sudah wujud tanpa audit schema.
- Jangan menyatakan fungsi sebagai IMPLEMENTED tanpa bukti kod dan ujian.
- Jangan melakukan permanent removal tanpa kuasa, dependency checks dan audit.
- Issue #11 kekal khusus kepada duplicate dan abandoned registrations. Isu Registration Management, User Management, UAC, Account Lifecycle dan Audit/Notification mesti diuruskan melalui isu berasingan yang saling dirujuk, bukan digabungkan ke dalam Issue #11.

---

**Document Status:** APPROVED POLICY BASELINE — IMPLEMENTATION PENDING VERIFICATION  
**Version:** 1.4  
**Last Updated:** 1 December 2026  
**Next Review:** Registration Lifecycle, UAC Alignment, Method B Implementation and QA Acceptance.
