// Builds the website's guide pages (/guides/ and /guides/<slug>/) from
// lib/guides.js as plain HTML, so they load fast and search engines can read
// them. Used by vite.config.js; the files in guides/ are only placeholders.
import { GUIDE_GROUPS, GUIDES, guideBySlug, guideUrl, richParts } from './guides.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = (s) =>
  richParts(s)
    .map((p) => (p.bold ? `<b>${esc(p.text)}</b>` : esc(p.text)))
    .join('');

const page = ({ title, description, url, body }) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${esc(title)} – Scribble Golf Club</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:image" content="https://scribblegolfclub.com/og.jpg" />
    <meta name="theme-color" content="#f7f8f4" />
    <meta name="apple-itunes-app" content="app-id=6841849408" />
    <link rel="icon" type="image/png" href="/favicon.png" />
    <script type="module" src="/src/site/site.js"></script>
  </head>
  <body>
    <header class="topbar">
      <div class="wrap topbar-inner">
        <a href="/" class="brand" aria-label="Scribble Golf Club home">
          <img src="/logo.png" alt="Scribble Golf Club" width="150" height="53" />
        </a>
        <a href="/app/" class="btn btn-login" id="login">Log in</a>
      </div>
    </header>
    <main class="legal guide wrap">
${body}
    </main>
    <footer class="footer">
      <div class="wrap footer-inner">
        <p class="footer-links"><a href="/guides/">How-to guides</a><a href="/support/">Support</a><a href="/privacy/">Privacy policy</a><a href="/terms/">Terms of use</a></p>
        <p>© 2026 Scribble Golf LLC. Scribble keeps score and settles up side games; it never holds or moves money.</p>
      </div>
    </footer>
  </body>
</html>
`;

const link = (g) => `<li><a href="/guides/${g.slug}/"><b>${esc(g.title)}</b><span>${esc(g.blurb)}</span></a></li>`;

function section(s) {
  const body = s.steps
    ? `<ol class="guide-steps">${s.steps.map((x) => `<li><span>${rich(x)}</span></li>`).join('')}</ol>`
    : s.items
      ? `<dl class="guide-items">${s.items.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${rich(d)}</dd></div>`).join('')}</dl>`
      : `<p>${rich(s.text)}</p>`;
  return `<h2>${esc(s.title)}</h2>${body}${s.tip ? `<p class="guide-tip"><b>Good to know:</b> ${rich(s.tip)}</p>` : ''}`;
}

// slug null = the list of guides.
export function guidePage(slug = null) {
  const g = guideBySlug(slug);
  if (!g)
    return page({
      title: 'How-to guides',
      description: 'Learn Scribble Golf Club: casual rounds and side games, tournaments, Ryder Cups, leagues, clubs and settling up.',
      url: guideUrl(null),
      body: `<h1>How-to guides</h1><p class="guide-intro">Short, step-by-step help for everything in Scribble.</p>${GUIDE_GROUPS.map(
        (k) => `<h2>${esc(k.title)}</h2><ul class="guide-list">${GUIDES.filter((x) => x.group === k.key).map(link).join('')}</ul>`,
      ).join('')}<p class="guide-tip">Still stuck? <a href="/support/">Contact us</a> and we’ll help.</p>`,
    });
  return page({
    title: g.title,
    description: `${g.blurb} Step by step in Scribble Golf Club.`,
    url: guideUrl(g.slug),
    body: `<p class="guide-back"><a href="/guides/">All guides</a></p><h1>${esc(g.title)}</h1><p class="guide-intro">${esc(g.intro)}</p>${g.sections
      .map(section)
      .join('')}<div class="guide-open"><a href="/app/" class="btn btn-pine">Open Scribble</a></div><h2>Read next</h2><ul class="guide-list">${g.next.map((n) => link(guideBySlug(n))).join('')}</ul>`,
  });
}

// '/guides/leagues/index.html' -> 'leagues'; '/guides/' -> null; else undefined.
export function guideSlugFromPath(path) {
  const m = /^\/guides\/(?:([a-z-]+)\/)?(?:index\.html)?$/.exec(path);
  if (!m) return undefined;
  return m[1] ?? null;
}
