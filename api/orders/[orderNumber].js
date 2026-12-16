"use strict";

const { getReadySql } = require("../../lib/postgres");
const { handleError, requireMethod, sendJson, setSecurityHeaders } = require("../../lib/vercel-api");

module.exports = async function getOrder(request, response) {
  setSecurityHeaders(response);
  if (!requireMethod(request, response, "GET")) return;

  try {
    const orderNumber = request.query.orderNumber;
    if (typeof orderNumber !== "string" || !/^BP-[A-Z0-9-]+$/.test(orderNumber)) {
      sendJson(response, 404, { error: "Order not found." });
      return;
    }

    const sql = await getReadySql();
    const orders = await sql`
      SELECT order_number, subtotal, status, created_at
      FROM orders
      WHERE order_number = ${orderNumber}
      LIMIT 1
    `;
    if (orders.length === 0) {
      sendJson(response, 404, { error: "Order not found." });
      return;
    }

    const storedItems = await sql`
      SELECT product_name, quantity, line_total
      FROM order_items
      WHERE order_number = ${orderNumber}
      ORDER BY id
    `;
    const order = orders[0];
    sendJson(response, 200, {
      orderNumber: order.order_number,
      subtotal: order.subtotal,
      paymentMethod: "Cash on delivery",
      status: order.status,
      createdAt: order.created_at,
      items: storedItems.map((item) => ({
        name: item.product_name,
        quantity: item.quantity,
        lineTotal: item.line_total
      }))
    });
  } catch (error) {
    handleError(response, error);
  }
};
