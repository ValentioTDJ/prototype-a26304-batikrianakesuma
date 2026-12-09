# Batik Riana Kesuma — Backend REST API & Chatbot Gateway

Dokumentasi teknis layanan backend untuk **Capstone Project Tim A26-CS304: Batik Riana Kesuma: Digital Storefront & Product Discovery Chatbot**.

Layanan ini dibangun menggunakan **Node.js (CommonJS)** dan **Express 5** untuk melayani:
1. **Katalog Produk & Detail Produk** (`GET /api/v1/products`, `GET /api/v1/products/:id`) beserta produk serupa (`product_recommendations`).
2. **REST API FAQ** (`GET /api/v1/faqs`, `GET /api/v1/faqs/topics`, `GET /api/v1/faqs/:id`) berbasis PostgreSQL dengan dukungan dual-source ke dataset ter-embedding lokal ([database/data/faqs.json](database/data/faqs.json)).
3. **Chatbot Gateway ke Inference API (FastAPI)** (`POST /api/v1/chat`) menggunakan **Axios**, pembatalan request otomatis (`AbortController`), serta fallback terstruktur berbasis data katalog/FAQ dan WhatsApp admin resmi tanpa mengarang harga atau stok.
4. **Dummy Wishlist / Keranjang Belanja & Dummy Checkout / Pre-Order End-to-End** (`/api/v1/cart`, `/api/v1/wishlist`, `/api/v1/checkout`) dengan integritas harga *server-side*, validasi formulir mobile-friendly, dan dukungan mode fallback in-memory.

> **Batasan Solusi Prototype (MVP)**
> Aplikasi ini merupakan prototype akademik. Tidak ada integrasi payment gateway/QRIS nyata, akun customer produksi, maupun pengelolaan stok real-time. Identifikasi keranjang dan riwayat pesanan simulasi menggunakan `session_id`.

---

## Daftar Isi

- [Tech Stack](#tech-stack)
- [Arsitektur Sistem](#arsitektur-sistem)
- [Struktur Direktori](#struktur-direktori)
- [Skema Database & ERD](#skema-database--erd)
- [Instalasi & Konfigurasi](#instalasi--konfigurasi)
- [Konvensi API & Penanganan Error](#konvensi-api--penanganan-error)
- [Referensi Endpoint REST API](#referensi-endpoint-rest-api)
  - [1. Health & Metadata](#1-health--metadata)
  - [2. Katalog Produk](#2-katalog-produk)
  - [3. FAQ](#3-faq)
  - [4. Chatbot Gateway (Axios → FastAPI)](#4-chatbot-gateway-axios--fastapi)
  - [5. Dummy Wishlist / Keranjang Belanja](#5-dummy-wishlist--keranjang-belanja)
  - [6. Dummy Checkout & Pre-Order End-to-End](#6-dummy-checkout--pre-order-end-to-end)
- [Pengujian Otomatis](#pengujian-otomatis)

---

## Tech Stack

| Komponen | Teknologi | Keterangan |
| :--- | :--- | :--- |
| Runtime | Node.js (CommonJS) | Mendukung `node:test` dan `node --watch` |
| Web Framework | Express `^5.3.0` | Routing modular, JSON parser (`1mb`), error middleware |
| Database | PostgreSQL (`pg`) | Pool koneksi + parameterized SQL queries |
| HTTP Client | Axios | Gateway ke layanan Inference API (FastAPI) dengan timeout & cancel |
| Middleware | `cors`, `dotenv` | Konfigurasi CORS multi-origin & variabel `.env` |
| Testing | `node:test` & `node:assert/strict` | 29 skenario uji otomatis end-to-end |

---

## Arsitektur Sistem

```mermaid
flowchart LR
    FE["Frontend React (Mobile-First)"] -->|"REST API /api/v1/*"| API["Express 5 Backend"]
    API -->|"Parameterized SQL (pg)"| DB[("PostgreSQL")]
    API -->|"Fallback FAQ (auto/json)"| JSON["database/data/faqs.json (32 FAQ)"]
    API -->|"Fallback Cart/Order (auto/memory)"| MEM["In-Memory Store"]
    API -->|"Axios POST /chat + AbortSignal"| AI["FastAPI Inference API (LLM + Retrieval)"]
    AI -->|"Timeout / 429 / 5xx"| API
```

---

## Struktur Direktori

```text
back-end-capstone-project/
├── database/
│   ├── data/
│   │   ├── faqs.json                  # 32 FAQ hasil scraping & chunking embedding
│   │   ├── products.json              # 44 produk katalog Batik Riana Kesuma
│   │   └── recommendations.json       # 176 relasi rekomendasi (44 produk × 4 rekomendasi)
│   ├── ERD.md                         # Dokumentasi ERD & Kamus Data (6 tabel)
│   ├── erd.png                        # Diagram ERD resolusi tinggi (.png)
│   ├── schema.sql                     # DDL 6 tabel PostgreSQL + indeks
│   └── seed.js                        # Script import products, faqs, & recommendations
├── src/
│   ├── config/
│   │   ├── db.js                      # Pool koneksi PostgreSQL (pg) & checkConnection()
│   │   └── env.js                     # Sentralisasi & parsing variabel .env
│   ├── controllers/
│   │   ├── cartControllers.js         # Handler Dummy Wishlist / Keranjang Belanja
│   │   ├── chatControllers.js         # Handler POST /chat + AbortController
│   │   ├── checkoutControllers.js     # Handler Dummy Checkout & Riwayat Pesanan
│   │   ├── faqControllers.js          # Handler GET /faqs, /faqs/topics, /faqs/:id
│   │   └── productControllers.js      # Handler GET /products & /products/:id
│   ├── middlewares/
│   │   ├── errorHandler.js            # AppError, notFoundHandler, global errorHandler
│   │   └── validationRequest.js       # Validasi query, params, body, & X-Session-Id
│   ├── routes/
│   │   ├── cartRoutes.js              # Route /cart & alias /wishlist
│   │   ├── chatRoutes.js              # Route /chat
│   │   ├── checkoutRoutes.js          # Route /checkout & /checkout/orders
│   │   ├── faqRoutes.js               # Route /faqs
│   │   ├── index.js                   # Router gabungan /api/v1/* + /health
│   │   ├── productsRoutes.js          # Route /products & /products/:id/recommendations
│   │   └── recommendationRoutes.js    # Route /recommendations & /recommendations/:id
│   ├── services/
│   │   ├── aiService.js               # Axios client ke FastAPI + fallback DB/WhatsApp
│   │   ├── cartService.js             # Logika keranjang belanja (PostgreSQL / Memory)
│   │   ├── checkoutService.js         # Kalkulasi harga, ongkir, DP 50%, & order code
│   │   ├── faqService.js              # Query FAQ DB + fallback JSON & keyword scoring
│   │   └── productService.js          # Query katalog, filter, sort, & rekomendasi
│   └── app.js                         # Konfigurasi Express, CORS, JSON parser, & routes
├── postman/
│   ├── BatikRianaKesuma.postman_collection.json   # Koleksi pengujian 39 request (6 folder)
│   └── BatikRianaKesuma.postman_environment.json  # Environment Postman (port, sessionId, dll.)
├── tests/
│   └── api.test.js                    # 29 automated integration & unit tests
├── .env.example                       # Template environment variables
├── package.json
└── server.js                          # Entry point & graceful shutdown (SIGINT/SIGTERM)
```

---

## Skema Database & ERD

Skema lengkap didefinisikan pada [database/schema.sql](database/schema.sql), dokumentasi ERD + kamus data tersedia pada [database/ERD.md](database/ERD.md), dan versi gambar PNG tersedia di [database/erd.png](database/erd.png) yang mencakup 6 tabel utama:

```mermaid
erDiagram
    products ||--o{ product_recommendations : "has recommendations (product_id)"
    products ||--o{ product_recommendations : "recommended as (recommended_product_id)"
    products ||--o{ cart_items : "added to cart"
    products ||--o{ dummy_order_items : "referenced in snapshot"
    dummy_orders ||--|{ dummy_order_items : "contains items"

    products {
        varchar id PK "VARCHAR(50)"
        varchar name "VARCHAR(255), NOT NULL"
        varchar category "VARCHAR(100), NOT NULL"
        integer price "CHECK (price >= 0)"
        varchar material "VARCHAR(150)"
        varchar motif "VARCHAR(150)"
        varchar color "VARCHAR(100)"
        text_array sizes "TEXT[], DEFAULT '{}'"
        text care_instructions "TEXT"
        text description "TEXT"
        text image_url "TEXT"
        boolean is_dummy "DEFAULT FALSE"
        timestamp created_at "TIMESTAMP"
        timestamp updated_at "TIMESTAMP"
    }

    product_recommendations {
        varchar product_id PK,FK "FK -> products.id (CASCADE)"
        varchar recommended_product_id PK,FK "FK -> products.id (CASCADE)"
        numeric similarity_score "NUMERIC(5,4)"
        integer rank "CHECK (rank > 0)"
        text match_reason "TEXT"
    }

    faqs {
        varchar id PK "VARCHAR(50)"
        varchar chunk_id UK "VARCHAR(50), UNIQUE"
        varchar category "VARCHAR(100)"
        text question "NOT NULL"
        text answer "NOT NULL"
        text text_for_embedding "TEXT"
        text related_products "TEXT"
        text_array keywords "TEXT[], GIN indexed"
        varchar brand "VARCHAR(150)"
        date snapshot_date "DATE"
        varchar status "DEFAULT 'Aktif'"
        jsonb metadata "JSONB"
        boolean is_dummy "DEFAULT FALSE"
        timestamp created_at "TIMESTAMP"
    }

    cart_items {
        varchar id PK "VARCHAR(50)"
        varchar session_id "VARCHAR(100), NOT NULL"
        varchar product_id FK "FK -> products.id (CASCADE)"
        varchar size "DEFAULT 'All Size'"
        integer quantity "CHECK (1..99)"
        varchar order_type "ready_stock | pre_order"
        text custom_size_notes "TEXT"
        text notes "TEXT"
        timestamp created_at "TIMESTAMP"
        timestamp updated_at "TIMESTAMP"
    }

    dummy_orders {
        varchar id PK "VARCHAR(50)"
        varchar order_code UK "VARCHAR(50), UNIQUE"
        varchar session_id "VARCHAR(100), NOT NULL"
        varchar order_type "ready_stock | pre_order | mixed"
        varchar status "DEFAULT 'simulated_confirmed'"
        varchar customer_name "NOT NULL"
        varchar customer_phone "NOT NULL"
        varchar customer_email "VARCHAR(150)"
        text shipping_address "NOT NULL"
        varchar shipping_city "NOT NULL"
        varchar shipping_postal_code "VARCHAR(20)"
        varchar shipping_method "DEFAULT 'JNE_REG'"
        varchar payment_method "DEFAULT 'bank_transfer'"
        integer subtotal "CHECK (subtotal >= 0)"
        integer shipping_cost "CHECK (shipping_cost >= 0)"
        integer total_amount "CHECK (total_amount >= 0)"
        integer dp_amount "CHECK (dp_amount >= 0)"
        varchar estimated_processing_days "VARCHAR(50)"
        text notes "TEXT"
        boolean is_dummy "DEFAULT TRUE"
        timestamp created_at "TIMESTAMP"
    }

    dummy_order_items {
        varchar id PK "VARCHAR(50)"
        varchar order_id FK "FK -> dummy_orders.id (CASCADE)"
        varchar product_id FK "FK -> products.id (SET NULL)"
        varchar product_name "NOT NULL"
        varchar category "VARCHAR(100)"
        integer unit_price "CHECK (unit_price >= 0)"
        integer quantity "CHECK (quantity > 0)"
        integer subtotal "CHECK (subtotal >= 0)"
        varchar size "DEFAULT 'All Size'"
        varchar order_type "ready_stock | pre_order"
        text custom_size_notes "TEXT"
        text image_url "TEXT"
    }
```

---

## Instalasi & Konfigurasi

### 1. Prasyarat
- **Node.js** `>= 20` (pengembangan & pengujian menggunakan Node.js `v24.14.0`)
- **PostgreSQL** `>= 14` (opsional saat pengembangan lokal karena tersedia mode fallback `auto`)

### 2. Instalasi Dependensi & Setup `.env`
```bash
cd back-end-capstone-project
npm install
cp .env.example .env
```

### 3. Tabel Variabel Lingkungan (`.env`)

| Variabel | Default | Keterangan |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Lingkungan runtime (`development` / `production`) |
| `PORT` | `5000` | Port HTTP server Express |
| `DATABASE_URL` | `""` | Connection string PostgreSQL (`postgresql://user:pass@host:5432/db`) |
| `DB_SSL` | `false` | Set `true` jika PostgreSQL cloud memerlukan SSL |
| `CORS_ORIGIN` | `*` | Daftar origin frontend dipisah koma (mis. `http://localhost:5173,http://localhost:3000`) |
| `AI_API_URL` | `http://localhost:8000` | Base URL layanan Inference API FastAPI |
| `AI_CHAT_ENDPOINT` | `/chat` | Path endpoint chat pada FastAPI |
| `AI_API_TIMEOUT_MS` | `15000` | Timeout Axios request ke FastAPI (milidetik) |
| `AI_API_KEY` | `""` | API key opsional yang dikirim pada header `X-API-Key` ke FastAPI |
| `WHATSAPP_ADMIN_URL` | `https://wa.me/6281234567890` | Tautan WhatsApp admin resmi untuk fallback & konfirmasi pesanan |
| `FAQ_DATA_SOURCE` | `auto` | Sumber data FAQ: `auto` (DB lalu fallback JSON), `db`, atau `json` |
| `CART_STORAGE_MODE` | `auto` | Penyimpanan keranjang/order: `auto` (DB lalu fallback memory), `db`, atau `memory` |

### 4. Setup Skema Database & Seeding
```bash
# Buat tabel pada database PostgreSQL target
psql -U postgres -d batik_riana_kesuma -f database/schema.sql

# Seed data dari database/data/ (faqs.json, serta products.json & recommendations.json jika tersedia)
npm run seed
```

### 5. Menjalankan Server
```bash
# Mode development (auto-reload)
npm run dev

# Mode production
npm start
```

---

## Konvensi API & Penanganan Error

- **Base URL Lokal**: `http://localhost:5000`
- **Prefix API v1**: `/api/v1`
- **CORS**: Mengizinkan method `GET`, `POST`, `PATCH`, `PUT`, `DELETE`, `OPTIONS` serta header `Content-Type`, `Authorization`, `X-API-Key`, dan `X-Session-Id`.

### Format Respons Sukses
```json
{
  "success": true,
  "message": "Keterangan singkat (opsional)",
  "data": {},
  "meta": {}
}
```

### Format Respons Error Standar
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Pesan error yang ramah pengguna",
    "details": [
      { "field": "customer_phone", "message": "Format nomor WhatsApp/HP tidak valid..." }
    ]
  }
}
```

### Daftar Kode Error

| HTTP Status | `error.code` | Penyebab |
| :---: | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Query, path parameter, header `X-Session-Id`, atau body tidak valid |
| `400` | `INVALID_JSON` | Payload JSON tidak dapat di-parse |
| `400` | `INVALID_INPUT` | Format parameter database tidak valid (`22P02`) |
| `400` | `INVALID_SIZE` | Ukuran yang dipilih tidak tersedia pada daftar `sizes` produk |
| `400` | `EMPTY_CART` | Checkout dijalankan saat keranjang kosong tanpa `items` langsung |
| `404` | `ROUTE_NOT_FOUND` | Endpoint tidak terdaftar |
| `404` | `PRODUCT_NOT_FOUND` | `id` produk tidak ditemukan di katalog |
| `404` | `FAQ_NOT_FOUND` | `faq_id` / `chunk_id` FAQ tidak ditemukan |
| `404` | `CART_ITEM_NOT_FOUND` | Item keranjang tidak ditemukan untuk `session_id` terkait |
| `404` | `ORDER_NOT_FOUND` | Kode pesanan simulasi tidak ditemukan |
| `409` | `CART_ITEM_CONFLICT` | Pembaruan `size`/`order_type` bertabrakan dengan item yang sudah ada di keranjang |
| `4xx` | `AI_BAD_REQUEST` | Layanan Inference API FastAPI menolak payload (`400`–`499` selain `408`/`429`) |
| `503` | `DATABASE_UNAVAILABLE` | Koneksi PostgreSQL gagal pada operasi yang membutuhkan database |
| `500` | `INTERNAL_SERVER_ERROR` | Kesalahan internal tak terduga |

---

## Referensi Endpoint REST API

### 1. Health & Metadata

| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/` | Metadata layanan dan daftar seluruh endpoint `/api/v1/...` |
| `GET` | `/health` | Cek status hidup server (`200 OK`) |
| `GET` | `/api/v1/health` | Cek status API v1. Tambahkan `?checkDb=true` untuk menguji koneksi PostgreSQL (`200` atau `503 degraded`) |

---

### 2. Katalog Produk

#### `GET /api/v1/products`
Mengambil daftar produk katalog dengan dukungan pencarian kata kunci, filter multi-kategori, rentang harga, pengurutan, dan paginasi.

**Query Parameters:**

| Parameter | Tipe | Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `q` atau `search` | `string` | `""` | Kata kunci pencarian (maks. 150 karakter) pada `name`, `description`, `motif`, `material`, `category`, `color` |
| `category` | `string` | `""` | Filter kategori (mendukung nilai tunggal atau dipisah koma, mis. `Kebaya,Dress`, case-insensitive) |
| `minPrice` / `min_price` | `number` | - | Batas harga minimum (`>= 0`) |
| `maxPrice` / `max_price` | `number` | - | Batas harga maksimum (`>= 0`, harus `>= minPrice`) |
| `sort` | `string` | `newest` | Urutan: `newest`, `oldest`, `price_asc`, `price_desc`, `name_asc`, `name_desc` |
| `page` | `integer` | `1` | Nomor halaman (`>= 1`) |
| `limit` | `integer` | `20` | Jumlah item per halaman (`1`–`100`) |

**Contoh Request:**
```bash
curl "http://localhost:5000/api/v1/products?q=kebaya&category=Kebaya&minPrice=500000&maxPrice=2000000&sort=price_asc&page=1&limit=10"
```

**Contoh Respons (`200 OK`):**
```json
{
  "success": true,
  "message": "Daftar produk berhasil diambil.",
  "data": [
    {
      "id": "PRD-001",
      "name": "Kebaya Encim Bordir Parang",
      "category": "Kebaya",
      "price": 1250000,
      "material": "Sutra Organza",
      "motif": "Parang Kusumo",
      "color": "Maroon",
      "sizes": ["S", "M", "L", "XL"],
      "care_instructions": "Dry clean atau cuci tangan lembut dengan lerak.",
      "description": "Kebaya encim formal dengan detail bordir halus untuk acara resmi.",
      "image_url": "https://res.cloudinary.com/demo/image/upload/kebaya-1.jpg",
      "is_dummy": false
    }
  ],
  "meta": {
    "pagination": {
      "page": 1,
      "limit": 10,
      "totalItems": 1,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPrevPage": false
    },
    "filters": {
      "search": "kebaya",
      "categories": ["Kebaya"],
      "minPrice": 500000,
      "maxPrice": 2000000,
      "sort": "price_asc"
    },
    "isEmpty": false
  }
}
```
> Jika hasil pencarian kosong, endpoint tetap mengembalikan `200 OK` dengan `data: []`, `meta.isEmpty: true`, dan `message` yang menyarankan pengguna mengubah kata kunci atau melakukan reset filter.

#### `GET /api/v1/products/:id`
Mengambil detail lengkap satu produk beserta maksimal 6 produk rekomendasi serupa dari tabel `product_recommendations` (dengan fallback otomatis ke `database/data/recommendations.json`).

```bash
curl "http://localhost:5000/api/v1/products/BRK-001"
```

#### `GET /api/v1/products/:id/recommendations` (atau `GET /api/v1/recommendations/:id`)
Mengambil daftar rekomendasi produk serupa untuk produk tertentu lengkap dengan `rank`, `similarity_score`, dan `match_reason`.

| Query Parameter | Tipe | Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `limit` | `integer` | `4` | Batas jumlah rekomendasi (`1`–`20`) |
| `minScore` / `min_score` | `number` | - | Filter skor kemiripan minimum (`0`–`1`) |

```bash
curl "http://localhost:5000/api/v1/products/BRK-001/recommendations?limit=4&minScore=0.4"
```

#### `GET /api/v1/recommendations`
Mengambil daftar ringkasan rekomendasi seluruh produk secara terpaginasi (`page`, `limit`).

```bash
curl "http://localhost:5000/api/v1/recommendations?page=1&limit=10"
```

---

### 3. FAQ

Mendukung mode `FAQ_DATA_SOURCE=auto` (PostgreSQL utama; otomatis fallback ke 32 item pada [database/data/faqs.json](database/data/faqs.json) apabila DB tidak tersedia).

#### `GET /api/v1/faqs`

**Query Parameters:**

| Parameter | Tipe | Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `q` atau `search` | `string` | `""` | Pencarian teks pada pertanyaan, jawaban, topik, produk terkait, `text_for_embedding`, dan `keywords` |
| `topic` atau `category` | `string` | `""` | Filter topik FAQ (mendukung koma, mis. `Bahan,Perawatan`) |
| `keyword` | `string` | `""` | Filter berdasarkan `metadata.keywords` (mis. `dry clean`) |
| `status` | `string` | `Aktif` | Filter status FAQ (`all` untuk menonaktifkan filter status) |
| `includeEmbedding` | `boolean` | `false` | Sertakan field `text_for_embedding` pada tiap item (`true`/`1` atau `false`/`0`) |
| `page` | `integer` | `1` | Nomor halaman (`>= 1`) |
| `limit` | `integer` | `50` | Batas item per halaman (`1`–`100`) |

**Contoh Request:**
```bash
curl "http://localhost:5000/api/v1/faqs?topic=Perawatan&keyword=dry%20clean&includeEmbedding=true"
```

#### `GET /api/v1/faqs/topics`
Mengembalikan daftar seluruh topik FAQ aktif beserta jumlah item tiap topik (`Bahan`, `Ukuran`, `Warna`, `Perawatan`, `Kesesuaian Acara Formal`, `Harga`, `Pemesanan`).

```bash
curl "http://localhost:5000/api/v1/faqs/topics"
```

#### `GET /api/v1/faqs/:id`
Mengambil detail satu FAQ berdasarkan `faq_id` (mis. `FAQ-015`) maupun `chunk_id` (mis. `EMB-FAQ-015`), selalu menyertakan `text_for_embedding` dan `metadata`.

```bash
curl "http://localhost:5000/api/v1/faqs/EMB-FAQ-015"
```

---

### 4. Chatbot Gateway (Axios → FastAPI)

#### `POST /api/v1/chat`
Meneruskan pesan pengguna ke Inference API FastAPI secara asynchronous menggunakan Axios, lengkap dengan propagasi pembatalan (`AbortController`) apabila koneksi klien terputus sebelum respons selesai.

**Request Body:**

| Field | Wajib | Tipe | Keterangan |
| :--- | :---: | :--- | :--- |
| `message` | Ya | `string` | Pertanyaan pengguna (1–1000 karakter) |
| `session_id` / `sessionId` | Tidak | `string` | ID sesi percakapan (maks. 100 karakter) |
| `history` | Tidak | `array` | Riwayat chat maks. 20 item (`{ role: 'user' \| 'assistant', content: string }`) |

**Mekanisme Grounded Fallback:**
Jika FastAPI mengalami timeout (`AI_API_TIMEOUT_MS`), rate limit (`429`), atau gangguan layanan (`5xx` / `ECONNREFUSED`), gateway tidak mengarang jawaban/stok:
1. **`source: "fallback_db"`**: Mencari kecocokan pada FAQ (menggunakan bobot skor `keywords`, `topic`, `question`, `answer`) dan katalog produk di DB/JSON, lalu merangkai jawaban ramah beserta tautan WhatsApp admin.
2. **`source: "fallback_whatsapp"`**: Jika tidak ada data FAQ/katalog yang cocok, mengarahkan pengguna ke `WHATSAPP_ADMIN_URL`.

**Contoh Request & Respons (`200 OK`):**
```bash
curl -X POST "http://localhost:5000/api/v1/chat" \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Rekomendasi kebaya sutra untuk acara formal?",
    "session_id": "sess-123",
    "history": [{ "role": "user", "content": "Halo" }]
  }'
```

```json
{
  "success": true,
  "data": {
    "reply": "Kami merekomendasikan Kebaya Encim Bordir Parang berbahan Sutra Organza untuk acara formal Anda.",
    "intent": "product_recommendation",
    "confidence": 0.94,
    "recommended_products": [{ "id": "PRD-001", "name": "Kebaya Encim Bordir Parang" }],
    "sources": [{ "id": "FAQ-001", "type": "faq" }],
    "session_id": "sess-123",
    "source": "ai_inference",
    "fallback": false,
    "latency_ms": 42
  }
}
```

---

### 5. Dummy Wishlist / Keranjang Belanja

Seluruh endpoint di bawah ini tersedia di **`/api/v1/cart`** maupun alias **`/api/v1/wishlist`**, dan wajib menyertakan `session_id` melalui header `X-Session-Id`, query `?session_id=...`, atau body `session_id`.

| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/cart` | Mengambil isi keranjang & ringkasan (`totalItems`, `totalQuantity`, `subtotal`, `hasPreOrder`, `readyStockCount`, `preOrderCount`) |
| `POST` | `/api/v1/cart/items` | Menambahkan item (`ready_stock` atau `pre_order`). Kombinasi `(session_id, product_id, size, order_type)` yang sama otomatis menambah `quantity` |
| `PATCH` | `/api/v1/cart/items/:itemId` | Memperbarui `quantity`, `size`, `order_type`, `custom_size_notes`, atau `notes` |
| `DELETE` | `/api/v1/cart/items/:itemId` | Menghapus satu item dari keranjang |
| `DELETE` | `/api/v1/cart` | Mengosongkan seluruh item keranjang untuk `session_id` terkait |

**Field Body `POST /api/v1/cart/items`:**

| Field | Wajib | Default | Keterangan |
| :--- | :---: | :--- | :--- |
| `product_id` / `productId` | Ya | - | ID produk dari katalog (validasi eksistensi di tabel `products`) |
| `quantity` | Tidak | `1` | Bilangan bulat `1`–`99` |
| `size` | Tidak | `"All Size"` | Harus sesuai `sizes` produk, `"All Size"`, atau `"Custom"` (khusus `pre_order`) |
| `order_type` / `orderType` | Tidak | `"ready_stock"` | `"ready_stock"` atau `"pre_order"` |
| `custom_size_notes` / `customSizeNotes` | Tidak | `null` | Catatan ukuran custom (maks. 500 karakter, mis. lingkar dada/pinggang) |
| `notes` | Tidak | `null` | Catatan tambahan item (maks. 500 karakter) |

**Contoh Menambahkan Item Pre-Order Custom Size (`201 Created`):**
```bash
curl -X POST "http://localhost:5000/api/v1/wishlist/items" \
  -H "Content-Type: application/json" \
  -H "X-Session-Id: sess-cust-001" \
  -d '{
    "product_id": "PRD-002",
    "size": "Custom",
    "quantity": 1,
    "order_type": "pre_order",
    "custom_size_notes": "LD 94 cm, pinggang 76 cm"
  }'
```

---

### 6. Dummy Checkout & Pre-Order End-to-End

#### `POST /api/v1/checkout`
Memproses simulasi checkout dari keranjang belanja aktif (`session_id`) atau langsung dari array `items` (sinkronisasi Web Storage frontend). Harga produk selalu dihitung ulang secara otoritatif dari tabel `products` di server.

**Request Body:**

| Field | Wajib | Default | Keterangan |
| :--- | :---: | :--- | :--- |
| `customer_name` / `customerName` | Ya | - | Nama lengkap penerima (2–150 karakter) |
| `customer_phone` / `customerPhone` | Ya | - | Nomor HP/WhatsApp Indonesia (`^(\+62\|62\|0)8[1-9][0-9]{7,11}$`) |
| `customer_email` / `customerEmail` | Tidak | `null` | Email valid (opsional) |
| `shipping_address` / `shippingAddress` | Ya | - | Alamat pengiriman lengkap (10–500 karakter) |
| `shipping_city` / `shippingCity` | Ya | - | Kota/Kabupaten tujuan (2–100 karakter) |
| `shipping_postal_code` / `shippingPostalCode` | Tidak | `null` | 5 digit kode pos |
| `shipping_method` / `shippingMethod` | Tidak | `"JNE_REG"` | Pilihan kurir (lihat tabel ongkir di bawah) |
| `payment_method` / `paymentMethod` | Tidak | `"bank_transfer"` | `bank_transfer`, `virtual_account`, `credit_card`, `dp_50_pre_order` |
| `notes` | Tidak | `null` | Catatan pesanan (maks. 500 karakter) |
| `clear_cart` / `clearCart` | Tidak | `true` | Mengosongkan keranjang otomatis setelah checkout sukses |
| `items` | Tidak | - | Array item opsional (`product_id`, `quantity`, `size`, `order_type`, `custom_size_notes`) untuk checkout langsung tanpa isi keranjang DB |

**Tarif Pengiriman Simulasi (`SHIPPING_RATES`):**

| Kode | Layanan | Biaya |
| :--- | :--- | :---: |
| `JNE_REG` | JNE Reguler (2-4 hari) | Rp25.000 |
| `JNE_YES` | JNE YES (1-2 hari) | Rp45.000 |
| `TIKI` | TIKI Reguler (2-4 hari) | Rp28.000 |
| `INSTANT_JABODETABEK` | Kurir Instan Jabodetabek | Rp40.000 |
| `DHL_INTERNATIONAL` | DHL International Express | Rp350.000 |

**Logika Perhitungan Pre-Order & Ready Stock:**
- **`order_type`**: Otomatis menjadi `"ready_stock"`, `"pre_order"`, atau `"mixed"` (campuran).
- **`order_code`**: `BRK-ORD-YYYYMMDD-XXXX` untuk `ready_stock`, atau `BRK-PO-YYYYMMDD-XXXX` untuk `pre_order` / `mixed`.
- **`dp_amount`**: Jika pesanan mengandung item `pre_order` atau `payment_method === "dp_50_pre_order"`, server menghitung DP 50% (`Math.ceil(total_amount * 0.5)`).
- **`estimated_processing_days`**: `"14-21 hari kerja (Pre-Order)"` jika ada item pre-order, atau `"1-3 hari kerja (Ready Stock)"`.
- **`whatsapp_confirmation_url`**: Tautan WhatsApp pre-filled berisi ringkasan kode pesanan, item, dan total tagihan.

**Contoh Request:**
```bash
curl -X POST "http://localhost:5000/api/v1/checkout" \
  -H "Content-Type: application/json" \
  -H "X-Session-Id: sess-cust-001" \
  -d '{
    "customer_name": "Ibu Ratna Sari",
    "customer_phone": "081234567890",
    "customer_email": "ratna@example.com",
    "shipping_address": "Jl. Kemang Raya No. 18, Jakarta Selatan",
    "shipping_city": "Jakarta Selatan",
    "shipping_postal_code": "12730",
    "shipping_method": "JNE_YES",
    "payment_method": "dp_50_pre_order"
  }'
```

#### `GET /api/v1/checkout/orders`
Mengambil daftar seluruh pesanan simulasi milik `session_id` (melalui header `X-Session-Id` atau query `?session_id=...`).

#### `GET /api/v1/checkout/orders/:orderCode`
Mengambil detail satu pesanan simulasi beserta snapshot itemnya berdasarkan `order_code` (mis. `BRK-PO-20261207-A1B2`) atau `id` order.

---

## Pengujian Otomatis

Seluruh endpoint diuji menggunakan test runner bawaan Node.js (`tests/api.test.js`) dengan mock PostgreSQL (`db.query`) dan mock HTTP server FastAPI lokal:

```bash
npm test
```

**Cakupan 29 Skenario Uji (`tests/api.test.js`):**
1. Health check (`GET /health`, `GET /api/v1/health?checkDb=true`) dan `404 ROUTE_NOT_FOUND`.
2. Pencarian katalog, multi-filter kategori, rentang harga, sorting, empty state (`isEmpty: true`), validasi range harga, detail produk + `recommendations`, dan `404 PRODUCT_NOT_FOUND`.
3. Validasi input chat (`400`), penerusan payload ke FastAPI via Axios, fallback ke DB/JSON saat `503` atau timeout, serta fallback ke WhatsApp saat tidak ada kecocokan data.
4. Validasi 32 data ter-embedding pada `database/data/faqs.json`, filter `topic`/`q`/`keyword`, `includeEmbedding=true`, rekap `/faqs/topics` (7 topik), lookup by `faq_id` & `chunk_id`, dan fallback otomatis saat DB tidak aktif.
5. Alur end-to-end Dummy Wishlist/Cart (`POST`, `GET`, `PATCH`, `DELETE`, deduplikasi item sama) dan Dummy Checkout (`POST`, `GET /orders`, `GET /orders/:orderCode`, validasi format nomor HP, integritas harga server-side, perhitungan DP 50% Pre-Order, serta fallback in-memory saat tabel belum tersedia).

---

## Testing dengan Postman

File environment dan collection Postman v2.1.0 tersedia pada folder [postman/](postman/):

- **Environment**: [postman/BatikRianaKesuma.postman_environment.json](postman/BatikRianaKesuma.postman_environment.json)
- **Collection**: [postman/BatikRianaKesuma.postman_collection.json](postman/BatikRianaKesuma.postman_collection.json)

### Cara Import & Menjalankan di Postman
1. Jalankan backend server secara lokal (`npm run dev` atau `npm start`, default port `5000`).
2. Buka **Postman** → klik **Import** → pilih kedua file di folder `postman/`.
3. Di pojok kanan atas Postman, pilih environment **Batik Riana Kesuma API** (pastikan nilai `port` sesuai `.env`, default `5000`).
4. Klik titik tiga pada koleksi **[Batik Riana Kesuma] REST API & Chatbot Gateway Test** → **Run collection** untuk menjalankan seluruh **6 folder (39 request)** secara berurutan (termasuk loop *bad payload* pada `prerequest` dan chaining variabel `productId`, `faqId`, `cartItemId`, dan `orderCode`).

> **Catatan**: Untuk folder `[Mandatory] Products Catalog`, `[Mandatory] Dummy Wishlist / Cart`, dan `[Mandatory] Dummy Checkout & Pre-Order End-to-End`, pastikan tabel PostgreSQL pada `database/schema.sql` sudah dibuat dan data `products` telah diisi agar ID produk valid saat pengujian.
