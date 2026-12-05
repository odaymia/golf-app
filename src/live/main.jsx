import '../polyfills.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../fonts.js';
import '../styles.css';
import '../scorecard.css';
import './live.css';
import Live from './Live.jsx';

// Public leaderboard at /live/?c=CODE (phones) and ?tv=1 (big screen).
// Anyone with the link, no account (supabase/public_board.sql).
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Live />
  </StrictMode>,
);
