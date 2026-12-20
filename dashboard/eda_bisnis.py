from pathlib import Path
import re
import sys
import warnings

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns

warnings.filterwarnings("ignore")
sns.set_theme(style="whitegrid")
plt.rcParams["figure.dpi"] = 150

# ==============================================================================
# KONFIGURASI PATH
# ==============================================================================
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
OUTPUT_DIR = BASE_DIR / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


# ==============================================================================
# UTILITAS PEMBACAAN FILE & DETEKSI KOLOM FLEKSIBEL
# ==============================================================================
def resolve_file(filename: str) -> Path:
    for candidate in (DATA_DIR / filename, BASE_DIR / filename):
        if candidate.exists():
            return candidate
    raise FileNotFoundError(
        f"File '{filename}' tidak ditemukan di '{DATA_DIR}' maupun '{BASE_DIR}'."
    )


def load_sheet_smart(
    filepath: Path,
    sheet_name: str,
    anchor_candidates: list[str],
    id_prefix: str | None = None,
) -> pd.DataFrame:
    """Cari baris header otomatis berdasarkan salah satu kandidat nama kolom."""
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

    if id_prefix is not None and matched_anchor is not None:
        df = df[
            df[matched_anchor].astype(str).str.strip().str.startswith(id_prefix)
        ].copy()

    for col in df.select_dtypes(include="object").columns:
        df[col] = df[col].astype(str).str.strip()
        df.loc[df[col].isin(["nan", "None", ""]), col] = np.nan

    return df.reset_index(drop=True)


def find_col(df: pd.DataFrame, candidates: list[str], required: bool = False) -> str | None:
    """Cari kolom secara case-insensitive dari daftar alias."""
    lower_map = {c.lower(): c for c in df.columns}
    for cand in candidates:
        if cand.lower() in lower_map:
            return lower_map[cand.lower()]
    if required:
        raise KeyError(f"Tidak menemukan kolom {candidates}. Kolom tersedia: {list(df.columns)}")
    return None


def fmt_rp(val: float) -> str:
    return f"Rp{val:,.0f}".replace(",", ".")


# ==============================================================================
# PILAR 1: PERFORMA PENJUALAN & PRODUK
# ==============================================================================
def analyze_sales(
    df_tx: pd.DataFrame, df_items: pd.DataFrame, df_kat: pd.DataFrame
) -> dict:
    tx = df_tx.copy()
    items = df_items.copy()

    # Pastikan numerik dan hitung ulang subtotal (mengatasi rumus Excel yang terbaca NaN)
    items["qty"] = pd.to_numeric(items["qty"], errors="coerce").fillna(0)
    items["harga_satuan"] = pd.to_numeric(items["harga_satuan"], errors="coerce").fillna(0)
    items["subtotal_calc"] = items["qty"] * items["harga_satuan"]

    # Gabungkan status_pesanan & order_date dari header transaksi ke detail item
    tx["order_date"] = pd.to_datetime(tx["order_date"], errors="coerce")
    tx["bulan"] = tx["order_date"].dt.to_period("M").astype(str)

    order_agg = (
        items.groupby("order_id", as_index=False)
        .agg(
            jumlah_item_calc=("item_id", "count"),
            total_qty_calc=("qty", "sum"),
            total_transaksi_calc=("subtotal_calc", "sum"),
        )
    )
    tx = tx.merge(order_agg, on="order_id", how="left")
    tx["total_transaksi_calc"] = tx["total_transaksi_calc"].fillna(0)
    tx["total_qty_calc"] = tx["total_qty_calc"].fillna(0)

    # Identifikasi pesanan non-batal (realisasi)
    is_cancelled = tx["status_pesanan"].fillna("").str.lower().str.contains("batal|cancel")
    tx["is_valid_sale"] = ~is_cancelled
    tx_valid = tx[tx["is_valid_sale"]].copy()

    # Gabungkan detail item dengan status pesanan dan atribut katalog
    items_full = (
        items.merge(
            tx[["order_id", "customer_id", "order_date", "bulan", "status_pesanan", "metode_pembayaran", "is_valid_sale"]],
            on="order_id",
            how="left",
        )
        .merge(
            df_kat[["ID Produk", "Kategori", "Nama Produk", "Harga (Rp)", "Bahan", "Warna"]],
            left_on="product_id",
            right_on="ID Produk",
            how="left",
        )
    )
    items_valid = items_full[items_full["is_valid_sale"]].copy()

    # KPI Utama
    total_orders = len(tx)
    valid_orders = len(tx_valid)
    cancel_rate = (1 - valid_orders / total_orders) * 100 if total_orders else 0
    total_revenue = tx_valid["total_transaksi_calc"].sum()
    aov = tx_valid["total_transaksi_calc"].mean() if valid_orders else 0
    total_units = items_valid["qty"].sum()

    # Tren Bulanan
    monthly_sales = (
        tx_valid.groupby("bulan", as_index=False)
        .agg(
            Jumlah_Order=("order_id", "count"),
            Total_Unit=("total_qty_calc", "sum"),
            Omzet_Rp=("total_transaksi_calc", "sum"),
            AOV_Rp=("total_transaksi_calc", "mean"),
        )
        .sort_values("bulan")
    )

    # Performa per Kategori
    cat_sales = (
        items_valid.groupby("Kategori", as_index=False)
        .agg(
            Jumlah_SKU_Terjual=("product_id", "nunique"),
            Unit_Terjual=("qty", "sum"),
            Omzet_Rp=("subtotal_calc", "sum"),
        )
        .sort_values("Omzet_Rp", ascending=False)
    )
    cat_sales["Kontribusi_Omzet_%"] = (cat_sales["Omzet_Rp"] / total_revenue * 100).round(2)

    # Performa per Produk (gabung seluruh 44 SKU agar produk 0 penjualan tetap terlihat)
    prod_agg = (
        items_valid.groupby("product_id", as_index=False)
        .agg(
            Jumlah_Order=("order_id", "nunique"),
            Unit_Terjual=("qty", "sum"),
            Omzet_Rp=("subtotal_calc", "sum"),
        )
    )
    prod_sales = (
        df_kat[["ID Produk", "Kategori", "Nama Produk", "Harga (Rp)", "Bahan"]]
        .merge(prod_agg, left_on="ID Produk", right_on="product_id", how="left")
        .drop(columns=["product_id"])
    )
    for col in ["Jumlah_Order", "Unit_Terjual", "Omzet_Rp"]:
        prod_sales[col] = prod_sales[col].fillna(0)
    prod_sales["Status_Harga"] = np.where(
        prod_sales["Harga (Rp)"].astype(str).str.lower().str.contains("pre-order"),
        "Pre-Order",
        "Ready / Harga Tertera",
    )
    prod_sales = prod_sales.sort_values(["Omzet_Rp", "Unit_Terjual"], ascending=False)

    # Status Pesanan, Metode Pembayaran, & Ukuran Terlaris
    status_dist = tx.groupby("status_pesanan", as_index=False).agg(
        Jumlah_Order=("order_id", "count"),
        Nilai_Rp=("total_transaksi_calc", "sum"),
    )
    payment_dist = (
        tx_valid.groupby("metode_pembayaran", as_index=False)
        .agg(Jumlah_Order=("order_id", "count"), Omzet_Rp=("total_transaksi_calc", "sum"))
        .sort_values("Omzet_Rp", ascending=False)
    )
    size_dist = (
        items_valid.groupby("ukuran", as_index=False)
        .agg(Unit_Terjual=("qty", "sum"), Omzet_Rp=("subtotal_calc", "sum"))
        .sort_values("Unit_Terjual", ascending=False)
    )

    print(f"\n{'=' * 75}\nPILAR 1 — PERFORMA PENJUALAN & PRODUK\n{'=' * 75}")
    print(f"Total Order (Semua Status) : {total_orders}")
    print(f"Order Valid (Non-Batal)    : {valid_orders} (Tingkat Pembatalan: {cancel_rate:.1f}%)")
    print(f"Total Unit Terjual         : {int(total_units)} pcs")
    print(f"Total Omzet Bersih         : {fmt_rp(total_revenue)}")
    print(f"Average Order Value (AOV)  : {fmt_rp(aov)}")
    print(f"SKU tanpa penjualan (0 pcs): {(prod_sales['Unit_Terjual'] == 0).sum()} / {len(prod_sales)} SKU")

    print("\n--- Kontribusi Omzet per Kategori ---")
    print(cat_sales.to_string(index=False))
    print("\n--- Top 10 Produk berdasarkan Omzet ---")
    print(prod_sales.head(10)[["ID Produk", "Nama Produk", "Kategori", "Status_Harga", "Unit_Terjual", "Omzet_Rp"]].to_string(index=False))
    print("\n--- Distribusi Status Pesanan ---")
    print(status_dist.to_string(index=False))

    # Grafik Pilar 1: Tren Bulanan + Omzet per Kategori
    fig, axes = plt.subplots(1, 2, figsize=(15, 5.5))

    axes[0].plot(
        monthly_sales["bulan"],
        monthly_sales["Omzet_Rp"] / 1e6,
        marker="o",
        linewidth=2.2,
        color="#2c5f8a",
    )
    axes[0].fill_between(monthly_sales["bulan"], monthly_sales["Omzet_Rp"] / 1e6, alpha=0.12, color="#2c5f8a")
    axes[0].set_title("Tren Omzet Bersih Bulanan (Juta Rp)", fontweight="bold")
    axes[0].set_xlabel("Bulan")
    axes[0].set_ylabel("Omzet (Juta Rp)")
    axes[0].tick_params(axis="x", rotation=45)

    cat_plot = cat_sales.sort_values("Omzet_Rp")
    bars = axes[1].barh(cat_plot["Kategori"], cat_plot["Omzet_Rp"] / 1e6, color="#3b8c6e")
    axes[1].set_title("Kontribusi Omzet per Kategori Produk (Juta Rp)", fontweight="bold")
    axes[1].set_xlabel("Omzet (Juta Rp)")
    axes[1].set_xlim(0, (cat_plot["Omzet_Rp"].max() / 1e6) * 1.22 if len(cat_plot) else 10)
    for bar, pct in zip(bars, cat_plot["Kontribusi_Omzet_%"]):
        w = bar.get_width()
        axes[1].text(w + 0.5, bar.get_y() + bar.get_height() / 2, f"Rp{w:.1f}jt ({pct:.1f}%)", va="center", fontsize=8.5)

    plt.tight_layout()
    chart_path = OUTPUT_DIR / "bisnis_1_penjualan_kategori.png"
    plt.savefig(chart_path, bbox_inches="tight")
    plt.close(fig)
    print(f"\n[OK] Grafik Pilar 1 disimpan di: {chart_path}")

    return {
        "tx": tx,
        "tx_valid": tx_valid,
        "items_valid": items_valid,
        "monthly_sales": monthly_sales,
        "cat_sales": cat_sales,
        "prod_sales": prod_sales,
        "status_dist": status_dist,
        "payment_dist": payment_dist,
        "size_dist": size_dist,
    }


# ==============================================================================
# PILAR 2: SEGMENTASI & NILAI PELANGGAN (CUSTOMER ANALYTICS)
# ==============================================================================
def analyze_customers(df_cust: pd.DataFrame, tx_valid: pd.DataFrame) -> dict:
    cust = df_cust.copy()

    cust_tx = (
        tx_valid.groupby("customer_id", as_index=False)
        .agg(
            Frekuensi_Order=("order_id", "count"),
            Total_Belanja_Rp=("total_transaksi_calc", "sum"),
            Rata2_Order_Rp=("total_transaksi_calc", "mean"),
            Transaksi_Terakhir=("order_date", "max"),
        )
    )
    cust_full = cust.merge(cust_tx, on="customer_id", how="left")
    for col in ["Frekuensi_Order", "Total_Belanja_Rp", "Rata2_Order_Rp"]:
        cust_full[col] = cust_full[col].fillna(0)

    active_buyers = cust_full[cust_full["Frekuensi_Order"] > 0]
    repeat_buyers = cust_full[cust_full["Frekuensi_Order"] >= 2]
    repeat_rate = (len(repeat_buyers) / len(active_buyers) * 100) if len(active_buyers) else 0

    seg_summary = (
        cust_full.groupby("segmen_preferensi", as_index=False)
        .agg(
            Total_Pelanggan=("customer_id", "count"),
            Pembeli_Aktif=("Frekuensi_Order", lambda s: (s > 0).sum()),
            Total_Order=("Frekuensi_Order", "sum"),
            Total_Omzet_Rp=("Total_Belanja_Rp", "sum"),
            Rata2_Belanja_Per_Pelanggan=("Total_Belanja_Rp", "mean"),
        )
        .sort_values("Total_Omzet_Rp", ascending=False)
    )

    kota_summary = (
        cust_full.groupby("kota", as_index=False)
        .agg(
            Total_Pelanggan=("customer_id", "count"),
            Total_Order=("Frekuensi_Order", "sum"),
            Total_Omzet_Rp=("Total_Belanja_Rp", "sum"),
        )
        .sort_values("Total_Omzet_Rp", ascending=False)
    )

    top_customers = cust_full.sort_values("Total_Belanja_Rp", ascending=False).head(10)

    print(f"\n{'=' * 75}\nPILAR 2 — SEGMENTASI & NILAI PELANGGAN\n{'=' * 75}")
    print(f"Total Pelanggan Terdaftar : {len(cust_full)}")
    print(f"Pelanggan Pernah Belanja  : {len(active_buyers)} ({len(active_buyers)/len(cust_full)*100:.1f}%)")
    print(f"Repeat Buyers (>=2 order) : {len(repeat_buyers)} (Repeat Rate: {repeat_rate:.1f}% dari pembeli aktif)")
    print("\n--- Performa per Segmen Preferensi ---")
    print(seg_summary.to_string(index=False))
    print("\n--- Top 8 Kota berdasarkan Omzet ---")
    print(kota_summary.head(8).to_string(index=False))

    # Grafik Pilar 2: Omzet per Segmen & Top Kota
    fig, axes = plt.subplots(1, 2, figsize=(15, 5.5))

    seg_plot = seg_summary.sort_values("Total_Omzet_Rp")
    axes[0].barh(seg_plot["segmen_preferensi"], seg_plot["Total_Omzet_Rp"] / 1e6, color="#6a5acd")
    axes[0].set_title("Total Omzet per Segmen Preferensi (Juta Rp)", fontweight="bold")
    axes[0].set_xlabel("Omzet (Juta Rp)")

    kota_plot = kota_summary.head(8).sort_values("Total_Omzet_Rp")
    axes[1].barh(kota_plot["kota"], kota_plot["Total_Omzet_Rp"] / 1e6, color="#e07a5f")
    axes[1].set_title("Top 8 Kota Penyumbang Omzet (Juta Rp)", fontweight="bold")
    axes[1].set_xlabel("Omzet (Juta Rp)")

    plt.tight_layout()
    chart_path = OUTPUT_DIR / "bisnis_2_segmen_pelanggan.png"
    plt.savefig(chart_path, bbox_inches="tight")
    plt.close(fig)
    print(f"\n[OK] Grafik Pilar 2 disimpan di: {chart_path}")

    return {
        "cust_full": cust_full,
        "seg_summary": seg_summary,
        "kota_summary": kota_summary,
        "top_customers": top_customers,
    }


# ==============================================================================
# PILAR 3: FUNNEL STOREFRONT & PELUANG KONVERSI
# ==============================================================================
def analyze_storefront(
    df_events: pd.DataFrame, prod_sales: pd.DataFrame
) -> dict:
    ev = df_events.copy()

    col_type = find_col(ev, ["event_type", "activity_type", "tipe_aktivitas"], required=True)
    col_prod = find_col(ev, ["product_id", "id_produk", "target_product_id"])
    col_query = find_col(ev, ["search_query", "query", "keyword", "kata_kunci", "search_term"])
    col_sess = find_col(ev, ["session_id"])

    ev["event_clean"] = ev[col_type].astype(str).str.strip().str.lower()

    funnel_counts = ev["event_clean"].value_counts().rename_axis("event_type").reset_index(name="jumlah_event")
    n_views = int((ev["event_clean"] == "view_product").sum())
    n_cart = int((ev["event_clean"] == "add_to_cart").sum())
    n_chat = int((ev["event_clean"] == "click_chatbot").sum())
    n_search = int((ev["event_clean"] == "search_query").sum())
    view_to_cart = (n_cart / n_views * 100) if n_views else 0

    # Analisis High-View / Low-Purchase per produk
    high_view_df = pd.DataFrame()
    if col_prod is not None:
        views_by_prod = (
            ev[ev["event_clean"] == "view_product"]
            .groupby(col_prod)
            .size()
            .rename("Jumlah_View")
        )
        cart_by_prod = (
            ev[ev["event_clean"] == "add_to_cart"]
            .groupby(col_prod)
            .size()
            .rename("Add_to_Cart")
        )
        high_view_df = (
            prod_sales[["ID Produk", "Nama Produk", "Kategori", "Status_Harga", "Unit_Terjual", "Omzet_Rp"]]
            .merge(views_by_prod, left_on="ID Produk", right_index=True, how="left")
            .merge(cart_by_prod, left_on="ID Produk", right_index=True, how="left")
        )
        high_view_df["Jumlah_View"] = high_view_df["Jumlah_View"].fillna(0).astype(int)
        high_view_df["Add_to_Cart"] = high_view_df["Add_to_Cart"].fillna(0).astype(int)
        high_view_df["View_to_Cart_%"] = np.where(
            high_view_df["Jumlah_View"] > 0,
            (high_view_df["Add_to_Cart"] / high_view_df["Jumlah_View"] * 100).round(1),
            0.0,
        )
        high_view_df = high_view_df.sort_values(["Jumlah_View", "Add_to_Cart"], ascending=[False, True])

    # Analisis Search Query (Peluang Permintaan Pasar / Out-of-Scope)
    search_df = pd.DataFrame()
    if col_query is not None:
        s_rows = ev[ev["event_clean"] == "search_query"].copy()
        s_rows["q_clean"] = s_rows[col_query].dropna().astype(str).str.strip().str.lower()
        search_df = (
            s_rows["q_clean"]
            .value_counts()
            .rename_axis("kata_kunci")
            .reset_index(name="frekuensi")
        )

    print(f"\n{'=' * 75}\nPILAR 3 — FUNNEL STOREFRONT & PELUANG KONVERSI\n{'=' * 75}")
    print(f"Total Event Storefront : {len(ev)}" + (f" | Sesi Unik: {ev[col_sess].nunique()}" if col_sess else ""))
    print(f"View Product           : {n_views}")
    print(f"Search Query           : {n_search}")
    print(f"Click Chatbot          : {n_chat}")
    print(f"Add to Cart            : {n_cart} (Rasio View-to-Cart: {view_to_cart:.1f}%)")

    if not high_view_df.empty:
        print("\n--- Top 10 Produk Paling Sering Dilihat vs Add-to-Cart & Penjualan ---")
        print(
            high_view_df.head(10)[
                ["ID Produk", "Nama Produk", "Status_Harga", "Jumlah_View", "Add_to_Cart", "Unit_Terjual"]
            ].to_string(index=False)
        )

    if not search_df.empty:
        print("\n--- Top 10 Kata Kunci Pencarian Pelanggan ---")
        print(search_df.head(10).to_string(index=False))

    # Grafik Pilar 3: Funnel + High-View Products
    fig, axes = plt.subplots(1, 2, figsize=(15, 5.5))

    funnel_labels = ["View Product", "Search Query", "Click Chatbot", "Add to Cart"]
    funnel_vals = [n_views, n_search, n_chat, n_cart]
    bars = axes[0].bar(funnel_labels, funnel_vals, color=["#4c78a8", "#72b7b2", "#f58518", "#54a24b"])
    axes[0].set_title("Distribusi Aktivitas Pengunjung Storefront", fontweight="bold")
    axes[0].set_ylabel("Jumlah Event")
    for bar in bars:
        h = bar.get_height()
        axes[0].text(bar.get_x() + bar.get_width() / 2, h + 2, f"{int(h)}", ha="center", fontsize=9)

    if not high_view_df.empty:
        hv_top = high_view_df.head(8).sort_values("Jumlah_View")
        y = np.arange(len(hv_top))
        axes[1].barh(y - 0.18, hv_top["Jumlah_View"], height=0.35, label="Jumlah View", color="#4c78a8")
        axes[1].barh(y + 0.18, hv_top["Unit_Terjual"], height=0.35, label="Unit Terjual", color="#e45756")
        axes[1].set_yticks(y)
        axes[1].set_yticklabels(hv_top["ID Produk"] + " (" + hv_top["Status_Harga"].str[:2] + ")")
        axes[1].set_title("Top 8 Produk High-View vs Unit Terjual (Pr=PO, Re=Ready)", fontweight="bold")
        axes[1].set_xlabel("Jumlah")
        axes[1].legend()

    plt.tight_layout()
    chart_path = OUTPUT_DIR / "bisnis_3_funnel_storefront.png"
    plt.savefig(chart_path, bbox_inches="tight")
    plt.close(fig)
    print(f"\n[OK] Grafik Pilar 3 disimpan di: {chart_path}")

    return {
        "funnel_counts": funnel_counts,
        "high_view_df": high_view_df,
        "search_df": search_df,
    }


# ==============================================================================
# PILAR 4: DAMPAK CHATBOT PADA KEPUASAN & KONVERSI
# ==============================================================================
def analyze_chatbot(df_chat: pd.DataFrame, tx_valid: pd.DataFrame, df_cust: pd.DataFrame) -> dict:
    chat = df_chat.copy()

    col_src = find_col(chat, ["retrieved_source_id", "source_id", "sumber_referensi"])
    col_score = find_col(chat, ["feedback_score", "rating", "skor_feedback"])
    col_rt = find_col(chat, ["response_time", "response_time_sec", "response_time_detik", "waktu_respon"])
    col_cust = find_col(chat, ["customer_id"])
    col_sess = find_col(chat, ["session_id"])

    if col_score:
        chat["score_num"] = pd.to_numeric(chat[col_score], errors="coerce")
    if col_rt:
        chat["rt_num"] = pd.to_numeric(
            chat[col_rt].astype(str).str.replace(r"[^0-9.]", "", regex=True), errors="coerce"
        )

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

    ref_summary = (
        chat.groupby("tipe_referensi", as_index=False)
        .agg(
            Jumlah_Log=("tipe_referensi", "count"),
            Rata2_Feedback=("score_num", "mean") if col_score else ("tipe_referensi", "count"),
            Rata2_Response_Time=("rt_num", "mean") if col_rt else ("tipe_referensi", "count"),
        )
        .round(2)
    )

    # Perbandingan Konversi Pelanggan: Pernah Chat vs Tidak Pernah Chat
    conv_compare = pd.DataFrame()
    if col_cust:
        chat_custs = set(chat[col_cust].dropna().unique())
        buyer_custs = set(tx_valid["customer_id"].dropna().unique())
        spend_map = tx_valid.groupby("customer_id")["total_transaksi_calc"].sum().to_dict()

        rows = []
        for grp_name, cust_subset in [
            ("Pernah Pakai Chatbot", [c for c in df_cust["customer_id"] if c in chat_custs]),
            ("Tidak Pakai Chatbot", [c for c in df_cust["customer_id"] if c not in chat_custs]),
        ]:
            n_total = len(cust_subset)
            n_buy = sum(1 for c in cust_subset if c in buyer_custs)
            total_spend = sum(spend_map.get(c, 0) for c in cust_subset)
            rows.append({
                "Kelompok_Pelanggan": grp_name,
                "Jumlah_Pelanggan": n_total,
                "Jumlah_Pembeli": n_buy,
                "Conversion_Rate_%": round(n_buy / n_total * 100, 1) if n_total else 0,
                "Rata2_Belanja_Rp": round(total_spend / n_total, 0) if n_total else 0,
            })
        conv_compare = pd.DataFrame(rows)

    print(f"\n{'=' * 75}\nPILAR 4 — PERFORMA CHATBOT & DAMPAK KE BISNIS\n{'=' * 75}")
    print(f"Total Log Percakapan : {len(chat)}" + (f" | Sesi Unik: {chat[col_sess].nunique()}" if col_sess else ""))
    if col_score:
        print(f"Rata-rata Feedback   : {chat['score_num'].mean():.2f} / 5 (Partisipasi Rating: {chat['score_num'].notna().mean()*100:.1f}%)")
    if col_rt:
        print(f"Rata-rata Resp. Time : {chat['rt_num'].mean():.2f} detik")

    print("\n--- Evaluasi Berdasarkan Tipe Referensi Jawaban ---")
    print(ref_summary.to_string(index=False))

    if not conv_compare.empty:
        print("\n--- Perbandingan Konversi: Pengguna Chatbot vs Non-Chatbot ---")
        print(conv_compare.to_string(index=False))

    # Grafik Pilar 4: Feedback Score per Tipe Referensi & Distribusi Rating
    fig, axes = plt.subplots(1, 2, figsize=(14.5, 5.2))

    if col_score:
        ref_plot = ref_summary.sort_values("Rata2_Feedback")
        colors = ["#d9534f" if v < 3.5 else "#2e8b57" for v in ref_plot["Rata2_Feedback"]]
        bars = axes[0].barh(ref_plot["tipe_referensi"], ref_plot["Rata2_Feedback"], color=colors)
        axes[0].set_xlim(0, 5.6)
        axes[0].set_title("Rata-rata Feedback Score per Tipe Referensi", fontweight="bold")
        axes[0].set_xlabel("Skor Kepuasan (1 - 5)")
        for bar in bars:
            w = bar.get_width()
            axes[0].text(w + 0.08, bar.get_y() + bar.get_height() / 2, f"{w:.2f}", va="center", fontsize=9)

        score_dist = chat["score_num"].value_counts().sort_index()
        axes[1].bar(score_dist.index.astype(int).astype(str), score_dist.values, color="#4c78a8")
        axes[1].set_title("Distribusi Skor Kepuasan Pengguna Chatbot", fontweight="bold")
        axes[1].set_xlabel("Feedback Score")
        axes[1].set_ylabel("Jumlah Percakapan")

    plt.tight_layout()
    chart_path = OUTPUT_DIR / "bisnis_4_performa_chatbot.png"
    plt.savefig(chart_path, bbox_inches="tight")
    plt.close(fig)
    print(f"\n[OK] Grafik Pilar 4 disimpan di: {chart_path}")

    return {"ref_summary": ref_summary, "conv_compare": conv_compare}


# ==============================================================================
# EKSEKUSI UTAMA
# ==============================================================================
def main():
    try:
        p_kat = resolve_file("katalog_produk_brk.xlsx")
        p_cust = resolve_file("dummy_customers_brk.xlsx")
        p_tx = resolve_file("dummy_transactions_brk.xlsx")
        p_ev = resolve_file("dummy_storefront_events_brk.xlsx")
        p_chat = resolve_file("dummy_chat_logs_brk.xlsx")
    except FileNotFoundError as exc:
        print(f"[ERROR] {exc}")
        sys.exit(1)

    df_kat = load_sheet_smart(p_kat, "Katalog Produk + ID", ["ID Produk"], "BRK-")
    df_cust = load_sheet_smart(p_cust, "dummy_customers", ["customer_id"], "CUST-")
    df_tx = load_sheet_smart(p_tx, "dummy_transactions", ["order_id"], "ORD-")
    df_items = load_sheet_smart(p_tx, "dummy_transaction_items", ["item_id"], "ITEM-")
    df_ev = load_sheet_smart(p_ev, "dummy_storefront_events", ["event_id", "session_id", "event_type"])
    df_chat = load_sheet_smart(p_chat, "dummy_chat_logs", ["log_id", "chat_id", "session_id"])

    print(
        f"Data termuat -> Katalog: {len(df_kat)} | Customers: {len(df_cust)} | "
        f"Orders: {len(df_tx)} | Items: {len(df_items)} | Events: {len(df_ev)} | Chat Logs: {len(df_chat)}"
    )

    res_sales = analyze_sales(df_tx, df_items, df_kat)
    res_cust = analyze_customers(df_cust, res_sales["tx_valid"])
    res_ev = analyze_storefront(df_ev, res_sales["prod_sales"])
    res_chat = analyze_chatbot(df_chat, res_sales["tx_valid"], df_cust)

    # Ekspor seluruh tabel ringkasan bisnis ke 1 file Excel
    excel_out = OUTPUT_DIR / "hasil_eda_bisnis_brk.xlsx"
    with pd.ExcelWriter(excel_out, engine="openpyxl") as writer:
        res_sales["monthly_sales"].to_excel(writer, sheet_name="1_Tren_Bulanan", index=False)
        res_sales["cat_sales"].to_excel(writer, sheet_name="1_Omzet_Kategori", index=False)
        res_sales["prod_sales"].to_excel(writer, sheet_name="1_Performa_44_SKU", index=False)
        res_sales["payment_dist"].to_excel(writer, sheet_name="1_Metode_Bayar", index=False)
        res_sales["size_dist"].to_excel(writer, sheet_name="1_Ukuran_Terlaris", index=False)
        res_cust["seg_summary"].to_excel(writer, sheet_name="2_Segmen_Pelanggan", index=False)
        res_cust["kota_summary"].to_excel(writer, sheet_name="2_Kota_Pelanggan", index=False)
        res_cust["top_customers"].to_excel(writer, sheet_name="2_Top10_Pelanggan", index=False)
        res_ev["funnel_counts"].to_excel(writer, sheet_name="3_Funnel_Storefront", index=False)
        if not res_ev["high_view_df"].empty:
            res_ev["high_view_df"].to_excel(writer, sheet_name="3_HighView_vs_Sales", index=False)
        if not res_ev["search_df"].empty:
            res_ev["search_df"].to_excel(writer, sheet_name="3_Search_Keywords", index=False)
        res_chat["ref_summary"].to_excel(writer, sheet_name="4_Chatbot_Referensi", index=False)
        if not res_chat["conv_compare"].empty:
            res_chat["conv_compare"].to_excel(writer, sheet_name="4_Chatbot_vs_Konversi", index=False)

    print(f"\n[SELESAI] Seluruh rekap EDA bisnis disimpan di: {excel_out}")


if __name__ == "__main__":
    main()