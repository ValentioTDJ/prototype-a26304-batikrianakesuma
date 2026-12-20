from pathlib import Path
import re
import numpy as np
import pandas as pd
import streamlit as st

# ==============================================================================
# KONFIGURASI KONSTANTA & PARAMETER AUDIT (Rumusan Masalah 1 dan 2)
# ==============================================================================
TARGET_THRESHOLD = 80.0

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
# PEMBACAAN FILE & DETEKSI KOLOM FLEKSIBEL
# ==============================================================================
def get_base_dir() -> Path:
    return Path(__file__).resolve().parent.parent


def resolve_file(filename: str) -> Path:
    base_dir = get_base_dir()
    data_dir = base_dir / "data"
    for candidate in (data_dir / filename, base_dir / filename):
        if candidate.exists():
            return candidate
    raise FileNotFoundError(
        f"File '{filename}' tidak ditemukan di '{data_dir}' maupun '{base_dir}'."
    )


def load_sheet_smart(
    filepath: Path,
    sheet_name: str,
    anchor_candidates: list[str],
    id_prefix: str | None = None,
    filter_col_fallback: str | None = None,
) -> pd.DataFrame:
    """Deteksi baris header otomatis dan buang baris kosong/ringkasan berdasarkan prefix ID."""
    raw = pd.read_excel(filepath, sheet_name=sheet_name, header=None)
    header_idx = None
    matched_anchor = None

    for i in range(min(15, len(raw))):
        row_vals = [str(v).strip() for v in raw.iloc[i].tolist()]
        for cand in anchor_candidates:
            if cand in row_vals:
                header_idx = i
                matched_anchor = cand
                break
        if header_idx is not None:
            break

    if header_idx is None:
        raise ValueError(
            f"Header {anchor_candidates} tidak ditemukan di sheet '{sheet_name}' ({filepath.name})."
        )

    df = pd.read_excel(filepath, sheet_name=sheet_name, header=header_idx)
    df.columns = [str(c).strip() for c in df.columns]
    df = df.dropna(how="all").copy()

    # Filter baris berdasarkan prefix ID agar baris ringkasan/total Excel tidak ikut terbaca
    if id_prefix is not None:
        target_col = matched_anchor
        if filter_col_fallback and filter_col_fallback in df.columns:
            target_col = filter_col_fallback
        if target_col in df.columns:
            df = df[
                df[target_col].astype(str).str.strip().str.startswith(id_prefix)
            ].copy()

    for col in df.select_dtypes(include="object").columns:
        df[col] = df[col].astype(str).str.strip()
        df.loc[df[col].isin(["nan", "None", ""]), col] = np.nan

    return df.reset_index(drop=True)


def find_col(df: pd.DataFrame, candidates: list[str], required: bool = False) -> str | None:
    lower_map = {c.lower(): c for c in df.columns}
    for cand in candidates:
        if cand.lower() in lower_map:
            return lower_map[cand.lower()]
    if required:
        raise KeyError(
            f"Tidak menemukan kolom {candidates}. Kolom tersedia: {list(df.columns)}"
        )
    return None


def fmt_rp(val: float) -> str:
    if pd.isna(val):
        return "Rp0"
    return f"Rp{val:,.0f}".replace(",", ".")


def fmt_rp_short(val: float) -> str:
    if pd.isna(val):
        return "Rp0"
    if abs(val) >= 1e9:
        return f"Rp{val / 1e9:.2f} M"
    if abs(val) >= 1e6:
        return f"Rp{val / 1e6:.1f} jt"
    return fmt_rp(val)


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


def parse_id_list(val) -> list[str]:
    if pd.isna(val):
        return []
    s = str(val).strip()
    if s.upper() in {"NONE", "N/A", "-", ""}:
        return []
    return re.findall(r"(?:FAQ|BRK)-\d+", s.upper())


# ==============================================================================
# PEMROSESAN KELENGKAPAN 6 ATRIBUT INTI KATALOG
# ==============================================================================
def build_rm1_tables(df_kat: pd.DataFrame) -> dict:
    df_rm1 = df_kat.copy()
    df_rm1["status_harga"] = df_rm1["Harga (Rp)"].apply(classify_price)
    df_rm1["Status_Harga"] = np.where(
        df_rm1["Harga (Rp)"].astype(str).str.lower().str.contains("pre-order"),
        "Pre-Order",
        "Ready / Harga Tertera",
    )

    size_regex = r"\b(size|ukuran|cm|all size|s/m|m/l|xl|lingkar dada|chest|waist|panjang baju)\b"
    care_regex = r"\b(care|wash|dry clean|iron|bleach|cuci|perawatan|lerak|setrika|jemur)\b"

    has_size_in_desc = df_rm1["Deskripsi"].fillna("").str.lower().str.contains(size_regex, regex=True)
    has_care_in_desc = df_rm1["Deskripsi"].fillna("").str.lower().str.contains(care_regex, regex=True)

    strict_detail = pd.DataFrame({
        "ID Produk": df_rm1["ID Produk"],
        "Nama Produk": df_rm1["Nama Produk"],
        "Kategori": df_rm1["Kategori"],
        "Status_Harga": df_rm1["Status_Harga"],
        "Harga": df_rm1["status_harga"].isin(["Harga Tetap", "Rentang Harga"]).astype(int),
        "Bahan": df_rm1["Bahan"].notna().astype(int),
        "Warna": df_rm1["Warna"].notna().astype(int),
        "Ukuran": has_size_in_desc.astype(int),
        "Cara Perawatan": has_care_in_desc.astype(int),
        "Deskripsi": (df_rm1["Deskripsi"].fillna("").str.len() >= 30).astype(int),
    })
    strict_detail["Lengkap_6_Atribut"] = (strict_detail[ATRIBUT_INTI].sum(axis=1) == 6).astype(int)
    strict_detail["Skor_Kelengkapan_%"] = (strict_detail[ATRIBUT_INTI].mean(axis=1) * 100).round(2)

    ops_detail = strict_detail.copy()
    ops_detail["Harga"] = df_rm1["Harga (Rp)"].notna().astype(int)
    ops_detail["Ukuran"] = (
        has_size_in_desc | df_rm1["Kategori"].isin(KATEGORI_TERCAKUP_SIZE_CHART)
    ).astype(int)
    ops_detail["Lengkap_6_Atribut"] = (ops_detail[ATRIBUT_INTI].sum(axis=1) == 6).astype(int)
    ops_detail["Skor_Kelengkapan_%"] = (ops_detail[ATRIBUT_INTI].mean(axis=1) * 100).round(2)

    return {
        "df_kat_enriched": df_rm1,
        "strict_detail": strict_detail,
        "ops_detail": ops_detail,
    }


# ==============================================================================
# PEMROSESAN CAKUPAN KATALOG & FAQ PADA 7 TOPIK
# ==============================================================================
def build_rm2_tables(df_qa: pd.DataFrame, df_faq: pd.DataFrame, df_kat_enriched: pd.DataFrame) -> dict:
    faq_active = df_faq[df_faq["status_faq"].str.lower() == "aktif"].copy()
    valid_faq_ids = set(faq_active["faq_id"].tolist())
    faq_to_topic = dict(zip(faq_active["faq_id"], faq_active["topik"]))

    valid_prod_ids = set(df_kat_enriched["ID Produk"].tolist())
    prod_price_status = dict(zip(df_kat_enriched["ID Produk"], df_kat_enriched["status_harga"]))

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
        .reset_index()
    )
    summary_rm2["Status"] = np.where(
        summary_rm2["Cakupan_Substansi_Pct"] < TARGET_THRESHOLD,
        "Perlu Dilengkapi (<80%)",
        "Memenuhi Target (>=80%)",
    )

    return {
        "faq_active": faq_active,
        "df_rm2": df_rm2,
        "df_oos": df_oos,
        "df_inscope": df_inscope,
        "summary_rm2": summary_rm2,
    }


# ==============================================================================
# MASUKIN SELURUH DATA 
# ==============================================================================
@st.cache_data(show_spinner="Memuat & memproses 7 file dataset Batik Riana Kesuma...")
def load_all_data() -> dict:
    p_kat = resolve_file("katalog_produk_brk.xlsx")
    p_cust = resolve_file("dummy_customers_brk.xlsx")
    p_tx = resolve_file("dummy_transactions_brk.xlsx")
    p_ev = resolve_file("dummy_storefront_events_brk.xlsx")
    p_chat = resolve_file("dummy_chat_logs_brk.xlsx")
    p_faq = resolve_file("faq_batik_riana_kesuma.xlsx")
    p_qa = resolve_file("dummy_golden_qa_brk.xlsx")

    # 1. Baca seluruh file 
    df_kat = load_sheet_smart(p_kat, "Katalog Produk + ID", ["ID Produk"], "BRK-")
    df_cust = load_sheet_smart(p_cust, "dummy_customers", ["customer_id"], "CUST-")
    df_tx = load_sheet_smart(p_tx, "dummy_transactions", ["order_id"], "ORD-")
    df_items = load_sheet_smart(p_tx, "dummy_transaction_items", ["item_id"], "ITEM-")
    df_ev = load_sheet_smart(
        p_ev,
        "dummy_storefront_events",
        ["event_id", "session_id", "event_type"],
        id_prefix="EVT-",
    )
    df_chat = load_sheet_smart(
        p_chat,
        "dummy_chat_logs",
        ["log_id", "chat_id", "session_id"],
        id_prefix="SES-",
        filter_col_fallback="session_id",
    )
    df_faq = load_sheet_smart(p_faq, "Database FAQ", ["faq_id"], "FAQ-")
    df_qa = load_sheet_smart(p_qa, "dummy_golden_qa", ["test_id"], "TQ-")

    # 2. Enrich Katalog 
    rm1_res = build_rm1_tables(df_kat)
    df_kat_enriched = rm1_res["df_kat_enriched"]

    # 3. cleaning & merge Transaksi + Detail Item + Katalog + Pelanggan
    items = df_items.copy()
    items["qty"] = pd.to_numeric(items["qty"], errors="coerce").fillna(0)
    items["harga_satuan"] = pd.to_numeric(items["harga_satuan"], errors="coerce").fillna(0)
    items["subtotal_calc"] = items["qty"] * items["harga_satuan"]

    tx = df_tx.copy()
    tx["order_date"] = pd.to_datetime(tx["order_date"], errors="coerce")
    tx["bulan"] = tx["order_date"].dt.to_period("M").astype(str)

    order_agg = items.groupby("order_id", as_index=False).agg(
        jumlah_item_calc=("item_id", "count"),
        total_qty_calc=("qty", "sum"),
        total_transaksi_calc=("subtotal_calc", "sum"),
    )
    tx = tx.merge(order_agg, on="order_id", how="left")
    tx["total_transaksi_calc"] = tx["total_transaksi_calc"].fillna(0)
    tx["total_qty_calc"] = tx["total_qty_calc"].fillna(0)

    is_cancelled = tx["status_pesanan"].fillna("").str.lower().str.contains("batal|cancel")
    tx["is_valid_sale"] = ~is_cancelled

    tx = tx.merge(
        df_cust[["customer_id", "nama", "kota", "segmen_preferensi"]],
        on="customer_id",
        how="left",
    )

    items_full = (
        items.merge(
            tx[
                [
                    "order_id",
                    "customer_id",
                    "nama",
                    "kota",
                    "segmen_preferensi",
                    "order_date",
                    "bulan",
                    "status_pesanan",
                    "metode_pembayaran",
                    "is_valid_sale",
                ]
            ],
            on="order_id",
            how="left",
        )
        .merge(
            df_kat_enriched[
                ["ID Produk", "Kategori", "Nama Produk", "Harga (Rp)", "Status_Harga", "Bahan", "Warna"]
            ],
            left_on="product_id",
            right_on="ID Produk",
            how="left",
        )
    )

    # 4. cleaning Storefront Events (termasuk deteksi kolom keyword_pencarian)
    ev = df_ev.copy()
    col_type = find_col(ev, ["event_type", "activity_type", "tipe_aktivitas"], required=True)
    col_prod = find_col(ev, ["product_id", "id_produk", "target_product_id"])
    col_query = find_col(
        ev,
        ["keyword_pencarian", "search_query", "query", "keyword", "kata_kunci", "search_term"],
    )
    col_sess = find_col(ev, ["session_id"])
    col_cust_ev = find_col(ev, ["customer_id"])

    ev["event_clean"] = ev[col_type].astype(str).str.strip().str.lower()
    ev["prod_col"] = ev[col_prod] if col_prod else np.nan
    ev["query_col"] = ev[col_query] if col_query else np.nan
    ev["sess_col"] = ev[col_sess] if col_sess else np.nan
    ev["cust_col"] = ev[col_cust_ev] if col_cust_ev else "GUEST"
    ev["is_registered"] = ev["cust_col"].fillna("GUEST").astype(str).str.startswith("CUST-")

    # 5. cleaning Chat Logs
    chat = df_chat.copy()
    col_src = find_col(chat, ["retrieved_source_id", "source_id", "sumber_referensi"])
    col_score = find_col(chat, ["feedback_score", "rating", "skor_feedback"])
    col_rt = find_col(
        chat, ["response_time", "response_time_sec", "response_time_detik", "waktu_respon"]
    )
    col_cust_chat = find_col(chat, ["customer_id"])
    col_sess_chat = find_col(chat, ["session_id"])
    col_q_chat = find_col(chat, ["user_message", "user_query", "pertanyaan", "pesan_pengguna"])
    col_a_chat = find_col(chat, ["bot_response", "assistant_response", "jawaban_bot", "jawaban"])

    chat["score_num"] = pd.to_numeric(chat[col_score], errors="coerce") if col_score else np.nan
    if col_rt:
        chat["rt_num"] = pd.to_numeric(
            chat[col_rt].astype(str).str.replace(r"[^0-9.]", "", regex=True), errors="coerce"
        )
    else:
        chat["rt_num"] = np.nan

    def classify_ref(val) -> str:
        if pd.isna(val):
            return "NONE (Di Luar Dokumen)"
        s = str(val).upper()
        has_faq = bool(re.search(r"FAQ-\d+", s))
        has_brk = bool(re.search(r"BRK-\d+", s))
        if has_faq and has_brk:
            return "Gabungan (FAQ + Katalog)"
        if has_faq:
            return "Hanya FAQ"
        if has_brk:
            return "Hanya Katalog"
        return "NONE (Di Luar Dokumen)"

    chat["tipe_referensi"] = chat[col_src].apply(classify_ref) if col_src else "Tidak Diketahui"
    chat["source_raw"] = chat[col_src] if col_src else np.nan
    chat["cust_col"] = chat[col_cust_chat] if col_cust_chat else np.nan
    chat["sess_col"] = chat[col_sess_chat] if col_sess_chat else np.nan
    if col_q_chat:
        chat["pesan_user"] = chat[col_q_chat]
    if col_a_chat:
        chat["respon_bot"] = chat[col_a_chat]

    # 6. Bangun RM 2
    rm2_res = build_rm2_tables(df_qa, df_faq, df_kat_enriched)

    return {
        "df_kat": df_kat_enriched,
        "df_cust": df_cust,
        "tx": tx,
        "items_full": items_full,
        "ev": ev,
        "chat": chat,
        "rm1": rm1_res,
        "rm2": rm2_res,
    }