# Emulator E2E (Maestro)

Runs on the Android emulator against the local API (`pnpm dev` in apps/web on :3000,
the emulator reaches it at 10.0.2.2) and a seeded database (`pnpm db:reset`).

```bash
# First build (dev client), Metro on its own port so other projects' Metro on 8081 keeps running
npx expo run:android --port 8082
npx expo start --dev-client --port 8082
maestro test .maestro/module1 --test-output-dir .maestro/.out
```

Screenshots land in `.maestro/.out`. Flows clear app state first; the emulator itself
is never wiped or restarted.
