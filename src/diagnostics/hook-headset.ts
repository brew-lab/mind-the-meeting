/** The same as hook.ts, plus the pretend headset. A file of its own, so that the page never sees a setting. */
import { offerHeadset } from './page/headset';
import { startHook } from './page/start';

startHook(offerHeadset);
