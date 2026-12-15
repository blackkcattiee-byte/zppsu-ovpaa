# ZPPSU KPI and Institutional Records System

A single-repository starter for the ZPPSU records and KPI system. Vercel serves the React frontend, Render serves the PHP API, and Neon hosts PostgreSQL.

## 1. Folder structure

```text
.
├── backend/
│   ├── Dockerfile
│   ├── database/schema.sql
│   ├── public/api/{auth.php,dashboard.php,health.php,items.php}
│   └── src/{bootstrap.php,db.php}
├── frontend/
│   ├── src/{App.jsx,main.jsx,style.css}
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── .dockerignore
├── .env.example
├── Dockerfile
└── render.yaml
```

## 2. Local setup

Install Docker Desktop and Git. Create a Neon database, then copy `.env.example` to `.env` and put your Neon connection string in `DATABASE_URL`. In the project root:

```sh
docker compose up --build
```

Open <http://localhost:8081>. The Neon database is configured through `DATABASE_URL` in the project root `.env`. The API health endpoint is <http://localhost:8081/api/health.php>.

For frontend-only development, run `cd frontend && npm install && npm run dev`; Vite proxies `/api` to `http://localhost:8081`.

## 3. Database model

`backend/database/schema.sql` creates tables for campuses, departments, programs and campus offerings, accounts, faculty and qualifications, program accreditation, institutional scorecards, KPI requests, and board exam records. It seeds the six campuses, nine academic units, and the seven board exam programs named in the project brief. Accreditation is recorded per campus/program so extension offerings can have separate levels. Faculty records distinguish regular and visiting appointments and can hold multiple degrees. The scorecard stores each indicator's target, actual, unit, and academic year.

The full program catalog from the brief still needs to be loaded, including each program's campus offerings. The initial schema deliberately keeps those relationships as data rather than hard-coding the entire catalog into application code.

## 4. Backend

The PHP connection uses PDO with PostgreSQL and reads `DATABASE_URL` (or `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`). For Neon, include `sslmode=require` in the connection string. `GET /api/health.php` checks database connectivity. `POST /api/auth.php` signs in an account, while `GET /api/auth.php` returns the active session. VPAA sessions can read the institutional overview through `GET /api/dashboard.php` and add scorecard measures through `POST /api/dashboard.php`. The dashboard shows live faculty, board exam, accreditation, and open KPI request counts. Other sidebar areas are navigation placeholders until their record workflows are implemented.

To provision the initial VPAA account after the database schema has been applied, set `VPAA_EMAIL` and `VPAA_PASSWORD` in the process environment and run `php /var/www/app/bin/create_vpaa_account.php` in the app container. The script stores a password hash, creates only a VPAA role account, and leaves an existing account unchanged.

For an existing database, run `php /var/www/app/bin/migrate_iqa_role.php` once to update existing QIA accounts and the role constraint. To provision an IQA account, set `IQA_EMAIL` and `IQA_PASSWORD` (at least 6 characters) in the process environment; optionally set `IQA_DISPLAY_NAME`. Then run `php /var/www/app/bin/create_iqa_account.php` in the app container. The script stores a password hash, creates an IQA role account, and leaves an existing account unchanged. A VPAA can also create an IQA account from User Management. IQA accounts can manage university-wide faculty and qualification records and accreditation by program and campus, including extension campuses.

## 5. Frontend and integration

The Vite frontend uses React, Bootstrap, and a small custom stylesheet. In production, API requests use same-origin `/api` URLs; `frontend/vercel.json` proxies those requests to Render so the session cookie remains first-party in mobile browsers. Do not set `VITE_API_BASE_URL` on Vercel. During local development the Vite proxy forwards `/api` to the local Docker app. The PHP API allows credentialed CORS requests only from origins listed in `FRONTEND_ORIGINS`.

### Gmail password reset

On the sign-in page, select **Forgot password?**, enter your portal email, and select **Send code**. Enter the six-digit code from your inbox on the same recovery screen and choose a new password. The configured Gmail or Google Workspace mailbox sends the code to the account's registered address. Each code expires after 10 minutes or five incorrect guesses. Completing the reset signs out existing sessions and clears all outstanding codes for that account. The API applies the password reset migration when it connects to the database.

1. Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) in your Google Cloud project. Configure OAuth consent for the sender account and create a Web application OAuth client. Add `https://developers.google.com/oauthplayground` as an authorized redirect URI.
2. In [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/), open settings and select **Use your own OAuth credentials**. Enter the client ID and secret, authorize `https://www.googleapis.com/auth/gmail.send` as the sender mailbox, and exchange the authorization code for a refresh token. For ongoing use, configure the Google consent screen for production or use an eligible internal Workspace project. External apps in Testing usually receive refresh tokens that expire after seven days. [Google's OAuth token expiration rules](https://developers.google.com/identity/protocols/oauth2#expiration)
3. Set `GMAIL_SENDER_EMAIL`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN` in the backend environment. For Render, set them in the `zppsu-api` service's **Environment** settings and deploy. For Docker Compose, use the project `.env` and run `docker compose up -d --build`. For XAMPP, set the variables in Apache's environment, confirm that PHP cURL is enabled, and restart Apache. Keep the client secret and refresh token in the backend environment.

## 6. Deploy to Vercel, Render, and Neon

1. Push this folder as one GitHub repository. Do not commit `.env`.
2. In Vercel, import the repository and set **Root Directory** to `frontend`, build command to `npm run build`, and output directory to `dist`.
3. Keep `frontend/vercel.json` configured to proxy `/api/*` to the Render API. Do not set `VITE_API_BASE_URL` in Vercel; production frontend calls use the same origin automatically.
4. In Render, create a Docker Web Service from the same repository or use the included Blueprint. It uses `backend/Dockerfile` to deploy the PHP API only.
5. Set Render environment variables `DATABASE_URL` to your Neon connection string (including `sslmode=require`) and `FRONTEND_ORIGINS` to the exact Vercel origin, such as `https://your-project.vercel.app`.
6. Deploy the Render API, then redeploy Vercel to activate the same-origin API rewrite.

Vercel proxies API requests through the frontend origin, avoiding third-party session cookies that mobile browsers may block between `vercel.app` and `onrender.com`.

Do not commit real credentials. Set secrets in Render's environment settings. The account and dashboard endpoints use session authentication; the scaffold's remaining endpoints still need role based authorization before they handle real student or employee data. Add schema migrations and configure backups before public launch.

## AI Decision Support

VPAA reviewers can select a reporting year to compare pending student submissions, open and overdue board exam requests, and faculty and accreditation record coverage. Choose the findings to include, then click **Generate AI briefing**. The briefing summarizes the selected findings and suggests a check for each one. Gemini uses aggregate observations to choose the lead finding and select checks from options supplied by the portal. The summary uses the portal's recorded counts, and the suggested checks link to the source records. University staff verify the findings against those records and make official decisions. The chart and action plan use the same record snapshot. The portal uses its rule-based action plan if Gemini is unavailable or returns an invalid response.

Annual checks use the dates on their source records. Faculty checks use applications or qualification completions in the selected year. Accreditation checks use campus offerings documented by accreditation dates or board exam graduation records for that year. **All years** includes records across reporting periods, including historical accreditation. Request and submission review statuses reflect the current workflow.

1. Create an API key in [Google AI Studio](https://aistudio.google.com/api-keys). Keep the key in the backend environment.
2. With Docker Compose, set `GEMINI_API_KEY` in your local `.env` and run `docker compose up -d --build` from the project folder. On Render, set `GEMINI_API_KEY` in the backend service's Environment settings and redeploy. For XAMPP, set it in Apache's backend environment, enable PHP cURL, and restart Apache.
3. Sign in as VPAA, open **Rule-based Decision Support**, and click **Generate AI briefing**.

The default model is `gemini-3.1-flash-lite`. Set `GEMINI_MODEL` to use another compatible Gemini model. Google's free tier has usage limits, and Google may use free-tier inputs and outputs to improve its products. [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)

## Useful commands

```sh
docker compose up --build     # run app and local database
docker compose down           # stop containers
docker compose down -v        # stop and remove local database data
```
