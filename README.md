# Cellarline Platform

Powered by Advance AI Systems.

A proof of concept for a wine quality, compliance and traceability platform for the US market. The site is static and has no build step.

## Modules

- **Overview**: introduction to the platform and its modules (public)
- **Input Data**: one sub-tab, **Upload TTB Form PDF**. Upload a filled TTB F 5120.17 (Report of Wine Premises Operations) and every value is mapped into the report: header, quarter and version checkboxes, Section A and B cells (sparkling BF/BP added together), write-in lines, Part X remarks, signature, and Parts III to IX values. The report has automatic totals, balance checks and its due date, and taxpaid removals feed Taxation. Works with fillable PDFs and printed-to-PDF copies of the 01/2018 form; scanned images need OCR, which isn't included.
- **Compliance**: federal level (TTB requirements and filing dates, with the status of your uploaded 5120.17 reports) and state level (shipping rules, annual caps, and a shipment compliance check)
- **TTB Audit**: prepares a winery for a TTB Tax Audit Division audit (based on TTB's Boot Camp "What to Expect in an Audit").
  - *Readiness check*: a score from automatic checks on uploaded 5120.17 reports (reports filed on time, reports balance, inventory carries forward between periods, excise returns filed/paid on time and matching taxpaid removals, shortages, losses, breakage, transfers in bond, exports, CBMA) plus yes/no confirmations (removal documents, production records, permits, bond, 3-year record retention, destruction notices). Grouped like TTB's common findings.
  - *Audit engagement*: assignment type, engagement letter, audit period, the five phases (planning to management letter), notes, and the Taxpayer Information Request checklist.
  - *Excise returns (5000.24)*: record each return and reconcile it to tax on the period's taxpaid removals; flags late filing, late payment and differences.
- **Important Links**: TTB Boot Camp for Wineries modules (video and slides) plus key rules, tax-rate, due-date and training links.
- **Taxation**: federal excise tax calculator with small-producer (CBMA) credits, state wine excise rates, and TTB F 5000.24 filing dates
- **Users** (administrators only): accounts (register, set roles, disable or remove), plus **User Action Logs** and **Activity Logs** with Date, Time, User, Role, Action, Details and Result columns
- **Login and Register**: side by side. Anyone can create a standard account with an email and password; admins set roles in Users. After login, a Home screen shows the options available to that user. Before login only Overview and Login are shown; all other tabs require login

## Sign-in

- One administrator account is built in, with username `admin`. Change its password before real use.
- Passwords are hashed with PBKDF2-SHA256 (150,000 iterations, random salt per user). Plain passwords are never stored.
- Sessions end when the tab closes or after 30 minutes of inactivity. Five failed attempts lock that email for 60 seconds.
- **POC limitation:** accounts, reports and the audit logs are kept in the browser's local storage, so each browser has its own copy, and a technical user could bypass the checks. Production needs a backend (API + database) for real authentication and a shared, tamper-proof audit log.

## Data sources

- Federal excise rates and credits: 26 U.S.C. 5041 and TTB tax rate tables
- TTB return periods and due dates: 27 CFR 24.271
- State wine excise rates: Tax Foundation, January 2026
- TTB F 5120.17 layout and due date (15th day after period end): TTB F 5120.17 (01/2018) instructions

## Project structure

```
index.html          Page markup (hash-routed views)
assets/styles.src.css  Styles (edit this), responsive down to 360px wide
assets/app.src.js      Data, sign-in and view logic (edit this; vanilla JS)
assets/*.<hash>.*      Versioned copies that index.html loads
tools/version_assets.py  Run after editing the two .src files
assets/ttb5120-map.js  Field positions on TTB F 5120.17, for reading flattened PDFs
assets/vendor/      PDF.js 3.11.174 (Apache 2.0), loaded only when a PDF is uploaded
favicon.svg         Site icon
vercel.json         Security headers (CSP and others) and caching
robots.txt          Blocks search indexing while this is a POC
```

## Editing code

Edit `assets/app.src.js` or `assets/styles.src.css`, then run `python3 tools/version_assets.py`. It creates content-hashed copies and updates `index.html`, so browsers never keep running an old version after a deploy.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy on Vercel

Import the repo in Vercel with Framework Preset **Other**, no build command, and the default output directory. `vercel.json` is picked up automatically.

## Notes

- There is no sample data: logs, reports and tax totals start empty and fill from what users do. State shipping rules are simplified and aren't legal or tax advice.
- `robots.txt` and the `noindex` meta tag keep the POC out of search engines. Remove both when the site goes public.

## Planned stack

Next.js frontend, FastAPI backend, PostgreSQL, Python ML models, and integrations with a compliance/tax provider, carriers, ID verification and payments.
