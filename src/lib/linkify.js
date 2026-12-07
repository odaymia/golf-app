// Links in chat text: split a message into plain text and links. Pure.
//
// Finds http(s):// links, www. links and bare domains with a common ending
// (scribblegolfclub.com/app/?signup=X). Punctuation right after a link
// ("see golf.com.") stays text.
const TLDS = 'com|org|net|io|co|app|golf|us|ca|uk|me|info|club|gg|ly|tv';
const LINK = new RegExp(String.raw`\bhttps?:\/\/[^\s<>]+|\bwww\.[^\s<>]+|\b(?:[a-z0-9-]+\.)+(?:${TLDS})\b(?:\/[^\s<>]*)?`, 'gi');
const TRAILING = /[.,!?;:'")\]]+$/;

// [{ text } | { text, href }]
export function splitLinks(text) {
  const parts = [];
  let at = 0;
  for (const m of String(text ?? '').matchAll(LINK)) {
    let link = m[0];
    const trail = TRAILING.exec(link)?.[0] ?? '';
    // Keep a closing bracket that belongs to the link: wikipedia.org/wiki/X_(golf)
    const keep = trail.startsWith(')') && (link.match(/\(/g) ?? []).length >= (link.match(/\)/g) ?? []).length ? 1 : 0;
    link = link.slice(0, link.length - trail.length + keep);
    if (!link || /@/.test(text.slice(Math.max(0, m.index - 1), m.index))) continue; // part of an email address
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ text: link, href: /^https?:\/\//i.test(link) ? link : `https://${link}` });
    at = m.index + link.length;
  }
  if (at < String(text ?? '').length) parts.push({ text: String(text).slice(at) });
  return parts;
}

// A link into Scribble itself (/app/?signup=…, ?join=, ?post=) opens in the
// app instead of a new browser tab: returns the query to load, else null.
export function appLinkQuery(href) {
  try {
    const u = new URL(href);
    if (!/(^|\.)scribblegolfclub\.com$/i.test(u.hostname) || !u.pathname.startsWith('/app')) return null;
    return u.search;
  } catch {
    return null;
  }
}
