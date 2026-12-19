import { base } from '@masi/config/eslint/base';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const config = [
  { ignores: ['.next/**', 'next-env.d.ts', 'e2e/.out/**'] },
  ...nextCoreWebVitals,
  ...nextTypescript,
  ...base,
  {
    // Seed data is fixture code, like the test factories.
    files: ['scripts/seed/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
];

export default config;
