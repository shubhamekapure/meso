import type { DB } from "./db.js";
import { now } from "./db.js";
import { getProfile } from "./budget.js";

export interface Location {
  city: string | null; region: string | null; country: string | null; lat: number | null; lon: number | null;
  source: "profile" | "ip" | "cache"; fetched_at: string;
}
const TTL_MS = 24 * 3600_000;

async function getJson(url: string): Promise<any> {
  const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "meso/0.1" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

export async function locate(db: DB, refresh = false, getter: (u: string) => Promise<any> = getJson): Promise<{ ok: true; location: Location } | { ok: false; error: string; message: string }> {
  const home = getProfile(db, "home_city");
  if (typeof home === "string" && home.trim()) {
    return { ok: true, location: { city: home.trim(), region: null, country: null, lat: null, lon: null, source: "profile", fetched_at: now() } };
  }
  // Desktop-extension setting (optional). Ignore empty or unsubstituted placeholders.
  const envCity = (process.env.MESO_HOME_CITY ?? "").trim();
  if (envCity && !envCity.includes("${")) {
    return { ok: true, location: { city: envCity, region: null, country: null, lat: null, lon: null, source: "profile", fetched_at: now() } };
  }
  if (!refresh) {
    const c = db.prepare("SELECT data, fetched_at FROM location_cache WHERE key='ip'").get() as { data: string; fetched_at: string } | undefined;
    if (c && Date.now() - Date.parse(c.fetched_at) < TTL_MS) {
      return { ok: true, location: { ...JSON.parse(c.data), source: "cache", fetched_at: c.fetched_at } };
    }
  }
  let loc: Omit<Location, "source" | "fetched_at"> | null = null;
  try {
    const j = await getter("https://ipinfo.io/json");
    const [lat, lon] = String(j.loc ?? "").split(",").map(Number);
    if (j.city) loc = { city: j.city, region: j.region ?? null, country: j.country ?? null, lat: Number.isFinite(lat) ? lat : null, lon: Number.isFinite(lon) ? lon : null };
  } catch { /* try fallback */ }
  if (!loc) {
    try {
      const j = await getter("https://ipapi.co/json/");
      if (j.city) loc = { city: j.city, region: j.region ?? null, country: j.country_code ?? j.country ?? null, lat: j.latitude ?? null, lon: j.longitude ?? null };
    } catch { /* fall through */ }
  }
  if (!loc) return { ok: false, error: "locate_failed", message: "Could not determine location; set profile home_city." };
  const at = now();
  db.prepare("INSERT INTO location_cache (key, data, fetched_at) VALUES ('ip',?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data, fetched_at=excluded.fetched_at").run(JSON.stringify(loc), at);
  return { ok: true, location: { ...loc, source: "ip", fetched_at: at } };
}
