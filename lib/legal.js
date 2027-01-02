// Privacy Policy and Terms of Service for Timtamz Bounty Tracker.
// Served at /privacy and /terms in English and Indonesian (?lang=id).

const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export const LEGAL_UPDATED = '2027-01-01';

const COPY = {
  en: {
    privacyTitle: 'Privacy Policy',
    termsTitle: 'Terms of Service',
    updated: 'Last updated',
    back: 'Back to Timtamz Bounty Tracker',
    tagline: 'Self-hosted bug bounty programs, tracked in one notebook.',
    language: 'Language',
    privacy: [
      ['What Timtamz Bounty Tracker is', 'Timtamz Bounty Tracker is a directory and personal notebook for self-hosted bug bounty programs. You can browse programs as a guest. Signing in only adds personal saved programs, statuses, notes, drafts, report records, preferences and progress that sync to your account.'],
      ['Sign-in and public profile only', 'Sign-in uses Google, GitHub or X (Twitter) OAuth. We only read your public profile: provider, account ID, display name, username where available, and avatar. We do not ask for your email, repositories, posting access, follows or direct messages. Provider access tokens are used once to read that public profile and are not stored.'],
      ['Data stored in KV', 'For a signed-in account, your profile data is stored in Vercel KV (Upstash Redis) under a key tied to your provider and account ID. It can include saved programs, personal statuses and status history, notes, bookmarks, favourite views, report drafts, report tracker records, reminders, earnings records you enter, trash items and interface preferences. Do not enter passwords, private keys, confidential vulnerability details or other secrets.'],
      ['Sessions', 'A random session ID is kept in an HttpOnly, Secure, SameSite=Lax cookie. The matching session record is stored server-side in KV for up to 30 days and can include your public profile, a browser/device description, creation time and expiry time. Signing out revokes the current session. Sign out all devices revokes your listed sessions.'],
      ['Guest data', 'As a guest, interface preferences may be stored in your browser local storage. Guest preferences are not an account and are not synced. Clearing browser storage removes them.'],
      ['Public API and MCP', 'The public API, program pages, changes feed, llms.txt and MCP tools are read-only and publish visible program directory data only. They do not expose accounts, notes, drafts, reports or other per-user data. Hidden or flagged programs are excluded from public responses except for anonymous aggregate counts.'],
      ['Export, import and deletion', 'Signed-in users can export their profile as JSON, import a backup from the same account, and delete their stored profile data from the dashboard or Privacy Center. JSON backups are plain text and are not encrypted, so keep exported files private. Deleting profile data removes the stored profile copy; it does not delete your Google, GitHub or X account.'],
      ['Retention and security', 'Account profile data is kept until you delete it or the service is discontinued. Sessions expire after 30 days or sooner when revoked. Access to a profile requires the matching signed-in session, and public responses are separated from private account data. No online service can guarantee absolute security.'],
      ['Third parties', 'Google, GitHub and X process sign-in under their own policies. Vercel hosts the site and Vercel KV (Upstash Redis) stores account data. Official program links lead to third-party sites with their own privacy policies. We do not sell personal data.'],
      ['Changes and contact', 'This policy may change as the service changes. The date above shows the latest version. Questions can be raised through the Timtamz Bounty Tracker GitHub repository linked from the project.'],
    ],
    terms: [
      ['Using the service', 'By using Timtamz Bounty Tracker, you agree to these Terms of Service and the Privacy Policy. The service is a directory and personal tracking notebook for self-hosted bug bounty programs. It is not a report-submission platform, hacking tool, employer, escrow service or guarantor of payment.'],
      ['No testing permission', 'A listing grants no permission to test any system. Before acting, read the official program policy and confirm scope, safe harbour, identity or KYC requirements, disclosure rules and report contact yourself. You are responsible for having authorization for every test you perform and for obeying applicable law and program rules.'],
      ['Directory information', 'Program rewards, scope, status, contacts and dates can change or contain errors. Scores are organizational aids based on published information; they do not guarantee safety, eligibility, acceptance or payment. Unknown KYC never means KYC is not required. Hidden or flagged listings may be withheld or shown only as aggregate counts.'],
      ['Your account and content', 'You are responsible for your Google, GitHub or X account and for the notes, drafts and records you save. Keep confidential vulnerability details, credentials, private keys and personal data out of the tracker unless you accept the risk of storing them. Export backups are plain-text JSON and are your responsibility after download.'],
      ['Acceptable use', 'Do not abuse, overload, scrape in a way that harms availability, bypass access controls, impersonate others, upload unlawful content, or use the service to plan unauthorized access. Public API and MCP use must respect rate limits and credit requirements stated in the API documentation.'],
      ['Availability and changes', 'The service may change, pause or end at any time. Features, program data, API responses and these terms may be updated. Continued use after an update means you accept the updated terms.'],
      ['No warranty and liability', 'The service is provided as is, without warranties of accuracy, availability, fitness for a purpose or payment by any program. To the extent permitted by law, Timtamz is not liable for losses arising from reliance on directory data, unauthorized testing, third-party program decisions, lost backups or service interruptions.'],
      ['Privacy', 'The Privacy Policy explains the public-profile-only sign-in, KV account storage, 30-day sessions, export and deletion controls, and the read-only public API.'],
    ],
  },
  id: {
    privacyTitle: 'Kebijakan Privasi',
    termsTitle: 'Persyaratan Layanan',
    updated: 'Terakhir diperbarui',
    back: 'Kembali ke Timtamz Bounty Tracker',
    tagline: 'Program bug bounty self-hosted, dipantau dalam satu buku catatan.',
    language: 'Bahasa',
    privacy: [
      ['Apa itu Timtamz Bounty Tracker', 'Timtamz Bounty Tracker adalah direktori dan buku catatan pribadi untuk program bug bounty self-hosted. Kamu bisa melihat program sebagai tamu. Masuk hanya menambahkan program tersimpan, status, catatan, draf, catatan laporan, preferensi, dan progres pribadi yang tersinkron ke akunmu.'],
      ['Masuk dan profil publik saja', 'Masuk menggunakan OAuth Google, GitHub, atau X (Twitter). Kami hanya membaca profil publikmu: provider, ID akun, nama tampilan, username bila tersedia, dan avatar. Kami tidak meminta email, repository, akses posting, follow, atau pesan langsung. Token akses provider dipakai sekali untuk membaca profil publik itu dan tidak disimpan.'],
      ['Data yang disimpan di KV', 'Untuk akun yang masuk, data profilmu disimpan di Vercel KV (Upstash Redis) dengan key yang terikat pada provider dan ID akunmu. Isinya dapat mencakup program tersimpan, status pribadi dan riwayat status, catatan, bookmark, tampilan favorit, draf laporan, catatan pelacak laporan, pengingat, catatan penghasilan yang kamu masukkan, item sampah, dan preferensi antarmuka. Jangan masukkan kata sandi, private key, detail kerentanan rahasia, atau rahasia lain.'],
      ['Sesi', 'ID sesi acak disimpan dalam cookie HttpOnly, Secure, SameSite=Lax. Catatan sesi pasangannya disimpan di server dalam KV hingga 30 hari dan dapat mencakup profil publikmu, deskripsi browser/perangkat, waktu dibuat, dan waktu kedaluwarsa. Keluar mencabut sesi saat ini. Keluar dari semua perangkat mencabut sesi yang terdaftar.'],
      ['Data tamu', 'Sebagai tamu, preferensi antarmuka dapat disimpan di local storage browsermu. Preferensi tamu bukan akun dan tidak tersinkron. Menghapus penyimpanan browser akan menghapusnya.'],
      ['API publik dan MCP', 'API publik, halaman program, umpan perubahan, llms.txt, dan alat MCP bersifat read-only dan hanya menerbitkan data direktori program yang terlihat. Semuanya tidak mengekspos akun, catatan, draf, laporan, atau data per pengguna lain. Program tersembunyi atau terflag dikeluarkan dari respons publik kecuali jumlah agregat anonim.'],
      ['Ekspor, impor, dan penghapusan', 'Pengguna yang masuk dapat mengekspor profil sebagai JSON, mengimpor cadangan dari akun yang sama, dan menghapus data profil tersimpan dari dasbor atau Pusat Privasi. Cadangan JSON adalah teks biasa dan tidak terenkripsi, jadi jaga file ekspor tetap pribadi. Menghapus data profil menghapus salinan profil tersimpan; itu tidak menghapus akun Google, GitHub, atau X milikmu.'],
      ['Retensi dan keamanan', 'Data profil akun disimpan sampai kamu menghapusnya atau layanan dihentikan. Sesi kedaluwarsa setelah 30 hari atau lebih cepat bila dicabut. Akses ke profil memerlukan sesi masuk yang cocok, dan respons publik dipisahkan dari data akun pribadi. Tidak ada layanan online yang dapat menjamin keamanan mutlak.'],
      ['Pihak ketiga', 'Google, GitHub, dan X memproses masuk berdasarkan kebijakan mereka sendiri. Vercel menghosting situs dan Vercel KV (Upstash Redis) menyimpan data akun. Tautan program resmi menuju situs pihak ketiga dengan kebijakan privasi mereka sendiri. Kami tidak menjual data pribadi.'],
      ['Perubahan dan kontak', 'Kebijakan ini dapat berubah mengikuti perubahan layanan. Tanggal di atas menunjukkan versi terbaru. Pertanyaan dapat diajukan melalui repository GitHub Timtamz Bounty Tracker yang ditautkan dari proyek.'],
    ],
    terms: [
      ['Menggunakan layanan', 'Dengan menggunakan Timtamz Bounty Tracker, kamu menyetujui Persyaratan Layanan dan Kebijakan Privasi ini. Layanan ini adalah direktori dan buku catatan pelacakan pribadi untuk program bug bounty self-hosted. Ini bukan platform pengiriman laporan, alat hacking, pemberi kerja, layanan escrow, atau penjamin pembayaran.'],
      ['Tidak ada izin pengujian', 'Pencantuman program tidak memberi izin menguji sistem apa pun. Sebelum bertindak, baca kebijakan resmi program dan pastikan sendiri scope, safe harbour, persyaratan identitas atau KYC, aturan disclosure, dan kontak pelaporan. Kamu bertanggung jawab memiliki otorisasi untuk setiap pengujian yang kamu lakukan serta mematuhi hukum dan aturan program yang berlaku.'],
      ['Informasi direktori', 'Reward, scope, status, kontak, dan tanggal program dapat berubah atau mengandung kesalahan. Skor adalah bantuan pengorganisasian berdasarkan informasi yang dipublikasikan; skor tidak menjamin keamanan, kelayakan, penerimaan, atau pembayaran. KYC tidak diketahui tidak pernah berarti KYC tidak wajib. Program tersembunyi atau terflag dapat ditahan atau hanya ditampilkan sebagai jumlah agregat.'],
      ['Akun dan kontenmu', 'Kamu bertanggung jawab atas akun Google, GitHub, atau X milikmu serta catatan, draf, dan rekaman yang kamu simpan. Jauhkan detail kerentanan rahasia, kredensial, private key, dan data pribadi dari tracker kecuali kamu menerima risiko menyimpannya. Cadangan ekspor adalah JSON teks biasa dan menjadi tanggung jawabmu setelah diunduh.'],
      ['Penggunaan yang dapat diterima', 'Jangan menyalahgunakan, membebani, melakukan scraping yang merusak ketersediaan, melewati kontrol akses, meniru orang lain, mengunggah konten melanggar hukum, atau menggunakan layanan untuk merencanakan akses tidak sah. Penggunaan API publik dan MCP harus menghormati batas rate dan persyaratan kredit dalam dokumentasi API.'],
      ['Ketersediaan dan perubahan', 'Layanan dapat berubah, dijeda, atau berakhir kapan saja. Fitur, data program, respons API, dan persyaratan ini dapat diperbarui. Penggunaan berkelanjutan setelah pembaruan berarti kamu menerima persyaratan terbaru.'],
      ['Tanpa jaminan dan tanggung jawab', 'Layanan disediakan apa adanya, tanpa jaminan akurasi, ketersediaan, kesesuaian tujuan, atau pembayaran oleh program mana pun. Sejauh diizinkan hukum, Timtamz tidak bertanggung jawab atas kerugian akibat mengandalkan data direktori, pengujian tidak sah, keputusan program pihak ketiga, cadangan hilang, atau gangguan layanan.'],
      ['Privasi', 'Kebijakan Privasi menjelaskan masuk profil publik saja, penyimpanan akun KV, sesi 30 hari, kontrol ekspor dan penghapusan, serta API publik read-only.'],
    ],
  },
};

export function legalLanguage(value) {
  return value === 'id' ? 'id' : 'en';
}

export function legalPage(kind, lang = 'en', base = '') {
  const language = legalLanguage(lang);
  const copy = COPY[language];
  const isPrivacy = kind === 'privacy';
  const title = isPrivacy ? copy.privacyTitle : copy.termsTitle;
  const sections = (isPrivacy ? copy.privacy : copy.terms)
    .map(([heading, text]) => `<section><h2>${esc(heading)}</h2><p>${esc(text)}</p></section>`)
    .join('\n');
  const other = isPrivacy ? 'terms' : 'privacy';
  const otherTitle = isPrivacy ? copy.termsTitle : copy.privacyTitle;
  return `<!DOCTYPE html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Timtamz Bounty Tracker</title>
<meta name="description" content="${esc(title)} — Timtamz Bounty Tracker. ${esc(copy.tagline)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Timtamz Bounty Tracker">
<meta property="og:title" content="${esc(title)} · Timtamz Bounty Tracker">
<meta property="og:description" content="${esc(title)} — Timtamz Bounty Tracker. ${esc(copy.tagline)}">
<meta property="og:image" content="https://timtamz-bounty-tracker.vercel.app/portrait.svg?v=black1">
<meta property="og:image:alt" content="Timtamz Bounty Tracker artwork with Tamz in a black jacket">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://timtamz-bounty-tracker.vercel.app/portrait.svg?v=black1">
<link rel="icon" href="/favicon.svg?v=black1" type="image/svg+xml">
<style>
body{font-family:Nunito,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:repeating-linear-gradient(transparent 0 31px,#7d9b8433 31px 32px),#f3f5ec;color:#24382c;margin:0;padding:24px;line-height:1.65}
main{max-width:860px;margin:0 auto;background:#fffef7;border:1.5px solid #8fae94;border-radius:16px;box-shadow:4px 5px #b9cdbd;padding:28px}
a{color:#38634a}.brand{display:flex;align-items:center;gap:16px;border-bottom:1px dashed #b9cdbd;padding-bottom:18px}
.brand img{width:76px;height:76px;object-fit:contain}
.brand strong{display:block;font-size:clamp(24px,4vw,38px);letter-spacing:-.04em;line-height:1.1}.brand span{color:#5d7264}
.top{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px}.langs{display:flex;gap:8px}
.langs a{border:1px solid #a9c2ad;border-radius:999px;padding:3px 12px;text-decoration:none;background:#fffef7}
.langs a[aria-current="true"]{background:#38634a;color:#fff;border-color:#38634a}
h1{font-size:clamp(34px,6vw,56px);letter-spacing:-.05em;line-height:1.05;margin:24px 0 6px}h2{font-size:21px;margin:28px 0 6px}p{margin:8px 0}.updated{color:#5d7264}
footer{margin-top:32px;border-top:1px dashed #b9cdbd;padding-top:16px;color:#5d7264;display:flex;gap:14px;flex-wrap:wrap}
@media(max-width:560px){body{padding:12px}main{padding:20px}.brand img{width:58px;height:58px}}
</style></head><body><main>
<div class="top"><a href="/">← ${esc(copy.back)}</a><nav class="langs" aria-label="${esc(copy.language)}"><a href="/${kind}?lang=en" ${language === 'en' ? 'aria-current="true"' : ''}>English</a><a href="/${kind}?lang=id" ${language === 'id' ? 'aria-current="true"' : ''}>Indonesia</a></nav></div>
<header class="brand"><img src="/portrait.svg?v=black1" alt="Timtamz"><div><strong>Timtamz Bounty Tracker</strong><span>${esc(copy.tagline)}</span></div></header>
<h1>${esc(title)} · Timtamz Bounty Tracker</h1><p class="updated">${esc(copy.updated)}: <time datetime="${LEGAL_UPDATED}">${LEGAL_UPDATED}</time></p>
${sections}
<footer><span>Timtamz Bounty Tracker</span><a href="/privacy?lang=${language}">${esc(copy.privacyTitle)}</a><a href="/terms?lang=${language}">${esc(copy.termsTitle)}</a><a href="/api">API</a></footer>
</main></body></html>`;
}
