# Bhancha 6

Mobile-first restaurant ordering site for a cozy lunch spot in Sanepa.

## What it includes

- Six-day rotating lunch menu
- Online ordering with cash or online payment choice
- Webhook-ready WhatsApp order forwarding
- Admin-editable menu, pricing, and contact settings
- Lightweight Node backend with JSON storage

## Run it

Frontend dev server:

```bash
npm run dev
```

Backend API server:

```bash
npm run server
```

Run both together from one VS Code terminal:

```bash
npm run dev:all
```

This starts the backend and frontend in the same terminal session and stops both when you press `Ctrl + C`.

The frontend expects the API on `http://localhost:8787`.

## Deployment

This app now uses a proper SQLite database stored at `server/data/bhancha6.db`.

### Run locally with Docker

```bash
docker build -t bhancha6 .
docker run --rm -p 8787:8787 bhancha6
```

If you prefer npm scripts:

```bash
npm run docker:build
npm run docker:run
```

The app will be available at `http://localhost:8787`.

### Deploy on Render

A `render.yaml` manifest is included so Render can deploy this app as a Node web service.

1. Push this repo to GitHub.
2. Create a new Web Service on Render.
3. Connect the repo and select the `main` branch.
4. Use the default `buildCommand`: `npm run build`
5. Use the default `startCommand`: `npm start`
6. Set the environment variable `ADMIN_PASSCODE` in Render if you want a custom admin password.

Render provides a free `.onrender.com` subdomain automatically.

## Admin access

Default admin passcode:

```text
bhancha6-admin
```

Override it with:

```bash
ADMIN_PASSCODE=your-secret
```

## WhatsApp webhook payload

When an order is submitted, the backend posts JSON like this to the configured webhook URL:

```json
{
  "whatsappNumber": "+9779800000006",
  "message": "New Bhancha 6 order\n...",
  "order": {
    "id": "order-123",
    "createdAt": "2026-04-16T10:00:00.000Z",
    "customer": {},
    "items": [],
    "total": 860
  }
}
```

You can connect that webhook to Twilio, Meta WhatsApp Cloud API, n8n, Make, Zapier, or any custom sender.
