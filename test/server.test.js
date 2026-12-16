"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { DatabaseSync } = require("node:sqlite");
const { createApplication } = require("../server");

test("catalog and cash-on-delivery orders work through the API", async (t) => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "bhaya-pulao-"));
  const databasePath = path.join(temporaryDirectory, "orders.sqlite");
  const application = createApplication({
    databasePath
  });
  await new Promise((resolve) => application.server.listen(0, "127.0.0.1", resolve));
  const address = application.server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const postOrder = (body) => fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  t.after(async () => {
    await new Promise((resolve, reject) => {
      application.server.close((error) => error ? reject(error) : resolve());
    });
    application.close();
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  await t.test("serves the catalogue and creates a priced COD order", async () => {
    const catalogResponse = await fetch(`${baseUrl}/api/products`);
    const catalog = await catalogResponse.json();
    assert.equal(catalogResponse.status, 200);
    assert.equal(catalog.length, 8);

    const response = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: "Test Customer",
        phone: "03371234567",
        address: "House 12, Main Road, Lahore",
        location: { latitude: 31.5204, longitude: 74.3587 },
        paymentMethod: "cod",
        items: [{ id: "beef-pulao", quantity: 2, price: 1 }]
      })
    });
    const order = await response.json();

    assert.equal(response.status, 201);
    assert.match(order.orderNumber, /^BP-\d{6}-[A-F0-9]{8}$/);
    assert.equal(order.subtotal, 800);
    assert.equal(order.paymentMethod, "Cash on delivery");

    const savedDatabase = new DatabaseSync(databasePath);
    const savedOrder = savedDatabase.prepare(
      "SELECT subtotal, payment_method, latitude, longitude FROM orders WHERE order_number = ?"
    ).get(order.orderNumber);
    assert.equal(savedOrder.subtotal, 800);
    assert.equal(savedOrder.payment_method, "cod");
    assert.equal(savedOrder.latitude, 31.5204);
    assert.equal(savedOrder.longitude, 74.3587);
    savedDatabase.close();

    const trackingResponse = await fetch(`${baseUrl}/api/orders/${order.orderNumber}`);
    const trackedOrder = await trackingResponse.json();
    assert.equal(trackingResponse.status, 200);
    assert.equal(trackedOrder.items[0].lineTotal, 800);
    assert.equal(trackedOrder.status, "received");
    assert.equal("phone" in trackedOrder, false);
  });

  await t.test("rejects non-COD payment and invalid map coordinates", async () => {
    const baseOrder = {
      customerName: "Test Customer",
      phone: "03371234567",
      address: "House 12, Main Road, Lahore",
      items: [{ id: "beef-pulao", quantity: 1 }]
    };
    const rejectedPayments = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...baseOrder, paymentMethod: "card" })
    });
    assert.equal(rejectedPayments.status, 400);
    assert.match((await rejectedPayments.json()).error, /Cash on delivery/i);

    const rejectedLocation = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...baseOrder,
        paymentMethod: "cod",
        location: { latitude: 200, longitude: 74 }
      })
    });
    assert.equal(rejectedLocation.status, 400);
    assert.match((await rejectedLocation.json()).error, /location is invalid/i);
  });

  await t.test("accepts a typed delivery address without GPS", async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: "Manual Address",
        phone: "03371234567",
        address: "Apartment 4, Garden Town, Lahore",
        paymentMethod: "cod",
        items: [{ id: "raita", quantity: 1 }]
      })
    });
    const order = await response.json();

    assert.equal(response.status, 201);
    assert.equal(order.subtotal, 50);
    const savedDatabase = new DatabaseSync(databasePath);
    const savedOrder = savedDatabase.prepare(
      "SELECT latitude, longitude FROM orders WHERE order_number = ?"
    ).get(order.orderNumber);
    assert.equal(savedOrder.latitude, null);
    assert.equal(savedOrder.longitude, null);
    savedDatabase.close();
  });

  await t.test("serves public assets without exposing backend source", async () => {
    const healthResponse = await fetch(`${baseUrl}/api/health`);
    const health = await healthResponse.json();
    assert.equal(healthResponse.status, 200);
    assert.equal(health.status, "ok");

    const homeResponse = await fetch(`${baseUrl}/`);
    assert.equal(homeResponse.status, 200);
    assert.match(homeResponse.headers.get("content-type"), /text\/html/);

    const imageResponse = await fetch(`${baseUrl}/asasd.PNG`);
    assert.equal(imageResponse.status, 200);
    assert.match(imageResponse.headers.get("content-type"), /image\/png/);

    const logoResponse = await fetch(`${baseUrl}/bhaya-logo.png`);
    assert.equal(logoResponse.status, 200);
    assert.match(logoResponse.headers.get("content-type"), /image\/png/);

    for (const banner of ["hero-beef.png", "hero-biryani.png"]) {
      const bannerResponse = await fetch(`${baseUrl}/${banner}`);
      assert.equal(bannerResponse.status, 200);
      assert.match(bannerResponse.headers.get("content-type"), /image\/png/);
    }

    const backendSourceResponse = await fetch(`${baseUrl}/server.js`);
    assert.equal(backendSourceResponse.status, 404);
  });

  await t.test("rejects malformed requests, unknown products, and invalid quantities", async () => {
    const malformedJson = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{"
    });
    assert.equal(malformedJson.status, 400);

    const validCustomer = {
      customerName: "Test Customer",
      phone: "03371234567",
      address: "House 12, Main Road, Lahore",
      paymentMethod: "cod"
    };
    const invalidCases = [
      { items: [{ id: "missing-dish", quantity: 1 }] },
      { items: [{ id: "beef-pulao", quantity: 21 }] },
      { phone: "not-a-phone", items: [{ id: "beef-pulao", quantity: 1 }] },
      { address: "short", items: [{ id: "beef-pulao", quantity: 1 }] }
    ];

    for (const invalidCase of invalidCases) {
      const response = await postOrder({ ...validCustomer, items: [], ...invalidCase });
      assert.equal(response.status, 400);
      assert.equal(typeof (await response.json()).error, "string");
    }

    const missingOrderResponse = await fetch(`${baseUrl}/api/orders/BP-000000-UNKNOWN0000`);
    assert.equal(missingOrderResponse.status, 404);
  });
});

test("uses the Postgres handlers without creating a local SQLite database", async (t) => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "bhaya-pulao-postgres-"));
  const databasePath = path.join(temporaryDirectory, "orders.sqlite");
  const calls = [];
  const application = createApplication({
    databasePath,
    postgresHandlers: {
      async createOrder(request, response) {
        calls.push({ type: "create", request });
        response.writeHead(201, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ orderNumber: "BP-261217-ABCDEF12" }));
      },
      async getOrder(request, response) {
        calls.push({ type: "get", request });
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ orderNumber: request.query.orderNumber }));
      }
    }
  });
  await new Promise((resolve) => application.server.listen(0, "127.0.0.1", resolve));
  const address = application.server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  t.after(async () => {
    await new Promise((resolve, reject) => {
      application.server.close((error) => error ? reject(error) : resolve());
    });
    application.close();
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  const createResponse = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customerName: "Render Test" })
  });
  assert.equal(createResponse.status, 201);
  assert.equal(calls[0].type, "create");
  assert.deepEqual(calls[0].request.body, { customerName: "Render Test" });

  const getResponse = await fetch(`${baseUrl}/api/orders/BP-261217-ABCDEF12`);
  assert.equal(getResponse.status, 200);
  assert.equal(calls[1].type, "get");
  assert.equal(calls[1].request.query.orderNumber, "BP-261217-ABCDEF12");
  assert.equal(fs.existsSync(databasePath), false);
});

test("requires DATABASE_URL when the deployment is configured for persistent storage", () => {
  const previousRequireDatabaseUrl = process.env.REQUIRE_DATABASE_URL;
  const previousDatabaseUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  process.env.REQUIRE_DATABASE_URL = "true";

  try {
    assert.throws(
      () => createApplication(),
      { message: "DATABASE_URL must be set for this deployment." }
    );
  } finally {
    if (previousRequireDatabaseUrl === undefined) {
      delete process.env.REQUIRE_DATABASE_URL;
    } else {
      process.env.REQUIRE_DATABASE_URL = previousRequireDatabaseUrl;
    }
    if (previousDatabaseUrl !== undefined) {
      process.env.DATABASE_URL = previousDatabaseUrl;
    }
  }
});
