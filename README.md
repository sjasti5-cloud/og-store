# OG Store: live website

This is the same OG Store prototype, now with a real backend:

- **Website**: shop, 4 pictures per product, Customize studio, bag and checkout
- **Server**: Node.js and Express (`server.js`)
- **Database**: MySQL, using the improved schema (`db/schema.sql`)
- **Orders are saved for real**, stock goes down when someone orders, and prices are checked on the server
- **Admin page** at `/admin` to see orders and change their status

Payment is cash on delivery. Shoppers do not need to log in.

---

## Folder layout

```
og-store/
├── server.js            the server and API
├── db.js                database connection settings
├── db/schema.sql        all 24 tables
├── scripts/
│   ├── setup-db.js      creates tables and adds starter products
│   └── seed-data.js     the starter product list (edit this to change products)
├── public/
│   ├── index.html       the store
│   └── admin.html       the admin page
├── .env.example         settings template
└── package.json
```

---

## 1. Run it on your computer

You need **Node.js 18+** and **MySQL 8.0.16+**.

```bash
# 1. Make an empty database (run in MySQL Workbench or the mysql command line)
CREATE DATABASE og_store CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

# 2. In the og-store folder
npm install
cp .env.example .env        # then open .env and fill in your MySQL password and an ADMIN_KEY
npm start                   # first start creates the tables and the 14 starter products
```

Open **http://localhost:3000** for the store and **http://localhost:3000/admin** for the admin page.

---

## 2. Put it online (Railway, the easiest way)

Railway runs the Node server and the MySQL database together.

1. Put this folder in a **GitHub repository** (do not upload your `.env` file).
2. Go to **railway.app**, sign in with GitHub, click **New Project → Deploy from GitHub repo**, and pick your repo.
3. In the same project click **New → Database → MySQL**.
4. Open your web service → **Variables** and add:
   - `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE`: use **Add reference** and pick them from the MySQL service
   - `ADMIN_KEY`: a long secret password for the admin page
5. Railway deploys again by itself. On its first start the server **creates all tables and the starter products automatically**.
6. Open **Settings → Networking → Generate Domain**. Your store is now live at that link.
7. Optional: add your own domain (like `ogstore.in`) in the same Networking section.

Other hosts work too: **Render** (web service) with a MySQL host such as **Aiven**. Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `DB_SSL=true` if the host asks for SSL.

---

## 3. Everyday tasks

| I want to… | Do this |
|---|---|
| Change products or prices | Edit `scripts/seed-data.js`, then `npm run db:reset` (**this deletes all orders**), or change them directly in the database |
| Add stock | In MySQL: `UPDATE inventory SET quantity = quantity + 20 WHERE variant_id = 5;` |
| See orders | Open `/admin` and enter your `ADMIN_KEY` |
| Confirm / ship / deliver an order | Change its status on the admin page. Cancelling puts the stock back |
| Change shipping fee | Set `FREE_SHIPPING_FROM` and `SHIPPING_FEE` in `.env` (also change the `FREE`/`SHIP` numbers in `public/index.html`) |

---

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | Checks the server and database |
| GET | `/api/products` | All products with sizes and stock |
| POST | `/api/orders` | Places an order |
| GET | `/api/admin/orders` | Latest 200 orders (needs `x-admin-key` header) |
| PATCH | `/api/admin/orders/:id` | Changes an order's status (needs `x-admin-key`) |

---

## Before a real public launch

- **Checkout fields are optional right now** (as in the prototype). For real deliveries, make name, phone and address required in `public/index.html` and `server.js`.
- **Online payments**: add Razorpay (the `payments` table is ready for it).
- **Product photos**: the site draws the clothes. To use real photos, add an `image` field to each product's `display` data and show it in `art()`. Only use photos you own or have permission to use.
- **Customer login and order history**: the `users` table is ready when you want it.
- **Spam protection**: add rate limiting on `POST /api/orders` (for example the `express-rate-limit` package).
- **GST invoices**: needed once you start selling for real.
