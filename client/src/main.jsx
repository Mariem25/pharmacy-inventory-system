// Entry point: mounts the React app with the Redux store and the router.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';

// Inter, the font from DESIGN.md, in the three weights the design uses.
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/storefront.css'; // customer pages only: every rule is under .storefront
import './styles/owner.css'; // the owner area and the printable reports
import './styles/home.css'; // the public home page only: every rule is under .home or html[data-type="place"]

import { store } from './store';
import App from './App';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Provider>
  </React.StrictMode>
);
