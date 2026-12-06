import { m1UrLatn } from './m1/ur-Latn';
/**
 * Roman Urdu — the default app language. This catalog defines the keys;
 * `en` and `ur` must provide every key (enforced by the type below).
 */
export const urLatn = {
  common: {
    close: 'Band karein',
    loading: 'Load ho raha hai…',
    done: 'Ho gaya',
    ok: 'Theek hai',
    seeAll: 'Sab dekhein',
    optional: '(optional)',
    continue: 'Jaari rakhein',
    next: 'Aage',
    back: 'Wapas',
    cancel: 'Cancel',
    save: 'Save karein',
    retry: 'Dobara koshish karein',
    listen: 'Sunein',
  },
  nav: {
    home: 'Home',
    bookings: 'Bookings',
    myMasi: 'Meri Masi',
    wallet: 'Wallet',
    profile: 'Profile',
    myWork: 'Mera kaam',
    earnings: 'Kamai',
  },
  roles: {
    title: 'Aap kaun hain?',
    customer: 'Mujhe masi chahiye',
    worker: 'Main kaam dhoond rahi hoon',
  },
  placeholder: {
    comingSoon: 'Yeh screen Phase 4 mein banegi',
  },
  calendar: {
    mon: 'Pir',
    tue: 'Mangal',
    wed: 'Budh',
    thu: 'Jumerat',
    fri: 'Juma',
    sat: 'Hafta',
    sun: 'Itwar',
  },
  offline: {
    title: 'Internet nahi hai',
    banner: 'Aap offline hain — purana data dikh raha hai',
    body: 'Apna WiFi ya mobile data check karein, phir dobara koshish karein.',
  },
  ...m1UrLatn,
  errors: {
    title: 'Kuch ghalat ho gaya',
    timeout: 'Network bohat slow hai. Dobara koshish karein.',
    codes: {
      bad_request: 'Yeh request sahi nahi thi.',
      validation_failed: 'Kuch maloomat sahi nahi hain — check kar ke dobara bhejein.',
      unauthorized: 'Aap ka session khatam ho gaya. Dobara login karein.',
      forbidden: 'Aap ko yeh karne ki ijazat nahi.',
      not_found: 'Yeh cheez nahi mili — shayad hata di gayi hai.',
      conflict: 'Yeh pehle hi ho chuka hai ya badal gaya hai. Screen refresh karein.',
      precondition_failed: 'Abhi yeh nahi ho sakta.',
      rate_limited: 'Bohat zyada koshishein — thori der baad try karein.',
      internal: 'Hamari taraf masla hai. Thori der baad try karein.',
    },
    network: 'Internet nahi chal raha',
    generic: 'Kuch ghalat ho gaya. Dobara koshish karein.',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Catalog = Widen<typeof urLatn>;
