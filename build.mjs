#!/usr/bin/env node
// RVP client concept-preview static generator (Entity 1: Rampart Vigilance Publishing LLC only).
// Usage: node build.mjs --input <json-or-csv> --out <out-dir> [--base-url https://otter1029.github.io/rvp-client-previews]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const INPUT = opt("--input");
const OUT = opt("--out", path.join(HERE, "dist"));
const EXCLUDE = new Set((opt("--exclude", "") || "").split(",").map(x => x.trim()).filter(Boolean));
const BASE = opt("--base-url", "https://otter1029.github.io/rvp-client-previews").replace(/\/+$/, "");
if (!INPUT) { console.error("Usage: node build.mjs --input <json|csv> --out <dir> [--base-url <url>]"); process.exit(2); }

const RVP = {
  name: "Rampart Vigilance Publishing LLC",
  site: "https://rampartvigilancepublishing.com",
  phone: "(210) 452-5413",
  tel: "+12104525413",
  address: "610 Highway 39, Unit B, Ingram, TX 78025",
  privacy: "https://rampartvigilancepublishing.com/privacy.html",
  terms: "https://rampartvigilancepublishing.com/terms.html",
};

// ---------- input parsing ----------
function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const clean = rows.filter(r => r.some(v => v.trim() !== ""));
  const hdr = clean[0].map(h => h.trim());
  return clean.slice(1).map((r, i) => { const o = { _row_index: i + 2 }; hdr.forEach((h, j) => o[h] = (r[j] ?? "").trim()); return o; });
}

const raw = fs.readFileSync(INPUT, "utf8");
let leads;
if (/\.csv$/i.test(INPUT)) leads = parseCSV(raw);
else {
  const j = JSON.parse(raw);
  leads = Array.isArray(j) ? j : (j.leads || j.rows || j.data || j.records);
  if (!Array.isArray(leads)) throw new Error("Input JSON must be an array or an object with a leads/rows/data array");
}

const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
function pick(o, keys) {
  const map = {};
  for (const [k, v] of Object.entries(o)) map[norm(k)] = v;
  for (const k of keys) { const v = map[norm(k)]; if (v !== undefined && v !== null && String(v).trim() !== "") return v; }
  return undefined;
}
const str = v => v === undefined ? "" : (Array.isArray(v) ? v.join("; ") : String(v)).trim();
const isPlaceholder = s => /^(n\/?a|none|none found|unknown|not found|tbd|-|—|null)$/i.test(s.trim());

const K = {
  name: ["business_name", "Business_Name", "businessName", "name", "Business", "company", "company_name"],
  city: ["city", "City", "town", "Town", "locality"],
  state: ["state", "State", "region"],
  address: ["address", "Address", "street_address", "streetAddress", "full_address", "Full_Address", "verified_address"],
  phone: ["phone", "Phone", "phone_number", "telephone", "Phone_Number"],
  hours: ["hours", "Hours", "business_hours", "opening_hours", "openingHours"],
  industry: ["industry", "Industry", "vertical", "Vertical", "category", "Category", "business_category"],
  services: ["services", "Services", "verified_services", "service_list", "Services_Offered"],
  rating: ["rating", "Rating", "google_rating", "Public_Reviews_Rating", "public_rating", "stars"],
  reviews: ["public_review_count", "Public_Review_Count", "review_count", "Review_Count", "reviews", "Reviews", "reviewCount", "google_reviews", "review_count_google"],
  notes: ["notes", "Notes", "OSINT_Notes", "osint_notes"],
  stack: ["Detected Platforms / Software Stack", "detected_platforms", "stack"],
  leadId: ["Lead_ID", "lead_id", "leadId", "id"],
  rowIndex: ["_row_index", "row_index", "rowIndex", "sheet_row"],
  slug: ["slug", "Slug"],
};

function parseRating(ratingRaw, reviewsRaw) {
  let rating = null, count = null;
  const r = str(ratingRaw), c = str(reviewsRaw);
  if (r && !isPlaceholder(r)) {
    const m = r.match(/(\d(?:\.\d+)?)/);
    if (m) { const n = parseFloat(m[1]); if (n > 0 && n <= 5) rating = n; }
    const cm = r.match(/\(?\s*([\d,]+)\s*(?:google\s*)?(?:reviews?|ratings?)/i);
    if (cm) count = parseInt(cm[1].replace(/,/g, ""), 10);
  }
  if (c && !isPlaceholder(c)) { const m = c.match(/([\d,]+)/); if (m) count = parseInt(m[1].replace(/,/g, ""), 10); }
  if (count !== null && !(count > 0)) count = null;
  return { rating, count };
}

function parseServices(v) {
  if (v === undefined) return [];
  let arr = Array.isArray(v) ? v : String(v).split(/\s*[;|\n]\s*|\s*,\s*/);
  return arr.map(s => String(s).trim()).filter(s => s && !isPlaceholder(s)).slice(0, 12);
}

function parseHours(v) {
  if (v === undefined) return [];
  if (Array.isArray(v)) return v.map(x => typeof x === "object" ? Object.values(x).join(": ") : String(x)).map(s => s.trim()).filter(Boolean);
  if (typeof v === "object") return Object.entries(v).map(([d, h]) => d + ": " + h);
  const s = String(v).trim();
  if (!s || isPlaceholder(s)) return [];
  return s.split(/\s*[;\n|]\s*/).filter(Boolean);
}

// Address: explicit field first; otherwise only an address literally present in the lead's research notes
// (e.g. "Uber Eats store page for 109 Highway 39, Ingram"). Never inferred.
const STREET = /\b(\d{1,6}\s+(?:[NSEW]\.?\s+)?(?:[A-Z0-9][A-Za-z0-9.'’-]*\s+){0,4}?(?:Highway|Hwy\.?|Street|St\.?|Road|Rd\.?|Avenue|Ave\.?|Drive|Dr\.?|Boulevard|Blvd\.?|Lane|Ln\.?|FM|Fm|Interstate|IH|Loop|Parkway|Pkwy\.?|Way|Trail|Trl\.?|Court|Ct\.?|Main|Front)(?:\s+(?:[NSEW]\b|\d+[A-Za-z]?))*)\s*,\s*([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/g;
function addressFromNotes(notes, city) {
  if (!notes) return "";
  const sentences = notes.split(/(?<=\.)\s+/).filter(s => !/not confirmed|unconfirmed|not matched/i.test(s));
  for (const s of sentences) {
    for (const m of s.matchAll(STREET)) {
      if (!city || m[2].toLowerCase().startsWith(city.toLowerCase())) return (m[1] + ", " + m[2]).replace(/\s+/g, " ").trim();
    }
  }
  return "";
}

// ---------- verticals ----------
const VERTICALS = {
  trades: { label: "Trades & Contractors", accent: "#B45309", accentDark: "#7C2D12", soft: "#FEF3C7", hero: "#1F2937",
    kw: ["hvac", "plumb", "electric", "roof", "weld", "fabricat", "handyman", "contractor", "construct", "heating", "air condition", "septic", "concrete", "paint", "remodel", "glass", "garage door", "pest", "solar", "insulation", "masonry", "drywall", "flooring", "locksmith", "appliance"] },
  auto: { label: "Auto Services", accent: "#B91C1C", accentDark: "#7F1D1D", soft: "#FEE2E2", hero: "#111827",
    kw: ["auto", "tire", "mechanic", "detailing", "tow", "car wash", "body shop", "collision", "transmission", "exhaust", "alignment", "vehicle", "truck repair", "oil change", "motorcycle", "muffler", "small engine", "atv", "auto body", "auto upholster"] },
  landscaping: { label: "Landscaping & Home Services", accent: "#15803D", accentDark: "#14532D", soft: "#DCFCE7", hero: "#14261A",
    kw: ["landscap", "lawn", "tree", "fenc", "excavat", "irrigation", "mowing", "garden", "nursery", "cleaning", "janitorial", "pool", "pressure wash", "home service", "moving", "hauling"] },
  food: { label: "Food & Hospitality", accent: "#C2410C", accentDark: "#7C2D12", soft: "#FFEDD5", hero: "#2A1A12",
    kw: ["restaurant", "taco", "bakery", "panaderia", "cafe", "café", "coffee", "catering", "food truck", "bbq", "bar-b", "barbecue", "cocina", "grill", "diner", "pizza", "brew", "kitchen", "mexican", "burger", "ice cream", "donut", "food"] },
  retail: { label: "Local Retail", accent: "#6D28D9", accentDark: "#4C1D95", soft: "#EDE9FE", hero: "#1E1B2E",
    kw: ["boutique", "antique", "gift", "hardware", "retail", "store", "shop", "market", "florist", "jewel", "feed", "thrift", "furniture", "gallery", "tailor", "alteration", "dressmaker", "shoe repair", "boot repair", "upholster", "pet supply", "propane"] },
  health: { label: "Health, Beauty & Wellness", accent: "#0F766E", accentDark: "#134E4A", soft: "#CCFBF1", hero: "#0F2321",
    kw: ["salon", "barber", "spa", "wellness", "clinic", "fitness", "gym", "nail", "beauty", "massage", "dental", "dentist", "chiropract", "yoga", "hair", "lash", "tattoo", "veterinar", "groom"] },
  general: { label: "Local Services", accent: "#1D4ED8", accentDark: "#1E3A8A", soft: "#DBEAFE", hero: "#0F172A", kw: [] },
};
const VERT_ALIAS = { "home services": "landscaping", "home-services": "landscaping", hospitality: "food", beauty: "health", wellness: "health", contractor: "trades", automotive: "auto" };
function classify(explicitVertical, industry, name) {
  const ev = String(explicitVertical || "").toLowerCase().trim();
  if (VERTICALS[ev]) return ev;
  if (VERT_ALIAS[ev]) return VERT_ALIAS[ev];
  const hay = (" " + industry + " " + name + " ").toLowerCase();
  for (const v of ["food", "auto", "health", "landscaping", "trades", "retail"]) {
    if (VERTICALS[v].kw.some(k => hay.includes(k))) return v;
  }
  return "general";
}

const PHOTOS = JSON.parse(fs.readFileSync(path.join(HERE, "assets", "photo-library.json"), "utf8")).verticals;

function kebab(s) {
  return String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’'\u0060]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "business";
}
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
function telHref(p) { const d = String(p).replace(/[^\d+]/g, ""); if (!d) return ""; const digits = d.replace(/\D/g, ""); if (digits.length === 10) return "tel:+1" + digits; if (digits.length === 11 && digits[0] === "1") return "tel:+" + digits; return "tel:" + d; }
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const imgUrl = (u, w) => u + (u.includes("?") ? "&" : "?") + (u.includes("pexels") ? "auto=compress&cs=tinysrgb&w=" + w : "w=" + w + "&q=75&auto=format&fit=crop");

// ---------- normalize leads ----------
const used = new Map();
const indexed = leads.map((L, i) => [L, i]).filter(([L]) => !EXCLUDE.has(str(pick(L, K.leadId))));
const skipped = leads.length - indexed.length;
const records = indexed.map(([L, i]) => {
  const name = str(pick(L, K.name));
  if (!name) throw new Error("Lead at index " + i + " has no business name");
  const city = str(pick(L, K.city));
  const state = str(pick(L, K.state)) || "TX";
  const industry = str(pick(L, K.industry));
  const explicitVertical = str(pick(L, ["vertical_group", "Vertical_Group"]));
  const vertical = classify(explicitVertical, industry, name);
  const phone = str(pick(L, K.phone));
  const notes = [str(pick(L, K.notes)), str(pick(L, K.stack))].filter(Boolean).join(" ");
  let address = str(pick(L, K.address));
  let addressSource = address ? "field" : "";
  if (address && isPlaceholder(address)) { address = ""; addressSource = ""; }
  if (!address) { address = addressFromNotes(notes, city); if (address) addressSource = "research_notes"; }
  const hours = parseHours(pick(L, K.hours));
  const services = parseServices(pick(L, K.services));
  const { rating, count } = parseRating(pick(L, K.rating), pick(L, K.reviews));
  const leadId = str(pick(L, K.leadId));
  const idNum = (leadId.match(/(\d+)\s*$/) || [])[1];
  const rowIndex = Number(pick(L, K.rowIndex)) || (idNum ? Number(idNum) + 1 : i + 2);
  const slugField = str(pick(L, K.slug));
  let slug = slugField ? kebab(slugField) : kebab(name);
  if (used.has(slug)) {
    const withCity = slug + (city ? "-" + kebab(city) : "");
    slug = used.has(withCity) ? withCity + "-" + (leadId ? kebab(leadId) : String(i + 1)) : withCity;
    let n = 2; const base = slug; while (used.has(slug)) slug = base + "-" + n++;
  }
  used.set(slug, true);
  const lib = PHOTOS[vertical] || PHOTOS.general;
  const hay = (industry + " " + name).toLowerCase();
  const name0 = name;
  const r0 = x => String(x).toLowerCase();
  // Prefer the most specific tag match: score = length of the longest matching tag.
  const nameHay = r0(name0);
  const score = p => Math.max(0, ...(p.tags || []).filter(t => hay.includes(t)).map(t => (nameHay.includes(t) ? 100 : 0) + t.length));
  const best = Math.max(0, ...lib.map(score));
  const tagged = best > 0 ? lib.filter(p => score(p) === best) : [];
  const pool = tagged.length ? tagged : lib;
  const photo = pool[hash(slug) % pool.length];
  return { leadId, rowIndex, name, city, state, industry, vertical, phone, address, addressSource, hours, services, rating, count, slug, photo };
});

// ---------- templates ----------
const CSS = [
"*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}",
"body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1B1F24;background:#fff;line-height:1.55;overflow-x:hidden}",
"img{max-width:100%;display:block}a{color:var(--accent-dark)}",
".wrap{max-width:1120px;margin:0 auto;padding:0 20px}",
".concept-banner{background:#111827;color:#fff;padding:10px 16px;font-size:14px;font-weight:600;text-align:center;border-bottom:4px solid #F59E0B;position:relative;z-index:5}",
".topbar{background:var(--hero);color:#fff}.topbar .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:14px;padding-bottom:14px;flex-wrap:wrap}",
".brand{font-weight:800;font-size:20px;letter-spacing:.2px}.brand small{display:block;font-weight:500;font-size:13px;opacity:.85}",
".nav a{color:#fff;text-decoration:none;margin-left:16px;font-size:15px}",
".btn{display:inline-block;padding:12px 20px;border-radius:8px;font-weight:700;text-decoration:none;border:2px solid transparent;cursor:pointer;font-size:16px}",
".btn-call{background:var(--accent);color:#fff}.btn-call:hover{background:var(--accent-dark)}",
".btn-ghost{border-color:#fff;color:#fff}",
".hero{position:relative;background:var(--hero);color:#fff;min-height:440px;display:flex;align-items:flex-end}",
".hero img.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.55}",
".hero .wrap{position:relative;padding-top:80px;padding-bottom:48px;width:100%}",
".badge{display:inline-block;background:var(--accent);color:#fff;padding:4px 12px;border-radius:999px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}",
".hero h1{font-size:clamp(30px,5vw,54px);line-height:1.1;margin:14px 0 10px;text-shadow:0 2px 12px rgba(0,0,0,.5)}",
".hero p.loc{font-size:19px;margin:0 0 22px;text-shadow:0 1px 8px rgba(0,0,0,.6)}",
".cta-row{display:flex;gap:12px;flex-wrap:wrap}",
"section{padding:56px 0}section.alt{background:#F6F7F9}",
"h2{font-size:clamp(24px,3vw,32px);margin:0 0 8px;color:var(--hero)}",
".lead{color:#4B5563;margin:0 0 28px;max-width:720px}",
".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px}",
".card{background:#fff;border:1px solid #E5E7EB;border-top:5px solid var(--accent);border-radius:10px;padding:20px}",
".card h3{margin:0 0 6px;font-size:19px}.card p{margin:0;color:#4B5563}",
".two{display:grid;grid-template-columns:1.1fr .9fr;gap:32px;align-items:start}",
".info{list-style:none;padding:0;margin:0}.info li{padding:12px 0;border-bottom:1px solid #E5E7EB;display:flex;gap:12px;flex-wrap:wrap}",
".info li b{min-width:90px;color:var(--hero)}",
".rating-line{display:inline-block;background:var(--soft);color:var(--accent-dark);padding:8px 14px;border-radius:8px;font-weight:600;margin-top:14px}",
".area-list{display:flex;flex-wrap:wrap;gap:8px;padding:0;margin:16px 0 0;list-style:none}",
".area-list li{background:#fff;border:1px solid #D1D5DB;border-radius:999px;padding:6px 14px;font-size:14px}",
"form.preview{background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:22px;display:grid;gap:12px}",
"form.preview label{font-weight:600;font-size:14px;display:grid;gap:4px}",
"form.preview input,form.preview textarea,form.preview select{font:inherit;padding:10px 12px;border:1px solid #CBD5E1;border-radius:8px;width:100%}",
".form-note{font-size:13px;color:#6B7280;margin:0}",
".confirm{display:none;background:var(--soft);color:var(--accent-dark);padding:12px;border-radius:8px;font-weight:600}",
".confirm.show{display:block}",
"footer.rvp{background:#0B1220;color:#E5E7EB;padding:36px 0;font-size:15px}",
"footer.rvp a{color:#FCD34D}footer.rvp .cols{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}",
"footer.rvp p{margin:4px 0}.photo-credit{font-size:12px;opacity:.7;margin-top:14px}",
"@media (max-width:760px){.two{grid-template-columns:1fr}.nav{display:none}.hero{min-height:400px}.topbar .btn{padding:9px 14px;font-size:15px}section{padding:40px 0}}",
].join("\n");

function banner(name) {
  return '<div class="concept-banner" role="note">Concept Preview by Rampart Vigilance Publishing LLC — Prepared for ' + esc(name) + ' · Sample preview, not an official website</div>';
}
function footer(photo) {
  const credit = photo ? 'Photography: illustrative stock photo (' + (photo.url.includes("pexels") ? "Pexels" : "Unsplash") + ' license), not a photo of this business.' : 'Photography on preview pages: illustrative Unsplash/Pexels stock photos.';
  return '<footer class="rvp"><div class="wrap"><div class="cols"><div>' +
    '<p><strong>Concept preview crafted by ' + RVP.name + '</strong></p>' +
    '<p><a href="' + RVP.site + '">rampartvigilancepublishing.com</a> · <a href="tel:' + RVP.tel + '">' + RVP.phone + '</a></p>' +
    '<p>' + RVP.address + '</p></div>' +
    '<div><p><a href="' + RVP.privacy + '">Privacy Policy</a> · <a href="' + RVP.terms + '">Terms of Use</a></p>' +
    '<p class="photo-credit">' + credit + '</p></div>' +
    '</div></div></footer>';
}
const head = (title, desc, theme) => '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<link rel="icon" href="data:,">\n' +
  '<meta name="robots" content="noindex, nofollow">\n<title>' + esc(title) + '</title>\n<meta name="description" content="' + esc(desc) + '">\n' +
  '<style>:root{--accent:' + theme.accent + ';--accent-dark:' + theme.accentDark + ';--soft:' + theme.soft + ';--hero:' + theme.hero + '}\n' + CSS + '</style>\n</head>\n';

const SERVICE_AREA_TOWNS = ["Ingram", "Kerrville", "Hunt", "Center Point", "Comfort", "Bandera", "Medina", "Pipe Creek", "Boerne", "Fredericksburg", "Spring Branch", "Bulverde", "Helotes", "Leon Valley", "San Antonio", "New Braunfels", "Wimberley", "Johnson City", "Marble Falls"];

function pageFor(r) {
  const t = VERTICALS[r.vertical];
  const place = r.city ? r.city + ", " + r.state : r.state;
  const cat = r.industry || t.label;
  const title = r.name + (r.city ? " | " + r.city + ", " + r.state : "") + " — Concept Preview";
  const desc = "Concept website preview prepared for " + r.name + (r.city ? " in " + r.city + ", " + r.state : "") + (r.industry ? " (" + r.industry + ")" : "") + " by Rampart Vigilance Publishing LLC. Sample preview, not an official website.";
  const tel = telHref(r.phone);

  const ld = { "@context": "https://schema.org", "@type": "LocalBusiness", name: r.name, url: BASE + "/" + r.slug + "/" };
  if (r.phone) ld.telephone = r.phone;
  const addr = { "@type": "PostalAddress", addressRegion: r.state, addressCountry: "US" };
  if (r.city) addr.addressLocality = r.city;
  if (r.address) addr.streetAddress = r.address;
  ld.address = addr;
  if (r.industry) ld.knowsAbout = r.industry;
  if (r.city) ld.areaServed = r.city + ", " + r.state;
  if (r.rating !== null && r.count !== null) ld.aggregateRating = { "@type": "AggregateRating", ratingValue: r.rating, reviewCount: r.count, bestRating: 5 };

  let servicesHtml;
  if (r.services.length) {
    servicesHtml = '<div class="grid">' + r.services.map(s => '<div class="card"><h3>' + esc(s) + '</h3></div>').join("") + '</div>';
  } else {
    servicesHtml = '<div class="grid">' +
      '<div class="card"><h3>' + esc(cat) + '</h3><p>' + esc(r.name) + ' is listed publicly as ' + (/^[aeiou]/i.test(cat) ? 'an ' : 'a ') + esc(cat.toLowerCase()) + (r.city ? ' in ' + esc(r.city) + ', ' + esc(r.state) : '') + '.</p></div>' +
      '<div class="card"><h3>' + (tel ? 'Call for details' : 'Get in touch') + '</h3><p>' + (tel ? 'For current offerings, pricing, and availability, call <a href="' + tel + '">' + esc(r.phone) + '</a>.' : 'Contact the business directly for current offerings, pricing, and availability.') + '</p></div>' +
      '<div class="card"><h3>Full service list</h3><p>A complete, business-approved list of services would be added here before launch.</p></div>' +
      '</div>';
  }

  const info = [];
  if (r.address) info.push('<li><b>Address</b><span>' + esc(r.address) + (r.city && !r.address.toLowerCase().includes(r.city.toLowerCase()) ? ', ' + esc(r.city) + ', ' + esc(r.state) : '') + '</span></li>');
  else if (r.city) info.push('<li><b>Location</b><span>' + esc(r.city) + ', ' + esc(r.state) + '</span></li>');
  if (r.phone) info.push('<li><b>Phone</b><span>' + (tel ? '<a href="' + tel + '">' + esc(r.phone) + '</a>' : esc(r.phone)) + '</span></li>');
  if (r.hours.length) info.push('<li><b>Hours</b><span>' + r.hours.map(esc).join('<br>') + '</span></li>');
  if (r.industry) info.push('<li><b>Category</b><span>' + esc(r.industry) + '</span></li>');
  const ratingHtml = (r.rating !== null && r.count !== null)
    ? '<p class="rating-line">Public Google rating: ' + esc(r.rating) + ' out of 5 (' + esc(r.count.toLocaleString("en-US")) + ' reviews)</p>' : '';

  const towns = SERVICE_AREA_TOWNS.filter(x => x.toLowerCase() !== (r.city || "").toLowerCase());
  const areaHtml = '<ul class="area-list">' + (r.city ? '<li><strong>' + esc(r.city) + '</strong></li>' : '') + towns.map(x => '<li>' + esc(x) + '</li>').join("") + '</ul>';

  return head(title, desc, t) +
    '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, "\\u003c") + '<\/script>\n<body class="v-' + r.vertical + '" data-vertical="' + r.vertical + '">\n' +
    banner(r.name) + '\n' +
    '<header class="topbar"><div class="wrap"><div class="brand">' + esc(r.name) + '<small>' + esc(cat) + (r.city ? ' · ' + esc(place) : '') + '</small></div>' +
    '<nav class="nav" aria-label="Preview sections"><a href="#services">Services</a><a href="#about">About</a><a href="#area">Service Area</a><a href="#contact">Contact</a></nav>' +
    (tel ? '<a class="btn btn-call" href="' + tel + '">Call ' + esc(r.phone) + '</a>' : '') + '</div></header>\n' +
    '<main>\n<section class="hero" style="padding:0"><img class="bg" src="' + esc(imgUrl(r.photo.url, 1800)) + '" srcset="' + esc(imgUrl(r.photo.url, 800)) + ' 800w, ' + esc(imgUrl(r.photo.url, 1800)) + ' 1800w" sizes="100vw" alt="' + esc(r.photo.alt) + ' (illustrative stock photo)" width="1800" height="1000" fetchpriority="high">' +
    '<div class="wrap"><span class="badge">' + esc(cat) + '</span><h1>' + esc(r.name) + '</h1>' +
    '<p class="loc">' + esc(cat) + (r.city ? ' serving ' + esc(r.city) + ' and the Texas Hill Country' : '') + '</p>' +
    '<div class="cta-row">' + (tel ? '<a class="btn btn-call" href="' + tel + '">Call ' + esc(r.phone) + '</a>' : '') + '<a class="btn btn-ghost" href="#contact">Request a Quote</a></div></div></section>\n' +
    '<section id="services"><div class="wrap"><h2>Services</h2><p class="lead">' + (r.services.length ? 'Services offered by ' + esc(r.name) + '.' : 'What ' + esc(r.name) + ' does, based on its public business listing.') + '</p>' + servicesHtml + '</div></section>\n' +
    '<section id="about" class="alt"><div class="wrap two"><div><h2>About ' + esc(r.name) + '</h2><p>' + esc(r.name) + ' is ' + (/^[aeiou]/i.test(cat) ? 'an ' : 'a ') + esc(cat.toLowerCase()) + (r.city ? ' in ' + esc(r.city) + ', ' + esc(r.state) : '') + ', in the Texas Hill Country' + (r.city && r.city.toLowerCase() !== "san antonio" ? ' near San Antonio' : '') + '.</p>' + ratingHtml + '</div>' +
    '<div><h3>Business details</h3><ul class="info">' + info.join("") + '</ul></div></div></section>\n' +
    '<section id="area"><div class="wrap"><h2>Service Area</h2><p class="lead">' + (r.city ? esc(r.city) + ' and the surrounding Texas Hill Country / San Antonio corridor.' : 'The Texas Hill Country / San Antonio corridor.') + '</p>' + areaHtml + '</div></section>\n' +
    '<section id="contact" class="alt"><div class="wrap two"><div><h2>Contact &amp; Quote Request</h2><p class="lead">' + (tel ? 'Call <a href="' + tel + '">' + esc(r.phone) + '</a> or use the preview form.' : 'Use the preview form.') + '</p>' +
    (tel ? '<a class="btn btn-call" href="' + tel + '">Call ' + esc(r.phone) + '</a>' : '') + '</div>' +
    '<form class="preview" id="quote-form" aria-describedby="form-note" novalidate>' +
    '<p class="form-note" id="form-note"><strong>Concept preview form.</strong> This sample form does not send or store anything.</p>' +
    '<label>Name<input name="name" autocomplete="off"></label><label>Phone or email<input name="contact" autocomplete="off"></label>' +
    '<label>How can we help?<textarea name="message" rows="3"></textarea></label>' +
    '<button class="btn btn-call" type="submit">Send Request (Preview)</button>' +
    '<div class="confirm" role="status">Preview only — nothing was sent. On a live site, this request would go straight to ' + esc(r.name) + '.</div>' +
    '</form></div></section>\n</main>\n' + footer(r.photo) +
    '\n<script>document.getElementById("quote-form").addEventListener("submit",function(e){e.preventDefault();this.querySelector(".confirm").classList.add("show");});<\/script>\n</body>\n</html>\n';
}

function indexPage() {
  const t = VERTICALS.general;
  const cities = [...new Set(records.map(r => r.city).filter(Boolean))].sort();
  const verts = [...new Set(records.map(r => r.vertical))].sort();
  const counts = {}; records.forEach(r => counts[r.vertical] = (counts[r.vertical] || 0) + 1);
  const rows = records.map(r => '<tr data-city="' + esc(r.city) + '" data-vertical="' + r.vertical + '" data-search="' + esc((r.name + " " + r.city + " " + r.industry + " " + r.leadId).toLowerCase()) + '">' +
    '<td>' + esc(r.leadId || r.rowIndex) + '</td><td><a href="./' + r.slug + '/">' + esc(r.name) + '</a></td><td>' + esc(r.city) + '</td><td>' + esc(r.industry) + '</td><td>' + esc(VERTICALS[r.vertical].label) + '</td><td>' + (r.phone ? '<a href="' + telHref(r.phone) + '">' + esc(r.phone) + '</a>' : '') + '</td></tr>').join("\n");
  return head("RVP Concept Preview Directory", "Internal directory of concept website previews by Rampart Vigilance Publishing LLC.", t) +
    '<style>.filters{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}.filters input,.filters select{font:inherit;padding:10px;border:1px solid #CBD5E1;border-radius:8px;min-width:180px}.stats{display:flex;gap:10px;flex-wrap:wrap}.stat{background:#F3F4F6;border-radius:8px;padding:8px 14px;font-weight:600}.tablewrap{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px;border-bottom:1px solid #E5E7EB;font-size:15px}th{background:#F9FAFB}tr[hidden]{display:none}</style>\n' +
    '<body>\n<div class="concept-banner" role="note">Concept Preview Directory by Rampart Vigilance Publishing LLC · Internal directory · Sample previews, not official websites</div>\n' +
    '<main class="wrap" style="padding-top:28px;padding-bottom:40px"><h1>RVP Concept Preview Directory</h1>' +
    '<p class="lead">Tailored concept website previews prepared by Rampart Vigilance Publishing LLC for local businesses.</p>' +
    '<div class="stats"><span class="stat" id="total-count">' + records.length + ' previews</span>' + verts.map(v => '<span class="stat">' + esc(VERTICALS[v].label) + ': ' + counts[v] + '</span>').join("") + '</div>' +
    '<div class="filters"><input id="q" type="search" placeholder="Search business, city, category…" aria-label="Search previews">' +
    '<select id="city" aria-label="Filter by city"><option value="">All cities</option>' + cities.map(c => '<option>' + esc(c) + '</option>').join("") + '</select>' +
    '<select id="vertical" aria-label="Filter by vertical"><option value="">All verticals</option>' + verts.map(v => '<option value="' + v + '">' + esc(VERTICALS[v].label) + '</option>').join("") + '</select>' +
    '<span class="stat" id="shown-count" aria-live="polite"></span></div>' +
    '<div class="tablewrap"><table id="dir"><thead><tr><th>Lead</th><th>Business</th><th>City</th><th>Category</th><th>Vertical</th><th>Phone</th></tr></thead><tbody>\n' + rows + '\n</tbody></table></div></main>\n' +
    footer(null) +
    '\n<script>(function(){var q=document.getElementById("q"),c=document.getElementById("city"),v=document.getElementById("vertical"),rows=[].slice.call(document.querySelectorAll("#dir tbody tr")),out=document.getElementById("shown-count");' +
    'function f(){var s=q.value.trim().toLowerCase(),n=0;rows.forEach(function(r){var ok=(!s||r.dataset.search.indexOf(s)>=0)&&(!c.value||r.dataset.city===c.value)&&(!v.value||r.dataset.vertical===v.value);r.hidden=!ok;if(ok)n++;});out.textContent="Showing "+n+" of "+rows.length;}' +
    '[q,c,v].forEach(function(el){el.addEventListener("input",f);el.addEventListener("change",f);});f();})();<\/script>\n</body>\n</html>\n';
}

// ---------- write ----------
fs.mkdirSync(OUT, { recursive: true });
const prevManifestPath = path.join(OUT, "manifest.json");
if (fs.existsSync(prevManifestPath)) {
  try {
    const prev = JSON.parse(fs.readFileSync(prevManifestPath, "utf8"));
    for (const l of prev.leads || []) if (l.slug && /^[a-z0-9-]+$/.test(l.slug)) fs.rmSync(path.join(OUT, l.slug), { recursive: true, force: true });
  } catch (e) { console.error("Could not read previous manifest: " + e.message); }
}
fs.writeFileSync(path.join(OUT, "robots.txt"), "User-agent: *\nDisallow: /\n");
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");
fs.writeFileSync(path.join(OUT, "index.html"), indexPage());
const manifest = [];
for (const r of records) {
  fs.mkdirSync(path.join(OUT, r.slug), { recursive: true });
  fs.writeFileSync(path.join(OUT, r.slug, "index.html"), pageFor(r));
  manifest.push({ row_index: r.rowIndex, lead_id: r.leadId || null, business_name: r.name, city: r.city, vertical: r.vertical, category: r.industry, slug: r.slug,
    mockup_url: BASE + "/" + r.slug + "/", address: r.address || null, address_source: r.addressSource || null, phone: r.phone || null,
    rating: r.rating, review_count: r.count, hours: r.hours, services: r.services, photo: r.photo.url });
}
const breakdown = {}; manifest.forEach(m => breakdown[m.vertical] = (breakdown[m.vertical] || 0) + 1);
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify({ generated_at: new Date().toISOString(), base_url: BASE, input: path.resolve(INPUT), count: manifest.length, excluded_lead_ids: [...EXCLUDE], skipped_count: skipped, vertical_breakdown: breakdown, leads: manifest }, null, 2));
console.log("Built " + manifest.length + " previews -> " + OUT + (skipped ? " (excluded " + skipped + ": " + [...EXCLUDE].join(", ") + ")" : ""));
console.log("Verticals: " + JSON.stringify(breakdown));
console.log("Addresses present: " + manifest.filter(m => m.address).length + " · ratings shown: " + manifest.filter(m => m.rating !== null && m.review_count !== null).length);
