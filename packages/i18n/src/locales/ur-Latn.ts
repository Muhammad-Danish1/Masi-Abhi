/**
 * Roman Urdu — the default app language. This catalog defines the keys;
 * `en` and `ur` must provide every key (enforced by the type below).
 */
export const urLatn = {
  common: {
    continue: 'Jaari rakhein',
    next: 'Aage',
    back: 'Wapas',
    cancel: 'Cancel',
    save: 'Save karein',
    retry: 'Dobara koshish karein',
    listen: 'Sunein',
  },
  errors: {
    network: 'Internet nahi chal raha',
    generic: 'Kuch ghalat ho gaya. Dobara koshish karein.',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Catalog = Widen<typeof urLatn>;
