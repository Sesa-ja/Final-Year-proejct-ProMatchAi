# ProMatchAI Deployment

This project deploys in two parts:

1. Supabase backend: database migrations, storage policies, Edge Function.
2. Frontend: Vite static app hosted on Vercel, Netlify, or another static host.

## 1. Supabase Backend

Install and log in to the Supabase CLI:

```powershell
npm install -g supabase
supabase login
```

Link the project:

```powershell
supabase link --project-ref zhchxnkqqxjrqieyqxco
```

Push database migrations:

```powershell
supabase db push
```

Deploy the Edge Function:

```powershell
supabase functions deploy make-server-215f50be
```

Set required Edge Function secrets:

```powershell
supabase secrets set SUPABASE_URL=https://zhchxnkqqxjrqieyqxco.supabase.co
supabase secrets set SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
supabase secrets set OPENAI_API_KEY=YOUR_OPENAI_API_KEY
supabase secrets set OPENAI_ASSISTANT_MODEL=gpt-5.2
supabase secrets set OPENAI_TRANSLATION_MODEL=gpt-5.2
supabase secrets set ADMIN_REGISTRATION_CODE=YOUR_ADMIN_REGISTRATION_CODE
```

## 2. Frontend Environment Variables

Set these in your hosting provider:

```text
VITE_SUPABASE_URL=https://zhchxnkqqxjrqieyqxco.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
VITE_SUPABASE_FUNCTION_URL=https://zhchxnkqqxjrqieyqxco.supabase.co/functions/v1/make-server-215f50be
VITE_ADMIN_REGISTRATION_CODE=YOUR_ADMIN_REGISTRATION_CODE
VITE_APP_URL=https://YOUR_DEPLOYED_DOMAIN
```

Never put the Supabase service role key or OpenAI API key in frontend variables.

## 3. Vercel Deployment

This repo includes `vercel.json`.

Settings:

```text
Framework Preset: Vite
Build Command: npm run build
Output Directory: build
Install Command: npm install
```

After deployment, update:

```text
VITE_APP_URL=https://YOUR_VERCEL_DOMAIN
```

Then redeploy.

## 4. Netlify Deployment

This repo includes `netlify.toml`.

Settings:

```text
Build command: npm run build
Publish directory: build
```

After deployment, update:

```text
VITE_APP_URL=https://YOUR_NETLIFY_DOMAIN
```

Then redeploy.

## 5. Supabase Auth URLs

In Supabase Dashboard:

```text
Auth -> URL Configuration
```

Set:

```text
Site URL: https://YOUR_DEPLOYED_DOMAIN
```

Add redirect URLs:

```text
https://YOUR_DEPLOYED_DOMAIN
https://YOUR_DEPLOYED_DOMAIN/dashboard/login
https://YOUR_DEPLOYED_DOMAIN/dashboard/signup
https://YOUR_DEPLOYED_DOMAIN/employer/login
https://YOUR_DEPLOYED_DOMAIN/employer/signup
https://YOUR_DEPLOYED_DOMAIN/admin/login
https://YOUR_DEPLOYED_DOMAIN/reset-password
http://localhost:3003
http://localhost:3003/dashboard/login
http://localhost:3003/dashboard/signup
http://localhost:3003/employer/login
http://localhost:3003/employer/signup
http://localhost:3003/admin/login
http://localhost:3003/reset-password
```

## 6. Google OAuth

In Google Cloud OAuth client settings, add production origins:

```text
https://YOUR_DEPLOYED_DOMAIN
```

Keep the Supabase callback URL:

```text
https://zhchxnkqqxjrqieyqxco.supabase.co/auth/v1/callback
```

If your Google client secret was shown in a screenshot or shared anywhere, rotate it in Google Cloud and update Supabase.

## 7. Final Checks

Run locally before deploying:

```powershell
npm run build
```

After deployment, test:

- Email/password signup and login
- Google OAuth signup/login
- Refugee profile onboarding
- Employer/admin login
- Admin partners tab
- AI Assistant support escalation
- Course enrollment and refugee verification
