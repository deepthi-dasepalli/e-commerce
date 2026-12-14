# ShopEase

A beginner-friendly full-stack shop built with HTML, CSS, browser JavaScript, Node.js, Express, and MySQL. Redis caches the product list, RabbitMQ handles order-created events, and Redash can query the shop database for analytics. No payment gateway is included.

## Project structure

```text
e-commerce/
├── database.sql        # Database, tables, and sample products
├── server.js           # Express API and MySQL queries
├── order-worker.js     # RabbitMQ order event worker
├── Dockerfile          # App container
├── docker-compose.yml  # App, MySQL, Redis, RabbitMQ, and Redash
├── package.json        # Node.js dependencies and commands
├── .env.example        # Example local configuration
├── .gitignore          # Keeps local secrets and packages out of Git
├── .gitattributes      # Keeps MySQL startup script line endings compatible
└── public/
    ├── index.html      # Store pages
    ├── styles.css      # Responsive styling
    └── app.js          # Browser UI and API requests
```

## Requirements

- Node.js 18 or newer
- MySQL 8 or a compatible MySQL server
- Docker Desktop with Docker Compose (recommended for the full Redis, RabbitMQ, and Redash setup)
- About 4 GB of memory available to Docker Desktop for the full Redash stack

## Run the full stack with Docker Desktop (recommended)

1. Install and start Docker Desktop.

2. In PowerShell, go to the project folder and create the local environment file:

   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   notepad .env
   ```

   The compose setup creates its own MySQL container; it does not use your separately installed MySQL server. If `.env` already exists, keep your current MySQL settings; Compose uses separate `MYSQL_*` settings for its container. The Compose defaults are for local learning only. For a real deployment, replace the example passwords and secrets with long, unique values. Keep `REDASH_MYSQL_PASSWORD` limited to letters, numbers, underscores, and hyphens.

3. Start the supporting databases and message services:

   ```powershell
   docker compose up -d mysql redis rabbitmq redash-postgres
   ```

   On first startup, MySQL initializes the database and sample products from `database.sql`.

4. Create Redash's internal tables, then build and start the complete app:

   ```powershell
   docker compose run --rm redash-server create_db
   docker compose up --build
   ```

5. Open the services:

   - Shop: [http://localhost:3000](http://localhost:3000)
   - Redash: [http://localhost:5000](http://localhost:5000) (create the first Redash admin account)
   - RabbitMQ management: [http://localhost:15672](http://localhost:15672), user `RABBITMQ_USER` and password `RABBITMQ_PASSWORD` from `.env` (defaults: `shopease` / `shopease_local_rabbit_password`)

   The MySQL container is available to MySQL Workbench at `127.0.0.1:3307`. Redis is internal to the Compose network.

5. To connect Redash to the shop data, create a **MySQL** data source in Redash with host `mysql`, port `3306`, database `beginner_ecommerce`, username `redash_reader`, and the `REDASH_MYSQL_PASSWORD` value from `.env`. The reader account is read-only.

Stop the containers with `Ctrl+C`, or run `docker compose down` in another terminal. Database data is kept in Docker volumes. To remove the database and analytics data too, run `docker compose down -v` (this permanently deletes those volumes).

## Run the app without Docker

Install MySQL and run `database.sql` in MySQL Workbench, then set `DB_HOST`, `DB_USER`, and `DB_PASSWORD` in `.env` to match your local MySQL server. Install Node dependencies and start the web app:

```powershell
npm install
npm start
```

Redis and RabbitMQ features require those services to be running locally. Set `REDIS_URL` and `RABBITMQ_URL` in `.env` if they are not using the default local addresses. Start the order consumer in a second terminal with `npm run worker`. Without Redis the product API falls back to MySQL; if RabbitMQ is unavailable, orders are still saved and the page reports that background processing could not be queued.

The Docker Compose app enables MySQL public-key retrieval only for the local Docker-network connection, which the MySQL 8.4 container's default authentication requires. Do not enable this option for a remote MySQL server; use TLS and normal certificate validation there.

For development with automatic server restarts, run `npm run dev` (Node.js 18.11 or newer).

## Create an administrator

Register a normal account in the app first. Then promote it in MySQL, using the email address from registration:

```sql
USE beginner_ecommerce;
UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
```

Log out and back in so the new administrator role is included in your login token. The **Manage products** view is then available from the account page. Do not expose administrator access to untrusted users.

## What is stored where?

- MySQL stores account records (passwords are hashed), products, orders, and order-item snapshots.
- The browser stores the shopping bag and login token in local storage. The server independently calculates order totals from current database prices.
- Redis caches the product list for 60 seconds; product changes invalidate the cache.
- RabbitMQ receives durable `orders.created` events. The worker currently logs each order event so it can be extended with email or fulfillment work.
- Redash uses its own PostgreSQL database for dashboards and reads shop data through a separate read-only MySQL account.
- Product pictures use image URLs. Seed images need an internet connection.

## API overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/products` | List products |
| `POST` | `/api/auth/register` | Create a customer account |
| `POST` | `/api/auth/login` | Log in |
| `POST` | `/api/orders` | Place an order (login required) |
| `POST` | `/api/products` | Add a product (admin only) |
| `PUT` | `/api/products/:id` | Update a product (admin only) |
| `DELETE` | `/api/products/:id` | Delete a product (admin only) |

If the page opens but products do not load, check that MySQL is running, `database.sql` was imported, and the `DB_USER` and `DB_PASSWORD` values in `.env` match your MySQL login. The web page can open without a working database, but product, account, and order features need the database.
