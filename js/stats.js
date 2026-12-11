// Global answer stats (Supabase) with an offline fallback.
// The publishable key is meant to ship in client code: the database only exposes the
// blindspot_submit / blindspot_stats functions to it, never the tables.
const CFG = {
  url: 'https://khtctpbicalfftgrfjem.supabase.co',
  key: 'sb_publishable_sX0FZZJdn_34UywDWkARBg_-r4pJPWP',
};

// What we expect before real data exists (designed difficulty, % correct). Shown as "estimate".
export const DESIGN_TARGET = [85, 70, 55, 35, 30, 25, 20, 15, 15, 10, 8, 5];

const store = {
  get(k, d) { try { const v = localStorage.getItem('bs:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bs:' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
export { store };

export function playerId() {
  let id = store.get('player', null);
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    }));
    store.set('player', id);
  }
  return id;
}

async function rpc(fn, body, ms = 5000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(`${CFG.url}/rest/v1/rpc/${fn}`, {
      method: 'POST', signal: ctl.signal,
      headers: { apikey: CFG.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; } finally { clearTimeout(timer); }
}

// Returns { total, correct, certain_total, certain_wrong, answers: {"9": 31, ...}, live: true } or null.
export async function submit(key, answer, confidence, viewMs) {
  const s = await rpc('blindspot_submit', { p_key: key, p_player: playerId(), p_answer: answer, p_confidence: confidence, p_view_ms: Math.round(viewMs) });
  return s && typeof s.total === 'number' ? { ...s, live: true } : null;
}

export async function fetchStats(key) {
  const s = await rpc('blindspot_stats', { p_key: key });
  return s && typeof s.total === 'number' ? { ...s, live: true } : null;
}
