// The web app sends touch phones to the phone layout at m/ (src/web/public/phone.js) unless this
// is set; both layouts switch to the other through it. phone.js repeats the key, since it runs
// before the bundle loads.
export const fullSiteKey = 'openterm.full-site';

// Tablets keep the full site: the phone layout is made for one hand on a narrow screen.
export const isTouchPhone = () => typeof window !== 'undefined'
  && window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600;

export function openPhoneLayout() {
  localStorage.removeItem(fullSiteKey);
  window.location.assign(new URL('m/', window.location.href).href);
}

export function openFullSite() {
  localStorage.setItem(fullSiteKey, '1');
  window.location.assign(new URL('../', window.location.href).href);
}
