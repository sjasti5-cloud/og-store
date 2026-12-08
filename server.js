// OG Store server: serves the website and the API.
require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const mysql = require('mysql2/promise');
const { dbConfig } = require('./db');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const FREE_FROM = Number(process.env.FREE_SHIPPING_FROM || 1499);
const SHIP_FEE = Number(process.env.SHIPPING_FEE || 99);

const pool = mysql.createPool(dbConfig({ waitForConnections: true, connectionLimit: 10 }));
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  next();
});
// All files sit in one folder, so only the two web pages are served (never server.js or settings).
app.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get(['/admin', '/admin.html'], (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));

// Wraps async routes so errors reach the error handler.
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const parseJson = (v) => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);

/* ---------- Custom studio rules (must match the website) ---------- */
const COLS = [['White', '#faf8f3'], ['Black', '#2a2a2c'], ['Navy', '#26324f'], ['Olive', '#66724f'], ['Sky', '#9db8d6'], ['Maroon', '#6e1f2a'], ['Beige', '#d6c3a0'], ['Grey', '#8a8d91']];
const SIZES = { shirt: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], pants: ['28', '30', '32', '34', '36'] };
const oneOf = (v, list, def) => (list.includes(v) ? v : def);

function cleanCustom(raw, size) {
  if (!raw || typeof raw !== 'object') throw new HttpError(400, 'Custom item is missing its options');
  const t = oneOf(raw.t, ['shirt', 'pants'], null);
  if (!t) throw new HttpError(400, 'Custom item type must be shirt or pants');
  if (!SIZES[t].includes(size)) throw new HttpError(400, `Size ${size} is not available for custom ${t}`);
  const ci = Number.isInteger(raw.ci) && raw.ci >= 0 && raw.ci < COLS.length ? raw.ci : 0;
  if (t === 'shirt') {
    const text = typeof raw.text === 'string' ? raw.text.toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').slice(0, 10).trim() : '';
    return {
      t, ci, text,
      sleeve: oneOf(raw.sleeve, ['full', 'half'], 'full'),
      collar: oneOf(raw.collar, ['classic', 'mandarin'], 'classic'),
      pocket: raw.pocket !== false,
      place: oneOf(raw.place, ['chest', 'back'], 'chest'),
      ti: Number.isInteger(raw.ti) && raw.ti >= 0 && raw.ti < 4 ? raw.ti : 1,
    };
  }
  return {
    t, ci,
    fit: oneOf(raw.fit, ['slim', 'regular', 'relaxed'], 'regular'),
    cargo: raw.cargo === true,
    len: oneOf(raw.len, ['full', 'ankle'], 'full'),
  };
}
function customPrice(c) {
  if (c.t === 'shirt') return 1499 + (c.sleeve === 'half' ? -100 : 0) + (c.collar === 'mandarin' ? 100 : 0) + (c.text ? 199 : 0);
  return 1599 + (c.cargo ? 300 : 0);
}

/* ---------- Public API ---------- */
app.get('/api/health', wrap(async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
}));

// All active products with their sizes and stock.
app.get('/api/products', wrap(async (req, res) => {
  const [products] = await pool.query(`
    SELECT p.id, p.name, p.description, p.display, c.slug AS category,
           MIN(v.price) AS price, MAX(v.compare_at_price) AS compare_price
    FROM products p
    JOIN categories c ON c.id = p.category_id
    JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
    WHERE p.status = 'active' AND p.deleted_at IS NULL
    GROUP BY p.id, c.slug
    ORDER BY p.is_featured DESC, c.slug, p.id`);
  const [variants] = await pool.query(`
    SELECT v.id, v.product_id, s.name AS size,
           COALESCE(i.quantity, 0) - COALESCE(i.reserved_quantity, 0) AS stock
    FROM product_variants v
    JOIN sizes s ON s.id = v.size_id
    LEFT JOIN inventory i ON i.variant_id = v.id
    WHERE v.is_active = TRUE
    ORDER BY s.display_order`);
  res.json(products.map((p) => {
    const sizes = variants.filter((v) => v.product_id === p.id)
      .map((v) => ({ size: v.size, variantId: v.id, stock: Number(v.stock) }));
    return {
      ...(parseJson(p.display) || {}),
      id: p.id, c: p.category, n: p.name, d: p.description || '',
      p: Number(p.price), m: p.compare_price ? Number(p.compare_price) : null,
      sizes, out: sizes.filter((s) => s.stock <= 0).map((s) => s.size),
    };
  }));
}));

// Place an order (cash on delivery, guest checkout).
app.post('/api/orders', wrap(async (req, res) => {
  const { items, customer = {} } = req.body || {};
  if (!Array.isArray(items) || !items.length || items.length > 30) throw new HttpError(400, 'Your bag is empty');
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null;
  const cust = {
    name: str(customer.name, 120), phone: str(customer.phone, 20), addr: str(customer.addr, 255),
    city: str(customer.city, 100), pin: str(customer.pin, 12),
  };

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const lines = [];
    for (const it of items) {
      const q = Number(it.q);
      if (!Number.isInteger(q) || q < 1 || q > 10) throw new HttpError(400, 'Quantity must be between 1 and 10');
      if (it.custom) {
        const c = cleanCustom(it.custom, it.size);
        const price = customPrice(c);
        lines.push({
          variantId: null, productId: null, name: `Custom ${c.t}`, sku: `CUSTOM-${c.t.toUpperCase()}`,
          size: it.size, color: COLS[c.ci][0], price, q, custom: c,
        });
        continue;
      }
      const [[v]] = await conn.query(`
        SELECT v.id, v.sku, v.price, p.id AS product_id, p.name, p.display, s.name AS size,
               i.quantity, i.reserved_quantity
        FROM product_variants v
        JOIN products p ON p.id = v.product_id
        JOIN sizes s ON s.id = v.size_id
        JOIN inventory i ON i.variant_id = v.id
        WHERE v.id = ? AND v.is_active = TRUE AND p.status = 'active' AND p.deleted_at IS NULL
        FOR UPDATE`, [Number(it.variantId) || 0]);
      if (!v) throw new HttpError(400, 'One item in your bag is no longer available. Please remove it.');
      const available = v.quantity - v.reserved_quantity;
      if (available < q) {
        throw new HttpError(409, available > 0
          ? `Only ${available} left of ${v.name} (size ${v.size}). Please lower the quantity.`
          : `${v.name} (size ${v.size}) just sold out. Please remove it.`);
      }
      const display = parseJson(v.display) || {};
      lines.push({
        variantId: v.id, productId: v.product_id, name: v.name, sku: v.sku, size: v.size,
        color: display.v || null, price: Number(v.price), q, custom: null,
      });
    }

    const subtotal = lines.reduce((a, l) => a + l.price * l.q, 0);
    const shipping = subtotal >= FREE_FROM ? 0 : SHIP_FEE;
    const total = subtotal + shipping;
    const orderNumber = 'OG-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();

    const [o] = await conn.query(`
      INSERT INTO orders (order_number, user_id, status, payment_status, payment_method, currency,
        subtotal, discount_amount, shipping_amount, tax_amount, total_amount,
        shipping_name, shipping_phone, shipping_address_line1, shipping_city, shipping_postal_code)
      VALUES (?, NULL, 'pending', 'pending', 'cod', 'INR', ?, 0, ?, 0, ?, ?, ?, ?, ?, ?)`,
      [orderNumber, subtotal, shipping, total, cust.name, cust.phone, cust.addr, cust.city, cust.pin]);
    const orderId = o.insertId;

    for (const l of lines) {
      await conn.query(`
        INSERT INTO order_items (order_id, variant_id, product_id, product_name, sku, size_name, color_name,
          unit_price, quantity, line_total, custom_options)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderId, l.variantId, l.productId, l.name, l.sku, l.size, l.color, l.price, l.q, l.price * l.q,
          l.custom ? JSON.stringify(l.custom) : null]);
      if (l.variantId) {
        await conn.query('UPDATE inventory SET quantity = quantity - ? WHERE variant_id = ?', [l.q, l.variantId]);
        await conn.query(
          "INSERT INTO inventory_movements (variant_id, change_qty, reason, order_id) VALUES (?, ?, 'sale', ?)",
          [l.variantId, -l.q, orderId]);
      }
    }
    await conn.query(
      "INSERT INTO order_status_history (order_id, from_status, to_status, note) VALUES (?, NULL, 'pending', 'Order placed on website')",
      [orderId]);
    await conn.commit();

    res.status(201).json({
      orderNumber, subtotal, shipping, total,
      items: lines.map((l) => ({ name: l.name, size: l.size, color: l.color, q: l.q, price: l.price })),
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

/* ---------- Admin API (needs the ADMIN_KEY in the x-admin-key header) ---------- */
function admin(req, res, next) {
  const given = Buffer.from(req.get('x-admin-key') || '');
  const real = Buffer.from(ADMIN_KEY);
  const ok = real.length > 0 && given.length === real.length && crypto.timingSafeEqual(given, real);
  if (!ok) return res.status(401).json({ error: 'Wrong admin key' });
  next();
}
const STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded'];

app.get('/api/admin/orders', admin, wrap(async (req, res) => {
  const [orders] = await pool.query(`
    SELECT id, order_number, status, payment_status, total_amount, shipping_name, shipping_phone,
           shipping_address_line1, shipping_city, shipping_postal_code, placed_at
    FROM orders ORDER BY placed_at DESC LIMIT 200`);
  let items = [];
  if (orders.length) {
    [items] = await pool.query(
      'SELECT order_id, product_name, size_name, color_name, quantity, unit_price, custom_options FROM order_items WHERE order_id IN (?)',
      [orders.map((o) => o.id)]);
  }
  const [[stats]] = await pool.query(`
    SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','refunded') THEN total_amount END), 0) AS revenue,
           SUM(status = 'pending') AS pending FROM orders`);
  res.json({
    stats: { orders: Number(stats.orders), revenue: Number(stats.revenue), pending: Number(stats.pending || 0) },
    orders: orders.map((o) => ({
      ...o, items: items.filter((i) => i.order_id === o.id)
        .map((i) => ({ ...i, custom_options: parseJson(i.custom_options) })),
    })),
  });
}));

app.patch('/api/admin/orders/:id', admin, wrap(async (req, res) => {
  const status = req.body && req.body.status;
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[o]] = await conn.query('SELECT id, status FROM orders WHERE id = ? FOR UPDATE', [Number(req.params.id)]);
    if (!o) throw new HttpError(404, 'Order not found');
    if (o.status !== status) {
      await conn.query(
        "UPDATE orders SET status = ?, cancelled_at = IF(? = 'cancelled', CURRENT_TIMESTAMP(3), cancelled_at) WHERE id = ?",
        [status, status, o.id]);
      if (status === 'delivered') await conn.query("UPDATE orders SET payment_status = 'paid' WHERE id = ?", [o.id]);
      // Put stock back when an order is cancelled
      if (status === 'cancelled' && o.status !== 'cancelled') {
        const [lines] = await conn.query('SELECT variant_id, quantity FROM order_items WHERE order_id = ? AND variant_id IS NOT NULL', [o.id]);
        for (const l of lines) {
          await conn.query('UPDATE inventory SET quantity = quantity + ? WHERE variant_id = ?', [l.quantity, l.variant_id]);
          await conn.query("INSERT INTO inventory_movements (variant_id, change_qty, reason, order_id) VALUES (?, ?, 'cancel', ?)",
            [l.variant_id, l.quantity, o.id]);
        }
      }
      await conn.query('INSERT INTO order_status_history (order_id, from_status, to_status, note) VALUES (?, ?, ?, ?)',
        [o.id, o.status, status, 'Changed from admin page']);
    }
    await conn.commit();
    res.json({ ok: true, status });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

/* ---------- Errors ---------- */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

// On first start, create the tables and starter products automatically.
const { setup } = require('./setup-db');
setup()
  .catch((err) => console.error('Database setup failed (check your DB settings):', err.message))
  .finally(() => app.listen(PORT, () => console.log(`OG Store running on http://localhost:${PORT}`)));
