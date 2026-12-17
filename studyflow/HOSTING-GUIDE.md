# StudyXL.in — beginner hosting checklist

Follow this in order. You need the domain you already purchased, a GitHub account, a Cloudflare account and a Supabase account.

## A. Create the database and login system
1. Visit https://supabase.com and create a new project. Choose a strong database password and save it somewhere private.
2. Wait for the database to finish provisioning.
3. In the project, open **SQL Editor → New query**.
4. Open `supabase/migrations/202612170001_studyxl.sql` from this project, copy all its contents, paste into the SQL Editor, and click **Run**.
5. Open **Project Settings → API**. Copy the **Project URL** and the **publishable key** (or legacy `anon` key). Never copy the `service_role` key into the website.
6. Open **Authentication → URL Configuration**. For now, you can set the Site URL to the temporary Cloudflare Pages URL after the first deployment. Add that URL to Redirect URLs.
7. Open **Authentication → Providers → Email**. Keep email/password enabled. For a public launch, configure a custom SMTP provider so verification and password-reset emails can reliably reach students. Supabase's built-in mail service is for limited testing.

## B. Put the project on GitHub
1. Extract `StudyXL.in-v1.1.0.zip` on your computer.
2. Create a new private GitHub repository named `studyxl`.
3. Upload the extracted project files and folders to the repository root. `package.json`, `index.html`, `src/`, and `supabase/` must be at the root level, not inside an extra nested folder.
4. Do not upload `.env.local`, passwords, or any service-role key. `.gitignore` is included to protect local environment files.

## C. Deploy the website on Cloudflare Pages (free static hosting)
1. Visit https://dash.cloudflare.com and sign in.
2. Open **Workers & Pages → Create application → Pages → Connect to Git**.
3. Connect GitHub and choose the `studyxl` repository.
4. Configure the build:
   - Framework preset: **Vite** (if shown)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory: `/` (repository root)
5. Before deploying, add these environment variables in the Pages build configuration:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase publishable/anon key
6. Click **Save and Deploy**. Wait for the build to finish. Cloudflare will give you a `*.pages.dev` preview address.
7. Open the preview address and create a test student account. Confirm that email verification, sign-in, task creation, sign-out and sign-in again work.

## D. Connect studyXL.in
1. In Cloudflare Pages, open your project → **Custom domains → Set up a custom domain**.
2. Enter `studyxl.in` and follow the DNS instructions shown by Cloudflare. If your domain is registered elsewhere, update the DNS records at that registrar exactly as Cloudflare instructs. Do not guess the record values.
3. Wait for DNS and HTTPS certificate provisioning. Test `https://studyxl.in` and `https://www.studyxl.in` if you configure both.
4. Return to Supabase → **Authentication → URL Configuration**. Set Site URL to `https://studyxl.in` and add `https://studyxl.in/**` to Redirect URLs. Add your `pages.dev` preview URL too if you still use previews.

## E. Give yourself and other trusted people admin access
1. Open StudyXL.in and create your own account normally.
2. In Supabase, open **Authentication → Users** and copy your account UUID.
3. Open **SQL Editor** and run this, replacing the placeholder with your UUID:
   ```sql
   update public.profiles
   set role = 'admin'
   where id = 'PASTE-YOUR-USER-UUID-HERE';
   ```
4. Sign out of StudyXL.in and sign back in. The **Admin panel** option will appear in the sidebar.
5. Repeat the same SQL for each trusted administrator's UUID. Never give admin access to ordinary students.

## F. Test before inviting 1,000 students
- Create two separate student accounts in two browsers/incognito sessions.
- Add different tasks to each account; verify the data never crosses between accounts.
- Sign out/in and test cross-device sync.
- Test exam creation, task completion, focus timer, calendar, export/import and password reset.
- Test admin login and confirm a student account cannot see the Admin panel or call admin reporting functions.
- Test email verification on Gmail and at least one other email provider.
- Check Supabase database, egress, auth and project status usage dashboards.
- Publish a Privacy Policy, Terms of Use and contact/support email before public onboarding.

## Free-tier reality
Cloudflare Pages free tier supports up to 500 builds/month and 100 custom domains per project. Supabase Free currently includes 50,000 monthly active users, 500 MB database, 5 GB uncached egress plus 5 GB cached egress, and free projects can pause after one week of inactivity. These are quotas, not a capacity guarantee. 1,000 registered students can be a reasonable MVP target, but simultaneous traffic, sync frequency and data growth must be measured. The `studyxl.in` domain renewal remains payable to your registrar.
