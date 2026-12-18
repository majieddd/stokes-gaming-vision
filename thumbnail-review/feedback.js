const endpoint = "https://stokes-review-sync.majied-lafleur.chatgpt.site";
const prefix = "stokes.feedback.v1:";
const valid = value => typeof value === "string" && /^[a-f0-9]{48}$/.test(value);

function secret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, "0")).join("");
}

export async function post(action, data) {
  const response = await fetch(endpoint + "/" + action, {
    method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
    body: JSON.stringify(data), keepalive: action === "save", signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : "request");
  return response.json();
}

function read(key) {
  try { return JSON.parse(localStorage.getItem(prefix + key)); }
  catch { return null; }
}

function write(key, value) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    throw new Error("storage");
  }
}

export function feedbackError(error) {
  if (error.message === "storage") return "Allow this browser to save site data, then try again.";
  if (error.message === "unavailable") return "This link is unavailable. Check that you have the complete link.";
  return "Couldn’t connect. Check your connection and try again.";
}

export function sharingSession(route, url) {
  const params = new URLSearchParams(url.hash.slice(1));
  const room = params.get("room");
  const owner = params.get("owner");
  const guest = params.has("room") && !params.has("owner");
  const slot = Number(params.get("slot"));
  const key = "group:" + JSON.stringify(route.batches.map(b => [b.deck, b.title, b.items.map(item => item.id)]));
  const invalid = route.error || (params.has("room") && !valid(room)) || (params.has("owner") && (!valid(owner) || !valid(room)))
    || (guest && (!Number.isInteger(slot) || slot < 0 || slot > 14));
  let provision, access;
  return {
    guest, room, invalid, importing: params.has("owner"),
    slot: guest && params.has("slot") ? slot : null,
    async ready() {
      if (guest || invalid) throw new Error("unavailable");
      if (!provision) {
        provision = (async () => {
          // A private link is checked before it can replace a local organizer key.
          if (owner) {
            access = { room, owner };
            await post("results", access);
            write(key, access);
          } else {
            // Other tabs may have started sharing since this page was opened.
            const cached = read(key);
            access = valid(cached?.room) && valid(cached?.owner) ? cached : { room: secret(), owner: secret() };
            write(key, access);
            await post("create", { ...access, sizes: route.batches.map(b => b.items.length) });
          }
        })().catch(error => { provision = null; throw error; });
      }
      await provision;
      return access;
    }
  };
}

export function remembered(room) {
  const record = read("person:" + room);
  if (valid(record?.viewer) && record.name) return record;
  return null;
}

export async function join(room, name) {
  const key = "identity:" + room + ":" + name;
  const cached = read(key);
  const person = { name, viewer: valid(cached) ? cached : secret() };
  if (!valid(room)) throw new Error("unavailable");
  write(key, person.viewer);
  await post("join", { room, ...person });
  write("person:" + room, person);
  return person;
}

// Store each latest edit before sending it. A second edit during a request must
// survive the first acknowledgement, including a vote cleared in Overview.
export function syncVotes(room, viewer, status) {
  const namespace = "outbox:" + room + ":" + viewer + ":";
  let timer, busy = false, stopped = false;
  const pending = new Map();
  function readOutbox() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(prefix + namespace)) continue;
        const entry = read(key.slice(prefix.length));
        if (entry) pending.set(key.slice(prefix.length), entry);
      }
    } catch { /* Retain in-memory edits if browser storage is full. */ }
  }
  readOutbox();
  function schedule(delay = 0) {
    clearTimeout(timer);
    if (!busy && !stopped) timer = setTimeout(flush, delay);
  }
  function transmit(entries) { return post("save", { room, viewer, entries }); }
  async function flush() {
    if (busy || stopped || !pending.size) return;
    busy = true;
    const sent = [...pending].slice(0, 8);
    let retry = false;
    try {
      await transmit(sent.map(([, entry]) => entry));
      for (const [key, entry] of sent) {
        if (pending.get(key) === entry) pending.delete(key);
        if (read(key)?.revision === entry.revision) localStorage.removeItem(prefix + key);
      }
    } catch {
      retry = true;
    } finally {
      busy = false;
      if (!stopped) {
        status(retry ? "pending" : pending.size ? "saving" : "saved");
        if (pending.size) schedule(retry ? 7000 : 0);
      }
    }
  }
  function resume() { schedule(); }
  function finish() {
    if (pending.size) transmit([...pending.values()].slice(0, 8)).catch(() => {});
  }
  function background() { if (document.hidden) finish(); else resume(); }
  window.addEventListener("online", resume);
  window.addEventListener("pagehide", finish);
  document.addEventListener("visibilitychange", background);
  status(pending.size ? "saving" : "ready");
  schedule();
  let last = 0;
  return {
    edit(video, option, record, typing) {
      const key = namespace + video + ":" + option;
      last = Math.max(Date.now(), last + 1, (read(key)?.revision || 0) + 1);
      const entry = { video, option, ...record, revision: last };
      pending.set(key, entry);
      try { write(key, entry); status("saving"); } catch { status("storage"); }
      schedule(typing ? 400 : 0);
    },
    get pending() { return pending.size; },
    stop() {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", resume);
      window.removeEventListener("pagehide", finish);
      document.removeEventListener("visibilitychange", background);
      finish();
    }
  };
}

export function rank(items, results) {
  const options = new Map();
  for (const feedback of results) {
    const item = items[feedback.optionNumber - 1];
    if (!item) continue;
    if (!options.has(item)) options.set(item, { item, responses: [], yes: 0, maybe: 0, no: 0, votes: 0 });
    const row = options.get(item);
    row.responses.push(feedback);
    if (feedback.rating) {
      row[feedback.rating]++;
      row.votes++;
    }
  }
  const ranked = [...options.values()];
  for (const row of ranked) row.score = row.votes ? (row.yes + row.maybe / 2) / row.votes : -1;
  return ranked.sort((a, b) => b.score - a.score || b.votes - a.votes || a.item.number - b.item.number);
}
