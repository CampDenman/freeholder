// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// New Vibe City Photography - the demo business (MASTER.md §3, §15.2, §25).
//
// This is data, not a fixture. Three things depend on it being *good* rather
// than merely present:
//
//   - §15.2's SEO gate crawls it. A demo site that fails the doctrine cannot
//     prove the doctrine holds, so the gate would be checking nothing.
//   - §25's plugin dev harness boots it, so this is the site a contributor
//     sees first and forms their idea of what the platform makes.
//   - §3 promises "a fresh deploy is instantly explorable". An empty instance
//     is a tutorial; a populated one is a product.
//
// So it is written as a real photographer's site would be: a browse hierarchy
// no more than two levels deep (§5's RIBA rule), every page reachable from the
// nav, a service page per thing sold, and copy that says something. The
// business is fictional; the shape of it is not.
import type { BlockNode } from "@/modules/cms/blocks/types";
import type { FormFieldInput } from "@/modules/forms/fields";
import type {
  CalculatorInput,
  CalculatorStep,
} from "@/modules/calculators/formula";
export const IMAGES = {
  hero: { filename: "hero-arts-district.jpg", alt: "String lights glow above murals, painters and musicians in a New Vibe City Arts District alley." },
  studio: { filename: "rivera-storefront.jpg", alt: "Neighbours pass the glowing brick storefront of New Vibe City Photography." },
  weddingArch: { filename: "nvc-wedding-venue.jpg", alt: "Newlyweds on the mansion steps at New Vibe City Wedding Venue at dusk." },
  teresa: { filename: "community-teresa.jpg", alt: "Teresa Fuentes welcomes neighbours of several generations to an Arts District gallery." },
  omar: { filename: "dining-omar.jpg", alt: "Omar Nasser shares a laugh over pomegranates at a street café." },
  mainStreet: { filename: "main-street-golden.jpg", alt: "Golden light filters through the oaks along Main Street toward the Waterfront." },
  lily: { filename: "florist-lily.jpg", alt: "Lily Chen arranges eucalyptus and peach ranunculus at Lily & Bloom." },
  founder: { filename: "studio-sienna.jpg", alt: "Jess Rivera in the sunlit Arts District studio overlooking Main Street." },
  portrait: { filename: "portrait-valerie.jpg", alt: "Valerie Osei smiles beside a café window on Main Street." },
  leon: { filename: "portrait-leon.jpg", alt: "Leon Okonkwo sketches in a brick plaza as neighbours walk past." },
  layla: { filename: "portrait-layla.jpg", alt: "Layla Ahmad smiles in a corner coffeehouse overlooking Main Street." },
  mei: { filename: "portrait-mei.jpg", alt: "Mei Nguyen sketches among shoppers at the New Vibe City Farmers Market." },
  marco: { filename: "portrait-marco.jpg", alt: "Marco Williams laughs on an oak-lined Main Street sidewalk." },
  marcus: { filename: "portrait-marcus.jpg", alt: "Marcus Hollis writes in his journal on a bench beside flowers at sunset." },
  ruth: { filename: "portrait-ruth.jpg", alt: "Ruth Kaminski smiles at an outdoor café table on Main Street." },
  nina: { filename: "portrait-nina.jpg", alt: "Nina Chow cooks in a sunlit New Vibe City kitchen." },
  courtyard: { filename: "arts-courtyard.jpg", alt: "Dusk settles over the murals in an Arts District courtyard." },
  waterfront: { filename: "waterfront-promenade.jpg", alt: "A brick promenade follows the lake at the New Vibe City Waterfront." },
};

export type ImageSlot = keyof typeof IMAGES;
const STUDIO_URL = "https://newvibecity.com/businesses/nvc-photographer";
export const NEIGHBORHOODS = ["Arts District", "Main Street", "Waterfront", "Midtown", "Greenway", "Heights"];

export interface SeedPage {
  slug: string;
  title: string;
  seo: { title?: string; description?: string };
  blocks: (assets: Record<ImageSlot, string>) => BlockNode[];
}

export const BUSINESS = {
  name: "New Vibe City Photography",
  tagline: "Arts District · New Vibe City",
  // §13 calls the schema.org choice "identity, not decoration", and the demo
  // has to demonstrate that rather than settle for LocalBusiness.
  schemaType: "Photographer",
  country: "CA",
  defaultLocale: "en",
  // Two locales on purpose: hreflang, the per-locale sitemap and the URL
  // prefix are only real if something is actually translated, and a demo that
  // cannot exercise §4.9 cannot prove it works.
  enabledLocales: ["en", "fr-CA"],
  baseCurrency: "CAD",
  timezone: "America/Vancouver",
  units: "metric" as const,
  firstDayOfWeek: 1,
};

/**
 * Where New Vibe City Photography works (§4.10).
 *
 * A real, structured address rather than a line of text in the footer, because
 * the point of §4.10 is that those are different things: a text line renders
 * identically and is worth nothing to a search engine comparing this site
 * against a directory listing. The demo has to demonstrate the difference, or
 * it demonstrates the failure mode.
 *
 */
export const LOCATION = {
  name: "New Vibe City Photography",
  slug: "arts-district",
  street: "214 Arts District Way",
  unit: "Suite 2",
  city: "New Vibe City",
  region: "BC",
  postalCode: "V9N 1A1",
  country: "CA",
  phone: "+1 250-555-0142",
  email: "hello@newvibecityphotography.example",
  priceRange: "$$",
};

/**
 * A week of hours, including a stated closure.
 *
 * Sunday is marked closed rather than left out, which is the distinction §4.10
 * turns on: a search result can tell somebody a studio is shut on Sunday, and
 * can tell them nothing at all about a day nobody mentioned.
 */
export const HOURS = [
  { weekday: 1, opens: "09:00", closes: "17:00" },
  { weekday: 2, opens: "09:00", closes: "17:00" },
  { weekday: 3, opens: "09:00", closes: "17:00" },
  { weekday: 4, opens: "09:00", closes: "17:00" },
  { weekday: 5, opens: "09:00", closes: "16:00" },
  { weekday: 6, opens: "10:00", closes: "14:00" },
  { weekday: 0, closed: true },
];

export const GUIDES = [
    ["Street Portrait Wardrobe Guide","Layer wool over a solid base. Pack dry socks and a windproof shell. We confirm the meeting corner at breakfast.","layla"],
    ["Archival Print Care Sheet","Handle the edges with clean dry hands. Use an acid-free mat and hang away from direct sunlight and moisture.","mainStreet"],
    ["Commercial Image Licensing Terms","One year of web and print use for the commissioning business. Contact the studio for resale or a second campaign.","omar"],
    ["Wedding Day Timeline Checklist","Confirm the rain shelter, name a family group coordinator and leave twenty minutes before sunset for portraits.","weddingArch"],
  ] as const;

/**
 * The site's menu. It lives in the Navigation chrome section - the platform's
 * one menu (C2.11) - rather than on a nav block inside the header, which is
 * the older shape `cms.ensureDefaults` migrates out of headers.
 */
export const NAV_LINKS = [
  { label: "Services", href: "/services" },
  { label: "Shop", href: "/shop" },
  { label: "Book", href: "/book" },
  { label: "Events", href: "/events" },
  { label: "Journal", href: "/blog" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
];

/** Brand on the left; the cart and the language switch on the right. */
export function header(): BlockNode[] {
  return [
    {
      id: "seed-header",
      type: "chromeBar",
      props: { align: "between" },
      children: [
        {
          id: "seed-header-brand",
          type: "brand",
          props: { href: "/", showTagline: true },
        },
        { id: "seed-header-cart", type: "cartWidget", props: {} },
      ],
    },
  ];
}

export function nav(): BlockNode[] {
  return [
    {
      id: "chrome-nav",
      type: "nav",
      props: { links: NAV_LINKS, ariaLabelKey: "cms.nav.primary" },
    },
  ];
}

export function footer(): BlockNode[] {
  return [
    {
      id: "seed-footer",
      type: "columns",
      props: { count: 2, gap: "normal" },
      children: [
        {
          // Not a text block with the address typed into it, which is what
          // this was. §4.10's rule is that the render helper is the only way
          // to output NAP, and a footer keeping its own copy is exactly the
          // drift the rule exists to stop - edit the location and this text
          // would have gone on saying the old thing. The block reads the
          // primary location instead.
          id: "seed-footer-nap",
          type: "nap",
          props: { showAddress: true, showPhone: true, showEmail: true },
        },
        {
          id: "seed-footer-nav",
          type: "nav",
          props: {
            // Every page is reachable from the chrome, which is what keeps the
            // site inside §5's three-hops rule without anyone checking by hand.
            links: [
              { label: "Arts District studio", href: STUDIO_URL },
              { label: "Weddings", href: "/services/weddings" },
              { label: "Portraits", href: "/services/portraits" },
              { label: "Planning", href: "/planning" },
              { label: "Newsletters", href: "/newsletters" },
              { label: "Gifts", href: "/c/gifts" },
              // C9.39: the link-in-bio page is a real page, so it is linked
              // like one - an address only social profiles point at would be
              // an orphan to a crawler.
              { label: "Links", href: "/links" },
              { label: "Search", href: "/search" },
            ],
            ariaLabelKey: "cms.nav.footer",
            collapseOnMobile: false,
          },
        },
        {
          id: "seed-footer-locales",
          type: "locales",
          props: { separator: "·" },
        },
      ],
    },
  ];
}

/**
 * The forms the demo ships with.
 *
 * One, and a real one: the contact page's enquiry form. It exists so the
 * public surface has a form on it - which is what makes the a11y smoke test
 * check real labels against real controls, and the SEO crawler walk a page
 * that writes as well as reads.
 */
export const FORMS: Array<{
  slug: string;
  name: string;
  submitLabel: string;
  successMessage: string;
  fields: FormFieldInput[];
}> = [
  {
    slug: "contact",
    name: "New Vibe City Photo & Video Commission Brief",
    submitLabel: "Request a commission",
    successMessage:
      "Thank you - I read everything myself and will reply within a day.",
    fields: [
      { key: "name", label: "Your name", kind: "text", required: true },
      { key: "email", label: "Email", kind: "email", required: true },
      {
        key: "occasion",
        label: "What would you like to commission?",
        kind: "select",
        required: true,
        options: ["Pictures", "Video", "Photo + Video"],
      },
      {
        key: "neighborhood", label: "New Vibe City neighborhood", kind: "select", options: NEIGHBORHOODS,
      },
      { key: "delivery", label: "Delivery format", kind: "text", placeholder: "Prints, digital gallery, vertical reel or widescreen film" },
      {
        key: "when",
        label: "Preferred shoot window",
        kind: "text",
        placeholder: "September, or a date if you have one",
      },
      {
        key: "message",
        label: "Describe your New Vibe City commission",
        kind: "multiline",
        required: true,
        help: "Where, how many people, and anything you already know you want.",
      },
    ],
  },
];

/**
 * The figures the demo's calculators rest on (§4.18, C5.26).
 *
 * Money rides these as integer minor units, the platform-wide convention:
 * 320000 is $3,200.00, not $320,000. The calculators divide by 100 as a
 * published step, so the working stays in whole cents and the visitor still
 * reads dollars. Each figure carries where it came from and the moment it
 * was true; the print credit's terms stop being true at the end of April,
 * which is the demo's live demonstration of a calculator declining rather
 * than answering from an expired figure.
 */
export const FACTS: Array<{
  key: string;
  value: number;
  source: string;
  asOf: string;
  validUntil?: string;
}> = [
  {
    key: "price.wedding-day-base",
    value: 320000,
    source: "2026 wedding rate card",
    asOf: "2026-09-01",
  },
  {
    key: "price.wedding-extra-hour",
    value: 25000,
    source: "2026 wedding rate card",
    asOf: "2026-09-15",
  },
  {
    key: "rebate.print-credit-each",
    value: 400,
    source: "Off-season print terms, 2026",
    asOf: "2026-09-01",
    validUntil: "2027-04-30",
  },
  {
    key: "rebate.print-credit-cap",
    value: 20,
    source: "Off-season print terms, 2026",
    asOf: "2026-09-15",
    validUntil: "2027-04-30",
  },
];

/**
 * The demo's two calculators (C5.26): an affordability figure and a
 * rebate-eligibility figure. Both are plain lists of named steps over
 * published figures - never an expression - and both carry assumptions in
 * the owner's voice that say plainly what the number is not. Seeded through
 * the services, not the table, so the demo can only contain what an owner
 * could have made by hand: publishing refuses a calculator whose figures do
 * not exist yet, so the facts above are recorded before these are opened.
 */
export const CALCULATORS: Array<{
  slug: string;
  name: string;
  intro: string;
  inputs: CalculatorInput[];
  steps: CalculatorStep[];
  resultLabel: string;
  resultUnit?: string;
  assumptions: string;
}> = [
  {
    slug: "wedding-day-cost",
    name: "What will a wedding day cost?",
    intro:
      "The published day rate plus the published hourly rate for every hour past eight. Worked from figures New Vibe City Photography has stood behind, with the dates those figures were true.",
    inputs: [
      {
        key: "hours",
        label: "How many hours of coverage?",
        help: "From getting ready to the last dance; eight hours covers most weddings.",
        min: 6,
        max: 14,
        unit: "hours",
      },
    ],
    steps: [
      {
        key: "extra_hours",
        label: "Hours past eight",
        op: "subtract",
        first: { kind: "input", key: "hours" },
        second: { kind: "literal", value: 8 },
      },
      {
        key: "extra_hours_capped",
        label: "Billable extra hours",
        op: "max",
        first: { kind: "step", key: "extra_hours" },
        second: { kind: "literal", value: 0 },
      },
      {
        key: "extra_cost",
        label: "Extra coverage",
        op: "multiply",
        first: { kind: "step", key: "extra_hours_capped" },
        second: { kind: "fact", factKey: "price.wedding-extra-hour" },
      },
      {
        key: "total_cents",
        label: "Day total in cents",
        op: "add",
        first: { kind: "step", key: "extra_cost" },
        second: { kind: "fact", factKey: "price.wedding-day-base" },
      },
      {
        key: "total_dollars",
        label: "Day total in dollars",
        op: "divide",
        first: { kind: "step", key: "total_cents" },
        second: { kind: "literal", value: 100 },
      },
    ],
    resultLabel: "Estimated wedding coverage",
    resultUnit: "$",
    assumptions:
      "The published base day plus the published hourly rate for each hour past eight, worked in cents and shown in dollars. A planning number for sizing a budget - not a quote; travel and out-of-town venues are talked through before you book.",
  },
  {
    slug: "print-credit",
    name: "Off-season print credit",
    intro:
      "Four dollars a print on up to twenty prints, for sessions booked between November and April. Worked from the published terms, with the dates those terms were true.",
    inputs: [
      {
        key: "prints",
        label: "How many prints are you ordering?",
        help: "Counts prints ordered with a session booked November through April.",
        min: 1,
        max: 100,
        unit: "prints",
      },
    ],
    steps: [
      {
        key: "eligible_prints",
        label: "Prints that qualify",
        op: "min",
        first: { kind: "input", key: "prints" },
        second: { kind: "fact", factKey: "rebate.print-credit-cap" },
      },
      {
        key: "credit_cents",
        label: "Credit in cents",
        op: "multiply",
        first: { kind: "step", key: "eligible_prints" },
        second: { kind: "fact", factKey: "rebate.print-credit-each" },
      },
      {
        key: "credit_dollars",
        label: "Credit in dollars",
        op: "divide",
        first: { kind: "step", key: "credit_cents" },
        second: { kind: "literal", value: 100 },
      },
    ],
    resultLabel: "Print credit you would be eligible for",
    resultUnit: "$",
    assumptions:
      "Four dollars a print on up to twenty prints, for sessions booked November through April, worked in cents and shown in dollars. A planning number - whether a specific order qualifies is confirmed when the order is placed, not by this arithmetic.",
  },
];

function studioHome(a: Record<ImageSlot, string>, french: boolean): BlockNode[] {
  const copy = (en: string, fr: string) => french ? fr : en;
  const title = (id: string, text: string, level = 2): BlockNode =>
    ({ id, type: "heading", props: { text, level, align: "start" } });
  const text = (id: string, body: string): BlockNode =>
    ({ id, type: "text", props: { body, align: "start", measure: true } });
  const photo = (id: string, assetId: string): BlockNode =>
    ({ id, type: "image", props: { assetId, width: "wide", rounded: false } });
  const link = (id: string, label: string, href: string, variant = "quiet"): BlockNode =>
    ({ id, type: "button", props: { label, href, variant } });
  const pair = (id: string, ...children: BlockNode[]): BlockNode =>
    ({ id, type: "columns", props: { count: 2, gap: "tight" }, children });

  const trio = (id: string, ...children: BlockNode[]): BlockNode =>
    ({ id, type: "columns", props: { count: 3, gap: "tight" }, children });
  return [
    title("home-h1", copy("Commission pictures & videos from New Vibe City", "Commandez des photos et vidéos de New Vibe City"), 1),
    text("home-intro", copy(
      "Commission custom photography, short-form and brand videos, event & wedding photo+video coverage, neighborhood editorial portraits, and fine-art prints directly from our Arts District studio in New Vibe City.\n\nPhoto & video commissions from $420 · Brand & wedding films from $3,200 · Fine-art NVC prints from $140 · 4.9 / 5 from 184 New Vibe City clients",
      "Quartier des Arts · New Vibe City\n\nCommandez des photos sur mesure, des vidéos courtes ou de marque, des reportages photo et vidéo de mariage ou d’événement, des portraits de quartier et des tirages d’art directement à notre studio.\n\nPhoto et vidéo dès 420 $ · Films de marque et de mariage dès 3 200 $ · Tirages dès 140 $ · 4,9 / 5 selon 184 clients de New Vibe City")),
    photo("home-hero", a.hero),
    pair("home-actions",
      link("home-cta", copy("Commission a shoot", "Commander une séance"), "/book", "solid"),
      link("home-shop", copy("Explore NVC prints", "Voir les tirages de NVC"), "/shop")),
    title("home-stories", copy("People of New Vibe City", "Visages de New Vibe City")),
    text("home-gallery", copy("At the gallery with Teresa Fuentes, then lunch with chef Omar Nasser. Two commissions about the places we gather.", "À la galerie avec Teresa Fuentes, puis à table avec le chef Omar Nasser. Deux reportages sur nos lieux de rencontre.")),
    pair("home-neighbors", photo("home-teresa", a.teresa), photo("home-omar", a.omar)),
    text("home-street", copy("Main Street portraits · Valerie Osei, Layla Ahmad and Leon Okonkwo", "Portraits de Main Street · Valerie Osei, Layla Ahmad et Leon Okonkwo")),
    trio("home-artists", photo("home-valerie", a.portrait), photo("home-layla", a.layla), photo("home-leon", a.leon)),
    text("home-walk", copy("From the market to the oaks · Mei Nguyen, Marco Williams and Marcus Hollis", "Du marché aux chênes · Mei Nguyen, Marco Williams et Marcus Hollis")),
    trio("home-market", photo("home-mei", a.mei), photo("home-marco", a.marco), photo("home-marcus", a.marcus)),
    pair("home-kitchen", photo("home-ruth", a.ruth), photo("home-nina", a.nina)),
    pair("home-bloom", photo("home-lily", a.lily), text("home-detail", copy("Ruth Kaminski at her usual table, Nina Chow in her kitchen and Lily Chen at the flower counter. For a short film, we follow the hands as closely as the faces.", "Ruth Kaminski à sa table, Nina Chow dans sa cuisine et Lily Chen chez le fleuriste. Pour un court métrage, on suit autant les mains que les visages."))),
    title("home-work", copy("Commission Photo & Video Services", "Services photo et vidéo sur commande")),
    pair("home-portfolio", photo("home-room", a.studio), photo("home-venue", a.weddingArch)),
    pair("home-cols",
      link("home-portraits", copy("Portraits, reels & brand films", "Portraits et films de marque"), "/services"),
      link("home-weddings", copy("Wedding photography & cinema", "Photos et films de mariage"), "/services/weddings")),
    { id: "home-prints", type: "productRow", props: {
      heading: copy("Fine-Art NVC Prints", "Tirages d’art de NVC"), width: "contained", showPrices: true,
      products: ["main-street-print", "arts-courtyard-print", "waterfront-print"].map((slug) => ({ slug })),
    } },
    title("home-visit", copy("Founder Note", "Le mot de Jess Rivera")),
    pair("home-note", photo("home-jess", a.founder), text("home-letter", copy("I founded New Vibe City Photography in the Arts District. Tell us which corner of the city matters to you. Jordan Gibson, Ravi Bhatia and I will meet you there with cameras ready. · Jess Rivera", "J’ai fondé New Vibe City Photography dans le Quartier des Arts. Dites-nous quel coin de la ville vous tient à cœur. Jordan Gibson, Ravi Bhatia et moi vous y retrouverons. · Jess Rivera"))),
    pair("home-studio", link("home-enquire",copy("Send a commission brief","Envoyer une demande"),"/contact","solid"),
      { id: "home-address", type: "nap", props: { showAddress: true, showPhone: true, showEmail: true } }),
    link("home-directions", copy("Visit us in New Vibe City", "Nous trouver à New Vibe City"), "/locations/arts-district"),
  ];
}

export const TRANSLATIONS: Array<{
  slug: string;
  locale: string;
  title: string;
  seo: { title: string; description: string };
  blocks: (assets: Record<ImageSlot, string>) => BlockNode[];
}> = [
  {
    slug: "",
    locale: "fr-CA",
    title: "New Vibe City Photographie",
    seo: {
      title: "New Vibe City Photographie",
      description:
        "Quartier des Arts · New Vibe City. Commandez des portraits, des films de mariage et des tirages d’art.",
    },
    blocks: (assets) => studioHome(assets, true),
  },
];

/**
 * The letter a demo visitor can actually read, and the campaign wording an
 * owner can send. The archive page is empty without an issue, and the sending
 * journey has nothing to send without a template.
 */
export const NEWSLETTER = {
  name: "The New Vibe City Letter",
  slug: "nvc-letter",
  description:
    "Occasional notes from the studio: the light, what is on the wall, and when the next sitting is.",
  consentStatement:
    "Send me the New Vibe City Letter. I can unsubscribe from any issue.",
  issue: {
    slug: "first-light",
    title: "First light on Main Street",
    excerpt: "What the morning looked like from the studio, and when the next sitting is.",
    body: "The oaks cast long shadows over Main Street. This letter is how the studio says what is coming up, and nothing else.\n\nThe next open sitting is on the booking page.",
  },
  template: {
    name: "New Vibe City Letter",
    subject: "The New Vibe City Letter",
    body: "Hello {{contact.first_name}}.\n\nA short note from the studio.",
  },
};

/**
 * The studio's link-in-bio page at /links (C9.39): the one address on every
 * social profile. Every entry but one is a smart link to something the demo
 * already publishes, so it shows the feature's point - the links follow the
 * site. The booking entry is resolved to its service id at install time.
 */
export const LINK_IN_BIO = {
  slug: "links",
  bio: "Commission custom pictures and videos from New Vibe City. Prints, sessions and the occasional workshop.",
  links: [
    { label: "Book a portrait session", kind: "booking", service: "Custom NVC Photo Commission" },
    { label: "Golden-hour Waterfront workshop", kind: "event", target: "golden-hour-workshop" },
    { label: "Main Street at golden hour, fine-art print", kind: "product", target: "main-street-print" },
    { label: "Wedding photography and cinema", kind: "page", target: "services/weddings" },
    { label: "Get the New Vibe City Letter", kind: "newsletter", target: "" },
    { label: "Plan your wedding day", kind: "page", target: "planning" },
  ],
  socials: [
    { network: "email", url: "hello@newvibecityphotography.example" },
    { network: "website", url: STUDIO_URL },
  ],
} as const;

export const PAGES: SeedPage[] = [
  {
    slug: "blog",
    title: "Studio journal",
    seo: { description: "Notes from the studio, street photography stories and recent work from New Vibe City Photography." },
    blocks: () => [
      { id: "blog-title", type: "heading", props: { text: "Studio journal", level: 1 } },
      { id: "blog-index", type: "blogIndex", props: { limit: 18 } },
    ],
  },
  {
    slug: "newsletters",
    title: "Studio newsletters",
    seo: { description: "Read the studio newsletter archive and subscribe to occasional news from New Vibe City Photography." },
    blocks: () => [
      { id: "newsletters-title", type: "heading", props: { text: "Studio newsletters", level: 1 } },
      { id: "newsletters-archive", type: "newsletterArchive", props: {} },
      {
        id: "newsletters-subscribe",
        type: "newsletterSubscribe",
        props: { consentStatement: NEWSLETTER.consentStatement },
      },
    ],
  },
  {
    slug: "",
    title: "New Vibe City Photography",
    seo: {
      title: "New Vibe City Photography",
      description:
        "Commission custom pictures and videos from New Vibe City. Book the Arts District studio for portraits, brand films and weddings.",
    },
    blocks: (assets) => studioHome(assets, false),
  },
  {
    slug: "shop",
    title: "New Vibe City print shop",
    seo: { description: "Shop framed and archival New Vibe City prints, a 2027 photo calendar and vouchers for custom pictures and videos." },
    blocks: () => [
      { id: "shop-title", type: "heading", props: { text: "Fine-Art NVC Prints", level: 1 } },
      { id: "shop-intro", type: "text", props: { body: "Choose a signed archival print or an oak-framed city scene. Give someone a voucher to commission custom pictures and videos from New Vibe City." } },
      ...COLLECTIONS.map(({ slug, title }) => ({
        id: `shop-${slug}`, type: "productRow", props: {
          heading: title, width: "contained", showPrices: true,
          products: CATALOG.filter(item => item.collections.includes(slug) && (slug === "gifts" || !item.collections.includes("gifts"))).map(({ slug }) => ({ slug })),
        },
      })),
      { id: "shop-all", type: "button", props: { label: "All products and rentals", href: "/products", variant: "quiet" } },
    ],
  },
  {
    slug: "services",
    title: "Services",
    seo: {
      title: "Photo and video services and pricing",
      description:
        "Wedding coverage, portrait sessions and commercial work in New Vibe City - what each includes and what it costs.",
    },
    blocks: (a) => [
      { id: "svc-h1", type: "heading", props: { text: "Commission Photo & Video Services", level: 1, align: "start" } },
      {
        id: "svc-intro",
        type: "text",
        props: {
          body: "Commission custom pictures and videos from New Vibe City. Book an editorial portrait, a 60-second to three-minute film, a storefront campaign or event coverage. Brand and wedding films start at $3,200.",
          align: "start",
          measure: true,
        },
      },
      {
        id: "svc-cols",
        type: "columns",
        props: { count: 2, gap: "normal" },
        children: [
          { id: "svc-wed-h", type: "heading", props: { text: "Weddings", level: 2, align: "start" } },
          { id: "svc-por-h", type: "heading", props: { text: "Portraits", level: 2, align: "start" } },
        ],
      },
      {
        id: "svc-cols-2",
        type: "columns",
        props: { count: 2, gap: "normal" },
        children: [
          {
            id: "svc-wed-t",
            type: "text",
            props: {
              body: "Full-day photography and cinema coverage from getting ready to the last dance. From $3,200.",
              align: "start",
              measure: true,
            },
          },
          {
            id: "svc-por-t",
            type: "text",
            props: {
              body: "Ninety minutes on Main Street or in the studio, for families, couples and one person who hates having their photograph taken. From $420.",
              align: "start",
              measure: true,
            },
          },
        ],
      },
      {
        id: "svc-cols-3",
        type: "columns",
        props: { count: 2, gap: "normal" },
        children: [
          { id: "svc-wed-b", type: "button", props: { label: "Wedding coverage", href: "/services/weddings", variant: "quiet" } },
          { id: "svc-por-b", type: "button", props: { label: "Portrait sessions", href: "/services/portraits", variant: "quiet" } },
        ],
      },
      { id: "svc-img", type: "image", props: { assetId: a.waterfront, width: "wide", rounded: true } },
      { id: "svc-shop", type: "button", props: { label: "Prints and gift cards", href: "/c/prints", variant: "quiet" } },
      { id: "svc-book", type: "button", props: { label: "Commission a shoot", href: "/book", variant: "solid" } },
    ],
  },
  {
    slug: "services/weddings",
    title: "Wedding photography and cinema",
    seo: {
      title: "Wedding photography and cinema, New Vibe City",
      description:
        "Full-day wedding coverage across New Vibe City. What is included, what it costs, and how booking works.",
    },
    blocks: (a) => [
      { id: "wed-h1", type: "heading", props: { text: "Wedding photography and cinema", level: 1, align: "start" } },
      {
        id: "wed-intro",
        type: "text",
        props: {
          body: "A photographer and cinematographer cover the day from preparations through the first dance. Take home an edited gallery and a cinema film with your vows and the voices of your guests.",
          align: "start",
          measure: true,
        },
      },
      { id: "wed-img", type: "image", props: { assetId: a.weddingArch, width: "wide", rounded: true } },
      {
        id: "wed-faq",
        type: "faq",
        props: {
          items: [
            {
              question: "How far ahead should we book?",
              answer:
                "Most couples book nine to fourteen months out. Summer Saturdays in the city go first; a Friday in September is usually still open in June.",
            },
            {
              question: "Do you travel?",
              answer:
                "Travel within New Vibe City is included. Ask for a quote for shoots outside the city.",
            },
            {
              question: "What if it rains?",
              answer:
                "It rains. We shoot anyway - the light under cloud is kinder than sun, and the pictures people frame are usually the wet ones.",
            },
            {
              question: "When do we get the photographs?",
              answer:
                "A short preview within 48 hours, and the full edited gallery within three weeks. Print rights are included, permanently.",
            },
          ],
        },
      },
      { id: "wed-cta", type: "button", props: { label: "Check your date", href: "/contact", variant: "solid" } },
    ],
  },
  {
    slug: "services/portraits",
    title: "Portrait sessions",
    seo: {
      title: "Portrait sessions in New Vibe City",
      description:
        "Ninety-minute portrait sessions for families, couples and individuals, on Main Street or in the Arts District studio.",
    },
    blocks: (a) => [
      { id: "por-h1", type: "heading", props: { text: "Portrait sessions", level: 1, align: "start" } },
      {
        id: "por-intro",
        type: "text",
        props: {
          body: "Ninety minutes, on Main Street or in the studio, for families, couples, and the one person in every family who hates having their photograph taken.\n\nWe start with a walk and a conversation. By the time the camera matters, nobody is thinking about it.",
          align: "start",
          measure: true,
        },
      },
      { id: "por-img", type: "image", props: { assetId: a.portrait, width: "wide", rounded: true } },
      {
        id: "por-faq",
        type: "faq",
        props: {
          items: [
            {
              question: "What should we wear?",
              answer:
                "Whatever you would wear on a good day off. Avoid brand-new clothes and anything you will spend the session adjusting.",
            },
            {
              question: "Will you photograph our dog?",
              answer: "Yes. Bring the dog. The dog usually improves the session.",
            },
          ],
        },
      },
      { id: "por-cta", type: "button", props: { label: "Book a session", href: "/book", variant: "solid" } },
    ],
  },
  {
    slug: "planning",
    title: "Planning",
    seo: {
      title: "Plan a photography budget",
      description:
        "Work out a rough wedding coverage figure and an off-season print credit from the figures New Vibe City Photography has published, dates included.",
    },
    blocks: () => [
      { id: "plan-h1", type: "heading", props: { text: "Planning tools", level: 1, align: "start" } },
      {
        id: "plan-intro",
        type: "text",
        props: {
          body: "Two calculators, both worked out from figures this studio has published and dated. Each answer arrives with the assumptions behind it and the date of the oldest figure it used - and if a figure goes out of date, the calculator says so instead of guessing.",
          align: "start",
          measure: true,
        },
      },
      {
        id: "plan-cost",
        type: "calculator",
        props: { calculatorSlug: "wedding-day-cost" },
      },
      {
        id: "plan-credit",
        type: "calculator",
        props: { calculatorSlug: "print-credit" },
      },
    ],
  },
  {
    slug: "about",
    title: "About",
    seo: {
      title: "About New Vibe City Photography",
      description:
        "Meet founder Jess Rivera and the Arts District team behind New Vibe City Photography.",
    },
    blocks: (a) => [
      { id: "abt-h1", type: "heading", props: { text: "About the studio", level: 1, align: "start" } },
      {
        id: "abt-body",
        type: "text",
        props: {
          body: "Jess Rivera founded New Vibe City Photography in the Arts District. Together with photographers and cinematographers Jordan Gibson and Ravi Bhatia, Jess makes pictures and films across New Vibe City. Send a brief for an editorial portrait, a storefront film or a full wedding story.",
          align: "start",
          measure: true,
        },
      },
      { id: "abt-img", type: "image", props: { assetId: a.founder, width: "wide", rounded: true } },
      { id: "abt-directory", type: "button", props: { label: "Find our Arts District studio in New Vibe City", href: STUDIO_URL, variant: "quiet" } },
      { id: "abt-cta", type: "button", props: { label: "Request a commission", href: "/contact", variant: "quiet" } },
    ],
  },
  {
    slug: "contact",
    title: "Contact",
    seo: {
      title: "Contact New Vibe City Photography",
      description:
        "Check a date, ask a question, or book a portrait session in New Vibe City.",
    },
    blocks: () => [
      { id: "con-h1", type: "heading", props: { text: "Request a commission", level: 1, align: "start" } },
      {
        id: "con-body",
        type: "text",
        props: {
          body: "Commission custom pictures and videos from New Vibe City. Tell us where to meet and how you plan to use the work. We reply within a day.\n\nhello@newvibecityphotography.example\n+1 250-555-0142",
          align: "start",
          measure: true,
        },
      },
      {
        id: "con-form",
        type: "form",
        props: { formSlug: "contact" },
      },
      {
        id: "con-faq",
        type: "faq",
        props: {
          items: [
            {
              question: "Do you hold dates without a deposit?",
              answer:
                "For seven days, once we have spoken. After that the date goes back to whoever asks for it next.",
            },
          ],
        },
      },
    ],
  },
];

/**
 * The shop (C1.38). Complete enough to buy: every product carries the
 * standard tax category, an active variant per size, a price on the CAD
 * retail list, stock on hand at the studio and a picture. A demo shop with
 * no products taught evaluators that the catalog cannot sell.
 */
export interface SeedProduct {
  slug: string;
  name: string;
  kind: "physical" | "digital" | "rental";
  subtitle: string;
  description: string;
  image: ImageSlot;
  /** Variant sizes (option "print-size"), or one price for a single variant. */
  sizes?: Array<{ name: string; fragment: string; price: string; stock: number }>;
  price?: string;
  stock?: number;
  collections: string[];
}

export const PRINT_SIZES = [
  { name: "8 × 10 in", fragment: "8x10", price: "140.00", stock: 24 },
  { name: "12 × 18 in", fragment: "12x18", price: "165.00", stock: 12 },
  { name: "24 × 36 in", fragment: "24x36", price: "180.00", stock: 4 },
];

export const CATALOG: SeedProduct[] = [
  {
    slug: "main-street-print",
    name: "Main Street at Golden Hour",
    kind: "physical",
    subtitle: "Fine-art archival print, signed on the back",
    description: "The last light of the day runs through the oaks to the lake. Printed on cotton rag with pigment inks in New Vibe City. Collect at our Arts District studio or choose Canadian delivery.",
    image: "mainStreet",
    sizes: PRINT_SIZES,
    collections: ["prints"],
  },
  {
    slug: "arts-courtyard-print",
    name: "Arts District Courtyard",
    kind: "physical",
    subtitle: "Oak-framed archival print, signed on the back",
    description: "The mural colours deepen as the sky turns blue. Includes an oak frame. Printed on cotton rag with pigment inks in New Vibe City. Collect at our Arts District studio or choose Canadian delivery.",
    image: "courtyard",
    sizes: PRINT_SIZES,
    collections: ["prints"],
  },
  {
    slug: "waterfront-print",
    name: "Waterfront Promenade",
    kind: "physical",
    subtitle: "Fine-art archival print, signed on the back",
    description: "A curve of brick meets the edge of the lake. Printed on cotton rag with pigment inks in New Vibe City. Collect at our Arts District studio or choose Canadian delivery.",
    image: "waterfront",
    sizes: PRINT_SIZES,
    collections: ["prints"],
  },
  {
    slug: "arts-district-print",
    name: "Arts District at Sunset",
    kind: "physical",
    subtitle: "Oak-framed archival print, signed on the back",
    description: "Musicians play under strings of lights in the alley. Includes an oak frame. Printed on cotton rag with pigment inks in New Vibe City. Collect at our Arts District studio or choose Canadian delivery.",
    image: "hero",
    sizes: PRINT_SIZES,
    collections: ["prints"],
  },
  {
    slug: "wedding-venue-print",
    name: "New Vibe City Wedding Venue",
    kind: "physical",
    subtitle: "Fine-art archival print, signed on the back",
    description: "The mansion windows glow behind a couple on the steps. Printed on cotton rag with pigment inks in New Vibe City. Collect at our Arts District studio or choose Canadian delivery.",
    image: "weddingArch",
    sizes: PRINT_SIZES,
    collections: ["prints"],
  },
  {
    slug: "nvc-calendar-2027",
    name: "New Vibe City 2027 Photo Calendar",
    kind: "physical",
    subtitle: "Twelve months in New Vibe City",
    description:
      "Twelve New Vibe City scenes, printed on recycled stock in the Arts District.",
    image: "mainStreet",
    price: "28.00",
    stock: 60,
    collections: ["prints", "gifts"],
  },
  {
    slug: "nvc-gift-card",
    name: "Gift card",
    kind: "digital",
    subtitle: "Spend it on prints or a session",
    description:
      "A gift card delivered by email, good for prints, calendars or towards any session. It never expires.",
    image: "studio",
    price: "100.00",
    collections: ["gifts"],
  },
  {
    slug: "portrait-session-voucher",
    name: "Custom Photo & Video Commission Voucher",
    kind: "digital",
    subtitle: "A New Vibe City commission, as a gift",
    description:
      "Apply $420 toward custom pictures, a video or a combined commission from our New Vibe City studio. The recipient chooses the date.",
    image: "portrait",
    price: "420.00",
    collections: ["gifts"],
  },
  {
    slug: "gear-1", name: "Profoto Strobe Kit", kind: "rental",
    subtitle: "Battery head, radio trigger and octagonal softbox", description: "Battery head, radio trigger and octagonal softbox. Day hire from the Arts District studio, including a fitting check at pickup.",
    image: "studio", price: "95.00", collections: [],
  },
  {
    slug: "gear-2", name: "Medium-Format Portrait Lens", kind: "rental",
    subtitle: "A 110 mm portrait prime with a hood and padded case", description: "A 110 mm portrait prime with a hood and padded case. Day hire from the Arts District studio, including a fitting check at pickup.",
    image: "studio", price: "65.00", collections: [],
  },
  {
    slug: "gear-3", name: "Seamless Linen Backdrop Rig", kind: "rental",
    subtitle: "Oat linen sweep with telescoping crossbar and clamps", description: "Oat linen sweep with telescoping crossbar and clamps. Day hire from the Arts District studio, including a fitting check at pickup.",
    image: "studio", price: "50.00", collections: [],
  },
  {
    slug: "gear-4", name: "Reflector & C-Stand Pack", kind: "rental",
    subtitle: "Silver and white bounce discs, grip arm and sandbag", description: "Silver and white bounce discs, grip arm and sandbag. Day hire from the Arts District studio, including a fitting check at pickup.",
    image: "studio", price: "35.00", collections: [],
  },
];

/** How the shop's physical products reach people (C5.18). */
export const SHIPPING = {
  zone: "Canada",
  parcel: "Canada Post parcel",
  parcelPrice: "12.00",
  pickup: "Pick up at the New Vibe City studio",
};

export const COLLECTIONS = [
  {
    slug: "prints",
    title: "Prints from the studio wall",
    description: "Archival prints and the 2027 calendar, printed and signed in New Vibe City.",
  },
  {
    slug: "gifts",
    title: "Gifts",
    description: "Gift cards, session vouchers and the New Vibe City calendar.",
  },
];

/**
 * Bookable services (C1.38): what /book offers. Each is a service product
 * with an offering, a full-payment price rule and the studio calendar behind
 * it, which has weekly hours - so /book shows real open times.
 */
export const SERVICES = [
  {
    slug: "portrait-session", image: "portrait",
    name: "Custom NVC Photo Commission",
    subtitle: "Custom pictures on location in New Vibe City or in the studio",
    price: "420.00",
    durationMin: 90,
    bufferAfterMin: 30,
  },
  {
    slug: "mini-session", image: "marco",
    name: "Arts District Portrait & Reel Mini Session",
    subtitle: "Thirty minutes, ten edited pictures and a short vertical video",
    price: "420.00",
    durationMin: 30,
    bufferAfterMin: 15,
  },
  {
    slug: "custom-video", image: "nina",
    name: "Custom NVC Video Commission",
    subtitle: "A 60-second to three-minute film shot in New Vibe City",
    price: "950.00", durationMin: 120, bufferAfterMin: 30,
  },
  {
    slug: "brand-storefront", image: "lily",
    name: "Brand & Storefront Photo + Video Package",
    subtitle: "A New Vibe City brand film and a gallery of product and team pictures",
    price: "3200.00", durationMin: 180, bufferAfterMin: 30,
  },
  {
    slug: "wedding-cinema", image: "weddingArch",
    name: "Wedding Photography & Cinema Film",
    subtitle: "Eight hours of New Vibe City wedding coverage, edited pictures and a film",
    price: "3200.00", durationMin: 480, bufferAfterMin: 0,
  },
  {
    slug: "headshot-session", image: "leon",
    name: "Headshot session",
    subtitle: "Forty-five minutes in the studio for profiles and press",
    price: "225.00",
    durationMin: 45,
    bufferAfterMin: 15,
  },
];

/** The studio calendar's weekly bookable hours (weekday 0 = Sunday). */
export const STUDIO_AVAILABILITY = [
  { weekday: 1, starts: "09:00", ends: "17:00" },
  { weekday: 2, starts: "09:00", ends: "17:00" },
  { weekday: 3, starts: "09:00", ends: "17:00" },
  { weekday: 4, starts: "09:00", ends: "17:00" },
  { weekday: 5, starts: "09:00", ends: "16:00" },
  { weekday: 6, starts: "10:00", ends: "14:00" },
];

/**
 * Upcoming events, dated relative to install so the playground always has
 * something next month: one free, two paid.
 */
export const EVENTS = [
  {
    slug: "open-studio-print-sale",
    name: "Open studio and print sale",
    summary:
      "Drop in, see the prints on the wall, and take home last season's test prints at cost. Free; coffee from the corner café.",
    daysAhead: 9,
    startHour: 11,
    hours: 4,
    capacity: 60,
    ticket: { name: "Free entry", priceMinor: 0 },
  },
  {
    slug: "golden-hour-workshop",
    name: "Golden-hour Waterfront workshop",
    summary:
      "Two hours on the Waterfront learning to read evening light with whatever camera you own - a phone is fine. Eight places.",
    daysAhead: 16,
    startHour: 17,
    hours: 2,
    capacity: 8,
    ticket: { name: "Workshop place", priceMinor: 9500 },
  },
  {
    slug: "winter-portrait-day",
    name: "Winter portrait day",
    summary:
      "Twenty-minute studio portraits for families and pets, booked in slots, with five edited pictures each.",
    daysAhead: 34,
    startHour: 10,
    hours: 6,
    capacity: 18,
    ticket: { name: "Twenty-minute slot", priceMinor: 6000 },
  },
];

/**
 * Pages that are the site rather than content (C1.38). The share bar belongs
 * on things people pass along - journal posts, products, events - not on the
 * contact form; these are switched off through the owner's own share
 * control, so an owner can switch any of them back on.
 */
export const SHARE_OFF = [
  "",
  "services",
  "services/weddings",
  "services/portraits",
  "planning",
  "about",
  "contact",
  "blog",
  "newsletters",
  "locations",
  "locations/arts-district",
  "shop",
  "products",
  "events",
  "c/prints",
  "c/gifts",
];

/**
 * Products and events keep a share option (§34), but a small one: copy the
 * link, the device's own share sheet, or email. All ten channels under every
 * product and event read as a buttons plugin (2026-10-23 pre-launch check).
 * Set through the same owner control, so an owner can widen it again.
 */
export const SHARE_COMPACT_CHANNELS = ["link", "native", "email"] as const;

export const SHARE_COMPACT = [
  ...CATALOG.map((product) => `products/${product.slug}`),
  ...SERVICES.map((service) => `products/${service.slug}`),
  ...EVENTS.map((event) => `events/${event.slug}`),
];
