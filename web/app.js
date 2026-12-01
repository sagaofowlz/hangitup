if (
  (window.location.hostname === 'hangitup.tech' || window.location.hostname === 'www.hangitup.tech')
  && window.location.pathname !== '/homepage'
) {
  window.location.replace('/homepage');
}

const config = window.HANGITUP_CONFIG ?? {};
const statusEl = document.querySelector('#status');
const boardEl = document.querySelector('#notes');
const searchEl = document.querySelector('#search');
const roomFormEl = document.querySelector('#room-form');
const roomInputEl = document.querySelector('#room-input');
const publicWallButtonEl = document.querySelector('#public-wall-button');
const REPORTED_NOTES_KEY = 'hangitup-reported-notes';
const BUMP_COUNTS_KEY = 'hangitup-bump-counts';
const MAX_BUMPS_PER_BROWSER = 25;
const CLICK_DEBOUNCE_MS = 1200;
const DEFAULT_ROOM = 'public';

let notes = [];
let currentRoom = normalizeRoom(new URLSearchParams(window.location.search).get('room'));
const inFlightActions = new Set();
const lastActionAt = new Map();

if (!config.supabaseUrl || config.supabaseUrl.includes('your-project') || !config.supabaseKey || config.supabaseKey.includes('your_supabase')) {
  statusEl.textContent = 'Add your public Supabase URL and anon key in web/config.js.';
} else {
  const supabase = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);

  async function loadNotes() {
    statusEl.textContent = `Loading ${roomLabel()}…`;
    let query = supabase
      .from('notes')
      .select('*')
      .lt('reports', 3)
      .order('bumps', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(100);

    if (currentRoom === DEFAULT_ROOM) {
      query = query.or('room.eq.public,room.is.null');
    } else {
      query = query.eq('room', currentRoom);
    }

    const { data, error } = await query;

    if (error) {
      console.error(error);
      statusEl.textContent = 'Could not load the board.';
      return;
    }

    notes = data ?? [];
    render();
  }

  function render() {
    const query = searchEl.value.trim().toLowerCase();
    const filtered = notes
      .filter((note) => (note.reports ?? 0) < 3)
      .filter((note) =>
        `${note.message ?? ''} ${note.tag ?? ''} ${note.author ?? ''}`.toLowerCase().includes(query)
      );

    updateRoomUi();
    boardEl.replaceChildren();
    if (!filtered.length) {
      statusEl.textContent = query
        ? `No notes match that search in ${roomLabel()}.`
        : `No notes in ${roomLabel()} yet.`;
      return;
    }
    statusEl.textContent = `${roomLabel()} · ${filtered.length} note${filtered.length === 1 ? '' : 's'}`;

    filtered.forEach((note) => {
      const card = document.createElement('article');
      card.className = 'note';

      const message = document.createElement('p');
      message.className = 'note-message';
      message.textContent = note.message;

      const meta = document.createElement('div');
      meta.className = 'note-meta';

      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = note.tag || 'random';

      const bumpWrap = document.createElement('div');
      bumpWrap.className = 'bump-wrap';
      const bump = document.createElement('button');
      bump.className = 'bump';
      bump.type = 'button';
      bump.textContent = `▲ ${note.bumps ?? 0}`;
      bump.setAttribute('aria-label', `Bump note ${note.id}`);
      if (getBumpCount(note.id) >= MAX_BUMPS_PER_BROWSER) {
        bump.disabled = true;
      }

      const report = document.createElement('button');
      report.className = 'report';
      report.type = 'button';
      report.textContent = hasReported(note.id) ? 'Reported' : '🚩 Report';
      report.setAttribute('aria-label', `Report note ${note.id}`);
      report.disabled = hasReported(note.id);

      const author = document.createElement('small');
      author.className = 'author';
      author.textContent = `by ${note.author ?? 'anonymous'} · ${note.id}`;

      bump.addEventListener('click', () => bumpNote(note.id, bump));
      report.addEventListener('click', () => reportNote(note.id, report));
      bumpWrap.append(bump, report, author);
      meta.append(tag, bumpWrap);
      card.append(message, meta);
      boardEl.append(card);
    });
  }

  async function bumpNote(noteId, button) {
    if (getBumpCount(noteId) >= MAX_BUMPS_PER_BROWSER) {
      statusEl.textContent = 'You reached the bump limit for this note.';
      button.disabled = true;
      return;
    }

    if (shouldDebounce(`bump:${noteId}`) || inFlightActions.has(`bump:${noteId}`)) {
      return;
    }

    const note = notes.find((item) => item.id === noteId);
    if (!note) return;

    const actionId = `bump:${noteId}`;
    inFlightActions.add(actionId);
    button.disabled = true;
    const nextBumps = (note.bumps ?? 0) + 1;

    const { data, error } = await supabase
      .from('notes')
      .update({ bumps: nextBumps })
      .eq('id', noteId)
      .eq('room', currentRoom)
      .select()
      .single();

    inFlightActions.delete(actionId);
    button.disabled = false;
    if (error) {
      console.error(error);
      statusEl.textContent = 'Could not bump that note.';
      return;
    }

    incrementBumpCount(noteId);
    const index = notes.findIndex((item) => item.id === noteId);
    if (index >= 0) notes[index] = data;
    render();
  }

  async function reportNote(noteId, button) {
    if (hasReported(noteId)) {
      button.disabled = true;
      return;
    }

    if (shouldDebounce(`report:${noteId}`) || inFlightActions.has(`report:${noteId}`)) {
      return;
    }

    const note = notes.find((item) => item.id === noteId);
    if (!note) return;

    const actionId = `report:${noteId}`;
    inFlightActions.add(actionId);
    button.disabled = true;
    const nextReports = (note.reports ?? 0) + 1;

    const { data, error } = await supabase
      .from('notes')
      .update({ reports: nextReports })
      .eq('id', noteId)
      .eq('room', currentRoom)
      .select()
      .single();

    inFlightActions.delete(actionId);
    if (error) {
      console.error(error);
      button.disabled = false;
      statusEl.textContent = 'Could not submit the report.';
      return;
    }

    markReported(noteId);
    const index = notes.findIndex((item) => item.id === noteId);
    if (index >= 0) notes[index] = data;
    statusEl.textContent = 'Thanks. Community reports help keep the board clean.';
    render();
  }

  roomFormEl.addEventListener('submit', (event) => {
    event.preventDefault();
    const nextRoom = normalizeRoom(roomInputEl.value);
    if (nextRoom === currentRoom) return;
    switchRoom(nextRoom);
  });

  publicWallButtonEl.addEventListener('click', () => {
    if (currentRoom === DEFAULT_ROOM) return;
    switchRoom(DEFAULT_ROOM);
  });

  searchEl.addEventListener('input', render);
  updateRoomUi();
  loadNotes();

  supabase.channel('public:notes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, loadNotes)
    .subscribe();
}

function switchRoom(nextRoom) {
  currentRoom = normalizeRoom(nextRoom);
  syncRoomInUrl();
  window.location.reload();
}

function syncRoomInUrl() {
  const url = new URL(window.location.href);
  if (currentRoom === DEFAULT_ROOM) {
    url.searchParams.delete('room');
  } else {
    url.searchParams.set('room', currentRoom);
  }
  window.history.replaceState({}, '', url.toString());
}

function updateRoomUi() {
  const isPublic = currentRoom === DEFAULT_ROOM;
  roomInputEl.value = isPublic ? '' : currentRoom;
  publicWallButtonEl.hidden = isPublic;
}

function roomLabel() {
  return currentRoom === DEFAULT_ROOM ? 'public wall' : `room "${currentRoom}"`;
}

function normalizeRoom(input) {
  if (!input) return DEFAULT_ROOM;

  const normalized = String(input)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);

  return normalized || DEFAULT_ROOM;
}

function shouldDebounce(actionKey) {
  const now = Date.now();
  const lastAt = lastActionAt.get(actionKey) ?? 0;
  if (now - lastAt < CLICK_DEBOUNCE_MS) {
    return true;
  }
  lastActionAt.set(actionKey, now);
  return false;
}

function readStore(key, fallbackValue) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallbackValue;
  } catch (error) {
    console.warn('Could not read local moderation storage.', error);
    return fallbackValue;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn('Could not persist local moderation storage.', error);
  }
}

function hasReported(noteId) {
  return new Set(readStore(REPORTED_NOTES_KEY, [])).has(noteId);
}

function markReported(noteId) {
  const reported = new Set(readStore(REPORTED_NOTES_KEY, []));
  reported.add(noteId);
  writeStore(REPORTED_NOTES_KEY, Array.from(reported));
}

function getBumpCount(noteId) {
  const counts = readStore(BUMP_COUNTS_KEY, {});
  return Number(counts[noteId] ?? 0);
}

function incrementBumpCount(noteId) {
  const counts = readStore(BUMP_COUNTS_KEY, {});
  counts[noteId] = getBumpCount(noteId) + 1;
  writeStore(BUMP_COUNTS_KEY, counts);
}
