import { m1En } from './m1/en';
import type { Catalog } from './ur-Latn';

export const en: Catalog = {
  common: {
    close: 'Close',
    loading: 'Loading…',
    done: 'Done',
    ok: 'OK',
    seeAll: 'See all',
    optional: '(optional)',
    continue: 'Continue',
    next: 'Next',
    back: 'Back',
    cancel: 'Cancel',
    save: 'Save',
    retry: 'Try again',
    listen: 'Listen',
  },
  nav: {
    home: 'Home',
    bookings: 'Bookings',
    myMasi: 'My Masi',
    wallet: 'Wallet',
    profile: 'Profile',
    myWork: 'My work',
    earnings: 'Earnings',
  },
  roles: {
    title: 'Who are you?',
    customer: 'I need a masi',
    worker: 'I am looking for work',
  },
  placeholder: {
    comingSoon: 'This screen is built in Phase 4',
  },
  calendar: {
    mon: 'Mon',
    tue: 'Tue',
    wed: 'Wed',
    thu: 'Thu',
    fri: 'Fri',
    sat: 'Sat',
    sun: 'Sun',
  },
  offline: {
    title: 'No internet',
    banner: 'You are offline — showing saved data',
    body: 'Check your WiFi or mobile data, then try again.',
  },
  ...m1En,
  errors: {
    title: 'Something went wrong',
    timeout: 'The network is very slow. Please try again.',
    codes: {
      bad_request: 'That request was not valid.',
      validation_failed: 'Some details are not right — please check and send again.',
      unauthorized: 'Your session has ended. Please sign in again.',
      forbidden: 'You are not allowed to do this.',
      not_found: 'We could not find this — it may have been removed.',
      conflict: 'This has already happened or changed. Please refresh.',
      precondition_failed: 'This cannot be done right now.',
      rate_limited: 'Too many attempts — please try again shortly.',
      internal: 'Something is wrong on our side. Please try again shortly.',
    },
    network: 'No internet connection',
    generic: 'Something went wrong. Please try again.',
  },
};
