import type {
  Lead,
  Severity,
  WebsiteAudit,
  WebsiteIssue,
  WebsiteRecommendation,
  WebsiteStatus,
} from "./types";

/**
 * Browser pages cannot read other domains directly, so the public page is read
 * through Jina Reader (a public, CORS-enabled page reader). Only the business's
 * public website URL is sent; no lead or call data leaves the browser.
 */
const READER_BASE = "https://r.jina.ai/";
const READER_TIMEOUT_MS = 45_000;

const SOCIAL_HOSTS = [
  "facebook.com",
  "fb.com",
  "instagram.com",
  "twitter.com",
  "x.com",
  "tiktok.com",
  "linkedin.com",
  "youtube.com",
  "pinterest.com",
  "linktr.ee",
  "linkin.bio",
  "beacons.ai",
  "yelp.com",
];

const BOOKING_HOSTS = [
  "calendly.com",
  "acuityscheduling.com",
  "square.site",
  "squareup.com",
  "booksy.com",
  "vagaro.com",
  "mindbodyonline.com",
  "opentable.com",
  "resy.com",
  "toasttab.com",
  "chownow.com",
  "schedulicity.com",
  "styleseat.com",
  "setmore.com",
  "simplybook.me",
  "appointy.com",
  "zocdoc.com",
  "gingr.com",
  "honeybook.com",
  "sawyer.com",
];

const CHAT_SIGNALS = [
  "intercom",
  "drift.com",
  "tidio",
  "tawk.to",
  "crisp.chat",
  "livechat",
  "zendesk",
  "freshchat",
  "olark",
  "hubspot",
  "messenger",
  "whatsapp",
];

const BOOKING_TEXT =
  /\b(book(ing)?( now| online| an? appointment)?|reserve|reservation|appointment|schedule (a|an|your)|order online|request a quote|get a quote|free estimate)\b/i;

const CTA_TEXT =
  /\b(book|reserve|schedule|appointment|contact us|call (us|now|today)|get a quote|free (quote|estimate|consultation)|order online|buy now|shop now|get started|request (a|an) (quote|appointment|consultation)|sign up)\b/i;

const CURRENT_YEAR = new Date().getFullYear();

/* ---------------------------------- URLs ---------------------------------- */

export function websiteUrl(website: string): string {
  const value = (website ?? "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value.replace(/^\/+/, "")}`;
}

export function websiteDomain(website: string): string {
  const url = websiteUrl(website);
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return url.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  }
}

function hostOf(value: string): string {
  try {
    return new URL(value.startsWith("http") ? value : `https://${value}`).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function websiteKind(lead: Pick<Lead, "website">): Exclude<WebsiteStatus, "error"> {
  if (!lead.website || !lead.website.trim()) return "none";
  const host = hostOf(lead.website);
  if (host && SOCIAL_HOSTS.some((social) => host === social || host.endsWith(`.${social}`))) return "social";
  return "site";
}

/* -------------------------------- Industry -------------------------------- */

type Industry =
  | "fitness"
  | "food"
  | "beauty"
  | "medical"
  | "home"
  | "professional"
  | "property"
  | "auto"
  | "retail"
  | "pets"
  | "education"
  | "creative"
  | "general";

interface Playbook {
  label: string;
  pages: string;
  booking: { service: string; title: string; detail: string } | null;
  capture: { service: string; title: string; detail: string };
  extras: { service: string; title: string; detail: string }[];
}

function industryOf(lead: Lead): Industry {
  const hay = `${lead.categoryName ?? ""} ${lead.title ?? ""}`.toLowerCase();
  if (/(dentist|dental|orthodont|clinic|medical|doctor|physician|chiro|physio|therap|dermatolog|optometr|urgent care|veterinar|veterinary|surgeon|health)/.test(hay)) {
    return "medical";
  }
  if (/(gym|fitness|crossfit|yoga|pilates|boxing|martial|climb|dance|barre|athletic|personal train)/.test(hay)) return "fitness";
  if (/(restaurant|cafe|coffee|bakery|bake shop|bar\b|brewery|pizza|grill|sushi|taco|kitchen|bistro|deli|juice|tea house|dining|wine|donut|ice cream|food truck)/.test(hay)) {
    return "food";
  }
  if (/(salon|hair|nail|barber|spa\b|massage|lash|brow|wax|aesthetic|beauty|skin care|skincare|makeup)/.test(hay)) return "beauty";
  if (/(plumb|electric|hvac|heating|air condition|roof|contractor|construction|landscap|lawn|clean(ing|er)|pest|handyman|garage door|pool service|remodel|fence|paint(ing|er)|flooring|moving|restoration|septic)/.test(hay)) {
    return "home";
  }
  if (/(lawyer|attorney|law firm|legal|accountant|accounting|cpa|tax|bookkeep|insurance|financ|mortgage|consult|advisor|notary)/.test(hay)) {
    return "professional";
  }
  if (/(real estate|realtor|property manage|apartment|hotel|motel|lodging|resort|vacation rental|condo|coworking)/.test(hay)) return "property";
  if (/(auto|car wash|mechanic|tire|detail(ing|er)|dealership|collision|body shop|oil change|motorcycle|rv\b)/.test(hay)) return "auto";
  if (/(retail|store|boutique|shop|market|florist|gift|jewel|furniture|clothing|apparel)/.test(hay)) return "retail";
  if (/(pet|dog|cat|groomer|animal)/.test(hay)) return "pets";
  if (/(school|academy|tutor|learning|daycare|preschool|driving school|music lesson|education|college)/.test(hay)) return "education";
  if (/(photograph|videograph|wedding|event|dj\b|studio|print|sign shop|creative|design|marketing agency)/.test(hay)) return "creative";
  return "general";
}

function playbookFor(industry: Industry): Playbook {
  switch (industry) {
    case "fitness":
      return {
        label: "fitness studio",
        pages: "class timetable, membership pricing, trainer bios and a free-trial page",
        booking: {
          service: "Class & membership booking",
          title: "Let members book classes and join online",
          detail:
            "Publish the live timetable and take bookings or membership sign-ups directly on the site (Mindbody, Glofox or a custom scheduler), so front-desk staff stop handling every reservation by phone.",
        },
        capture: {
          service: "Trial lead funnel",
          title: "Turn visitors into trial bookings",
          detail:
            "A short free-trial form (name, phone, preferred class time) with an instant confirmation text captures the people who are not ready to buy a membership yet.",
        },
        extras: [
          {
            service: "Member portal",
            title: "Member login, check-in and payments",
            detail: "Give members a place to see their plan, freeze it, update billing and check in, which reduces admin calls.",
          },
          {
            service: "Transformation gallery",
            title: "Results and trainer credibility",
            detail: "Before/after galleries, trainer certifications and member reviews do the selling before the first visit.",
          },
        ],
      };
    case "food":
      return {
        label: "restaurant",
        pages: "menu, reservations, private events and location pages",
        booking: {
          service: "Reservations & online ordering",
          title: "Take reservations and orders without the phone",
          detail:
            "Add table reservations (OpenTable or Resy) plus pickup/delivery ordering (Toast or ChowNow) so the dinner rush does not depend on someone answering the phone.",
        },
        capture: {
          service: "Catering & events form",
          title: "Capture catering and party enquiries",
          detail: "A dedicated catering/private-event form with date, headcount and budget turns large orders into tracked leads instead of voicemails.",
        },
        extras: [
          {
            service: "Digital menu",
            title: "A fast, photo-rich menu",
            detail: "An always-current menu with prices, dietary tags and photos keeps guests from bouncing to a PDF or a delivery app.",
          },
          {
            service: "Loyalty & SMS offers",
            title: "Bring regulars back",
            detail: "A signup for offers and a simple loyalty/points flow turns one-time diners into repeat visits you can message directly.",
          },
        ],
      };
    case "beauty":
      return {
        label: "salon & spa",
        pages: "services and prices, stylist profiles, gallery and booking",
        booking: {
          service: "Online appointment booking",
          title: "24/7 self-scheduling",
          detail:
            "Let clients book, reschedule and pay deposits online (Booksy, Vagaro or Square Appointments) with automated reminders that cut no-shows.",
        },
        capture: {
          service: "New-client intake",
          title: "Capture first-time clients",
          detail: "A short new-client form (service interest, preferred stylist, first visit) feeds your booking system and lets you follow up by text.",
        },
        extras: [
          {
            service: "Price list & stylist pages",
            title: "Publish services and prices",
            detail: "Clear service menus, durations and stylist portfolios answer the questions clients call about most.",
          },
          {
            service: "Gift cards & prepayments",
            title: "Sell gift cards online",
            detail: "Digital gift cards and deposits increase upfront revenue and reduce last-minute cancellations.",
          },
        ],
      };
    case "medical":
      return {
        label: "practice",
        pages: "services, providers, insurance and new-patient info",
        booking: {
          service: "Patient appointment booking",
          title: "Online scheduling for patients",
          detail:
            "Add appointment requests or real-time scheduling (Zocdoc, SimplePractice or your EHR's booking link) so patients do not have to call during office hours.",
        },
        capture: {
          service: "New-patient intake forms",
          title: "Digital intake before the visit",
          detail: "Online intake and insurance forms save front-desk time and reduce no-shows with automated reminders.",
        },
        extras: [
          {
            service: "Insurance & pricing page",
            title: "Answer the cost question",
            detail: "A clear insurance/payment page filters out mismatched patients and reduces repetitive phone questions.",
          },
          {
            service: "Provider credibility",
            title: "Provider bios and outcomes",
            detail: "Credentials, patient reviews and before/after galleries build the trust that makes someone choose you over a chain.",
          },
        ],
      };
    case "home":
      return {
        label: "home-services company",
        pages: "service pages, service-area pages, project gallery and quote form",
        booking: {
          service: "Instant quote request",
          title: "Capture jobs with a quote form",
          detail:
            "A step-by-step quote request (service, address, photos, preferred time) qualifies jobs before the first call and can pipe straight into Jobber or Housecall Pro.",
        },
        capture: {
          service: "Emergency call CTA",
          title: "Make the phone impossible to miss",
          detail: "A sticky tap-to-call bar and a 24/7 emergency message capture urgent jobs, which are the highest-margin enquiries.",
        },
        extras: [
          {
            service: "Service-area pages",
            title: "Rank in each city you serve",
            detail: "One page per city/service combination with local photos and reviews is the cheapest way to win nearby searches.",
          },
          {
            service: "Project gallery",
            title: "Show the work",
            detail: "Before/after project galleries with neighbourhood names and reviews shorten the trust gap for big-ticket jobs.",
          },
        ],
      };
    case "professional":
      return {
        label: "professional practice",
        pages: "practice areas, attorney/advisor profiles, results and consultation booking",
        booking: {
          service: "Consultation booking",
          title: "Book consultations online",
          detail:
            "A consultation scheduler with intake questions (matter type, urgency, contact details) sorts qualified enquiries from tyre-kickers before you spend time on a call.",
        },
        capture: {
          service: "Secure intake form",
          title: "Structured case enquiries",
          detail: "A guided intake form captures the facts you need, sets expectations and can send an automatic acknowledgement.",
        },
        extras: [
          {
            service: "Practice-area content",
            title: "Pages that answer real questions",
            detail: "Plain-language pages for each service plus FAQs are what rank locally and reassure people before they call.",
          },
          {
            service: "Reviews & case results",
            title: "Proof and credibility",
            detail: "Testimonials, case results and credentials placed next to each call to action increase conversion.",
          },
        ],
      };
    case "property":
      return {
        label: "property business",
        pages: "listings, neighbourhood guides, gallery and enquiry forms",
        booking: {
          service: "Tour & viewing scheduler",
          title: "Book viewings automatically",
          detail: "Let prospects pick a slot for a showing or tour, with confirmation and reminders, instead of playing phone tag.",
        },
        capture: {
          service: "Property enquiry form",
          title: "Qualify enquiries instantly",
          detail: "Budget, move-in date and must-haves in one short form let you route serious buyers or renters to the right person.",
        },
        extras: [
          {
            service: "Listing search",
            title: "Searchable listings",
            detail: "A map/list view with filters and saved favourites keeps visitors on your site instead of a portal.",
          },
          {
            service: "Neighbourhood guides",
            title: "Local content that ranks",
            detail: "Area guides with schools, commute times and photos win long-tail searches and build trust.",
          },
        ],
      };
    case "auto":
      return {
        label: "auto business",
        pages: "services, pricing, booking and a trust-building gallery",
        booking: {
          service: "Service scheduling",
          title: "Book service appointments online",
          detail: "Let customers choose a service, date and time, with vehicle details captured up front, so the shop schedule fills itself.",
        },
        capture: {
          service: "Instant estimate form",
          title: "Quote jobs before they call",
          detail: "A year/make/model + service form gives an instant ballpark and captures the lead even after hours.",
        },
        extras: [
          {
            service: "Inventory / services catalog",
            title: "Show what you offer",
            detail: "Searchable inventory or a clear service menu with prices answers the first question every customer asks.",
          },
          {
            service: "Reviews & certifications",
            title: "Proof of quality",
            detail: "Certifications, warranties and recent reviews reduce the fear of being overcharged.",
          },
        ],
      };
    case "retail":
      return {
        label: "shop",
        pages: "catalogue, story, visit info and checkout",
        booking: {
          service: "Online store",
          title: "Sell online or reserve for pickup",
          detail: "A small Shopify/click-and-collect store lets people buy or reserve stock without calling, and captures emails for future offers.",
        },
        capture: {
          service: "Email & SMS list",
          title: "Build a customer list",
          detail: "A first-order or newsletter signup with a small incentive turns foot traffic into an audience you can re-market to.",
        },
        extras: [
          {
            service: "Product photography",
            title: "Better product presentation",
            detail: "Consistent photos, sizing and stock status reduce returns and make the shop feel premium.",
          },
          {
            service: "Local pickup page",
            title: "Drive foot traffic",
            detail: "Clear hours, map and pickup instructions convert online browsers into store visits.",
          },
        ],
      };
    case "pets":
      return {
        label: "pet business",
        pages: "services, pricing, gallery and booking",
        booking: {
          service: "Pet service booking",
          title: "Book grooming, boarding or visits",
          detail: "Online booking with pet profiles and vaccination uploads saves staff time and keeps the calendar full.",
        },
        capture: {
          service: "New-client form",
          title: "Collect pet details up front",
          detail: "Breed, temperament, vet contact and vaccination records captured before the first visit make check-in fast and safe.",
        },
        extras: [
          {
            service: "Photo updates",
            title: "Reassure owners",
            detail: "A gallery or automated photo updates during stays are the feature owners ask for most.",
          },
          {
            service: "Reviews & certifications",
            title: "Trust signals",
            detail: "Certifications, insured status and reviews reduce hesitation for first-time boarders.",
          },
        ],
      };
    case "education":
      return {
        label: "school",
        pages: "programs, schedules, teachers and enrolment",
        booking: {
          service: "Enrolment & trial booking",
          title: "Enrol or book a trial class online",
          detail: "Let parents pick a programme and time, pay a deposit and receive confirmation automatically instead of calling during class hours.",
        },
        capture: {
          service: "Parent enquiry form",
          title: "Capture programme interest",
          detail: "A short form (child's age, programme, preferred schedule) routes enquiries and feeds follow-up emails.",
        },
        extras: [
          {
            service: "Parent portal",
            title: "Schedules and payments in one place",
            detail: "A simple portal for timetables, invoices and progress updates reduces admin and improves retention.",
          },
          {
            service: "Programme pages",
            title: "Detailed programme content",
            detail: "Age ranges, outcomes and teacher bios help parents choose the right programme without a call.",
          },
        ],
      };
    case "creative":
      return {
        label: "creative business",
        pages: "portfolio, packages, process and enquiry form",
        booking: {
          service: "Package enquiry & booking",
          title: "Turn portfolio views into booked work",
          detail: "Package pricing, availability and a date-aware enquiry form (HoneyBook or Dubsado) capture leads while you are on a shoot.",
        },
        capture: {
          service: "Project brief form",
          title: "Qualify projects automatically",
          detail: "Budget, date and project type in one short brief filters mismatched enquiries and speeds up quotes.",
        },
        extras: [
          {
            service: "Portfolio CMS",
            title: "Easy portfolio updates",
            detail: "A simple CMS lets you add new work without a developer, keeping the site fresh for referrals.",
          },
          {
            service: "Testimonials & packages",
            title: "Clear packages and proof",
            detail: "Transparent starting prices plus client quotes reduce back-and-forth before booking.",
          },
        ],
      };
    default:
      return {
        label: "local business",
        pages: "services, about, reviews, photos and a contact page",
        booking: {
          service: "Online booking",
          title: "Let customers book themselves",
          detail: "A booking link with calendar availability removes phone tag and captures appointments after hours.",
        },
        capture: {
          service: "Lead capture form",
          title: "Capture enquiries in one place",
          detail: "A short contact form with service, phone and message keeps enquiries tracked instead of scattered across calls and DMs.",
        },
        extras: [
          {
            service: "Reviews & testimonials",
            title: "Put proof next to every CTA",
            detail: "Recent reviews and photos beside the main call to action answer 'are these people any good?' instantly.",
          },
          {
            service: "Local SEO pages",
            title: "Rank for nearby searches",
            detail: "Service and city pages with local photos and reviews help you appear for the searches that matter.",
          },
        ],
      };
  }
}

/* ------------------------------- HTML audit -------------------------------- */

const stripTags = (html: string) =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ");

const decodeEntities = (value: string) =>
  value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&copy;/gi, "©")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));

const cleanText = (value: string) => decodeEntities(stripTags(value)).replace(/\s+/g, " ").trim();

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

function metaContent(html: string, name: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    if (!new RegExp(`(?:name|property)\\s*=\\s*["']${name}["']`, "i").test(tag)) continue;
    const content = tag.match(/content\s*=\s*["']([^"']*)["']/i);
    if (content?.[1]) return decodeEntities(content[1]).trim();
  }
  return "";
}

function hasHost(hrefs: string[], hosts: string[]): string | null {
  for (const href of hrefs) {
    for (const host of hosts) {
      const candidate = hostOf(href);
      if (candidate && (candidate === host || candidate.endsWith(`.${host}`))) return host;
    }
  }
  return null;
}

export interface AuditHtmlMeta {
  url: string;
  responseMs: number;
}

/** Pure: turn a fetched page into an audit. Used by the app and the tests. */
export function analyzeHtml(lead: Lead, html: string, meta: AuditHtmlMeta): WebsiteAudit {
  const playbook = playbookFor(industryOf(lead));
  const lower = html.toLowerCase();

  const pageTitle = decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ")).trim();
  const pageDescription = metaContent(html, "description") || metaContent(html, "og:description");
  const viewport = /<meta[^>]+name=["']viewport["'][^>]*>/i.test(html);
  const hasMediaQueries = /@media\s*\(/i.test(html);
  const anchors = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) ?? [];
  const hrefs = anchors
    .map((anchor) => anchor.match(/href\s*=\s*["']([^"']*)["']/i)?.[1] ?? "")
    .filter(Boolean)
    .map((href) => decodeEntities(href));

  const text = cleanText(html);
  const words = text ? text.split(/\s+/).length : 0;
  const forms = (html.match(/<form\b/gi) ?? []).length;
  const emailInput = /type\s*=\s*["']email["']/i.test(html);
  const telLink = hrefs.some((href) => href.toLowerCase().startsWith("tel:"));
  const mailLink = hrefs.some((href) => href.toLowerCase().startsWith("mailto:"));
  const bookingProvider = hasHost(hrefs, BOOKING_HOSTS);
  const booking = Boolean(bookingProvider) || BOOKING_TEXT.test(text) || BOOKING_TEXT.test(hrefs.join(" "));
  const socialLinks = hrefs.filter((href) => {
    const host = hostOf(href);
    return host && SOCIAL_HOSTS.some((social) => host === social || host.endsWith(`.${social}`));
  });
  const chat = CHAT_SIGNALS.some((signal) => lower.includes(signal));
  const analytics = /gtag|googletagmanager|google-analytics|fbq\(|facebook pixel|hotjar|clarity\.ms/i.test(html);
  const commerce = /shopify|woocommerce|bigcommerce|magento|add to cart|addtocart|checkout/i.test(html);
  const cta = CTA_TEXT.test(text) || CTA_TEXT.test(hrefs.join(" "));
  const headings = (html.match(/<h1\b/gi) ?? []).length;
  const images = html.match(/<img\b[^>]*>/gi) ?? [];
  const imagesMissingAlt = images.filter((image) => !/\balt\s*=\s*["'][^"']+["']/i.test(image)).length;
  const builder = /wp-content|wordpress|wix\.com|wixstatic|squarespace|weebly|godaddy|elementor|divi/i.test(html);
  const tables = (html.match(/<table\b/gi) ?? []).length;
  const years = [...text.matchAll(/(?:©|copyright|all rights reserved)[^0-9]{0,24}((?:19|20)\d{2})/gi)].map((match) => Number(match[1]));
  const latestYear = years.length ? Math.max(...years) : null;
  const https = meta.url.toLowerCase().startsWith("https://");
  const errorPage =
    /^(404|page not found|not found|error)\b/i.test(pageTitle) ||
    /page not found|this page (could not|can't) be found|domain (is )?(for sale|parked)|coming soon|under construction|temporarily unavailable/i.test(
      text.slice(0, 400),
    );

  const scoreSections = {
    mobile: viewport ? clamp(78 + (hasMediaQueries ? 12 : 0) + (tables > 3 ? -8 : 0)) : 28,
    conversion: clamp(
      25 +
        (booking ? 25 : 0) +
        (forms > 0 ? 15 : emailInput ? 12 : 0) +
        (telLink ? 12 : 0) +
        (cta ? 12 : 0) +
        (chat ? 8 : 0) +
        (commerce ? 8 : 0),
    ),
    content: clamp(
      22 +
        (words >= 150 ? 15 : 0) +
        (words >= 400 ? 15 : 0) +
        (pageTitle.length >= 12 ? 14 : 0) +
        (pageDescription.length >= 50 ? 14 : 0) +
        (headings >= 1 ? 8 : 0) +
        (anchors.length >= 8 ? 12 : anchors.length >= 4 ? 6 : 0),
    ),
    trust: clamp(
      32 +
        (https ? 20 : 0) +
        (latestYear && latestYear >= CURRENT_YEAR - 1 ? 20 : latestYear && latestYear >= CURRENT_YEAR - 3 ? 8 : 0) +
        (socialLinks.length ? 10 : 0) +
        (mailLink || telLink ? 8 : 0) +
        (analytics ? 10 : 0),
    ),
  };

  const score = errorPage
    ? 12
    : clamp(scoreSections.mobile * 0.3 + scoreSections.conversion * 0.3 + scoreSections.content * 0.2 + scoreSections.trust * 0.2);

  const issues: WebsiteIssue[] = [];
  const addIssue = (issue: WebsiteIssue) => {
    if (!issues.some((existing) => existing.id === issue.id)) issues.push(issue);
  };

  if (errorPage) {
    addIssue({
      id: "broken-page",
      severity: "high",
      title: "The homepage is a 404 or placeholder",
      detail: `The URL loads a "${pageTitle || "not found"}" page instead of the business site. Customers searching for this business hit a dead end.`,
    });
  }
  if (!viewport) {
    addIssue({
      id: "no-viewport",
      severity: "high",
      title: "No mobile viewport — the site is not responsive",
      detail: "Phones load the desktop layout zoomed out, so text is tiny and buttons are hard to tap. Most local searches happen on mobile.",
    });
  }
  if (!https) {
    addIssue({
      id: "no-https",
      severity: "high",
      title: "No HTTPS",
      detail: "Browsers mark the site 'Not secure', which costs trust and can hurt search rankings.",
    });
  }
  if (!booking) {
    addIssue({
      id: "no-booking",
      severity: "medium",
      title: "No online booking or quote request",
      detail: `Nothing on the page lets a customer book or ask for a price online. For a ${playbook.label}, that pushes every enquiry into a phone call.`,
    });
  }
  if (forms === 0 && !mailLink) {
    addIssue({
      id: "no-form",
      severity: "high",
      title: "No contact form",
      detail: "There is no form or email link on the homepage, so visitors who are not ready to call simply leave.",
    });
  }
  if (!telLink) {
    addIssue({
      id: "no-tel",
      severity: "medium",
      title: "No tap-to-call link",
      detail: "The phone number is not a clickable tel: link, adding friction for mobile visitors who want to call now.",
    });
  }
  if (words < 150 && !errorPage) {
    addIssue({
      id: "thin-content",
      severity: "medium",
      title: "Very little content",
      detail: `Only about ${words} words on the homepage. Search engines and buyers both need services, pricing and proof to make a decision.`,
    });
  }
  if (!pageDescription) {
    addIssue({
      id: "no-description",
      severity: "low",
      title: "Missing meta description",
      detail: "Google writes its own snippet for this business, which often looks generic in search results.",
    });
  }
  if (latestYear && latestYear < CURRENT_YEAR - 2) {
    addIssue({
      id: "dated",
      severity: "medium",
      title: `Copyright still says ${latestYear}`,
      detail: "A stale copyright date is the first thing prospects notice, and it signals the site has not been maintained.",
    });
  }
  if (imagesMissingAlt > 0 && images.length >= 3 && imagesMissingAlt / images.length > 0.5) {
    addIssue({
      id: "alt-text",
      severity: "low",
      title: "Images lack alt text",
      detail: `${imagesMissingAlt} of ${images.length} images have no description, which weakens accessibility and image search.`,
    });
  }
  if (socialLinks.length === 0 && !errorPage) {
    addIssue({
      id: "no-social",
      severity: "low",
      title: "No social profiles linked",
      detail: "Linking active social accounts gives visitors a way to check recent work and reviews before calling.",
    });
  }

  const facts = [
    `${words.toLocaleString()} words of homepage copy`,
    viewport ? "Mobile viewport configured" : "No mobile viewport tag",
    https ? "HTTPS enabled" : "No HTTPS",
    bookingProvider ? `Booking link detected (${bookingProvider})` : booking ? "Booking language found" : "No booking path found",
    forms > 0 ? `${forms} form${forms === 1 ? "" : "s"} on the page` : "No form on the homepage",
    telLink ? "Tap-to-call link present" : "No tap-to-call link",
    pageDescription ? "Meta description present" : "No meta description",
    latestYear ? `Latest copyright year: ${latestYear}` : "No copyright year found",
    `${socialLinks.length} social link${socialLinks.length === 1 ? "" : "s"}`,
    builder ? "Built on a standard site builder/CMS" : "No common CMS signature found",
    `Page read in ${(meta.responseMs / 1000).toFixed(1)}s`,
  ];

  return {
    placeId: lead.placeId,
    url: meta.url,
    domain: websiteDomain(lead.website),
    status: "site",
    checkedAt: new Date().toISOString(),
    score,
    scores: scoreSections,
    pageTitle: pageTitle || "Untitled page",
    pageDescription,
    facts,
    issues: issues.sort((a, b) => severityRank(b.severity) - severityRank(a.severity)),
    recommendations: buildRecommendations({
      lead,
      playbook,
      score,
      sections: scoreSections,
      booking,
      forms,
      mailLink,
      telLink,
      chat,
      commerce,
      errorPage,
      latestYear,
      words,
      pageDescription,
    }),
  };
}

function severityRank(severity: Severity): number {
  return severity === "high" ? 3 : severity === "medium" ? 2 : 1;
}

function buildRecommendations(input: {
  lead: Lead;
  playbook: Playbook;
  score: number;
  sections: { mobile: number; conversion: number; content: number; trust: number };
  booking: boolean;
  forms: number;
  mailLink: boolean;
  telLink: boolean;
  chat: boolean;
  commerce: boolean;
  errorPage: boolean;
  latestYear: number | null;
  words: number;
  pageDescription: string;
}): WebsiteRecommendation[] {
  const { lead, playbook, sections } = input;
  const recommendations: WebsiteRecommendation[] = [];
  const add = (recommendation: WebsiteRecommendation) => {
    if (!recommendations.some((existing) => existing.id === recommendation.id)) recommendations.push(recommendation);
  };

  if (input.errorPage) {
    add({
      id: "rebuild",
      service: "Website rebuild",
      title: "Get a working site back online",
      detail: `${lead.title}'s domain currently serves an error or placeholder page. A clean rebuild with the core pages and a booking path restores every search click that is being wasted today.`,
      priority: "high",
    });
  }

  if (sections.mobile < 60) {
    add({
      id: "mobile",
      service: "Mobile-first redesign",
      title: "Rebuild around the phone screen",
      detail: "The site is not set up for mobile visitors. A responsive layout with large tap targets, a sticky call button and fast images is the highest-impact fix for local search traffic.",
      priority: "high",
    });
  }

  if (!input.booking && playbook.booking) {
    add({
      id: "booking",
      service: playbook.booking.service,
      title: playbook.booking.title,
      detail: playbook.booking.detail,
      priority: "high",
    });
  }

  if (input.forms === 0 && !input.mailLink) {
    add({
      id: "capture",
      service: playbook.capture.service,
      title: playbook.capture.title,
      detail: playbook.capture.detail,
      priority: "high",
    });
  }

  if (!input.telLink) {
    add({
      id: "click-to-call",
      service: "Tap-to-call",
      title: "Add a sticky call button",
      detail: "A persistent call bar on mobile with the number as a tel: link turns browsing into calls without any typing.",
      priority: "medium",
    });
  }

  if ((lead.reviewsCount ?? 0) < 25) {
    add({
      id: "reviews",
      service: "Review generation",
      title: "Build a review engine",
      detail: `Only ${lead.reviewsCount ?? 0} reviews so far. An automated request after each job, plus a reviews section on the site, builds the social proof this business is missing.`,
      priority: "medium",
    });
  }

  if (!input.chat) {
    add({
      id: "chat",
      service: "Website chatbot",
      title: "Answer questions 24/7",
      detail: `A small AI assistant trained on ${lead.title}'s services, hours and prices can answer common questions and hand hot leads to you with their contact details.`,
      priority: "medium",
    });
  }

  if (sections.content < 60) {
    add({
      id: "content",
      service: "Content & local SEO",
      title: "Add the pages buyers search for",
      detail: `Build ${playbook.pages} so each service can rank on its own. Thin homepages lose to competitors with dedicated pages.`,
      priority: "medium",
    });
  }

  if (sections.trust < 60 || (input.latestYear && input.latestYear < CURRENT_YEAR - 2)) {
    add({
      id: "refresh",
      service: "Design refresh",
      title: "Modernise the look and proof",
      detail: "Update the visual design, fix dated details and place reviews and photos next to the main call to action so the site feels current and credible.",
      priority: "medium",
    });
  }

  if (!lead.claimThisBusiness) {
    add({
      id: "gbp",
      service: "Google Business Profile",
      title: "Claim and optimise the Google listing",
      detail: "The listing is unclaimed. Verifying it, adding services, photos and posts puts the business in control of what searchers see before they reach the website.",
      priority: "medium",
    });
  }

  const extras = playbook.extras.slice(0, 2);
  extras.forEach((extra, index) => {
    add({
      id: `extra-${index}`,
      service: extra.service,
      title: extra.title,
      detail: extra.detail,
      priority: index === 0 ? "medium" : "low",
    });
  });

  return recommendations
    .sort((a, b) => severityRank(b.priority) - severityRank(a.priority))
    .slice(0, 9);
}

/* --------------------------- Offline / edge audits -------------------------- */

export function buildNoWebsiteAudit(lead: Lead): WebsiteAudit {
  const playbook = playbookFor(industryOf(lead));
  const recommendations: WebsiteRecommendation[] = [
    {
      id: "website-build",
      service: "Website development",
      title: `Build a ${playbook.label} website`,
      detail: `A fast 4–6 page site with ${playbook.pages}, photos and clear calls to action gives ${lead.title} a destination for every ad, review and Google search.`,
      priority: "high",
    },
  ];
  if (playbook.booking) {
    recommendations.push({
      id: "booking",
      service: playbook.booking.service,
      title: playbook.booking.title,
      detail: playbook.booking.detail,
      priority: "high",
    });
  }
  recommendations.push(
    {
      id: "capture",
      service: playbook.capture.service,
      title: playbook.capture.title,
      detail: playbook.capture.detail,
      priority: "high",
    },
    {
      id: "gbp",
      service: "Google Business Profile",
      title: "Own the Google listing while the site is built",
      detail: "Without a website, the Google listing is the whole online presence. Claim it, add services, photos and hours, and link the new site as soon as it launches.",
      priority: "medium",
    },
    {
      id: "reviews",
      service: "Review generation",
      title: "Start collecting reviews now",
      detail: "Reviews are the only social proof this business has online. An automated request after each customer visit builds trust before the website exists.",
      priority: "low",
    },
  );

  return {
    placeId: lead.placeId,
    url: "",
    domain: "",
    status: "none",
    checkedAt: new Date().toISOString(),
    score: null,
    scores: null,
    pageTitle: "",
    pageDescription: "",
    facts: ["No website in the lead record", "Google listing is the only online presence"],
    issues: [
      {
        id: "no-website",
        severity: "high",
        title: "No website",
        detail: "People who find this business can only call. There is nowhere to send ads, show work or take bookings after hours.",
      },
      ...(lead.claimThisBusiness
        ? []
        : [
            {
              id: "unclaimed",
              severity: "medium" as const,
              title: "Google listing is unclaimed",
              detail: "Anyone can suggest edits, and the business cannot add services, photos or posts.",
            },
          ]),
    ],
    recommendations: recommendations.slice(0, 6),
  };
}

export function buildSocialAudit(lead: Lead): WebsiteAudit {
  const playbook = playbookFor(industryOf(lead));
  const domain = websiteDomain(lead.website);
  return {
    placeId: lead.placeId,
    url: websiteUrl(lead.website),
    domain,
    status: "social",
    checkedAt: new Date().toISOString(),
    score: 18,
    scores: { mobile: 40, conversion: 15, content: 30, trust: 25 },
    pageTitle: "",
    pageDescription: "",
    facts: [`Only a ${domain} profile is listed`, "No owned domain", "No booking or enquiry form"],
    issues: [
      {
        id: "social-only",
        severity: "high",
        title: "Social profile only — no real website",
        detail: `The only link is ${domain}. Visitors cannot book, get a quote or find services without scrolling a feed, and every algorithm change controls the reach.`,
      },
      {
        id: "no-domain",
        severity: "medium",
        title: "No branded domain or email",
        detail: "A business address at a social network looks less established and cannot rank for service searches.",
      },
    ],
    recommendations: [
      {
        id: "website-build",
        service: "Website development",
        title: "Move the business onto its own domain",
        detail: `Build a ${playbook.label} site with ${playbook.pages}. Keep social for updates, but give search and ads a page that converts.`,
        priority: "high",
      },
      playbook.booking
        ? {
            id: "booking",
            service: playbook.booking.service,
            title: playbook.booking.title,
            detail: playbook.booking.detail,
            priority: "high",
          }
        : {
            id: "capture",
            service: playbook.capture.service,
            title: playbook.capture.title,
            detail: playbook.capture.detail,
            priority: "high",
          },
      {
        id: "capture-2",
        service: playbook.capture.service,
        title: playbook.capture.title,
        detail: playbook.capture.detail,
        priority: "medium",
      },
      {
        id: "gbp",
        service: "Google Business Profile",
        title: "Link the new site to Google",
        detail: "Make sure the Google listing points at the new domain, with matching name, phone and hours, so local searches land on a site you control.",
        priority: "medium",
      },
    ],
  };
}

export function buildErrorAudit(lead: Lead, url: string, message: string): WebsiteAudit {
  const playbook = playbookFor(industryOf(lead));
  return {
    placeId: lead.placeId,
    url,
    domain: websiteDomain(lead.website),
    status: "error",
    checkedAt: new Date().toISOString(),
    score: null,
    scores: null,
    pageTitle: "",
    pageDescription: "",
    facts: ["The page could not be read"],
    issues: [
      {
        id: "unreachable",
        severity: "high",
        title: "Website could not be loaded",
        detail: message,
      },
    ],
    recommendations: [
      {
        id: "availability",
        service: "Website audit & rebuild",
        title: "Check the site before the next call",
        detail: `Open ${websiteDomain(lead.website) || "the site"} manually. If it is down or blocking visitors, a rebuild with hosting and monitoring is an easy first offer.`,
        priority: "high",
      },
      playbook.booking
        ? {
            id: "booking",
            service: playbook.booking.service,
            title: playbook.booking.title,
            detail: playbook.booking.detail,
            priority: "medium",
          }
        : {
            id: "capture",
            service: playbook.capture.service,
            title: playbook.capture.title,
            detail: playbook.capture.detail,
            priority: "medium",
          },
      {
        id: "gbp",
        service: "Google Business Profile",
        title: "Keep the Google listing accurate",
        detail: playbook.capture.detail,
        priority: "low",
      },
    ],
  };
}

/* --------------------------------- Fetching -------------------------------- */

function readerError(status: number): string {
  if (status === 429) return "The page reader is rate limited right now. Wait a minute, then try again.";
  if (status === 401 || status === 403) return "The page reader refused access to this site.";
  if (status === 422) return "The site could not be reached (DNS, TLS or timeout).";
  if (status === 451) return "The site blocks automated readers.";
  return `The page reader returned HTTP ${status}.`;
}

/** Read the live site and build an audit. Never throws: failures become an error audit. */
export async function analyzeWebsite(lead: Lead): Promise<WebsiteAudit> {
  const kind = websiteKind(lead);
  if (kind === "none") return buildNoWebsiteAudit(lead);
  if (kind === "social") return buildSocialAudit(lead);

  const url = websiteUrl(lead.website);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), READER_TIMEOUT_MS);
  const started = performance.now();

  try {
    const response = await fetch(`${READER_BASE}${url}`, {
      headers: { accept: "text/html", "x-return-format": "html" },
      signal: controller.signal,
    });
    if (!response.ok) {
      return buildErrorAudit(lead, url, readerError(response.status));
    }
    const html = await response.text();
    if (!/<html[\s>]/i.test(html)) {
      return buildErrorAudit(lead, url, "The reader did not return a web page. The site may block automated visitors.");
    }
    return analyzeHtml(lead, html, { url, responseMs: Math.round(performance.now() - started) });
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === "AbortError";
    const message = aborted
      ? "Reading the page timed out after 45 seconds. The site may be slow or blocking readers."
      : "The site could not be reached from this browser (offline, blocked or invalid URL).";
    return buildErrorAudit(lead, url, message);
  } finally {
    clearTimeout(timer);
  }
}

export const READER_SOURCE = "Jina Reader";
