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

`backend/database/schema.sql` initializes the account, academic catalog, faculty, accreditation, and scorecard tables. The application applies migrations when it first connects, including the LEMU migration. Its annual student records are stored in `licensure_students` and their examination attempts in `licensure_attempts`. Both dashboards and CSV reports calculate passing percentage as passers divided by takers, including takers with pending results in the denominator. Pending results make the calculation provisional. A period with zero takers has no passing percentage.

On upgrade, the migration disables former department logins and retains their account IDs for audit history. It keeps the original request, submission, and board exam rows as historical sources. If an identified student has multiple legacy rows for the same program, year, and schedule, the new register uses the most recent finalized outcome when available. Unverified legacy outcomes enter the register as pending. The migration carries forward student details, available photos, and evidence. LEMU can correct missing historical years and student IDs. VPAA can create a LEMU account in **User Management**.

The LEMU dashboard opens to student and examination record management. LEMU can open examination lists by academic program and schedule, edit the roster or outcome from a student profile, and archive or restore an examination outcome. Archived outcomes keep their profile, evidence, and audit history and are excluded from active reports.

LEMU can import UTF-8 CSV or Excel `.xlsx` files using the templates on the student and exam pages. Each exam import applies to one program and schedule. Enter the officially assigned examinee number as text, including leading zeros. Passer imports match existing takers by examinee number, program, examination year, and schedule. Use **Preview import** to review unmatched rows before committing. Verified takers who are still pending can be marked Failed using **Finalize official results** after LEMU confirms the list is complete.

IQA manages academic-year faculty profiles and accreditation-year records. **Carry faculty forward** copies profiles and qualifications into a later academic year and skips faculty already recorded in that year. Faculty imports use the template and the catalog IDs available from the form. IQA can attach supporting PDFs to accreditation records, up to 5 MB per submission. Both IQA and VPAA can export filtered faculty and accreditation reports.

The annual records migration preserves legacy records. It uses the calendar year of the application date as the starting year for legacy faculty profiles and uses available validity dates or the existing update date to assign legacy accreditation years. IQA can verify or correct these inferred years. Faculty records without an application date remain visible under **All Faculty Records** with the year unassigned. IQA can review flagged historical duplicates, which are excluded from VPAA and official totals. Existing examination attempts without an official number are flagged for verification.

Open records screens check for committed changes every five seconds and when the page regains focus. Record deletions are audited and excluded from new reports and active calculations. VPAA decision checks use the latest database revision and refresh earlier AI briefings when their source records change.

For a native PHP installation such as XAMPP, enable the `pdo_pgsql`, `mbstring`, `simplexml`, and `zip` extensions. Set `upload_max_filesize` to at least 5 MB and `post_max_size` above that limit to support the full PDF upload size.

## 4. Backend

The PHP connection uses PDO with PostgreSQL and reads `DATABASE_URL` (or `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`). For Neon, include `sslmode=require` in the connection string. `GET /api/health.php` checks database connectivity. `POST /api/auth.php` signs in an account, while `GET /api/auth.php` returns the active session. `/api/dashboard.php` serves role-specific summaries and accepts new institutional scorecard measures from VPAA. `/api/workspace.php` serves faculty, accreditation, user management, and decision support. `/api/licensure.php` serves licensure reports and activity for VPAA and LEMU and accepts record changes and imports from LEMU.

To provision the initial VPAA account after the database schema has been applied, set `VPAA_EMAIL` and `VPAA_PASSWORD` in the process environment and run `php /var/www/app/bin/create_vpaa_account.php` in the app container. The script stores a password hash, creates only a VPAA role account, and leaves an existing account unchanged.

To provision `lemu@zppsu.edu.ph`, set `LEMU_PASSWORD` in the process environment and run `php /var/www/app/bin/create_lemu_account.php` in the updated app container. The script stores a password hash and can update the existing LEMU login for that address.

The account migration also updates databases that still have the QIA role. To provision an IQA account, set `IQA_EMAIL` and `IQA_PASSWORD` (at least 6 characters) in the process environment. Optionally set `IQA_DISPLAY_NAME`. Then run `php /var/www/app/bin/create_iqa_account.php` in the app container. A VPAA can also create an IQA account from User Management. IQA accounts can manage university-wide faculty and qualification records and accreditation by program and campus, including extension campuses.

## 5. Frontend and integration

The Vite frontend uses React, Bootstrap, and a small custom stylesheet. In production, API requests use same-origin `/api` URLs; `frontend/vercel.json` proxies those requests to Render so the session cookie remains first-party in mobile browsers. Do not set `VITE_API_BASE_URL` on Vercel. During local development the Vite proxy forwards `/api` to the local Docker app. The PHP API allows credentialed CORS requests only from origins listed in `FRONTEND_ORIGINS`.

### Gmail password reset

On the sign-in page, select **Forgot password?**, enter your portal email, and select **Send code**. Enter the six-digit code from your inbox on the same recovery screen and choose a new password. The configured Gmail or Google Workspace mailbox sends the code to the account's registered address. Each code expires after 10 minutes or five incorrect guesses. Completing the reset signs out existing sessions and clears all outstanding codes for that account. The API applies the password reset migration when it connects to the database.

1. Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) in your Google Cloud project. Configure OAuth consent for the sender account and create a Web application OAuth client. Add `https://developers.google.com/oauthplayground` as an authorized redirect URI.
2. In [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/), open settings and select **Use your own OAuth credentials**. Enter the client ID and secret, authorize `https://www.googleapis.com/auth/gmail.send` as the sender mailbox, and exchange the authorization code for a refresh token. For ongoing use, configure the Google consent screen for production or use an eligible internal Workspace project. External apps in Testing usually receive refresh tokens that expire after seven days. [Google's OAuth token expiration rules](https://developers.google.com/identity/protocols/oauth2#expiration)
3. Set `GMAIL_SENDER_EMAIL`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN` in the backend environment. For Render, set them in the `zppsu-api` service's **Environment** settings and deploy. For Docker Compose, use the project `.env` and run `docker compose up -d --build`. For XAMPP, set the variables in Apache's environment, confirm that PHP cURL is enabled, and restart Apache. Keep the client secret and refresh token in the backend environment.

### S.Y. 2025–2026 campus catalog and Demo Data

The catalog migration uses the university’s S.Y. 2025–2026 Courses Offered poster. It includes 40 campus and program offerings and stores majors against the campus that offers them. LEMU entry uses the eligibility sources in the catalog. These include the [PRC–CHED teacher licensure guidelines](https://www.prc.gov.ph/index.php/node/8115), the [PRC civil engineering law](https://www.prc.gov.ph/uploaded/documents/CIVIL%20ENGINEERING%20LAW.pdf), and [MARINA’s recognized maritime institution list](https://stcw.marina.gov.ph/wp-content/uploads/2025/05/List%20of%20MHEIs%20as%20of%2016%20May%202025.pdf). Individual examinees still need to satisfy the licensing authority’s requirements.

To start a separate local database and populate the fictional roster and examination records:

```sh
docker compose -p zppsu-campus-demo -f docker-compose.campus-demo.yml up --build -d
docker compose -p zppsu-campus-demo -f docker-compose.campus-demo.yml exec app php /var/www/app/bin/seed_demo_data.php
```

Use the generated password with the demo VPAA, IQA, or LEMU account shown by the seeder at [the local portal](http://localhost:8087/). Each campus and program roster has ten assignments. The demo includes passing and failing outcomes for each verified exam choice. Accreditation entries start as Unverified until documented by IQA. The demo server listens only on localhost and uses its own PostgreSQL volume.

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

VPAA reviewers can select a reporting year to compare pending examination results, year-to-year licensure performance, and faculty and accreditation record coverage. Choose the findings to include, then click **Generate AI briefing**. The briefing summarizes the selected findings and suggests a check for each one. Gemini uses aggregate observations to choose the lead finding and select checks from options supplied by the portal. The summary uses the portal's recorded counts, and the suggested checks link to the source records. VPAA reviews the draft against the source records before approving the briefing. The portal uses its rule-based action plan if Gemini is unavailable or returns an invalid response.

Annual checks use the dates on their source records. Faculty checks use applications or qualification completions in the selected year. Accreditation checks use campus offerings documented by accreditation dates or board exam graduation records for that year. **All years** includes records across reporting periods, including historical accreditation. Licensure trends compare consecutive examination years with finalized results.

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
