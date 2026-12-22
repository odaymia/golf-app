import { useEffect } from 'react';
import { Capacitor, SystemBars } from '@capacitor/core';

// White clock and battery while a dark screen is under them (the full-screen
// feed, the top of a profile's cover); back to dark when `dark` turns off or
// the screen closes. Web: the theme-color meta tints the browser bar.
// `html.dark-top` drops the paper strip behind the clock (scorecard.css).
let open = 0; // dark screens can stack: the photo viewer over the feed
export function useStatusBar(dark, color = '#102C24') {
  useEffect(() => {
    if (!dark) return undefined;
    const meta = document.querySelector('meta[name="theme-color"]');
    const before = meta?.getAttribute('content');
    meta?.setAttribute('content', color);
    const native = Capacitor.isNativePlatform?.();
    open += 1;
    document.documentElement.classList.add('dark-top');
    if (native) SystemBars.setStyle?.({ style: 'DARK', bar: 'StatusBar' })?.catch?.(() => {});
    return () => {
      if (meta && before) meta.setAttribute('content', before);
      open -= 1;
      if (open > 0) return;
      document.documentElement.classList.remove('dark-top');
      if (native) SystemBars.setStyle?.({ style: 'LIGHT', bar: 'StatusBar' })?.catch?.(() => {});
    };
  }, [dark, color]);
}
