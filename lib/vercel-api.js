"use strict";

const { HttpError } = require("./orders");

const MAX_REQUEST_BYTES = 16 * 1024;

function setSecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("X-Frame-Options", "DENY");
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(data));
}

function requireMethod(request, response, method) {
  if (request.method === method) return true;
  response.setHeader("Allow", method);
  sendJson(response, 405, { error: "Method not allowed." });
  return false;
}

function readJsonBody(request) {
  const contentLength = Number(request.headers["content-length"]);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    throw new HttpError(413, "The order details are too large.");
  }

  if (request.body && typeof request.body === "object" && !Buffer.isBuffer(request.body)) {
    return request.body;
  }
  try {
    const body = Buffer.isBuffer(request.body) ? request.body.toString("utf8") : request.body;
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "Please submit valid order details.");
  }
}

function handleError(response, error) {
  const statusCode = error instanceof HttpError ? error.statusCode : 500;
  if (statusCode >= 500) console.error("Vercel API request failed:", error);
  sendJson(response, statusCode, {
    error: statusCode >= 500 ? "The server could not complete your request." : error.message
  });
}

module.exports = { handleError, readJsonBody, requireMethod, sendJson, setSecurityHeaders };
