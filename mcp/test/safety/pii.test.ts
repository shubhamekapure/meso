import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { piiMinimize, purgePiiVault } from "../../src/safety/index.js";

const h6 = (v: string) => createHash("sha256").update(v).digest("hex").slice(0, 6);
const red = (s: string) => piiMinimize({ s }) as { s: string };

describe("piiMinimize redaction", () => {
  it.each([
    "9876543210",
    "+91 98765 43210",
    "+91-9876543210",
    "09876543210",
    "98765-43210",
    "919876543210",
    "98765 43210",
  ])("phone %s", (p) => {
    const out = red(`call ${p} now`).s;
    expect(out).toMatch(/\[redacted:phone#[0-9a-f]{6}\]/);
    expect(out).not.toMatch(/\d{5}/);
  });
  it("phone hash uses normalized last 10 digits", () => {
    expect(red("+91 98765 43210").s).toContain(`phone#${h6("9876543210")}`);
    expect(red("9876543210").s).toBe(`[redacted:phone#${h6("9876543210")}]`);
  });
  it("email", () => {
    expect(red("mail Rahul.S@gmail.com pls").s).toBe(`mail [redacted:email#${h6("rahul.s@gmail.com")}] pls`);
  });
  it("UPI ids are not confused with emails", () => {
    for (const u of ["rahul@okaxis", "9876543210@ybl", "shop.name@paytm", "foo-bar@upi", "x1@oksbi"]) {
      const out = red(`pay ${u}`).s;
      expect(out).toMatch(/\[redacted:upi#/);
      expect(out).not.toMatch(/redacted:email/);
    }
  });
  it("Aadhaar", () => {
    expect(red("aadhaar 2345 6789 0123").s).toContain("redacted:aadhaar#");
    expect(red("aadhaar 234567890123").s).toContain("redacted:aadhaar#");
    expect(red("aadhaar 2345-6789-0123").s).toContain("redacted:aadhaar#");
    expect(red("2345 6789 0123").s).toContain(`aadhaar#${h6("234567890123")}`);
  });
  it("PAN", () => {
    expect(red("PAN ABCDE1234F ok").s).toBe(`PAN [redacted:pan#${h6("ABCDE1234F")}] ok`);
  });
  it("deep walks objects and arrays, keeps non-strings", () => {
    const rec = { a: [{ b: "ph 9876543210" }], n: 5, ok: true, nul: null, nested: { e: "a@b.com" } };
    const out = piiMinimize(rec) as any;
    expect(out.a[0].b).toContain("redacted:phone");
    expect(out.n).toBe(5);
    expect(out.ok).toBe(true);
    expect(out.nul).toBeNull();
    expect(out.nested.e).toContain("redacted:email");
    expect(rec.a[0].b).toBe("ph 9876543210"); // input not mutated
  });
  it("reveal returns the record unchanged", () => {
    const rec = { p: "9876543210" };
    expect(piiMinimize(rec, { reveal: true })).toBe(rec);
  });
  it("same value gives same hash", () => {
    expect(red("9876543210").s).toBe(red("+91 98765-43210").s);
  });
});

describe("piiMinimize false positives", () => {
  it.each([
    "Price ₹35,000 only",
    "Rs 9,87,654 total",
    "Rs. 3500000",
    "Price 35000.00",
    "Posted on 12-03-2024 at 10:30",
    "2024-03-12",
    "Pincode 560034 Bangalore",
    "Order OD123456789012345 shipped",
    "Order ID 408-1234567-1234567",
    "ASIN B09G9HD6PD",
    "Flat 1202, tower 4",
    "iPhone 14 128GB 6.1 inch",
    "Order 1234567890123456",
    "Model SM-S918B/DS",
    "Mixer on 14/02, 6 to 9pm",
    "Reach us @rahul on twitter",
    "Temp 36.5 degrees, 12345 steps",
  ])("leaves %s alone", (s) => {
    expect(red(s).s).toBe(s);
  });
});

describe("pii_vault", () => {
  it("stores originals and creates the table", () => {
    const db = new DatabaseSync(":memory:");
    const out = piiMinimize({ t: "call +91 98765 43210 or a@b.com or rahul@okaxis PAN ABCDE1234F" }, { db }) as any;
    expect(out.t).not.toMatch(/98765|a@b\.com|okaxis|ABCDE/);
    const rows = db.prepare("SELECT hash6, kind, value, created_at FROM pii_vault ORDER BY kind").all() as any[];
    expect(rows.map((r) => r.kind)).toEqual(["email", "pan", "phone", "upi"]);
    expect(rows.find((r) => r.kind === "phone").value).toBe("+91 98765 43210");
    expect(rows.find((r) => r.kind === "phone").hash6).toBe(h6("9876543210"));
    expect(new Date(rows[0].created_at).getTime()).toBeGreaterThan(0);
  });
  it("does not duplicate identical rows; reveal writes nothing", () => {
    const db = new DatabaseSync(":memory:");
    piiMinimize("9876543210", { db });
    piiMinimize("9876543210", { db });
    expect((db.prepare("SELECT COUNT(*) AS n FROM pii_vault").all() as any[])[0].n).toBe(2 - 1);
    const db2 = new DatabaseSync(":memory:");
    piiMinimize("9876543210", { db: db2, reveal: true });
    expect(() => db2.prepare("SELECT * FROM pii_vault").all()).toThrow();
  });
  it("purgePiiVault deletes old rows and returns count", () => {
    const db = new DatabaseSync(":memory:");
    piiMinimize("9876543210 and a@b.com", { db });
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
    db.prepare("INSERT INTO pii_vault VALUES (?,?,?,?)").run("aaaaaa", "phone", "x", old);
    db.prepare("INSERT INTO pii_vault VALUES (?,?,?,?)").run("bbbbbb", "email", "y", old);
    expect(purgePiiVault(db, 30)).toBe(2);
    expect((db.prepare("SELECT COUNT(*) AS n FROM pii_vault").all() as any[])[0].n).toBe(2);
    expect(purgePiiVault(db, 30)).toBe(0);
    expect(purgePiiVault(db, 0)).toBeGreaterThanOrEqual(0);
  });
  it("purge works on an empty database (creates table)", () => {
    expect(purgePiiVault(new DatabaseSync(":memory:"))).toBe(0);
  });
  it("ttlDays option purges on write", () => {
    const db = new DatabaseSync(":memory:");
    piiMinimize("x", { db });
    const old = new Date(Date.now() - 10 * 86_400_000).toISOString();
    db.prepare("INSERT INTO pii_vault VALUES (?,?,?,?)").run("aaaaaa", "phone", "x", old);
    piiMinimize("y", { db, ttlDays: 5 });
    expect((db.prepare("SELECT COUNT(*) AS n FROM pii_vault").all() as any[])[0].n).toBe(0);
  });
});
