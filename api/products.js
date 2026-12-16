"use strict";

const products = require("../catalog");
const { requireMethod, sendJson, setSecurityHeaders } = require("../lib/vercel-api");

module.exports = function listProducts(request, response) {
  setSecurityHeaders(response);
  if (!requireMethod(request, response, "GET")) return;
  sendJson(response, 200, products);
};
