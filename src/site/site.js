// Website entry: fonts and styles, plus the "Log in" / "Open app" button.
import '../fonts.js';
import './site.css';

// Already signed in on this device? The button goes straight into the app.
try {
  const login = document.getElementById('login');
  if (login && localStorage.getItem('sb-qdnrmeipmggpxynggsnl-auth-token')) login.textContent = 'Open app';
} catch {
  // storage blocked: keep "Log in"
}
