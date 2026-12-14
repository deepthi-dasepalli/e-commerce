require('dotenv').config();

const express = require('express');
const path = require('path');
const crypto = require('crypto');
const amqp = require('amqplib');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2/promise');
const { createClient } = require('redis');

const app = express();
const port = Number(process.env.PORT) || 3000;
const jwtSecret = process.env.JWT_SECRET || (
  process.env.NODE_ENV === 'production' ? '' : crypto.randomBytes(32).toString('hex')
);

if (!jwtSecret) {
  throw new Error('JWT_SECRET is required in production. Set it in your .env file.');
}

if (!process.env.JWT_SECRET) {
  console.warn('JWT_SECRET is not set. Using a temporary local secret; set one in .env before deployment.');
}

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'beginner_ecommerce',
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
  waitForConnections: true,
  connectionLimit: 10
});

const redisClient = createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379/0'
});
const productsCacheKey = 'products:list';

redisClient.on('error', (error) => {
  console.error('Redis connection error:', error.message);
});
redisClient.connect().catch((error) => {
  console.error('Redis is unavailable; product caching is disabled:', error.message);
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

async function getCachedProducts() {
  if (!redisClient.isReady) return null;

  try {
    const cachedProducts = await redisClient.get(productsCacheKey);
    return cachedProducts ? JSON.parse(cachedProducts) : null;
  } catch (error) {
    console.error('Could not read the product cache:', error.message);
    return null;
  }
}

async function cacheProducts(products) {
  if (!redisClient.isReady) return;

  try {
    await redisClient.setEx(productsCacheKey, 60, JSON.stringify(products));
  } catch (error) {
    console.error('Could not update the product cache:', error.message);
  }
}

async function clearProductCache() {
  if (!redisClient.isReady) return;

  try {
    await redisClient.del(productsCacheKey);
  } catch (error) {
    console.error('Could not clear the product cache:', error.message);
  }
}

async function publishOrderCreated(order) {
  let connection;
  let channel;

  try {
    connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
    channel = await connection.createConfirmChannel();
    await channel.assertQueue('orders.created', { durable: true });
    channel.sendToQueue('orders.created', Buffer.from(JSON.stringify(order)), {
      contentType: 'application/json',
      persistent: true
    });
    await channel.waitForConfirms();
  } finally {
    if (channel) await channel.close();
    if (connection) await connection.close();
  }
}

function createToken(user) {
  return jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, jwtSecret, {
    expiresIn: '7d'
  });
}

function requireAuth(req, res, next) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';

  if (!token) {
    return res.status(401).json({ message: 'Please log in to continue.' });
  }

  try {
    req.user = jwt.verify(token, jwtSecret);
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Your session has expired. Please log in again.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Administrator access is required.' });
  }
  return next();
}

app.get('/api/products', async (req, res, next) => {
  try {
    const cachedProducts = await getCachedProducts();
    if (cachedProducts) {
      return res.json(cachedProducts);
    }

    const [products] = await pool.query(
      'SELECT id, name, description, price, image_url AS imageUrl FROM products ORDER BY created_at DESC'
    );
    await cacheProducts(products);
    res.json(products);
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/register', async (req, res, next) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password || String(password).length < 8) {
    return res.status(400).json({ message: 'Enter your name, a valid email, and a password of at least 8 characters.' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
      [String(name).trim(), String(email).trim().toLowerCase(), passwordHash]
    );
    const user = { id: result.insertId, name: String(name).trim(), email: String(email).trim().toLowerCase(), role: 'customer' };
    res.status(201).json({ token: createToken(user), user });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'An account with that email already exists.' });
    }
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Enter your email and password.' });
  }

  try {
    const [users] = await pool.execute(
      'SELECT id, name, email, password_hash AS passwordHash, role FROM users WHERE email = ?',
      [String(email).trim().toLowerCase()]
    );
    const user = users[0];
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Email or password is incorrect.' });
    }
    const publicUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    res.json({ token: createToken(publicUser), user: publicUser });
  } catch (error) {
    next(error);
  }
});

app.post('/api/products', requireAuth, requireAdmin, async (req, res, next) => {
  const { name, description, price, imageUrl } = req.body;
  if (!name || !Number.isFinite(Number(price)) || Number(price) < 0) {
    return res.status(400).json({ message: 'A product name and a valid non-negative price are required.' });
  }

  try {
    const [result] = await pool.execute(
      'INSERT INTO products (name, description, price, image_url) VALUES (?, ?, ?, ?)',
      [String(name).trim(), description || '', Number(price), imageUrl || '']
    );
    await clearProductCache();
    res.status(201).json({ id: result.insertId, name: String(name).trim(), description: description || '', price: Number(price), imageUrl: imageUrl || '' });
  } catch (error) {
    next(error);
  }
});

app.put('/api/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
  const { name, description, price, imageUrl } = req.body;
  if (!name || !Number.isFinite(Number(price)) || Number(price) < 0) {
    return res.status(400).json({ message: 'A product name and a valid non-negative price are required.' });
  }

  try {
    const [result] = await pool.execute(
      'UPDATE products SET name = ?, description = ?, price = ?, image_url = ? WHERE id = ?',
      [String(name).trim(), description || '', Number(price), imageUrl || '', req.params.id]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Product not found.' });
    }
    await clearProductCache();
    res.json({ message: 'Product updated.' });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const [result] = await pool.execute('DELETE FROM products WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Product not found.' });
    }
    await clearProductCache();
    res.json({ message: 'Product deleted.' });
  } catch (error) {
    next(error);
  }
});

app.post('/api/orders', requireAuth, async (req, res, next) => {
  const { items, customerName, shippingAddress } = req.body;
  if (!Array.isArray(items) || items.length === 0 || !customerName || !shippingAddress) {
    return res.status(400).json({ message: 'Add products and enter your name and shipping address.' });
  }
  if (items.some((item) => !Number.isInteger(Number(item.productId)) || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1 || Number(item.quantity) > 99)) {
    return res.status(400).json({ message: 'Each cart item must have a valid product and a quantity from 1 to 99.' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const quantities = new Map();
    for (const item of items) {
      const id = Number(item.productId);
      quantities.set(id, (quantities.get(id) || 0) + Number(item.quantity));
    }
    const productIds = [...quantities.keys()];
    const placeholders = productIds.map(() => '?').join(', ');
    const [products] = await connection.query(
      `SELECT id, name, price FROM products WHERE id IN (${placeholders}) FOR UPDATE`,
      productIds
    );
    if (products.length !== productIds.length) {
      await connection.rollback();
      return res.status(400).json({ message: 'One or more products are no longer available. Please refresh your cart.' });
    }

    const productById = new Map(products.map((product) => [product.id, product]));
    const total = products.reduce(
      (sum, product) => sum + Number(product.price) * quantities.get(product.id),
      0
    );
    const [orderResult] = await connection.execute(
      'INSERT INTO orders (user_id, customer_name, shipping_address, total) VALUES (?, ?, ?, ?)',
      [req.user.id, String(customerName).trim(), String(shippingAddress).trim(), total.toFixed(2)]
    );

    for (const [productId, quantity] of quantities) {
      const product = productById.get(productId);
      await connection.execute(
        'INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price) VALUES (?, ?, ?, ?, ?)',
        [orderResult.insertId, product.id, product.name, quantity, product.price]
      );
    }

    await connection.commit();
    let eventQueued = true;
    try {
      await publishOrderCreated({
        orderId: orderResult.insertId,
        userId: req.user.id,
        customerName: String(customerName).trim(),
        total: total.toFixed(2)
      });
    } catch (error) {
      eventQueued = false;
      console.error(`Order #${orderResult.insertId} was saved, but its RabbitMQ event could not be published:`, error.message);
    }
    res.status(201).json({
      message: 'Order placed successfully.',
      orderId: orderResult.insertId,
      total: total.toFixed(2),
      eventQueued
    });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ message: 'API route not found.' });
});

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) {
    return next(error);
  }
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

app.listen(port, () => {
  console.log(`ShopEase is running at http://localhost:${port}`);
});
