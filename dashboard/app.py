import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from utils.data_loader import (
    ATRIBUT_INTI,
    TARGET_THRESHOLD,
    fmt_rp,
    load_all_data,
)

# ==============================================================================
# KONFIGURASI HALAMAN & TEMA BATIK ELEGAN (SOGAN, EMAS, KREM)
# ==============================================================================
st.set_page_config(
    page_title="Dashboard Analitik — Batik Riana Kesuma",
    page_icon="🧵",
    layout="wide",
    initial_sidebar_state="expanded",
)

PALETTE = {
    "sogan_dark": "#4A2C1D",
    "sogan_mid": "#8C5A2B",
    "gold": "#C89B3C",
    "terracotta": "#A63D2F",
    "indigo": "#2F4858",
    "sage": "#4F6D52",
    "cream": "#FAF6F0",
    "sand": "#F2E9DC",
    "muted": "#7A6A5E",
}

CHART_SEQ = [
    PALETTE["sogan_dark"],
    PALETTE["sogan_mid"],
    PALETTE["gold"],
    PALETTE["indigo"],
    PALETTE["sage"],
    PALETTE["terracotta"],
    "#B68D65",
]

st.markdown(
    f"""
    <style>
        .stApp {{
            background-color: {PALETTE["cream"]};
            color: {PALETTE["sogan_dark"]};
        }}

        /* Header banner bernuansa batik sogan & emas */
        .brk-banner {{
            background: linear-gradient(135deg, {PALETTE["sogan_dark"]} 0%, {PALETTE["sogan_mid"]} 65%, {PALETTE["gold"]} 100%);
            padding: 1.4rem 1.8rem;
            border-radius: 14px;
            color: #FFFDF9;
            margin-bottom: 1.15rem;
            border-bottom: 4px solid {PALETTE["gold"]};
            box-shadow: 0 4px 14px rgba(74, 44, 29, 0.14);
        }}
        .brk-banner h1 {{
            margin: 0;
            font-family: 'Georgia', serif;
            font-size: 1.75rem;
            letter-spacing: 0.3px;
            color: #FFFDF9;
        }}
        .brk-banner p {{
            margin: 0.35rem 0 0 0;
            font-size: 0.93rem;
            color: #F6EBDC;
        }}

        /* Kartu KPI Metric dengan aksen garis emas */
        div[data-testid="stMetric"] {{
            background-color: #FFFFFF;
            border: 1px solid #E5D9C8;
            border-top: 4px solid {PALETTE["gold"]};
            border-radius: 10px;
            padding: 0.85rem 1rem;
            box-shadow: 0 2px 6px rgba(74, 44, 29, 0.05);
        }}
        div[data-testid="stMetricLabel"] {{
            color: {PALETTE["muted"]};
            font-weight: 600;
            font-size: 0.84rem;
        }}
        div[data-testid="stMetricValue"] {{
            color: {PALETTE["sogan_dark"]};
            font-family: 'Georgia', serif;
        }}

        /* Styling Tab */
        .stTabs [data-baseweb="tab-list"] {{
            gap: 8px;
            border-bottom: 2px solid #E2D5C3;
        }}
        .stTabs [data-baseweb="tab"] {{
            background-color: {PALETTE["sand"]};
            border-radius: 8px 8px 0 0;
            padding: 0.55rem 1.15rem;
            color: {PALETTE["sogan_dark"]};
            font-weight: 600;
        }}
        .stTabs [aria-selected="true"] {{
            background-color: {PALETTE["sogan_dark"]} !important;
            color: #FFFDF9 !important;
            border-bottom: 3px solid {PALETTE["gold"]} !important;
        }}

        /* Badge penanda data riil vs dummy */
        .data-badge {{
            display: inline-block;
            padding: 0.22rem 0.65rem;
            border-radius: 999px;
            font-size: 0.76rem;
            font-weight: 600;
            margin-right: 0.4rem;
        }}
        .badge-real {{
            background-color: #E6EFE7;
            color: {PALETTE["sage"]};
            border: 1px solid {PALETTE["sage"]};
        }}
        .badge-dummy {{
            background-color: #F7ECDA;
            color: {PALETTE["sogan_mid"]};
            border: 1px solid {PALETTE["gold"]};
        }}

        /* Heading seksi */
        .section-title {{
            font-family: 'Georgia', serif;
            color: {PALETTE["sogan_dark"]};
            border-left: 4px solid {PALETTE["gold"]};
            padding-left: 0.65rem;
            margin: 1.2rem 0 0.7rem 0;
            font-size: 1.15rem;
            font-weight: 700;
        }}

        /* Judul grafik terpisah di atas kanvas Plotly agar tidak pernah bertumpuk dengan legenda */
        .chart-title {{
            font-family: 'Georgia', serif;
            color: {PALETTE["sogan_dark"]};
            font-size: 0.98rem;
            font-weight: 700;
            margin: 0.35rem 0 0.25rem 0;
            padding-left: 0.2rem;
        }}
    </style>
    """,
    unsafe_allow_html=True,
)


def fmt_rp_short(val, decimals=None) -> str:
    """Format Rupiah singkat otomatis: rb -> jt -> M (Miliar) -> T (Triliun)."""
    if val is None or pd.isna(val):
        return "Rp0"

    tanda = "-" if val < 0 else ""
    abs_val = abs(float(val))

    if abs_val >= 1_000_000_000_000:
        nilai = abs_val / 1_000_000_000_000
        d = (2 if nilai < 10 else 1) if decimals is None else decimals
        return f"{tanda}Rp{nilai:.{d}f} T".replace(".", ",")
    elif abs_val >= 1_000_000_000:
        nilai = abs_val / 1_000_000_000
        d = (2 if nilai < 10 else 1) if decimals is None else decimals
        return f"{tanda}Rp{nilai:.{d}f} M".replace(".", ",")
    elif abs_val >= 1_000_000:
        nilai = abs_val / 1_000_000
        d = (2 if nilai < 10 else 1) if decimals is None else decimals
        return f"{tanda}Rp{nilai:.{d}f} jt".replace(".", ",")
    elif abs_val >= 1_000:
        return f"{tanda}Rp{abs_val / 1_000:.0f} rb"
    else:
        return f"{tanda}Rp{abs_val:,.0f}".replace(",", ".")


def get_rp_scale(max_val) -> tuple[float, str]:
    """Tentukan skala sumbu grafik otomatis: (pembagi, label_satuan)."""
    abs_max = abs(float(max_val)) if (max_val is not None and pd.notna(max_val)) else 0.0
    if abs_max >= 1_000_000_000_000:
        return 1e12, "Triliun Rp"
    elif abs_max >= 1_000_000_000:
        return 1e9, "Miliar Rp"
    elif abs_max >= 1_000_000:
        return 1e6, "Juta Rp"
    elif abs_max >= 1_000:
        return 1e3, "Ribu Rp"
    return 1.0, "Rp"


def render_chart(
    fig: go.Figure,
    title: str,
    height: int = 380,
    has_legend: bool = False,
    legend_bottom: bool = False,
    right_margin: int = 35,
) -> None:
    """Render judul di atas kanvas dan terapkan tata letak Plotly anti tumpuk secara seragam."""
    st.markdown(f'<div class="chart-title">{title}</div>', unsafe_allow_html=True)

    if has_legend and legend_bottom:
        top_m, bot_m = 20, 80
        legend_cfg = dict(
            orientation="h",
            yanchor="top",
            y=-0.16,
            xanchor="center",
            x=0.5,
            title_text="",
            font=dict(size=11),
        )
    elif has_legend:
        top_m, bot_m = 48, 35
        legend_cfg = dict(
            orientation="h",
            yanchor="bottom",
            y=1.03,
            xanchor="left",
            x=0,
            title_text="",
            font=dict(size=11),
        )
    else:
        top_m, bot_m = 22, 35
        legend_cfg = dict(title_text="")

    fig.update_layout(
        title=None,
        height=height,
        paper_bgcolor="#FFFFFF",
        plot_bgcolor="#FFFFFF",
        font=dict(color=PALETTE["sogan_dark"], size=11.5),
        margin=dict(l=18, r=right_margin, t=top_m, b=bot_m),
        showlegend=has_legend,
        legend=legend_cfg,
        hoverlabel=dict(
            bgcolor="#FFFDF9",
            font_color=PALETTE["sogan_dark"],
            bordercolor=PALETTE["gold"],
        ),
    )
    fig.update_xaxes(gridcolor="#EFE7DC", linecolor="#D8CBB8", automargin=True)
    fig.update_yaxes(gridcolor="#EFE7DC", linecolor="#D8CBB8", automargin=True)
    st.plotly_chart(fig, use_container_width=True)


def to_csv_bytes(df: pd.DataFrame) -> bytes:
    return df.to_csv(index=False).encode("utf-8-sig")


# ==============================================================================
# MUAT DATA MENTAH
# ==============================================================================
try:
    data = load_all_data()
except Exception as e:
    st.error(
        f"7 file `.xlsx` berada di folder `data/`.\n\nDetail: {e}"
    )
    st.stop()

df_kat = data["df_kat"]
df_cust = data["df_cust"]
tx_all = data["tx"]
items_all = data["items_full"]
ev_all = data["ev"]
chat_all = data["chat"]
katalog_audit_all = data["rm1"]
faq_audit_all = data["rm2"]


# ==============================================================================
# SIDEBAR FILTER GLOBAL & SIMULASI MARGIN
# ==============================================================================
all_months = sorted(tx_all["bulan"].dropna().unique().tolist())
all_categories = sorted(df_kat["Kategori"].dropna().unique().tolist())
all_statuses = sorted(df_kat["Status_Harga"].dropna().unique().tolist())
all_segments = sorted(df_cust["segmen_preferensi"].dropna().unique().tolist())

with st.sidebar:
    st.markdown(
        f"<h2 style='font-family:Georgia,serif; color:{PALETTE['sogan_dark']}; margin-bottom:0;'>Batik Riana Kesuma</h2>"
        f"<p style='color:{PALETTE['muted']}; font-size:0.85rem; margin-top:2px;'>Kontrol Filter & Parameter Bisnis</p>",
        unsafe_allow_html=True,
    )
    st.divider()

    if st.button("🔄 Reset Semua Filter", use_container_width=True):
        for k in ["f_bulan", "f_kat", "f_status", "f_segmen", "f_margin"]:
            if k in st.session_state:
                del st.session_state[k]
        st.rerun()

    month_range = st.select_slider(
        "Rentang Bulan Transaksi",
        options=all_months,
        value=(all_months[0], all_months[-1]),
        key="f_bulan",
        help="Menyaring seluruh metrik penjualan, tren bulanan, dan analitik pelanggan pada periode terpilih.",
    )

    sel_categories = st.multiselect(
        "Kategori Produk",
        options=all_categories,
        default=all_categories,
        key="f_kat",
    )

    sel_statuses = st.multiselect(
        "Status Ketersediaan Produk",
        options=all_statuses,
        default=all_statuses,
        key="f_status",
        help="Membedakan produk dengan nominal harga tertera (Ready) vs produk Pre-Order / Couture.",
    )

    sel_segments = st.multiselect(
        "Segmen Preferensi Pelanggan",
        options=all_segments,
        default=all_segments,
        key="f_segmen",
    )

    st.divider()
    margin_pct = st.slider(
        "Asumsi Margin Laba Bersih (%)",
        min_value=5,
        max_value=60,
        value=20,
        step=1,
        key="f_margin",
        help="Simulasi estimasi keuntungan dari omzet bersih karena dataset belum mencatat HPP/biaya operasional. Default: 20%.",
    )

    st.divider()
    st.caption(
        "**Transparansi Sumber Data**\n\n"
        "• **Data Riil BRK:** Katalog Produk (44 SKU) & Database FAQ (32 entri).\n"
        "• **Data Simulasi (Dummy):** Transaksi, Pelanggan, Aktivitas Storefront, Log Chatbot, & Golden QA."
    )


# ==============================================================================
# PENERAPAN FILTER GLOBAL
# ==============================================================================
start_m, end_m = month_range
if not sel_categories:
    sel_categories = all_categories
if not sel_statuses:
    sel_statuses = all_statuses
if not sel_segments:
    sel_segments = all_segments

items_f = items_all[
    (items_all["bulan"] >= start_m)
    & (items_all["bulan"] <= end_m)
    & (items_all["Kategori"].isin(sel_categories))
    & (items_all["Status_Harga"].isin(sel_statuses))
    & (items_all["segmen_preferensi"].isin(sel_segments))
].copy()
items_valid_f = items_f[items_f["is_valid_sale"]].copy()

matching_order_ids = set(items_f["order_id"].dropna().unique())
is_prod_filtered = (set(sel_categories) != set(all_categories)) or (
    set(sel_statuses) != set(all_statuses)
)

tx_f = tx_all[
    (tx_all["bulan"] >= start_m)
    & (tx_all["bulan"] <= end_m)
    & (tx_all["segmen_preferensi"].isin(sel_segments))
].copy()
if is_prod_filtered:
    tx_f = tx_f[tx_f["order_id"].isin(matching_order_ids)].copy()

order_val_f = items_f.groupby("order_id", as_index=False).agg(
    filtered_qty=("qty", "sum"),
    filtered_omzet=("subtotal_calc", "sum"),
)
tx_f = tx_f.merge(order_val_f, on="order_id", how="left")
tx_f["filtered_qty"] = tx_f["filtered_qty"].fillna(0)
tx_f["filtered_omzet"] = tx_f["filtered_omzet"].fillna(0)
tx_valid_f = tx_f[tx_f["is_valid_sale"]].copy()

kat_f = df_kat[
    (df_kat["Kategori"].isin(sel_categories)) & (df_kat["Status_Harga"].isin(sel_statuses))
].copy()
cust_f = df_cust[df_cust["segmen_preferensi"].isin(sel_segments)].copy()


# ==============================================================================
# HEADER UTAMA
# ==============================================================================
st.markdown(
    """
    <div class="brk-banner">
        <h1>Dashboard Analitik Bisnis Batik Riana Kesuma</h1>
        <p>Integrasi Performa Penjualan, Kesiapan Katalog Produk, Perilaku Pelanggan & Storefront, serta Evaluasi Chatbot AI & Cakupan FAQ</p>
    </div>
    """,
    unsafe_allow_html=True,
)
st.markdown(
    f"""
    <div style="margin-bottom: 0.85rem;">
        <span class="data-badge badge-real">✓ Data Riil: Katalog ({len(df_kat)} SKU) & FAQ ({len(faq_audit_all['faq_active'])} Aktif)</span>
        <span class="data-badge badge-dummy">◈ Data Simulasi: Transaksi, Pelanggan, Storefront & Chatbot</span>
        <span style="color:{PALETTE['muted']}; font-size:0.84rem;">
            Periode aktif: <b>{start_m}</b> s.d. <b>{end_m}</b> | Margin simulasi: <b>{margin_pct}%</b>
        </span>
    </div>
    """,
    unsafe_allow_html=True,
)


# ==============================================================================
# 4 TAB UTAMA
# ==============================================================================
tab1, tab2, tab3, tab4 = st.tabs(
    [
        "💰 Keuangan & Penjualan",
        "🧵 Katalog, Ketersediaan & Kesiapan Produk",
        "👥 Pelanggan & Funnel Storefront",
        "🤖 Chatbot AI, Rating & Cakupan FAQ",
    ]
)


# ==============================================================================
# TAB 1: KEUANGAN & PERFORMA PENJUALAN
# ==============================================================================
with tab1:
    total_orders = len(tx_f)
    valid_orders = len(tx_valid_f)
    cancel_rate = (1 - valid_orders / total_orders) * 100 if total_orders else 0.0
    total_omzet = tx_valid_f["filtered_omzet"].sum()
    est_profit = total_omzet * (margin_pct / 100.0)
    aov = total_omzet / valid_orders if valid_orders else 0.0
    total_units = int(items_valid_f["qty"].sum())

    c1, c2, c3, c4, c5 = st.columns(5)
    c1.metric("Total Omzet Bersih", fmt_rp_short(total_omzet), help=f"Nilai persis: {fmt_rp(total_omzet)} (pesanan non batal).")
    c2.metric(
        f"Estimasi Laba ({margin_pct}%)",
        fmt_rp_short(est_profit),
        help=f"Simulasi profit = Omzet Bersih × {margin_pct}% ({fmt_rp(est_profit)}). Sesuaikan margin di sidebar.",
    )
    c3.metric(
        "Order Valid",
        f"{valid_orders:,}",
        delta=f"Batal: {cancel_rate:.1f}%",
        delta_color="inverse",
        help=f"Dari total {total_orders} pesanan masuk (termasuk dibatalkan).",
    )
    c4.metric("Average Order Value", fmt_rp_short(aov), help=f"Rata-rata nilai belanja per pesanan valid: {fmt_rp(aov)}.")
    c5.metric("Total Unit Terjual", f"{total_units:,} pcs", help="Jumlah potong pakaian/produk pada pesanan valid.")

    if valid_orders == 0:
        st.warning("Tidak ada transaksi valid untuk kombinasi filter saat ini. Silakan perlebar filter di sidebar.")
    else:
        cat_sales = (
            items_valid_f.groupby("Kategori", as_index=False)
            .agg(Unit_Terjual=("qty", "sum"), Omzet_Rp=("subtotal_calc", "sum"), SKU_Terjual=("product_id", "nunique"))
            .sort_values("Omzet_Rp", ascending=False)
        )
        cat_sales["Kontribusi_%"] = (cat_sales["Omzet_Rp"] / total_omzet * 100).round(1) if total_omzet else 0.0

        pay_dist = (
            tx_valid_f.groupby("metode_pembayaran", as_index=False)
            .agg(Jumlah_Order=("order_id", "count"), Omzet_Rp=("filtered_omzet", "sum"))
            .sort_values("Omzet_Rp", ascending=False)
        )
        top_cat = cat_sales.iloc[0]
        top_pay = pay_dist.iloc[0]
        top_pay_pct = (top_pay["Omzet_Rp"] / total_omzet * 100) if total_omzet else 0.0

        st.info(
            f"**Ringkasan Eksekutif:** Pada periode **{start_m}–{end_m}**, kategori **{top_cat['Kategori']}** "
            f"menjadi kontributor terbesar sebesar **{fmt_rp(top_cat['Omzet_Rp'])} ({top_cat['Kontribusi_%']:.1f}%)**. "
            f"Dari sisi arus kas, metode **{top_pay['metode_pembayaran']}** mendominasi sebesar **{top_pay_pct:.1f}%** total omzet, "
            f"dengan estimasi laba bersih **{fmt_rp(est_profit)}** (asumsi margin {margin_pct}%)."
        )

        col_l, col_r = st.columns([1.2, 1])

        with col_l:
            monthly = (
                tx_valid_f.groupby("bulan", as_index=False)
                .agg(
                    Jumlah_Order=("order_id", "count"),
                    Total_Unit=("filtered_qty", "sum"),
                    Omzet_Rp=("filtered_omzet", "sum"),
                )
                .sort_values("bulan")
            )
            monthly["AOV_Rp"] = np.where(
                monthly["Jumlah_Order"] > 0, monthly["Omzet_Rp"] / monthly["Jumlah_Order"], 0
            )
            monthly["Estimasi_Laba_Rp"] = monthly["Omzet_Rp"] * (margin_pct / 100.0)
            monthly["Omzet_Fmt"] = monthly["Omzet_Rp"].apply(fmt_rp_short)
            monthly["Laba_Fmt"] = monthly["Estimasi_Laba_Rp"].apply(fmt_rp_short)
            monthly["AOV_Fmt"] = monthly["AOV_Rp"].apply(fmt_rp)

            trend_div, trend_unit = get_rp_scale(monthly["Omzet_Rp"].max())

            fig_trend = go.Figure()
            fig_trend.add_trace(
                go.Bar(
                    x=monthly["bulan"],
                    y=monthly["Omzet_Rp"] / trend_div,
                    name=f"Omzet Bersih ({trend_unit})",
                    marker_color=PALETTE["sogan_mid"],
                    customdata=np.stack(
                        [
                            monthly["Omzet_Fmt"],
                            monthly["Jumlah_Order"],
                            monthly["Total_Unit"].astype(int),
                            monthly["AOV_Fmt"],
                        ],
                        axis=-1,
                    ),
                    hovertemplate=(
                        "<b>%{x}</b><br>Omzet: %{customdata[0]}<br>"
                        "Order Valid: %{customdata[1]}<br>"
                        "Unit Terjual: %{customdata[2]} pcs<br>"
                        "AOV: %{customdata[3]}<extra></extra>"
                    ),
                )
            )
            fig_trend.add_trace(
                go.Scatter(
                    x=monthly["bulan"],
                    y=monthly["Estimasi_Laba_Rp"] / trend_div,
                    name=f"Est. Laba {margin_pct}% ({trend_unit})",
                    mode="lines+markers",
                    line=dict(color=PALETTE["gold"], width=3),
                    marker=dict(size=7, color=PALETTE["sogan_dark"], line=dict(width=2, color=PALETTE["gold"])),
                    customdata=monthly["Laba_Fmt"],
                    hovertemplate="<b>%{x}</b><br>Est. Laba: %{customdata}<extra></extra>",
                )
            )
            fig_trend.update_layout(xaxis_title="Bulan", yaxis_title=f"Nilai ({trend_unit})")
            render_chart(fig_trend, "Tren Omzet Bersih & Estimasi Laba Bulanan", height=390, has_legend=True)

        with col_r:
            cat_plot = cat_sales.sort_values("Omzet_Rp", ascending=True).copy()
            cat_div, cat_unit = get_rp_scale(cat_plot["Omzet_Rp"].max())
            cat_plot["Omzet_Scaled"] = cat_plot["Omzet_Rp"] / cat_div
            cat_plot["Omzet_Fmt"] = cat_plot["Omzet_Rp"].apply(fmt_rp_short)
            max_cat_x = max(cat_plot["Omzet_Scaled"].max() * 1.48, 1.0)
            fig_cat = px.bar(
                cat_plot,
                x="Omzet_Scaled",
                y="Kategori",
                orientation="h",
                text=cat_plot.apply(lambda r: f"{r['Omzet_Fmt']} ({r['Kontribusi_%']:.1f}%)", axis=1),
                custom_data=["Omzet_Fmt", "Kontribusi_%"],
                color_discrete_sequence=[PALETTE["sogan_dark"]],
            )
            fig_cat.update_traces(
                textposition="outside",
                cliponaxis=False,
                hovertemplate="<b>%{y}</b><br>Omzet: %{customdata[0]} (%{customdata[1]:.1f}%)<extra></extra>",
            )
            fig_cat.update_layout(xaxis_title=f"Omzet ({cat_unit})", yaxis_title="", xaxis_range=[0, max_cat_x])
            render_chart(fig_cat, "Kontribusi Omzet per Kategori Produk", height=390, has_legend=False)

        col_p1, col_p2 = st.columns(2)
        with col_p1:
            fig_pay = px.pie(
                pay_dist,
                values="Omzet_Rp",
                names="metode_pembayaran",
                hole=0.52,
                color_discrete_sequence=CHART_SEQ,
            )
            fig_pay.update_traces(
                textposition="inside",
                textinfo="percent",
                hovertemplate="<b>%{label}</b><br>Omzet: Rp%{value:,.0f}<br>Proporsi: %{percent}<extra></extra>",
            )
            render_chart(
                fig_pay,
                "Omzet berdasarkan Metode Pembayaran",
                height=390,
                has_legend=True,
                legend_bottom=True,
                right_margin=18,
            )

        with col_p2:
            status_dist = (
                tx_f.groupby("status_pesanan", as_index=False)
                .agg(Jumlah_Order=("order_id", "count"), Nilai_Rp=("filtered_omzet", "sum"))
                .sort_values("Jumlah_Order", ascending=False)
            )
            max_stat_y = max(status_dist["Jumlah_Order"].max() * 1.22, 5)
            fig_stat = px.bar(
                status_dist,
                x="status_pesanan",
                y="Jumlah_Order",
                text="Jumlah_Order",
                color="status_pesanan",
                color_discrete_sequence=CHART_SEQ,
            )
            fig_stat.update_traces(textposition="outside", cliponaxis=False)
            fig_stat.update_layout(xaxis_title="Status Pesanan", yaxis_title="Jumlah Order", yaxis_range=[0, max_stat_y])
            render_chart(fig_stat, "Distribusi Status Pesanan (Seluruh Order Terfilter)", height=390, has_legend=False)

        with st.expander("📄 Lihat & Unduh Rincian Transaksi Terfilter"):
            tx_disp = tx_f[
                [
                    "order_id",
                    "order_date",
                    "nama",
                    "kota",
                    "segmen_preferensi",
                    "status_pesanan",
                    "metode_pembayaran",
                    "filtered_qty",
                    "filtered_omzet",
                ]
            ].rename(
                columns={
                    "order_id": "Order ID",
                    "order_date": "Tanggal",
                    "nama": "Pelanggan",
                    "kota": "Kota",
                    "segmen_preferensi": "Segmen",
                    "status_pesanan": "Status",
                    "metode_pembayaran": "Metode Bayar",
                    "filtered_qty": "Qty",
                    "filtered_omzet": "Nilai Transaksi (Rp)",
                }
            )
            st.dataframe(tx_disp, use_container_width=True, hide_index=True)
            st.download_button(
                "⬇️ Unduh Transaksi (CSV)",
                data=to_csv_bytes(tx_disp),
                file_name=f"transaksi_brk_{start_m}_{end_m}.csv",
                mime="text/csv",
            )


# ==============================================================================
# TAB 2: KATALOG, KETERSEDIAAN & KESIAPAN PRODUK
# ==============================================================================
with tab2:
    prod_agg = items_valid_f.groupby("product_id", as_index=False).agg(
        Jumlah_Order=("order_id", "nunique"),
        Unit_Terjual=("qty", "sum"),
        Omzet_Rp=("subtotal_calc", "sum"),
    )
    prod_sales_f = (
        kat_f[["ID Produk", "Kategori", "Nama Produk", "Harga (Rp)", "Status_Harga", "Bahan", "Warna"]]
        .merge(prod_agg, left_on="ID Produk", right_on="product_id", how="left")
        .drop(columns=["product_id"])
    )
    for col in ["Jumlah_Order", "Unit_Terjual", "Omzet_Rp"]:
        prod_sales_f[col] = prod_sales_f[col].fillna(0)
    prod_sales_f = prod_sales_f.sort_values(["Omzet_Rp", "Unit_Terjual"], ascending=False)

    views_by_prod = ev_all[ev_all["event_clean"] == "view_product"].groupby("prod_col").size().rename("Jumlah_View")
    cart_by_prod = ev_all[ev_all["event_clean"] == "add_to_cart"].groupby("prod_col").size().rename("Add_to_Cart")
    prod_sales_f = (
        prod_sales_f.merge(views_by_prod, left_on="ID Produk", right_index=True, how="left")
        .merge(cart_by_prod, left_on="ID Produk", right_index=True, how="left")
    )
    prod_sales_f["Jumlah_View"] = prod_sales_f["Jumlah_View"].fillna(0).astype(int)
    prod_sales_f["Add_to_Cart"] = prod_sales_f["Add_to_Cart"].fillna(0).astype(int)

    st.markdown('<div class="section-title">A. Ringkasan Ketersediaan & Kesiapan Katalog</div>', unsafe_allow_html=True)
    skenario_audit = st.radio(
        "Pilih Skenario Audit Kelengkapan Katalog:",
        options=[
            "Skenario Ketat (Wajib eksplisit per-SKU & harga nominal)",
            "Skenario Operasional (Pre-Order valid + Size Chart umum)",
        ],
        horizontal=True,
        help="Skenario Ketat menilai spesifikasi langsung pada tiap baris SKU. Skenario Operasional menganggap status Pre-Order valid dan kategori busana merujuk sheet Size Chart.",
    )
    is_strict = skenario_audit.startswith("Skenario Ketat")
    audit_kat_base = katalog_audit_all["strict_detail"] if is_strict else katalog_audit_all["ops_detail"]
    audit_kat_f = audit_kat_base[
        (audit_kat_base["Kategori"].isin(sel_categories))
        & (audit_kat_base["Status_Harga"].isin(sel_statuses))
    ].copy()

    n_sku = len(prod_sales_f)
    n_ready = int((prod_sales_f["Status_Harga"] == "Ready / Harga Tertera").sum())
    n_po = int((prod_sales_f["Status_Harga"] == "Pre-Order").sum())
    n_zero_sales = int((prod_sales_f["Unit_Terjual"] == 0).sum())
    avg_complete = audit_kat_f["Skor_Kelengkapan_%"].mean() if len(audit_kat_f) else 0.0
    n_full6 = int(audit_kat_f["Lengkap_6_Atribut"].sum()) if len(audit_kat_f) else 0

    k1, k2, k3, k4 = st.columns(4)
    k1.metric("Total SKU Terfilter", f"{n_sku} SKU", help=f"Ready / Harga Tertera: {n_ready} | Pre-Order: {n_po}")
    k2.metric("Komposisi Ready vs PO", f"{n_ready} Ready / {n_po} PO", help="Katalog mencatat status ketersediaan Ready vs Pre-Order.")
    k3.metric("SKU 0 Penjualan", f"{n_zero_sales} SKU", help="Jumlah SKU yang belum terjual pada periode & filter aktif.")
    k4.metric(
        "Rata-rata Kelengkapan Katalog",
        f"{avg_complete:.1f}%",
        delta=f"Lengkap 6/6: {n_full6}/{len(audit_kat_f)} SKU",
        delta_color="off",
        help="Target kelengkapan 6 atribut inti katalog adalah >= 80%.",
    )

    c_sku, c_size = st.columns([1.3, 1])
    with c_sku:
        top_sku = prod_sales_f.head(10).sort_values("Omzet_Rp", ascending=True).copy()
        top_sku["Label"] = top_sku["ID Produk"] + " — " + top_sku["Nama Produk"].str.slice(0, 22)
        top_sku["Status_Short"] = np.where(top_sku["Status_Harga"] == "Pre-Order", "Pre-Order", "Ready")
        sku_div, sku_unit = get_rp_scale(top_sku["Omzet_Rp"].max())
        top_sku["Omzet_Scaled"] = top_sku["Omzet_Rp"] / sku_div
        top_sku["Omzet_Fmt"] = top_sku["Omzet_Rp"].apply(fmt_rp_short)
        top_sku["Unit_Int"] = top_sku["Unit_Terjual"].astype(int)
        max_sku_x = max(top_sku["Omzet_Scaled"].max() * 1.52, 1.0)
        fig_sku = px.bar(
            top_sku,
            x="Omzet_Scaled",
            y="Label",
            color="Status_Short",
            orientation="h",
            text=top_sku.apply(lambda r: f"{r['Omzet_Fmt']} ({r['Unit_Int']} pcs)", axis=1),
            custom_data=["Omzet_Fmt", "Unit_Int", "Status_Short"],
            color_discrete_map={"Ready": PALETTE["sogan_dark"], "Pre-Order": PALETTE["gold"]},
        )
        fig_sku.update_traces(
            textposition="outside",
            cliponaxis=False,
            hovertemplate="<b>%{y}</b><br>Omzet: %{customdata[0]}<br>Unit: %{customdata[1]} pcs<br>Status: %{customdata[2]}<extra></extra>",
        )
        fig_sku.update_layout(xaxis_title=f"Omzet ({sku_unit})", yaxis_title="", xaxis_range=[0, max_sku_x])
        render_chart(fig_sku, "Top 10 Produk berdasarkan Omzet (Ready vs Pre-Order)", height=415, has_legend=True)

    with c_size:
        size_dist = (
            items_valid_f.groupby("ukuran", as_index=False)
            .agg(Unit_Terjual=("qty", "sum"), Omzet_Rp=("subtotal_calc", "sum"))
            .sort_values("Unit_Terjual", ascending=False)
        )
        if not size_dist.empty:
            max_sz_y = max(size_dist["Unit_Terjual"].max() * 1.22, 5)
            fig_size = px.bar(
                size_dist,
                x="ukuran",
                y="Unit_Terjual",
                text="Unit_Terjual",
                color="ukuran",
                color_discrete_sequence=CHART_SEQ,
            )
            fig_size.update_traces(textposition="outside", cliponaxis=False)
            fig_size.update_layout(xaxis_title="Ukuran", yaxis_title="Unit Terjual (pcs)", yaxis_range=[0, max_sz_y])
            render_chart(fig_size, "Distribusi Permintaan Ukuran Terlaris (Unit)", height=415, has_legend=False)
        else:
            st.info("Belum ada data ukuran terjual pada filter ini.")

    st.markdown('<div class="section-title">B. Peluang Konversi: Produk High-View vs Penjualan Aktual</div>', unsafe_allow_html=True)
    hv_df = prod_sales_f.sort_values(["Jumlah_View", "Add_to_Cart"], ascending=[False, True]).head(8).copy()
    hv_df["Label"] = hv_df["ID Produk"] + " (" + np.where(hv_df["Status_Harga"] == "Pre-Order", "PO", "Ready") + ")"
    max_hv_y = max(hv_df[["Jumlah_View", "Add_to_Cart", "Unit_Terjual"]].max().max() * 1.25, 5)

    fig_hv = go.Figure()
    fig_hv.add_trace(
        go.Bar(
            name="View Storefront",
            x=hv_df["Label"],
            y=hv_df["Jumlah_View"],
            marker_color=PALETTE["indigo"],
            text=hv_df["Jumlah_View"],
            textposition="outside",
            textfont=dict(size=10),
        )
    )
    fig_hv.add_trace(
        go.Bar(
            name="Add to Cart",
            x=hv_df["Label"],
            y=hv_df["Add_to_Cart"],
            marker_color=PALETTE["gold"],
            text=hv_df["Add_to_Cart"],
            textposition="outside",
            textfont=dict(size=10),
        )
    )
    fig_hv.add_trace(
        go.Bar(
            name="Unit Terjual",
            x=hv_df["Label"],
            y=hv_df["Unit_Terjual"],
            marker_color=PALETTE["terracotta"],
            text=hv_df["Unit_Terjual"].astype(int),
            textposition="outside",
            textfont=dict(size=10),
        )
    )
    fig_hv.update_layout(
        barmode="group",
        bargap=0.22,
        bargroupgap=0.08,
        xaxis_title="ID Produk (PO = Pre-Order, Ready = Harga Tertera)",
        yaxis_title="Jumlah Aktivitas / Unit",
        yaxis_range=[0, max_hv_y],
    )
    render_chart(fig_hv, "Top 8 Produk Paling Sering Dilihat vs Add to Cart & Unit Terjual", height=380, has_legend=True)
    st.caption(
        "Insight Bisnis: Mayoritas produk dengan view tinggi namun 0 Add to Cart adalah koleksi Pre-Order tanpa nominal harga eksplisit menunjukkan perlunya rentang harga indikatif."
    )

    st.markdown('<div class="section-title">C. Audit Kelengkapan 6 Atribut Inti Katalog (Target ≥ 80%)</div>', unsafe_allow_html=True)
    if not audit_kat_f.empty:
        col_hm, col_at = st.columns([1.25, 1])

        with col_hm:
            mat_kat = (audit_kat_f.groupby("Kategori")[ATRIBUT_INTI].mean() * 100).round(1)
            fig_hm = px.imshow(
                mat_kat,
                text_auto=".0f",
                aspect="auto",
                color_continuous_scale=[[0.0, PALETTE["terracotta"]], [0.5, PALETTE["gold"]], [1.0, PALETTE["sage"]]],
                zmin=0,
                zmax=100,
                labels=dict(x="Atribut Inti", y="Kategori", color="%"),
            )
            fig_hm.update_xaxes(tickangle=-22)
            fig_hm.update_coloraxes(colorbar=dict(thickness=14, len=0.85))
            render_chart(fig_hm, "Matriks Kelengkapan (%) Kategori × 6 Atribut Inti", height=400, has_legend=False, right_margin=15)

        with col_at:
            attr_df = (audit_kat_f[ATRIBUT_INTI].mean() * 100).round(2).reset_index()
            attr_df.columns = ["Atribut", "Kelengkapan_%"]
            attr_df = attr_df.sort_values("Kelengkapan_%", ascending=True)
            attr_df["Status"] = np.where(
                attr_df["Kelengkapan_%"] < TARGET_THRESHOLD,
                "Prioritas (<80%)",
                "Memenuhi (>=80%)",
            )
            fig_attr = px.bar(
                attr_df,
                x="Kelengkapan_%",
                y="Atribut",
                orientation="h",
                color="Status",
                text=attr_df["Kelengkapan_%"].apply(lambda x: f"{x:.1f}%"),
                color_discrete_map={
                    "Prioritas (<80%)": PALETTE["terracotta"],
                    "Memenuhi (>=80%)": PALETTE["sage"],
                },
            )
            fig_attr.add_vline(
                x=TARGET_THRESHOLD,
                line_dash="dash",
                line_color=PALETTE["sogan_dark"],
            )
            fig_attr.add_annotation(
                x=TARGET_THRESHOLD,
                y=1.01,
                yref="paper",
                text="Target 80%",
                showarrow=False,
                font=dict(size=10.5, color=PALETTE["sogan_dark"]),
                xanchor="center",
                yanchor="bottom",
            )
            fig_attr.update_traces(textposition="outside", cliponaxis=False)
            fig_attr.update_layout(xaxis_range=[0, 126], xaxis_title="Kelengkapan (%)", yaxis_title="")
            render_chart(fig_attr, "Kelengkapan per Atribut vs Target 80%", height=400, has_legend=True, legend_bottom=True)

        with st.expander("📋 Lihat & Unduh Tabel Lengkap Performa + Audit Kelengkapan SKU"):
            sku_table = prod_sales_f.merge(
                audit_kat_f[["ID Produk", "Skor_Kelengkapan_%", "Harga", "Ukuran", "Cara Perawatan"]],
                on="ID Produk",
                how="left",
            )
            st.dataframe(sku_table, use_container_width=True, hide_index=True)
            st.download_button(
                "⬇️ Unduh Audit & Performa SKU (CSV)",
                data=to_csv_bytes(sku_table),
                file_name="audit_dan_performa_sku_brk.csv",
                mime="text/csv",
            )


# ==============================================================================
# TAB 3: PELANGGAN & FUNNEL STOREFRONT
# ==============================================================================
with tab3:
    cust_tx = tx_valid_f.groupby("customer_id", as_index=False).agg(
        Frekuensi_Order=("order_id", "count"),
        Total_Belanja_Rp=("filtered_omzet", "sum"),
        Rata2_Order_Rp=("filtered_omzet", "mean"),
        Transaksi_Terakhir=("order_date", "max"),
    )
    cust_full_f = cust_f.merge(cust_tx, on="customer_id", how="left")
    for col in ["Frekuensi_Order", "Total_Belanja_Rp", "Rata2_Order_Rp"]:
        cust_full_f[col] = cust_full_f[col].fillna(0)

    active_buyers = cust_full_f[cust_full_f["Frekuensi_Order"] > 0]
    repeat_buyers = cust_full_f[cust_full_f["Frekuensi_Order"] >= 2]
    repeat_rate = (len(repeat_buyers) / len(active_buyers) * 100) if len(active_buyers) else 0.0

    n_views = int((ev_all["event_clean"] == "view_product").sum())
    n_search = int((ev_all["event_clean"] == "search_query").sum())
    n_chat_click = int((ev_all["event_clean"] == "click_chatbot").sum())
    n_cart = int((ev_all["event_clean"] == "add_to_cart").sum())
    v2c_rate = (n_cart / n_views * 100) if n_views else 0.0
    n_sessions_ev = int(ev_all["sess_col"].nunique()) if ev_all["sess_col"].notna().any() else 0

    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Pelanggan Terdaftar", f"{len(cust_full_f)} orang", help="Pelanggan sesuai filter segmen preferensi aktif.")
    m2.metric(
        "Pembeli Aktif",
        f"{len(active_buyers)} orang",
        delta=f"{(len(active_buyers)/len(cust_full_f)*100) if len(cust_full_f) else 0:.1f}% dari terdaftar",
        delta_color="off",
    )
    m3.metric(
        "Repeat Buyer Rate",
        f"{repeat_rate:.1f}%",
        delta=f"{len(repeat_buyers)} pelanggan (≥2 order)",
        delta_color="off",
        help="Persentase pembeli aktif yang melakukan transaksi berulang minimal 2 kali.",
    )
    m4.metric(
        "Rasio View to Cart",
        f"{v2c_rate:.1f}%",
        delta=f"{len(ev_all)} event | {n_sessions_ev} sesi",
        delta_color="off",
        help="Dihitung dari log agregat aktivitas storefront website.",
    )

    st.markdown('<div class="section-title">A. Segmentasi Nilai & Sebaran Geografis Pelanggan</div>', unsafe_allow_html=True)
    col_seg, col_kota = st.columns(2)

    with col_seg:
        seg_sum = (
            cust_full_f.groupby("segmen_preferensi", as_index=False)
            .agg(
                Total_Pelanggan=("customer_id", "count"),
                Pembeli_Aktif=("Frekuensi_Order", lambda s: (s > 0).sum()),
                Total_Omzet_Rp=("Total_Belanja_Rp", "sum"),
                Rata2_Belanja=("Total_Belanja_Rp", "mean"),
            )
            .sort_values("Total_Omzet_Rp", ascending=True)
        )
        seg_div, seg_unit = get_rp_scale(seg_sum["Total_Omzet_Rp"].max())
        seg_sum["Omzet_Scaled"] = seg_sum["Total_Omzet_Rp"] / seg_div
        seg_sum["Omzet_Fmt"] = seg_sum["Total_Omzet_Rp"].apply(fmt_rp_short)
        seg_sum["Pembeli_Aktif_Int"] = seg_sum["Pembeli_Aktif"].astype(int)
        max_seg_x = max(seg_sum["Omzet_Scaled"].max() * 1.50, 1.0)
        fig_seg = px.bar(
            seg_sum,
            x="Omzet_Scaled",
            y="segmen_preferensi",
            orientation="h",
            text=seg_sum.apply(lambda r: f"{r['Omzet_Fmt']} ({r['Pembeli_Aktif_Int']} aktif)", axis=1),
            custom_data=["Omzet_Fmt", "Pembeli_Aktif_Int"],
            color_discrete_sequence=[PALETTE["sogan_mid"]],
        )
        fig_seg.update_traces(
            textposition="outside",
            cliponaxis=False,
            hovertemplate="<b>%{y}</b><br>Total Omzet: %{customdata[0]}<br>Pembeli Aktif: %{customdata[1]}<extra></extra>",
        )
        fig_seg.update_layout(xaxis_title=f"Omzet ({seg_unit})", yaxis_title="", xaxis_range=[0, max_seg_x])
        render_chart(fig_seg, "Total Omzet per Segmen Preferensi Pelanggan", height=390, has_legend=False)

    with col_kota:
        kota_sum = (
            cust_full_f.groupby("kota", as_index=False)
            .agg(Total_Pelanggan=("customer_id", "count"), Total_Order=("Frekuensi_Order", "sum"), Total_Omzet_Rp=("Total_Belanja_Rp", "sum"))
            .sort_values("Total_Omzet_Rp", ascending=False)
            .head(10)
            .sort_values("Total_Omzet_Rp", ascending=True)
        )
        kota_div, kota_unit = get_rp_scale(kota_sum["Total_Omzet_Rp"].max())
        kota_sum["Omzet_Scaled"] = kota_sum["Total_Omzet_Rp"] / kota_div
        kota_sum["Omzet_Fmt"] = kota_sum["Total_Omzet_Rp"].apply(fmt_rp_short)
        max_kota_x = max(kota_sum["Omzet_Scaled"].max() * 1.32, 1.0)
        fig_kota = px.bar(
            kota_sum,
            x="Omzet_Scaled",
            y="kota",
            orientation="h",
            text="Omzet_Fmt",
            custom_data=["Omzet_Fmt", "Total_Order"],
            color_discrete_sequence=[PALETTE["indigo"]],
        )
        fig_kota.update_traces(
            textposition="outside",
            cliponaxis=False,
            hovertemplate="<b>%{y}</b><br>Total Omzet: %{customdata[0]}<br>Total Order: %{customdata[1]:.0f}<extra></extra>",
        )
        fig_kota.update_layout(xaxis_title=f"Omzet ({kota_unit})", yaxis_title="", xaxis_range=[0, max_kota_x])
        render_chart(fig_kota, "Top 10 Kota Penyumbang Omzet (Domestik & Internasional)", height=390, has_legend=False)

    st.markdown('<div class="section-title">B. Funnel Aktivitas Storefront & Permintaan Pencarian Pelanggan</div>', unsafe_allow_html=True)
    col_fn, col_kw = st.columns([1, 1.25])

    with col_fn:
        funnel_df = pd.DataFrame(
            {
                "Tahap": ["View Product", "Search Query", "Click Chatbot", "Add to Cart"],
                "Jumlah_Event": [n_views, n_search, n_chat_click, n_cart],
            }
        )
        fig_fn = px.funnel(
            funnel_df,
            x="Jumlah_Event",
            y="Tahap",
            color_discrete_sequence=[PALETTE["sogan_dark"]],
        )
        fig_fn.update_layout(yaxis_title="")
        render_chart(fig_fn, "Funnel Interaksi Pengunjung Website", height=390, has_legend=False)

        reg_share = ev_all["is_registered"].mean() * 100
        st.caption(
            f"Komposisi pengunjung storefront: **{reg_share:.1f}% Pelanggan Terdaftar** vs **{100 - reg_share:.1f}% Pengunjung Anonim (Guest)**."
        )

    with col_kw:
        s_rows = ev_all[ev_all["event_clean"] == "search_query"].copy()
        s_rows["q_clean"] = s_rows["query_col"].dropna().astype(str).str.strip().str.lower()
        s_rows = s_rows[~s_rows["q_clean"].isin(["", "none", "nan"])]

        if not s_rows.empty:
            kw_df = s_rows["q_clean"].value_counts().head(10).rename_axis("Kata_Kunci").reset_index(name="Frekuensi")
            oos_pattern = r"sepatu|anak|sewa|tas|mukena|sarung bantal|seragam sekolah|sandal"
            kw_df["Status_Katalog"] = np.where(
                kw_df["Kata_Kunci"].str.contains(oos_pattern, regex=True),
                "Di Luar Katalog (0-Hasil)",
                "Ada di Katalog BRK",
            )
            kw_plot = kw_df.sort_values("Frekuensi", ascending=True)
            max_kw_x = max(kw_plot["Frekuensi"].max() * 1.25, 3)
            fig_kw = px.bar(
                kw_plot,
                x="Frekuensi",
                y="Kata_Kunci",
                color="Status_Katalog",
                orientation="h",
                text="Frekuensi",
                color_discrete_map={
                    "Ada di Katalog BRK": PALETTE["sage"],
                    "Di Luar Katalog (0-Hasil)": PALETTE["terracotta"],
                },
            )
            fig_kw.update_traces(textposition="outside", cliponaxis=False)
            fig_kw.update_layout(xaxis_title="Frekuensi Pencarian", yaxis_title="", xaxis_range=[0, max_kw_x])
            render_chart(fig_kw, "Top 10 Kata Kunci Pencarian Storefront", height=390, has_legend=True)
        else:
            st.info("Kolom kata kunci pencarian tidak ditemukan atau kosong pada log storefront.")

    with st.expander("🏆 Lihat & Unduh Top 10 Pelanggan Loyal"):
        top_cust = (
            cust_full_f.sort_values("Total_Belanja_Rp", ascending=False)
            .head(10)[
                ["customer_id", "nama", "kota", "segmen_preferensi", "Frekuensi_Order", "Total_Belanja_Rp", "Rata2_Order_Rp"]
            ]
            .rename(
                columns={
                    "customer_id": "Customer ID",
                    "nama": "Nama Pelanggan",
                    "kota": "Kota",
                    "segmen_preferensi": "Segmen",
                    "Frekuensi_Order": "Frekuensi Order",
                    "Total_Belanja_Rp": "Total Belanja (Rp)",
                    "Rata2_Order_Rp": "Rata-rata Order (Rp)",
                }
            )
        )
        st.dataframe(top_cust, use_container_width=True, hide_index=True)
        st.download_button(
            "⬇️ Unduh Top 10 Pelanggan (CSV)",
            data=to_csv_bytes(top_cust),
            file_name="top10_pelanggan_brk.csv",
            mime="text/csv",
        )


# ==============================================================================
# TAB 4: CHATBOT AI, RATING & CAKUPAN FAQ
# ==============================================================================
with tab4:
    avg_rating = chat_all["score_num"].mean()
    rating_part = chat_all["score_num"].notna().mean() * 100
    avg_rt = chat_all["rt_num"].mean()
    n_chat_sess = int(chat_all["sess_col"].nunique()) if chat_all["sess_col"].notna().any() else 0

    faq_sum = faq_audit_all["summary_rm2"].rename(columns={"topik_rm2": "Topik"})
    faq_avg_cov = faq_sum["Cakupan_Substansi_Pct"].mean()
    df_oos = faq_audit_all["df_oos"]
    oos_valid_none = int((df_oos["terjawab_dokumen"] == 0).sum())

    b1, b2, b3, b4, b5 = st.columns(5)
    b1.metric("Total Log Percakapan", f"{len(chat_all)} log", delta=f"{n_chat_sess} sesi unik", delta_color="off")
    b2.metric("Rata-rata Rating", f"{avg_rating:.2f} / 5.0", delta=f"Partisipasi: {rating_part:.1f}%", delta_color="off")
    b3.metric("Rata-rata Response Time", f"{avg_rt:.2f} dtk", help="Waktu rata-rata respons chatbot RAG per pertanyaan.")
    b4.metric("Cakupan 7 Topik FAQ", f"{faq_avg_cov:.1f}%", help="Rata-rata cakupan substansi pada 7 topik inti pelanggan vs target 80%.")
    b5.metric(
        "Uji Anti-Halusinasi (OOS)",
        f"{oos_valid_none}/{len(df_oos)}",
        help="Jumlah pertanyaan Out-of-Scope yang berstatus valid NONE (tidak dipaksakan merujuk dokumen).",
    )

    ref_sum = (
        chat_all.groupby("tipe_referensi", as_index=False)
        .agg(
            Jumlah_Log=("tipe_referensi", "count"),
            Rata2_Feedback=("score_num", "mean"),
            Rata2_Response_Time=("rt_num", "mean"),
        )
        .round(2)
    )
    none_row = ref_sum[ref_sum["tipe_referensi"].str.contains("NONE")]
    none_score_txt = f"{none_row['Rata2_Feedback'].iloc[0]:.2f}/5" if not none_row.empty else "rendah"

    st.warning(
        f"**Temuan Kritis Evaluasi AI:** Jawaban chatbot yang berbasis referensi valid (Katalog/FAQ) meraih rating tinggi (**4,50–4,83/5**), "
        f"namun kepuasan turun drastis ke **{none_score_txt}** ketika chatbot tidak menemukan referensi (`NONE / Di Luar Dokumen`). "
        f"Penambahan respons fallback yang sopan dan perluasan FAQ untuk pertanyaan di luar katalog menjadi prioritas utama."
    )

    st.markdown('<div class="section-title">A. Evaluasi Kepuasan Chatbot & Dampak ke Konversi</div>', unsafe_allow_html=True)

    col_c1, col_c2 = st.columns([1.2, 1])

    with col_c1:
        ref_plot = ref_sum.sort_values("Rata2_Feedback", ascending=True).copy()
        ref_plot["Kategori_Skor"] = np.where(ref_plot["Rata2_Feedback"] < 3.5, "Perlu Perbaikan (<3.5)", "Baik (>=3.5)")
        fig_ref = px.bar(
            ref_plot,
            x="Rata2_Feedback",
            y="tipe_referensi",
            orientation="h",
            color="Kategori_Skor",
            text=ref_plot.apply(lambda r: f"{r['Rata2_Feedback']:.2f} ({int(r['Jumlah_Log'])} log)", axis=1),
            color_discrete_map={"Perlu Perbaikan (<3.5)": PALETTE["terracotta"], "Baik (>=3.5)": PALETTE["sage"]},
        )
        fig_ref.update_traces(textposition="outside", cliponaxis=False)
        fig_ref.update_layout(xaxis_range=[0, 6.8], xaxis_title="Skor Kepuasan (1–5)", yaxis_title="")
        render_chart(fig_ref, "Rata-rata Rating per Tipe Referensi Jawaban", height=370, has_legend=True)

    with col_c2:
        score_dist = chat_all["score_num"].dropna().astype(int).value_counts().sort_index().reset_index()
        score_dist.columns = ["Rating", "Jumlah"]
        score_dist["Rating"] = score_dist["Rating"].astype(str) + " ★"
        max_sc_y = max(score_dist["Jumlah"].max() * 1.24, 5)
        fig_sc = px.bar(
            score_dist,
            x="Rating",
            y="Jumlah",
            text="Jumlah",
            color_discrete_sequence=[PALETTE["gold"]],
        )
        fig_sc.update_traces(textposition="outside", cliponaxis=False)
        fig_sc.update_layout(xaxis_title="Rating Pengguna", yaxis_title="Jumlah Log", yaxis_range=[0, max_sc_y])
        render_chart(fig_sc, "Distribusi Skor Rating Pengguna Chatbot", height=370, has_legend=False)

    col_c3, col_c4 = st.columns([1, 1.2])
    with col_c3:
        tx_valid_all = tx_all[tx_all["is_valid_sale"]]
        chat_custs = set(chat_all["cust_col"].dropna().unique())
        buyer_custs = set(tx_valid_all["customer_id"].dropna().unique())
        spend_map = tx_valid_all.groupby("customer_id")["total_transaksi_calc"].sum().to_dict()

        conv_rows = []
        for grp_name, subset in [
            ("Pernah Pakai Chatbot", [c for c in df_cust["customer_id"] if c in chat_custs]),
            ("Tidak Pakai Chatbot", [c for c in df_cust["customer_id"] if c not in chat_custs]),
        ]:
            n_tot = len(subset)
            n_buy = sum(1 for c in subset if c in buyer_custs)
            tot_sp = sum(spend_map.get(c, 0) for c in subset)
            conv_rows.append(
                {
                    "Kelompok": grp_name,
                    "Pelanggan": n_tot,
                    "Pembeli": n_buy,
                    "Conversion_Rate_%": round(n_buy / n_tot * 100, 1) if n_tot else 0.0,
                    "Rata2_Belanja_Rp": (tot_sp / n_tot) if n_tot else 0.0,
                }
            )
        conv_df = pd.DataFrame(conv_rows)
        conv_df["Rata2_Belanja_Fmt"] = conv_df["Rata2_Belanja_Rp"].apply(fmt_rp_short)
        fig_conv = px.bar(
            conv_df,
            x="Kelompok",
            y="Conversion_Rate_%",
            text=conv_df.apply(lambda r: f"{r['Conversion_Rate_%']:.1f}% ({r['Rata2_Belanja_Fmt']})", axis=1),
            custom_data=["Rata2_Belanja_Fmt", "Pembeli", "Pelanggan"],
            color="Kelompok",
            color_discrete_map={"Pernah Pakai Chatbot": PALETTE["sogan_mid"], "Tidak Pakai Chatbot": PALETTE["indigo"]},
        )
        fig_conv.update_traces(
            textposition="outside",
            cliponaxis=False,
            hovertemplate="<b>%{x}</b><br>Conversion Rate: %{y:.1f}% (%{customdata[1]}/%{customdata[2]})<br>Rata-rata Belanja: %{customdata[0]}<extra></extra>",
        )
        fig_conv.update_layout(yaxis_range=[0, 108], xaxis_title="", yaxis_title="Conversion Rate (%)")
        render_chart(fig_conv, "Perbandingan Konversi: Pengguna Chatbot vs Non-Chatbot", height=350, has_legend=False)

    with col_c4:
        st.markdown('<div class="chart-title">Ringkasan Performa Chatbot per Tipe Referensi</div>', unsafe_allow_html=True)
        ref_disp = ref_sum.rename(
            columns={
                "tipe_referensi": "Tipe Referensi",
                "Jumlah_Log": "Jumlah Log",
                "Rata2_Feedback": "Rata-rata Rating",
                "Rata2_Response_Time": "Resp. Time (dtk)",
            }
        )
        st.dataframe(ref_disp, use_container_width=True, hide_index=True)
        st.caption(
            "Catatan: Pelanggan yang memakai chatbot memiliki konversi sedikit lebih rendah (73,3% vs 81,4%) karena sebagian besar pengguna chatbot masih pada tahap eksplorasi produk Pre-Order atau menanyakan informasi di luar dokumen."
        )

    st.markdown('<div class="section-title">B. Audit Cakupan Katalog & FAQ pada 7 Topik Pelanggan (Target ≥ 80%)</div>', unsafe_allow_html=True)
    col_r1, col_r2 = st.columns([1.15, 1])

    with col_r1:
        faq_melt = faq_sum.melt(
            id_vars="Topik",
            value_vars=["FAQ_Saja", "Katalog_Saja", "FAQ_dan_Katalog"],
            var_name="Sumber",
            value_name="Jumlah_Soal",
        )
        faq_melt["Sumber"] = faq_melt["Sumber"].replace(
            {"FAQ_Saja": "FAQ Saja", "Katalog_Saja": "Katalog Saja", "FAQ_dan_Katalog": "FAQ + Katalog"}
        )
        fig_src = px.bar(
            faq_melt,
            x="Jumlah_Soal",
            y="Topik",
            color="Sumber",
            orientation="h",
            barmode="stack",
            color_discrete_map={
                "FAQ Saja": PALETTE["indigo"],
                "Katalog Saja": PALETTE["gold"],
                "FAQ + Katalog": PALETTE["sage"],
            },
        )
        fig_src.update_layout(xaxis_title="Jumlah Pertanyaan Uji", yaxis_title="")
        render_chart(fig_src, "Komposisi Sumber Jawaban per Topik (Golden QA)", height=400, has_legend=True)

    with col_r2:
        faq_cov = faq_sum.sort_values("Cakupan_Substansi_Pct", ascending=True).copy()
        faq_cov["Status_Short"] = np.where(
            faq_cov["Cakupan_Substansi_Pct"] < TARGET_THRESHOLD,
            "Perlu Dilengkapi (<80%)",
            "Memenuhi (>=80%)",
        )
        fig_cov = px.bar(
            faq_cov,
            x="Cakupan_Substansi_Pct",
            y="Topik",
            orientation="h",
            color="Status_Short",
            text=faq_cov.apply(lambda r: f"{r['Cakupan_Substansi_Pct']:.0f}% ({int(r['Jumlah_FAQ_Tersedia'])} FAQ)", axis=1),
            color_discrete_map={
                "Perlu Dilengkapi (<80%)": PALETTE["terracotta"],
                "Memenuhi (>=80%)": PALETTE["sage"],
            },
        )
        fig_cov.add_vline(
            x=TARGET_THRESHOLD,
            line_dash="dash",
            line_color=PALETTE["sogan_dark"],
        )
        fig_cov.add_annotation(
            x=TARGET_THRESHOLD,
            y=1.01,
            yref="paper",
            text="Target 80%",
            showarrow=False,
            font=dict(size=10.5, color=PALETTE["sogan_dark"]),
            xanchor="center",
            yanchor="bottom",
        )
        fig_cov.update_traces(textposition="outside", cliponaxis=False)
        fig_cov.update_layout(xaxis_range=[0, 145], xaxis_title="Cakupan Substansi (%)", yaxis_title="")
        render_chart(fig_cov, "Cakupan Substansi 7 Topik vs Target 80%", height=400, has_legend=True, legend_bottom=True)

    st.markdown('<div class="section-title">C. Penelusuran Log Percakapan & Soal Uji Golden QA</div>', unsafe_allow_html=True)
    sub_log, sub_qa = st.tabs(["🔎 Eksplorasi Log Chatbot", "📑 Detail Audit Golden QA (100 Soal)"])

    with sub_log:
        fl1, fl2 = st.columns([1.2, 1])
        ref_opts = sorted(chat_all["tipe_referensi"].dropna().unique().tolist())
        sel_ref = fl1.multiselect("Filter Tipe Referensi", options=ref_opts, default=ref_opts)
        max_score_filter = fl2.slider(
            "Tampilkan Rating Maksimal (geser ke 2 untuk fokus ke keluhan)",
            min_value=1,
            max_value=5,
            value=5,
        )
        chat_view = chat_all[
            (chat_all["tipe_referensi"].isin(sel_ref))
            & (chat_all["score_num"].isna() | (chat_all["score_num"] <= max_score_filter))
        ].copy()

        pref_cols = [
            c
            for c in ["sess_col", "cust_col", "pesan_user", "respon_bot", "tipe_referensi", "source_raw", "score_num", "rt_num"]
            if c in chat_view.columns
        ]
        chat_disp = chat_view[pref_cols].rename(
            columns={
                "sess_col": "Session ID",
                "cust_col": "Customer ID",
                "pesan_user": "Pesan Pelanggan",
                "respon_bot": "Respons Chatbot",
                "tipe_referensi": "Tipe Referensi",
                "source_raw": "Sumber Referensi",
                "score_num": "Rating",
                "rt_num": "Response Time (dtk)",
            }
        )
        st.dataframe(chat_disp, use_container_width=True, hide_index=True)
        st.download_button(
            "⬇️ Unduh Log Chatbot Terfilter (CSV)",
            data=to_csv_bytes(chat_disp),
            file_name="log_chatbot_brk_terfilter.csv",
            mime="text/csv",
        )

    with sub_qa:
        qa_df = (
            faq_audit_all["df_rm2"]
            .drop(columns=["faq_ids", "prod_ids"])
            .rename(columns={"topik_rm2": "Topik"})
        )
        topik_opts = sorted(qa_df["Topik"].dropna().unique().tolist())
        sel_topik = st.multiselect("Filter Topik Pertanyaan / Out-of-Scope", options=topik_opts, default=topik_opts)
        qa_view = qa_df[qa_df["Topik"].isin(sel_topik)]
        st.dataframe(qa_view, use_container_width=True, hide_index=True)
        st.download_button(
            "⬇️ Unduh Audit Golden QA (CSV)",
            data=to_csv_bytes(qa_view),
            file_name="audit_golden_qa_brk.csv",
            mime="text/csv",
        )