# Client Profile Sheet (React + Supabase)

This project is an interactive client evaluation form based on **1st Step Branding – Client Evaluation System**. Visitors choose a client or employee portal. Clients complete the readiness assessment and Client Profile Sheet; employees sign in to review completed submissions and manage employee accounts when authorized.

When an associate submits the form:
- The full submission is saved to Supabase in `client_profile_submissions`.
- An email copy is sent to your service inbox: `service@1ststepbranding.com`.
- The email and `.xlsx` attachment include the assessment, score breakdown, add-on values, and consultant verification fields.

## Stack

- Frontend: React + Vite
- Backend: Supabase Edge Function
- Email provider: Resend API (used by the Edge Function)
- Scoring engine: Python standard-library module, with a matching JavaScript calculator for live browser results

## Evaluation system implementation

### Workflow

1. Visitors choose the client or employee portal.
2. The client form opens on the 10-question Client Readiness Assessment.
3. The client must answer each question using **0 (Not established)**, **1 (Developing)**, or **2 (Established)** before continuing.
4. The profile form follows, with a business description, goals, and Business/Marketing add-on selections.
5. The page calculates and previews the readiness tier, Customer Score, requested add-on value, and any consultant-entered recommendations.
6. On submission, the complete client and evaluation payload is sent to the existing Supabase Edge Function. It is stored as the submission JSON and included in the email and workbook.
7. Employees can filter completed submissions by date and tier and sort by known value. The displayed known value is the tier program starting price plus requested add-ons; it is not a business valuation or estimated upsell.

The assessment questions cover mission/values, business plan, target market, products/services, marketing/brand, sales process, financial management, operations, registration/compliance, and goals/measurement. Each question's 0/1/2 descriptions are shown to the client so the score has consistent, observable criteria. For example, “Established” means the area is documented and actively used; a missing document alone is not proof that the business has no system.

### Assessment score and tier

The 10 answers are added together for a maximum of 20:

| Score | Preliminary tier | Program | Starting price | Duration |
|---|---|---|---:|---:|
| 0–7 | Silver | Induction & Development | $750 | 30 days |
| 8–14 | Gold | Implementation & Growth | $2,500 | 60 days |
| 15–20 | Platinum | Expansion & Excellence | $6,500 | 90 days |

This is a **preliminary recommendation**, not an automatic final decision. Consultants should account for the client's goals, budget, industry, complexity, and needs when confirming a tier. Tier price is always reported separately from add-on values.

### Customer Score (maximum 10)

The Customer Score describes the completeness and usefulness of information received. It does **not** score business quality, legitimacy, financial stability, or maturity.

| Category | Maximum | Current measurable criteria |
|---|---:|---|
| Business Specificity | 1.5 | A business description of at least 40 characters earns 0.75; 120 or more earns the other 0.75. |
| Business Identity | 1.5 | Company name 0.4; organization type 0.2; website 0.2; city, state, and ZIP together 0.2; exact six-digit 2022 NAICS code or full industry-title match 0.5. |
| Contact Readiness | 1.5 | Contact name 0.5; valid-looking email 0.5; any supplied phone with at least 7 digits 0.5. |
| Add-on Request Clarity | 1.5 | One or more add-ons selected 0.75; goals/context of at least 30 characters 0.75. |
| Context and Consistency | 2.5 | Substantive business description 0.75; substantive goals 0.75; industry plus a stated need, goals, or requested service 0.5; primary need plus goals 0.5. |
| Profile Completeness | 2.0 | Company, industry, contact name, email, phone, substantive business description, substantive goals, and complete city/state/ZIP each earn 0.25. |

These are deterministic completeness proxies. The system does not use natural-language understanding to judge whether a description is truly specific or whether information contradicts itself. The weights and thresholds are starting assumptions, not statistically validated scores; review and adjust them as submissions and consultant feedback accumulate.

The Customer Score is capped at 10 even though its category points can sum to 10.5 when all Business Identity details and a NAICS match are present. Interpretations are 0–3.9 **Limited Profile Context**, 4–5.9 **Developing Profile Context**, 6–7.9 **Defined Profile Context**, and 8–10 **Strong Profile Context**.

### 2022 NAICS industry lookup

`src/data/naics_2022.json` contains the 1,012 six-digit U.S. industries from the Census Bureau's **2022 NAICS Structure with Change Indicator** workbook. Codes are stored as strings to preserve their exact form. The browser and Python calculators build an in-memory lookup and accept either an exact six-digit code or a case-/punctuation-insensitive match for the complete official industry title. Partial terms and higher-level NAICS codes do not qualify. A match adds 0.5 to Business Identity and is included in the evaluation summary, submission email, and workbook. The report also includes the uncapped category-point sum so the 10-point score cap is clear. This is an exact deterministic lookup, not fuzzy or machine-learning classification; unmatched free-text values receive no bonus.

### Add-on catalog and valuation

The old service checklist is now split into Business and Marketing add-ons. Prices are not displayed beside services in the add-on selection lists; the catalog values are used to calculate the requested/recommended totals in the evaluation summary and submission report. Those values are **example estimates supplied for this prototype**, not approved quotes; confirm scope and replace prices before using them commercially.

**Business add-ons:** Business plan development, business consulting, proposal writing, financial planning, operational development, professional development, and business registration and contracting support.

**Marketing add-ons:** Logo design, graphic design, website development, social media management, marketing campaigns, business cards and printed materials, and promotional products.

Each catalog record includes a stable ID, category, price, related services, description, and active flag. **All tiers, readiness questions, Customer Score weights/criteria, and service prices are kept in one file:** `src/data/evaluation_config.json`. Edit this file to adjust the configuration; the browser reads it directly and the Python calculator loads that same file.

Requested Business and Marketing values are the sum of the prices for selected services. Their sum is the Requested Service Value (RSV). Consultant-selected recommendations are listed separately, and their full price total is the Maximum Suggested Upsell Value (MSUV). Estimated Upsell Value (EUV), Total Estimated Opportunity (TEO), and Combined Opportunity (CO) are deliberately shown as unavailable: the PDF defines EUV using acceptance probabilities, and there is not yet historical data to calculate those probabilities. No guessed likelihood or ML-generated recommendation is used. Tier program price remains separate from add-on valuation.

### Consultant verification

The optional Consultant Review section records a separate status (verified, unverified, or unavailable), optional consultant score for each readiness question, recommended add-ons, and notes. The original client answers remain in the submission and are never overwritten. The verified total and score difference are only calculated when all ten verified scores have been entered; partial review remains explicitly incomplete.

The employee dashboard requires an employee account. Dashboard reads are limited by Supabase row-level security to signed-in employee profiles. The optional consultant review fields remain part of the client form as in the existing workflow; they are not a separate post-submission review workflow.

### Python calculation module and machine-learning status

`evaluation/score.py` is a dependency-free Python implementation of the assessment tiers, Customer Score, NAICS lookup, validation, and requested/recommended add-on valuation. It reads the shared scoring config and NAICS JSON dataset and can be imported by other Python work or run as a JSON-in/JSON-out command. The React page uses the matching JavaScript implementation in `src/lib/evaluation.js` to update scores immediately in the browser; it does not start a Python service. The current Supabase Edge Function remains Deno/TypeScript and accepts the calculated submission payload.

**Machine learning is intentionally not implemented.** The source PDF recommends deterministic calculations first and using collected historical outcomes later. There is currently no training dataset or acceptance-probability model, so ML would be speculative. Collect self-reported and verified scores, requested/recommended/accepted/declined services, final tiers, revenue, fulfillment cost, satisfaction, and consultant feedback. Review data quality and volume before testing a model; do not use ML to automatically decide a client's worth or final tier. Reinforcement learning is not appropriate at this stage.

### Focused validation

Run the scoring tests and existing web checks from the repository root:

```powershell
python -m venv .venv
& .\.venv\Scripts\python.exe -m unittest discover -s evaluation -v
npm run lint
npm run build
```

To use the Python command-line calculator, send a JSON object with `assessmentAnswers` (ten integers from 0 to 2), `profile`, and optional `requestedAddonIds`, `verifiedAnswers`, and `recommendedAddonIds` to `evaluation/score.py`. Example:

```powershell
@'
{"assessmentAnswers":[1,1,1,1,1,1,1,1,1,1],"profile":{"companyName":"Example Co"},"requestedAddonIds":["logo-design"]}
'@ | & .\.venv\Scripts\python.exe .\evaluation\score.py
```

## 1) Local setup

1. Install dependencies:

```bash
npm install
```

2. Copy environment file:

```bash
cp .env.example .env
```

If you are on Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

3. Fill `.env` values:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

4. Start frontend:

```bash
npm run dev
```

## 2) Create your Supabase project

1. Go to https://supabase.com and create a new project.
2. Save your:
- Project URL
- Anon key
- Service role key

You can find these in Supabase dashboard:
- `Project Settings` -> `API`

## 3) Set up the employee portal and database

Apply the project migrations to create the submissions and employee tables, and to replace the earlier broad authenticated-read policy:

```bash
supabase db push
```

Create your owner account once:

1. In Supabase Dashboard, open **Authentication → Users** and create a user with your email and a private password. Do not share or commit this password.
2. In **SQL Editor**, run the following after replacing the email and display name with your own:

```sql
insert into public.employee_profiles (id, email, display_name, is_owner, can_manage_users)
select id, lower(email), 'Owner Name', true, true
from auth.users
where lower(email) = lower('owner@example.com')
on conflict (id) do update
set email = excluded.email,
    display_name = excluded.display_name,
    is_owner = true,
    can_manage_users = true;
```

The owner signs in with the email and password created in Supabase. The project does not define a default owner username or password. Only add an employee to `employee_profiles` through the owner account or this one-time database setup; a regular Supabase signup does not grant employee access.

Deploy the authenticated employee-account function:

```bash
supabase functions deploy manage-employees
```

Owners retain owner-only capabilities and can create employee logins or authorize selected employees as account managers. Account managers can create, update, and delete non-owner employee accounts and reset non-owner employee passwords, but cannot manage owner accounts or grant account-manager access. Password resets set a temporary password; share it through a secure channel and have the employee change it after signing in. Employees can also change their own password from the portal.

Employees can read all completed client submissions; non-employee authenticated users cannot read them. Do not remove the employee checks or row-level security policies from the migration.

## 4) Database access notes

The migrations are the canonical database schema and security configuration. Submission inserts are made by the Edge Function using the service role key; dashboard reads use the employee-only row-level security policy. Do not add a broad `using (true)` read policy for authenticated users.

## 5) Set up Resend (email service)

Supabase does not send arbitrary business emails by itself, so this project uses Resend in the Edge Function.

1. Create account at https://resend.com
2. Verify a sending domain or sender identity.
3. Create an API key in Resend.
4. Decide the `from` email address, for example:
- `forms@1ststepbranding.com`

## 6) Deploy the Supabase Edge Function

### Install Supabase CLI

Pick one option:

- Docs: https://supabase.com/docs/guides/cli
- npm:

```bash
npm i -g supabase
```

### Link your local project

From project root:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
```

### Set function secrets

```bash
supabase secrets set SERVICE_EMAIL=service@1ststepbranding.com
supabase secrets set RESEND_API_KEY=YOUR_RESEND_API_KEY
supabase secrets set RESEND_FROM_EMAIL=forms@1ststepbranding.com
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

### Deploy function

```bash
supabase functions deploy submit-client-profile
```

## 7) Test end-to-end

1. Ensure frontend `.env` has URL + anon key.
2. Run `npm run dev`.
3. Open app, fill form, submit.
4. Confirm:
- Success message appears.
- Row exists in `client_profile_submissions` table.
- Email received at `service@1ststepbranding.com`.
- Email and workbook show separate readiness, Customer Score, and add-on valuation sections.

Internal workflow note:
- The form is intended for internal associate use.
- Submission emails are sent only to `service@1ststepbranding.com`.
- The client email field is stored with the submission when provided but is not used as an outbound recipient.

## 8) Important operational notes

- If email sending fails, submission will fail and return error.
- The Edge Function receives all form data and stores the full payload in `payload` JSON.
- If you need a custom email template later, edit:
  - `supabase/functions/submit-client-profile/index.ts`

## 9) Project structure

- `src/App.jsx`: two-step readiness assessment and client profile form
- `src/components/EmployeePortal.jsx`: employee login, dashboard, and account management
- `src/data/evaluation_config.json`: shared question, tier, scoring, and add-on catalog configuration
- `src/data/naics_2022.json`: 2022 Census six-digit U.S. NAICS industry codes and official titles
- `src/lib/evaluation.js`: live browser scoring and valuation
- `evaluation/score.py`: standalone Python scoring module
- `evaluation/test_score.py`: focused scoring tests
- `src/lib/supabaseClient.js`: Supabase frontend client
- `supabase/functions/submit-client-profile/index.ts`: backend submit + email logic
- `supabase/migrations/20261007000000_create_client_profile_submissions.sql`: table schema
- `supabase/migrations/20261009000000_add_employee_portal.sql`: employee profiles and dashboard row-level security
- `supabase/functions/manage-employees/index.ts`: server-authorized employee account administration

## 10) What you still need to provide

To fully activate this in production, you need:
- Supabase project URL
- Supabase anon key
- Supabase service role key
- Resend API key
- Resend verified sender email/domain

Once those are added, the current code is ready to run.

## 11) Master Workbook Manual Pull (URL + Storage)

This project includes a second Edge Function that builds a master workbook from all submissions:

- Function: `export-client-profiles-master`
- Workbook output path: `exports/client-profiles-master.xlsx` (Supabase Storage)
- Sheets included:
  - `All Submissions` (all rows)
  - one sheet per client (grouped by company/contact)

### Deploy the export function

```bash
supabase functions deploy export-client-profiles-master
```

### Optional: protect URL access with a token

Set a secret token once:

```bash
supabase secrets set EXPORT_ACCESS_TOKEN=YOUR_LONG_RANDOM_TOKEN
```

Redeploy after setting the token:

```bash
supabase functions deploy export-client-profiles-master
```

### Manual pull via URL (JSON response with signed download link)

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/export-client-profiles-master?token=YOUR_LONG_RANDOM_TOKEN
```

### Direct download URL pull (HTTP redirect to signed file)

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/export-client-profiles-master?download=1&token=YOUR_LONG_RANDOM_TOKEN
```

Notes:

- Signed links expire automatically (default 30 minutes).
- If `EXPORT_ACCESS_TOKEN` is not set, the endpoint is open to anyone with the URL.
- Storage fallback always exists: you can download the latest workbook from the `exports` bucket in Supabase dashboard.


Future work not included in this implementation: authenticated consultant review after submission, outcome/history capture, document uploads, follow-up tracking, and any validated recommendation model.