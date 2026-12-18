import { neon } from '@neondatabase/serverless';
import { sqliteStore } from './localDatabase.js';
import { postgresStore } from './postgres.js';
import { fileStore } from './fileStore.js';

function openStore() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) return postgresStore(neon(url));
  if (process.env.VERCEL) {
    throw Object.assign(new Error('Storage unavailable'), { status: 503 });
  }
  const sqlite = process.getBuiltinModule?.('node:sqlite');
  return sqlite ? sqliteStore(sqlite.DatabaseSync) : fileStore();
}

// Keep the database lazy so the build never needs live credentials.
let instance;
const db = () => (instance ??= openStore());
export const store = {
  getSession: (slug) => db().getSession(slug),
  listSessions: () => db().listSessions(),
  createSession: (input) => db().createSession(input),
  updateSession: (slug, patch, allowed) => db().updateSession(slug, patch, allowed),
  deleteSession: (slug) => db().deleteSession(slug),
  resetSelections: (slug, generation) => db().resetSelections(slug, generation),
  setSelection: (slug, room, part, product, generation, expected) =>
    db().setSelection(slug, room, part, product, generation, expected),
  listSelectionHistory: (slug) => db().listSelectionHistory(slug),
  addRequest: (slug, input) => db().addRequest(slug, input),
  listRequests: (slug) => db().listRequests(slug),
  openRequestCounts: () => db().openRequestCounts(),
  updateRequest: (id, patch) => db().updateRequest(id, patch),
};
