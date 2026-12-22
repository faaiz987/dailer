import { describe, expect, it } from "vitest";
import type { Lead } from "../types";
import { analyzeHtml, buildNoWebsiteAudit, buildSocialAudit, websiteKind } from "../website";

function lead(overrides: Partial<Lead> = {}): Lead {
  return {
    placeId: "test1",
    title: "Crunch Fitness - Paradise Valley",
    categoryName: "Gym",
    email: "",
    contactName: "",
    emailLog: [],
    phone: "+16025550100",
    phoneRaw: "(602) 555-0100",
    phoneUnformatted: "+16025550100",
    totalScore: 4.3,
    reviewsCount: 12,
    reviewsDistribution: { "1": 1, "2": 1, "3": 2, "4": 4, "5": 30 },
    street: "",
    city: "Phoenix",
    state: "AZ",
    postalCode: "85032",
    neighborhood: "",
    countryCode: "US",
    formattedAddress: "",
    url: "",
    website: "https://example.com",
    claimThisBusiness: false,
    price: "",
    permanentlyClosed: false,
    temporarilyClosed: false,
    description: "",
    ownerDescription: "",
    hours: {},
    rank: 1,
    lat: 33,
    lng: -112,
    raw: {},
    status: "new",
    attempts: 0,
    lastCalledAt: null,
    nextCallbackAt: null,
    snoozeUntil: null,
    notes: "",
    history: [],
    importedAt: new Date().toISOString(),
    searchString: "",
    ...overrides,
  };
}

const FILLER = Array.from({ length: 340 }, (_, index) => `word${index}`).join(" ");

const modernHtml = `<!doctype html>
<html lang="en"><head>
<title>Crunch Fitness Paradise Valley | Gym & Classes</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Join Crunch Fitness Paradise Valley for classes, personal training and a free trial. Book online today.">
<style>@media (max-width: 640px) { .nav { display: none } }</style>
</head><body>
<h1>Train with us in Phoenix</h1>
<a href="tel:+16025550100">Call now</a>
<a href="https://www.booksy.com/en-us/shop/1234">Book a class</a>
<form><input type="email" placeholder="Email"><button>Get my free trial</button></form>
<a href="https://www.instagram.com/crunch">Instagram</a>
<script src="https://widget.intercom.io/widget/abc"></script>
<p>${FILLER}</p>
<footer>© ${new Date().getFullYear()} Crunch Fitness</footer>
</body></html>`;

const datedHtml = `<!doctype html>
<html><head><title>Flowhouse</title></head><body>
<center><h1>Flowhouse</h1></center>
<p>Call us for classes.</p>
<table><tr><td>Yoga</td></tr></table>
<footer>Copyright 2015</footer>
</body></html>`;

describe("website presence", () => {
  it("classifies no website, social profiles and real sites", () => {
    expect(websiteKind(lead({ website: "" }))).toBe("none");
    expect(websiteKind(lead({ website: "https://www.facebook.com/crunchphx" }))).toBe("social");
    expect(websiteKind(lead({ website: "linktr.ee/crunch" }))).toBe("social");
    expect(websiteKind(lead({ website: "crunch.com" }))).toBe("site");
  });

  it("builds a no-website opportunity with tailored services", () => {
    const audit = buildNoWebsiteAudit(lead({ website: "" }));
    expect(audit.status).toBe("none");
    expect(audit.score).toBeNull();
    expect(audit.issues[0].title).toBe("No website");
    expect(audit.recommendations[0].service).toBe("Website development");
    expect(audit.recommendations.some((rec) => /class/i.test(rec.title))).toBe(true);
    expect(audit.recommendations.some((rec) => rec.service === "Google Business Profile")).toBe(true);
  });

  it("treats a social profile as its own opportunity", () => {
    const audit = buildSocialAudit(lead({ website: "https://instagram.com/crunchphx" }));
    expect(audit.status).toBe("social");
    expect(audit.score).toBeLessThan(30);
    expect(audit.recommendations[0].service).toBe("Website development");
  });
});

describe("live page analysis", () => {
  it("scores a modern, bookable site highly and skips the big issues", () => {
    const audit = analyzeHtml(lead(), modernHtml, { url: "https://example.com", responseMs: 1200 });
    expect(audit.status).toBe("site");
    expect(audit.score).toBeGreaterThanOrEqual(70);
    expect(audit.scores?.conversion).toBeGreaterThanOrEqual(80);
    expect(audit.issues.map((issue) => issue.id)).not.toContain("no-viewport");
    expect(audit.issues.map((issue) => issue.id)).not.toContain("no-booking");
    expect(audit.issues.map((issue) => issue.id)).not.toContain("no-form");
    expect(audit.facts.some((fact) => fact.includes("booksy.com"))).toBe(true);
  });

  it("flags a dated, unresponsive page with targeted fixes", () => {
    const audit = analyzeHtml(lead({ title: "Flowhouse", categoryName: "Yoga studio" }), datedHtml, {
      url: "http://flowhouse.example",
      responseMs: 3200,
    });
    const ids = audit.issues.map((issue) => issue.id);
    expect(ids).toEqual(expect.arrayContaining(["no-viewport", "no-booking", "no-form", "no-tel", "dated"]));
    expect(audit.score).toBeLessThan(55);
    expect(audit.recommendations.some((rec) => rec.service === "Mobile-first redesign")).toBe(true);
    expect(audit.recommendations.some((rec) => rec.service === "Class & membership booking")).toBe(true);
    expect(audit.recommendations.some((rec) => rec.service === "Review generation")).toBe(true);
  });

  it("detects a 404 / placeholder page", () => {
    const html = "<html><head><title>Page not found</title></head><body><h1>404</h1></body></html>";
    const audit = analyzeHtml(lead(), html, { url: "https://example.com", responseMs: 800 });
    expect(audit.score).toBeLessThan(20);
    expect(audit.issues.some((issue) => issue.id === "broken-page")).toBe(true);
    expect(audit.recommendations[0].service).toBe("Website rebuild");
  });
});
