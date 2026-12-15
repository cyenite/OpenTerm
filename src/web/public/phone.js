// Runs before the app: a touch phone gets the phone layout at m/, unless its owner chose the full
// site there (the key is fullSiteKey in src/lib/phone-layout.ts). A return from Google stays, as
// its answer belongs to this page.
(function () {
  var params = new URLSearchParams(window.location.search);
  if (params.has('google')) return;
  try { if (window.localStorage.getItem('openterm.full-site') === '1') return; } catch (error) { return; }
  var isPhone = window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600;
  if (isPhone) window.location.replace(new URL('m/', window.location.href).href);
})();
