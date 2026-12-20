import { neon } from "@neondatabase/serverless";
import { dbUrl } from "@/lib/session";

let ready: Promise<void> | null = null;

/** Vráti SQL klienta a pri prvom použití vytvorí tabuľku (nepotrebuje migrácie). */
export async function sql() {
  const q = neon(dbUrl());
  if (!ready) {
    ready = q`
      CREATE TABLE IF NOT EXISTS user_state (
        steam_id   TEXT PRIMARY KEY,
        data       JSONB NOT NULL,
        revision   INTEGER NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `.then(() => undefined);
    ready.catch(() => { ready = null; });
  }
  await ready;
  return q;
}
