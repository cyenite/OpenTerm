// Account sync runs Node code that reads the Buffer global as it loads.
import '../../src/web/node/buffer';
import '@fontsource-variable/inter';
import { createRoot } from 'react-dom/client';
import './app.css';
import './shell.css';
import './chart.css';
import './indicators.css';
import './lists.css';
import './tour.css';
import { startIndicatorFavorites } from '../../src/lib/indicator-favorites';
import { startAlerts } from './alerts';
import { startDrawingAlerts } from './drawing-alerts';
import { startBackKey } from './back';
import { startCalendar } from './calendar';
import { App } from './components/App';
import { feed } from './feed';
import { isNativeApp } from './native';
import { startSync } from './sync';
import { startTheming } from './theme';

startTheming();
startBackKey();
startCalendar();
startIndicatorFavorites((message) => console.warn(message));
startSync();
startDrawingAlerts();
void startAlerts();
void feed.load();
createRoot(document.getElementById('root')!).render(<App />);

// The Android and iOS apps carry their files with them; a browser keeps them in a service worker.
// Development builds skip it, so an edit shows on the next reload.
if (!isNativeApp && 'serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
