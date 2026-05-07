# Production Checklist — LifeFlow AI

## Environment
- [ ] `DATABASE_URL` points to production PostgreSQL
- [ ] `JWT_SECRET` is a strong random 256-bit key
- [ ] `ENCRYPTION_KEY` is a strong random 256-bit key
- [ ] `SESSION_SECRET` is unique per environment
- [ ] `AI_API_KEY` is set and has sufficient quota
- [ ] `GOOGLE_CONNECTOR_OWNER_USER_ID` matches the production user
- [ ] All secrets are in the hosting platform's secret manager (not `.env` files)
- [ ] `APP_URL` and `API_URL` point to production domains
- [ ] `EXPO_PUBLIC_API_URL` points to production API

## Database
- [ ] All migrations have been run (`pnpm db:push` or `pnpm db:migrate`)
- [ ] Database has appropriate indexes
- [ ] Connection pooling is configured
- [ ] Backups are scheduled
- [ ] SSL connections enforced

## Backend
- [ ] `pnpm build:server` succeeds with zero errors
- [ ] `pnpm typecheck` passes
- [ ] Rate limiting is configured on all public endpoints
- [ ] CORS allows only production domains
- [ ] All routes have proper auth middleware
- [ ] Error responses don't leak stack traces in production
- [ ] Request body size limits are appropriate
- [ ] Health check endpoint (`/api/health`) responds

## Frontend (Web)
- [ ] `pnpm build:web` succeeds
- [ ] All pages render without console errors
- [ ] No placeholder/dummy data visible
- [ ] All forms validate properly
- [ ] Loading states shown for async operations
- [ ] Error states shown for failed requests
- [ ] Mobile responsive design works

## Mobile (iOS)
- [ ] `expo prebuild --platform ios` succeeds
- [ ] Xcode build succeeds
- [ ] App runs on physical device
- [ ] Siri intents register (visible in Shortcuts app)
- [ ] Deep links work (all `lifeflow://` paths)
- [ ] Push notifications received
- [ ] Camera/photo picker works
- [ ] Location services work for navigation

## Siri Integration
- [ ] Auth token persists in App Group UserDefaults
- [ ] "Add [item] to LifeFlow" creates grocery item
- [ ] "What's my day" returns daily briefing
- [ ] Destructive actions require 2-step confirmation
- [ ] DoorDash orders create drafts only (never auto-checkout)
- [ ] All 20 App Intents respond with spoken replies
- [ ] Deep links open correct app screens

## Security
- [ ] No hardcoded secrets in source code
- [ ] No secrets in client-side bundles
- [ ] JWT tokens expire appropriately
- [ ] HTTPS enforced on all endpoints
- [ ] SQL injection prevented (using Drizzle parameterized queries)
- [ ] XSS prevented (React auto-escaping)
- [ ] CSRF protection on state-changing endpoints
- [ ] Auth tokens stored in secure storage (Keychain on iOS)

## Monitoring
- [ ] Application logs are captured
- [ ] Error tracking (Sentry) configured
- [ ] Uptime monitoring configured
- [ ] Database query performance monitored
- [ ] AI API usage tracked (token consumption)

## Deployment
- [ ] CI/CD pipeline configured
- [ ] Staging environment available
- [ ] Rollback procedure documented
- [ ] DNS configured for production domain
- [ ] SSL certificate provisioned
