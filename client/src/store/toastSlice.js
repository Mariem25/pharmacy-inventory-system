// Redux slice: the small messages shown at the bottom right after an action.
import { createSlice } from '@reduxjs/toolkit';

let nextId = 1;

const toastSlice = createSlice({
  name: 'toasts',
  initialState: [],
  reducers: {
    toastAdded(state, action) {
      state.push(action.payload);
    },
    toastDismissed(state, action) {
      return state.filter((toast) => toast.id !== action.payload);
    },
  },
});

export const { toastDismissed } = toastSlice.actions;
export default toastSlice.reducer;

// showToast('Sale recorded')            -> success, disappears after 4 seconds
// showToast('Could not save', 'error')  -> error, stays until dismissed
export const showToast = (message, type = 'success') => (dispatch) => {
  const id = nextId++;
  dispatch(toastSlice.actions.toastAdded({ id, message, type }));
  if (type !== 'error') {
    setTimeout(() => dispatch(toastDismissed(id)), 4000);
  }
};
