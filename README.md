# SolarSite Intelligence

**Saniya Khan** · [LinkedIn](https://www.linkedin.com/in/saniya-khan01/) · [Email](mailto:saniyakhan.tech01@gmail.com)

Solar resource screening for India. A high annual average can hide monsoon dips and year-to-year changes. Compare candidate coordinates on a common historical period, inspect the evidence behind each score and estimate production under the same plant assumptions.

**Educational prototype.** A weather grid cannot establish land ownership, legal access, grid availability or investment feasibility. Never use synthetic examples to rank real sites.

## First run

The dashboard retrieves provider records for the selected point. Search by city, pick coordinates on the map or paste a shortlist in Screen. Open a report for detailed evidence, comparison, CSV and printing. The interface requires FastAPI. No sample measurements are deployed. The test suite uses isolated mocked responses.

## Energy and economics

Choose a site with complete annual GHI, then open Economics. The calculator uses annual irradiation from the API with an editable performance ratio. Enter a base installed rate and only extras outside that quote. Itemize yearly expenses and configure on-site consumption, purchase and export rates. All money is INR. Blank optional amounts are treated as zero. The discount rate and inflation are user scenarios. Cumulative cash flow starts at confirmed assistance minus construction cost. Production degrades and operating costs escalate from year two. Payback is the first nonnegative cumulative year. Discounted cost divides discounted net capital and operating outlays by discounted kWh. No financing or income tax is simulated.

- [SJVN Raghanesda historical reference](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2009587&lang=2&reg=48) is an optional utility-scale comparison. It cannot replace current quotes, an equipment design or an executed PPA.
- [Published Indian assistance schedule](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2024/jul/doc2024730360201.pdf) and [application status notice](https://www.pib.gov.in/PressReleaseIframePage.aspx?Lang=1&PRID=2351419&Reg=3) are dated references. No grant is auto-applied. Verify eligibility and current application windows independently.

### Development

Use Node 24, npm 11 and Python 3.13 or 3.14. Start in the repository root.

~~~sh
cd frontend
npm ci
npm run build
npm run dev
~~~

Open http://localhost:5173. The web app defaults to live mode. Vite proxies /api to port 8000 for local development. Start the API from the repository root in a separate terminal.

~~~sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
cp .env.example .env
set -a
. ./.env
set +a
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
~~~

Set `VITE_API_URL=http://127.0.0.1:8000/api/v1` in `frontend/.env.local`, restart Vite, and switch to Live in the header. Browser-visible VITE variables must never contain secrets. Use the same origin in ORIGINS as the actual frontend, including port. Live mode supports explicit GeoNames searches by two-letter country code, direct map picks, manual coordinates and sampling around a point. Run a location analysis before comparison. The active location selects the comparison period. Saved records are browser-local snapshots. Live daily detail, forecast and local AI can trigger fresh backend queries.

### Optional local AI

Leave AI_PROVIDER off for deterministic explanations. To enable evidence ranking, install Ollama locally, select a compatible instruction model under its license and check the exact tag with `ollama list`. For example, if installed, set AI_PROVIDER=ollama, OLLAMA_BASE_URL=http://localhost:11434 and OLLAMA_MODEL=qwen2.5:1.5b in the backend environment. Restart the API. Check `/api/v1/health/ai`. Keep Ollama private and bind the application to loopback for local use.

The model can only select indices into server-generated evidence. Pydantic validates the response. Invalid output or a disconnected model leaves the original facts intact. The deterministic frontend recognizes topics and simple kW/MW requests. This is a constrained evidence assistant with no arbitrary tool access. It cannot verify permitting or generate measurements.

## Live site screening

For separate deployments, set VITE_API_URL on the frontend to the public Render HTTPS origin or the full API base ending in /api/v1. Set ORIGINS on Render to the exact Vercel origin without a trailing slash. Redeploy both services after changes. The combined Vercel deployment needs no API URL override. API failures never load example records automatically.

- Choose a geocoded city or open Screen and paste up to five named coordinates. Reports from the current session and browser snapshots are grouped by period, version and weights. Rechecking a group requests the first five visible sites through the comparison endpoint. Cached records can be up to 24 hours old. Save snapshots separately if needed.
- Resource thresholds are user scenarios. A passing row only meets the selected output, variation and score limits. The screening CSV includes assumptions and source dates. No property or infrastructure approval is implied.
- Three-, seven- and sixteen-day totals include the full current local day. Open-Meteo shortwave totals in MJ/m² are divided by 3.6 before applying the GHI model. The forecast refreshes every 15 minutes while visible. Exposure counts summarize the full historical UTC period. Missing input suppresses the corresponding count.
- Terrain uses 25 samples from [Copernicus GLO-90 via Open-Meteo](https://open-meteo.com/en/docs/elevation-api). The square spans 400 to 4000 m using a local spherical approximation. Absolute grade is 100 times the elevation difference divided by spacing along 40 adjacent segments. These surface samples cannot certify site slope, drainage or flood safety. No terrain contribution is added to the solar score.
- Public deployment needs provider quota controls and appropriate terms for institutional use. Avoid submitting confidential location names or coordinates without organizational approval.

## Architecture

~~~mermaid
flowchart LR
  UI[React + strict TypeScript] --> F[Project economics]
  UI --> M[Leaflet + OSM]
  UI --> Q[TanStack Query]
  Q --> API[FastAPI / Pydantic]
  API --> A[Async provider adapters]
  A --> P[NASA POWER]
  A --> O[Open-Meteo]
  A --> H[Daily validation and aggregation]
  H --> S[Versioned score]
  S --> C[(SQLite cache)]
  API --> E[Evidence and energy]
  E --> L[Optional local Ollama ranking]
  H -. complete daily JSON .-> ML[Offline scikit-learn backtest]
~~~

- `frontend/src` contains the hash navigation shell, responsive workspace, chart and report components, typed API utilities and local storage. Vite, Tailwind, Inter, Lucide and Recharts power the UI. Map and chart bundles load on demand. React state, native hash navigation and the Leaflet JS interface replace separate state/router libraries and React Leaflet in this implementation.
- `backend/app` separates HTTP routes, provider calls, aggregation, spherical sampling, evidence selection and model training. The core uses the standard library for aggregation and SQLite. The notebook adds Pandas.

## Evidence and assumptions

The default live window is the previous ten calendar years, independent of the current partial year. Choose 1–10 years from 1984 onward. Source availability is checked through returned observations. There is no automatic shift to earlier years if the last year has gaps.

1. Request daily UTC ALLSKY_SFC_SW_DWN from the [NASA POWER daily point API](https://power.larc.nasa.gov/docs/services/api/temporal/daily/). Read the unit metadata, convert MJ/m²/day by dividing by 3.6, retain kWh/m²/day and reject unknown units. Fill values and negative irradiation are missing. Irradiance in W/m² is a power density and is not accepted as daily energy.
2. Request [Open-Meteo ERA5 history](https://open-meteo.com/en/docs/historical-weather-api) in blocks up to five years. Daily mean temperature in °C, precipitation in mm, sunshine seconds divided by 3,600 and hourly cloud percentage and wind m/s averaged over 24 UTC hours. A sunny day has at least six hours of sunshine by default. Elevation comes from the weather service response when present. [Operational weather](https://open-meteo.com/en/docs) is separate and forecast radiation is displayed in MJ/m².
3. Align to the full calendar including leap days. Reject duplicate dates. Coverage is valid days / expected days for each metric. Missing days invalidate affected totals and their multi-year averages. Annual totals are averaged across years. Daily GHI is weighted by day count. Typical months average the corresponding months. June–September is a fixed Indian monsoon proxy.
4. Cache complete processed records in history.sqlite for 24 hours by coordinate, period and methodology settings. Timestamps identify retrieval. A process limits provider concurrency to three requests and retries transport or server errors once. The application has a coarse process-wide budget of 60 weighted requests per minute. It is not a distributed provider quota manager.
5. Generate up to 13 sample points along spherical bearings, with a maximum 500 km radius. Group by integer-degree bins as an approximation to the [POWER 1° solar resolution](https://power.larc.nasa.gov/docs/tutorials/service-data-request/api/). ERA5 is nominally 0.25°. The bins do not prove source cell identity or independent observations. No interpolated heatmap. Rankings apply only to the filtered candidates on screen.

### Score v1.0

For each row clamp `100 × (x − zero) / (full − zero)` to [0,100]. Multiply by its weight and sum. These are project-defined screening heuristics. Annual GHI dominates. The temperature component is only an air-temperature proxy.

| Indicator | Zero | Full | Weight |
|---|---:|---:|---:|
| Mean annual GHI, kWh/m²/year | 1200 | 2300 | 60% |
| Annual totals CV | 0.12 | 0 | 20% |
| CV of 12 typical daily monthly means | 0.45 | 0 | 10% |
| Mean temperature °C | 40 | 20 | 10% |

CV means population standard deviation divided by mean. At least two years are needed for annual CV. Missing components leave the total incomplete. No redistribution. Score thresholds are 85 very strong, 70 strong, 55 moderate, 40 limited and below 40 low. Change WEIGHTS as a JSON array in the listed order summing to 1, or SUN_HOURS in (0,24]. Regenerate fixtures separately if desired.

Annual electricity in kWh ≈ capacity in kWp × annual GHI / (1 kW/m²) × PR. PR defaults to 0.80. Losses and PR are complementary inputs. Specific yield divides by kWp. Capacity factor divides by kWp × 8,760 h. Monthly seasonal profiles use monthly GHI. The calculator also reports simple annual averages per day and month. No plane-of-array transposition, shading, inverter clipping or equipment-specific simulation.

## Forecasting experiment

From backend with the environment active, run the following. The saved joblib artifact contains the fitted models, monthly baseline and metadata. Only load trusted artifacts.

~~~sh
curl -f 'http://127.0.0.1:8000/api/v1/weather/history?lat=26.9157&lon=70.9083&start=2016&end=2025' -o history.json
python -m app.ml history.json 'NASA POWER Jaisalmer 2016–2025'
~~~

The [notebook](notebooks/forecast.ipynb) documents one-day backtesting using complete history.json data. Prior synthetic results are excluded from the site. Operational forecasts come from Open-Meteo.

## Tests and deployment

~~~sh
cd backend
python -m pytest -q
# Optional real provider smoke test, uses external quota
LIVE_TEST=1 python -m pytest tests/test_live.py -q
cd ../frontend
npm run check
npx playwright install chromium
npm test
~~~

The default API tests use mocked providers. Frontend checks use Node test and React server rendering. Playwright exercises desktop and mobile with external requests blocked. CI builds and checks the web application. Local browser, accessibility, Docker, live provider and Ollama verification remain outstanding.

FastAPI [interactive API reference](http://127.0.0.1:8000/docs) documents the 14 routes under /api/v1. Example from a separate terminal with the server running:

~~~sh
curl -H 'Content-Type: application/json' -d '{"lat":23.242,"lon":69.666,"name":"Bhuj","start":2021,"end":2025}' http://127.0.0.1:8000/api/v1/analysis/location
~~~

- For Vercel Services, import the repository root (.) as one project. Clear any project-level frontend build overrides. Run `vercel dev` from the root to test both services, then check `/api/v1/health` and `/` on the reported origin. Vite uses same-origin `/api/v1` unless VITE_API_URL points to another backend. Browser requests use the public API rewrite, so no function-to-function bindings are needed. All other paths go to Vite. Local FastAPI docs at /docs are outside this public API rewrite. Keep AI_PROVIDER off. SQLite on Vercel is an ephemeral per-instance cache under /tmp. Set VITE_REPO_URL once published.
- Render Docker service: set Root Directory to `backend`, Dockerfile Path to `./Dockerfile` and Docker Build Context Directory to `.`. Leave Docker Command empty. Set the health check to `/api/v1/health`. Reproduce locally with `docker build -t solarsite-api ./backend`.
- Backend deployment can use `docker compose up --build` from the root or run Uvicorn behind TLS. Configure ORIGINS as comma-separated exact origins, writable SQLite storage, a quota-aware gateway, request deadlines and monitoring. Keep AI disabled on public hosts. Do not enable large public batches on free provider accounts. Review data rights before commercial use.
- [NASA POWER](https://power.larc.nasa.gov/docs/) is credited for solar data. [Open-Meteo](https://open-meteo.com/en/terms) provides weather and GeoNames-based search with attribution and noncommercial free-tier restrictions. [OSM contributors](https://www.openstreetmap.org/copyright) provide basemap data under ODbL. Follow the [tile policy](https://operations.osmfoundation.org/policies/tiles/). No bulk tile downloads. The remotely loaded [aerial photograph by Mark Stebnicki](https://www.pexels.com/photo/field-of-a-solar-panels-15751124/) is subject to the [Pexels license](https://www.pexels.com/license/). It illustrates a US farm. No inference is made about Indian sites. Original code uses the MIT license.

## Roadmap and gaps

Verify source units and grid registration against production responses, automate provider budget accounting and cancellation, validate real observations, finish browser and accessibility review and add Vitest/RTL coverage. Future spatial work includes drawn polygons, WorldCover, slope, flood boundaries and licensed grid layers. All feasibility factors remain unverified. Add a pvlib model only with appropriate irradiance, orientation and equipment inputs.
