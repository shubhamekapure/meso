import { describe, it, expect } from "vitest";
import { parseShortcuts, sourcePack, subredditsFor } from "../src/sourcepack.js";

const doms = (a: { domain: string }[]) => a.map((s) => s.domain);

describe("shortcuts", () => {
  it("parses reddit://, fb:, site: and strips them", () => {
    const r = parseShortcuts("reddit://r/gurgaon fb: site:olx.in used sofa");
    expect(r.query).toBe("used sofa");
    expect(r.forced.map((f) => f.key).sort()).toEqual(["facebook", "reddit", "site:olx.in"]);
    expect(r.forced[0].sub).toBe("gurgaon");
  });
  it("r/<sub>, x:// and twitter://", () => {
    expect(parseShortcuts("r/delhi pizza").forced[0]).toEqual({ key: "reddit", sub: "delhi" });
    expect(parseShortcuts("x://foo pizza").forced[0].key).toBe("x.com");
    expect(parseShortcuts("twitter: pizza").forced[0].key).toBe("x.com");
  });
  it("forced sources come first with why requested by user", () => {
    const p = sourcePack({ query: "amazon: cartoon hoodie", intent: "buy-catalog" });
    expect(p.mandatory[0].domain).toBe("amazon.in");
    expect(p.mandatory[0].why).toBe("requested by user");
    expect(p.shortcuts).toEqual(["amazon:"]);
    expect(p.mandatory[0].urls[0]).toBe("https://www.amazon.in/s?k=cartoon%20hoodie");
  });
});

describe("city mapping", () => {
  it("gurgaon -> gurgaon + delhi", () => {
    expect(subredditsFor("Gurgaon")).toEqual(["gurgaon", "delhi"]);
    expect(subredditsFor("Gurugram")).toEqual(["gurgaon", "delhi"]);
    expect(subredditsFor("delhi")).toEqual(["delhi", "gurgaon", "noida"]);
    expect(subredditsFor("kochi")).toEqual(["Kochi"]);
  });
});

describe("packs", () => {
  it("flat near Udyog Vihar Gurgaon", () => {
    const p = sourcePack({ query: "flat near Udyog Vihar Gurgaon", intent: "rentals" });
    expect(doms(p.mandatory)).toEqual(["reddit.com", "facebook.com", "x.com"]);
    expect(p.city).toBe("gurgaon");
    expect(p.mandatory[0].urls[0]).toContain("/r/gurgaon/search/?q=flat%20near%20Udyog%20Vihar%20Gurgaon&restrict_sr=1&sort=new&t=month");
    expect(p.mandatory[0].urls.some((u) => u.includes("/r/delhi/"))).toBe(true);
    expect(p.mandatory[1].urls.some((u) => u.includes("/marketplace/gurgaon/propertyrentals"))).toBe(true);
    expect(doms(p.recommended)).toContain("nobroker.in");
    expect(p.google_queries[0]).toContain("site:x.com");
    expect(p.notes.join(" ")).toContain("unverified");
  });
  it("flatmate near Udyog Vihar Gurgaon -> reddit, facebook, x", () => {
    expect(doms(sourcePack({ query: "flatmate near Udyog Vihar Gurgaon", intent: "flatmates" }).mandatory)).toEqual(["reddit.com", "facebook.com", "x.com"]);
  });
  it("used iPhone 14 Gurgaon: x recommended only", () => {
    const p = sourcePack({ query: "used iPhone 14 Gurgaon", intent: "p2p-listing" });
    expect(doms(p.mandatory)).toEqual(["reddit.com", "facebook.com"]);
    expect(doms(p.recommended)).toContain("x.com");
    expect(p.mandatory[1].urls[0]).toBe("https://www.facebook.com/marketplace/gurgaon/search?query=used%20iPhone%2014%20Gurgaon");
  });
  it("cartoon hoodie size M: retailers mandatory, no social", () => {
    const p = sourcePack({ query: "cartoon hoodie size M", intent: "buy-catalog" });
    expect(doms(p.mandatory)).toEqual(["thesouledstore.com", "bewakoof.com"]);
    expect(p.google_queries).toEqual(["cartoon hoodie size M buy online india", "cartoon hoodie size M price india"]);
  });
  it("compare adds reddit as recommended only", () => {
    const p = sourcePack({ query: "gaming laptop under 80000", intent: "compare" });
    expect(doms(p.mandatory)).not.toContain("reddit.com");
    expect(p.recommended.find((s) => s.domain === "reddit.com")!.urls[0]).toContain("/r/IndianGaming/");
  });
  it("other with local words triggers community; without does not", () => {
    expect(doms(sourcePack({ query: "anyone recommend a good gym", intent: "other", city: "Pune" }).mandatory)).toContain("facebook.com");
    expect(sourcePack({ query: "history of tea", intent: "other" }).mandatory).toEqual([]);
  });
  it("information: no mandatory social, bank site recommended, month query", () => {
    const p = sourcePack({ query: "HDFC FD rates", intent: "information" });
    expect(p.mandatory).toEqual([]);
    expect(doms(p.recommended)).toContain("hdfcbank.com");
    expect(p.google_queries[1]).toMatch(/\d{4}$/);
  });
  it("event pack and limits", () => {
    for (const intent of ["event", "rentals", "flatmates", "p2p-listing", "place-service", "person-match", "buy-catalog", "compare", "information", "other"] as const) {
      const p = sourcePack({ query: "fb: reddit: x: olx: party near me delhi", intent, city: "Delhi" });
      expect(p.mandatory.length).toBeLessThanOrEqual(3);
      expect(p.mandatory.length + p.recommended.length).toBeLessThanOrEqual(8);
      expect(p.google_queries.length).toBeLessThanOrEqual(2);
    }
    const e = sourcePack({ query: "techno party", intent: "event", city: "Mumbai" });
    expect(e.mandatory[1].urls[0]).toBe("https://www.facebook.com/events/search/?q=techno%20party%20Mumbai");
  });
  it("URL-encodes special characters", () => {
    const p = sourcePack({ query: "2BHK & pets/garden?", intent: "rentals", city: "Pune" });
    expect(p.mandatory[0].urls[0]).toContain("q=2BHK%20%26%20pets%2Fgarden%3F");
  });
});

describe("outside India", () => {
  it("London flat: r/london + facebook mandatory, spareroom/rightmove recommended", () => {
    const p = sourcePack({ query: "flat near Shoreditch", intent: "rentals", city: "London", country: "GB" });
    expect(doms(p.mandatory).slice(0, 2)).toEqual(["reddit.com", "facebook.com"]);
    expect(p.mandatory[0].urls[0]).toContain("/r/london/");
    expect(p.mandatory[1].urls.some((u) => u.includes("/marketplace/london/propertyrentals"))).toBe(true);
    expect(doms(p.recommended)).toEqual(expect.arrayContaining(["spareroom.co.uk", "rightmove.co.uk"]));
    expect(doms(p.recommended)).not.toContain("nobroker.in");
  });
  it("London bike: reddit + facebook mandatory, cross-reddit search", () => {
    const p = sourcePack({ query: "used bike", intent: "p2p-listing", city: "London", country: "GB" });
    expect(doms(p.mandatory)).toEqual(["reddit.com", "facebook.com"]);
    expect(p.mandatory[0].urls.some((u) => u.startsWith("https://www.reddit.com/search/"))).toBe(true);
    expect(doms(p.recommended)).toContain("gumtree.com");
  });
  it("US e-commerce: amazon.com mandatory, google mentions United States", () => {
    const p = sourcePack({ query: "Sony WH-1000XM5 best price", intent: "compare", country: "US" });
    expect(doms(p.mandatory)).toContain("amazon.com");
    expect(doms(p.mandatory)).not.toContain("amazon.in");
    expect(p.google_queries.every((g) => g.includes("United States"))).toBe(true);
    expect(p.country).toBe("US");
  });
  it("Berlin used bike -> kleinanzeigen.de recommended", () => {
    const p = sourcePack({ query: "used bike", intent: "p2p-listing", city: "Berlin", country: "DE" });
    expect(doms(p.recommended)).toContain("kleinanzeigen.de");
    expect(p.mandatory[0].urls[0]).toContain("/r/berlin/");
  });
  it("unknown city Tbilisi: subreddit guess noted", () => {
    const p = sourcePack({ query: "flatmate", intent: "flatmates", city: "Tbilisi", country: "GE" });
    expect(p.mandatory[0].urls[0]).toContain("/r/tbilisi/");
    expect(p.notes.join(" ")).toMatch(/guess/);
  });
  it("New York maps to newyorkcity; Indian city implies IN", () => {
    expect(sourcePack({ query: "sofa", intent: "p2p-listing", city: "New York", country: "US" }).mandatory[0].urls[0]).toContain("/r/newyorkcity/");
    expect(sourcePack({ query: "sofa", intent: "p2p-listing", city: "Pune", country: "US" }).country).toBe("IN");
  });
});
