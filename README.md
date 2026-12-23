# OG Store: live website

This is the same OG Store prototype, now with a real backend:

- **Website**: shop, 4 pictures per product, Customize studio, bag and checkout
- **Server**: Node.js and Express (`server.js`)
- **Database**: MySQL, using the improved schema (`schema.sql`)
- **Orders are saved for real**, stock goes down when someone orders, and prices are checked on the server
- **Admin page** at `/admin` for orders, products, prices, stock and photos

Payment is cash on delivery. Shoppers do not need to log in.

---

## Files

All files sit in one folder.

| File | What it is |
|---|---|
| `server.js` | The server and API |
| `db.js` | Database connection settings |
| `schema.sql` | The main tables |
| `setup-db.js` | Creates tables and adds starter products |
| `seed-data.js` | Starter products and the sizes for each category |
| `index.html` | The store |
| `admin.html` | The admin page |
| `policies.html` | Shipping, returns, privacy and contact page |
| `img/` | Sample product photos (free stock photos, see `img/CREDITS.txt`) |
| `.env.example` | Settings template |

---

## 1. Run it on your computer

You need **Node.js 18+** and **MySQL 8.0.16+**.

```bash
# 1. Make an empty database (run in MySQL Workbench or the mysql command line)
CREATE DATABASE og_store CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

# 2. In the og-store folder
npm install
cp .env.example .env        # then open .env and fill in your MySQL password and an ADMIN_KEY
npm start                   # first start creates the tables and the starter products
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
   - `STORE_NAME`, `STORE_EMAIL`, `STORE_PHONE`, `STORE_ADDRESS`: shown on the website
   - `ADMIN_KEY`: a long secret password for the admin page
5. Railway deploys again by itself. On its first start the server **creates all tables and the starter products automatically**.
6. Open **Settings → Networking → Generate Domain**. Your store is now live at that link.
7. Optional: add your own domain (like `ogstore.in`) in the same Networking section.

Other hosts work too: **Render** (web service) with a MySQL host such as **Aiven**. Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `DB_SSL=true` if the host asks for SSL.

---

## 3. Everyday tasks

| I want to… | Do this |
|---|---|
| Add or change products, prices, stock and photos | Open `/admin` and pick **Products** |
| Change the store name or contact details | Set `STORE_NAME`, `STORE_EMAIL`, `STORE_PHONE` and `STORE_ADDRESS`, then restart |
| Hide a product | Edit it and untick **Visible in the store** |
| Start again from zero | `npm run db:reset` (**this deletes everything, including orders**) |
| See orders | Open `/admin` and enter your `ADMIN_KEY` |
| Confirm / ship / deliver an order | Change its status on the admin page. Cancelled and returned orders put the stock back |
| Change shipping fee | Set `FREE_SHIPPING_FROM` and `SHIPPING_FEE` in `.env`, then restart. The website picks them up |

---

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | Checks the server and database |
| GET | `/api/products` | All products with sizes and stock |
| GET | `/api/config` | Shipping fee and free shipping limit |
| POST | `/api/track` | Order status, from order number and mobile number |
| POST | `/api/orders` | Places an order (max 10 per 15 minutes per connection) |
| GET | `/api/admin/orders` | Latest 200 orders (needs `x-admin-key` header) |
| PATCH | `/api/admin/orders/:id` | Changes an order's status (needs `x-admin-key`) |
| GET, POST | `/api/admin/products` | Lists or adds products (needs `x-admin-key`) |
| PATCH | `/api/admin/products/:id` | Changes a product and its stock (needs `x-admin-key`) |
| POST | `/api/admin/products/:id/photos` | Adds a JPEG photo (needs `x-admin-key`) |
| DELETE | `/api/admin/products/:id/photos` | Deletes a photo (needs `x-admin-key`) |

---

## Before a real public launch

- **Online payments**: add Razorpay (the `payments` table is ready for it).
- **Product photos**: the starter photos are samples and are marked **sample photo** in the admin page. Replace them with photos of the clothes you really sell.
- **Policies**: read `policies.html` and change anything that is not true for your store.
- **Customer login and order history**: the `users` table is ready when you want it.
- **GST invoices**: needed once you start selling for real.
