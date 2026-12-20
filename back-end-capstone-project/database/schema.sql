CREATE TABLE IF NOT EXISTS products (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,       -- mis. Kebaya, Dress, Kemeja, Kain
    price INTEGER NOT NULL CHECK (price >= 0),
    material VARCHAR(150),                -- Bahan (mis. Sutra, Katun Primisima)
    motif VARCHAR(150),                   -- Motif batik
    color VARCHAR(100),                   -- Warna dominan
    sizes TEXT[] DEFAULT '{}',            -- Array ukuran, mis. ARRAY['S', 'M', 'L', 'XL']
    care_instructions TEXT,               -- Cara perawatan produk
    description TEXT,
    image_url TEXT,                       -- URL aset gambar dari Cloudinary
    is_dummy BOOLEAN DEFAULT FALSE,       -- Penanda data sintetis/dummy sesuai mitigasi risiko
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_price ON products(price);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(LOWER(name));


-- 2. Tabel Rekomendasi Produk Serupa (Diisi dari hasil olahan tim DS)
CREATE TABLE IF NOT EXISTS product_recommendations (
    product_id VARCHAR(50) REFERENCES products(id) ON DELETE CASCADE,
    recommended_product_id VARCHAR(50) REFERENCES products(id) ON DELETE CASCADE,
    similarity_score NUMERIC(5, 4),
    rank INTEGER CHECK (rank > 0),
    match_reason TEXT,
    PRIMARY KEY (product_id, recommended_product_id),
    CHECK (product_id <> recommended_product_id)
);

CREATE INDEX IF NOT EXISTS idx_product_recommendations_product
    ON product_recommendations(product_id, rank, similarity_score DESC);

CREATE TABLE IF NOT EXISTS faqs (
    id VARCHAR(50) PRIMARY KEY,
    chunk_id VARCHAR(50) UNIQUE,
    category VARCHAR(100),
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    text_for_embedding TEXT,
    related_products TEXT,
    keywords TEXT[] DEFAULT '{}',
    brand VARCHAR(150),
    snapshot_date DATE,
    status VARCHAR(50) DEFAULT 'Aktif',
    metadata JSONB DEFAULT '{}'::jsonb,
    is_dummy BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_faqs_category ON faqs(LOWER(category));
CREATE INDEX IF NOT EXISTS idx_faqs_status ON faqs(status);
CREATE INDEX IF NOT EXISTS idx_faqs_keywords ON faqs USING GIN(keywords);


-- 4. Tabel Dummy Wishlist / Keranjang Belanja
CREATE TABLE IF NOT EXISTS cart_items (
    id VARCHAR(50) PRIMARY KEY,
    session_id VARCHAR(100) NOT NULL,
    product_id VARCHAR(50) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    size VARCHAR(30) NOT NULL DEFAULT 'All Size',
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0 AND quantity <= 99),
    order_type VARCHAR(20) NOT NULL DEFAULT 'ready_stock' CHECK (order_type IN ('ready_stock', 'pre_order')),
    custom_size_notes TEXT,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (session_id, product_id, size, order_type)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_session ON cart_items(session_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_product ON cart_items(product_id);


-- 5. Tabel Simulasi Dummy Checkout / Pre-Order
CREATE TABLE IF NOT EXISTS dummy_orders (
    id VARCHAR(50) PRIMARY KEY,
    order_code VARCHAR(50) UNIQUE NOT NULL,
    session_id VARCHAR(100) NOT NULL,
    order_type VARCHAR(20) NOT NULL DEFAULT 'ready_stock' CHECK (order_type IN ('ready_stock', 'pre_order', 'mixed')),
    status VARCHAR(30) NOT NULL DEFAULT 'simulated_confirmed',
    customer_name VARCHAR(150) NOT NULL,
    customer_phone VARCHAR(30) NOT NULL,
    customer_email VARCHAR(150),
    shipping_address TEXT NOT NULL,
    shipping_city VARCHAR(100) NOT NULL,
    shipping_postal_code VARCHAR(20),
    shipping_method VARCHAR(50) NOT NULL DEFAULT 'JNE_REG',
    payment_method VARCHAR(50) NOT NULL DEFAULT 'bank_transfer',
    subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
    shipping_cost INTEGER NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
    total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
    dp_amount INTEGER NOT NULL DEFAULT 0 CHECK (dp_amount >= 0),
    estimated_processing_days VARCHAR(50),
    notes TEXT,
    is_dummy BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_dummy_orders_session ON dummy_orders(session_id);
CREATE INDEX IF NOT EXISTS idx_dummy_orders_code ON dummy_orders(order_code);


-- 6. Tabel Snapshot Item Pesanan Dummy Checkout
CREATE TABLE IF NOT EXISTS dummy_order_items (
    id VARCHAR(50) PRIMARY KEY,
    order_id VARCHAR(50) NOT NULL REFERENCES dummy_orders(id) ON DELETE CASCADE,
    product_id VARCHAR(50) REFERENCES products(id) ON DELETE SET NULL,
    product_name VARCHAR(255) NOT NULL,
    category VARCHAR(100),
    unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
    size VARCHAR(30) NOT NULL DEFAULT 'All Size',
    order_type VARCHAR(20) NOT NULL DEFAULT 'ready_stock' CHECK (order_type IN ('ready_stock', 'pre_order')),
    custom_size_notes TEXT,
    image_url TEXT
);

CREATE INDEX IF NOT EXISTS idx_dummy_order_items_order ON dummy_order_items(order_id);