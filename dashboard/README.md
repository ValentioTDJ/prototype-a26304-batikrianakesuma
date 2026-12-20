# Dashboard Analitik Bisnis & Kesiapan AI — Batik Riana Kesuma

Dashboard interaktif berbasis **Streamlit** dan **Plotly** untuk menganalisis performa penjualan, ketersediaan serta kelengkapan katalog produk, perilaku pelanggan dan funnel storefront, hingga evaluasi performa chatbot AI dan cakupan FAQ pada Batik Riana Kesuma.

**Live Demo:** [https://brk-capstone-analytics.streamlit.app/](https://brk-capstone-analytics.streamlit.app/)

---

## Fitur Utama

### Filter Global & Kontrol Interaktif (Sidebar)
- Filter dinamis berdasarkan rentang bulan, kategori produk, status harga (Ready Stock vs. Pre-Order), dan segmen preferensi pelanggan.
- Slider **Simulasi Margin Laba (%)** untuk memproyeksikan estimasi keuntungan dari omzet bersih.
- Fitur **Ekspor CSV** pada tabel data terfilter di dalam dashboard.

### 4 Tab Analitik
1. **Keuangan & Performa Penjualan**
   - Kartu KPI: Omzet Bersih, Jumlah Order Valid, Average Order Value (AOV), Tingkat Pembatalan, serta Estimasi Laba.
   - Visualisasi tren omzet bulanan, kontribusi omzet per kategori, komposisi metode pembayaran (termasuk DP 50% Pre-Order), dan tabel rincian transaksi.
2. **Katalog, Ketersediaan & Kesiapan Produk**
   - Distribusi produk Ready Stock vs. Pre-Order (44 SKU), performa produk terlaris dan slow-moving, serta ukuran terlaris.
   - Analisis produk *High-View vs. Low-Purchase*.
   - Audit kelengkapan 6 atribut inti katalog (Harga, Bahan, Warna, Ukuran, Cara Perawatan, Deskripsi) terhadap target 80% dengan pilihan **Skenario Ketat** dan **Skenario Operasional**.
3. **Pelanggan & Funnel Storefront**
   - Metrik pelanggan terdaftar, pembeli aktif, dan *Repeat Buyer Rate*.
   - Breakdown omzet per segmen preferensi, Top Kota pelanggan (domestik & internasional), dan daftar Top 10 Pelanggan.
   - Funnel aktivitas storefront (`view_product`, `search_query`, `click_chatbot`, `add_to_cart`) serta daftar kata kunci pencarian terpopuler.
4. **Chatbot AI, Rating & Cakupan FAQ**
   - Metrik rata-rata *feedback score*, *response time*, dan tingkat partisipasi rating.
   - Evaluasi kepuasan berdasarkan tipe referensi jawaban (FAQ + Katalog, Hanya FAQ, Hanya Katalog, dan Out-of-Scope/NONE) serta perbandingan konversi pengguna chatbot vs. non-chatbot.
   - Audit cakupan katalog & FAQ pada 7 topik pertanyaan pelanggan terhadap target 80% beserta tabel penelusuran log percakapan dan Golden QA.

---

## Struktur Repositori

```text
Dashboard-Analisis-Batik-/
├── .streamlit/
│   └── config.toml                 # Konfigurasi tema tampilan Streamlit
├── data/
│   ├── katalog_produk_brk.xlsx
│   ├── faq_batik_riana_kesuma.xlsx
│   ├── dummy_customers_brk.xlsx
│   ├── dummy_transactions_brk.xlsx
│   ├── dummy_storefront_events_brk.xlsx
│   ├── dummy_chat_logs_brk.xlsx
│   └── dummy_golden_qa_brk.xlsx
├── output/                         # Grafik (.png) dan rekap Excel (.xlsx) hasil skrip EDA
├── utils/
│   ├── __init__.py
│   └── data_loader.py              # Modul pembacaan, pembersihan, caching, dan kalkulasi data
├── app.py                          # Aplikasi utama dashboard Streamlit
├── eda_bisnis.py                   # Skrip EDA operasional & bisnis (4 pilar)
├── eda_rm1_rm2.py                  # Skrip EDA audit kelengkapan katalog & cakupan FAQ
└── requirements.txt                # Daftar dependensi Python
```

---

## Dataset

Seluruh data sumber tersimpan pada direktori `data/`:

| File | Deskripsi | Jenis Data |
| :--- | :--- | :--- |
| `katalog_produk_brk.xlsx` | Katalog produk (44 SKU) dan tabel Size Chart | Kurasi Katalog |
| `faq_batik_riana_kesuma.xlsx` | Basis pengetahuan FAQ (32 entri dalam 7 topik) | Kurasi FAQ |
| `dummy_customers_brk.xlsx` | Data profil & segmen pelanggan (100 pelanggan) | Simulasi (Dummy) |
| `dummy_transactions_brk.xlsx` | Data pesanan & rincian item transaksi | Simulasi (Dummy) |
| `dummy_storefront_events_brk.xlsx` | Log interaksi pengunjung di storefront | Simulasi (Dummy) |
| `dummy_chat_logs_brk.xlsx` | Log percakapan, rating, dan waktu respons chatbot | Simulasi (Dummy) |
| `dummy_golden_qa_brk.xlsx` | Pertanyaan uji evaluasi cakupan & anti-halusinasi (100 soal) | Simulasi (Dummy) |

---

## Teknologi yang Digunakan

- **Bahasa Pemrograman:** Python 3.12
- **Framework Dashboard:** Streamlit
- **Visualisasi Data:** Plotly (dashboard interaktif), Matplotlib & Seaborn (skrip EDA)
- **Pengolahan Data:** Pandas, NumPy, OpenPyXL

---

## Cara Menjalankan Secara Lokal

1. **Clone repositori**
   ```bash
   git clone [https://github.com/fahmiighani/Dashboard-Analisis-Batik-.git](https://github.com/fahmiighani/Dashboard-Analisis-Batik-.git)
   cd Dashboard-Analisis-Batik-
   ```

2. **Buat dan aktifkan virtual environment (disarankan)**
   ```bash
   python -m venv .venv
   ```
   - Windows (PowerShell):
     ```powershell
     .\.venv\Scripts\Activate.ps1
     ```
   - macOS / Linux:
     ```bash
     source .venv/bin/activate
     ```

3. **Instal dependensi**
   ```bash
   pip install -r requirements.txt
   ```

4. **Jalankan dashboard Streamlit**
   ```bash
   streamlit run app.py
   ```
   Atau jika perintah `streamlit` belum terdaftar di PATH:
   ```bash
   python -m streamlit run app.py
   ```
   Dashboard akan otomatis terbuka di browser pada `http://localhost:8501`.

5. **Menjalankan skrip EDA terpisah (opsional)**
   ```bash
   python eda_bisnis.py
   python eda_rm1_rm2.py
   ```
   Hasil grafik (`.png`) dan rekapitulasi Excel (`.xlsx`) akan tersimpan di folder `output/`.

---

## Catatan

Data transaksi, pelanggan, aktivitas storefront, log chatbot, dan Golden QA yang digunakan pada repositori ini merupakan **data simulasi (dummy)** untuk keperluan analisis dan demonstrasi dashboard, bukan data operasional aktual Batik Riana Kesuma.
