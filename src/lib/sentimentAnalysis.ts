// Rule-based sentiment analysis for social comments (Indonesian + English). Runs in the browser on the stored
// comment text, so it applies to every comment already synced and needs no extra API or key.
// It is a lexicon model with negation, intensifiers, emoji and spam detection: good for tracking trends and
// finding complaints, but it cannot read sarcasm. The UI says so.

import { EXTRA_PHRASES, EXTRA_WORDS } from './sentimentLexiconExtra';

export type SentimentLabel = 'positive' | 'neutral' | 'negative' | 'question' | 'spam';

export interface SentimentResult {
  label: SentimentLabel;
  /** -1 (very negative) … +1 (very positive). */
  score: number;
  /** Lexicon words that drove the score, used for the "topics" chips. */
  positiveHits: string[];
  negativeHits: string[];
}

const POSITIVE_BASE: Record<string, number> = {
  bagus: 1, keren: 1, mantap: 1, mantab: 1, makasih: 1, terimakasih: 1, suka: 1, hebat: 1, sukses: 1, semangat: 1,
  top: 1, jos: 1, juara: 1, inspiratif: 1, bermanfaat: 1, membantu: 1, informatif: 1, lengkap: 1, jelas: 1, rapi: 1,
  baik: 1, alhamdulillah: 1, barakallah: 1, barokallah: 1, masyaallah: 1, mashaallah: 1, aamiin: 1, amin: 1,
  selamat: 1, congrats: 1, love: 1, great: 1, good: 1, nice: 1, wow: 1, salut: 1, berkah: 1, favorit: 1,
  recommended: 1, ramah: 1, profesional: 1, cepat: 1, mudah: 1, helpful: 1, thanks: 1, thank: 1, thx: 1,
  senang: 1, bangga: 1, positif: 1, istimewa: 1, memuaskan: 1, puas: 1, solutif: 1, kece: 1, oke: 0.5, ok: 0.5,
  luarbiasa: 2, terbaik: 2, sempurna: 2, amazing: 2, awesome: 2, excellent: 2, best: 2, perfect: 2, fantastis: 2,
  outstanding: 2, bravo: 2,
};

const NEGATIVE_BASE: Record<string, number> = {
  jelek: 1, buruk: 1, kecewa: 1, lambat: 1, lemot: 1, ribet: 1, susah: 1, sulit: 1, rusak: 1, error: 1,
  eror: 1, gagal: 1, bug: 1, mahal: 1, zonk: 1, payah: 1, bosan: 1, bosen: 1, keluhan: 1, komplain: 1, protes: 1,
  marah: 1, kesal: 1, sebel: 1, bad: 1, slow: 1, broken: 1, fake: 1, useless: 1, hilang: 1, bingung: 1, ngawur: 1,
  mengecewakan: 1, disappointing: 1, disappointed: 1, problem: 1, masalah: 1, telat: 1, macet: 1,
  salah: 1, kurang: 1, miris: 1, prihatin: 1, tidakjelas: 1, ruwet: 1, berbelit: 1, pungli: 2, korupsi: 2,
  parah: 2, sampah: 2, bodoh: 2, goblok: 2, tolol: 2, benci: 2, hoax: 2, hoaks: 2, bohong: 2, tipu: 2, menipu: 2,
  nipu: 2, penipuan: 2, penipu: 2, scam: 2, worst: 2, terrible: 2, awful: 2, hate: 2, diskriminasi: 2, bangsat: 2,
  anjing: 2, brengsek: 2, najis: 2, memalukan: 2, mengerikan: 2,
};


/** Builds { word: weight } entries from a space-separated list. */
function expand(weight: number, list: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of list.split(/\s+/)) if (w) out[w] = weight;
  return out;
}

export const POSITIVE: Record<string, number> = {
  ...POSITIVE_BASE,
  ...expand(1, 'mantul sip asik asyik seru cakep cantik indah elok ganteng apik ciamik luhur terpuji terhormat hormat kagum takjub terkesan terpesona menginspirasi inspirasi memotivasi motivasi termotivasi menyemangati bersemangat antusias optimis optimistis bahagia gembira riang ceria lega tenang nyaman aman damai sejahtera makmur maju berkembang unggul unggulan berprestasi prestasi pemenang menang lulus berhasil tercapai terwujud bermutu berkualitas kualitas kompeten handal andal tangguh tanggap sigap responsif santun sopan bijak bijaksana adil jujur amanah transparan akuntabel kredibel terpercaya dipercaya tepat akurat relevan efektif efisien praktis simpel sederhana gampang lancar mulus jernih lugas ringkas komprehensif mendetail detail bernas edukatif mendidik bermakna bernilai berharga manfaat berguna penting dibutuhkan diperlukan ditunggu menarik memikat mengagumkan membanggakan menakjubkan memukau mempesona menyenangkan menghibur menggembirakan mengharukan menyentuh terharu haru apresiasi mengapresiasi dukung mendukung support dukungan setuju sepakat sependapat benar betul rekomendasi merekomendasikan layak pantas patut ditiru teladan panutan lanjutkan gaspol gaskeun jaya jayalah kompak solid guyub rukun bersatu sinergi kolaborasi kreatif inovatif orisinal unik segar fresh modern kekinian joss jozz markotop gokil dewa sultan subhanallah subhanalloh masyaalloh hamdalah alhamdulilah jazakallah jazakumullah barakallahu barokah karomah mubarak istiqomah istiqamah khusyuk sholeh saleh salih sholihah shalihah ikhlas tawadhu mendoakan doa rahmat rahmah ridho sae becik ayu mantep brilliant superb wonderful beautiful lovely impressive inspiring informative useful valuable congratulations kudos proud happy glad grateful appreciate appreciated thankful recommend enjoy enjoyed delightful clear clean smooth fast quick reliable friendly supportive genius legend'),
  ...expand(2, 'luar-biasa terbaik memukau istimewa spektakuler fenomenal megah gemilang cemerlang magnificent stunning phenomenal flawless exceptional remarkable'),
  ...expand(1, 'mumpuni piawai lihai ahli pakar mahir terampil cerdas pintar pandai cerdik tekun rajin gigih ulet disiplin konsisten komitmen berdedikasi dedikasi loyal setia tulus dermawan peduli perhatian empati simpati welas kasih cinta mencintai tercinta harmonis toleran toleransi inklusif merdeka mandiri berdaya memberdayakan pemberdayaan tercerahkan mencerahkan pencerahan mencerdaskan cerdaskan berwawasan wawasan kemajuan terdepan terkemuka ternama populer diminati digemari disukai dicintai diidolakan idola ikon inspirator gercep kilat ringan stabil kokoh tertata terstruktur sistematis terorganisir terorganisasi bersih higienis asri estetik estetis artistik aesthetic elegan anggun mewah premium berkelas syukur bersyukur mensyukuri syukurlah trimakasih trims tks makasi matursuwun nuhun suwun maturnuwun cucok cocok sesuai pas bagoes kerenlah terbantu tercerdaskan bismillah doakan didoakan fantastic fabulous gorgeous adorable cool sweet neat epic legendary masterpiece classy elegant stylish solid strong powerful effective efficient insightful educational enlightening motivating uplifting heartwarming touching moving thoughtful respect respectful admire admired adore loved loving enjoyable pleasant thankyou tysm ty goodjob welldone cheers bless blessed blessing godbless hooray yay'),
  ...expand(0.5, 'lumayan baguslah moga semoga insyaallah inshaallah boleh'),
  ...expand(2, 'spektakuler fenomenal gemilang cemerlang magnificent stunning phenomenal flawless exceptional remarkable'),
};

export const NEGATIVE: Record<string, number> = {
  ...NEGATIVE_BASE,
  ...expand(1, 'lelet lamban lola ngelag lag hang ngadat galat crash glitch kendala hambatan gangguan trouble kacau berantakan semrawut amburadul ruwet njlimet rumit membingungkan membosankan monoton hambar garing basi usang ketinggalan kuno jadul mundur merosot menurun anjlok jeblok bobrok bangkrut rugi kerugian merugikan dirugikan mubazir percuma menyesal sesal penyesalan keberatan memberatkan menyulitkan mempersulit dipersulit menyusahkan repot merepotkan cape capek kesel jengkel dongkol geram murka emosi muak jijik ilfeel ilfil menjijikkan memuakkan menyebalkan menjengkelkan mengesalkan tercela curang kecurangan nepotisme kolusi suap gratifikasi korup manipulasi memanipulasi menyesatkan sesat fitnah memfitnah provokasi provokator kebohongan pembohong dusta berdusta palsu gadungan ilegal melanggar pelanggaran keliru kekeliruan kesalahan lebay norak murahan cemen lembek lemah loyo apatis cuek acuh abai mengabaikan diabaikan dicuekin dikacangin ghosting amatir asalasalan seenaknya arogan sombong angkuh congkak kasar biadab bejat zalim dzalim aniaya menindas penindasan bullying perundungan kekerasan ancaman mengancam teror bahaya berbahaya mengkhawatirkan memprihatinkan ironis tragis menyedihkan sedih duka frustrasi frustasi stres stress depresi trauma khawatir cemas resah gelisah panik curiga mencurigakan janggal ganjil absurd konyol sinting idiot dungu bego bloon pekok jancok jancuk asu kampret kampungan sialan sial keparat bajingan setan iblis laknat terkutuk munafik sotoy elek ngelu ripoff sucks stupid ridiculous pathetic horrible disgusting annoying frustrating waste lazy rude unfair corrupt liar lie lies cheat cheating fraud toxic mess chaos crash laggy'),
  ...expand(2, 'jahat kejam sadis keji bengis licik culas picik rakus serakah tamak zalim fasik'),
  ...expand(0.5, 'aneh ganjil'),
  ...expand(1, 'hancur remuk runtuh kegagalan kemunduran buntu mentok stagnan stuck tersendat tersumbat terhambat terlambat tertunda ditunda molor ngaret delay delayed diblokir blokir dibatalkan batal pembatalan dibatalin cancel canceled dibekukan kritikan aduan pengaduan ngeluh mengeluh dikeluhkan kekurangan kurangnya minimnya kelamaan kotor jorok bau busuk menjijikan hina menghina penghinaan melecehkan pelecehan rasis rasisme intoleran intoleransi rawan berisiko kw abal pencurian mencuri maling copas plagiat plagiarisme menjiplak jiplak ngejiplak malas males ogah enggan nyesel nyesal bete badmood sumpek suntuk jenuh jengah gerah risih risi ampas cringe pansos caper pencitraan mangkrak terbengkalai terlantar telantar menelantarkan diterlantarkan kumuh roboh bocor retak ambruk wrong fail failed failure poor boring confusing confused disaster nonsense garbage trash shame shameful disgrace disrespect unprofessional unacceptable unhappy upset angry mad sad regret bugs bugged buggy expensive overpriced scammer misleading misinformation disinformation propaganda biased bias harassment abuse abusive violence violent threat hateful judes jutek ketus galak'),
  ...expand(0.5, 'kritik minim terbatas alay sok drama kontroversi kontroversial'),
};

/** Common stretched/misspelled forms ("kerenn", "alhamdulilah"): letters repeated twice are collapsed on both sides. */
const dedupe = (w: string) => w.replace(/(.)\1+/g, '$1');
function buildDedupMap(map: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [w, v] of Object.entries(map)) {
    const d = dedupe(w);
    if (d !== w && !(d in map) && !(d in out)) out[d] = v;
  }
  return out;
}
function parseEntries(packed: string): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (const item of packed.split('|')) {
    const i = item.lastIndexOf(':');
    if (i <= 0) continue;
    const w = Number(item.slice(i + 1));
    if (Number.isFinite(w)) out.push([item.slice(0, i), w]);
  }
  return out;
}

// Words from the imported CSV lexicon (kamus_sentimen_indonesia_viral_2026): the hand-tuned entries above win on conflict.
for (const [word, weight] of parseEntries(EXTRA_WORDS)) {
  if (!weight || word in POSITIVE || word in NEGATIVE) continue;
  if (weight > 0) POSITIVE[word] = weight;
  else NEGATIVE[word] = -weight;
}

const POSITIVE_DEDUP = buildDedupMap(POSITIVE);
const NEGATIVE_DEDUP = buildDedupMap(NEGATIVE);
const lookup = (map: Record<string, number>, dedupMap: Record<string, number>, t: string): number =>
  map[t] ?? dedupMap[dedupe(t)] ?? (dedupe(t) in map ? map[dedupe(t)] : 0);

// Multi-word phrases are checked on the raw text first and removed so single words are not counted twice.
const NEGATIVE_PHRASES = [
  'tidak bisa', 'tak bisa', 'gak bisa', 'ga bisa', 'nggak bisa', 'ngga bisa', 'gabisa', 'belum bisa',
  'tidak dapat', 'tidak jelas', 'gak jelas', 'ga jelas', 'nggak jelas', 'ngga jelas', 'tidak puas', 'gak puas',
  'tidak sesuai', 'gak sesuai', 'ga sesuai', 'tidak ada respon', 'tidak dibalas', 'gak dibalas', 'ga dibalas',
  'tidak ada kabar', 'kapan beres', 'tidak responsif', 'tidak profesional', 'tidak ramah', 'pelayanan buruk',
  'not working', 'does not work', "doesn't work", 'not good', 'no response',
  'tidak transparan', 'kurang transparan', 'tidak adil', 'tidak peduli', 'tidak tanggap', 'tidak ada tindak lanjut',
  'tidak ada kejelasan', 'tidak merata', 'salah sasaran', 'tidak tepat sasaran', 'tidak masuk akal', 'buang waktu',
  'buang-buang waktu', 'sia-sia', 'sia sia', 'sayang sekali', 'sayangnya', 'tidak berguna', 'tak berguna', 'tidak bermanfaat',
  'tidak sesuai harapan', 'jauh dari harapan', 'pilih kasih', 'kurang ajar', 'tidak bertanggung jawab', 'lepas tangan',
  'cuci tangan', 'tidak bisa diakses', 'tidak bisa dibuka', 'tidak bisa login', 'gagal login', 'susah login', 'link mati',
  'link error', 'error terus', 'lambat respon', 'lambat banget', 'pelayanan lambat', 'ora iso', 'ora apik', 'mboten saged',
  'force close', 'not responding', 'waste of time', 'rip off', 'poor service', 'bad service', 'tidak ada solusi',
  'tidak ada jawaban', 'tidak ada balasan', 'tidak dihiraukan', 'tidak digubris', 'tidak digubris', 'tidak akurat',
  'tidak relevan', 'tidak valid', 'tidak rapi', 'tidak etis', 'kurang bermanfaat', 'kurang jelas', 'kurang tepat',
  'kurang profesional', 'kurang responsif', 'kurang memuaskan', 'kurang informatif', 'kapan diperbaiki', 'tolong diperbaiki',
  'mohon diperbaiki', 'harus diperbaiki', 'perlu diperbaiki', 'perlu dibenahi', 'harus dibenahi', 'mohon dibenahi',
  'belum jelas', 'belum lengkap', 'belum update', 'tidak update', 'belum diperbarui', 'tidak diperbarui', 'lama banget', 'terlalu lama',
  'lama sekali', 'kok lama', 'kok susah', 'cari muka', 'tidak tepat guna', 'tidak terurus', 'tidak ada perubahan',
  'tidak ada perkembangan', 'tidak ada kemajuan', 'tidak ada transparansi', 'tidak ada pertanggungjawaban', 'mark up', 'mark-up',
  'sakit hati', 'bad mood', 'kecewa berat', 'sangat kecewa', 'sungguh disayangkan', 'disayangkan', 'segera ditindak',
  'tolong ditindak', 'harus ditindak', 'usut tuntas', 'akan saya laporkan', 'akan kami laporkan', 'saya laporkan', 'kami laporkan',
  'tidak manusiawi', 'tidak beretika', 'tidak beradab', 'tidak tahu malu', 'tak tahu malu', 'gak tau malu', 'nggak tau malu',
  'tidak tahu diri', 'gak punya malu', 'lempar tanggung jawab', 'saling lempar', 'pura-pura', 'pura pura', 'omong kosong',
  'janji palsu', 'bohong terus', 'dibiarkan begitu saja', 'tidak dianggap', 'tidak dihargai', 'tidak menghargai',
  'tidak menghormati', 'tidak sopan', 'kurang sopan', 'kurang ramah', 'perlu perbaikan', 'jangan dipercaya',
  'jangan percaya', 'hati-hati penipuan', 'awas penipuan', 'bukan solusi', 'bukan jawaban', 'tidak ada manfaat',
];
const POSITIVE_PHRASES = [
  'luar biasa', 'mantap jiwa', 'terima kasih', 'thank you', 'good job', 'well done', 'barakallah fiik', 'sangat membantu',
  'semoga berkah', 'semoga sukses', 'semoga lancar', 'semoga bermanfaat', 'semoga istiqomah', 'semoga selalu', 'jazakallah khairan',
  'jazakumullahu khairan', 'jazakallahu khairan', 'barakallahu fiikum', 'barakallahu fiik', 'matur nuwun', 'hatur nuhun',
  'makasih banyak', 'terima kasih banyak', 'sukses selalu', 'sukses terus', 'maju terus', 'mantap betul', 'salam hormat',
  'salam sukses', 'salam literasi', 'sangat bermanfaat', 'sangat informatif', 'sangat bagus', 'sangat menginspirasi',
  'senang sekali', 'tetap semangat', 'selamat ya', 'selamat atas', 'selamat kepada', 'good luck', 'keep it up', 'great job',
  'thank you so much', 'thanks a lot', 'sangat puas', 'sangat senang', 'sangat berkesan', 'tepat sasaran', 'sesuai harapan',
  'pelayanan baik', 'pelayanan ramah', 'pelayanan cepat', 'respon cepat', 'respon baik', 'sangat jelas', 'mudah dipahami',
  'mudah dimengerti', 'mudah dipakai', 'mudah digunakan', 'mudah diakses', 'terus berkarya', 'teruslah berkarya',
  'sehat selalu', 'panjang umur', 'barakallah', 'baarakallah',
  'tepat waktu', 'sesuai jadwal', 'sesuai kebutuhan', 'sesuai target', 'memenuhi harapan', 'melebihi harapan', 'di atas harapan',
  'keren abis', 'kece abis', 'mantap abis', 'mantul banget', 'gak ada obat', 'nggak ada obat', 'ga ada obat', 'the best', 'all the best',
  'salam sehat', 'salam sejahtera', 'salam semangat', 'selamat bertugas', 'selamat berjuang', 'selamat berkarya', 'turut bangga',
  'ikut bangga', 'ikut senang', 'turut senang', 'turut mendoakan', 'turut berbahagia', 'ditunggu karya', 'ditunggu kelanjutannya',
  'ditunggu update', 'lanjut terus', 'terus berinovasi', 'terus berprestasi', 'terus maju', 'makin maju', 'makin keren',
  'makin mantap', 'semakin baik', 'semakin maju', 'semakin keren', 'semakin berkembang', 'jadi lebih baik', 'lebih baik lagi',
  'sangat apresiasi', 'sangat mengapresiasi', 'sangat terbantu', 'terbantu sekali', 'sangat lengkap', 'sangat detail',
  'sangat rapi', 'sangat profesional', 'sangat ramah', 'sangat cepat', 'sangat responsif', 'sangat direkomendasikan',
  'highly recommended', 'must try', 'worth it', 'love it', 'love this', 'so good', 'so nice', 'so proud', 'very good',
  'very nice', 'very helpful', 'thank u', 'thanks so much', 'many thanks', 'big thanks', 'well said', 'nice one', 'nice work',
  'good work', 'great work', 'great content', 'great info', 'keep going', 'proud of', 'congratulations on',
];

const phraseKey = (p: string) => p.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Every phrase with its weight, longest first so "sangat tidak puas" is taken before "tidak puas". Hand-written phrases
 * score ±2; CSV phrases carry their own weight (0 = neutral expression that is only removed from the text).
 */
const PHRASE_TABLE: Array<[string, number]> = (() => {
  const table = new Map<string, number>();
  for (const p of NEGATIVE_PHRASES) table.set(phraseKey(p), -2);
  for (const p of POSITIVE_PHRASES) if (!table.has(phraseKey(p))) table.set(phraseKey(p), 2);
  for (const [p, w] of parseEntries(EXTRA_PHRASES)) if (!table.has(phraseKey(p))) table.set(phraseKey(p), w);
  return [...table.entries()].sort((a, b) => b[0].length - a[0].length);
})();

const isWordChar = (c: string | undefined) => !!c && /[a-z0-9']/.test(c);

/** Index of `phrase` in `text` as a whole word/phrase (not inside another word), or -1. */
function findPhrase(text: string, phrase: string): number {
  let idx = text.indexOf(phrase);
  while (idx !== -1) {
    if (!isWordChar(text[idx - 1]) && !isWordChar(text[idx + phrase.length])) return idx;
    idx = text.indexOf(phrase, idx + 1);
  }
  return -1;
}

const NEGATORS = new Set([
  'tidak', 'tak', 'bukan', 'nggak', 'ngga', 'gak', 'ga', 'belum', 'jangan', 'no', 'not', 'never', 'tanpa', 'enggak', 'engga',
  'ndak', 'nda', 'kagak', 'gk', 'tdk', 'tiada', 'bkn', 'ora', 'mboten', 'boten', 'dont', 'doesnt', 'isnt', 'wasnt', 'cant',
]);
const INTENSIFIERS = new Set([
  'banget', 'bgt', 'bngt', 'sekali', 'sangat', 'amat', 'sungguh', 'benar-benar', 'bener', 'beneran', 'very', 'so', 'really',
  'super', 'terlalu', 'extremely', 'totally', 'abis', 'abisss', 'parah', 'bangeet',
]);

const POSITIVE_EMOJI = [
  '🕋', '🌸', '🌺', '🌷', '🍀', '🌻', '🦋', '🎈', '🎁', '🏅', '😍', '❤', '👍', '👏', '🔥', '🙏', '😊', '🥰', '💯', '✨', '🤩', '😘', '💪', '🙌', '😁', '😄', '💖', '🤲', '🌟',
  '😉', '🙂', '☺', '😇', '🤗', '😻', '👌', '🤝', '🎉', '🥳', '🏆', '🌹', '💐', '💕', '💗', '💓', '💝', '🫶', '🤍', '💚',
  '💙', '🧡', '💛', '✅', '⭐', '🎊', '👑', '🕌', '🥇', '🎓', '📚',
];
const NEGATIVE_EMOJI = ['😡', '😠', '👎', '🤬', '😤', '😞', '😒', '🤮', '💩', '😢', '😩', '😫', '😖', '😣', '🙄', '😑', '😔', '😟', '😰', '😱', '💔', '🤦', '👿', '😾', '🖕', '🤢', '🙁', '☹', '😕', '😓', '😥', '😪', '💢', '🤡', '🗑'];

const QUESTION_START =
  /^(kapan|dimana|di mana|berapa|gimana|gmn|bagaimana|apakah|apa|siapa|kenapa|knp|mengapa|kok|bisa|boleh|ada|adakah|bolehkah|bisakah|permisi|numpang tanya|mau tanya|izin bertanya|ijin bertanya|where|when|how|what|why|who|can|is|are|do|does)\b/i;
const QUESTION_ANY =
  /\b(minta link|minta info|info(?:rmasi)? (?:dong|lebih|lanjut)|cara (?:daftar|mendaftar|ikut)|link (?:daftar|pendaftaran)|pendaftaran|syarat|jadwal|harga|biaya|kontak|nomor|alamat|lokasi|tolong info|mohon info|bisa minta|boleh minta|minta tolong|ada yang tahu|ada yang tau|min\b.*\b(?:dong|ya\?)|cara (?:mengisi|mengakses|login|masuk|mengajukan|mengurus|menghubungi|mendapatkan|mengunduh|download)|link (?:download|unduh|materi|zoom|youtube)|kapan (?:dibuka|ditutup|diumumkan|dimulai|selesai)|minta (?:file|materi|contoh|template|format|panduan|petunjuk)|juknis|petunjuk teknis)\b/i;

const SPAM_PATTERNS = [
  /https?:\/\//i, /\bwww\./i, /\b(?:wa\.me|t\.me|bit\.ly|linktr\.ee)\b/i, /\b(?:cek|check|lihat|visit) (?:bio|profil|profile)\b/i,
  /\b(?:follow ?back|fb ?back|f4f|l4l|sfs|followers? murah|jasa followers?|beli followers?)\b/i,
  /\b(?:slot|gacor|judi|togel|maxwin|deposit|pinjol|pinjaman cepat|investasi cepat|trading profit|jackpot|casino)\b/i,
  /\b(?:dm|chat) (?:me|aku|saya|kami) (?:for|untuk|buat)\b/i, /\b(?:whatsapp|wa) ?:? ?\+?\d{8,}/i, /\+?\d{11,}/,
];

function collapseRepeats(s: string): string {
  return s.replace(/([a-z])\1{2,}/g, '$1');
}

function normalize(text: string): string {
  return collapseRepeats(text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, ''));
}

function countEmoji(text: string, list: string[]): number {
  let n = 0;
  for (const e of list) {
    let idx = text.indexOf(e);
    while (idx !== -1) {
      n += 1;
      idx = text.indexOf(e, idx + e.length);
    }
  }
  return n;
}

const analysisCache = new Map<string, SentimentResult>();

export function analyzeSentiment(rawText: string): SentimentResult {
  const key = rawText || '';
  const cached = analysisCache.get(key);
  if (cached) return cached;
  const result = analyzeUncached(key);
  if (analysisCache.size > 30000) analysisCache.clear();
  analysisCache.set(key, result);
  return result;
}

function analyzeUncached(rawText: string): SentimentResult {
  const text = (rawText || '').trim();
  if (!text) return { label: 'neutral', score: 0, positiveHits: [], negativeHits: [] };

  for (const re of SPAM_PATTERNS) {
    if (re.test(text)) return { label: 'spam', score: 0, positiveHits: [], negativeHits: [] };
  }

  let work = normalize(text);
  const positiveHits: string[] = [];
  const negativeHits: string[] = [];
  let sum = 0;

  work = work.replace(/([a-z0-9])-(?=[a-z0-9])/g, '$1 ').replace(/[ \t]+/g, ' ');
  for (const [phrase, weight] of PHRASE_TABLE) {
    let idx = findPhrase(work, phrase);
    while (idx !== -1) {
      sum += weight;
      if (weight > 0) positiveHits.push(phrase);
      else if (weight < 0) negativeHits.push(phrase);
      work = `${work.slice(0, idx)} ${work.slice(idx + phrase.length)}`;
      idx = findPhrase(work, phrase);
    }
  }

  const isLexicon = (w: string) => lookup(POSITIVE, POSITIVE_DEDUP, w) !== 0 || lookup(NEGATIVE, NEGATIVE_DEDUP, w) !== 0;
  // Negation, intensifiers and the "negator + word" window never cross punctuation: in "enggak bagus, mengecewakan"
  // only "bagus" is negated.
  for (const clause of work.split(/[,.;:!?\n()]+/)) {
    const tokens = clause.split(/[^a-z0-9']+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const posW = lookup(POSITIVE, POSITIVE_DEDUP, t);
      const negW = posW ? 0 : lookup(NEGATIVE, NEGATIVE_DEDUP, t);
      let weight = posW ? posW : negW ? -negW : 0;
      if (weight === 0) continue;
      const negated =
        (i > 0 && NEGATORS.has(tokens[i - 1])) ||
        (i > 1 && NEGATORS.has(tokens[i - 2]) && !isLexicon(tokens[i - 1]));
      const boosted = (i + 1 < tokens.length && INTENSIFIERS.has(tokens[i + 1])) || (i > 0 && INTENSIFIERS.has(tokens[i - 1]));
      if (boosted) weight *= 1.5;
      if (negated) weight = weight > 0 ? -weight : -weight * 0.6; // "tidak bagus" is a full complaint, "tidak jelek" only mildly good
      sum += weight;
      const shown = negated ? `tidak ${t}` : t;
      if (weight > 0) positiveHits.push(shown);
      else negativeHits.push(shown);
    }
  }

  sum += countEmoji(text, POSITIVE_EMOJI) * 0.75;
  sum -= countEmoji(text, NEGATIVE_EMOJI) * 0.75;

  const score = Math.max(-1, Math.min(1, sum / 3));
  const strongQuestion = text.includes('?') || QUESTION_START.test(text.trim());
  // Topic keywords alone ("harga", "jadwal") only make a question when the comment is not clearly positive.
  const isQuestion = strongQuestion || (QUESTION_ANY.test(text) && sum < 1);

  let label: SentimentLabel;
  if (sum <= -1) label = 'negative'; // a complaint stays a complaint even when phrased as a question
  else if (isQuestion) label = 'question';
  else if (sum >= 1) label = 'positive';
  else label = 'neutral';

  return { label, score, positiveHits, negativeHits };
}

export const SENTIMENT_LABELS: Record<SentimentLabel, string> = {
  positive: 'Positif',
  neutral: 'Netral',
  negative: 'Negatif',
  question: 'Pertanyaan',
  spam: 'Spam',
};

export interface SentimentSummary {
  total: number;
  analyzed: number;
  counts: Record<SentimentLabel, number>;
  /** Net sentiment: (positive − negative) / analyzed × 100, range −100 … +100. */
  netScore: number;
  topPositive: Array<{ word: string; count: number }>;
  topNegative: Array<{ word: string; count: number }>;
  byPost: Array<{ title: string; total: number; positive: number; negative: number; net: number; counts: Record<SentimentLabel, number> }>;
  /** Comments per period (daily when the data spans ≤ 3 weeks, otherwise weekly), oldest first, max 12 periods. */
  trend: SentimentTrendBucket[];
  trendUnit: 'day' | 'week';
}

export interface SentimentTrendBucket {
  /** ISO date (yyyy-mm-dd) of the first day of the period. */
  start: string;
  total: number;
  counts: Record<SentimentLabel, number>;
}

export function netScoreLabel(net: number, analyzed: number): string {
  if (analyzed === 0) return 'Belum ada data';
  if (net >= 40) return 'Sangat positif';
  if (net >= 15) return 'Positif';
  if (net > -15) return 'Campuran / netral';
  if (net > -40) return 'Cenderung negatif';
  return 'Negatif';
}

function topWords(map: Map<string, number>, limit: number): Array<{ word: string; count: number }> {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }));
}

const DAY_MS = 86_400_000;
const emptyCounts = (): Record<SentimentLabel, number> => ({ positive: 0, neutral: 0, negative: 0, question: 0, spam: 0 });
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function buildTrend(
  dated: Array<{ at: Date; label: SentimentLabel }>,
): { trend: SentimentTrendBucket[]; trendUnit: 'day' | 'week' } {
  if (dated.length === 0) return { trend: [], trendUnit: 'day' };
  const times = dated.map((d) => d.at.getTime());
  const min = Math.min(...times);
  const max = Math.max(...times);
  const unit: 'day' | 'week' = (max - min) / DAY_MS <= 20 ? 'day' : 'week';
  const startOf = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    if (unit === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
    return d;
  };
  const step = unit === 'day' ? 1 : 7;
  const buckets = new Map<string, SentimentTrendBucket>();
  for (let cur = startOf(min); cur.getTime() <= max; cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + step)) {
    buckets.set(isoDay(cur), { start: isoDay(cur), total: 0, counts: emptyCounts() });
  }
  for (const d of dated) {
    const b = buckets.get(isoDay(startOf(d.at.getTime())));
    if (!b) continue;
    b.counts[d.label] += 1;
    b.total += 1;
  }
  return { trend: [...buckets.values()].slice(-12), trendUnit: unit };
}

export function summarizeSentiment(
  items: Array<{ comment_text: string; post_title?: string | null; commented_at?: string | null }>,
): SentimentSummary {
  const counts: Record<SentimentLabel, number> = { positive: 0, neutral: 0, negative: 0, question: 0, spam: 0 };
  const pos = new Map<string, number>();
  const neg = new Map<string, number>();
  const posts = new Map<string, { total: number; positive: number; negative: number; counts: Record<SentimentLabel, number> }>();
  const dated: Array<{ at: Date; label: SentimentLabel }> = [];

  for (const item of items) {
    const r = analyzeSentiment(item.comment_text);
    counts[r.label] += 1;
    if (item.commented_at) {
      const at = new Date(item.commented_at);
      if (!Number.isNaN(at.getTime())) dated.push({ at, label: r.label });
    }
    if (r.label === 'spam') continue;
    r.positiveHits.forEach((w) => pos.set(w, (pos.get(w) || 0) + 1));
    r.negativeHits.forEach((w) => neg.set(w, (neg.get(w) || 0) + 1));
    const key = (item.post_title || 'Tanpa judul').trim() || 'Tanpa judul';
    const p = posts.get(key) || { total: 0, positive: 0, negative: 0, counts: emptyCounts() };
    p.total += 1;
    p.counts[r.label] += 1;
    if (r.label === 'positive') p.positive += 1;
    if (r.label === 'negative') p.negative += 1;
    posts.set(key, p);
  }

  const analyzed = items.length - counts.spam;
  const netScore = analyzed > 0 ? Math.round(((counts.positive - counts.negative) / analyzed) * 100) : 0;
  const byPost = [...posts.entries()]
    .map(([title, p]) => ({ title, ...p, net: p.total > 0 ? Math.round(((p.positive - p.negative) / p.total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  return {
    total: items.length,
    analyzed,
    counts,
    netScore,
    topPositive: topWords(pos, 6),
    topNegative: topWords(neg, 6),
    byPost,
    ...buildTrend(dated),
  };
}
