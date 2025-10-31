# Event Management API

Local run:
1. cp .env.example .env and edit .env to add real API keys.
2. npm install
3. npm start
4. Server runs on PORT (default 3000)

Authentication:
- Provide header `x-api-key` with one of the keys configured in .env (format in .env.example).
- The key maps to a username; username "admin" is treated as admin.

Endpoints:
- POST /api/events
  - Auth required.
  - Body: { eventName, date, location, description?, tags? }
  - Returns created event.
- GET /api/events
  - Auth required.
  - Query params: date, location, tag, sort (e.g. sort=date:asc or sort=eventName:desc)
  - Returns array of events.
- PUT /api/events/:id
  - Auth required. Only the creator can update.
  - Body may include: date, location, description, tags
- DELETE /api/events/:id
  - Auth required. Only the creator or admin can delete.

Notes:
- Events are persisted to data/events.json.
- Use the frontend script (scrip.js) in your HTML. Provide the header x-api-key in requests.
