# Cellarline Platform

A proof of concept for a wine quality, compliance and traceability platform for the US market. The site is static and has no build step.

## Modules

- **Overview**: introduction to the platform, its modules and roadmap
- **Compliance engine**: state shipping rules, a shipment compliance check, a permit vault with renewal alerts, and federal label (COLA) status
- **Quality lab**: lab results feed a predicted quality score and regulatory limit checks (SO₂, volatile acidity)
- **Traceability**: batch timeline from harvest to release, with a QR bottle passport
- **Admin overview**: shipments passed and blocked, plus volume by state

## Project structure

```
index.html          Page markup (hash-routed views)
assets/styles.css   Styles, responsive down to 360px wide
assets/app.js       Data and view logic (vanilla JS, no dependencies)
favicon.svg         Site icon
vercel.json         Security headers (CSP and others) and caching
robots.txt          Blocks search indexing while this is a POC
```

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy on Vercel

Import the repo in Vercel with Framework Preset **Other**, no build command, and the default output directory. `vercel.json` is picked up automatically.

## Notes

- All wines, shipments, permits and state rules are sample data. The rule set is illustrative only and is not legal advice.
- The quality score uses demo coefficients. In production it would come from a model trained on the client's lab and tasting data.
- `robots.txt` and the `noindex` meta tag keep the POC out of search engines. Remove both when the site goes public.

## Planned stack

Next.js frontend, FastAPI backend, PostgreSQL, Python ML models, and integrations with a compliance/tax provider, carriers, ID verification and payments.
