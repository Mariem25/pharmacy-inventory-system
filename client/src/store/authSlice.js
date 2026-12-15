// Redux slice: who is logged in.
//   status 'loading' -> the app just started and is asking the server
//   status 'ready'   -> we know: user is an object, or null (not logged in)
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { api } from '../api/client';

// Asked once when the app starts. The cookie cannot be read from
// JavaScript, so the only way to know who is logged in is to ask.
export const fetchMe = createAsyncThunk('auth/fetchMe', async () => {
  try {
    const { user } = await api.get('/auth/me');
    return user;
  } catch {
    return null; // not logged in
  }
});

export const logout = createAsyncThunk('auth/logout', async () => {
  await api.post('/auth/logout');
});

const authSlice = createSlice({
  name: 'auth',
  initialState: { user: null, status: 'loading' },
  reducers: {
    // Called after a successful login, register or profile edit.
    setUser(state, action) {
      state.user = action.payload;
      state.status = 'ready';
    },
    // Called when the server says the session has expired.
    clearUser(state) {
      state.user = null;
      state.status = 'ready';
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchMe.fulfilled, (state, action) => {
        state.user = action.payload;
        state.status = 'ready';
      })
      .addCase(logout.fulfilled, (state) => {
        state.user = null;
      });
  },
});

export const { setUser, clearUser } = authSlice.actions;
export default authSlice.reducer;

// Helpers used all over the app.
export const STAFF_ROLES = ['cashier', 'pharmacist', 'admin'];
export const MANAGER_ROLES = ['pharmacist', 'admin'];
export const isStaff = (user) => Boolean(user) && STAFF_ROLES.includes(user.role);
// The first page each role sees after logging in.
// The admin is the pharmacy's owner and lands on the owner overview.
export const homeFor = (user) => (user?.role === 'admin' ? '/owner' : isStaff(user) ? '/dashboard' : '/products');
