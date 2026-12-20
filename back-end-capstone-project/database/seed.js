require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const shouldUseSsl =
  process.env.DB_SSL === 'true' ||
  /sslmode=require|neon\.tech|supabase\.co/i.test(process.env.DATABASE_URL || '');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: shouldUseSsl ? { rejectUnauthorized: false } : false,
});

// Helper untuk memastikan format ukuran (sizes) selalu berupa Array
const parseSizes = (sizes) => {
  if (Array.isArray(sizes)) return sizes.map((s) => String(s).trim()).filter(Boolean);
  if (typeof sizes === 'string') {
    return sizes.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

// Helper untuk parsing harga baik angka maupun teks seperti "Rp2,550,000", "Rp775.000 - Rp1.175.000", atau "Pre-Order"
const parsePrice = (rawPrice) => {
  if (typeof rawPrice === 'number') {
    return Number.isFinite(rawPrice) && rawPrice >= 0 ? Math.round(rawPrice) : 0;
  }
  if (typeof rawPrice === 'string') {
    const trimmed = rawPrice.trim();
    if (!trimmed || /pre-?order|contact/i.test(trimmed)) return 0;
    const firstSegment = trimmed.split(/[\u2013\u2014-]/)[0];
    const digits = firstSegment.replace(/[^0-9]/g, '');
    const parsed = digits ? Number.parseInt(digits, 10) : 0;
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }
  return 0;
};

// Helper untuk parsing boolean aman termasuk string "false"/"true"
const parseBoolean = (val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') return false;
  }
  return Boolean(val);
};

const cleanNullableString = (val) => {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  return trimmed || null;
};

async function seedDatabase() {
  const client = await pool.connect();

  try {
    console.log('Memulai proses seeding database...');
    await client.query('BEGIN');

    // 1. Seed Tabel Products
    const productsPath = path.join(__dirname, 'data', 'products.json');
    if (fs.existsSync(productsPath)) {
      const products = JSON.parse(fs.readFileSync(productsPath, 'utf8'));
      const productQuery = `
        INSERT INTO products (
          id, name, category, price, material, motif, color,
          sizes, care_instructions, description, image_url, is_dummy
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          category = EXCLUDED.category,
          price = EXCLUDED.price,
          material = EXCLUDED.material,
          motif = EXCLUDED.motif,
          color = EXCLUDED.color,
          sizes = EXCLUDED.sizes,
          care_instructions = EXCLUDED.care_instructions,
          description = EXCLUDED.description,
          image_url = EXCLUDED.image_url,
          is_dummy = EXCLUDED.is_dummy,
          updated_at = CURRENT_TIMESTAMP;
      `;

      for (const item of products) {
        await client.query(productQuery, [
          String(item.id || item['ID Produk'] || '').trim(),
          String(item.name || item['Nama Produk'] || '').trim(),
          String(item.category || item['Kategori'] || '').trim(),
          parsePrice(item.price !== undefined ? item.price : item['Harga (Rp)']),
          cleanNullableString(item.material !== undefined ? item.material : item['Bahan']),
          cleanNullableString(item.motif),
          cleanNullableString(item.color !== undefined ? item.color : item['Warna']),
          parseSizes(item.sizes),
          cleanNullableString(item.care_instructions),
          cleanNullableString(item.description !== undefined ? item.description : item['Deskripsi']),
          cleanNullableString(item.image_url !== undefined ? item.image_url : item['Gambar']),
          parseBoolean(item.is_dummy),
        ]);
      }
      console.log(`Berhasil seed ${products.length} data produk.`);
    }

    const faqsPath = path.join(__dirname, 'data', 'faqs.json');
    if (fs.existsSync(faqsPath)) {
      const faqs = JSON.parse(fs.readFileSync(faqsPath, 'utf8'));
      const faqQuery = `
        INSERT INTO faqs (
          id, chunk_id, category, question, answer,
          text_for_embedding, related_products, keywords,
          brand, snapshot_date, status, metadata, is_dummy
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13)
        ON CONFLICT (id) DO UPDATE SET
          chunk_id = EXCLUDED.chunk_id,
          category = EXCLUDED.category,
          question = EXCLUDED.question,
          answer = EXCLUDED.answer,
          text_for_embedding = EXCLUDED.text_for_embedding,
          related_products = EXCLUDED.related_products,
          keywords = EXCLUDED.keywords,
          brand = EXCLUDED.brand,
          snapshot_date = EXCLUDED.snapshot_date,
          status = EXCLUDED.status,
          metadata = EXCLUDED.metadata,
          is_dummy = EXCLUDED.is_dummy;
      `;

      for (const faq of faqs) {
        const meta = faq.metadata && typeof faq.metadata === 'object' ? faq.metadata : {};
        const faqId = faq.faq_id || faq.id;
        const category = faq.topic || faq.category || null;
        const relatedProducts = meta.related_products || faq.related_products || null;
        const keywords = parseSizes(meta.keywords || faq.keywords);
        const brand = meta.brand || faq.brand || null;
        const snapshotDate = meta.snapshot_date || faq.snapshot_date || null;
        const status = meta.status || faq.status || 'Aktif';

        await client.query(faqQuery, [
          faqId,
          faq.chunk_id || null,
          category,
          faq.question,
          faq.answer,
          faq.text_for_embedding || null,
          relatedProducts,
          keywords,
          brand,
          snapshotDate,
          status,
          JSON.stringify(meta),
          Boolean(faq.is_dummy),
        ]);
      }
      console.log(`Berhasil seed ${faqs.length} data FAQ.`);
    }

    
    const recsPath = path.join(__dirname, 'data', 'recommendations.json');
    if (fs.existsSync(recsPath)) {
      const rawRecs = JSON.parse(fs.readFileSync(recsPath, 'utf8'));

      // Pastikan kolom rank dan match_reason tersedia jika tabel sudah dibuat sebelumnya
      await client.query(`
        ALTER TABLE product_recommendations
        ADD COLUMN IF NOT EXISTS rank INTEGER CHECK (rank > 0);
      `);
      await client.query(`
        ALTER TABLE product_recommendations
        ADD COLUMN IF NOT EXISTS match_reason TEXT;
      `);

      const flattenedRecs = [];
      if (Array.isArray(rawRecs)) {
        for (const rec of rawRecs) {
          if (rec && rec.product_id && rec.recommended_product_id) {
            flattenedRecs.push({
              product_id: String(rec.product_id).trim(),
              recommended_product_id: String(rec.recommended_product_id).trim(),
              similarity_score:
                rec.similarity_score !== undefined && rec.similarity_score !== null
                  ? Number(rec.similarity_score)
                  : null,
              rank: rec.rank !== undefined && rec.rank !== null ? Number(rec.rank) : null,
              match_reason: cleanNullableString(rec.match_reason),
            });
          }
        }
      } else if (rawRecs && typeof rawRecs === 'object') {
        for (const [key, entry] of Object.entries(rawRecs)) {
          const sourceProductId = String((entry && entry.product_id) || key).trim();
          const list = Array.isArray(entry && entry.recommendations)
            ? entry.recommendations
            : [];
          for (const rec of list) {
            const targetProductId = String(
              (rec && (rec.recommended_product_id || rec.product_id)) || ''
            ).trim();
            if (!sourceProductId || !targetProductId || sourceProductId === targetProductId) {
              continue;
            }
            flattenedRecs.push({
              product_id: sourceProductId,
              recommended_product_id: targetProductId,
              similarity_score:
                rec.similarity_score !== undefined && rec.similarity_score !== null
                  ? Number(rec.similarity_score)
                  : null,
              rank: rec.rank !== undefined && rec.rank !== null ? Number(rec.rank) : null,
              match_reason: cleanNullableString(rec.match_reason),
            });
          }
        }
      }

      const recQuery = `
        INSERT INTO product_recommendations (
          product_id, recommended_product_id, similarity_score, rank, match_reason
        )
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (product_id, recommended_product_id) DO UPDATE SET
          similarity_score = EXCLUDED.similarity_score,
          rank = EXCLUDED.rank,
          match_reason = EXCLUDED.match_reason;
      `;

      for (const rec of flattenedRecs) {
        await client.query(recQuery, [
          rec.product_id,
          rec.recommended_product_id,
          rec.similarity_score,
          rec.rank,
          rec.match_reason,
        ]);
      }
      console.log(`Berhasil seed ${flattenedRecs.length} relasi rekomendasi.`);
    }

    await client.query('COMMIT');
    console.log('Seeding selesai tanpa error.');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Seeding gagal, perubahan dibatalkan (ROLLBACK):', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seedDatabase();