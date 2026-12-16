"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const products = require("./catalog");
const { HttpError, validateOrder } = require("./lib/orders");

const ROOT = __dirname;
const STATIC_ROOT = path.join(ROOT, "public");
const DEFAULT_DATABASE = path.join(
  process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(ROOT, "data"),
  "orders.sqlite"
);
const MAX_REQUEST_BYTES = 16 * 1024;
const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/script.js", ["script.js", "text/javascript; charset=utf-8"]],
  ["/ad.PNG", ["ad.PNG", "image/png"]],
  ["/asasd.PNG", ["asasd.PNG", "image/png"]],
  ["/bhaya-logo.png", ["bhaya-logo.png", "image/png"]],
  ["/Capture.PNG", ["Capture.PNG", "image/png"]],
  ["/Capture1.PNG", ["Capture1.PNG", "image/png"]],
  ["/hero-beef.png", ["hero-beef.png", "image/png"]],
  ["/hero-biryani.png", ["hero-biryani.png", "image/png"]],
  ["/kheer.PNG", ["kheer.PNG", "image/png"]],
  ["/raita.PNG", ["raita.PNG", "image/png"]],
  ["/sada biryani.PNG", ["sada biryani.PNG", "image/png"]],
  ["/salad.PNG", ["salad.PNG", "image/png"]]
]);

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(data));
}

function readJsonBody(request) {
  const contentLength = Number(request.headers["content-length"]);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    throw new HttpError(413, "The order details are too large.");
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    let tooLarge = false;

    request.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_REQUEST_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });

    request.on("end", () => {
      if (tooLarge) {
        reject(new HttpError(413, "The order details are too large."));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new HttpError(400, "Please submit valid order details."));
      }
    });

    request.on("error", reject);
  });
}

function createApplication(options = {}) {
  const databasePath = options.databasePath || DEFAULT_DATABASE;
  if (process.env.REQUIRE_DATABASE_URL === "true" && !process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set for this deployment.");
  }

  const postgresHandlers = options.postgresHandlers || (
    process.env.DATABASE_URL
      ? {
          createOrder: require("./api/orders"),
          getOrder: require("./api/orders/[orderNumber]")
        }
      : null
  );
  let database;

  if (!postgresHandlers) {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    database = new DatabaseSync(databasePath);
    database.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS orders (
        order_number TEXT PRIMARY KEY,
        customer_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        delivery_address TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        payment_method TEXT NOT NULL CHECK (payment_method = 'cod'),
        subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
        status TEXT NOT NULL DEFAULT 'received',
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY,
        order_number TEXT NOT NULL REFERENCES orders(order_number) ON DELETE CASCADE,
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
        quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
        line_total INTEGER NOT NULL CHECK (line_total >= 0)
      );
    `);
  }

  const server = http.createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("X-Frame-Options", "DENY");

    try {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname === "/api/health" && request.method === "GET") {
        sendJson(response, 200, { status: "ok" });
        return;
      }
      if (url.pathname === "/api/products" && request.method === "GET") {
        sendJson(response, 200, products);
        return;
      }
      if (url.pathname === "/api/orders" && request.method === "POST") {
        const body = await readJsonBody(request);
        if (postgresHandlers) {
          await postgresHandlers.createOrder({
            method: request.method,
            body,
            headers: request.headers
          }, response);
          return;
        }

        const order = validateOrder(body);
        const orderNumber = `BP-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
        const createdAt = new Date().toISOString();

        database.exec("BEGIN IMMEDIATE");
        try {
          database.prepare(`
            INSERT INTO orders (
              order_number, customer_name, phone, delivery_address, latitude,
              longitude, payment_method, subtotal, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'cod', ?, ?)
          `).run(
            orderNumber,
            order.customerName,
            order.phone,
            order.address,
            order.latitude,
            order.longitude,
            order.subtotal,
            createdAt
          );
          const insertItem = database.prepare(`
            INSERT INTO order_items (
              order_number, product_id, product_name, unit_price, quantity, line_total
            ) VALUES (?, ?, ?, ?, ?, ?)
          `);
          for (const item of order.items) {
            insertItem.run(orderNumber, item.id, item.name, item.unitPrice, item.quantity, item.lineTotal);
          }
          database.exec("COMMIT");
        } catch (error) {
          database.exec("ROLLBACK");
          throw error;
        }

        sendJson(response, 201, {
          orderNumber,
          subtotal: order.subtotal,
          paymentMethod: "Cash on delivery",
          status: "received",
          createdAt
        });
        return;
      }

      const orderMatch = url.pathname.match(/^\/api\/orders\/(BP-[A-Z0-9-]+)$/);
      if (orderMatch && request.method === "GET") {
        if (postgresHandlers) {
          await postgresHandlers.getOrder({
            method: request.method,
            query: { orderNumber: orderMatch[1] },
            headers: request.headers
          }, response);
          return;
        }

        const order = database.prepare(`
          SELECT order_number, subtotal, payment_method, status, created_at
          FROM orders WHERE order_number = ?
        `).get(orderMatch[1]);
        if (!order) throw new HttpError(404, "Order not found.");
        const items = database.prepare(`
          SELECT product_name AS name, quantity, line_total AS lineTotal
          FROM order_items WHERE order_number = ?
        `).all(orderMatch[1]);
        sendJson(response, 200, {
          orderNumber: order.order_number,
          subtotal: order.subtotal,
          paymentMethod: "Cash on delivery",
          status: order.status,
          createdAt: order.created_at,
          items
        });
        return;
      }

      if (url.pathname.startsWith("/api/")) {
        throw new HttpError(404, "API endpoint not found.");
      }
      if (request.method !== "GET") {
        throw new HttpError(405, "Method not allowed.");
      }

      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        throw new HttpError(400, "Invalid URL.");
      }
      const staticFile = STATIC_FILES.get(pathname);
      if (!staticFile) throw new HttpError(404, "Page not found.");
      const [filename, contentType] = staticFile;
      const contents = await fs.promises.readFile(path.join(STATIC_ROOT, filename));
      response.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff"
      });
      response.end(contents);
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      const statusCode = error instanceof HttpError ? error.statusCode : 500;
      if (statusCode >= 500) console.error("Request failed:", error);
      sendJson(response, statusCode, {
        error: statusCode >= 500 ? "The server could not complete your request." : error.message
      });
    }
  });

  return {
    server,
    close() {
      if (database) database.close();
    }
  };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid TCP port between 1 and 65535.");
  }

  const application = createApplication();
  const host = process.env.HOST || "0.0.0.0";
  application.server.listen(port, host, () => {
    console.log(`Bhaya Pulao is ready at http://localhost:${port}`);
  });

  const shutdown = () => {
    application.server.close(() => {
      application.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

module.exports = { createApplication };
