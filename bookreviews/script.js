/*
  Frontend event management script.
  - Requires HTML elements:
    - #apiBaseInput (optional) to override API base URL (default '/api/events')
    - #apiKeyInput to provide API key (or stored in localStorage)
    - #eventForm with inputs: eventName, date, location, description, tags
    - #filterForm with inputs: dateFilter, locationFilter, tagFilter, sortField, sortOrder
    - #eventsList to render event items
    - #message to show status/errors
  Minimal DOM expected; adapt selectors if your HTML differs.
*/

(function () {
  const DEFAULT_API_PATH = '/api/events';
  const apiBaseInput = document.getElementById('apiBaseInput'); // optional override
  const apiKeyInput = document.getElementById('apiKeyInput');
  const eventsListEl = document.getElementById('eventsList');
  const messageEl = document.getElementById('message');

  function getApiBase() {
    const val = apiBaseInput && apiBaseInput.value.trim();
    return val || DEFAULT_API_PATH;
  }

  function getApiKey() {
    const key = (apiKeyInput && apiKeyInput.value.trim()) || localStorage.getItem('apiKey');
    if (apiKeyInput && key) localStorage.setItem('apiKey', key);
    return key;
  }

  function showMessage(text, isError) {
    if (!messageEl) return;
    messageEl.textContent = text || '';
    messageEl.style.color = isError ? 'crimson' : 'green';
    if (text) setTimeout(() => { messageEl.textContent = ''; }, 6000);
  }

  async function safeJson(res) {
    try { return await res.json(); } catch (e) { return null; }
  }

  function buildHeaders() {
    const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    const apiKey = getApiKey();
    if (apiKey) headers['x-api-key'] = apiKey;
    return headers;
  }

  // Fetch events with optional filters: { date, location, tag, sortField, sortOrder }
  async function fetchEvents(filters = {}) {
    try {
      const params = new URLSearchParams();
      if (filters.date) params.append('date', filters.date);
      if (filters.location) params.append('location', filters.location);
      if (filters.tag) params.append('tag', filters.tag);
      if (filters.sortField) {
        const order = filters.sortOrder === 'desc' ? 'desc' : 'asc';
        params.append('sort', `${filters.sortField}:${order}`);
      }
      const url = getApiBase() + (params.toString() ? `?${params.toString()}` : '');
      const res = await fetch(url, { method: 'GET', headers: buildHeaders() });
      if (!res.ok) {
        // handle 404 or corrupted file gracefully by returning empty array
        if (res.status === 404) return [];
        const errBody = await safeJson(res);
        throw new Error((errBody && errBody.message) || `Failed to fetch events (${res.status})`);
      }
      const data = await safeJson(res);
      if (!Array.isArray(data)) return []; // corrupted file or unexpected response
      return data;
    } catch (err) {
      console.error('fetchEvents error', err);
      showMessage('Unable to fetch events. ' + err.message, true);
      return [];
    }
  }

  // Render events into #eventsList
  function renderEvents(events) {
    if (!eventsListEl) return;
    eventsListEl.innerHTML = '';
    if (!events.length) {
      eventsListEl.innerHTML = '<p>No events found.</p>';
      return;
    }
    events.forEach(ev => {
      const item = document.createElement('div');
      item.className = 'event-item';
      item.dataset.id = ev.id;
      item.innerHTML = `
        <h3>${escapeHtml(ev.eventName)} <small>${escapeHtml(ev.date)}</small></h3>
        <p><strong>Location:</strong> ${escapeHtml(ev.location)}</p>
        <p>${escapeHtml(ev.description || '')}</p>
        <p><em>Tags:</em> ${(Array.isArray(ev.tags) ? ev.tags.join(', ') : '')}</p>
        <div class="controls">
          <button data-action="edit">Edit</button>
          <button data-action="delete">Delete</button>
        </div>
      `;
      // attach handlers
      item.querySelector('[data-action="edit"]').addEventListener('click', () => beginEditEvent(ev));
      item.querySelector('[data-action="delete"]').addEventListener('click', () => confirmDeleteEvent(ev.id));
      eventsListEl.appendChild(item);
    });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // Create event. eventData: { eventName, date, location, description, tags }
  async function createEvent(eventData) {
    // validation
    if (!eventData.eventName || !eventData.date || !eventData.location) {
      showMessage('eventName, date and location are required.', true);
      return null;
    }
    // pre-check duplicates (frontend best-effort)
    const existing = await fetchEvents({ date: eventData.date });
    const duplicate = existing.find(e => e.eventName === eventData.eventName && e.date === eventData.date);
    if (duplicate) {
      showMessage('Duplicate event with same name and date exists.', true);
      return null;
    }
    try {
      const res = await fetch(getApiBase(), {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify(eventData)
      });
      const body = await safeJson(res);
      if (!res.ok) {
        throw new Error((body && body.message) || `Create failed (${res.status})`);
      }
      showMessage('Event created.');
      return body;
    } catch (err) {
      console.error('createEvent error', err);
      showMessage('Unable to create event. ' + err.message, true);
      return null;
    }
  }

  // Update event by id. updateData may include date, location, description, tags
  async function updateEvent(id, updateData) {
    if (!id) { showMessage('Missing event id', true); return null; }
    try {
      const res = await fetch(`${getApiBase()}/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: buildHeaders(),
        body: JSON.stringify(updateData)
      });
      const body = await safeJson(res);
      if (!res.ok) {
        throw new Error((body && body.message) || `Update failed (${res.status})`);
      }
      showMessage('Event updated.');
      return body;
    } catch (err) {
      console.error('updateEvent error', err);
      showMessage('Unable to update event. ' + err.message, true);
      return null;
    }
  }

  // Delete event by id
  async function deleteEvent(id) {
    if (!id) { showMessage('Missing event id', true); return false; }
    try {
      const res = await fetch(`${getApiBase()}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: buildHeaders()
      });
      const body = await safeJson(res);
      if (!res.ok) {
        throw new Error((body && body.message) || `Delete failed (${res.status})`);
      }
      showMessage('Event deleted.');
      return true;
    } catch (err) {
      console.error('deleteEvent error', err);
      showMessage('Unable to delete event. ' + err.message, true);
      return false;
    }
  }

  // Wire form handlers
  function initForms() {
    const form = document.getElementById('eventForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const tagsRaw = fd.get('tags') || '';
        const eventData = {
          eventName: (fd.get('eventName') || '').trim(),
          date: (fd.get('date') || '').trim(),
          location: (fd.get('location') || '').trim(),
          description: (fd.get('description') || '').trim(),
          tags: tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : []
        };
        const created = await createEvent(eventData);
        if (created) {
          // refresh list with current filters
          await refreshEventsFromUI();
          form.reset();
        }
      });
    }

    const filterForm = document.getElementById('filterForm');
    if (filterForm) {
      filterForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        await refreshEventsFromUI();
      });
      // optional: live filter
      Array.from(filterForm.querySelectorAll('input, select')).forEach(el => {
        el.addEventListener('change', () => refreshEventsFromUI());
      });
    }

    // allow pressing Enter on API key field to refresh
    if (apiKeyInput) {
      apiKeyInput.addEventListener('change', () => refreshEventsFromUI());
    }
  }

  // Helpers to get filters from filter form
  function getFiltersFromUI() {
    const filterForm = document.getElementById('filterForm');
    if (!filterForm) return {};
    const fd = new FormData(filterForm);
    return {
      date: (fd.get('dateFilter') || '').trim() || undefined,
      location: (fd.get('locationFilter') || '').trim() || undefined,
      tag: (fd.get('tagFilter') || '').trim() || undefined,
      sortField: (fd.get('sortField') || '').trim() || undefined,
      sortOrder: (fd.get('sortOrder') || '').trim() || undefined
    };
  }

  async function refreshEventsFromUI() {
    const filters = getFiltersFromUI();
    const events = await fetchEvents(filters);
    renderEvents(events);
  }

  // Edit flow: replace event UI with simple inline form
  function beginEditEvent(ev) {
    const item = eventsListEl.querySelector(`[data-id="${ev.id}"]`);
    if (!item) return;
    item.innerHTML = `
      <h3>${escapeHtml(ev.eventName)} <small>${escapeHtml(ev.id)}</small></h3>
      <label>Date: <input name="date" type="date" value="${escapeHtml(ev.date)}" /></label>
      <label>Location: <input name="location" value="${escapeHtml(ev.location)}" /></label>
      <label>Description: <textarea name="description">${escapeHtml(ev.description || '')}</textarea></label>
      <label>Tags (comma separated): <input name="tags" value="${Array.isArray(ev.tags) ? ev.tags.join(', ') : ''}" /></label>
      <div class="controls">
        <button data-action="save">Save</button>
        <button data-action="cancel">Cancel</button>
      </div>
    `;
    item.querySelector('[data-action="cancel"]').addEventListener('click', () => refreshEventsFromUI());
    item.querySelector('[data-action="save"]').addEventListener('click', async () => {
      const date = item.querySelector('input[name="date"]').value.trim();
      const location = item.querySelector('input[name="location"]').value.trim();
      const description = item.querySelector('textarea[name="description"]').value.trim();
      const tagsRaw = item.querySelector('input[name="tags"]').value.trim();
      if (!date || !location) { showMessage('date and location are required', true); return; }
      const updateData = {
        date, location, description,
        tags: tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : []
      };
      const updated = await updateEvent(ev.id, updateData);
      if (updated) await refreshEventsFromUI();
    });
  }

  // Confirm delete
  function confirmDeleteEvent(id) {
    if (!confirm('Delete this event?')) return;
    deleteEvent(id).then(ok => { if (ok) refreshEventsFromUI(); });
  }

  // Init on DOM ready
  document.addEventListener('DOMContentLoaded', () => {
    initForms();
    refreshEventsFromUI();
  });

  // Expose some functions for debugging
  window.bookEventsClient = {
    fetchEvents, createEvent, updateEvent, deleteEvent, refreshEventsFromUI
  };
})();