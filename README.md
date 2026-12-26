# Family Hub (v25)

Includes:
- Cycle-safe `profile.html` (fixed `safeLoadClans` / `safeSlugify` / `safeSaveClans` / `safeOtpGate` self-recursion)
- Paginated, debounced `index.html` directory
- Clan & sub-clan creation on `profile.html` and `clans.html`

## Scaling to 10 Lakh (1,000,000) Users
Browser `localStorage` is capped (~5-10 MB) and cannot hold 1,000,000 profiles without freezing. For 10 lakh users, connect this frontend to:
1. **PostgreSQL + Indexed B-Trees** (`email`, `clan_id`, `parent_id`) + cursor pagination (`LIMIT 25`)
2. **Redis** for hot profile/relationship cache & rate limiting
3. **CDN + Object Storage** (S3/R2) for avatars/photos
