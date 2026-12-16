# Bhaya Pulao

## Run locally

Requires Node.js 22.5 or newer.

```powershell
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000). Local orders are stored in `data/orders.sqlite`; that file is created automatically and is excluded from Git.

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
