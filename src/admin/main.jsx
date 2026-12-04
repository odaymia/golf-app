import '../polyfills.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../fonts.js';
import '../styles.css';
import '../scorecard.css';
import './admin.css';
import Admin from './Admin.jsx';

// Owner dashboard at /admin/ (desktop). Same sign-in as the app.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Admin />
  </StrictMode>,
);
