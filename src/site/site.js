// Website entry: fonts and styles, plus the "Log in" / "Open app" button.
import '../fonts.js';
import './site.css';

// Already signed in on this device? The buttons go straight into the app.
try {
  if (localStorage.getItem('sb-qdnrmeipmggpxynggsnl-auth-token')) {
    const login = document.getElementById('login');
    if (login) login.textContent = 'Open app';
    document.querySelectorAll('[data-in]').forEach((a) => (a.textContent = a.dataset.in));
  }
} catch {
  // storage blocked: keep "Log in"
}
