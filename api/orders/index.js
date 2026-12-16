"use strict";

const { randomBytes } = require("node:crypto");
const { validateOrder } = require("../../lib/orders");
const { getReadySql } = require("../../lib/postgres");
const {
  handleError,
  readJsonBody,
  requireMethod,
  sendJson,
  setSecurityHeaders
} = require("../../lib/vercel-api");

module.exports = async function createOrder(request, response) {
  setSecurityHeaders(response);
  if (!requireMethod(request, response, "POST")) return;

  try {
    const order = validateOrder(readJsonBody(request));
    const orderNumber = `BP-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
    const createdAt = new Date().toISOString();
    const sql = await getReadySql();

    await sql.transaction([
      sql`
        INSERT INTO orders (
          order_number, customer_name, phone, delivery_address, latitude,
          longitude, payment_method, subtotal, created_at
        ) VALUES (
          ${orderNumber}, ${order.customerName}, ${order.phone}, ${order.address},
          ${order.latitude}, ${order.longitude}, 'cod', ${order.subtotal}, ${createdAt}
        )
      `,
      ...order.items.map((item) => sql`
        INSERT INTO order_items (
          order_number, product_id, product_name, unit_price, quantity, line_total
        ) VALUES (
          ${orderNumber}, ${item.id}, ${item.name}, ${item.unitPrice}, ${item.quantity}, ${item.lineTotal}
        )
      `)
    ]);

    sendJson(response, 201, {
      orderNumber,
      subtotal: order.subtotal,
      paymentMethod: "Cash on delivery",
      status: "received",
      createdAt
    });
  } catch (error) {
    handleError(response, error);
  }
};
