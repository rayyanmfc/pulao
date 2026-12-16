"use strict";

const products = require("../catalog");

const MAX_QUANTITY_PER_PRODUCT = 20;
const MAX_TOTAL_ITEMS = 30;

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function validateOrder(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Please check your order details.");
  }

  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const phoneDigits = phone.replace(/\D/g, "");

  if (customerName.length < 2 || customerName.length > 80) {
    throw new HttpError(400, "Enter your name (2 to 80 characters).");
  }
  if (phone.length < 7 || phone.length > 20 || phoneDigits.length < 7 || phoneDigits.length > 15 || !/^[+\d\s().-]+$/.test(phone)) {
    throw new HttpError(400, "Enter a valid phone or WhatsApp number.");
  }
  if (address.length < 8 || address.length > 400) {
    throw new HttpError(400, "Enter your complete delivery address (8 to 400 characters).");
  }
  if (body.paymentMethod !== "cod") {
    throw new HttpError(400, "Cash on delivery is the only available payment method.");
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > MAX_TOTAL_ITEMS) {
    throw new HttpError(400, "Your cart is empty or contains too many items.");
  }

  const location = body.location;
  let latitude = null;
  let longitude = null;
  if (location !== null && location !== undefined) {
    if (
      typeof location !== "object" ||
      !Number.isFinite(location.latitude) ||
      !Number.isFinite(location.longitude) ||
      location.latitude < -90 ||
      location.latitude > 90 ||
      location.longitude < -180 ||
      location.longitude > 180
    ) {
      throw new HttpError(400, "The selected map location is invalid. Please try again or continue with your address.");
    }
    latitude = location.latitude;
    longitude = location.longitude;
  }

  const itemQuantities = new Map();
  for (const item of body.items) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > MAX_QUANTITY_PER_PRODUCT
    ) {
      throw new HttpError(400, "One or more cart quantities are invalid.");
    }

    const product = products.find((entry) => entry.id === item.id);
    if (!product) throw new HttpError(400, "Your cart contains a dish that is no longer available.");
    itemQuantities.set(item.id, (itemQuantities.get(item.id) || 0) + item.quantity);
  }

  const totalItems = Array.from(itemQuantities.values()).reduce((sum, quantity) => sum + quantity, 0);
  if (totalItems > MAX_TOTAL_ITEMS || Array.from(itemQuantities.values()).some((quantity) => quantity > MAX_QUANTITY_PER_PRODUCT)) {
    throw new HttpError(400, "Your cart exceeds the order quantity limit.");
  }

  const items = Array.from(itemQuantities, ([id, quantity]) => {
    const product = products.find((entry) => entry.id === id);
    return {
      id: product.id,
      name: product.name,
      unitPrice: product.price,
      quantity,
      lineTotal: product.price * quantity
    };
  });

  return {
    customerName,
    phone,
    address,
    latitude,
    longitude,
    items,
    subtotal: items.reduce((sum, item) => sum + item.lineTotal, 0)
  };
}

module.exports = { HttpError, validateOrder };
