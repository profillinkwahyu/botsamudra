/**
 * ============================================================
 *  BOT SAMUDRA — WhatsApp Discussion Group Bot
 *  Dibuat dengan: whatsapp-web.js + Node.js v24
 *  Browser Engine: Brave (Windows)
 *  Penyimpanan: database.json (Local File-based)
 * ============================================================
 */

'use strict';

const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');

// ============================================================
// SECTION 1: KONFIGURASI PATH & DATABASE
// ============================================================

const DB_PATH = path.join(__dirname, 'database.json');

/**
 * Membaca database.json secara aman.
 * Mengembalikan objek default jika file rusak atau tidak ada.
 */
function readDB() {
    try {
        const raw = fs.readFileSync(DB_PATH, 'utf-8');
        return JSON.parse(raw);
    } catch (err) {
        console.error('[DB] Gagal membaca database, menggunakan data default:', err.message);
        return {
            statusDiskusi: false,
            peserta: [],
            notulen: [],
            voting: {
                aktif: false,
                topik: '',
                opsiA: 0,
                opsiB: 0,
                sudahVote: []
            }
        };
    }
}

/**
 * Menulis data ke database.json secara aman menggunakan atomic write.
 * Menulis ke file sementara dulu, lalu rename agar tidak korup jika proses terhenti.
 * @param {Object} data - Objek data yang akan disimpan.
 */
function writeDB(data) {
    const tempPath = DB_PATH + '.tmp';
    try {
        fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
        fs.renameSync(tempPath, DB_PATH);
    } catch (err) {
        console.error('[DB] Gagal menulis database:', err.message);
        // Hapus temp file jika masih ada
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    }
}

// ============================================================
// SECTION 2: DATA KONTEN STATIS (Quotes, Fallacies, Mosi, Rules)
// ============================================================

/** Teks 4 Pilar Diskusi Samudra */
const TEKS_RULES = `⚖️ *PILAR DISKUSI SAMUDRA*

1. *Argumentum ad Rem:* Serang argumennya, bukan personal (_no ad hominem_).
2. *Skeptisisme Sehat:* Hargai keragaman spektrum pemikiran (komparasi ilmiah).
3. *Minimalisir OOT:* Hindari spam link, hoaks, atau iklan tanpa izin.
4. *Three-Strike Rule:* Tidak ikut serta dalam 3 sesi diskusi berturut-turut akan dikeluarkan (_kick out_).`;

/** Koleksi kutipan filsafat/teologi acak */
const KUTIPAN_FILOSOFI = [
    { teks: "Satu-satunya kebijaksanaan sejati adalah mengetahui bahwa kamu tidak tahu apa-apa.", tokoh: "Socrates" },
    { teks: "Engkau tidak bisa memilih keadaan sekitarmu, tapi kamu selalu bisa memilih bagaimana responsmu.", tokoh: "Epictetus" },
    { teks: "Cogito, ergo sum — Aku berpikir, maka aku ada.", tokoh: "René Descartes" },
    { teks: "Manusia dikutuk untuk bebas; karena sekali dilempar ke dunia, ia bertanggung jawab atas segalanya.", tokoh: "Jean-Paul Sartre" },
    { teks: "Kebenaran itu seperti matahari — kamu bisa menutupnya sejenak, tapi ia tidak akan pergi.", tokoh: "Viktor Frankl" }
];

/** Kamus cacat logika (Logical Fallacies) */
const KAMUS_FALLACY = {
    'ad hominem': {
        nama: 'Ad Hominem',
        penjelasan: 'Menyerang karakter atau pribadi lawan debat, bukan argumennya.',
        contoh: '"Kamu tidak perlu didengar, kamu kan bukan sarjana." — Ini menyerang orangnya, bukan isi argumennya.'
    },
    'strawman': {
        nama: 'Strawman (Manusia Jerami)',
        penjelasan: 'Memelintir atau melebih-lebihkan argumen lawan agar mudah diserang, padahal itu bukan yang ia maksud.',
        contoh: '"Kamu bilang kita harus hemat. Jadi kamu mau kita hidup seperti pengemis dong?" — Ini bukan yang dimaksud lawan bicara.'
    },
    'slippery slope': {
        nama: 'Slippery Slope (Lereng Licin)',
        penjelasan: 'Mengasumsikan satu langkah kecil pasti akan berujung pada konsekuensi ekstrem tanpa bukti kausal yang cukup.',
        contoh: '"Kalau kita izinkan PR dikerjakan bareng, nanti semua orang akan menjadi pemalas dan koruptor."'
    },
    'false dichotomy': {
        nama: 'False Dichotomy (Dikotomi Palsu)',
        penjelasan: 'Menyederhanakan masalah seolah hanya ada dua pilihan, padahal sebenarnya ada banyak opsi.',
        contoh: '"Kamu tidak mendukung kebijakan ini berarti kamu musuh negara." — Ada banyak posisi di tengahnya.'
    },
    'appeal to authority': {
        nama: 'Appeal to Authority (Argumen Otoritas)',
        penjelasan: 'Menerima klaim hanya karena disampaikan oleh figur otoritas, tanpa mengevaluasi argumennya secara mandiri.',
        contoh: '"Profesor X bilang teori ini benar, jadi pasti benar." — Otoritas bisa salah; argumennya tetap perlu dievaluasi.'
    }
};

/** Kumpulan mosi debat acak */
const MOSI_DEBAT = [
    // Filsafat
    "Apakah kehendak bebas (free will) hanyalah ilusi determinisme?",
    "Apakah moralitas bersifat absolut atau relatif terhadap budaya?",
    // Hukum
    "Hukuman mati: solusi keadilan atau bentuk kegagalan negara?",
    "Apakah whistleblower seharusnya dilindungi hukum secara penuh?",
    // Sosial
    "Media sosial lebih banyak merugikan demokrasi daripada menguntungkannya.",
    "Apakah sistem pendidikan formal masih relevan di era kecerdasan buatan?",
    // Teknologi
    "AI seharusnya diberi status hukum sebagai entitas tersendiri.",
    "Privasi digital adalah hak asasi manusia yang tidak dapat dikompromikan."
];

// ============================================================
// SECTION 3: INISIALISASI CLIENT WHATSAPP
// ============================================================

const client = new Client({
    authStrategy: new LocalAuth({ clientId: 'bot-samudra' }),
    puppeteer: {
        executablePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
        headless: true
    }
});

// ============================================================
// SECTION 4: EVENT LIFECYCLE CLIENT
// ============================================================

/** Tampilkan QR Code di terminal saat login pertama kali */
client.on('qr', (qr) => {
    console.log('[BOT] Scan QR Code berikut dengan WhatsApp kamu:');
    qrcode.generate(qr, { small: true });
});

/** Konfirmasi saat bot berhasil terhubung */
client.on('ready', () => {
    console.log('✅ [BOT SAMUDRA] Siap beroperasi!');
});

/** Log jika autentikasi berhasil */
client.on('authenticated', () => {
    console.log('[BOT] Autentikasi berhasil. Sesi disimpan.');
});

/** Tangani kegagalan autentikasi */
client.on('auth_failure', (msg) => {
    console.error('[BOT] GAGAL autentikasi:', msg);
});

/** Tangani disconnect */
client.on('disconnected', (reason) => {
    console.warn('[BOT] Bot terputus:', reason);
});

// ============================================================
// SECTION 5: EVENT GROUP_JOIN — Pesan Sambutan Anggota Baru
// ============================================================

/**
 * Otomatis mengirim pesan sambutan + rules saat ada anggota baru bergabung.
 * Melakukan mention ke nomor anggota baru tersebut.
 */
client.on('group_join', async (notification) => {
    try {
        const chat = await notification.getChat();
        const addedParticipants = notification.recipientIds;

        // Buat string mention untuk semua anggota baru
        const mentionContacts = [];
        const mentionStrings = [];

        for (const participantId of addedParticipants) {
            const contact = await client.getContactById(participantId);
            mentionContacts.push(contact);
            mentionStrings.push(`@${participantId.replace('@c.us', '')}`);
        }

        const pesanSambutan =
            `🌊 *Selamat datang di Grup Diskusi Samudra!*\n` +
            `Halo ${mentionStrings.join(', ')} 👋\n\n` +
            `Kami senang kamu bergabung! Sebelum memulai, mohon baca dan pahami aturan diskusi kami:\n\n` +
            `${TEKS_RULES}\n\n` +
            `_Jika ada pertanyaan, ketik_ *!menu* _untuk melihat semua perintah bot._ 🤖`;

        await chat.sendMessage(pesanSambutan, { mentions: mentionContacts });
        console.log(`[GROUP_JOIN] Pesan sambutan terkirim untuk: ${mentionStrings.join(', ')}`);
    } catch (err) {
        console.error('[GROUP_JOIN] Error saat mengirim pesan sambutan:', err.message);
    }
});

// ============================================================
// SECTION 6: HELPER FUNCTIONS
// ============================================================

/**
 * Memeriksa apakah pengirim pesan adalah admin dari grup tersebut.
 * @param {Message} msg - Objek pesan whatsapp-web.js
 * @returns {Promise<boolean>}
 */
async function isAdmin(msg) {
    try {
        const chat = await msg.getChat();
        if (!chat.isGroup) return false;

        // msg.author bisa berformat @lid (Linked Device ID, format baru Meta)
        // sedangkan chat.participants menyimpan format @c.us (nomor telepon).
        // Solusi: ambil contact dari pesan, lalu gunakan contact.id._serialized
        // yang sudah dijamin dalam format @c.us.
        const contact = await msg.getContact();
        const senderId = contact.id._serialized; // selalu @c.us

        // Fetch ulang grup agar data isAdmin tidak stale
        const freshChat = await client.getChatById(chat.id._serialized);

        const participant = freshChat.participants.find(
            p => p.id._serialized === senderId
        );

        return participant ? (participant.isAdmin || participant.isSuperAdmin) : false;
    } catch (err) {
        console.error('[isAdmin] Error:', err.message);
        return false;
    }
}

/**
 * Mencari atau mendaftarkan peserta di database.
 * Jika nomor belum ada, otomatis ditambahkan.
 * @param {string} senderId - ID pengirim (format: xxx@c.us)
 * @param {string} [nama='Anggota'] - Nama fallback jika belum ada
 * @returns {Object} - Objek peserta
 */
function getOrCreatePeserta(db, senderId, nama = 'Anggota') {
    let peserta = db.peserta.find(p => p.id === senderId);
    if (!peserta) {
        peserta = {
            id: senderId,
            nama: nama,
            strikeCount: 0,
            absenSesiIni: false
        };
        db.peserta.push(peserta);
    }
    return peserta;
}

// ============================================================
// SECTION 7: PENANGANAN PERINTAH UTAMA (MESSAGE EVENT)
// ============================================================

client.on('message', async (msg) => {
    // Abaikan pesan dari bot sendiri atau bukan dari grup
    if (msg.fromMe) return;
    const chat = await msg.getChat();
    if (!chat.isGroup) return;

    const body = msg.body.trim();
    const senderContact = await msg.getContact();
    // Selalu gunakan contact.id._serialized (format @c.us) bukan msg.author
    // karena msg.author bisa berformat @lid (Linked Device ID) di WhatsApp versi baru,
    // yang tidak cocok dengan format participant di grup.
    const senderId = senderContact.id._serialized;
    const senderName = senderContact.pushname || senderContact.name || 'Anggota';

    // ===========================================================
    // MENU UMUM
    // ===========================================================

    // --- !menu ---
    if (body === '!menu') {
        const teksMenu =
            `🌊 *BOT SAMUDRA — MENU LENGKAP*\n` +
            `━━━━━━━━━━━━━━━━━━━━━\n\n` +
            `🌐 *MENU UMUM*\n` +
            `• \`!menu\` — Tampilkan daftar perintah ini\n` +
            `• \`!rules\` — Tampilkan aturan diskusi\n` +
            `• \`!ping\` — Cek status bot\n` +
            `• \`!absen\` — Daftar hadir sesi aktif\n` +
            `• \`!listabsen\` — Lihat siapa saja yang sudah absen\n` +
            `• \`!cekstrike\` — Cek jumlah strike kamu\n` +
            `• \`!quote\` — Kutipan filosofi acak\n` +
            `• \`!infogrup\` — Info & statistik grup\n` +
            `• \`!fallacy [nama]\` — Kamus cacat logika\n` +
            `  _(Contoh: \`!fallacy ad hominem\`)_\n` +
            `• \`!mosi\` — Generator mosi debat acak\n` +
            `• \`!vote [A/B]\` — Berikan suara voting aktif\n\n` +
            `🛡️ *MENU ADMIN*\n` +
            `• \`!startdiskusi\` — Buka sesi diskusi\n` +
            `• \`!stopdiskusi\` — Tutup sesi & hitung strike\n` +
            `• \`!warn @tag\` — Beri peringatan manual\n` +
            `• \`!catat [teks]\` — Simpan poin ke notulen\n` +
            `• \`!notulen\` — Tampilkan semua notulen\n` +
            `• \`!timer [menit]\` — Aktifkan hitung mundur\n\n` +
            `━━━━━━━━━━━━━━━━━━━━━\n` +
            `_Bot Samudra v1.0 | Diskusi Bermartabat_ 🤝`;

        await msg.reply(teksMenu);
        return;
    }

    // --- !rules ---
    if (body === '!rules') {
        await msg.reply(TEKS_RULES);
        return;
    }

    // --- !ping ---
    if (body === '!ping') {
        await msg.reply('🏓 Pong! Bot Samudra beroperasi.');
        return;
    }

    // --- !absen ---
    if (body === '!absen') {
        const db = readDB();
        if (!db.statusDiskusi) {
            await msg.reply('❌ Tidak ada sesi diskusi yang sedang berlangsung. Tunggu admin membuka sesi.');
            return;
        }

        // Cari atau daftarkan peserta
        const peserta = getOrCreatePeserta(db, senderId, senderName);

        if (peserta.absenSesiIni) {
            await msg.reply(`✅ @${senderId.replace('@c.us', '')}, kamu sudah absen untuk sesi ini!`, undefined, { mentions: [senderContact] });
        } else {
            peserta.absenSesiIni = true;
            writeDB(db);
            await msg.reply(`✅ Absen berhasil dicatat! Selamat berdiskusi, *${peserta.nama}* 🎉`);
        }
        return;
    }

    // --- !cekstrike ---
    if (body === '!cekstrike') {
        const db = readDB();
        const peserta = db.peserta.find(p => p.id === senderId);

        if (!peserta) {
            await msg.reply('ℹ️ Kamu belum terdaftar di sistem. Ketik `!absen` saat sesi dibuka untuk mendaftar.');
        } else {
            const strikeEmoji = ['🟢', '🟡', '🔴'][Math.min(peserta.strikeCount, 2)] || '💀';
            await msg.reply(
                `📊 *Status Strike — ${peserta.nama}*\n` +
                `${strikeEmoji} Strike kamu: *${peserta.strikeCount} / 3*\n` +
                `_${peserta.strikeCount === 0 ? 'Pertahankan keaktifanmu!' : peserta.strikeCount < 3 ? 'Hati-hati, jangan sampai alpa lagi!' : '⚠️ Kamu sudah memenuhi syarat kick out!'}_`
            );
        }
        return;
    }

    // --- !quote ---
    if (body === '!quote') {
        const random = KUTIPAN_FILOSOFI[Math.floor(Math.random() * KUTIPAN_FILOSOFI.length)];
        await msg.reply(`💭 _"${random.teks}"_\n\n— *${random.tokoh}*`);
        return;
    }

    // --- !infogrup ---
    if (body === '!infogrup') {
        const db = readDB();
        const totalPeserta = db.peserta.length;
        const pesertaAman = db.peserta.filter(p => p.strikeCount === 0).length;
        const pesertaPeringatan = db.peserta.filter(p => p.strikeCount > 0 && p.strikeCount < 3).length;
        const pesertaKritis = db.peserta.filter(p => p.strikeCount >= 3).length;

        await msg.reply(
            `📈 *INFO GRUP DISKUSI SAMUDRA*\n` +
            `━━━━━━━━━━━━━━━\n` +
            `👥 Total anggota terdaftar: *${totalPeserta}*\n` +
            `🟢 Strike 0 (Aktif): *${pesertaAman}*\n` +
            `🟡 Strike 1-2 (Peringatan): *${pesertaPeringatan}*\n` +
            `🔴 Strike 3 (Kritis): *${pesertaKritis}*\n` +
            `📋 Status sesi: *${db.statusDiskusi ? '🟢 Sedang Berlangsung' : '⭕ Tidak Aktif'}*\n` +
            `📝 Notulen tersimpan: *${db.notulen.length} poin*`
        );
        return;
    }

    // --- !fallacy [nama] ---
    if (body.startsWith('!fallacy')) {
        const args = body.slice(9).trim().toLowerCase();
        if (!args) {
            const daftarKunci = Object.keys(KAMUS_FALLACY).join(', ');
            await msg.reply(`📚 *Kamus Cacat Logika*\nGunakan: \`!fallacy [nama]\`\n\nTersedia: _${daftarKunci}_`);
            return;
        }

        const fallacy = KAMUS_FALLACY[args];
        if (fallacy) {
            await msg.reply(
                `🔍 *${fallacy.nama}*\n\n` +
                `📖 *Definisi:* ${fallacy.penjelasan}\n\n` +
                `💬 *Contoh:* _${fallacy.contoh}_`
            );
        } else {
            await msg.reply(`❌ Fallacy "_${args}_" tidak ditemukan. Coba: \`!fallacy\` untuk melihat daftar yang tersedia.`);
        }
        return;
    }

    // --- !mosi ---
    if (body === '!mosi') {
        const random = MOSI_DEBAT[Math.floor(Math.random() * MOSI_DEBAT.length)];
        await msg.reply(`🎯 *MOSI DEBAT ACAK*\n\n📌 _"${random}"_\n\n_Gunakan !startdiskusi untuk memulai sesi diskusi formal._`);
        return;
    }

    // --- !vote [A/B] ---
    if (body.startsWith('!vote')) {
        const db = readDB();
        if (!db.voting.aktif) {
            await msg.reply('❌ Tidak ada sesi voting yang sedang dibuka.');
            return;
        }

        const pilihanRaw = body.slice(6).trim().toUpperCase();
        if (pilihanRaw !== 'A' && pilihanRaw !== 'B') {
            await msg.reply('⚠️ Format salah. Gunakan: `!vote A` atau `!vote B`');
            return;
        }

        // Proteksi vote ganda
        if (db.voting.sudahVote.includes(senderId)) {
            await msg.reply('🚫 Kamu sudah memberikan suaramu! Satu nomor hanya boleh vote satu kali.');
            return;
        }

        // Catat vote
        if (pilihanRaw === 'A') db.voting.opsiA += 1;
        if (pilihanRaw === 'B') db.voting.opsiB += 1;
        db.voting.sudahVote.push(senderId);
        writeDB(db);

        await msg.reply(`✅ Suaramu untuk *Opsi ${pilihanRaw}* telah dicatat!\n📊 Saat ini — A: ${db.voting.opsiA} | B: ${db.voting.opsiB}`);
        return;
    }

    // --- !listabsen ---
    if (body === '!listabsen') {
        const db = readDB();

        // 1. Validasi sesi — tolak jika diskusi belum dibuka
        if (!db.statusDiskusi) {
            await msg.reply('❌ Sesi diskusi sedang tidak berjalan.');
            return;
        }

        // 2. Filter hanya peserta yang sudah absen di sesi ini
        const sudahAbsen = db.peserta.filter(p => p.absenSesiIni === true);

        // 3. Kondisi kosong — belum ada yang absen sama sekali
        if (sudahAbsen.length === 0) {
            await msg.reply('📝 Belum ada anggota yang mengisi absen untuk sesi diskusi kali ini.');
            return;
        }

        // 4. Bangun daftar mention + teks bernomor urut
        // getContactById dipakai agar objek Contact valid untuk fitur mentions
        const mentionContacts = [];
        const barisDaftar = [];

        for (let i = 0; i < sudahAbsen.length; i++) {
            const peserta = sudahAbsen[i];
            try {
                const contact = await client.getContactById(peserta.id);
                mentionContacts.push(contact);
                // Format: "1. @628xxx (Nama)"
                barisDaftar.push(`${i + 1}. @${peserta.id.replace('@c.us', '')} _(${peserta.nama})_`);
            } catch {
                // Jika contact tidak bisa di-resolve, tetap tampilkan tanpa mention
                barisDaftar.push(`${i + 1}. ${peserta.nama}`);
            }
        }

        // 5. Susun pesan final dan kirim dengan mentions
        const totalTerdaftar = db.peserta.length;
        const pesanList =
            `✅ *DAFTAR HADIR — SESI AKTIF*\n` +
            `━━━━━━━━━━━━━━━━\n\n` +
            `${barisDaftar.join('\n')}\n\n` +
            `━━━━━━━━━━━━━━━━\n` +
            `👥 *${sudahAbsen.length} dari ${totalTerdaftar} anggota* terdaftar telah hadir.`;

        await chat.sendMessage(pesanList, { mentions: mentionContacts });
        return;
    }

    // ===========================================================
    // MENU ADMIN — Validasi hak akses terlebih dahulu
    // ===========================================================

    const adminCommands = ['!startdiskusi', '!stopdiskusi', '!warn', '!catat', '!notulen', '!timer'];
    const isAdminCommand = adminCommands.some(cmd => body === cmd || body.startsWith(cmd + ' '));

    if (isAdminCommand) {
        const adminStatus = await isAdmin(msg);
        if (!adminStatus) {
            await msg.reply('🛡️ Perintah ini hanya dapat digunakan oleh *Admin Grup*.');
            return;
        }

        // --- !startdiskusi ---
        if (body === '!startdiskusi') {
            const db = readDB();
            if (db.statusDiskusi) {
                await msg.reply('⚠️ Sesi diskusi sudah berlangsung!');
                return;
            }

            // Aktifkan sesi, reset semua absen, kosongkan notulen
            db.statusDiskusi = true;
            db.notulen = [];
            db.peserta.forEach(p => { p.absenSesiIni = false; });
            writeDB(db);

            await chat.sendMessage(
                `🟢 *SESI DISKUSI DIBUKA!*\n\n` +
                `Absensi telah direset. Semua anggota wajib mengetik *!absen* untuk mencatat kehadiran.\n\n` +
                `_Notulen sesi sebelumnya telah dikosongkan._\n` +
                `📋 Gunakan !menu untuk daftar perintah lengkap.`
            );
            return;
        }

        // --- !stopdiskusi ---
        if (body === '!stopdiskusi') {
            const db = readDB();
            if (!db.statusDiskusi) {
                await msg.reply('⚠️ Tidak ada sesi diskusi yang sedang berlangsung!');
                return;
            }

            db.statusDiskusi = false;

            // Kalkulasi strike: anggota yang tidak absen mendapat +1 strike
            const listAlpa = [];
            const listKick = [];

            db.peserta.forEach(p => {
                if (!p.absenSesiIni) {
                    p.strikeCount += 1;
                    listAlpa.push(`• ${p.nama} (strike ke-${p.strikeCount})`);
                    if (p.strikeCount >= 3) {
                        listKick.push(`⚠️ *${p.nama}*`);
                    }
                }
            });

            writeDB(db);

            // Susun rekap
            let rekap = `🔴 *SESI DISKUSI DITUTUP*\n━━━━━━━━━━━━━━━\n\n`;

            if (listAlpa.length > 0) {
                rekap += `📊 *Anggota Tidak Absen (+ 1 Strike):*\n${listAlpa.join('\n')}\n\n`;
            } else {
                rekap += `✅ Semua anggota terdaftar telah absen!\n\n`;
            }

            if (listKick.length > 0) {
                rekap += `🚨 *PERINGATAN KERAS!*\n` +
                         `Anggota berikut telah mencapai *3 strike* dan memenuhi syarat untuk dikeluarkan:\n` +
                         `${listKick.join('\n')}\n\n` +
                         `_Mohon admin segera menindaklanjuti sesuai aturan Three-Strike Rule._\n\n`;
            }

            rekap += `_Gunakan !notulen untuk melihat ringkasan diskusi sesi ini._`;

            await chat.sendMessage(rekap);
            return;
        }

        // --- !warn @tag ---
        if (body.startsWith('!warn')) {
            const mentionedIds = await msg.getMentions();
            if (mentionedIds.length === 0) {
                await msg.reply('⚠️ Format salah. Gunakan: `!warn @nomor`');
                return;
            }

            const db = readDB();
            const hasil = [];

            for (const contact of mentionedIds) {
                const targetId = contact.id._serialized;
                const peserta = getOrCreatePeserta(db, targetId, contact.pushname || 'Anggota');
                peserta.strikeCount += 1;
                hasil.push(`• *${peserta.nama}* → strike ke-*${peserta.strikeCount}*${peserta.strikeCount >= 3 ? ' ⚠️ (Layak kick!)' : ''}`);
            }

            writeDB(db);
            await msg.reply(`🚨 *PERINGATAN ETIKA DIBERIKAN:*\n${hasil.join('\n')}\n\n_Pelanggaran aturan diskusi tercatat dalam sistem._`);
            return;
        }

        // --- !catat [teks] ---
        if (body.startsWith('!catat')) {
            const teksNotulen = body.slice(7).trim();
            if (!teksNotulen) {
                await msg.reply('⚠️ Format salah. Gunakan: `!catat [isi poin notulen]`');
                return;
            }

            const db = readDB();
            const nomorUrut = db.notulen.length + 1;
            db.notulen.push(`${nomorUrut}. ${teksNotulen}`);
            writeDB(db);

            await msg.reply(`📝 Poin notulen #${nomorUrut} berhasil disimpan:\n_"${teksNotulen}"_`);
            return;
        }

        // --- !notulen ---
        if (body === '!notulen') {
            const db = readDB();
            if (db.notulen.length === 0) {
                await msg.reply('📋 Belum ada notulen yang dicatat di sesi ini. Gunakan `!catat [teks]` untuk menambahkan.');
                return;
            }

            const ringkasan =
                `📋 *NOTULEN DISKUSI SAMUDRA*\n` +
                `━━━━━━━━━━━━━━━━\n\n` +
                `${db.notulen.join('\n')}\n\n` +
                `━━━━━━━━━━━━━━━━\n` +
                `_Total: ${db.notulen.length} poin dicatat._`;

            await msg.reply(ringkasan);
            return;
        }

        // --- !timer [menit] ---
        if (body.startsWith('!timer')) {
            const menitStr = body.slice(7).trim();
            const menit = parseInt(menitStr, 10);

            if (isNaN(menit) || menit <= 0 || menit > 60) {
                await msg.reply('⚠️ Format salah. Gunakan: `!timer [1-60]` (dalam menit).');
                return;
            }

            const durasiMs = menit * 60 * 1000;
            const chatId = chat.id._serialized;

            await chat.sendMessage(`⏱️ *TIMER DIMULAI!*\nWaktu diskusi: *${menit} menit*\nBot akan memberi notifikasi saat waktu habis.`);

            // Set timeout asinkron — tidak memblokir event loop
            setTimeout(async () => {
                try {
                    const targetChat = await client.getChatById(chatId);
                    await targetChat.sendMessage(`⏰ *WAKTU HABIS!*\nWaktu diskusi *${menit} menit* telah berakhir.\n_Mohon akhiri gilicara dan beri kesempatan peserta lain._ 🛑`);
                } catch (err) {
                    console.error('[TIMER] Gagal mengirim notifikasi timer:', err.message);
                }
            }, durasiMs);

            return;
        }
    } // akhir blok admin

}); // akhir client.on('message')

// ============================================================
// SECTION 8: INISIALISASI BOT
// ============================================================

/** Pastikan database.json ada sebelum bot dimulai */
if (!fs.existsSync(DB_PATH)) {
    console.log('[INIT] database.json tidak ditemukan, membuat file baru...');
    writeDB({
        statusDiskusi: false,
        peserta: [],
        notulen: [],
        voting: {
            aktif: false,
            topik: '',
            opsiA: 0,
            opsiB: 0,
            sudahVote: []
        }
    });
}

/** Mulai client WhatsApp */
console.log('[BOT SAMUDRA] Memulai inisialisasi...');
client.initialize();