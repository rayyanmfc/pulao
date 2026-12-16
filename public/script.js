"use strict";

const CART_STORAGE_KEY = "bhaya-pulao-cart-v1";
const MAX_QUANTITY = 20;

let products = [];
let catalogReady = false;
let cart;
let activeCategory = "all";
let searchTerm = "";
let deliveryLocation = null;
let openCheckoutAfterCart = false;
let orderWasPlaced = false;

const menuGrid = document.getElementById("menu-grid");
const cartPanel = document.getElementById("cartPanel");
const cartItems = document.getElementById("cart-items");
const cartEmpty = document.getElementById("cart-empty");
const checkoutButton = document.getElementById("checkout-button");
const checkoutModalElement = document.getElementById("checkoutModal");
const checkoutModal = bootstrap.Modal.getOrCreateInstance(checkoutModalElement);
const checkoutForm = document.getElementById("checkout-form");
const checkoutError = document.getElementById("checkout-error");
const orderSuccess = document.getElementById("order-success");
const placeOrderButton = document.getElementById("place-order-button");
const locationStatus = document.getElementById("location-status");
const locationButton = document.getElementById("location-button");
const mapLink = document.getElementById("location-map-link");
const notice = document.getElementById("site-notice");

cart = loadCart();

const featuredCarousel = document.getElementById("featuredCarousel");
if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  bootstrap.Carousel.getOrCreateInstance(featuredCarousel, {
    interval: 6500,
    pause: "hover",
    ride: "carousel"
  });
}

function showNotice(message) {
  notice.textContent = message;
  notice.hidden = false;
}

function loadCart() {
  let serialized;
  try {
    serialized = localStorage.getItem(CART_STORAGE_KEY);
  } catch (error) {
    console.error("Could not read the saved cart:", error);
    showNotice("Your browser could not restore a saved bag. You can still add items and place an order.");
    return new Map();
  }
  if (!serialized) return new Map();

  let saved;
  try {
    saved = JSON.parse(serialized);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.error("The saved cart could not be read:", error);
    showNotice("Your saved bag was unreadable, so we started a fresh one.");
    return new Map();
  }
  if (!Array.isArray(saved)) {
    showNotice("Your saved bag was invalid, so we started a fresh one.");
    return new Map();
  }
  const restored = new Map();
  for (const entry of saved) {
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const [id, quantity] = entry;
    if (typeof id !== "string" || !Number.isInteger(quantity) || quantity < 1) continue;
    restored.set(id, Math.min(MAX_QUANTITY, (restored.get(id) || 0) + quantity));
  }
  return restored;
}

function saveCart() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(Array.from(cart.entries())));
  } catch (error) {
    console.error("Could not save the cart:", error);
    showNotice("Your bag is available for this visit, but your browser could not save it for later.");
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatPrice(amount) {
  return `PKR ${amount.toLocaleString("en-PK")}`;
}

function renderMenu() {
  if (!catalogReady) return;
  const visibleProducts = products.filter((product) => {
    const matchesCategory = activeCategory === "all" || product.category === activeCategory;
    const matchesSearch = `${product.name} ${product.detail}`.toLowerCase().includes(searchTerm);
    return matchesCategory && matchesSearch;
  });

  if (visibleProducts.length === 0) {
    menuGrid.innerHTML = '<div class="col-12"><p class="no-results">No dishes found. Try another search.</p></div>';
    return;
  }

  menuGrid.innerHTML = visibleProducts.map((product) => `
    <div class="col-6 col-lg-4">
      <article class="menu-card">
        <div class="menu-card-image">
          <img src="/${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy">
          <span class="menu-card-tag">${escapeHtml(product.tag)}</span>
        </div>
        <div class="menu-card-body">
          <h3>${escapeHtml(product.name)}</h3>
          <p>${escapeHtml(product.detail)}</p>
          <div class="menu-card-footer">
            <span class="menu-price">${formatPrice(product.price)}<small>/ serving</small></span>
            <button class="add-button" type="button" data-add="${escapeHtml(product.id)}" aria-label="Add ${escapeHtml(product.name)} (${escapeHtml(product.tag)}) to your order"><i class="bi bi-plus-lg"></i></button>
          </div>
        </div>
      </article>
    </div>
  `).join("");
}

function getCartEntries() {
  return Array.from(cart.entries())
    .map(([id, quantity]) => ({ product: products.find((item) => item.id === id), quantity }))
    .filter((entry) => entry.product && entry.quantity > 0);
}

function cartTotal() {
  return getCartEntries().reduce((sum, entry) => sum + entry.product.price * entry.quantity, 0);
}

function renderCart() {
  const entries = getCartEntries();
  const itemCount = entries.reduce((sum, entry) => sum + entry.quantity, 0);

  document.getElementById("nav-cart-count").textContent = itemCount;
  document.getElementById("cart-total").textContent = formatPrice(entries.reduce(
    (sum, entry) => sum + entry.product.price * entry.quantity,
    0
  ));
  cartEmpty.classList.toggle("visible", entries.length === 0);
  cartItems.hidden = entries.length === 0;
  checkoutButton.disabled = entries.length === 0;

  cartItems.innerHTML = entries.map(({ product, quantity }) => `
    <div class="cart-row">
      <div>
        <h3>${escapeHtml(product.name)}</h3>
        <span class="cart-row-price">${formatPrice(product.price * quantity)}</span>
        <div class="quantity-control">
          <button type="button" data-change="${escapeHtml(product.id)}" data-delta="-1" aria-label="Remove one ${escapeHtml(product.name)}"><i class="bi bi-dash"></i></button>
          <span>${quantity}</span>
          <button type="button" data-change="${escapeHtml(product.id)}" data-delta="1" aria-label="Add one ${escapeHtml(product.name)}"><i class="bi bi-plus"></i></button>
        </div>
      </div>
      <span class="cart-row-price">${formatPrice(product.price)} each</span>
    </div>
  `).join("");
}

function renderCheckoutSummary() {
  const entries = getCartEntries();
  document.getElementById("checkout-items").innerHTML = entries.map(({ product, quantity }) => `
    <div class="checkout-item">
      <span>${escapeHtml(product.name)}<small>${quantity} × ${formatPrice(product.price)}</small></span>
      <span>${formatPrice(product.price * quantity)}</span>
    </div>
  `).join("");
  document.getElementById("checkout-total").textContent = formatPrice(cartTotal());
}

async function loadCatalog() {
  const response = await fetch("/api/products", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("The menu could not be loaded. Please refresh the page.");
  const catalog = await response.json();
  if (!Array.isArray(catalog) || catalog.length === 0) {
    throw new Error("The menu is temporarily unavailable. Please try again later.");
  }
  products = catalog;
  catalogReady = true;
  cart = new Map(Array.from(cart.entries()).filter(([id]) => products.some((product) => product.id === id)));
  saveCart();
  renderMenu();
  renderCart();
}

menuGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (!button) return;
  const id = button.dataset.add;
  const currentQuantity = cart.get(id) || 0;
  if (currentQuantity >= MAX_QUANTITY) {
    showNotice(`You can add up to ${MAX_QUANTITY} of each dish.`);
    return;
  }
  cart.set(id, currentQuantity + 1);
  saveCart();
  renderCart();
  button.innerHTML = '<i class="bi bi-check-lg"></i>';
  window.setTimeout(() => {
    if (button.isConnected) button.innerHTML = '<i class="bi bi-plus-lg"></i>';
  }, 650);
});

cartItems.addEventListener("click", (event) => {
  const button = event.target.closest("[data-change]");
  if (!button) return;
  const id = button.dataset.change;
  const quantity = (cart.get(id) || 0) + Number(button.dataset.delta);
  if (quantity > 0) cart.set(id, quantity);
  else cart.delete(id);
  saveCart();
  renderCart();
});

document.querySelectorAll(".category-pill").forEach((button) => {
  button.addEventListener("click", () => {
    activeCategory = button.dataset.category;
    document.querySelectorAll(".category-pill").forEach((pill) => {
      const selected = pill === button;
      pill.classList.toggle("active", selected);
      pill.setAttribute("aria-pressed", String(selected));
    });
    renderMenu();
  });
});

document.getElementById("menu-search").addEventListener("input", (event) => {
  searchTerm = event.target.value.trim().toLowerCase();
  renderMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
  if (["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
  event.preventDefault();
  document.getElementById("menu-search").focus();
});

checkoutButton.addEventListener("click", () => {
  if (cart.size === 0) return;
  openCheckoutAfterCart = true;
  bootstrap.Offcanvas.getOrCreateInstance(cartPanel).hide();
});

cartPanel.addEventListener("hidden.bs.offcanvas", () => {
  if (!openCheckoutAfterCart) return;
  openCheckoutAfterCart = false;
  renderCheckoutSummary();
  checkoutModal.show();
});

checkoutModalElement.addEventListener("show.bs.modal", () => {
  renderCheckoutSummary();
  checkoutError.hidden = true;
  checkoutError.textContent = "";
});

checkoutModalElement.addEventListener("hidden.bs.modal", () => {
  if (!orderWasPlaced) return;
  checkoutForm.reset();
  placeOrderButton.disabled = false;
  placeOrderButton.querySelector("span").textContent = "Place COD order";
  checkoutForm.hidden = false;
  orderSuccess.hidden = true;
  orderWasPlaced = false;
  deliveryLocation = null;
  mapLink.hidden = true;
  mapLink.removeAttribute("href");
  locationStatus.textContent = "Optional, but it helps your rider find you.";
  locationStatus.classList.remove("location-error", "location-success");
});

locationButton.addEventListener("click", () => {
  if (!navigator.geolocation) {
    locationStatus.textContent = "GPS is not available in this browser. You can still enter your address.";
    locationStatus.classList.add("location-error");
    return;
  }

  locationButton.disabled = true;
  locationStatus.textContent = "Asking your device for a location…";
  locationStatus.classList.remove("location-error", "location-success");
  navigator.geolocation.getCurrentPosition(
    (position) => {
      deliveryLocation = {
        latitude: Number(position.coords.latitude.toFixed(6)),
        longitude: Number(position.coords.longitude.toFixed(6))
      };
      locationStatus.textContent = "GPS pin added. Your typed delivery address is still required.";
      locationStatus.classList.add("location-success");
      mapLink.href = `https://maps.google.com/?q=${deliveryLocation.latitude},${deliveryLocation.longitude}`;
      mapLink.hidden = false;
      locationButton.disabled = false;
    },
    (error) => {
      const messages = {
        1: "Location permission was denied. You can still enter your address.",
        2: "Your location could not be determined. Try again or enter your address.",
        3: "Location lookup timed out. Try again or enter your address."
      };
      locationStatus.textContent = messages[error.code] || "GPS is unavailable. You can still enter your address.";
      locationStatus.classList.add("location-error");
      locationButton.disabled = false;
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
  );
});

function validateCheckoutForm() {
  const customerName = document.getElementById("customer-name").value.trim();
  const phone = document.getElementById("customer-phone").value.trim();
  const address = document.getElementById("delivery-address").value.trim();
  const digits = phone.replace(/\D/g, "");
  const errors = [];

  if (customerName.length < 2 || customerName.length > 80) errors.push("Enter your name (2 to 80 characters).");
  if (phone.length < 7 || phone.length > 20 || digits.length < 7 || digits.length > 15 || !/^[+\d\s().-]+$/.test(phone)) {
    errors.push("Enter a valid phone or WhatsApp number.");
  }
  if (address.length < 8 || address.length > 400) errors.push("Enter your complete delivery address.");
  if (getCartEntries().length === 0) errors.push("Your bag is empty. Add a dish before checking out.");

  if (errors.length > 0) {
    checkoutError.textContent = errors[0];
    checkoutError.hidden = false;
    return null;
  }
  return { customerName, phone, address };
}

checkoutForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  checkoutError.hidden = true;
  const customer = validateCheckoutForm();
  if (!customer) return;

  const orderPayload = {
    ...customer,
    location: deliveryLocation,
    paymentMethod: "cod",
    items: getCartEntries().map(({ product, quantity }) => ({ id: product.id, quantity }))
  };
  placeOrderButton.disabled = true;
  placeOrderButton.querySelector("span").textContent = "Sending your order…";

  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(orderPayload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "We couldn't place that order. Please try again.");

    document.getElementById("success-order-number").textContent = result.orderNumber;
    document.getElementById("success-order-total").textContent = formatPrice(result.subtotal);
    cart.clear();
    saveCart();
    renderCart();
    checkoutForm.hidden = true;
    orderSuccess.hidden = false;
    orderWasPlaced = true;
  } catch (error) {
    console.error("Order submission failed:", error);
    checkoutError.textContent = error instanceof TypeError
      ? "We couldn't reach the order service. Check your connection and try again."
      : error.message;
    checkoutError.hidden = false;
  } finally {
    if (!orderWasPlaced) {
      placeOrderButton.disabled = false;
      placeOrderButton.querySelector("span").textContent = "Place COD order";
    }
  }
});

document.getElementById("year").textContent = new Date().getFullYear();
renderCart();
loadCatalog().catch((error) => {
  console.error("Menu loading failed:", error);
  menuGrid.innerHTML = `<div class="col-12"><p class="no-results">${escapeHtml(error.message)} Start the website with <code>npm start</code>, then refresh.</p></div>`;
});
