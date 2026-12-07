import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.resolve("data");
const STATE_FILE = path.join(DATA_DIR, "state.json");

function ensureFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STATE_FILE)) {
    const initial = { guilds: {}, history: [] };
    fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2));
  }
}

export function loadState() {
  try {
    ensureFile();
    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      guilds: parsed.guilds && typeof parsed.guilds === "object" ? parsed.guilds : {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch (err) {
    console.error("[Storage Load Error]:", err.message);
    return { guilds: {}, history: [] };
  }
}

export function saveState(state) {
  try {
    ensureFile();
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error("[Storage Save Error]:", err.message);
  }
}

export function recordPlayedTrack(state, guildId, track, requesterId = null) {
  if (!track?.info) return;
  const entry = {
    timestamp: new Date().toISOString(),
    guildId,
    title: track.info.title || "Unknown",
    author: track.info.author || "Unknown",
    uri: track.info.uri || null,
    durationMs: track.info.length || 0,
    requestedBy: requesterId || track.requester?.id || null,
  };
  console.log(`[Played] (${guildId}) ${entry.title} — ${entry.author}`);
  state.history.push(entry);
  if (state.history.length > 500) {
    state.history = state.history.slice(-500);
  }
  saveState(state);
}
