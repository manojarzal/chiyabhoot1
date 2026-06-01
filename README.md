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
