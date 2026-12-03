// Redux slice: the customer's cart.
// It only remembers what the customer wants. Stock is checked by the
// server at checkout; the cart never decides whether something is available.
import { createSlice } from '@reduxjs/toolkit';
import { logout } from './authSlice';

const STORAGE_KEY = 'pharmacy-cart';

// The cart survives a page refresh by being saved in localStorage.
export function loadSavedCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function saveCart(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: the cart still works until the page is closed.
  }
}

const MAX_PER_LINE = 99;

const cartSlice = createSlice({
  name: 'cart',
  initialState: { items: loadSavedCart() },
  reducers: {
    // payload: a product from the catalog. Adds one box (or one more).
    addToCart(state, action) {
      const product = action.payload;
      const line = state.items.find((item) => item.product_id === product.id);
      if (line) {
        line.quantity = Math.min(MAX_PER_LINE, line.quantity + 1);
      } else {
        state.items.push({
          product_id: product.id,
          name: product.name,
          dosage: product.dosage,
          form: product.form,
          price: product.price,
          requires_prescription: product.requires_prescription,
          image_url: product.image_url,
          // Only for the photo frame's tint in the cart (DESIGN.md, Storefront style).
          category_id: product.category_id,
          category_name: product.category_name,
          quantity: 1,
        });
      }
    },
    // payload: { product_id, quantity }
    setQuantity(state, action) {
      const line = state.items.find((item) => item.product_id === action.payload.product_id);
      if (!line) return;
      const quantity = Math.floor(Number(action.payload.quantity));
      line.quantity = Math.max(1, Math.min(MAX_PER_LINE, quantity || 1));
    },
    removeFromCart(state, action) {
      state.items = state.items.filter((item) => item.product_id !== action.payload);
    },
    clearCart(state) {
      state.items = [];
    },
  },
  extraReducers: (builder) => {
    // The cart belongs to the person who was logged in: empty it on logout.
    builder.addCase(logout.fulfilled, (state) => {
      state.items = [];
    });
  },
});

export const { addToCart, setQuantity, removeFromCart, clearCart } = cartSlice.actions;
export default cartSlice.reducer;

// Selectors: small functions that read values out of the store.
export const selectCartItems = (state) => state.cart.items;
export const selectCartCount = (state) =>
  state.cart.items.reduce((sum, item) => sum + item.quantity, 0);
// Added up in millimes (whole numbers) to avoid decimal rounding errors.
export const selectCartTotal = (state) =>
  state.cart.items.reduce((sum, item) => sum + item.quantity * Math.round(item.price * 1000), 0) / 1000;
