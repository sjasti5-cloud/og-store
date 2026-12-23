// Store server: serves the website and the API.
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const mysql = require('mysql2/promise');
const rateLimit = require('express-rate-limit');
const { dbConfig } = require('./db');

const PORT = Number(process.env.PORT || 3000);
// The example key is public on GitHub, so it is never accepted.
const ADMIN_KEY = process.env.ADMIN_KEY === 'change-me-to-a-long-secret' ? '' : process.env.ADMIN_KEY || '';
if (!ADMIN_KEY) console.warn('Set your own ADMIN_KEY to use the admin page.');
const FREE_FROM = Number(process.env.FREE_SHIPPING_FROM || 1499);
const SHIP_FEE = Number(process.env.SHIPPING_FEE || 99);

const pool = mysql.createPool(dbConfig({ waitForConnections: true, connectionLimit: 10 }));
const app = express();
app.disable('x-powered-by');
// Behind a host's proxy, use the visitor's real address for rate limits.
const ON_RAILWAY = !!process.env.RAILWAY_ENVIRONMENT_NAME || !!process.env.RAILWAY_ENVIRONMENT;
app.set('trust proxy', Number(process.env.TRUST_PROXY || (ON_RAILWAY || process.env.RENDER ? 1 : 0)));
const limiter = (max, message, extra = {}) => rateLimit({
  windowMs: 15 * 60 * 1000, limit: max, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => (ON_RAILWAY && req.get('x-real-ip')) || req.ip,
  message: { error: message }, ...extra,
});
app.use(express.json({ limit: '50kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  next();
});
// Store details shown on the website. Set them in .env or in your host's variables.
const STORE = {
  name: process.env.STORE_NAME || 'OG Store',
  email: process.env.STORE_EMAIL || '',
  phone: process.env.STORE_PHONE || '',
  address: process.env.STORE_ADDRESS || '',
};
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const [firstWord, ...otherWords] = STORE.name.trim().split(/\s+/);
const contactHtml = [
  STORE.email && `Email: <a href="mailto:${escHtml(STORE.email)}">${escHtml(STORE.email)}</a>`,
  STORE.phone && `Phone or WhatsApp: ${escHtml(STORE.phone)}`,
  STORE.address && `Address: ${escHtml(STORE.address)}`,
].filter(Boolean).join('<br>') || 'Contact details will be added soon.';
const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');
// Loads a web page and fills in the {{...}} parts.
function page(file, extra = {}) {
  const values = {
    STORE: escHtml(STORE.name), CONTACT: contactHtml, FREE_FROM: rupees(FREE_FROM), SHIP_FEE: rupees(SHIP_FEE),
    LOGO: `${escHtml(firstWord)}<i>.</i>${escHtml(otherWords.join(' '))}`, TITLE: escHtml(STORE.name),
    DESCRIPTION: escHtml(`Shop T-shirts, hoodies, shirts, jackets, denim and more at ${STORE.name}. Cash on delivery across India.`),
    IMAGE: '/img/hoodie-grey-1.jpg', ...extra,
  };
  return fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\{\{(\w+)\}\}/g, (m, k) => values[k] ?? m);
}
const site = (req) => `${req.get('x-forwarded-proto') === 'https' ? 'https' : req.protocol}://${req.get('host')}`;

// Only these pages and the .jpg photos are served (never server.js or settings).
// Photos can be in an img folder or loose beside this file.
app.get('/img/:file', (req, res) => {
  const { file } = req.params;
  if (!/^[a-z0-9-]+\.jpg$/.test(file)) return res.status(404).end();
  const found = [path.join(__dirname, 'img', file), path.join(__dirname, file)].find((f) => fs.existsSync(f));
  if (!found) return res.status(404).end();
  res.sendFile(found, { maxAge: '7d' });
});
app.get(['/', '/index.html'], (req, res) => res.type('html').send(page('index.html', { IMAGE: `${escHtml(site(req))}/img/hoodie-grey-1.jpg` })));
app.get(['/admin', '/admin.html'], (req, res) => res.type('html').send(page('admin.html')));
app.get('/policies', (req, res) => res.type('html').send(page('policies.html')));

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
// Shipping rules, so the website always shows what the server charges.
app.get('/api/config', (req, res) => res.json({ freeFrom: FREE_FROM, shipFee: SHIP_FEE }));

// Each product has its own link, with its name and photo for Google and WhatsApp previews.
app.get('/product/:slug', wrap(async (req, res) => {
  const [[p]] = await pool.query(`
    SELECT p.name, p.description, (SELECT image_url FROM product_images i WHERE i.product_id = p.id ORDER BY display_order, id LIMIT 1) AS image
    FROM products p WHERE p.slug = ? AND p.status = 'active' AND p.deleted_at IS NULL`, [req.params.slug]);
  if (!p) return res.redirect('/');
  res.type('html').send(page('index.html', {
    TITLE: escHtml(`${p.name} | ${STORE.name}`), DESCRIPTION: escHtml(p.description || p.name),
    IMAGE: escHtml(site(req) + (p.image || '/img/hoodie-grey-1.jpg')),
  }));
}));
app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: ${site(req)}/sitemap.xml\n`));
app.get('/sitemap.xml', wrap(async (req, res) => {
  const [rows] = await pool.query("SELECT slug FROM products WHERE status = 'active' AND deleted_at IS NULL");
  const urls = ['/', '/policies', ...rows.map((r) => `/product/${r.slug}`)];
  res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${escHtml(site(req) + u)}</loc></url>`).join('')}</urlset>`);
}));

// Shoppers check an order with its number and their mobile number.
app.post('/api/track', limiter(20, 'Too many tries. Please wait 15 minutes.'), wrap(async (req, res) => {
  const { orderNumber, phone } = req.body || {};
  const digits = typeof phone === 'string' ? phone.replace(/\D/g, '').slice(-10) : '';
  const [[o]] = typeof orderNumber === 'string' && digits.length === 10 ? await pool.query(
    'SELECT id, order_number, status, total_amount, placed_at FROM orders WHERE order_number = ? AND shipping_phone = ?',
    [orderNumber.trim().toUpperCase(), digits]) : [[]];
  if (!o) throw new HttpError(404, 'No order found. Check the order number and mobile number.');
  const [items] = await pool.query('SELECT product_name AS name, size_name AS size, quantity AS q FROM order_items WHERE order_id = ?', [o.id]);
  res.json({ orderNumber: o.order_number, status: o.status, total: Number(o.total_amount), placedAt: o.placed_at, items });
}));

app.get('/photos/:id', wrap(async (req, res) => {
  const [[p]] = await pool.query('SELECT data FROM photos WHERE id = ?', [Number(req.params.id) || 0]);
  if (!p) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type('image/jpeg').send(p.data);
}));

app.get('/api/health', wrap(async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
}));

async function loadPhotos() {
  const [rows] = await pool.query('SELECT product_id, image_url FROM product_images ORDER BY display_order, id');
  return rows;
}

// All active products with their sizes and stock.
app.get('/api/products', wrap(async (req, res) => {
  const [products] = await pool.query(`
    SELECT p.id, p.name, p.slug, p.description, p.display, c.slug AS category, c.name AS category_name,
           MIN(v.price) AS price, MAX(v.compare_at_price) AS compare_price
    FROM products p
    JOIN categories c ON c.id = p.category_id
    JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
    WHERE p.status = 'active' AND p.deleted_at IS NULL
    GROUP BY p.id, c.slug, c.name, c.display_order
    ORDER BY p.is_featured DESC, c.display_order, p.id`);
  const [variants] = await pool.query(`
    SELECT v.id, v.product_id, s.name AS size,
           COALESCE(i.quantity, 0) - COALESCE(i.reserved_quantity, 0) AS stock
    FROM product_variants v
    JOIN sizes s ON s.id = v.size_id
    LEFT JOIN inventory i ON i.variant_id = v.id
    WHERE v.is_active = TRUE
    ORDER BY s.display_order`);
  const photos = await loadPhotos();
  res.json(products.map((p) => {
    const sizes = variants.filter((v) => v.product_id === p.id)
      .map((v) => ({ size: v.size, variantId: v.id, stock: Number(v.stock) }));
    return {
      ...(parseJson(p.display) || {}),
      id: p.id, slug: p.slug, c: p.category, cn: p.category_name, n: p.name, d: p.description || '',
      p: Number(p.price), m: p.compare_price ? Number(p.compare_price) : null,
      photos: photos.filter((x) => x.product_id === p.id).map((x) => x.image_url),
      sizes, out: sizes.filter((s) => s.stock <= 0).map((s) => s.size),
    };
  }));
}));

// Place an order (cash on delivery, guest checkout).
app.post('/api/orders', limiter(10, 'Too many orders from this connection. Please try again in 15 minutes.', { skipFailedRequests: true }), wrap(async (req, res) => {
  const { items, customer = {} } = req.body || {};
  if (!Array.isArray(items) || !items.length || items.length > 30) throw new HttpError(400, 'Your bag is empty');
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null;
  const cust = {
    name: str(customer.name, 120), phone: str(customer.phone, 20), addr: str(customer.addr, 255),
    city: str(customer.city, 100), pin: str(customer.pin, 12),
  };
  const phone = (cust.phone || '').replace(/[\s-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0)/, '');
  if (!cust.name) throw new HttpError(400, 'Please enter your name');
  if (!/^[6-9]\d{9}$/.test(phone)) throw new HttpError(400, 'Please enter a 10-digit mobile number');
  if (!cust.addr || cust.addr.length < 8) throw new HttpError(400, 'Please enter your full address');
  if (!cust.city) throw new HttpError(400, 'Please enter your city');
  if (!/^[1-9]\d{5}$/.test(cust.pin || '')) throw new HttpError(400, 'Please enter a 6-digit pincode');
  cust.phone = phone;

  // Join repeated lines of the same size, and lock stock in a fixed order.
  const merged = new Map();
  const customs = [];
  for (const it of items) {
    if (!it || typeof it !== 'object') throw new HttpError(400, 'Invalid item');
    const q = Number(it.q);
    if (!Number.isInteger(q) || q < 1 || q > 10) throw new HttpError(400, 'Quantity must be between 1 and 10');
    if (it.custom) { customs.push({ ...it, q }); continue; }
    const id = Number(it.variantId) || 0;
    merged.set(id, { variantId: id, q: (merged.get(id)?.q || 0) + q });
  }
  const wanted = [...merged.values()].sort((a, b) => a.variantId - b.variantId).concat(customs);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const lines = [];
    for (const it of wanted) {
      const q = it.q;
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
    // Never charge a total the shopper did not see (a price may have just changed).
    if (Number(req.body.expectedTotal) !== total) {
      throw new HttpError(409, 'A price has changed. Please check your new total and order again.');
    }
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
app.use('/api/admin', limiter(20, 'Too many wrong attempts. Try again in 15 minutes.', {
  skipSuccessfulRequests: true, requestWasSuccessful: (req, res) => res.statusCode !== 401,
}));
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
    SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','returned','refunded') THEN total_amount END), 0) AS revenue,
           SUM(status = 'pending') AS pending FROM orders`);
  res.json({
    stats: { orders: Number(stats.orders), revenue: Number(stats.revenue), pending: Number(stats.pending || 0) },
    orders: orders.map((o) => ({
      ...o, items: items.filter((i) => i.order_id === o.id)
        .map((i) => ({ ...i, custom_options: parseJson(i.custom_options) })),
    })),
  });
}));

// Makes stock match the order: cancelled and returned orders hold none, all others hold
// what was ordered. It compares with the stock log, so repeating a change is always safe.
async function syncStock(conn, orderId, status) {
  const released = status === 'cancelled' || status === 'returned';
  const [lines] = await conn.query(`
    SELECT oi.variant_id, SUM(oi.quantity) AS q, MAX(oi.product_name) AS name, MAX(oi.size_name) AS size,
           (SELECT COALESCE(SUM(m.change_qty), 0) FROM inventory_movements m
             WHERE m.order_id = oi.order_id AND m.variant_id = oi.variant_id) AS net
    FROM order_items oi WHERE oi.order_id = ? AND oi.variant_id IS NOT NULL
    GROUP BY oi.order_id, oi.variant_id ORDER BY oi.variant_id`, [orderId]);
  for (const l of lines) {
    const change = (released ? 0 : -Number(l.q)) - Number(l.net);
    if (!change) continue;
    const [r] = await conn.query(
      'UPDATE inventory SET quantity = quantity + ? WHERE variant_id = ? AND CAST(quantity AS SIGNED) + ? >= reserved_quantity',
      [change, l.variant_id, change]);
    if (!r.affectedRows) throw new HttpError(409, `Not enough stock of ${l.name} (size ${l.size}) to reopen this order`);
    await conn.query('INSERT INTO inventory_movements (variant_id, change_qty, reason, order_id) VALUES (?, ?, ?, ?)',
      [l.variant_id, change, status === 'cancelled' ? 'cancel' : status === 'returned' ? 'return' : 'sale', orderId]);
  }
}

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
      if (status === 'refunded') await conn.query("UPDATE orders SET payment_status = 'refunded' WHERE id = ?", [o.id]);
      if (status !== 'refunded') await syncStock(conn, o.id, status);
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

/* ---------- Admin: products, stock and photos ---------- */
const { SIZES: PRODUCT_SIZES } = require('./seed-data');
const MAX_PHOTOS = 4;

function cleanProduct(b) {
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const p = {
    name: text(b.name, 180), description: text(b.description, 2000), color: text(b.color, 40), tag: text(b.tag, 20),
    hex: /^#[0-9a-f]{6}$/i.test(b.hex) ? b.hex : '#9a9c98',
    price: Number(b.price), mrp: b.mrp === '' || b.mrp == null ? null : Number(b.mrp),
    featured: b.featured === true, status: b.status === 'archived' ? 'archived' : 'active',
  };
  if (!p.name) throw new HttpError(400, 'Product name is needed');
  if (!Number.isInteger(p.price) || p.price < 1 || p.price > 1000000) throw new HttpError(400, 'Price must be a whole number of rupees');
  if (p.mrp !== null && (!Number.isInteger(p.mrp) || p.mrp > 1000000 || p.mrp <= p.price)) throw new HttpError(400, 'Old price must be higher than the price, or left empty');
  return p;
}
// stock is a list of { size, change }. Using changes (not totals) keeps sales made meanwhile.
async function changeStock(conn, productId, stock) {
  if (!Array.isArray(stock)) return;
  for (const s of stock) {
    const change = Number(s && s.change);
    if (!Number.isInteger(change) || Math.abs(change) > 100000) throw new HttpError(400, 'Stock must be a whole number');
    if (!change) continue;
    const [[v]] = await conn.query(
      'SELECT v.id FROM product_variants v JOIN sizes z ON z.id = v.size_id WHERE v.product_id = ? AND z.name = ?', [productId, String(s.size)]);
    if (!v) throw new HttpError(400, `Unknown size ${s.size}`);
    const [r] = await conn.query(
      'UPDATE inventory SET quantity = quantity + ? WHERE variant_id = ? AND CAST(quantity AS SIGNED) + ? >= reserved_quantity', [change, v.id, change]);
    if (!r.affectedRows) throw new HttpError(409, `Stock of size ${s.size} cannot go below zero. Refresh and try again.`);
    await conn.query("INSERT INTO inventory_movements (variant_id, change_qty, reason, note) VALUES (?, ?, ?, 'Changed from admin page')",
      [v.id, change, change > 0 ? 'restock' : 'adjustment']);
  }
}
async function inTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const out = await work(conn);
    await conn.commit();
    return out;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

app.get('/api/admin/products', admin, wrap(async (req, res) => {
  const [products] = await pool.query(`
    SELECT p.id, p.name, p.description, p.display, p.status, p.is_featured, c.slug AS category,
           MIN(v.price) AS price, MAX(v.compare_at_price) AS mrp
    FROM products p JOIN categories c ON c.id = p.category_id JOIN product_variants v ON v.product_id = p.id
    WHERE p.deleted_at IS NULL GROUP BY p.id, c.slug ORDER BY p.id DESC`);
  const [stock] = await pool.query(`
    SELECT v.product_id, z.name AS size, i.quantity, i.low_stock_threshold AS low
    FROM product_variants v JOIN sizes z ON z.id = v.size_id JOIN inventory i ON i.variant_id = v.id ORDER BY z.display_order`);
  const photos = await loadPhotos();
  res.json({
    sizes: PRODUCT_SIZES,
    products: products.map((p) => {
      const d = parseJson(p.display) || {};
      return {
        id: p.id, name: p.name, description: p.description || '', category: p.category, price: p.price, mrp: p.mrp,
        status: p.status, featured: !!p.is_featured, color: d.v || '', hex: d.col || '#9a9c98', tag: d.t || '',
        stock: stock.filter((s) => s.product_id === p.id).map(({ size, quantity, low }) => ({ size, quantity, low })),
        photos: photos.filter((x) => x.product_id === p.id).map((x) => x.image_url),
      };
    }),
  });
}));

app.post('/api/admin/products', admin, wrap(async (req, res) => {
  const p = cleanProduct(req.body || {});
  const sizes = Object.hasOwn(PRODUCT_SIZES, req.body.category) && PRODUCT_SIZES[req.body.category];
  if (!sizes) throw new HttpError(400, 'Pick a category');
  const id = await inTransaction(async (conn) => {
    const [[cat]] = await conn.query('SELECT id FROM categories WHERE slug = ?', [req.body.category]);
    const slug = (p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'product') + '-' + crypto.randomBytes(3).toString('hex');
    const [r] = await conn.query(`
      INSERT INTO products (category_id, brand_id, name, slug, description, gender, status, is_featured, display, tax_rate)
      VALUES (?, (SELECT id FROM brands ORDER BY id LIMIT 1), ?, ?, ?, 'unisex', ?, ?, ?, 0)`,
      [cat.id, p.name, slug, p.description, p.status, p.featured, JSON.stringify({ v: p.color, col: p.hex, t: p.tag })]);
    for (const size of sizes) {
      const [v] = await conn.query(`
        INSERT INTO product_variants (product_id, size_id, sku, price, compare_at_price)
        VALUES (?, (SELECT id FROM sizes WHERE name = ?), ?, ?, ?)`, [r.insertId, size, `OG-P${r.insertId}-${size}`, p.price, p.mrp]);
      await conn.query('INSERT INTO inventory (variant_id, quantity) VALUES (?, 0)', [v.insertId]);
    }
    await changeStock(conn, r.insertId, req.body.stock);
    return r.insertId;
  });
  res.status(201).json({ id });
}));

app.patch('/api/admin/products/:id', admin, wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const p = cleanProduct(req.body || {});
  await inTransaction(async (conn) => {
    const [[old]] = await conn.query('SELECT display FROM products WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!old) throw new HttpError(404, 'Product not found');
    const display = { ...(parseJson(old.display) || {}), v: p.color, col: p.hex, t: p.tag };
    await conn.query('UPDATE products SET name = ?, description = ?, status = ?, is_featured = ?, display = ? WHERE id = ?',
      [p.name, p.description, p.status, p.featured, JSON.stringify(display), id]);
    await conn.query('UPDATE product_variants SET price = ?, compare_at_price = ? WHERE product_id = ?', [p.price, p.mrp, id]);
    await changeStock(conn, id, req.body.stock);
  });
  res.json({ id });
}));

// The admin page shrinks photos and turns them into JPEG before sending them.
app.post('/api/admin/products/:id/photos', admin, express.raw({ type: 'image/jpeg', limit: '2mb' }), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!Buffer.isBuffer(req.body) || req.body.subarray(0, 3).toString('hex') !== 'ffd8ff') throw new HttpError(400, 'Photo must be a JPEG');
  const url = await inTransaction(async (conn) => {
    const [[p]] = await conn.query('SELECT id FROM products WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!p) throw new HttpError(404, 'Product not found');
    const [[c]] = await conn.query('SELECT COUNT(*) AS n, COALESCE(MAX(display_order), 0) AS last FROM product_images WHERE product_id = ?', [id]);
    if (c.n >= MAX_PHOTOS) throw new HttpError(400, `A product can have up to ${MAX_PHOTOS} photos`);
    const [r] = await conn.query('INSERT INTO photos (data) VALUES (?)', [req.body]);
    const imageUrl = `/photos/${r.insertId}`;
    await conn.query('INSERT INTO product_images (product_id, image_url, display_order) VALUES (?, ?, ?)', [id, imageUrl, Number(c.last) + 1]);
    return imageUrl;
  });
  res.status(201).json({ url });
}));

app.delete('/api/admin/products/:id/photos', admin, wrap(async (req, res) => {
  const url = String((req.body && req.body.url) || '');
  const upload = /^\/photos\/(\d+)$/.exec(url);
  await inTransaction(async (conn) => {
    const [r] = await conn.query('DELETE FROM product_images WHERE product_id = ? AND image_url = ?', [Number(req.params.id) || 0, url]);
    if (r.affectedRows && upload) await conn.query('DELETE FROM photos WHERE id = ?', [Number(upload[1])]);
  });
  res.json({ ok: true });
}));

/* ---------- Errors ---------- */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

// On first start, create the tables and starter products automatically.
const { setup } = require('./setup-db');
setup()
  .catch((err) => console.error('Database setup failed (check your DB settings):', err.message))
  .finally(() => app.listen(PORT, () => console.log(`${STORE.name} running on http://localhost:${PORT}`)));
