import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Workspace packages ship TypeScript sources; Next compiles them.
  transpilePackages: [
    '@masi/api-client',
    '@masi/contracts',
    '@masi/core',
    '@masi/i18n',
    '@masi/ui-tokens',
  ],
  // Keep the native Postgres driver out of the bundle.
  serverExternalPackages: ['postgres'],
};

export default nextConfig;
