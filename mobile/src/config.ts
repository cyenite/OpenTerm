declare const __FEED_URL__: string;
declare const __FEED_FILES_URL__: string;
declare const __HAS_PUSH__: boolean;

// Set at build time from OPENTERM_FEED_URL and OPENTERM_FEED_FILES_URL; empty when the build has no feed.
export const feedUrl = __FEED_URL__;
export const feedFilesUrl = __FEED_FILES_URL__ || __FEED_URL__;

// Set from OPENTERM_PUSH=1 once the app is built with Firebase and APNs credentials: registering
// for push without them stops the Android app.
export const hasPush = __HAS_PUSH__;
