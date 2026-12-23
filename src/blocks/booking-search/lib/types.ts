import type { Limits, Location } from '@/components/booking-controls/types';

export const BLOCK = 'booking-search';

export interface Labels {
  location: string;
  dates: string;
  guestSingular: string;
  guestPlural: string;
  adults: string;
  children: string;
  checkRates: string;
  done: string;
}

export interface BookingConfig {
  labels: Labels;
  locations: Location[];
  limits: Limits;
  bookingUrl: string;
  openInNewTab: boolean;
  showLocation: boolean;
  hotelId: string;
  /** Booking Locations Content Fragment path; when set it replaces the authored location items. */
  locationsPath: string;
}
