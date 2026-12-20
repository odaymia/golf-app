import './polyfills.js'; // first: fallbacks for older phones
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './fonts.js';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { installAndroidPhone } from './lib/androidPhone.js';
import { installViewportFix } from './lib/viewportFix.js';
import './styles.css';
import './scorecard.css';
import './social.css';

// A home-screen app on iPhone is usually resumed, not relaunched, so it would
// keep running an old version. Check for a new one whenever it comes back to
// the foreground (and every 30 minutes); when one is found the page reloads
// onto it and App reopens the round in progress.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => {
      if (navigator.onLine) registration.update().catch(() => {});
    };
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  },
});

// Keep the bottom menu and keypad on the visible bottom edge (iOS 26 bug).
installViewportFix();

// Android app: the phone's Back button and the share sheet.
installAndroidPhone();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
