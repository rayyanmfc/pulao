"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const health = require("../api/health");
const listProducts = require("../api/products");
const createOrder = require("../api/orders");
const getOrder = require("../api/orders/[orderNumber]");

function createRequest({ method = "GET", body, query = {}, headers = {} } = {}) {
  return { method, body, query, headers };
}

function createResponse() {
  const headers = {};
  return {
    headers,
    statusCode: null,
    body: null,
    setHeader(name, value) {
      headers[name] = value;
    },
    writeHead(statusCode, responseHeaders) {
      this.statusCode = statusCode;
      Object.assign(headers, responseHeaders);
    },
    end(body) {
      this.body = JSON.parse(body);
    }
  };
}

test("Vercel health and catalogue routes return their public data", () => {
  const healthResponse = createResponse();
  health(createRequest(), healthResponse);
  assert.equal(healthResponse.statusCode, 200);
  assert.deepEqual(healthResponse.body, { status: "ok" });

  const productsResponse = createResponse();
  listProducts(createRequest(), productsResponse);
  assert.equal(productsResponse.statusCode, 200);
  assert.equal(productsResponse.body.length, 8);

  const rejectedMethod = createResponse();
  listProducts(createRequest({ method: "POST" }), rejectedMethod);
  assert.equal(rejectedMethod.statusCode, 405);
  assert.equal(rejectedMethod.headers.Allow, "GET");
});

test("Vercel order routes validate requests before accessing the database", async () => {
  const invalidOrder = createResponse();
  await createOrder(createRequest({
    method: "POST",
    body: {
      customerName: "Test Customer",
      phone: "03371234567",
      address: "House 12, Main Road, Lahore",
      paymentMethod: "card",
      items: [{ id: "beef-pulao", quantity: 1 }]
    }
  }), invalidOrder);
  assert.equal(invalidOrder.statusCode, 400);
  assert.match(invalidOrder.body.error, /Cash on delivery/i);

  const malformedOrder = createResponse();
  await createOrder(createRequest({
    method: "POST",
    body: "{"
  }), malformedOrder);
  assert.equal(malformedOrder.statusCode, 400);
  assert.match(malformedOrder.body.error, /valid order details/i);

  const invalidOrderNumber = createResponse();
  await getOrder(createRequest({
    query: { orderNumber: "not-an-order" }
  }), invalidOrderNumber);
  assert.equal(invalidOrderNumber.statusCode, 404);
});
