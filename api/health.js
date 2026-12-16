"use strict";

const { requireMethod, sendJson, setSecurityHeaders } = require("../lib/vercel-api");

module.exports = function health(request, response) {
  setSecurityHeaders(response);
  if (!requireMethod(request, response, "GET")) return;
  sendJson(response, 200, { status: "ok" });
};
