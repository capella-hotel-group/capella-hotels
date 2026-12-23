import { ensureStyles } from '@/components/booking-controls/styles';

// Its own module so the hero can load it on demand: importing styles.ts itself dynamically, while
// Booking Search imports it statically, makes the bundler pull an unrelated chunk into both.
export const loadBarStyles = (): Promise<boolean[]> =>
  Promise.all([ensureStyles('booking-controls'), ensureStyles('hero-floating-bar')]);
