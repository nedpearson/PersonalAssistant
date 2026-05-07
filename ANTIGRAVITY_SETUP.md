# Antigravity Setup — LifeFlow AI

## Prerequisites

- **Node.js** 20+ (LTS recommended)
- **pnpm** 9+ (`npm install -g pnpm`)
- **PostgreSQL** (local or Replit/Supabase/Neon hosted)
- **macOS** with Xcode 16+ (for iOS builds only)

## Quick Start (Windows / macOS / Linux)

```bash
# 1. Clone the repo
git clone https://github.com/nedpearson/PersonalAssistant.git LifeFlowAI
cd LifeFlowAI

# 2. Install dependencies
pnpm install

# 3. Copy environment config
cp .env.example .env
# Edit .env with your DATABASE_URL, JWT_SECRET, AI_API_KEY, etc.

# 4. Generate database client
pnpm db:generate

# 5. Push schema to database (or run migrations)
pnpm db:push

# 6. Start development
pnpm dev            # Starts API server + web app
pnpm dev:server     # API server only
pnpm dev:web        # Web app only (Vite)
pnpm dev:mobile     # Expo mobile app
```

## Available Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start API server + web app concurrently |
| `pnpm dev:web` | Start Vite dev server for web |
| `pnpm dev:mobile` | Start Expo dev server for mobile |
| `pnpm dev:server` | Start API server (build + run) |
| `pnpm build` | Typecheck + build all packages |
| `pnpm build:web` | Build web app only |
| `pnpm build:server` | Build API server only |
| `pnpm typecheck` | Run TypeScript checks across all packages |
| `pnpm lint` | Check formatting with Prettier |
| `pnpm lint:fix` | Auto-fix formatting |
| `pnpm db:generate` | Generate Drizzle ORM client from schema |
| `pnpm db:migrate` | Run pending database migrations |
| `pnpm db:studio` | Open Drizzle Studio (DB browser) |
| `pnpm db:push` | Push schema changes to database |
| `pnpm start` | Production start (API server) |
| `pnpm mobile:prebuild` | Generate native iOS project |
| `pnpm mobile:eas-build` | Build iOS app via EAS |
| `pnpm clean` | Clean all build artifacts |

## Project Structure

```
LifeFlowAI/
├── artifacts/
│   ├── api-server/      # Express + TypeScript backend
│   ├── web/             # React + Vite + TailwindCSS frontend
│   ├── mobile/          # Expo + React Native mobile app
│   │   ├── plugins/
│   │   │   ├── ios/     # Native iOS Swift files (Siri App Intents)
│   │   │   └── withLifeFlowSiri.js  # Expo config plugin
│   │   └── native/     # JS-side native module wrappers
│   └── mockup-sandbox/  # UI mockup sandbox
├── lib/
│   ├── db/              # Drizzle ORM schema + migrations
│   ├── api-client-react/# Generated TanStack Query hooks
│   ├── api-spec/        # OpenAPI specification
│   ├── api-zod/         # Generated Zod validators
│   ├── shared/          # Shared types and utilities
│   └── integrations*/   # OpenAI integration packages
├── docs/                # Technical documentation
├── scripts/             # Build and utility scripts
├── .env.example         # Environment template
└── pnpm-workspace.yaml  # Monorepo workspace config
```

## Windows-Specific Notes

1. **lightningcss**: The `lightningcss-win32-x64-msvc` package is listed as a devDependency in the mobile package for Windows compatibility.
2. **Shell scripts**: All npm scripts use cross-platform syntax. The `sh`-based preinstall script has been removed.
3. **Path separators**: All code uses forward slashes or `path.join()` for cross-platform compatibility.

## Connecting to Replit Database

If you're still using the Replit PostgreSQL database for development:

1. Go to the Replit project → Secrets
2. Copy the `DATABASE_URL` value
3. Paste it into your local `.env` file
4. Replit databases are accessible from external connections

## Mobile Development

### Expo Go (Quick Testing)
```bash
pnpm dev:mobile
# Scan the QR code with Expo Go on your phone
```

### iOS Build (Real Device)
```bash
# Generate native Xcode project (requires macOS)
pnpm mobile:prebuild

# Open in Xcode
open artifacts/mobile/ios/*.xcworkspace

# Or build via EAS
pnpm mobile:eas-build
```

## Antigravity Workflow

When making changes in Antigravity:

1. **Always inspect existing code first** — don't assume file contents
2. **Modify actual repo files** — all code lives in `artifacts/` and `lib/`
3. **Run `pnpm typecheck`** after changes to verify type safety
4. **Test with `pnpm dev`** before committing
5. **Use `pnpm build`** to verify production build works
