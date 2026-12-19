/**
 * Component and screen tests (jest-expo + React Native Testing Library).
 * pnpm keeps packages under node_modules/.pnpm, so the allow-list matches
 * both the store folder and the package folder.
 */
const transpiled = [
  '(jest-)?react-native',
  '@react-native(-community)?',
  'expo(nent)?',
  '@expo(nent)?',
  '@expo-google-fonts',
  'expo-[a-z-]+',
  'react-navigation',
  '@react-navigation',
  'react-native-[a-z-]+',
  'lucide-react-native',
  '@gorhom',
  '@shopify',
  '@tanstack',
  'standard-navigation',
].join('|');

/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: ['<rootDir>/src/**/*.test.ts?(x)'],
  moduleNameMapper: {
    // The package's react-native entry is .mjs, which Jest does not transform.
    '^lucide-react-native$':
      '<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js',
    '^@/test/(.*)$': '<rootDir>/src/test/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [`node_modules/(?!(?:\\.pnpm/)?(${transpiled}))`],
};
