CREATE DATABASE IF NOT EXISTS beginner_ecommerce;
USE beginner_ecommerce;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  price DECIMAL(10, 2) NOT NULL,
  image_url VARCHAR(1000),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  customer_name VARCHAR(100) NOT NULL,
  shipping_address TEXT NOT NULL,
  total DECIMAL(10, 2) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  product_id INT NULL,
  product_name VARCHAR(150) NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(10, 2) NOT NULL,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

INSERT INTO products (name, description, price, image_url)
SELECT 'Everyday Backpack', 'A durable, roomy backpack for work and weekend trips.', 54.99, 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85'
WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = 'Everyday Backpack');

INSERT INTO products (name, description, price, image_url)
SELECT 'Classic Sneakers', 'Comfortable everyday sneakers with a clean, timeless look.', 69.00, 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85'
WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = 'Classic Sneakers');

INSERT INTO products (name, description, price, image_url)
SELECT 'Ceramic Coffee Set', 'A simple ceramic mug set to make your morning a little better.', 28.50, 'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=85'
WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = 'Ceramic Coffee Set');

INSERT INTO products (name, description, price, image_url)
SELECT 'Wireless Headphones', 'Lightweight headphones for focused listening on the go.', 89.95, 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=85'
WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = 'Wireless Headphones');