import { getApiApp } from '@/server/runtime';

// The whole API (mobile app, webhooks, jobs) is a Hono app mounted under /api.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handle = (request: Request) => getApiApp().fetch(request);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
