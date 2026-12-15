const TRACKERS = new Set(["fbclid", "gclid", "otracker", "lid", "tag", "ref", "ref_", "srsltid", "si", "igsh", "msclkid", "gbraid", "wbraid", "mc_cid", "mc_eid", "_ga", "pf_rd_r", "pf_rd_p", "pd_rd_r", "pd_rd_w", "pd_rd_wg", "linkcode", "ascsubtag"]);

export function normalizeUrl(input: string): { url: string; removed_params: string[] } {
  const u = new URL(input.trim());
  const removed: string[] = [];
  u.hash = "";
  u.hostname = u.hostname.toLowerCase();
  if ((u.protocol === "http:" && u.port === "80") || (u.protocol === "https:" && u.port === "443")) u.port = "";

  const host = u.hostname;
  const amazon = /(^|\.)amazon\.[a-z.]+$/.test(host);
  if (amazon) {
    const m = u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/ASIN)\/([A-Z0-9]{10})(?:[/?]|$)/i);
    if (m) {
      for (const k of u.searchParams.keys()) removed.push(k);
      const base = host.replace(/^(www|m|smile)\./, "");
      return { url: `https://www.${base}/dp/${m[1].toUpperCase()}`, removed_params: removed };
    }
  }
  const keys = [...new Set(u.searchParams.keys())];
  for (const k of keys) {
    const lk = k.toLowerCase();
    if (lk.startsWith("utm_") || TRACKERS.has(lk)) {
      u.searchParams.delete(k);
      removed.push(k);
    }
  }
  u.searchParams.sort();
  let out = u.toString();
  if (u.pathname.length > 1 && u.pathname.endsWith("/") && !u.search) out = out.replace(/\/$/, "");
  return { url: out, removed_params: removed };
}
