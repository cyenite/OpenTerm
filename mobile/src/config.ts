declare const __FEED_URL__: string;
declare const __FEED_FILES_URL__: string;
declare const __HAS_PUSH__: boolean;
declare const __ACCOUNT_URL__: string;
declare const __APP_VERSION__: string;

// Set at build time from OPENTERM_FEED_URL and OPENTERM_FEED_FILES_URL; empty when the build has no feed.
export const feedUrl = __FEED_URL__;
export const feedFilesUrl = __FEED_FILES_URL__ || __FEED_URL__;

// Set from OPENTERM_PUSH=1 once the app is built with Firebase and APNs credentials: registering
// for push without them stops the Android app.
export const hasPush = __HAS_PUSH__;

// The OpenTerm account server, from OPENTERM_ACCOUNT_URL; without one the app cannot sync.
export const accountUrl = __ACCOUNT_URL__;

export const appVersion = __APP_VERSION__;

// Where Google's sign-in comes back to. Appwrite only sends a browser back to an address on one of
// the project's web platforms, and the web app's is one, so the page there hands the answer on to
// the app (src/web/public/app/google.html).
export const googleReturnUrl = 'https://charts.tradescribe.io/app/google.html';

// The address that page opens the app at; AndroidManifest.xml and Info.plist register the scheme.
export const googleAppLink = 'io.tradescribe.charts://google';
