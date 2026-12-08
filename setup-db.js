// Creates the tables and adds the starter products.
//   npm run db:setup   -> creates tables if missing, adds products if none exist
//   npm run db:reset   -> DELETES all tables and data, then sets everything up again
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { dbConfig } = require('../db');
const { SIZES, ALL_SIZES, CATEGORIES, PRODUCTS } = require('./seed-data');

const TABLES = [
  'coupon_usage', 'reviews', 'shipment_items', 'shipments', 'refunds', 'payments',
  'order_items', 'order_status_history', 'orders', 'coupons', 'wishlist_items',
  'cart_items', 'carts', 'inventory_movements', 'inventory', 'product_images',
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
    await conn.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
  } else {
    console.log('Tables already exist.');
  }

  for (const [name, order] of ALL_SIZES) {
    await conn.query('INSERT IGNORE INTO sizes (name, display_order) VALUES (?, ?)', [name, order]);
  }
  for (const [name, slug, order] of CATEGORIES) {
    await conn.query('INSERT IGNORE INTO categories (name, slug, display_order) VALUES (?, ?, ?)', [name, slug, order]);
  }
  await conn.query("INSERT IGNORE INTO brands (name, slug) VALUES ('OG Store', 'og-store')");

  const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM products');
  if (n > 0) {
    console.log(`Found ${n} products, so starter products were not added again.`);
  } else {
    console.log('Adding starter products...');
    const [[brand]] = await conn.query("SELECT id FROM brands WHERE slug = 'og-store'");
    let code = 1;
    for (const p of PRODUCTS) {
      const [[cat]] = await conn.query('SELECT id FROM categories WHERE slug = ?', [p.c]);
      const [r] = await conn.query(
        `INSERT INTO products (category_id, brand_id, name, slug, description, gender, status, is_featured, display, tax_rate)
         VALUES (?, ?, ?, ?, ?, 'unisex', 'active', ?, ?, 12)`,
        [cat.id, brand.id, p.n, slugify(p.n), p.d, !!p.featured, JSON.stringify(p.display)]
      );
      for (const size of SIZES[p.c]) {
        const [[sz]] = await conn.query('SELECT id FROM sizes WHERE name = ?', [size]);
        const sku = `OG-${p.c[0].toUpperCase()}${String(code).padStart(3, '0')}-${size}`;
        const [v] = await conn.query(
          'INSERT INTO product_variants (product_id, size_id, sku, price, compare_at_price) VALUES (?, ?, ?, ?, ?)',
          [r.insertId, sz.id, sku, p.p, p.m || null]
        );
        const qty = p.out.includes(size) ? 0 : p.stock;
        await conn.query('INSERT INTO inventory (variant_id, quantity) VALUES (?, ?)', [v.insertId, qty]);
        if (qty) {
          await conn.query(
            "INSERT INTO inventory_movements (variant_id, change_qty, reason, note) VALUES (?, ?, 'restock', 'Starter stock')",
            [v.insertId, qty]
          );
        }
      }
      code++;
    }
    console.log(`Added ${PRODUCTS.length} products.`);
  }

  await conn.end();
  console.log('Database is ready.');
}

module.exports = { setup };

if (require.main === module) {
  setup({ reset: process.argv.includes('--reset') }).catch((err) => {
    console.error('Database setup failed:', err.message);
    process.exit(1);
  });
}
