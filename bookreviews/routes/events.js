const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const requireAuth = require('../middlewares/auth');

const router = express.Router();
const DATA_PATH = path.resolve(__dirname, '../data/events.json');

async function readEvents() {
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch (err) {
    // missing file or corrupted -> return empty array
    return [];
  }
}

async function writeEvents(events) {
  const tmp = DATA_PATH + '.tmp';
  const data = JSON.stringify(events, null, 2);
  await fs.mkdir(path.dirname(DATA_PATH), { recursive: true });
  await fs.writeFile(tmp, data, 'utf8');
  await fs.rename(tmp, DATA_PATH);
}

// GET /api/events?date=YYYY-MM-DD&location=...&tag=...&sort=field:asc|desc
router.get('/', requireAuth, async (req, res) => {
  try {
    let events = await readEvents();
    const { date, location, tag, sort } = req.query;

    if (date) events = events.filter(e => e.date === date);
    if (location) {
      const loc = String(location).toLowerCase();
      events = events.filter(e => String(e.location || '').toLowerCase().includes(loc));
    }
    if (tag) {
      events = events.filter(e => Array.isArray(e.tags) && e.tags.includes(tag));
    }

    if (sort) {
      const [field, order] = String(sort).split(':');
      const dir = (order && order.toLowerCase() === 'desc') ? -1 : 1;
      if (['date', 'eventName'].includes(field)) {
        events.sort((a, b) => {
          const A = (a[field] || '').toString();
          const B = (b[field] || '').toString();
          return A.localeCompare(B) * dir;
        });
      }
    }

    res.json(events);
  } catch (err) {
    console.error('GET /api/events error', err);
    res.status(500).json({ message: 'Unable to read events' });
  }
});

// POST /api/events
router.post('/', requireAuth, async (req, res) => {
  try {
    const { eventName, date, location, description, tags } = req.body;
    if (!eventName || !date || !location) {
      return res.status(400).json({ message: 'eventName, date and location are required' });
    }
    const events = await readEvents();
    const duplicate = events.find(e =>
      e.createdBy === req.user.username &&
      e.eventName === eventName &&
      e.date === date
    );
    if (duplicate) {
      return res.status(409).json({ message: 'Duplicate event with same name and date for this user' });
    }
    const ev = {
      id: uuidv4(),
      eventName,
      date,
      location,
      description: description || '',
      tags: Array.isArray(tags) ? tags : (tags ? String(tags).split(',').map(t => t.trim()).filter(Boolean) : []),
      createdBy: req.user.username,
      createdAt: new Date().toISOString()
    };
    events.push(ev);
    await writeEvents(events);
    res.status(201).json(ev);
  } catch (err) {
    console.error('POST /api/events error', err);
    res.status(500).json({ message: 'Unable to create event' });
  }
});

// PUT /api/events/:id
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const id = req.params.id;
    const { date, location, description, tags } = req.body;
    if (!date && !location && !description && typeof tags === 'undefined') {
      return res.status(400).json({ message: 'At least one of date, location, description or tags must be provided' });
    }
    const events = await readEvents();
    const idx = events.findIndex(e => e.id === id);
    if (idx === -1) return res.status(404).json({ message: 'Event not found' });
    const ev = events[idx];
    if (ev.createdBy !== req.user.username) {
      return res.status(403).json({ message: 'Only the creator can update this event' });
    }
    // keep eventName and id unchanged
    if (date) ev.date = date;
    if (location) ev.location = location;
    if (typeof description !== 'undefined') ev.description = description;
    if (typeof tags !== 'undefined') {
      ev.tags = Array.isArray(tags) ? tags : (tags ? String(tags).split(',').map(t => t.trim()).filter(Boolean) : []);
    }
    ev.updatedAt = new Date().toISOString();
    events[idx] = ev;
    await writeEvents(events);
    res.json(ev);
  } catch (err) {
    console.error('PUT /api/events/:id error', err);
    res.status(500).json({ message: 'Unable to update event' });
  }
});

// DELETE /api/events/:id
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const id = req.params.id;
    const events = await readEvents();
    const idx = events.findIndex(e => e.id === id);
    if (idx === -1) return res.status(404).json({ message: 'Event not found' });
    const ev = events[idx];
    if (ev.createdBy !== req.user.username && !req.user.isAdmin) {
      return res.status(403).json({ message: 'Only the creator or an admin can delete this event' });
    }
    events.splice(idx, 1);
    await writeEvents(events);
    res.json({ message: 'Event deleted' });
  } catch (err) {
    console.error('DELETE /api/events/:id error', err);
    res.status(500).json({ message: 'Unable to delete event' });
  }
});

module.exports = router;
