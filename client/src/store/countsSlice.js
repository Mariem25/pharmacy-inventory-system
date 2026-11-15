// Redux slice: the numbers behind the sidebar badges (pending orders,
// alerts). They are global because the sidebar shows them while a page
// (the order queue, the alerts page, the point of sale) changes them.
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { api } from '../api/client';

// Pages dispatch(fetchCounts()) after an action that changes stock or orders.
export const fetchCounts = createAsyncThunk('counts/fetch', () => api.get('/dashboard'));

const countsSlice = createSlice({
  name: 'counts',
  initialState: { data: null },
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(fetchCounts.fulfilled, (state, action) => {
      state.data = action.payload;
    });
  },
});

export default countsSlice.reducer;
