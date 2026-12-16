# Bhaya Pulao

## Run locally

Requires Node.js 22.5 or newer.

```powershell
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000). Local orders are stored in `data/orders.sqlite`; that file is created automatically and is excluded from Git.

## Deploy to Render Free with Neon

The Render Blueprint runs the Node server as a free web service. Set `DATABASE_URL` to a Neon Postgres connection string so customer orders persist; the Blueprint requires this setting and fails startup rather than silently storing production orders in ephemeral SQLite.

1. Create a Neon project on its Free plan and copy the pooled connection string.
2. In Render, create a new Blueprint from this repository and choose the Free plan.
3. Set the `DATABASE_URL` environment variable on the Render service to the Neon connection string, then deploy.
4. Open the generated `onrender.com` URL and check `/api/health`.

Render Free services sleep after 15 minutes without traffic, so the first request after idle may take about a minute. Their filesystem is ephemeral, so do not use SQLite for production orders there. Render's free Postgres expires after 30 days; Neon Free is used instead and has its own usage limits. Avoid adding a payment method if you want to prevent over-limit charges; Render may suspend services when free usage is exhausted.

## Deploy to Railway

The Node.js server serves the website, catalogue, and order API. Set up persistent storage so accepted orders survive service redeploys:

1. Import this repository from GitHub in Railway.
2. Add a volume to the web service and set its mount path to `/app/data`.
3. Generate a public domain in the service's networking settings.
4. Deploy. Railway supplies `PORT` and `RAILWAY_VOLUME_MOUNT_PATH`; the app stores orders on the mounted volume and checks health at `/api/health`.

The generated Railway URL can be shared with customers. Checkout accepts cash on delivery only; customers must enter a complete address and may optionally share a GPS pin.

## Deploy to Vercel

The website files are in `public/`, and Vercel serves the order API from `api/`. Production orders use Neon PostgreSQL because Vercel's serverless filesystem is not persistent.

1. Import this repository into Vercel.
2. Create a Neon PostgreSQL database and copy its pooled connection string.
3. In the Vercel project settings, add `DATABASE_URL` with that connection string for Production (and Preview if needed). Do not commit the value or paste it into source files.
4. Deploy. The API creates its `orders` and `order_items` tables on the first database request.

The API provides `GET /api/health`, `GET /api/products`, `POST /api/orders`, and `GET /api/orders/{orderNumber}`. Checkout accepts cash on delivery only; customers must enter a complete address and may optionally share a GPS pin.

## Tests

```powershell
npm test
```
