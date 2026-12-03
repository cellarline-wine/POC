# Cellarline Platform POC

A clickable proof of concept for a wine quality, compliance and traceability platform for the US market.

## Modules

- **Overview**: introduction to the platform, its modules and roadmap
- **Compliance engine**: state shipping rules, an order compliance check, a permit vault with renewal alerts, and federal label (COLA) status
- **Quality lab**: lab results feed a predicted quality score and regulatory limit checks (SO₂, volatile acidity)
- **Traceability**: batch timeline from harvest to shipment, with a QR bottle passport
- **Admin overview**: key figures, recent orders and volume by state

## Run it

It's a single static file with no build step. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

## Notes

- All wines, orders, permits and state rules are sample data. The rule set is illustrative only and is not legal advice.
- The quality score uses demo coefficients. In production it would be replaced by a model trained on the client's lab and tasting data.

## Planned stack

Next.js frontend, FastAPI backend, PostgreSQL, Python ML models, and integrations with a compliance/tax provider, carriers, ID verification and payments.
