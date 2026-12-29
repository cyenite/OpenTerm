import './host';
import '../main';
import { qualifiedSymbol } from '../../shared/feeds';
import { startAlertPush } from '../lib/alert-push';
import { showSymbol } from '../lib/commands';
import { onWebPushOpened, setPushWorker } from '../lib/web-push';
import { canUseServiceWorker, registerServiceWorker } from './service-worker';

if (canUseServiceWorker) setPushWorker(registerServiceWorker());
startAlertPush(import.meta.env.VITE_OPENTERM_FEED_URL || undefined);
onWebPushOpened(({ kind, symbol }) => { if (kind === 'price' && symbol) showSymbol(qualifiedSymbol('openterm', symbol)); });
