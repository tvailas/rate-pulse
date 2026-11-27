# Canada Rate Pulse

A daily dashboard of Bank of Canada rate odds and a fixed vs variable index, built from public Bank of Canada and Statistics Canada data.

## What is in this folder

| File | What it does |
|---|---|
| `index.html` | The dashboard page |
| `engine.js` | The model (odds, simulations, mortgage math). Shared by the page and the daily job |
| `config.js` | Your details, HubSpot form IDs and site address. **The only file you should need to edit** |
| `data/latest.json` | Saved market and economic data (refreshed daily by the job) |
| `data/history.json` | Daily odds and index history, plus the decision-by-decision track record |
| `og.png` | Preview image for links shared on social media |
| `scripts/update.mjs` | The daily update job |
| `.github/workflows/daily.yml` | Runs the job every weekday afternoon on GitHub, for free |

## Going live (about 30 minutes)

1. **Create a free GitHub account** and a new public repository, for example `rate-pulse`. Upload every file in this folder, keeping the folders (`data`, `scripts`, `.github/workflows`).
2. **Turn on GitHub Pages:** repository Settings > Pages > Source: "Deploy from a branch", branch `main`, folder `/ (root)`. The page appears at `https://<your-username>.github.io/rate-pulse/`.
3. **Allow the daily job to save data:** Settings > Actions > General > Workflow permissions > "Read and write permissions". Then open the Actions tab, pick "Daily data update" and press "Run workflow" once to test it.
4. **Use your own address (optional):** in Settings > Pages > Custom domain, enter `rates.tedvailas.com`. Then add a CNAME record at your domain registrar pointing `rates` to `<your-username>.github.io`.
5. **Put it on your Wix site:** add an "Embed a site" (iframe) element pointing at the page address, or link to it from your menu. A full page link works better on phones than an embed.

## Settings to fill in (`config.js`)

- `licence` and `brokerageLicence`: add these if Manitoba rules or DLC compliance require them in advertising. They appear in the footer.
- `phone`: optional.
- **HubSpot forms.** In HubSpot go to Marketing > Forms and create two forms:
  - *Rate Pulse scenario* with fields First name, Email, Phone number and Message.
  - *Rate Pulse alerts* with Email only.
  
  Open each form, copy the form ID (GUID) from its address bar or share options, and paste the IDs into `scenarioFormGuid` and `alertsFormGuid`. Until then, both forms show a "copy and email Ted" fallback.
- `siteUrl`: the public address, used in the share card. Also update the two `og:` address lines near the top of `index.html` so link previews show the image.

## Yearly upkeep

Each summer the Bank of Canada publishes next year's announcement dates. Add them to the `FUTURE` list near the top of `engine.js`. A yellow banner appears on the page when the confirmed dates are running out, so you will not forget.

## Before you publicize it

Have DLC marketing and compliance review the page. The disclaimer, the brokerage name and the "not advice" language are already in place.
