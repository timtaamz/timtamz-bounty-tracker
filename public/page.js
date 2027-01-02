// Translate public page labels only. Do not alter company names, contacts or JSON examples.
const dictionary=new Map(`Changes|Perubahan
Program unavailable|Program tidak tersedia
Programs|Daftar program
Active|Aktif
Paused|Dijeda
Full safe harbour|Safe harbour penuh
Partial safe harbour|Safe harbour sebagian
Unknown safe harbour|Safe harbour tidak diketahui
None safe harbour|Tanpa safe harbour
KYC · Unknown|KYC · Tidak diketahui
KYC · Required|KYC · Diperlukan
KYC · Not required|KYC · Tidak diperlukan
Defined scope|Scope ditentukan
Not defined|Tidak ditentukan
Max reward|Reward maksimum
Undisclosed|Tidak diumumkan
Unknown|Tidak diketahui
Program score|Skor program
Unranked|Tanpa peringkat
Added|Ditambahkan
Last checked|Terakhir diperiksa
Report contact|Kontak laporan
Contact not verified|Kontak belum diverifikasi
Official program URL|URL program resmi
Reward table|Tabel reward
Privacy Policy|Kebijakan Privasi
Terms of Service|Persyaratan Layanan
Directory only. Check the official program policy before acting; listing grants no testing permission.|Hanya direktori. Periksa kebijakan resmi sebelum bertindak. Entri ini tidak memberikan izin pengujian.
New program|Program baru
Reward changed|Reward berubah
No changes recorded yet.|Belum ada perubahan tercatat.
Endpoints|Daftar endpoint
Example|Contoh
Optional query, min_reward (USD only), format=compact omits the legacy programs alias. Visible programs, stats, anonymous flag counts, changes|Parameter opsional query dan min_reward (khusus USD). format=compact menghilangkan alias programs. Program publik, statistik, jumlah penanda anonim dan perubahan
One visible program (404 if unknown or hidden)|Satu program publik (404 jika tidak dikenal atau disembunyikan)
Changes; days 1–365, type new, reward or paused|Perubahan menurut days dan type
MCP server info|Informasi server MCP
MCP JSON-RPC tools: search_programs(query, min_reward), get_program(slug), list_new(days=7). Rate limit 60/minute per IP.|Alat MCP JSON-RPC: search_programs(query, min_reward), get_program(slug), list_new(days=7). Batas 60/menit per IP.
Machine-readable summary|Ringkasan untuk mesin
RSS feed of changes|Umpan RSS perubahan
Shareable program page|Halaman program untuk dibagikan
Errors:|Kesalahan:
invalid input,|masukan tidak valid,
program unavailable,|program tidak tersedia,
rate limit (MCP). Dates are UTC. Rewards keep their published currency; unknown KYC never means KYC is not required.|batas permintaan MCP. Tanggal dalam UTC. Reward mengikuti mata uang asli. KYC tidak diketahui bukan berarti KYC tidak diperlukan.
Read-only public API for Timtamz Bounty Tracker. Responses are JSON with a|API publik hanya-baca untuk Timtamz Bounty Tracker. Respons JSON berisi
timestamp,|berupa waktu,
flags and a|berupa penanda dan
field. Hidden/flagged programs are never included; only aggregate counts are published. No per-user data is exposed. Credit required:|berupa atribusi. Program tersembunyi dikecualikan. Hanya jumlah agregat yang tersedia. Data pribadi tidak ditampilkan. Wajib mencantumkan sumber:`.split('\n').map(line=>line.split('|')))
for(const [k,v] of Object.entries({'Eligibility':'Syarat peserta','Policy source':'Sumber kebijakan','Payment evidence':'Bukti pembayaran','No public payment evidence recorded.':'Belum ada bukti pembayaran publik.','Observed policy changes':'Perubahan kebijakan yang teramati','Deposit · Unknown':'Deposit · Tidak diketahui','Countries · Unknown':'Negara · Tidak diketahui'}))dictionary.set(k,v)
const langButton=document.getElementById('language'),themeButton=document.getElementById('theme')
let id=false,dark=matchMedia('(prefers-color-scheme:dark)').matches
try{const prefs=JSON.parse(localStorage.getItem('tt.public.appearance'));if(prefs){id=prefs.lang==='id';dark=!!prefs.dark}}catch{}
const tree=document.createTreeWalker(document.querySelector('main'),NodeFilter.SHOW_TEXT)
const labels=[]
while(tree.nextNode()){
 const n=tree.currentNode
 if(n.parentElement.closest('pre,code,button,[translate=no]'))continue
 const key=n.data.trim().replace(/\s+/g,' ')
 const translated=dictionary.get(key)||
  (key.startsWith('Countries · ')?key.replace('Countries · ','Negara · ').replace('Worldwide','Seluruh dunia').replace('Only ','Hanya ').replace('Except ','Kecuali '):null)||
  (key.startsWith('Deposit · ')?key.replace('Not required','Tidak diperlukan').replace('Required','Diperlukan'):null)||
  ({__proto__:null,'Policy source ↗':'Sumber kebijakan ↗','Recipient ↗':'Penerima ↗','Publisher ↗':'Penyelenggara ↗'})[key]||
  (key.startsWith('New programs, reward changes')?key.replace(/^[^(]+/,'Program baru, perubahan reward, dan program dijeda dari snapshot terbaru '):
  key.startsWith('Changes; days')?'Perubahan berdasarkan days (1–365) dan type (new, reward, paused)':
  key.includes(' · Snapshot:')?key.replace('fallback','cadangan').replace('stale','lama'):null)
 if(translated)labels.push([n,n.data,n.data.replace(n.data.trim(),translated)])
}
function paint(){
 document.documentElement.lang=id?'id':'en'
 document.documentElement.classList.toggle('dark',dark)
 for(const [n,en,indonesia] of labels)n.data=id?indonesia:en
 for(const a of document.querySelectorAll('footer a'))a.search='?lang='+(id?'id':'en')
 langButton.textContent=id?'English':'Indonesia'
 themeButton.textContent=id?(dark?'Mode terang':'Mode gelap'):(dark?'Light mode':'Dark mode')
}
function saveAppearance(){
 try{localStorage.setItem('tt.public.appearance',JSON.stringify({lang:id?'id':'en',dark}))}catch{}
 paint()
}
langButton.onclick=()=>{id=!id;saveAppearance()}
themeButton.onclick=()=>{dark=!dark;saveAppearance()}
paint()
