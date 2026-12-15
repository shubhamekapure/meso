// Registrable-domain grouping with a small public-suffix list.
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "ac", "edu", "nic", "res", "ltd", "plc", "or", "ne", "go"]);
const MULTI_CC = new Set(["in", "uk", "au", "nz", "za", "jp", "kr", "br", "sg", "my", "id", "pk", "bd", "lk", "ng", "ke", "hk", "tw", "tr", "mx", "ar", "cn", "th", "ph", "vn"]);
const EXTRA_SUFFIXES = new Set(["github.io", "blogspot.com", "herokuapp.com", "vercel.app", "netlify.app", "pages.dev", "web.app"]);

export function hostOf(urlOrHost: string): string {
  let h = urlOrHost.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(h)) {
    try { h = new URL(h).hostname; } catch { /* fallthrough */ }
  }
  return h.toLowerCase().replace(/\.$/, "").replace(/:\d+$/, "");
}

export function registrableDomain(urlOrHost: string): string {
  const host = hostOf(urlOrHost);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":") || !host.includes(".")) return host;
  const parts = host.split(".");
  const last2 = parts.slice(-2).join(".");
  if (EXTRA_SUFFIXES.has(last2)) return parts.slice(-3).join(".");
  const tld = parts[parts.length - 1];
  const sld = parts[parts.length - 2];
  if (parts.length >= 3 && tld.length === 2 && MULTI_CC.has(tld) && SECOND_LEVEL.has(sld)) {
    return parts.slice(-3).join(".");
  }
  return last2;
}
