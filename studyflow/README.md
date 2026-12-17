# StudyXL.in — Student productivity platform

A responsive React + TypeScript + Vite student workspace with task planning, exam countdowns, Pomodoro focus sessions, calendar, progress, student authentication, per-account cloud sync, and a role-gated multi-admin panel.

## Stack
- React 18 + TypeScript + Vite
- Supabase Auth (email/password) and Postgres with Row Level Security
- Cloud workspace stored per authenticated user in `public.student_data`
- Static frontend deployable on Cloudflare Pages or Vercel

## Run locally
1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env.local` and fill the Supabase project URL and publishable/anon key.
3. Run `npm install` then `npm run dev`.
4. Run `npm run build` to validate the production build.

## Supabase setup
1. Create a Supabase project at https://supabase.com/dashboard.
2. Open **SQL Editor**, paste and run `supabase/migrations/202612170001_studyxl.sql`.
3. In **Project Settings → API**, copy the Project URL and publishable (or legacy anon) key into the hosting environment variables. Never expose the `service_role` key in frontend code.
4. In **Authentication → URL Configuration**, set the production Site URL to `https://studyxl.in` and add `https://studyxl.in/**` and your preview URL patterns to Redirect URLs.
5. For a smooth launch, configure SMTP/custom email provider before enabling public registrations; Supabase's default email service is rate-limited.
6. Create your first account through the site. To grant admin access, find that account's UUID in **Authentication → Users**, then run in SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where id = 'PASTE-USER-UUID-HERE';
   ```
   Repeat for every trusted administrator. Never make admin role self-editable or expose the service-role key.

## Free hosting: Cloudflare Pages
1. Push this folder to a GitHub repository (do not commit `.env.local`).
2. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git.
3. Select the repository and set build command `npm run build`, build output directory `dist`.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under Settings → Environment variables for Production and Preview.
5. Deploy. Add `studyxl.in` under Custom domains and follow Cloudflare's DNS instructions. Keep the domain registered at your registrar; hosting can be free but the domain renewal is not.
6. Add the final domain to Supabase Auth URL Configuration and redeploy if needed.

Alternative: Vercel's free Hobby plan can deploy the same Git repository using the Vite preset and the same environment variables. Check provider terms and current quotas before launch; free tiers and limits can change.

## Admin panel
The Admin panel appears only when the signed-in user's `profiles.role` is `admin`. It shows registered student count, workspace count, total tasks, and a student directory. Admin reporting is guarded by database functions that verify the caller's admin role. It intentionally does not expose students' private task contents.

## Capacity and operational notes
- The app uses one JSONB workspace row per student and syncs changes to Supabase. This is suitable as a low-cost MVP, but load-test before a large public launch and consider normalised task/exam/session tables as usage grows.
- 1,000 registered users is not the same as 1,000 simultaneous active users. Actual capacity depends on database compute, request volume, email limits, storage and provider quotas. No free tier can guarantee unlimited users or uptime.
- Configure email verification, SMTP, backups, abuse/rate controls and privacy/terms pages before inviting the public. Monitor Supabase usage and set billing/usage alerts.
- Data is private per account through Row Level Security. The browser stores a local backup cache; cloud data is the source for cross-device sync.
- This release is a responsive web app. It does not create native phone home-screen widgets or push reminders in every browser.
