# ProMatchAI

ProMatchAI is a mobile-first web application that helps refugees and job seekers build employability profiles, discover relevant jobs and apprenticeships, track applications, and access learning resources. It also includes employer/admin workflows for managing opportunities, reviewing applicants, shortlisting candidates, and viewing platform analytics.

The project is built as a Vite + React application with a Supabase Edge Function backend and a Capacitor Android wrapper.

## Features

- Multilingual onboarding for refugees, job seekers, students, professionals, and employers
- Profile creation with skills, education, experience, languages, interests, and work preferences
- AI-style job and candidate matching based on skills, profile completeness, interests, and opportunity data
- Job browsing, applications, application status tracking, and notifications
- Learning tab with course progress, certificates, and profile achievement signals
- Employer/admin panel for job, course, applicant, shortlist, and application management
- Mobile-focused UI with a dedicated mobile demo mode
- Supabase Edge Function API for users, jobs, courses, applications, analytics, and recommendations
- Capacitor Android project for mobile packaging

## Technology Stack

- React 18
- TypeScript
- Vite
- Tailwind CSS 4
- Radix UI component primitives
- Lucide React icons
- Supabase Edge Functions
- Hono for backend routing
- Capacitor for Android builds

## Project Structure

```text
.
|-- src/
|   |-- App.tsx                         # Main app shell and screen navigation
|   |-- main.tsx                        # React entry point
|   |-- components/                     # User, admin, AI, mobile, and UI components
|   |-- utils/                          # Matching, recommendations, notifications, translations
|   |-- styles/                         # Global styling
|   `-- supabase/functions/server/      # Supabase function source mirror
|-- supabase/
|   |-- config.toml
|   `-- functions/make-server-215f50be/ # Deployed Edge Function source
|-- android/                            # Capacitor Android project
|-- figures/                            # Architecture and report figures
|-- ARCHITECTURE_MAP.md                 # Detailed architecture notes
|-- ProMatchAI_Academic_Project_Report.md
|-- ProMatchAI_Mathematical_Models.md
`-- ProMatchAI_Visual_Assets_Guide.md
```

## Getting Started

### Prerequisites

- Node.js
- npm
- Supabase CLI, if you want to run or deploy the backend locally
- Android Studio, if you want to build the Android app

### Install Dependencies

```bash
npm install
```

### Run the Web App

```bash
npm run dev
```

The Vite dev server is configured to run on:

```text
http://127.0.0.1:3003
```

### Mobile Demo Mode

To open the mobile UI demo, add the demo query parameter:

```text
http://127.0.0.1:3003/?demo=mobile
```

### Build for Production

```bash
npm run build
```

The production build is written to the `build/` directory.

## Android Build Notes

The Capacitor config uses `build/` as the web output directory:

```json
{
  "appId": "com.example.myapp",
  "appName": "MyApp",
  "webDir": "build"
}
```

To refresh the Android project after a web build:

```bash
npm run build
npx cap sync android
```

Then open or build the Android project from Android Studio.

## Backend And Deployment

The backend is implemented as a Supabase Edge Function using Hono. The deployed function folder is:

```text
supabase/functions/make-server-215f50be
```

The frontend builds the API URL from `src/utils/supabase/info.tsx`:

```ts
https://{projectId}.supabase.co/functions/v1/make-server-215f50be
```

Main backend capabilities include:

- User CRUD
- Job CRUD
- Course CRUD
- Application CRUD and status updates
- Analytics aggregation
- Recommendation and shortlist persistence endpoints

The production-ready path now uses Supabase Auth plus relational tables and Row Level Security. Apply the migration before deploying the function:

```bash
supabase db push
```

Set these Edge Function secrets in Supabase:

```bash
supabase secrets set SUPABASE_URL=https://your-project-id.supabase.co
supabase secrets set SUPABASE_ANON_KEY=your-public-anon-key
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
supabase secrets set ADMIN_REGISTRATION_CODE=change-this-admin-code
```

Deploy the function:

```bash
supabase functions deploy make-server-215f50be
```

Create a local `.env` from `.env.example` and set:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_SUPABASE_FUNCTION_URL
VITE_ADMIN_REGISTRATION_CODE
```

`localStorage` is now only a cache/offline convenience for legacy screens. Supabase Auth sessions and the Supabase-backed API are the authority for users, jobs, courses, applications, shortlists, and analytics.

For more detail, see `src/BACKEND_DOCUMENTATION.md`.

## Available Scripts

```bash
npm run dev      # Start the Vite development server
npm run build    # Build the production web app
```

## Important Notes

- Supabase Auth is used for refugee, employer, and admin accounts.
- Row Level Security policies live in `supabase/migrations/202605100001_production_auth_schema.sql`.
- Some larger legacy screens still keep local cache copies for offline-friendly UX, but backend writes are authenticated.
- The `src/utils/supabase/info.tsx` file is a fallback for generated Supabase values; prefer `.env` values for deployment.
- The package metadata still uses the original generated project name, but the application and documentation refer to the project as ProMatchAI.

## Additional Documentation

- `ARCHITECTURE_MAP.md` - system architecture and module responsibilities
- `src/BACKEND_DOCUMENTATION.md` - Supabase API and backend behavior
- `ProMatchAI_Mathematical_Models.md` - matching and recommendation model notes
- `ProMatchAI_Academic_Project_Report.md` - academic project report
- `ProMatchAI_Visual_Assets_Guide.md` - figure and visual asset guidance
