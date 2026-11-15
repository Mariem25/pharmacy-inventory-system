// The Redux store: global state that many pages share.
//   auth   -> the logged-in user
//   cart   -> the customer's cart
//   toasts -> messages shown after an action
//   counts -> the numbers on the staff sidebar badges
// Everything else (lists, forms) is local state inside each page.
import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import cartReducer, { saveCart } from './cartSlice';
import toastReducer from './toastSlice';
import countsReducer from './countsSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    cart: cartReducer,
    toasts: toastReducer,
    counts: countsReducer,
  },
});

// Save the cart to localStorage whenever it changes.
let lastSavedItems = store.getState().cart.items;
store.subscribe(() => {
  const items = store.getState().cart.items;
  if (items !== lastSavedItems) {
    lastSavedItems = items;
    saveCart(items);
  }
});
