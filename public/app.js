const state = {
  products: [],
  cart: JSON.parse(localStorage.getItem('shopease-cart') || '[]'),
  token: localStorage.getItem('shopease-token') || '',
  user: JSON.parse(localStorage.getItem('shopease-user') || 'null'),
  editingProductId: null
};

const views = ['home', 'cart', 'checkout', 'account', 'admin'];
const money = (value) => `$${Number(value).toFixed(2)}`;

function saveCart() {
  localStorage.setItem('shopease-cart', JSON.stringify(state.cart));
  updateCartCount();
}

function updateCartCount() {
  document.querySelector('#cart-count').textContent = state.cart.reduce((sum, item) => sum + item.quantity, 0);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message;
  element.classList.add('visible');
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => element.classList.remove('visible'), 2600);
}

async function api(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const response = await fetch(url, { ...options, headers });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Something went wrong.');
  return data;
}

function showView(name) {
  if (!views.includes(name) || (name === 'admin' && state.user?.role !== 'admin')) name = 'home';
  document.querySelectorAll('.view').forEach((view) => view.classList.add('hidden'));
  document.querySelector(`#${name}-view`).classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (name === 'cart') renderCart();
  if (name === 'checkout') renderCheckout();
  if (name === 'account') renderAccount();
  if (name === 'admin') renderAdmin();
}

async function loadProducts() {
  const grid = document.querySelector('#product-grid');
  try {
    state.products = await api('/api/products');
    renderProducts();
  } catch (error) {
    grid.innerHTML = `<p class="empty-message">${escapeHtml(error.message)} Check that MySQL is running, database.sql has been imported, and your .env database settings are correct.</p>`;
  }
}

function renderProducts() {
  const grid = document.querySelector('#product-grid');
  if (!state.products.length) {
    grid.innerHTML = '<p class="empty-message">No products yet. Check back soon.</p>';
    return;
  }
  grid.innerHTML = state.products.map((product, index) => `
    <article class="product-card">
      <div class="product-image">
        <img src="${escapeHtml(product.imageUrl || '')}" alt="${escapeHtml(product.name)}" loading="lazy"
          onerror="this.src='https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=900&q=80'">
        ${index === 0 ? '<span class="product-tag">A LITTLE FAVORITE</span>' : ''}
        <button class="add-button" data-add="${product.id}" aria-label="Add ${escapeHtml(product.name)} to bag">+</button>
      </div>
      <div class="product-details"><span>${escapeHtml(product.name)}</span><span class="price">${money(product.price)}</span></div>
      <p class="product-description">${escapeHtml(product.description || '')}</p>
    </article>
  `).join('');
}

function addToCart(productId) {
  const item = state.cart.find((entry) => entry.productId === productId);
  if (item) item.quantity = Math.min(item.quantity + 1, 99);
  else state.cart.push({ productId, quantity: 1 });
  saveCart();
  toast('Added to your bag.');
}

function getCartLines() {
  return state.cart.map((item) => ({
    ...item,
    product: state.products.find((product) => product.id === item.productId)
  })).filter((item) => item.product);
}

function cartTotal(lines = getCartLines()) {
  return lines.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0);
}

function cartSummary(lines, showButton = true) {
  return `<aside class="summary-card">
    <h2>Your little total</h2>
    <div class="summary-line"><span>Subtotal</span><span>${money(cartTotal(lines))}</span></div>
    <div class="summary-line"><span>Shipping</span><span>${cartTotal(lines) >= 75 ? 'On us' : 'Calculated at checkout'}</span></div>
    <div class="summary-total"><span>Total</span><span>${money(cartTotal(lines))}</span></div>
    ${showButton ? '<button class="button button-dark" data-view="checkout">Continue to checkout <span>↗</span></button>' : ''}
  </aside>`;
}

function renderCart() {
  const content = document.querySelector('#cart-content');
  const lines = getCartLines();
  if (!lines.length) {
    content.innerHTML = '<div class="empty-state"><h2>Your bag is taking a little break.</h2><p>Find something lovely to bring home.</p><button class="button button-dark" data-view="home">Explore the shop <span>↗</span></button></div>';
    return;
  }
  content.innerHTML = `<div class="cart-layout"><div>${lines.map(({ product, quantity }) => `
    <article class="cart-row">
      <img src="${escapeHtml(product.imageUrl || '')}" alt="${escapeHtml(product.name)}">
      <div><h3>${escapeHtml(product.name)}</h3><p>${money(product.price)} each</p>
        <div class="quantity-control">
          <button data-quantity="${product.id}" data-change="-1" aria-label="Remove one">−</button>
          <span>${quantity}</span>
          <button data-quantity="${product.id}" data-change="1" aria-label="Add one">+</button>
        </div>
      </div>
      <span class="cart-row-price">${money(Number(product.price) * quantity)}</span>
    </article>`).join('')}</div>${cartSummary(lines)}</div>`;
}

function renderCheckout() {
  const content = document.querySelector('#checkout-content');
  const lines = getCartLines();
  if (!lines.length) {
    content.innerHTML = '<div class="empty-state"><h2>Your bag is empty.</h2><p>Pick something you love first.</p><button class="button button-dark" data-view="home">Back to the shop</button></div>';
    return;
  }
  if (!state.user) {
    content.innerHTML = '<div class="empty-state"><h2>One little step first.</h2><p>Log in or create an account to place your order.</p><button class="button button-dark" data-view="account">Continue to your account</button></div>';
    return;
  }
  content.innerHTML = `<div class="checkout-layout">
    <div class="form-card"><h2>Where should we send it?</h2>
      <form id="checkout-form">
        <label class="form-field">Full name<input name="customerName" value="${escapeHtml(state.user.name)}" required maxlength="100"></label>
        <label class="form-field">Shipping address<textarea name="shippingAddress" required maxlength="1000" placeholder="Street, city, postal code"></textarea></label>
        <button class="button button-dark" type="submit">Place your order <span>↗</span></button>
      </form>
    </div>${cartSummary(lines, false)}
  </div>`;
}

function renderAccount(mode = 'login') {
  const content = document.querySelector('#account-content');
  if (state.user) {
    content.innerHTML = `<div class="form-card"><h2>Welcome, ${escapeHtml(state.user.name)}.</h2>
      <p class="form-note">Signed in as ${escapeHtml(state.user.email)}.</p>
      <button class="button button-dark" data-view="${state.user.role === 'admin' ? 'admin' : 'home'}">${state.user.role === 'admin' ? 'Manage products' : 'Keep shopping'} <span>↗</span></button>
    </div>`;
    return;
  }
  const isRegister = mode === 'register';
  content.innerHTML = `<div class="form-card">
    <h2>${isRegister ? 'Make yourself at home.' : 'Good to have you back.'}</h2>
    <form id="account-form" data-mode="${mode}">
      ${isRegister ? '<label class="form-field">Your name<input name="name" required maxlength="100" autocomplete="name"></label>' : ''}
      <label class="form-field">Email address<input name="email" type="email" required autocomplete="email"></label>
      <label class="form-field">Password<input name="password" type="password" required minlength="${isRegister ? 8 : 1}" autocomplete="${isRegister ? 'new-password' : 'current-password'}"></label>
      <button class="button button-dark" type="submit">${isRegister ? 'Create your account' : 'Log in'} <span>↗</span></button>
    </form>
    <p class="form-note">${isRegister ? 'Already have an account?' : 'New around here?'} <button class="link-button" id="account-toggle">${isRegister ? 'Log in' : 'Create an account'}</button></p>
  </div>`;
}

function renderAdmin() {
  const content = document.querySelector('#admin-content');
  content.innerHTML = `<div class="admin-layout">
    <div class="form-card"><h2>${state.editingProductId ? 'A little product update' : 'Add something lovely'}</h2>
      <form id="product-form">
        <label class="form-field">Product name<input name="name" required maxlength="150"></label>
        <label class="form-field">Description<textarea name="description" maxlength="2000"></textarea></label>
        <label class="form-field">Price<input name="price" type="number" min="0" step="0.01" required></label>
        <label class="form-field">Image URL<input name="imageUrl" type="url" maxlength="1000"></label>
        <button class="button button-dark" type="submit">${state.editingProductId ? 'Save changes' : 'Add product'} <span>↗</span></button>
        ${state.editingProductId ? '<button class="button button-outline" id="cancel-edit" type="button">Cancel edit</button>' : ''}
      </form>
    </div>
    <div class="admin-products">${state.products.map((product) => `
      <article class="admin-product-row"><div><strong>${escapeHtml(product.name)}</strong><br><span>${money(product.price)}</span></div>
        <div><button data-edit="${product.id}">Edit</button><button data-delete="${product.id}">Delete</button></div>
      </article>`).join('')}</div>
  </div>`;
}

function setUser(data) {
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem('shopease-token', state.token);
  localStorage.setItem('shopease-user', JSON.stringify(state.user));
  updateHeader();
}

function updateHeader() {
  document.querySelector('#welcome-message').textContent = state.user ? `Hi, ${state.user.name.split(' ')[0]}` : '';
  document.querySelector('#logout-button').classList.toggle('hidden', !state.user);
  document.querySelector('#account-button').textContent = state.user ? '♙' : 'Log in';
  updateCartCount();
}

function showCheckoutSuccess(result) {
  state.cart = [];
  saveCart();
  document.querySelector('#checkout-content').innerHTML = `<div class="order-success">
    <span>✳</span><h2>It's on its way to becoming yours.</h2>
    <p>Order #${result.orderId} is confirmed. Your total is ${money(result.total)}. Thanks for choosing thoughtful things.</p>
    ${result.eventQueued === false ? '<p>Background order processing is unavailable. The order was saved; check that RabbitMQ and its worker are running.</p>' : ''}
    <button class="button button-dark" data-view="home">Back to the shop <span>↗</span></button>
  </div>`;
}

document.addEventListener('click', async (event) => {
  const viewLink = event.target.closest('[data-view]');
  if (viewLink) {
    event.preventDefault();
    showView(viewLink.dataset.view);
    const target = viewLink.getAttribute('href');
    if (target?.startsWith('#') && target.length > 1) {
      window.setTimeout(() => document.querySelector(target)?.scrollIntoView({ behavior: 'smooth' }), 0);
    }
    return;
  }
  const addButton = event.target.closest('[data-add]');
  if (addButton) {
    addToCart(Number(addButton.dataset.add));
    return;
  }
  const quantityButton = event.target.closest('[data-quantity]');
  if (quantityButton) {
    const item = state.cart.find((entry) => entry.productId === Number(quantityButton.dataset.quantity));
    if (item) {
      item.quantity += Number(quantityButton.dataset.change);
      if (item.quantity <= 0) state.cart = state.cart.filter((entry) => entry !== item);
      saveCart();
      renderCart();
    }
    return;
  }
  if (event.target.closest('#account-toggle')) {
    renderAccount(document.querySelector('#account-form').dataset.mode === 'login' ? 'register' : 'login');
    return;
  }
  if (event.target.closest('#cancel-edit')) {
    state.editingProductId = null;
    renderAdmin();
    return;
  }
  const editButton = event.target.closest('[data-edit]');
  if (editButton) {
    const product = state.products.find((entry) => entry.id === Number(editButton.dataset.edit));
    if (product) {
      state.editingProductId = product.id;
      renderAdmin();
      const form = document.querySelector('#product-form');
      Object.entries({ name: product.name, description: product.description || '', price: product.price, imageUrl: product.imageUrl || '' })
        .forEach(([key, value]) => { form.elements[key].value = value; });
    }
    return;
  }
  const deleteButton = event.target.closest('[data-delete]');
  if (deleteButton) {
    if (!window.confirm('Delete this product from the shop?')) return;
    try {
      await api(`/api/products/${deleteButton.dataset.delete}`, { method: 'DELETE' });
      state.cart = state.cart.filter((item) => item.productId !== Number(deleteButton.dataset.delete));
      saveCart();
      await loadProducts();
      renderAdmin();
      toast('Product deleted.');
    } catch (error) {
      toast(error.message);
    }
  }
});

document.querySelector('#cart-button').addEventListener('click', () => showView('cart'));
document.querySelector('#account-button').addEventListener('click', () => showView('account'));
document.querySelector('#logout-button').addEventListener('click', () => {
  state.token = '';
  state.user = null;
  localStorage.removeItem('shopease-token');
  localStorage.removeItem('shopease-user');
  updateHeader();
  renderAccount();
  toast('You are logged out.');
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (form.id === 'account-form') {
    event.preventDefault();
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    const mode = form.dataset.mode;
    try {
      const data = await api(`/api/auth/${mode === 'register' ? 'register' : 'login'}`, {
        method: 'POST', body: JSON.stringify(payload)
      });
      setUser(data);
      renderAccount();
      toast(`Welcome${mode === 'register' ? ' to ShopEase' : ' back'}!`);
    } catch (error) {
      toast(error.message);
    }
  }

  if (form.id === 'checkout-form') {
    event.preventDefault();
    const formData = new FormData(form);
    try {
      const result = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName: formData.get('customerName'),
          shippingAddress: formData.get('shippingAddress'),
          items: state.cart.map(({ productId, quantity }) => ({ productId, quantity }))
        })
      });
      showCheckoutSuccess(result);
    } catch (error) {
      toast(error.message);
    }
  }

  if (form.id === 'product-form') {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form).entries());
    const editingId = state.editingProductId;
    try {
      await api(editingId ? `/api/products/${editingId}` : '/api/products', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      state.editingProductId = null;
      await loadProducts();
      renderAdmin();
      toast(editingId ? 'Product updated.' : 'Product added.');
    } catch (error) {
      toast(error.message);
    }
  }
});

updateHeader();
loadProducts();
