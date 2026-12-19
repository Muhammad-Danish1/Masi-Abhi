import { base } from '@masi/config/eslint/base';
import expo from 'eslint-config-expo/flat.js';

/** Expo's React Native rules, then the shared Masi TypeScript rules. */
export default [
  { ignores: ['.expo/**', 'dist/**', 'android/**', 'ios/**', 'expo-env.d.ts'] },
  ...expo,
  ...base,
  // Explicit version: eslint-plugin-react's auto-detect uses an API ESLint 10 removed.
  { settings: { react: { version: '19.3' } } },
  // Jest module factories must use require() (they run before imports).
  {
    files: ['jest.setup.ts', 'jest.config.js', '**/*.test.ts', '**/*.test.tsx'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
];
