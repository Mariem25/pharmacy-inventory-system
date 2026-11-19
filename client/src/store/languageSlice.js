// Redux slice: the interface language ('en', 'fr' or 'ar').
//
// Where it comes from:
//   1. a logged-in user's saved language (users.language on the server),
//   2. otherwise what this browser chose last time (localStorage),
//   3. otherwise English.
import { createSlice } from '@reduxjs/toolkit';
import { api } from '../api/client';
import { loadSavedLanguage, saveLanguage } from '../i18n';
import { fetchMe, setUser } from './authSlice';

const languageSlice = createSlice({
  name: 'language',
  initialState: { current: loadSavedLanguage() || 'en' },
  reducers: {
    setLanguage(state, action) {
      state.current = action.payload;
    },
  },
  extraReducers: (builder) => {
    // When we learn who is logged in, use the language they saved.
    const adoptUserLanguage = (state, action) => {
      if (action.payload?.language) state.current = action.payload.language;
    };
    builder.addCase(fetchMe.fulfilled, adoptUserLanguage).addCase(setUser, adoptUserLanguage);
  },
});

export default languageSlice.reducer;

// Called by the language switcher. Remembers the choice in this browser
// and, for a logged-in user, on the server so it follows them everywhere.
export const changeLanguage = (language) => async (dispatch, getState) => {
  dispatch(languageSlice.actions.setLanguage(language));
  saveLanguage(language);
  if (getState().auth.user) {
    try {
      await api.put('/auth/language', { language });
    } catch {
      // Not saved on the server this time; the screen has changed anyway.
    }
  }
};
