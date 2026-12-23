// Creates the tables and adds the starter products.
//   npm run db:setup   -> creates tables if missing, adds products if none exist
//   npm run db:reset   -> DELETES all tables and data, then sets everything up again
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { dbConfig } = require('./db');
const { SIZES, ALL_SIZES, CATEGORIES, PRODUCTS, OLD_SLUGS } = require('./seed-data');

const TABLES = [
  'coupon_usage', 'reviews', 'shipment_items', 'shipments', 'refunds', 'payments',
  'order_items', 'order_status_history', 'orders', 'coupons', 'wishlist_items',
  'cart_items', 'carts', 'inventory_movements', 'inventory', 'product_images', 'photos', 'store_meta',
  'product_variants', 'colors', 'sizes', 'products', 'brands', 'categories',
  'user_addresses', 'users',
];

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

async function setup({ reset = false } = {}) {
  const conn = await mysql.createConnection(dbConfig({ multipleStatements: true }));
  console.log('Connected to MySQL database:', conn.config.database);

  if (reset) {
    console.log('Reset: dropping all store tables...');
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of TABLES) await conn.query(`DROP TABLE IF EXISTS \`${t}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  }

  const [exists] = await conn.query("SHOW TABLES LIKE 'products'");
  if (!exists.length) {
    console.log('Creating tables...');
    await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  } else {
    console.log('Tables already exist.');
  }
  // Uploaded product photos. Kept in MySQL so they survive a redeploy on hosts like Railway.
  await conn.query(`CREATE TABLE IF NOT EXISTS photos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    data MEDIUMBLOB NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB`);

  await conn.query('CREATE TABLE IF NOT EXISTS store_meta (k VARCHAR(50) PRIMARY KEY, v VARCHAR(255) NOT NULL) ENGINE=InnoDB');

  for (const [name, order] of ALL_SIZES) {
    await conn.query('INSERT IGNORE INTO sizes (name, display_order) VALUES (?, ?)', [name, order]);
  }
  for (const [name, slug, order] of CATEGORIES) {
    await conn.query('INSERT INTO categories (name, slug, display_order) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE display_order = VALUES(display_order)', [name, slug, order]);
  }
  await conn.query("INSERT IGNORE INTO brands (name, slug) VALUES ('OG Store', 'og-store')");

  // The catalogue is added once. Later starts leave your products alone.
  const [[done]] = await conn.query("SELECT v FROM store_meta WHERE k = 'catalogue'");
  if (done) {
    console.log('Products are already set up.');
  } else {
    const missing = PRODUCTS.flatMap((p) => p.photos).filter((f) => 
      !fs.existsSync(path.join(__dirname, 'img', `${f}.jpg`)) && !fs.existsSync(path.join(__dirname, `${f}.jpg`)));
    if (missing.length) throw new Error(`${missing.length} photos are missing (for example ${missing[0]}.jpg). Upload them beside server.js.`);
    console.log('Adding products...');
    await conn.beginTransaction();
    try {
      await addProducts(conn);
      await conn.query("INSERT INTO store_meta (k, v) VALUES ('catalogue', '2')");
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    }
  }

  await conn.end();
  console.log('Database is ready.');
}

async function addProducts(conn) {
  // Hide the old drawn products, unless someone has already added photos to them.
  const [hidden] = await conn.query(
    "UPDATE products SET status = 'archived' WHERE slug IN (?) AND id NOT IN (SELECT product_id FROM product_images)", [OLD_SLUGS]);
  if (hidden.affectedRows) console.log(`Hid ${hidden.affectedRows} old products that had no photos.`);
  const [[brand]] = await conn.query('SELECT id FROM brands ORDER BY id LIMIT 1');
  let added = 0;
  for (const p of PRODUCTS) {
    const slug = slugify(p.n);
    const [[have]] = await conn.query('SELECT id FROM products WHERE slug = ?', [slug]);
    if (have) continue;
    const [[cat]] = await conn.query('SELECT id FROM categories WHERE slug = ?', [p.c]);
    const [r] = await conn.query(
      `INSERT INTO products (category_id, brand_id, name, slug, description, gender, status, is_featured, display, tax_rate)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, 0)`,
      [cat.id, brand.id, p.n, slug, p.d, p.c === 'women' ? 'women' : 'unisex', !!p.featured,
        JSON.stringify({ v: p.v, col: p.col, t: p.t || '' })]);
    for (const [i, file] of p.photos.entries()) {
      await conn.query('INSERT INTO product_images (product_id, image_url, display_order) VALUES (?, ?, ?)', [r.insertId, `/img/${file}.jpg`, i + 1]);
    }
    for (const size of SIZES[p.c]) {
      const [v] = await conn.query(
        `INSERT INTO product_variants (product_id, size_id, sku, price, compare_at_price)
         VALUES (?, (SELECT id FROM sizes WHERE name = ?), ?, ?, ?)`,
        [r.insertId, size, `P${r.insertId}-${size.replace(/\s/g, '')}`, p.p, p.m || null]);
      const qty = (p.out || []).includes(size) ? 0 : p.stock;
      await conn.query('INSERT INTO inventory (variant_id, quantity) VALUES (?, ?)', [v.insertId, qty]);
      if (qty) {
        await conn.query("INSERT INTO inventory_movements (variant_id, change_qty, reason, note) VALUES (?, ?, 'restock', 'Starter stock')", [v.insertId, qty]);
      }
    }
    added += 1;
  }
  console.log(`Added ${added} products.`);
}

module.exports = { setup };

if (require.main === module) {
  setup({ reset: process.argv.includes('--reset') }).catch((err) => {
    console.error('Database setup failed:', err.message);
    process.exit(1);
  });
}
