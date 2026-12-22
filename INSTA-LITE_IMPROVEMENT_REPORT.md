# INSTA-LITE — LAPORAN PERBAIKAN KUALITAS MENYELURUH (QA, UI/UX, & AUDIT BACKEND)

**Tanggal:** 22 Desember 2026  
**Project Aktif:** `d:\Users\sidiq.nugroho\INSTA-LITE-main\INSTA-LITE-main`  
**Website Live:** https://sidiqnugroho22.github.io/INSTA-LITE/  
**Folder Backup Permanen:** `d:\Users\sidiq.nugroho\INSTA-LITE_BACKUP_BEFORE_REDESIGN` (terverifikasi utuh: **63 file**, **1.547.523 byte**, tidak diubah)  
**Konsep Desain:** Premium Minimalist Social Media + Modern iOS + Selective Liquid Glass

---

## 1. Daftar Seluruh File yang Berubah

Perbandingan SHA-256 langsung terhadap backup permanen `INSTA-LITE_BACKUP_BEFORE_REDESIGN` mengonfirmasi **9 file** berikut yang dimodifikasi, tanpa penghapusan teknologi atau pengubahan kredensial `backend/supabaseClient.js`:

| File | Ukuran Akhir | Ringkasan Perubahan |
| --- | --- | --- |
| `index.html` | 1.183 baris (69.523 byte) | Isolasi `#authSection` & `#appSection`; Left Sidebar Rail desktop; Liquid Glass Bottom Tab Dock 5 tab (`Beranda`, `Jelajahi`, `Posting`, `Notifikasi` + badge, `Profil`); penghapusan navigasi duplikat topbar/profil & panduan developer (`#supabaseConfigBanner`, `#supabaseGuideModal`); pemisahan halaman khusus `#viewCreatePost`; pencarian inline Beranda (`#feedSearchInput`); halaman terpisah `#viewExplore`, `#viewNotifications`, `#viewProfile`, `#viewUserProfile` (dengan `#otherUserMutualContext`), dan 4 kartu `#viewSettings` (*Profil*, *Akun*, *Keamanan*, *Danger Zone*); `style.css?v=30` & `app.js?v=22`. |
| `admin.html` | 338 baris (18.220 byte) | Pembaruan referensi stylesheet `frontend/style.css?v=30` agar selaras dengan design token terbaru. |
| `frontend/style.css` | 3.395 baris (64.662 byte) | Design system Modern Minimalist + Selective Liquid Glass; styling sidebar rail, 5-tab bottom dock simetris (`grid-auto-flow: column`), handling keyboard virtual (`body.is-keyboard-open .bottom-tab-nav`), micro-interaction tekan, `@media (prefers-reduced-motion: reduce)`, feed search bar, layout `#viewCreatePost`, 4 kartu Settings, dan media query responsif (`1920px`, `1366px`, `768px`, `390px`, `360px`). |
| `frontend/ui.js` | 268 baris (9.501 byte) | Pembaruan `renderAvatarElement` agar avatar dekoratif pada navigasi (`navAvatar`, `bottomTabAvatar`, `railAvatar`) menggunakan `alt=""`. |
| `frontend/app.js` | 3.944 baris (136.486 byte) | Multi-view routing (`navigateToView`), paginasi feed (`FEED_PAGE_SIZE = 10`), pencarian inline Beranda (`#feedSearchInput`), halaman `#viewCreatePost` (`openCreatePostView`, `resetCreatePostForm`), validasi password inline di Settings (`#settingsPasswordError`), zoom-crop foto profil 512×512 JPEG (`cropProfileImageWithZoom`), konteks mutual natural pada profil pengguna lain (`refreshOtherUserMutualContext`), penyederhanaan label tombol Follow tanpa badge Mutual berlebih, virtual keyboard listener (`syncMobileKeyboardState`), cache-busting modul backend/UI (`?v=2`/`?v=3`), serta penghapusan error/panduan SQL ke pengguna. |
| `backend/authService.js` | 143 baris (5.139 byte) | Penyesuaian `deleteUserAccountWithCleanup` agar membersihkan token sesi `localStorage` secara lokal setelah `delete_user_self()` berhasil sehingga mencegah HTTP `403` pada endpoint `/auth/v1/logout` untuk user yang baru dihapus. |
| `backend/postService.js` | 201 baris (5.722 byte) | Mengganti pesan error teknis migrasi SQL pada `createPostComment` menjadi pesan ramah pengguna tanpa menyebut nama file `.sql`. |
| `backend/profileService.js` | 229 baris (6.536 byte) | Menghapus 2 deklarasi duplikat identik `searchProfilesForMention` yang sebelumnya memicu `SyntaxError` fatal di browser. |
| `backend/storageService.js` | 296 baris (10.003 byte) | Mengganti pesan error teknis setup SQL pada `uploadMediaAsset` menjadi pesan ramah pengguna. |

> **Verifikasi Keamanan Kredensial:** `backend/supabaseClient.js` tetap identik byte-per-byte dengan backup. Tidak ada `service_role` key atau kredensial rahasia di frontend/repository (`service_role` hanya disebut sebagai teks penjelas pada catatan dokumentasi admin).

---

## 2. Desain Sebelum dan Sesudah

| Aspek | Kondisi Sebelum Redesign (Backup) | Kondisi Sesudah Perbaikan Menyeluruh |
| --- | --- | --- |
| **Konsep Visual** | Campuran panel mirip template dashboard admin, gradient/garis batas tab mencolok, dan elemen penuh blur. | **Premium Minimalist Social Media + iOS + Selective Liquid Glass**: kanvas `#f8fafc`, kartu putih bersih, satu aksen utama `#2563eb`, Liquid Glass selektif hanya pada floating chrome (navbar, bottom dock, dropdown, modal, toast). |
| **Navigasi Desktop vs Mobile** | Sidebar samping tergabung dengan panel upload & info; tab Mutualan hadir di navigasi dan header; duplikasi shortcut Notifikasi/Logout/Settings di top bar dan hero profil. | **Desktop (`>= 1024px`):** Left Sidebar Rail fokus + Right Rail ringkas di Beranda (`>= 1280px`). **Mobile/Tablet (`< 1024px`):** Bottom Tab Navigation 5 tab (`Beranda`, `Jelajahi`, `Posting`, `Notifikasi` + badge, `Profil`), top bar hanya menyisakan `Pengaturan`, serta auto-hide saat keyboard virtual aktif. |
| **Buat Postingan** | Awalnya menyatu di sidebar, lalu sempat menjadi pop-up modal. | Halaman tab penuh terdedikasi (`#viewCreatePost`) pada desktop & mobile sesuai kesepakatan akhir, dapat dibuka dari tab **Posting** / **Buat Postingan** maupun *Quick Compose* di Beranda. |
| **Beranda & Pencarian** | Tidak ada input pencarian inline pada Beranda; terdapat filter tab `Mutualan`. | Input pencarian inline `#feedSearchInput` langsung di Beranda + filter **Semua / Mengikuti** + pengurutan + tombol reset filter + paginasi `#loadMorePostsBtn`. |
| **Profil Sendiri vs Pengguna Lain** | Profil pengguna lain hanya berupa modal pop-up kecil tanpa grid postingan. | Dipisahkan total: `#viewProfile` (hero + Edit Profil + Temukan Orang + tab grid Postingan, Tersimpan, Disembunyikan) vs `#viewUserProfile` (tombol Kembali, info `"Mengikuti Anda"`, konteks mutual natural `#otherUserMutualContext`, tombol Follow tenang, dan grid 3 kolom postingan pengguna tersebut). |
| **Pengaturan** | Form password dan hapus akun berada dalam satu kartu bersama info keamanan. | Dipisah menjadi **4 kartu terstruktur**: *Profil*, *Akun*, *Keamanan* (dengan validasi inline `#settingsPasswordError`), dan *Danger Zone* terpisah. |
| **Informasi Mutualan** | Muncul sebagai menu sidebar, tab bawah, tab filter feed, tab modal koneksi, serta badge `"Mutual"` di tombol Follow. | Dihapus dari semua menu/tab/filter/badge berlebih; logika `follows` tetap utuh dan ditampilkan secara natural pada profil pengguna lain (mis. *"Diikuti oleh X orang yang Anda ikuti"*). |
| **Panduan Developer** | `#supabaseConfigBanner`, `#supabaseGuideModal`, dan instruksi file `.sql` ikut termuat di halaman pengguna `index.html` & service error. | Dihapus total dari `index.html`, `frontend/app.js`, `postService.js`, dan `storageService.js`; seluruh pesan error bersifat ramah pengguna akhir. |

---

## 3. Audit Backend (Firebase, Supabase, Cloudinary) & RLS

1. **Penentuan Backend Aktif:**
   - **Supabase (Aktif Penuh):** Seluruh layanan aplikasi berjalan di atas `@supabase/supabase-js@2` dengan project `okwgrsecxdcvzmvpodto.supabase.co` (Auth, PostgreSQL Database, Storage bucket publik `instalite-media`, dan Realtime `postgres_changes`).
   - **Firebase (Arsip Nonaktif):** Tidak ada impor atau eksekusi SDK Firebase pada `index.html`, `admin.html`, `frontend/*.js`, maupun `backend/*.js`. File versi lama hanya tersimpan sebagai arsip pada `backup/firebase_cloudinary_backup/` dan `app-backup.js` (tidak dihapus demi menjaga keamanan arsip).
   - **Cloudinary (Fallback Opsional Siaga):** `CLOUDINARY_BACKUP_CONFIG` di `backend/supabaseClient.js` bernilai kosong `""` sehingga tidak aktif digunakan; kode fallback di `backend/storageService.js` tetap dipertahankan secara aman bila suatu saat diisi.
2. **Audit Keamanan Row Level Security (RLS) (`backend/supabase_schema.sql` & `backend/admin_schema.sql`):**
   - **Tabel Publik Terkunci dari Anon:** Hasil probe langsung REST API tanpa JWT (`anon`) pada `profiles`, `posts`, `notifications`, dan `app_admins` mengembalikan **0 baris** pada semua tabel (`ANON_RLS[...]: status=200, rows=0`).
   - **Isolasi Kepemilikan Data (Verified Live):** Uji langsung menggunakan sesi user terautentikasi (`prabowo`) yang mencoba memodifikasi profil user lain (`updateOtherProfileRows: 0`) maupun menghapus postingan milik user lain (`deleteOtherPostRows: 0`) ditolak bersih oleh RLS.
   - **Isolasi Role Admin & Penghapusan Akun:** RPC `is_admin()`, `admin_list_users()`, `admin_get_dashboard_stats()`, `admin_set_user_ban()`, dan `admin_delete_user()` dilindungi `SECURITY DEFINER` dengan pengecekan `is_admin()`. RPC `delete_user_self()` hanya menghapus `auth.users` milik `auth.uid()` saat ini.
   - **Temuan Minor Skema RLS (`backend/supabase_schema.sql` vs `backend/admin_schema.sql`):** Policy `is_banned = false` pada `admin_schema.sql` telah diterapkan pada insert `posts`, `post_comments`, dan `follows`, namun belum membatasi `post_likes`, `bookmarks`, dan `notifications` bagi akun yang diblokir admin (perubahan skema tidak dijalankan otomatis tanpa persetujuan).

---

## 4. Fungsi yang Diperbaiki & Bug yang Ditemukan

### Bug yang Ditemukan & Diperbaiki
1. **Fatal ES Module `SyntaxError` (`backend/profileService.js`):** Ditemukan 3 deklarasi identik `searchProfilesForMention` dalam satu file (terbawa sejak backup awal). Diperbaiki dengan menghapus 2 salinan duplikat.
2. **Bug State Keyboard Virtual Mobile (`frontend/app.js`):** `mobileViewportBaseHeight` sebelumnya terus menyimpan tinggi layar maksimum (`1080px`) saat ukuran jendela berubah sehingga kelas `is-keyboard-open` tertahan aktif setelah blur di ukuran layar lebih kecil. Diperbaiki di `syncMobileKeyboardState()` agar mereset baseline saat tidak ada input teks yang fokus.
3. **HTTP 403 Pada Penghapusan Akun (`backend/authService.js`):** Setelah `delete_user_self()` menghapus akun dari `auth.users`, pemanggilan `supabase.auth.signOut()` mengirim request ke server dengan JWT yang sudah terhapus sehingga memicu HTTP `403`. Diperbaiki dengan menghapus key sesi `sb-*-auth-token` di `localStorage` secara bersih tanpa memicu request logout ke akun yang sudah terhapus.
4. **Kebocoran Panduan Developer di UI Pengguna (`index.html`, `app.js`, `postService.js`, `storageService.js`):** Banner/modal panduan Supabase (`supabaseConfigBanner`, `supabaseGuideModal`) dan instruksi SQL dihapus dari alur pengguna umum.
5. **Duplikasi Navigasi Mobile & Hero Profil (`index.html`, `app.js`):** Tombol Notifikasi & Logout duplikat di topbar mobile serta tombol Pengaturan duplikat di hero profil dihapus; kini mobile topbar fokus pada pintasan Pengaturan sementara dock bawah menampung 5 menu utama.
6. **Cache-Busting Import ES Modules (`frontend/app.js`):** Menambahkan query versi `?v=2`/`?v=3` pada impor modul `backend/` dan `ui.js` agar pembaruan di GitHub Pages langsung dimuat browser tanpa tersangkut cache modul lama.

---

## 5. Hasil Pengujian End-to-End Live (Chrome Headless + Supabase)

Seluruh pengujian di bawah dijalankan **setelah perbaikan kode terakhir** pada Chrome Headless CDP terhadap HTTP server lokal yang terhubung langsung ke **Supabase Live** (`0` in-page errors, `0` CDP errors pada `index.html` maupun `admin.html`):

### 5.1 Pemeriksaan Statis & Integritas Backup
- `FINAL_STATIC_OK=True`: 0 duplikasi ID HTML, seluruh `$("...")` di `frontend/app.js` valid ada di `index.html`, kurung CSS seimbang, tidak ada kebocoran panduan developer ke UI pengguna.
- Backup `INSTA-LITE_BACKUP_BEFORE_REDESIGN` tetap utuh (**63 file**, **1.547.523 byte**).

### 5.2 Pengujian Fungsional Live terhadap Supabase
| Fitur / Skenario | Bukti Hasil Pengujian Live | Status |
| --- | --- | --- |
| **Autentikasi & Validasi** | `#authSection` terisolasi dari `#appSection` (`noDevBanner: True`, `noDevModal: True`); validasi email invalid tampil inline (`"Masukkan alamat email yang valid."`); cek username terdaftar (`prabowo`) ditolak (`"Username \"prabowo\" sudah digunakan..."`). | Lulus |
| **Register Akun Baru Live** | Akun sementara `qa_user_1797930494` (`sidiqnugroho99o+qatest...@gmail.com`) berhasil dibuat langsung di Supabase Auth + profil `public.profiles` (`autoSession: true`). | Lulus |
| **Edit Profil + Foto & Zoom Crop** | Upload foto avatar PNG ke `instalite-media` + zoom slider `1.4x` + simpan bio pada akun uji berhasil (`zoomVisible: true`, `avatarUploaded: true`). | Lulus |
| **Ubah Kata Sandi & Login Ulang** | Mengganti kata sandi akun uji melalui `#settingsPasswordForm` -> Logout -> Login kembali dengan kata sandi baru berhasil (`pwdUpdatedOk: true`, `reloginWithNewPwdOk: true`); validasi ketidakcocokan password di Settings tampil inline (`"Konfirmasi kata sandi baru tidak cocok."`). | Lulus |
| **Penghapusan Akun (`Delete Account`)** | Konfirmasi hapus akun uji sementara (`qa_user_1797930494`) berhasil menghapus sesi dan data user secara permanen tanpa HTTP 403 (`deletedOk: true`, `CDP_ERRORS_INDEX: []`). | Lulus |
| **Upload Foto Nyata ke Storage** | Penolakan file non-media (`test.txt`, `badRejected: true`); upload PNG via `#viewCreatePost` berhasil ke `instalite-media/...jpg`, lolos verifikasi HTTP `200` (`contentType: image/png`, `bytes: 1473`), lalu dibersihkan (`photoPostDeleted: true`). | Lulus |
| **Upload Video Nyata ke Storage** | Upload video WebM hasil perekaman Canvas `MediaRecorder` (`837` byte) ke `instalite-media/...webm` berhasil dipreview, terbit ke feed (`<video>`), dan dibersihkan (`vidPostDeleted: true`). | Lulus |
| **Like, Bookmark, Komentar, Reply & Mention** | Pada postingan uji: Like `1` -> Unlike, Bookmark -> Unbookmark, komentar + `@tedi` autocomplete, balas komentar berulir (`replyCount: 1`), klik `@tedi` ke `#viewUserProfile`. | Lulus |
| **Follow, Unfollow & Tanpa Tab Mutualan** | Tombol Follow menampilkan `"Mengikuti"` tanpa badge `"Mutual"` berlebih (`hasMutualSpamOnBtn: false`); toggle Follow -> Unfollow sinkron dengan DB (`followToggleOk: true`); `#railMutualBtn`, `#bottomTabMutual`, filter feed mutual, dan tab modal mutual dipastikan terhapus. | Lulus |
| **Hide Post, Explore, Notifikasi & Search** | Hide & Unhide via menu kartu & tab Disembunyikan (`hideUnhideOk: true`); pencarian inline Beranda (`initialCount: 7`, empty state saat tak cocok, `restoredCount: 7` setelah reset); `#viewExplore` & `#viewNotifications` tampil normal; Settings 4 grup (`settingsCardsCount: 4`, `hasDangerGroup: true`). | Lulus |
| **Keamanan RLS (Anon & Lintas Akun)** | Anon REST query `profiles/posts/notifications/app_admins` -> `0` baris; user terautentikasi gagal mengubah profil user lain (`updateOtherProfileRows: 0`) maupun menghapus post user lain (`deleteOtherPostRows: 0`). | Lulus |
| **Navigasi 5 Tab Mobile & Virtual Keyboard** | Dock bawah `390x844` menampilkan `['home', 'explore', 'create', 'notifications', 'profile']`; topbar hanya `['navSettingsBtn']` (`profileHasDupSettingsGear: False`); fokus textarea menyembunyikan dock (`kbClassAdded: True`) dan blur memunculkannya lagi (`kbClassCleared: True`). | Lulus |
| **45 Uji Responsif (`1920`, `1366`, `768`, `390`, `360`)** | Seluruh 9 tampilan (`auth`, `home`, `explore`, `create`, `notifications`, `profile`, `settings`, dan `admin.html`) pada ke-5 resolusi mencatat `overflowX: False` dan `bodyOverflow: False`. | Lulus |

---

## 6. Fitur yang Belum Teruji / Keterbatasan & Tindakan Manual yang Diperlukan

1. **Reset Kata Sandi via Email / OTP Eksternal (`PASSWORD_RECOVERY`):** Modal `#forgotPasswordModal` terbuka/tertutup normal dan proteksi dashboard saat recovery telah diimplementasikan, namun pengiriman email asli ke kotak masuk Gmail serta klik tautan OTP/token recovery eksternal tidak dapat diselesaikan otomatis dari skrip browser headless — **memerlukan uji manual via inbox email**.
2. **Teks Mutual Dinamis `"Diikuti oleh N orang yang Anda ikuti"` (`#otherUserMutualContext`):** Fungsi `refreshOtherUserMutualContext()` sudah terimplementasi dengan query `follows` + `profiles`, namun saat tes terhadap `@tedi`, akun demo `prabowo` tidak memiliki irisan follower bersama di database sehingga string tetap tersembunyi (`mutualContextText: ""`). Dapat diverifikasi manual ketika akun `A` mengikuti `B`, dan `B` mengikuti `C`.
3. **Login Internal Panel Admin (`admin.html`):** Halaman login [`admin.html`](admin.html) terverifikasi render bersih tanpa console error dan bebas overflow pada semua 5 resolusi, tetapi akses ke dashboard internal admin belum diuji karena tidak tersedia kredensial akun yang terdaftar di tabel `app_admins` dalam pengujian otomatis ini.
4. **Tombol Paginasi Feed (`#loadMorePostsBtn`):** Total postingan aktif saat pengujian berjumlah `7` (`<= FEED_PAGE_SIZE = 10`), sehingga tombol paginasi tersembunyi secara normal dan klik halaman berikutnya belum terpicu.
5. **Tindakan Manual SQL (Opsional):** Jika di kemudian hari Anda ingin akun berstatus `is_banned = true` juga dibatasi pada level database saat melakukan Like, Bookmark, atau mengirim Notifikasi, tambahkan syarat `is_banned = false` pada policy INSERT `post_likes`, `bookmarks`, dan `notifications` melalui Supabase SQL Editor.
