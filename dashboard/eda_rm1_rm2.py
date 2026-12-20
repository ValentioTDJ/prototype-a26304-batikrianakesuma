from pathlib import Path
import re
import sys
import warnings

import matplotlib
matplotlib.use("Agg")  # Simpan grafik langsung ke file PNG tanpa pop-up blocking
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns

warnings.filterwarnings("ignore")
sns.set_theme(style="whitegrid")
plt.rcParams["figure.dpi"] = 150

# ==============================================================================
# KONFIGURASI PATH & PARAMETER
# ==============================================================================
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
OUTPUT_DIR = BASE_DIR / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

TARGET_THRESHOLD = 80.0  # Ambang batas target kelengkapan & cakupan (80%)

ATRIBUT_INTI = ["Harga", "Bahan", "Warna", "Ukuran", "Cara Perawatan", "Deskripsi"]
TUJUH_TOPIK = [
    "Bahan",
    "Ukuran",
    "Warna",
    "Perawatan",
    "Kesesuaian Acara Formal",
    "Harga",
    "Pemesanan",
]
KATEGORI_TERCAKUP_SIZE_CHART = {
    "Men's",
    "Women's",
    "Women's, Casual Wear",
    "Indonesia Fashion Week 2026",
}
INTENT_TO_TOPIC = {
    "tanya_bahan": "Bahan",
    "cek_ukuran": "Ukuran",
    "tanya_warna": "Warna",
    "panduan_perawatan": "Perawatan",
    "rekomendasi_acara": "Kesesuaian Acara Formal",
    "cek_harga": "Harga",
    "info_pemesanan": "Pemesanan",
    "out_of_scope": "Out-of-Scope (Uji Anti-Halusinasi)",
}


# ==============================================================================
# UTILITAS PEMBACAAN FILE EXCEL
# ==============================================================================
def resolve_file(filename: str) -> Path:
    """Cari file di folder data/ terlebih dahulu, lalu di folder yang sama dengan skrip."""
    for candidate in (DATA_DIR / filename, BASE_DIR / filename):
        if candidate.exists():
            return candidate
    raise FileNotFoundError(
        f"File '{filename}' tidak ditemukan di '{DATA_DIR}' maupun '{BASE_DIR}'.\n"
        f"Pastikan file Excel sudah diletakkan di salah satu lokasi tersebut."
    )


def load_sheet_smart(
    filepath: Path, sheet_name: str, anchor_col: str, id_prefix: str | None = None
) -> pd.DataFrame:
    """Deteksi baris header otomatis dan buang baris kosong/total berdasarkan prefix ID."""
    raw = pd.read_excel(filepath, sheet_name=sheet_name, header=None)
    header_idx = None

    for i in range(min(15, len(raw))):
        row_vals = raw.iloc[i].astype(str).str.strip().tolist()
        if anchor_col in row_vals:
            header_idx = i
            break

    if header_idx is None:
        raise ValueError(
            f"Kolom '{anchor_col}' tidak ditemukan di sheet '{sheet_name}' ({filepath.name})."
        )

    df = pd.read_excel(filepath, sheet_name=sheet_name, header=header_idx)
    df.columns = [str(c).strip() for c in df.columns]
    df = df.dropna(how="all").copy()

    if id_prefix is not None:
        df = df[df[anchor_col].astype(str).str.strip().str.startswith(id_prefix)].copy()

    for col in df.select_dtypes(include="object").columns:
        df[col] = df[col].astype(str).str.strip()
        df.loc[df[col].isin(["nan", "None", ""]), col] = np.nan

    return df.reset_index(drop=True)


# ==============================================================================
# ANALISIS RUMUSAN MASALAH 1: KELENGKAPAN 6 ATRIBUT INTI KATALOG
# ==============================================================================
def classify_price(val) -> str:
    if pd.isna(val):
        return "Kosong"
    s = str(val).strip()
    if "pre-order" in s.lower() or "contact" in s.lower():
        return "Pre-Order (Tanpa Nominal)"
    if "–" in s or "-" in s:
        return "Rentang Harga"
    if re.search(r"\d", s):
        return "Harga Tetap"
    return "Lainnya"


def summarize_rm1(flags_df: pd.DataFrame, label: str):
    df = flags_df.copy()
    df["Lengkap_6_Atribut"] = (df[ATRIBUT_INTI].sum(axis=1) == 6).astype(int)
    df["Skor_Kelengkapan_%"] = df[ATRIBUT_INTI].mean(axis=1) * 100

    by_attr = (df[ATRIBUT_INTI].mean() * 100).round(2).to_frame(name="Kelengkapan (%)")
    by_attr["Jumlah Lengkap"] = df[ATRIBUT_INTI].sum()
    by_attr["Total Produk"] = len(df)
    by_attr["Status (<80%)"] = np.where(
        by_attr["Kelengkapan (%)"] < TARGET_THRESHOLD,
        "PRIORITAS DILENGKAPI",
        "Memenuhi Target",
    )

    by_cat_attr = (df.groupby("Kategori")[ATRIBUT_INTI].mean() * 100).round(1)
    by_cat_summary = (
        df.groupby("Kategori")
        .agg(
            Jumlah_Produk=("ID Produk", "count"),
            Rata2_Kelengkapan_Pct=("Skor_Kelengkapan_%", "mean"),
            Produk_Lengkap_6_6=("Lengkap_6_Atribut", "sum"),
            Pct_Lengkap_6_6=("Lengkap_6_Atribut", lambda s: s.mean() * 100),
        )
        .round(2)
    )
    by_cat_summary["Status (<80%)"] = np.where(
        by_cat_summary["Rata2_Kelengkapan_Pct"] < TARGET_THRESHOLD,
        "PRIORITAS DILENGKAPI",
        "Memenuhi Target",
    )

    print(f"\n{'=' * 75}\nHASIL RM 1 — {label}\n{'=' * 75}")
    print(
        f"Produk memenuhi 6/6 atribut penuh : "
        f"{df['Lengkap_6_Atribut'].sum()} / {len(df)} "
        f"({df['Lengkap_6_Atribut'].mean() * 100:.2f}%)"
    )
    print("\n--- Kelengkapan per Atribut Inti ---")
    print(by_attr.to_string())
    print("\n--- Ringkasan Kelengkapan per Kategori ---")
    print(by_cat_summary.to_string())
    print("\n--- Matriks Kelengkapan (%) Kategori x Atribut ---")
    print(by_cat_attr.to_string())

    return by_attr, by_cat_summary, by_cat_attr, df


def run_rm1(df_kat: pd.DataFrame) -> dict:
    df_rm1 = df_kat.copy()
    df_rm1["status_harga"] = df_rm1["Harga (Rp)"].apply(classify_price)

    print("\n=== DATA PROFILING KATALOG PRODUK ===")
    print("Jumlah ID Produk unik :", df_rm1["ID Produk"].nunique())
    print("Duplikasi Nama Produk :", df_rm1["Nama Produk"].duplicated(keep=False).sum(), "baris")
    print("\nDistribusi Status Harga:")
    print(df_rm1["status_harga"].value_counts().to_string())

    size_regex = r"\b(size|ukuran|cm|all size|s/m|m/l|xl|lingkar dada|chest|waist|panjang baju)\b"
    care_regex = r"\b(care|wash|dry clean|iron|bleach|cuci|perawatan|lerak|setrika|jemur)\b"

    has_size_in_desc = df_rm1["Deskripsi"].fillna("").str.lower().str.contains(size_regex, regex=True)
    has_care_in_desc = df_rm1["Deskripsi"].fillna("").str.lower().str.contains(care_regex, regex=True)

    # Skenario 1: Ketat (wajib eksplisit per-SKU & harga harus nominal)
    strict_flags = pd.DataFrame({
        "ID Produk": df_rm1["ID Produk"],
        "Kategori": df_rm1["Kategori"],
        "Harga": df_rm1["status_harga"].isin(["Harga Tetap", "Rentang Harga"]).astype(int),
        "Bahan": df_rm1["Bahan"].notna().astype(int),
        "Warna": df_rm1["Warna"].notna().astype(int),
        "Ukuran": has_size_in_desc.astype(int),
        "Cara Perawatan": has_care_in_desc.astype(int),
        "Deskripsi": (df_rm1["Deskripsi"].fillna("").str.len() >= 30).astype(int),
    })

    # Skenario 2: Operasional (PO valid & kategori busana merujuk sheet Size Chart)
    ops_flags = strict_flags.copy()
    ops_flags["Harga"] = df_rm1["Harga (Rp)"].notna().astype(int)
    ops_flags["Ukuran"] = (
        has_size_in_desc | df_rm1["Kategori"].isin(KATEGORI_TERCAKUP_SIZE_CHART)
    ).astype(int)

    strict_attr, strict_cat, strict_mat, strict_detail = summarize_rm1(
        strict_flags, "SKENARIO KETAT (PER-PRODUK)"
    )
    ops_attr, ops_cat, ops_mat, ops_detail = summarize_rm1(
        ops_flags, "SKENARIO OPERASIONAL (PO VALID + SIZE CHART UMUM)"
    )

    # Simpan Visualisasi RM 1
    fig, axes = plt.subplots(1, 2, figsize=(15, 5.8), gridspec_kw={"width_ratios": [1.35, 1]})
    sns.heatmap(
        strict_mat,
        annot=True,
        fmt=".0f",
        cmap="RdYlGn",
        vmin=0,
        vmax=100,
        linewidths=0.6,
        cbar_kws={"label": "Kelengkapan (%)"},
        ax=axes[0],
    )
    axes[0].set_title("RM 1 (Ketat): Heatmap Kelengkapan (%) Kategori x Atribut", fontweight="bold")
    axes[0].set_xlabel("6 Atribut Inti")
    axes[0].set_ylabel("Kategori Produk")

    plot_attr = strict_attr.sort_values("Kelengkapan (%)")
    colors = ["#d9534f" if v < TARGET_THRESHOLD else "#2e8b57" for v in plot_attr["Kelengkapan (%)"]]
    bars = axes[1].barh(plot_attr.index, plot_attr["Kelengkapan (%)"], color=colors)
    axes[1].axvline(TARGET_THRESHOLD, color="navy", linestyle="--", linewidth=1.8, label="Target 80%")
    axes[1].set_xlim(0, 114)
    axes[1].set_title("Kelengkapan per Atribut Inti vs Target 80%", fontweight="bold")
    axes[1].set_xlabel("Persentase Kelengkapan (%)")
    axes[1].legend(loc="lower right")

    for bar in bars:
        w = bar.get_width()
        axes[1].text(w + 1.5, bar.get_y() + bar.get_height() / 2, f"{w:.1f}%", va="center", fontsize=9)

    plt.tight_layout()
    chart_path = OUTPUT_DIR / "rm1_kelengkapan_katalog.png"
    plt.savefig(chart_path, bbox_inches="tight")
    plt.close(fig)
    print(f"\n[OK] Grafik RM 1 disimpan di: {chart_path}")

    return {
        "df_rm1": df_rm1,
        "strict_attr": strict_attr,
        "strict_cat": strict_cat,
        "strict_mat": strict_mat,
        "strict_detail": strict_detail,
        "ops_attr": ops_attr,
        "ops_cat": ops_cat,
        "ops_mat": ops_mat,
        "ops_detail": ops_detail,
    }


# ==============================================================================
# ANALISIS RUMUSAN MASALAH 2: CAKUPAN KATALOG & FAQ PADA 7 TOPIK
# ==============================================================================
def parse_id_list(val) -> list[str]:
    if pd.isna(val):
        return []
    s = str(val).strip()
    if s.upper() in {"NONE", "N/A", "-", ""}:
        return []
    return re.findall(r"(?:FAQ|BRK)-\d+", s.upper())


def run_rm2(df_qa: pd.DataFrame, df_faq: pd.DataFrame, df_rm1: pd.DataFrame) -> dict:
    faq_active = df_faq[df_faq["status_faq"].str.lower() == "aktif"].copy()
    valid_faq_ids = set(faq_active["faq_id"].tolist())
    faq_to_topic = dict(zip(faq_active["faq_id"], faq_active["topik"]))

    valid_prod_ids = set(df_rm1["ID Produk"].tolist())
    prod_price_status = dict(zip(df_rm1["ID Produk"], df_rm1["status_harga"]))

    def map_to_seven_topics(row) -> str:
        intent = str(row["expected_intent"]).strip().lower()
        if intent in INTENT_TO_TOPIC:
            return INTENT_TO_TOPIC[intent]

        for fid in parse_id_list(row["target_faq_id"]):
            if fid in faq_to_topic:
                return faq_to_topic[fid]

        q = str(row["user_query"]).lower()
        keyword_rules = [
            ("Harga", r"\b(harga|brp|berapa|budget|murah|mahal|rp|ribu|juta|diskon|ongkir)\b"),
            ("Ukuran", r"\b(ukuran|size|uk\b|ld\b|lingkar|custom size|all size|fit|tukar)\b"),
            ("Perawatan", r"\b(cuci|rawat|perawatan|dry clean|setrika|jemur|simpan|lerak)\b"),
            ("Pemesanan", r"\b(pesan|order|po\b|pre-order|bayar|dp\b|kirim|ekspedisi|ready|stok|stock|wa\b)\b"),
            ("Kesesuaian Acara Formal", r"\b(acara|formal|kondangan|nikah|wedding|gala|kantor|meeting|santai|kado|hadiah)\b"),
            ("Warna", r"\b(warna|color|hitam|biru|cokelat|coklat|putih|hijau|merah|pink|navy|sogan|luntur|indigo)\b"),
            ("Bahan", r"\b(bahan|kain|sutra|silk|katun|cotton|viscose|lace|brokat|furing|panas|adem)\b"),
        ]
        for topic, pattern in keyword_rules:
            if re.search(pattern, q):
                return topic

        return "Lainnya (Spesifikasi/Rekomendasi Umum)"

    df_rm2 = df_qa.copy()
    df_rm2["faq_ids"] = df_rm2["target_faq_id"].apply(parse_id_list)
    df_rm2["prod_ids"] = df_rm2["target_product_id"].apply(parse_id_list)
    df_rm2["topik_rm2"] = df_rm2.apply(map_to_seven_topics, axis=1)

    df_rm2["faq_valid"] = df_rm2["faq_ids"].apply(
        lambda ids: len(ids) > 0 and all(i in valid_faq_ids for i in ids)
    )
    df_rm2["prod_valid"] = df_rm2["prod_ids"].apply(
        lambda ids: len(ids) > 0 and all(i in valid_prod_ids for i in ids)
    )

    def classify_source_type(row) -> str:
        if row["faq_valid"] and row["prod_valid"]:
            return "FAQ + Katalog"
        if row["faq_valid"]:
            return "FAQ Saja"
        if row["prod_valid"]:
            return "Katalog Saja"
        return "Tidak Terjawab / NONE"

    df_rm2["tipe_sumber"] = df_rm2.apply(classify_source_type, axis=1)
    df_rm2["terjawab_dokumen"] = (df_rm2["faq_valid"] | df_rm2["prod_valid"]).astype(int)

    def check_substance_coverage(row):
        if row["terjawab_dokumen"] == 0:
            return 0, "Tidak ada rujukan FAQ maupun Katalog"

        topik = row["topik_rm2"]
        has_faq = row["faq_valid"]
        prods = row["prod_ids"]

        if topik == "Perawatan" and not has_faq:
            return 0, "Merujuk katalog saja, padahal katalog tidak memuat cara perawatan"
        if topik == "Ukuran" and not has_faq:
            return 0, "Merujuk katalog saja, tidak ada informasi ukuran spesifik per SKU"
        if topik == "Harga" and not has_faq and len(prods) > 0:
            if all(prod_price_status.get(p) == "Pre-Order (Tanpa Nominal)" for p in prods):
                return 0, "Produk Pre-Order (tanpa nominal harga) tanpa rujukan FAQ harga PO"

        return 1, "Terjawab tuntas dari referensi tersedia"

    substance_res = df_rm2.apply(check_substance_coverage, axis=1)
    df_rm2["terjawab_substansi"] = [r[0] for r in substance_res]
    df_rm2["catatan_audit"] = [r[1] for r in substance_res]

    df_oos = df_rm2[df_rm2["expected_intent"] == "out_of_scope"].copy()
    df_inscope = df_rm2[df_rm2["expected_intent"] != "out_of_scope"].copy()
    df_7topik = df_inscope[df_inscope["topik_rm2"].isin(TUJUH_TOPIK)].copy()

    summary_rm2 = (
        df_7topik.groupby("topik_rm2")
        .agg(
            Total_Soal=("test_id", "count"),
            FAQ_Saja=("tipe_sumber", lambda s: (s == "FAQ Saja").sum()),
            Katalog_Saja=("tipe_sumber", lambda s: (s == "Katalog Saja").sum()),
            FAQ_dan_Katalog=("tipe_sumber", lambda s: (s == "FAQ + Katalog").sum()),
            Cakupan_Dokumen_Pct=("terjawab_dokumen", lambda s: s.mean() * 100),
            Cakupan_Substansi_Pct=("terjawab_substansi", lambda s: s.mean() * 100),
            Jumlah_FAQ_Tersedia=("topik_rm2", lambda s: (faq_active["topik"] == s.iloc[0]).sum()),
        )
        .reindex(TUJUH_TOPIK)
        .fillna(0)
        .round(2)
    )
    summary_rm2["Status (<80%)"] = np.where(
        summary_rm2["Cakupan_Substansi_Pct"] < TARGET_THRESHOLD,
        "TAMBAH FAQ / LENGKAPI DATA",
        "Memenuhi Target",
    )

    lainnya_cnt = (df_inscope["topik_rm2"] == "Lainnya (Spesifikasi/Rekomendasi Umum)").sum()

    print(f"\n{'=' * 75}\nHASIL RM 2 — CAKUPAN KATALOG & FAQ PADA 7 TOPIK (TARGET >= 80%)\n{'=' * 75}")
    print(f"Total soal uji                 : {len(df_rm2)}")
    print(f"Soal In-Scope (masuk evaluasi) : {len(df_inscope)}")
    print(
        f"Soal Out-of-Scope (NONE/OOS)   : {len(df_oos)} "
        f"(Valid NONE = {(df_oos['terjawab_dokumen'] == 0).sum()}/{len(df_oos)})"
    )
    print(f"Soal in-scope di luar 7 topik  : {lainnya_cnt}")
    print("\n--- Ringkasan Cakupan per Topik ---")
    print(summary_rm2.to_string())

    df_gaps = df_7topik[df_7topik["terjawab_substansi"] == 0][
        ["test_id", "topik_rm2", "expected_intent", "user_query", "target_faq_id", "target_product_id", "catatan_audit"]
    ]
    print(f"\nJumlah soal dengan gap substansi: {len(df_gaps)}")
    if not df_gaps.empty:
        print(df_gaps.to_string(index=False))

    # Simpan Visualisasi RM 2
    fig, axes = plt.subplots(1, 2, figsize=(15, 5.8))

    source_cols = ["FAQ_Saja", "Katalog_Saja", "FAQ_dan_Katalog"]
    summary_rm2[source_cols].plot(
        kind="barh", stacked=True, ax=axes[0], color=["#4c78a8", "#f58518", "#54a24b"]
    )
    axes[0].set_title("Komposisi Sumber Jawaban per Topik (Jumlah Soal)", fontweight="bold")
    axes[0].set_xlabel("Jumlah Pertanyaan Uji")
    axes[0].set_ylabel("7 Topik Pelanggan")
    axes[0].legend(["FAQ Saja", "Katalog Saja", "Gabungan FAQ + Katalog"], loc="lower right")

    cov_plot = summary_rm2["Cakupan_Substansi_Pct"].sort_values()
    colors_rm2 = ["#d9534f" if v < TARGET_THRESHOLD else "#2e8b57" for v in cov_plot.values]
    bars2 = axes[1].barh(cov_plot.index, cov_plot.values, color=colors_rm2)
    axes[1].axvline(TARGET_THRESHOLD, color="navy", linestyle="--", linewidth=1.8, label="Target 80%")
    axes[1].set_xlim(0, 115)
    axes[1].set_title("RM 2: Persentase Cakupan per Topik vs Target 80%", fontweight="bold")
    axes[1].set_xlabel("Persentase Terjawab (%)")
    axes[1].legend(loc="lower right")

    for bar in bars2:
        w = bar.get_width()
        axes[1].text(w + 1.5, bar.get_y() + bar.get_height() / 2, f"{w:.1f}%", va="center", fontsize=9)

    plt.tight_layout()
    chart_path = OUTPUT_DIR / "rm2_cakupan_topik_faq.png"
    plt.savefig(chart_path, bbox_inches="tight")
    plt.close(fig)
    print(f"[OK] Grafik RM 2 disimpan di: {chart_path}")

    return {"summary_rm2": summary_rm2, "df_rm2": df_rm2, "df_gaps": df_gaps}


# ==============================================================================
# EKSEKUSI UTAMA & EKSPOR EXCEL
# ==============================================================================
def main():
    try:
        path_katalog = resolve_file("katalog_produk_brk.xlsx")
        path_faq = resolve_file("faq_batik_riana_kesuma.xlsx")
        path_qa = resolve_file("dummy_golden_qa_brk.xlsx")
    except FileNotFoundError as exc:
        print(f"[ERROR] {exc}")
        sys.exit(1)

    df_kat = load_sheet_smart(path_katalog, "Katalog Produk + ID", "ID Produk", "BRK-")
    df_faq = load_sheet_smart(path_faq, "Database FAQ", "faq_id", "FAQ-")
    df_qa = load_sheet_smart(path_qa, "dummy_golden_qa", "test_id", "TQ-")

    print(f"Katalog Produk : {len(df_kat)} baris ({path_katalog.name})")
    print(f"Database FAQ   : {len(df_faq)} baris ({path_faq.name})")
    print(f"Golden QA      : {len(df_qa)} baris ({path_qa.name})")

    res_rm1 = run_rm1(df_kat)
    res_rm2 = run_rm2(df_qa, df_faq, res_rm1["df_rm1"])

    excel_out = OUTPUT_DIR / "hasil_eda_rm1_rm2_brk.xlsx"
    with pd.ExcelWriter(excel_out, engine="openpyxl") as writer:
        res_rm1["strict_attr"].to_excel(writer, sheet_name="RM1_Atribut_Ketat")
        res_rm1["strict_cat"].to_excel(writer, sheet_name="RM1_Kategori_Ketat")
        res_rm1["strict_mat"].to_excel(writer, sheet_name="RM1_Matriks_Ketat")
        res_rm1["ops_cat"].to_excel(writer, sheet_name="RM1_Kategori_Operasional")
        res_rm1["strict_detail"].to_excel(writer, sheet_name="RM1_Detail_SKU", index=False)
        res_rm2["summary_rm2"].to_excel(writer, sheet_name="RM2_Cakupan_7_Topik")
        res_rm2["df_rm2"].drop(columns=["faq_ids", "prod_ids"]).to_excel(
            writer, sheet_name="RM2_Detail_Audit_QA", index=False
        )

    print(f"\n[SELESAI] Rekap Excel disimpan di: {excel_out}")


if __name__ == "__main__":
    main()