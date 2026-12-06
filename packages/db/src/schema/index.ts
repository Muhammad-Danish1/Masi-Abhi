/**
 * The complete database schema, one file per backend module. drizzle-kit reads
 * this barrel to generate migrations.
 */
export * from './system';
export * from './catalog';
export * from './identity';
export * from './platform';
export * from './workers';
export * from './money';
export * from './hiring';
export * from './bookings';
export * from './placement-ops';
export * from './safety';
export * from './communication';
export * from './content';
