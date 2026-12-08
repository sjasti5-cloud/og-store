-- =====================================================================
-- OG Store live database schema (based on v2, adapted for guest checkout)
-- MySQL 8.0.16+
-- Run with: npm run db:setup  (see README.md)
--
-- Main changes from v1 (search for "-- NEW" / "-- CHANGED"):
--  1. Variant uniqueness now works when size/colour is NULL
--  2. Only one default address / primary image / active cart per user/product
--  3. Soft delete for users and products (keeps order history safe)
--  4. Guest carts supported (session_token)
--  5. Snapshots added to orders/order_items (coupon code, product_id, landmark)
--  6. New tables: order_status_history, refunds, inventory_movements,
--     shipment_items (allows split shipments)
--  7. Coupon % discount capped at 100, extra indexes, FULLTEXT search
-- =====================================================================


-- ---------------------------------------------------------------------
-- USERS
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    email_verified_at DATETIME(3) NULL,
    phone_verified_at DATETIME(3) NULL,                -- NEW (OTP login is common in India)
    last_login_at DATETIME(3) NULL,                    -- NEW
    deleted_at DATETIME(3) NULL,                       -- NEW: soft delete, orders stay intact
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_phone (phone)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- CUSTOMER ADDRESSES
-- ---------------------------------------------------------------------
CREATE TABLE user_addresses (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    recipient_name VARCHAR(120) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    address_line1 VARCHAR(255) NOT NULL,
    address_line2 VARCHAR(255) NULL,
    landmark VARCHAR(150) NULL,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    postal_code VARCHAR(12) NOT NULL,
    country_code CHAR(2) NOT NULL DEFAULT 'IN',
    address_type ENUM('home', 'work', 'other') NOT NULL DEFAULT 'home',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    -- NEW: helper column so a user can have only ONE default address
    default_owner BIGINT UNSIGNED AS (CASE WHEN is_default THEN user_id END) VIRTUAL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_user_addresses_user (user_id),
    UNIQUE KEY uq_user_one_default_address (default_owner),
    CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- CATEGORIES (nested)
-- ---------------------------------------------------------------------
CREATE TABLE categories (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    parent_id BIGINT UNSIGNED NULL,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(120) NOT NULL,
    description TEXT NULL,
    image_url VARCHAR(500) NULL,                       -- CHANGED: TEXT -> VARCHAR
    display_order SMALLINT NOT NULL DEFAULT 0,         -- NEW: control menu order
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_categories_slug (slug),
    KEY idx_categories_parent (parent_id),
    CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- BRANDS
-- ---------------------------------------------------------------------
CREATE TABLE brands (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(140) NOT NULL,
    description TEXT NULL,
    logo_url VARCHAR(500) NULL,                        -- CHANGED: TEXT -> VARCHAR
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_brands_name (name),
    UNIQUE KEY uq_brands_slug (slug)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- PRODUCTS (shared info; price & stock live on variants)
-- ---------------------------------------------------------------------
CREATE TABLE products (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    category_id BIGINT UNSIGNED NOT NULL,
    brand_id BIGINT UNSIGNED NULL,
    name VARCHAR(180) NOT NULL,
    slug VARCHAR(200) NOT NULL,
    description TEXT NULL,
    material VARCHAR(120) NULL,
    care_instructions TEXT NULL,
    gender ENUM('men', 'women', 'unisex', 'kids') NULL,
    hsn_code VARCHAR(10) NULL,                         -- NEW: needed for GST invoices
    tax_rate DECIMAL(5,2) NOT NULL DEFAULT 0,          -- NEW: GST % for this product
    status ENUM('draft', 'active', 'archived') NOT NULL DEFAULT 'draft',
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    display JSON NULL,                                 -- LIVE: colour/print options used to draw the product picture
    deleted_at DATETIME(3) NULL,                       -- NEW: soft delete (archive, don't DELETE)
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_products_slug (slug),
    KEY idx_products_category_status (category_id, status),   -- CHANGED: combined index for listing pages
    KEY idx_products_brand (brand_id),
    KEY idx_products_status_featured (status, is_featured),
    FULLTEXT KEY ft_products_search (name, description),       -- NEW: product search
    CONSTRAINT chk_products_tax CHECK (tax_rate >= 0 AND tax_rate <= 100),
    CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
    CONSTRAINT fk_products_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- SIZES / COLOURS
-- ---------------------------------------------------------------------
CREATE TABLE sizes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(20) NOT NULL,
    display_order SMALLINT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sizes_name (name)
) ENGINE=InnoDB;

CREATE TABLE colors (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(40) NOT NULL,
    hex_code CHAR(7) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (id),
    UNIQUE KEY uq_colors_name (name),
    CONSTRAINT chk_colors_hex CHECK (hex_code IS NULL OR hex_code REGEXP '^#[0-9A-Fa-f]{6}$')
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- PRODUCT VARIANTS (one SKU per product + size + colour)
-- ---------------------------------------------------------------------
CREATE TABLE product_variants (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    product_id BIGINT UNSIGNED NOT NULL,
    size_id BIGINT UNSIGNED NULL,
    color_id BIGINT UNSIGNED NULL,
    -- NEW: MySQL lets many NULLs pass a UNIQUE key, so v1 allowed duplicate
    -- variants when size or colour was empty. These columns fix that.
    size_key BIGINT UNSIGNED AS (COALESCE(size_id, 0)) VIRTUAL,
    color_key BIGINT UNSIGNED AS (COALESCE(color_id, 0)) VIRTUAL,
    sku VARCHAR(80) NOT NULL,
    price DECIMAL(12,2) NOT NULL,
    compare_at_price DECIMAL(12,2) NULL,
    cost_price DECIMAL(12,2) NULL,                     -- NEW: for profit reports
    weight_grams INT UNSIGNED NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_variants_sku (sku),
    UNIQUE KEY uq_variant_combination (product_id, size_key, color_key),  -- CHANGED
    KEY idx_variants_size (size_id),
    KEY idx_variants_color (color_id),
    CONSTRAINT chk_variant_price CHECK (price >= 0),
    CONSTRAINT chk_variant_compare_price CHECK (compare_at_price IS NULL OR compare_at_price >= price),
    CONSTRAINT chk_variant_cost CHECK (cost_price IS NULL OR cost_price >= 0),
    -- CHANGED: RESTRICT instead of CASCADE. Archive products instead of deleting,
    -- so carts, stock and order links don't silently disappear.
    CONSTRAINT fk_variants_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT fk_variants_size FOREIGN KEY (size_id) REFERENCES sizes(id) ON DELETE RESTRICT,
    CONSTRAINT fk_variants_color FOREIGN KEY (color_id) REFERENCES colors(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- PRODUCT IMAGES (CHANGED: optional link to a colour, one primary per product)
-- ---------------------------------------------------------------------
CREATE TABLE product_images (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    product_id BIGINT UNSIGNED NOT NULL,
    color_id BIGINT UNSIGNED NULL,                     -- NEW: show red photos when "Red" is picked
    image_url VARCHAR(500) NOT NULL,
    alt_text VARCHAR(255) NULL,
    display_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    primary_owner BIGINT UNSIGNED AS (CASE WHEN is_primary THEN product_id END) VIRTUAL,  -- NEW
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_product_images_product (product_id, display_order),
    UNIQUE KEY uq_product_one_primary_image (primary_owner),
    CONSTRAINT fk_product_images_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    CONSTRAINT fk_product_images_color FOREIGN KEY (color_id) REFERENCES colors(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- INVENTORY  (available stock = quantity - reserved_quantity)
-- ---------------------------------------------------------------------
CREATE TABLE inventory (
    variant_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL DEFAULT 0,
    reserved_quantity INT UNSIGNED NOT NULL DEFAULT 0,
    low_stock_threshold INT UNSIGNED NOT NULL DEFAULT 5,   -- NEW: for "low stock" alerts
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (variant_id),
    CONSTRAINT chk_inventory_reserved CHECK (reserved_quantity <= quantity),
    CONSTRAINT fk_inventory_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- NEW: every stock change is logged, so you can see why stock went up or down
CREATE TABLE inventory_movements (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    variant_id BIGINT UNSIGNED NOT NULL,
    change_qty INT NOT NULL,                           -- +10 restock, -1 sale, etc.
    reason ENUM('restock', 'sale', 'return', 'cancel', 'adjustment', 'damaged') NOT NULL,
    order_id BIGINT UNSIGNED NULL,
    note VARCHAR(255) NULL,
    created_by BIGINT UNSIGNED NULL,                   -- admin user who made the change
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_inv_moves_variant (variant_id, created_at),
    KEY idx_inv_moves_order (order_id),
    CONSTRAINT chk_inv_moves_nonzero CHECK (change_qty <> 0),
    CONSTRAINT fk_inv_moves_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE CASCADE,
    CONSTRAINT fk_inv_moves_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    -- fk to orders is added at the end (orders table is created later)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- CARTS (CHANGED: guest carts + only one active cart per user)
-- ---------------------------------------------------------------------
CREATE TABLE carts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NULL,                      -- CHANGED: NULL = guest cart
    session_token CHAR(64) NULL,                       -- NEW: identifies guest cart
    status ENUM('active', 'converted', 'abandoned') NOT NULL DEFAULT 'active',
    active_owner BIGINT UNSIGNED AS (CASE WHEN status = 'active' THEN user_id END) VIRTUAL,  -- NEW
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_carts_user_status (user_id, status),
    UNIQUE KEY uq_carts_session (session_token),
    UNIQUE KEY uq_carts_one_active_per_user (active_owner),
    CONSTRAINT chk_carts_owner CHECK (user_id IS NOT NULL OR session_token IS NOT NULL),
    CONSTRAINT fk_carts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE cart_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    cart_id BIGINT UNSIGNED NOT NULL,
    variant_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    added_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_cart_variant (cart_id, variant_id),
    KEY idx_cart_items_variant (variant_id),
    CONSTRAINT chk_cart_item_quantity CHECK (quantity > 0 AND quantity <= 20),  -- CHANGED: sane max
    CONSTRAINT fk_cart_items_cart FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
    CONSTRAINT fk_cart_items_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- WISHLIST (CHANGED: simpler - one table, user + product)
-- ---------------------------------------------------------------------
CREATE TABLE wishlist_items (
    user_id BIGINT UNSIGNED NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    added_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (user_id, product_id),
    KEY idx_wishlist_product (product_id),
    CONSTRAINT fk_wishlist_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_wishlist_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- COUPONS
-- ---------------------------------------------------------------------
CREATE TABLE coupons (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(40) NOT NULL,
    description TEXT NULL,
    discount_type ENUM('percentage', 'fixed') NOT NULL,
    discount_value DECIMAL(12,2) NOT NULL,
    minimum_order_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    maximum_discount DECIMAL(12,2) NULL,
    usage_limit INT UNSIGNED NULL,
    per_user_limit INT UNSIGNED NULL,
    used_count INT UNSIGNED NOT NULL DEFAULT 0,        -- NEW: fast check against usage_limit
    starts_at DATETIME(3) NULL,
    expires_at DATETIME(3) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_coupons_code (code),
    CONSTRAINT chk_coupon_discount CHECK (discount_value > 0),
    CONSTRAINT chk_coupon_percentage CHECK (discount_type <> 'percentage' OR discount_value <= 100),  -- NEW
    CONSTRAINT chk_coupon_minimum CHECK (minimum_order_amount >= 0),
    CONSTRAINT chk_coupon_maximum CHECK (maximum_discount IS NULL OR maximum_discount > 0),
    CONSTRAINT chk_coupon_dates CHECK (expires_at IS NULL OR starts_at IS NULL OR expires_at > starts_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- ORDERS (address + totals are snapshots at checkout)
-- ---------------------------------------------------------------------
CREATE TABLE orders (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_number VARCHAR(32) NOT NULL,
    user_id BIGINT UNSIGNED NULL,                      -- LIVE: NULL = guest order (no login)
    coupon_id BIGINT UNSIGNED NULL,
    coupon_code VARCHAR(40) NULL,                      -- NEW: snapshot, survives coupon changes
    status ENUM('pending', 'confirmed', 'processing', 'shipped', 'delivered',
                'cancelled', 'returned', 'refunded') NOT NULL DEFAULT 'pending',
    payment_status ENUM('pending', 'paid', 'failed', 'partially_refunded', 'refunded') NOT NULL DEFAULT 'pending',
    payment_method ENUM('online', 'cod') NOT NULL DEFAULT 'online',   -- NEW: COD is common in India
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    subtotal DECIMAL(12,2) NOT NULL,
    discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    shipping_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    tax_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_amount DECIMAL(12,2) NOT NULL,
    shipping_name VARCHAR(120) NULL,
    shipping_phone VARCHAR(20) NULL,
    shipping_address_line1 VARCHAR(255) NULL,
    shipping_address_line2 VARCHAR(255) NULL,
    shipping_landmark VARCHAR(150) NULL,               -- NEW: was in addresses but not copied
    shipping_city VARCHAR(100) NULL,
    shipping_state VARCHAR(100) NULL,
    shipping_postal_code VARCHAR(12) NULL,
    shipping_country_code CHAR(2) NOT NULL DEFAULT 'IN',
    customer_notes TEXT NULL,
    cancelled_at DATETIME(3) NULL,                     -- NEW
    cancel_reason VARCHAR(255) NULL,                   -- NEW
    placed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_orders_order_number (order_number),
    KEY idx_orders_user_placed (user_id, placed_at),
    KEY idx_orders_status_placed (status, placed_at),  -- CHANGED: admin "orders by status" screen
    KEY idx_orders_coupon (coupon_id),
    CONSTRAINT chk_orders_amounts CHECK (
        subtotal >= 0 AND discount_amount >= 0 AND shipping_amount >= 0
        AND tax_amount >= 0 AND total_amount >= 0
    ),
    CONSTRAINT chk_orders_discount CHECK (discount_amount <= subtotal),   -- NEW
    CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_orders_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE RESTRICT  -- CHANGED
) ENGINE=InnoDB;

-- NEW: full timeline of an order (who changed what, and when)
CREATE TABLE order_status_history (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id BIGINT UNSIGNED NOT NULL,
    from_status VARCHAR(20) NULL,
    to_status VARCHAR(20) NOT NULL,
    note VARCHAR(255) NULL,
    changed_by BIGINT UNSIGNED NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_order_history_order (order_id, created_at),
    CONSTRAINT fk_order_history_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_order_history_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ORDER ITEMS: purchase-time snapshots
CREATE TABLE order_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id BIGINT UNSIGNED NOT NULL,
    variant_id BIGINT UNSIGNED NULL,
    product_id BIGINT UNSIGNED NULL,                   -- NEW: keeps product link for reviews/reports
    product_name VARCHAR(180) NOT NULL,
    sku VARCHAR(80) NOT NULL,
    size_name VARCHAR(20) NULL,
    color_name VARCHAR(40) NULL,
    image_url VARCHAR(500) NULL,                       -- NEW: thumbnail in "My Orders"
    unit_price DECIMAL(12,2) NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0,  -- NEW: coupon share for this line (needed for partial refunds)
    tax_rate DECIMAL(5,2) NOT NULL DEFAULT 0,          -- NEW: GST snapshot
    tax_amount DECIMAL(12,2) NOT NULL DEFAULT 0,       -- NEW
    line_total DECIMAL(12,2) NOT NULL,
    custom_options JSON NULL,                          -- LIVE: options chosen in the Customize studio
    PRIMARY KEY (id),
    KEY idx_order_items_order (order_id),
    KEY idx_order_items_product (product_id),
    KEY idx_order_items_variant (variant_id),
    CONSTRAINT chk_order_item_values CHECK (
        unit_price >= 0 AND quantity > 0 AND line_total >= 0
        AND discount_amount >= 0 AND tax_amount >= 0
    ),
    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT,
    CONSTRAINT fk_order_items_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL,
    CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- PAYMENTS (gateway references only - never store card numbers or CVV)
-- ---------------------------------------------------------------------
CREATE TABLE payments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id BIGINT UNSIGNED NOT NULL,
    provider VARCHAR(40) NOT NULL DEFAULT 'razorpay',
    provider_order_id VARCHAR(150) NULL,
    provider_payment_id VARCHAR(150) NULL,
    method VARCHAR(30) NULL,                           -- NEW: upi / card / netbanking / wallet
    amount DECIMAL(12,2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    status ENUM('created', 'authorized', 'captured', 'failed', 'refunded') NOT NULL DEFAULT 'created',
    failure_reason TEXT NULL,
    raw_response JSON NULL,                            -- NEW: gateway webhook data for debugging
    paid_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_payment_provider_payment (provider, provider_payment_id),   -- CHANGED: unique per provider
    KEY idx_payments_order (order_id),
    KEY idx_payments_provider_order (provider_order_id),                     -- NEW: webhook lookups
    CONSTRAINT chk_payment_amount CHECK (amount > 0),
    CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- NEW: refunds (v1 had "partially_refunded" status but nowhere to store the amount)
CREATE TABLE refunds (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id BIGINT UNSIGNED NOT NULL,
    payment_id BIGINT UNSIGNED NULL,                   -- NULL for COD refunds (bank transfer)
    provider_refund_id VARCHAR(150) NULL,
    amount DECIMAL(12,2) NOT NULL,
    reason VARCHAR(255) NULL,
    status ENUM('pending', 'processed', 'failed') NOT NULL DEFAULT 'pending',
    processed_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_refunds_order (order_id),
    UNIQUE KEY uq_refunds_provider (provider_refund_id),
    CONSTRAINT chk_refund_amount CHECK (amount > 0),
    CONSTRAINT fk_refunds_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT,
    CONSTRAINT fk_refunds_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- SHIPMENTS (CHANGED: an order can now have more than one shipment)
-- ---------------------------------------------------------------------
CREATE TABLE shipments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id BIGINT UNSIGNED NOT NULL,
    carrier VARCHAR(100) NULL,
    tracking_number VARCHAR(120) NULL,
    tracking_url VARCHAR(500) NULL,
    status ENUM('pending', 'packed', 'shipped', 'in_transit', 'out_for_delivery',
                'delivered', 'exception', 'returned') NOT NULL DEFAULT 'pending',   -- CHANGED: more states
    shipped_at DATETIME(3) NULL,
    delivered_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_shipments_order (order_id),                -- CHANGED: was UNIQUE
    KEY idx_shipments_tracking (tracking_number),
    CONSTRAINT fk_shipments_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- NEW: which items (and how many) went in each shipment
CREATE TABLE shipment_items (
    shipment_id BIGINT UNSIGNED NOT NULL,
    order_item_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    PRIMARY KEY (shipment_id, order_item_id),
    KEY idx_shipment_items_order_item (order_item_id),
    CONSTRAINT chk_shipment_item_qty CHECK (quantity > 0),
    CONSTRAINT fk_shipment_items_shipment FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
    CONSTRAINT fk_shipment_items_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- REVIEWS
-- ---------------------------------------------------------------------
CREATE TABLE reviews (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    order_item_id BIGINT UNSIGNED NULL,
    rating TINYINT UNSIGNED NOT NULL,
    title VARCHAR(150) NULL,
    comment TEXT NULL,
    is_verified_purchase BOOLEAN NOT NULL DEFAULT FALSE,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_review_user_product (user_id, product_id),
    KEY idx_reviews_product_published (product_id, is_published, created_at),  -- CHANGED
    CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_reviews_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    CONSTRAINT fk_reviews_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- COUPON USAGE
-- ---------------------------------------------------------------------
CREATE TABLE coupon_usage (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    coupon_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    order_id BIGINT UNSIGNED NOT NULL,
    discount_amount DECIMAL(12,2) NOT NULL,
    used_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_coupon_usage_order (order_id),
    KEY idx_coupon_usage_user_coupon (user_id, coupon_id),
    KEY idx_coupon_usage_coupon (coupon_id),
    CONSTRAINT chk_coupon_usage_discount CHECK (discount_amount >= 0),
    CONSTRAINT fk_coupon_usage_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE RESTRICT,
    CONSTRAINT fk_coupon_usage_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_coupon_usage_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- Foreign key that had to wait until orders existed
ALTER TABLE inventory_movements
    ADD CONSTRAINT fk_inv_moves_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- STARTER DATA
-- ---------------------------------------------------------------------
INSERT IGNORE INTO sizes (name, display_order) VALUES
('XS', 1), ('S', 2), ('M', 3), ('L', 4), ('XL', 5), ('XXL', 6), ('Free Size', 7);

INSERT IGNORE INTO colors (name, hex_code) VALUES
('Black', '#000000'), ('White', '#FFFFFF'), ('Grey', '#808080'),
('Navy', '#000080'), ('Red', '#FF0000'), ('Beige', '#F5F5DC'),
('Olive', '#808000'), ('Blue', '#0000FF');


-- Check after running:
-- SHOW TABLES;
