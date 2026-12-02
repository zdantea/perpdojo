# Solana Perps and Prediction Markets Hackathon

- URL: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
- Penyelenggara: Solana Foundation (platform hackathons.solana.com)
- Hadiah main track: $50.000 — 1st $9.900, 2nd $9.000, 3rd $8.500, 4th $8.000, 5th $7.500, 6th $7.100
- Sponsor bounty: PREDICT pm-AMM $1.000 (investasi, bukan grant — kriteria traction on-chain; TIDAK dikejar, fokus main track)
- Deadline submission: Selasa 8 Des 2026, 16:00 ET (= 9 Des 04:00 WIB)
- Penjurian: s.d. 15 Des 2026, pemenang diumumkan di situs
- Juri main track: World, Phoenix, Solflare
- Payout: USDC dari escrow on-chain langsung ke wallet pemenang; pemenang dihubungi lewat situs

## Verifikasi eligibility (2 Des 2026, dari halaman resmi + how-it-works)
- Individu BOLEH, satu submission per tim. ✅ solo aman
- GRATIS: tidak ada entry fee/deposit/stake. ✅ aturan gratis user aman
- Tidak ada daftar negara terlarang di halaman resmi; Indonesia bukan negara sanksi. ✅
- Tidak ada larangan AI (Solana Playground resmi bahkan mempromosikan AI assistant). ✅
- Karya harus dibangun selama hackathon (jendela 1–8 Des); fitur baru di proyek lama boleh asal dinyatakan. Proyek kita dibangun baru 2–8 Des. ✅
- Submission: register (connect wallet ATAU sign-in Google), lalu Submit Project; minimal 1 link (GitHub/demo/video); edit boleh s.d. deadline; proyek privat s.d. penjurian selesai.
- Materi opsional: pitch video maks 3 mnt, technical video maks 5 mnt, live demo devnet/mainnet, maks 3 sponsor track.
- Wallet payout: wallet Solana pribadi user HMWrhVS3fq35AEzojGT65RLAZrKzbBdNWdN5yA21bCWv (diisi saat submit/klaim).

## Kriteria penjurian (resmi)
Satu pertanyaan: "could this be a real product that people will actually use?"
Juri menilai: user & masalah nyata, demo end-to-end yang bekerja, alasan produk ini pantas di Solana, kualitas eksekusi.

## Produk: PerpDojo
Paper-trading perps dengan harga live Pyth (dibaca dari akun on-chain Solana) + setiap posisi bisa dicatat on-chain (devnet program) sehingga track record trader bisa diverifikasi siapa pun. Wedge: belajar perps tanpa risiko uang asli, reputasi trading yang portabel & anti-manipulasi.
- Frontend: Vite + React + TS, wallet-adapter (Phantom/Solflare), deploy GitHub Pages.
- Program: Rust native (tanpa Anchor), devnet. Ix: open_position, close_position. PDA per posisi.
- Data: harga Pyth via mainnet RPC getMultipleAccounts (poll 2 dtk), 24h change + fallback Jupiter Price API, riwayat chart seed CoinGecko.
- Fitur: board pasar live, panel trade long/short leverage 1–20x, PnL live, harga likuidasi, auto-likuidasi simulasi, heatmap likuidasi, what-if PnL, leaderboard on-chain dari getProgramAccounts.

## Status
- 2 Des 23:23 WIB: eligibility LOLOS. Build dimulai.

## Status 2 Des 2026 malam
- Eligibility: LOLOS (gratis, solo boleh, tanpa larangan negara/AI; payout USDC escrow → wallet).
- Produk PerpDojo SELESAI dibangun 2 Des: program Rust native (7/7 tes LiteSVM lolos), frontend live di https://zdantea.github.io/perpdojo/, repo https://github.com/zdantea/perpdojo, video demo 47 dtk + video teknikal 45 dtk di release v1.0.
- Teks submission siap: files/submission-texts.md.
- MENUNGGU 2 langkah browser: (1) faucet devnet SOL ke deployer 8vvi2NpYguY7BtmCX7Mum1YBgZGwmgbdyi79qvyw24E5 via faucet.solana.com (RPC faucet tertutup dari VM), lalu jalankan hidden_files/deploy-and-seed.sh; (2) register + submit di hackathons.solana.com (Google yanuarenjang005@gmail.com / wallet), payout wallet HMWrhVS3fq35AEzojGT65RLAZrKzbBdNWdN5yA21bCWv. Deadline 8 Des 16:00 ET (9 Des 04:00 WIB).
