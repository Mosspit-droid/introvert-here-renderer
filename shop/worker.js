import { US_PRODUCTS, US_VARIANTS, US_PRICES } from "./us.js";
import { CA_PRODUCTS, CA_VARIANTS, CA_PRICES } from "./ca.js";
import { AU_PRODUCTS, AU_VARIANTS, AU_PRICES } from "./au.js";
// Introvert Here shop (Cloudflare Worker "introvert-here-shop").
//
// Pages: country picker (/), UK shop (/uk), product pages (/uk/p/<slug>, one per garment), basket (/uk/basket),
//        thank-you (/uk/thanks), legal pages, "elsewhere" (sends non-UK visitors to Etsy).
// API:   POST /api/checkout       -> builds a Stripe Checkout Session from the basket (prices from the catalogue, never the browser)
//        POST /api/stripe-webhook -> verified Stripe event; on payment, places the order with Printify (left on hold
//                                    for Barry to approve while AUTO_SEND is off) and records it for the approvals app.
//
// Data:  KV (binding PENDING, shared with the approvals app)
//          shop:catalog          catalogue, kept current by the approvals app (shopCatalogRun in approvals-app/worker.js)
//          shop:orders           list of shop orders (newest first), read by the approvals app
//          shop:order:<session>  one record per paid checkout (also the "already handled" marker)
//        Keys come from KV namespace SECRETS (stripe_secret_key, printify_token), saved by Barry through the
//        approvals app. STRIPE_WEBHOOK_SECRET is a worker secret.

import { stealthPage } from "./stealth.js";   // the Escape Room's stealth game lives in its own file

const PRINTIFY_SHOP = "27154106";
const SHOP_NAME = "Introvert Here";
const COLLECTIONS = {
  IH: { name: "INTROVERT HERE…", line: "Every design opens with “Introvert here…” and finishes with what someone of few words would say if they bothered. A pre-emptive strike, printed once, so it never has to be said out loud." },
  SH: { name: "SHHH.", line: "Gentle words for people who can’t always find their voice, and a quiet reminder to everyone else that struggling to say something isn’t the same as having nothing to say." },
  PC: { name: "PER CONTRACT", line: "For the team-building days, the mandatory fun and the after-work drinks you can’t get out of. Clothing for people who are contractually obliged to socialise, and not one bit more. Attendance compulsory. Enthusiasm not included." },
  OS: { name: "OFF THE SHELF", line: "For people who’d rather be somewhere else entirely: between the pages, anywhere but here. Escapism, worn proudly." },
  // Wording from Core's PRODUCT_RULES (COLLECTION_INTRO). Newspaper-paper banner, red brick page background (Barry, 20 Nov).
  // Wording from Core's COLLECTION_INTRO. Blue painted slats (Barry's picture, 20 Nov) for the banner and page background.
  IP: { name: "IN PERSON.", line: "Your name, printed, so you only have to say it once. Introductions, handled." },
  EX: { name: "EXCLUSIVE.", line: "Jokes about whatever everyone’s talking about this week, from someone who’d rather not join in. Hot off the press. Comment declined." },
};
// Mockups put on range backgrounds by the GitHub job "Shop mockups" live on the repo's shop-mockups branch.
const MOCKUP_STORE = "https://raw.githubusercontent.com/Mosspit-droid/introvert-here-renderer/shop-mockups/m/";
// One short line per range for the front page's "Find your range" cards, cut down from Barry's own range wording.
const RANGE_SHORT = { IH: "The original. What someone of few words would say, if they bothered.", SH: "Gentle words for people who can’t always find their voice.",
  PC: "Contractually obliged to socialise, and not one bit more.", OS: "For people who’d rather be between the pages.",
  IP: "Your name, printed, so you only have to say it once.", EX: "Hot off the press. Comment declined." };
const ETSY_SHOP = "https://www.etsy.com/shop/IntrovertHereShop";

let catalogCache = null, catalogAt = 0;
async function catalog(env) {
  if (!catalogCache || Date.now() - catalogAt > (isPreview(env) ? 15000 : 300000)) {
    catalogCache = (await env.PENDING.get("shop:catalog-next", "json")) || { designs: [] };   // the app's catalogue; the real shop switched to it at launch (27 Nov)
    for (const d of catalogCache.designs || []) d.title = withApostrophes(d.title, d.text);
    try { const r = await env.PENDING.get("shop:reviews", "json"); if (r && typeof r === "object") Object.assign(REVIEWS, r); } catch (_) {}   // kept up to date by the app, once it does
    catalogAt = Date.now();
  }
  return catalogCache;
}
// Etsy won't take punctuation in titles, so Core's titles have none ("Ill Be Busy"). On the site (Barry, 22 Nov) a
// title word gets its apostrophe back only if the gag itself has that word with one ("I'LL" -> "I'll"), so it never
// guesses. Web addresses don't change: they come from the slug, not the title.
function withApostrophes(title, text) {
  const words = {}; for (const w of String(text || "").match(/[A-Za-z]+['’][A-Za-z]+/g) || []) words[w.replace(/['’]/g, "").toLowerCase()] = w.replace(/’/g, "'");
  return String(title || "").replace(/[A-Za-z]+/g, (w) => { const m = words[w.toLowerCase()]; if (!m) return w; const at = m.indexOf("'"); return w.slice(0, at) + "’" + w.slice(at); });
}
const money = (p) => "£" + (p / 100).toFixed(2);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", ...extra } });
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
const cookie = (req, name) => ((req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)")) || [])[1];

// The preview copy (worker "introvert-here-shop-preview", wrangler.preview.toml, PREVIEW = "yes") is for Barry to look at
// changes before they reach the real shop: it reads its own catalogue (KV shop:catalog-preview), tries shop:preview:<file>
// before the real picture files, is hidden from search engines and can't take orders.
const isPreview = (env) => env.PREVIEW === "yes";
let PV = false;   // set per request: true on the preview copy
let STAMP = "";   // set per request on the preview copy (wrangler --var BUILD:"...")
let CUR = { path: "/", search: "" };   // the page being served, for canonical links and structured data (set per request)
const SITE = "https://introverthere.com";
const BOT_RE = /bot|crawl|spider|slurp|google|bing|yandex|baidu|applebot|petalsearch|ahrefs|semrush|mj12|dotbot|bytespider|gptbot|claude|perplexity|meta-external|amazon|scrapy|httpclient|okhttp|axios|node-fetch|bingpreview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|preview|headless|lighthouse|pingdom|uptime|curl|wget|python|go-http|java\//i;
// Big data-centre networks (Google, Microsoft, Amazon, Cloudflare Workers, DigitalOcean, OVH, Hetzner, Linode, Oracle,
// Alibaba, Tencent): visits from these are crawlers and scanners, not people (Barry, 30 Nov: US crawler counted as visitors).
const BLOCK_ASN = new Set([208137, 218785, 45090]);   // NL scraper (590 views in an hour, 4 Dec), PL contact-page spam, Tencent Cloud
const DC_ASN = new Set([15169, 396982, 19527, 36040, 8075, 8068, 16509, 14618, 13335, 14061, 16276, 24940, 63949, 31898, 45102, 132203, 20473, 9009, 51167, 208137]);   // 208137: a Dutch hosting network that scraped 590 pages in an hour, 4 Dec
// Website visitors (Barry via the app thread, 30 Nov): one data point per HTML page view in Workers Analytics Engine
// (no cookies, nothing stored about the person). blobs: path, country, referrer host, device, bot, status, network (ASN).
function countView(request, env, res, path) {
  try {
    if (!env.VIEWS || request.method !== "GET" || /^\/google[0-9a-f]+\.html$/.test(path) || !/^text\/html/.test(res.headers.get("Content-Type") || "")) return;
    const ua = request.headers.get("User-Agent") || "", cf = request.cf || {};
    let ref = ""; try { const r = new URL(request.headers.get("Referer") || ""); ref = r.host === new URL(request.url).host ? "" : r.host; } catch (_) {}
    const bot = BOT_RE.test(ua) || !ua || !!cf.verifiedBotCategory || DC_ASN.has(cf.asn) || !!(cf.botManagement && (cf.botManagement.verifiedBot || (cf.botManagement.score || 99) < 30));
    env.VIEWS.writeDataPoint({ blobs: [path, cf.country || "", ref, /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop", bot ? "1" : "0", String(res.status), String(cf.asn || "")], doubles: [1], indexes: [path.slice(0, 96)] });
  } catch (_) {}
}
export default {
  async fetch(request, env, ctx) {
    // Blocked networks (Barry, 4 Dec: "Block those bots on the website too"): data centres that scrape or spam. They get a
    // bare "not available" and nothing else: no page, no contact form, not counted as visitors. Search and social crawlers
    // come from other networks and aren't affected.
    if (BLOCK_ASN.has((request.cf || {}).asn)) return new Response("Not available.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    PV = isPreview(env); STAMP = isPreview(env) ? env.BUILD || "" : ""; GSC_TOKEN = env.GSC_TOKEN || "";
    { const u = new URL(request.url); CUR = { path: u.pathname.replace(/\/+$/, "") || "/", search: u.search }; }
    const res = await route(request, env, ctx);
    countView(request, env, res, CUR.path);
    if (!isPreview(env)) return res;
    const h = new Headers(res.headers); h.set("X-Robots-Tag", "noindex, nofollow"); if (!/^image\//.test(h.get("Content-Type") || "") || !/\?v=/.test(request.url)) h.set("Cache-Control", "no-store");
    return new Response(res.body, { status: res.status, headers: h });
  },
  // Preview copy only (it alone has a schedule): copies pictures this build sandbox can't reach (Printify's image host)
  // into KV. Reads KV "mirror:list" ([{k, u}]) and saves each missing one under its key k.
  async scheduled(event, env, ctx) {
    if (!isPreview(env)) return;
    const list = (await env.PENDING.get("mirror:list", "json")) || [];
    for (const it of list.slice(0, 20)) {
      if (!/^mirror:[\w.-]+$/.test(it.k || "") || (await env.PENDING.get(it.k + ":ok"))) continue;
      const r = await fetch(it.u); if (!r.ok) { await env.PENDING.put(it.k + ":ok", "failed " + r.status, { expirationTtl: 600 }); continue; }
      await env.PENDING.put(it.k, await r.arrayBuffer()); await env.PENDING.put(it.k + ":ok", "1");
    }
  },
};
async function route(request, env, ctx) {
  {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    try {
      const reg = Object.values(REGIONS).find((r) => path === r.pre || path.startsWith(r.pre + "/"));
      if (reg) {   // the US and Canadian shops: same pages, their own catalogue and prices
        const sr = await shopRoute(request, env, url, "/uk" + path.slice(3), reg); if (sr) return sr;
        return Response.redirect(url.origin + "/uk" + path.slice(3) + url.search, 302);   // the Escape Room etc. are shared
      }
      if (path === "/api/vote" && request.method === "POST") return await castVote(request, env);
      if (path === "/api/reward" && request.method === "POST") return await rewardApi(request, env);   // the Hoodini hunt
      if (path === "/api/doris-code" && request.method === "POST") return await dorisCodeApi(request, env);   // works on the preview too
      if (path === "/api/doris-checkout" && request.method === "POST") return await dorisCheckout(env, url);
      if (path === "/api/silent-code" && request.method === "POST") return await snCodeApi(request, env);
      if (path === "/api/silent-checkout" && request.method === "POST") return await snCheckout(env, url);
      if (path === "/api/digital-checkout" && request.method === "POST") return isPreview(env) ? json({ error: "This is the preview copy, so payments are switched off. The download page can be tried at /dl/preview-test." }, 403) : await digitalCheckout(env, url);
      { const dm = /^\/dl\/([a-z0-9-]+)(?:\/(\d+))?$/.exec(path); if (dm) return dm[2] ? await dlFile(env, url, dm[1], +dm[2]) : await dlPage(env, url, dm[1]); }   // explains itself on the preview   // works on the preview too (its own tally)
      if (isPreview(env) && path.startsWith("/api/")) return json({ error: "This is the preview copy of the shop, so checkout is switched off." }, 403);
      if (isPreview(env) && path === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain" } });
      if (path === "/googlee0d250689a3c62d0.html") return new Response("google-site-verification: googlee0d250689a3c62d0.html", { headers: { "Content-Type": "text/html; charset=utf-8" } });   // Google Search Console ownership file (Barry, 30 Nov): keep permanently
      if (path === "/robots.txt") return new Response(`User-agent: *\nDisallow: /api/\nDisallow: /dl/\nDisallow: /uk/basket\nDisallow: /uk/thanks\n\nSitemap: ${SITE}/sitemap.xml\n`, { headers: { "Content-Type": "text/plain" } });
      if (path === "/sitemap.xml") return new Response(sitemap(await catalog(env)), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
      if (path === "/manifest.webmanifest") return new Response(JSON.stringify(MANIFEST), { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=86400" } });
      if (path === "/sw.js") return new Response(SW_JS, { headers: { "Content-Type": "text/javascript", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" } });
      if (path === "/api/stripe-webhook" && request.method === "POST") return await stripeWebhook(request, env, ctx);
      if (path === "/api/checkout" && request.method === "POST") return await checkout(request, env, url);
      if (path === "/country") {
        const c = url.searchParams.get("c");
        const dest = c === "GB" ? "/uk" : c === "US" ? "/us" : c === "CA" ? "/ca" : c === "AU" ? "/au" : c === "NZ" ? "/nz" : c === "XX" ? ETSY_SHOP : "/elsewhere?c=" + encodeURIComponent(c || "");
        return new Response(null, { status: 302, headers: { Location: dest, "Set-Cookie": `ih_country=${encodeURIComponent(c || "")}; Path=/; Max-Age=31536000; SameSite=Lax; Secure` } });
      }
      if (path === "/") {
        const chosen = cookie(request, "ih_country");
        if (chosen === "GB" && !url.searchParams.has("change")) return Response.redirect(url.origin + "/uk", 302);
        const reg0 = { US: "/us", CA: "/ca", AU: "/au", NZ: "/nz" }[chosen];
        if (reg0 && !url.searchParams.has("change")) return Response.redirect(url.origin + reg0, 302);
        return html(countryPage((request.cf && request.cf.country) || "GB"));
      }
      if (path === "/elsewhere") return html(elsewherePage(url.searchParams.get("c")));
      { const sr = await shopRoute(request, env, url, path, null); if (sr) return sr; }
      if (path === HUB.path) return html(hubPage());
      if (path === HUB.path + "/gate") return html(gatePage());
      if (path === HUB.path + "/look-busy") return html(lookBusyPage());
      if (path === HUB.path + "/excuses") return html(excusesPage());
      if (path === HUB.path + "/newsletter") return html(newsletterPage());
      if (path === HUB.path + "/spot") return html(spotPage());
      if (path === HUB.path + "/stealth") return Response.redirect(url.origin + HUB.path + "/hoodini" + url.search, 301);   // the old address (Barry, 4 Dec: "this is not a stealth game")
      if (path === HUB.path + "/hoodini") { const r = stealthPage(page, HUB, url, { html: PRESENTS_HTML(), js: PRESENTS_JS }, isPreview(env)); return r instanceof Response ? r : html(r); }   // a page, or one of its pictures
      if (path === HUB.path + "/escape-the-party") return html(partyPage());
      if (path === HUB.path + "/paper") return html(paperPage(env));
      if (path === HUB.path + "/aunt-doris") {
        // preview only: a link with ?unlock=PREVIEW-DORIS opens the whole game straight away, for testers
        const u = isPreview(env) && url.searchParams.get("unlock");
        if (u && (await dorisUnlocked(env, u))) {
          const r = html(dorisPage(await catalog(env), false, true));
          const h = new Headers(r.headers); h.append("Set-Cookie", dorisCookie(dorisNorm(u), request.url.startsWith("https:")));
          return new Response(r.body, { status: r.status, headers: h });
        }
        return html(dorisPage(await catalog(env), false, await dorisUnlocked(env, cookie(request, "ih_doris"))));
      }
      if (path === HUB.path + "/silent-night") {   // live since 2 Dec (Barry)
        const u = url.searchParams.get("unlock");   // preview: ?unlock=PREVIEW-SILENT opens the whole game, for testers
        if (u && (await snUnlocked(env, u))) {
          const r = html(silentPage(await catalog(env), true));
          const h = new Headers(r.headers); h.append("Set-Cookie", snCookie(dorisNorm(u), request.url.startsWith("https:")));
          return new Response(r.body, { status: r.status, headers: h });
        }
        return html(silentPage(await catalog(env), await snUnlocked(env, cookie(request, "ih_silent"))));
      }
      if (path === HUB.path + "/silent-night/unlocked") return await snThanks(env, url);
      if (path === HUB.path + "/silent-night/paper" && isPreview(env)) return html(silentPage(null, "paper"));   // preview only: the screen-free gamebook (saved as a PDF)
      if (path === HUB.path + "/aunt-doris/unlocked") return await dorisThanks(env, url);
      if (path === HUB.path + "/aunt-doris/print" && isPreview(env)) return html(dorisPage(null, true));   // preview only: it's the paid booklet
      if (path === HUB.path + "/aunt-doris/paper" && isPreview(env)) return html(dorisPage(null, "paper"));   // preview only: the screen-free Etsy edition
      if (path === HUB.path + "/aunt-doris/check" || path === "/doris") return html(dorisCheckPage());
      if (path === HUB.path + "/vote") return html(votePage(await upcoming(env)));
      if (path === "/uk/comfort-zone") return Response.redirect(url.origin + HUB.path, 302);   // its first name
      if (path === "/terms" || path === "/returns" || path === "/privacy" || path === "/contact") return html(legalPage(path.slice(1)));
      if (path === "/catalog.json") return json(await catalog(env));
      if (path === "/google-products.xml") return new Response(googleFeed(await catalog(env), url.origin), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
      if (["/logo.png", "/icon.png", "/hero.jpg", "/logo-stacked.jpg", "/concrete.jpg", "/hero-SH.jpg", "/hero-PC.jpg", "/hero-OS.jpg", "/bg-SH.jpg", "/bg-PC.jpg", "/bg-OS.jpg", "/hero-EX.jpg", "/bg-EX.jpg", "/hero-IP.jpg", "/bg-IP.jpg", "/logo-wide.png", "/logo-xmas.png", "/logo-ER-wide.png", "/bg-IP2.jpg", "/bg-SH2.jpg"].includes(path) || /^\/logo-[A-Z]{2}\.png$/.test(path)) {
        const buf = (isPreview(env) && (await env.PENDING.get("shop:preview:" + path.slice(1), "arrayBuffer"))) || (await env.PENDING.get("shop:" + path.slice(1), "arrayBuffer"));
        return buf ? new Response(buf, { headers: { "Content-Type": path.endsWith(".png") ? "image/png" : "image/jpeg", "Cache-Control": "public, max-age=86400" } }) : new Response("", { status: 404 });
      }
      // A garment's own Canva mockup pages (every colour): /p/<product code>/<page number>[t].jpg; "t" is the small version.
      // Kept in R2 (bucket introvert-here-shop-photos, binding PHOTOS) under the same path.
      const pp = /^\/p\/([A-Z]{2}-\d{5}-[A-Z-]+)\/(b?\d{2}t?)\.jpg$/.exec(path);   // b = the same photo with the gag text left off (In Person name preview)
      if (pp) {
        const obj = env.PHOTOS ? await env.PHOTOS.get("p/" + pp[1] + "/" + pp[2] + ".jpg") : null;
        return obj ? new Response(obj.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", ETag: obj.httpEtag } }) : new Response("", { status: 404 });
      }
      const vp = /^\/v\/([A-Z]{2}-\d{5}-[A-Z-]+)\.(mp4|jpg)$/.exec(path);   // product videos and their posters, copied from Etsy by the app
      if (vp && env.PHOTOS) {
        const key = "v/" + vp[1] + "." + vp[2], type = vp[2] === "mp4" ? "video/mp4" : "image/jpeg";
        const rg = /bytes=(\d+)-(\d*)/.exec(request.headers.get("Range") || "");
        if (rg && vp[2] === "mp4") {
          const head = await env.PHOTOS.head(key); if (!head) return new Response("", { status: 404 });
          const start = +rg[1], end = rg[2] ? Math.min(+rg[2], head.size - 1) : head.size - 1;
          const obj = await env.PHOTOS.get(key, { range: { offset: start, length: end - start + 1 } });
          return new Response(obj.body, { status: 206, headers: { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${head.size}`, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=31536000, immutable" } });
        }
        const obj = await env.PHOTOS.get(key);
        return obj ? new Response(obj.body, { headers: { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=31536000, immutable", ETag: obj.httpEtag } }) : new Response("", { status: 404 });
      }
      const sp = /^\/s\/([a-z0-9-]+)\.(jpg|png)$/.exec(path);   // site pictures (door scenes, the mascot...), from R2 site/
      if (sp) {
        const obj = env.PHOTOS ? await env.PHOTOS.get("site/" + sp[1] + "." + sp[2]) : null;
        return obj ? new Response(obj.body, { headers: { "Content-Type": sp[2] === "png" ? "image/png" : "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", ETag: obj.httpEtag } }) : new Response("", { status: 404 });
      }
      const mk = /^\/m\/([0-9a-f]{16})\.jpg$/.exec(path); // Printify mockups on range backgrounds (shop/mockups/)
      if (mk) {
        let buf = (isPreview(env) && (await env.PENDING.get("shop:preview:m-" + mk[1] + ".jpg", "arrayBuffer"))) || (await env.PENDING.get("shop:m-" + mk[1] + ".jpg", "arrayBuffer"));
        if (!buf) { const r = await fetch(MOCKUP_STORE + mk[1] + ".jpg", { cf: { cacheTtl: 86400, cacheEverything: true } }); if (r.ok) buf = await r.arrayBuffer(); }
        return buf ? new Response(buf, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=604800" } }) : new Response("", { status: 404 });
      }
      return html(page("Not found", mascotMsg("peek", "Nothing here.", "Or there is, and it’s hiding. Either way, it’s not coming out.", "/uk", "Go to the front page"), { noindex: true }), 404);
    } catch (e) {
      console.error(e);
      return html(page("Something went wrong", `<p>Sorry, something went wrong on our side. Please try again in a minute.</p>`), 500);
    }
  }
}

// The shop's own pages, for the UK (/uk/...) and the US (/us/..., us = true). The US version is the same page made from
// the US catalogue, then re-pointed at /us with dollar prices and US delivery wording (usify). A visitor who chose the
// US is sent from the UK pages to the US ones.
async function shopRoute(request, env, url, path, R) {
  const shopPaths = path === "/uk" || path === "/uk/gifts" || path === "/uk/shop" || path.startsWith("/uk/p/") || path === "/uk/basket" || path === "/uk/thanks" || path === "/uk/distractions" || path.startsWith("/uk/d/");
  if (!shopPaths) return null;
  // Which country: the visitor's choice, or else where Cloudflare says they are. Anyone outside the five shops
  // (Barry, 28 Nov: "Everywhere else") is sent to Etsy: to the same garment's listing where there is one.
  const cc = cookie(request, "ih_country") || (request.cf && request.cf.country) || "GB";
  const chose = { US: REGIONS.us, CA: REGIONS.ca, AU: REGIONS.au, NZ: REGIONS.nz }[cc];
  // Search engines see the page they asked for, never another country's (Barry, 3 Dec): Google crawls from the US, and
  // being sent on to /us meant the UK shop was never indexed, and UK garments the US doesn't sell came out as "not found".
  const isBot = BOT_RE.test(request.headers.get("user-agent") || "");
  if (!R && !isBot && !url.searchParams.has("uk")) {
    if (chose) return Response.redirect(url.origin + chose.pre + path.slice(3) + url.search, 302);
    if (cc !== "GB") {
      let to = ETSY_SHOP;
      if (path.startsWith("/uk/d/")) { const k = dById(path.slice(6)) || (DIGITAL[path.slice(6)] && path.slice(6)); if (k) to = DIGITAL[k].etsy; }
      if (path.startsWith("/uk/p/")) { const c = await catalog(env); for (const d of c.designs) for (const t of Object.keys(d.garments)) if (productSlug(d, t) === path.slice(6) && d.garments[t].etsyUrl) to = d.garments[t].etsyUrl; }
      return Response.redirect(to, 302);
    }
  }
  const cat = async () => (R ? regionCatalog(await catalog(env), R) : await catalog(env));
  const out = (body, status) => html(R ? regionify(body, R) : body, status);
      if (path === "/uk") {   // old shop links (/uk?c=PC) still work
        if (url.searchParams.has("c") || url.searchParams.has("t")) return Response.redirect(url.origin + (R ? R.pre : "/uk") + "/shop" + url.search, 302);
        return out(frontPage(await cat()));
      }
      if (path === "/uk/gifts") return out(giftsPage(await cat()));
      if (path === "/uk/shop" && url.searchParams.get("c") === "ID") return out(distractionsPage(R, await cat()));
      if (path === "/uk/shop") return out(shopPage(await cat(), url.searchParams.get("c"), url.searchParams.get("t"), url.searchParams.get("n"), R));
      if (path.startsWith("/uk/p/")) {
        const c = await cat(), want = path.slice(6);
        for (const d of c.designs) for (const t of Object.keys(d.garments)) if (productSlug(d, t) === want) return out(productPage(d, t, c));
        // Old addresses were one page per gag: send them to that gag's first garment.
        const old = c.designs.find((x) => x.slug === want);
        if (old) return Response.redirect(url.origin + (R ? R.pre : "/uk") + "/p/" + productSlug(old, c.garmentOrder.find((t) => old.garments[t])), 302);
        // A garment this country's shop doesn't sell (e.g. a UK hoodie in the US): the same design in a garment it does (Barry, 3 Dec)
        const gid = (want.match(/-([a-z]{2}-\d{5})$/) || [])[1], same = gid && c.designs.find((x) => x.id.toLowerCase() === gid);
        if (same) { const askT = Object.keys(TYPE_SLUG).find((t) => want.includes("-" + TYPE_SLUG[t] + "-")), near = { HOODIE: ["SWEATSHIRT", "LONG-SLEEVE"], SWEATSHIRT: ["HOODIE", "LONG-SLEEVE"], "LONG-SLEEVE": ["T-SHIRT", "SWEATSHIRT"], "T-SHIRT": ["LONG-SLEEVE"] }[askT] || [];
          const ty = [...near, ...c.garmentOrder].find((t) => same.garments[t]); if (ty) return Response.redirect(url.origin + (R ? R.pre : "/uk") + "/p/" + productSlug(same, ty), 302); }
        return out(page("Not found", mascotMsg("peek", "That isn’t here.", "It might have sold out, or it’s hiding. Either way, it’s not coming out.", "/uk/shop", "Back to the shop"), { noindex: true }), 404);
      }
      if (path === "/uk/basket") return out(basketPage());
      if (path === "/uk/thanks") return out(thanksPage());
      if (path === "/uk/distractions") return Response.redirect(url.origin + (R ? R.pre : "/uk") + "/shop?c=ID", 301);
      if (path.startsWith("/uk/d/")) { const w = path.slice(6), id = dById(w); if (id) return out(digitalPage(id, R)); if (DIGITAL[w]) return Response.redirect(url.origin + (R ? R.pre : "/uk") + "/d/" + DIGITAL[w].slug, 301); return Response.redirect(url.origin + (R ? R.pre : "/uk") + "/shop?c=ID", 302); }
  return null;
}

// ---------------- other countries: the US (28 Nov 2026) and Canada ----------------
// Same designs and photos as the UK, each country with its own printers and prices (us.js, ca.js). Tees, sweatshirts
// and hoodies are ordered from that country's own Printify products; long sleeves from the existing Choice products.
// In Person (Barry, 28 Nov) has no ready-made product: the app makes each print and orders it through Printify Choice,
// which picks a printer near the buyer; 3 extra, like the UK's £3. Sizes S to 3XL, prices in cents of local money.
// A country's pages are the UK pages made from its catalogue, then re-pointed at its address with its money and
// delivery wording (regionify).
const R_SIZES = ["S", "M", "L", "XL", "2XL", "3XL"];
const REGIONS = {
  us: { key: "us", pre: "/us", c: "US", cur: "usd", sym: "$", money: "US dollars", ship: "Free US delivery", days: "5–12", min: "5", max: "12", xmas: "2026-12-09", shop: "IH-US", locale: "en", minSpend: "$32",
    product: (d, t) => (US_PRODUCTS[d.id] || {})[t], variants: (d, t) => US_VARIANTS[t], price: (d, t) => US_PRICES[t] },
  ca: { key: "ca", pre: "/ca", c: "CA", cur: "cad", sym: "$", money: "Canadian dollars", ship: "Free delivery in Canada", days: "6–14", min: "6", max: "14", xmas: "2026-12-03", shop: "IH-CA", locale: "en", minSpend: "$45",
    product: (d, t) => (CA_PRODUCTS[d.id] || {})[t], variants: (d, t) => CA_VARIANTS[t + "@" + caProvider(d, t)],
    price: (d, t) => (d.coll === "EX" && t === "T-SHIRT" ? CA_PRICES["EX-T-SHIRT"] : CA_PRICES[t]) },
  // Australia: The Print Bar for everything it makes; any colour and size it doesn't make goes through the existing
  // Choice product (fallback). Dark Heather tees are printed in Charcoal there (Barry, 28 Nov: "near enough").
  au: { key: "au", pre: "/au", c: "AU", cur: "aud", sym: "$", money: "Australian dollars", ship: "Free delivery in Australia", days: "7–15", min: "7", max: "15", xmas: "2026-12-07", shop: "IH-AU", locale: "en", minSpend: "$50",
    product: (d, t) => (AU_PRODUCTS[d.id] || {})[t], variants: (d, t) => AU_VARIANTS[t], price: (d, t) => AU_PRICES[t], fallback: true,
    swap: { "T-SHIRT": { "Dark Heather": ["Charcoal", "#36454f"] } } },
  // New Zealand (Barry, 28 Nov): everything through the existing Choice products (cheaper to post to NZ than from
  // Australia, and every colour); no NZ products of its own.
  nz: { key: "nz", pre: "/nz", c: "NZ", cur: "nzd", sym: "$", money: "New Zealand dollars", ship: "Free delivery in New Zealand", days: "10–20", min: "10", max: "20", xmas: "2026-12-04", shop: "IH-NZ", locale: "en", minSpend: "$55",
    product: () => null, variants: () => null, fallback: true,
    price: (d, t) => ({ "T-SHIRT": [5499, 5999, 6399], "LONG-SLEEVE": [5999, 6499, 6899], SWEATSHIRT: [7999, 8799, 9199], HOODIE: [10999, 11799, 12199] })[t] },
};
const regionCache = {};
// ---------------- Accessories (Barry, 4 Dec): products that aren't in the app's clothing catalogue ----------------
// The Introvert Here logo AirPods case: US shop only (Barry, 4 Dec), $29.99 (Barry, 4 Dec), printed and shipped from the US
// by Printify (WOYC). Barry's own mockups (shop/mockups/airpods/barry-*.png on main, R2 site/ap-N.jpg). Shown only on the
// preview until AP_LIVE is set (when Barry puts the Etsy listing 4632517131 live).
const AP_LIVE = true;   // Etsy listing live (Barry, 4 Dec)
const ACCESSORIES = [{
  id: "IH-AP001", coll: "IH", collection: "INTROVERT HERE...", title: "Introvert Here Logo", slug: "introvert-here-logo-ih-ap001", text: "INTROVERT HERE...", regions: ["us"], accessory: true,
  garments: { "AIRPODS-CASE": { label: "AirPods case", code: "IH-AP001-AIRPODS-CASE", printifyId: "6b132c490e82fd3d0d0c4fc9", etsyId: "4632517131", etsyUrl: "https://www.etsy.com/listing/4632517131", siteOnly: false, personal: null, sizeLabel: "Your AirPods",
    variants: [[108258, "AirPods Gen 1"], [108259, "AirPods Gen 2"], [108260, "AirPods Gen 3"], [120657, "AirPods Gen 4"], [108256, "AirPods Pro Gen 1"], [108257, "AirPods Pro Gen 2"], [460164, "AirPods Pro Gen 3"]]
      .map(([id, size]) => ({ id, size, colour: "Glossy white", hex: "#f4f4f2", price: 2999 })),
    images: [1, 2, 3, 4, 5].map((n, i) => ({ url: `/s/ap-${n}.jpg?v=2`, thumb: `/s/ap-${n}t.jpg?v=2`, alt: ["Front", "Open, with AirPods inside", "In hand", "With the clip", "Back"][i], colour: "Glossy white" })),
    mockups: [], tile: "/s/ap-1t.jpg?v=2", mainColour: "Glossy white", sizeGuide: "", priceFrom: 2999,
    features: "• Glossy white hard case with a metal clip\n• The Introvert Here logo on the front and back\n• Fits AirPods Gen 1, 2, 3 and 4, and AirPods Pro Gen 1, 2 and 3 (choose yours)\n• Wireless and cable charging work with the case on\n• Made to order: please allow up to 10 days for it to be made before it ships" } },
}];
function regionCatalog(cat, R) {
  const c = regionCache[R.key];
  if (c && c.from === cat) return c.cat;
  const designs = [];
  for (const d of cat.designs || []) {
    const garments = {};
    for (const [t, g] of Object.entries(d.garments)) {
      const pr = R.price(d, t); if (!pr) continue;
      const own = !g.personal && (t !== "LONG-SLEEVE" || R.fallback), extra = g.personal ? 300 : 0;
      let pid = own ? R.product(d, t) : g.printifyId;
      if (own && !pid && !R.fallback) continue;
      const vmap = own ? R.variants(d, t) || {} : null, sw = (R.swap || {})[t] || {}, seen = new Set();
      let images = g.images, mockups = g.mockups;
      const variants = g.variants.filter((v) => R_SIZES.includes(v.size)).map((v) => {
        const [colour, hex] = sw[v.colour] || [v.colour, v.hex];
        if (seen.has(colour + "/" + v.size)) return null; seen.add(colour + "/" + v.size);
        const price = (v.size === "2XL" ? pr[1] : v.size === "3XL" ? pr[2] : pr[0]) + extra;
        const id = own && pid ? vmap[colour + "/" + v.size] : null;
        if (id) return { ...v, colour, hex, id, price, net: undefined };
        if (own && !R.fallback) return null;
        return { ...v, id: v.id, pid: g.printifyId, price, net: undefined };   // the existing Choice product
      }).filter(Boolean);
      for (const [from, [to]] of Object.entries(sw)) if (g.variants.some((v) => v.colour === from) && !g.variants.some((v) => v.colour === to)) {
        images = images.map((i) => (i.colour === from ? { ...i, colour: to } : i)); mockups = (mockups || []).map((m) => (m.colour === from ? { ...m, colour: to } : m));
      }
      if (!variants.length) continue;
      if (!pid) pid = g.printifyId;
      garments[t] = { ...g, printifyId: pid, variants, images, mockups, mainColour: (sw[g.mainColour] || [g.mainColour])[0], priceFrom: Math.min(...variants.map((v) => v.price)) };
    }
    if (Object.keys(garments).length) designs.push({ ...d, garments });
  }
  const acc = ACCESSORIES.filter((a) => a.regions.includes(R.key) && (AP_LIVE || PV));
  designs.push(...acc);
  const order = [...(cat.garmentOrder || []), ...new Set(acc.flatMap((a) => Object.keys(a.garments)).filter((t) => !(cat.garmentOrder || []).includes(t)))];
  regionCache[R.key] = { from: cat, cat: { ...cat, designs, garmentOrder: order } };
  return regionCache[R.key].cat;
}
function regionify(h, R) {
  const today = new Date().toISOString().slice(0, 10);
  const xn = today > R.xmas ? `<div class="xn"><b>Too late for Christmas.</b> Perfect for avoiding New Year.</div>` : null;
  return h
    .replace(/(["'(=])\/uk(?=["'?#)/])(?!\/escape-room)/g, "$1" + R.pre)
    .replace(/£25\b/g, () => R.minSpend)   // the reward codes' minimum spend in that country's money
    .replace(/£/g, () => R.sym)
    .replace(/ih_basket/g, "ih_basket_" + R.key)
    .replace(/'\/api\/checkout'/g, "'/api/checkout?r=" + R.key + "'")
    .replace(/Free UK delivery/g, R.ship).replace(/free UK delivery/g, R.ship.charAt(0).toLowerCase() + R.ship.slice(1))
    .replace(/4–10 working days/g, R.days + " working days")
    .replace(/(<p class="note">[^<]*?working days)/g, "$1 · Prices in " + R.money)   // plain $ on the page, so say which dollars once
    .replace(/<div class="xn">[^]*?<\/div>/g, (m) => xn || m.replace(/Order by <b>[^<]*<\/b>/, `Order by <b>${xmasDay(R.xmas)}</b>`).replace(/ Long sleeves by <b>[^<]*<\/b> \(they’re printed abroad\)\./, "").replace(/ Long sleeves are now too late\./, ""));
}
const caProvider = (d, t) => (t === "T-SHIRT" && d.coll !== "EX" ? 27 : 41);   // Print Geek tees; Duplium for the rest

// ---------------- checkout ----------------

async function getSecret(env, name) {
  return (env.SECRETS && (await env.SECRETS.get(name))) || env[name.toUpperCase()] || "";
}

async function stripe(env, method, path, form) {
  const key = await getSecret(env, "stripe_secret_key");
  if (!key) throw new Error("Stripe key not set");
  const res = await fetch("https://api.stripe.com/v1" + path, {
    method, headers: { Authorization: "Bearer " + key, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error("Stripe: " + (data.error && data.error.message || res.status));
  return data;
}

async function checkout(request, env, url) {
  const body = await request.json().catch(() => ({}));
  const items = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
  const RG = REGIONS[url.searchParams.get("r")] || null;
  const cat = RG ? regionCatalog(await catalog(env), RG) : await catalog(env);
  const form = {};
  let n = 0;
  for (const it of items) {
    const qty = Math.max(1, Math.min(10, parseInt(it.qty, 10) || 1));
    let found = null;
    for (const d of cat.designs) for (const g of Object.values(d.garments)) if (g.code === it.code) {
      const v = g.variants.find((x) => String(x.id) === String(it.variant));
      if (v) found = { d, g, v };
    }
    if (!found) continue; // item no longer sold: quietly dropped, the basket page re-checks
    const { d, g, v } = found;
    // In Person: the buyer's name is checked again here (never trust the browser) and travels with the order.
    const pname = g.personal ? personalName(it.name, g.personal.max) : "";
    if (g.personal && !pname) return json({ error: `"${d.title}" needs a name: letters only, up to ${g.personal.max}. Please add it again from its page.` }, 400);
    const p = `line_items[${n}]`;
    form[`${p}[quantity]`] = String(qty);
    form[`${p}[price_data][currency]`] = RG ? RG.cur : "gbp";
    form[`${p}[price_data][unit_amount]`] = String(v.price);
    form[`${p}[price_data][product_data][name]`] = `${d.title} – ${g.label}`;
    form[`${p}[price_data][product_data][description]`] = [v.colour, v.size].filter(Boolean).join(", ") + (pname ? ` · Name: ${pname}` : "");
    const pic = ((g.mockups || []).find((m) => m.colour === v.colour) || {}).thumb || g.tile || (g.images[0] || {}).thumb;
    if (pic) form[`${p}[price_data][product_data][images][0]`] = pic.startsWith("/") ? url.origin + pic : pic; // Stripe needs a full address
    form[`${p}[price_data][product_data][metadata][code]`] = g.code;
    if (g.personal) {   // no ready-made Printify product: the approvals app makes this buyer's print and orders it
      Object.assign(form, { [`${p}[price_data][product_data][metadata][personal]`]: "yes", [`${p}[price_data][product_data][metadata][name]`]: pname,
        [`${p}[price_data][product_data][metadata][colour]`]: v.colour || "", [`${p}[price_data][product_data][metadata][size]`]: v.size || "" });
    } else {
      form[`${p}[price_data][product_data][metadata][printify_product_id]`] = v.pid || g.printifyId;   // v.pid: a colour that country's printer lacks, sent to the Choice product
      form[`${p}[price_data][product_data][metadata][printify_variant_id]`] = String(v.id);
    }
    n++;
  }
  if (!n) return json({ error: "Your basket is empty, or those items are no longer available." }, 400);
  const R = RG || { pre: "/uk", c: "GB", cur: "gbp", ship: "Free UK delivery", min: "4", max: "10", shop: "IH-UK", locale: "en-GB" };
  Object.assign(form, {
    mode: "payment",
    success_url: `${url.origin}${R.pre}/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${url.origin}${R.pre}/basket`,
    locale: R.locale,
    "shipping_address_collection[allowed_countries][0]": R.c,
    "phone_number_collection[enabled]": "true",
    "shipping_options[0][shipping_rate_data][type]": "fixed_amount",
    "shipping_options[0][shipping_rate_data][fixed_amount][amount]": "0",
    "shipping_options[0][shipping_rate_data][fixed_amount][currency]": R.cur,
    "shipping_options[0][shipping_rate_data][display_name]": R.ship,
    "shipping_options[0][shipping_rate_data][delivery_estimate][minimum][unit]": "business_day",
    "shipping_options[0][shipping_rate_data][delivery_estimate][minimum][value]": R.min,
    "shipping_options[0][shipping_rate_data][delivery_estimate][maximum][unit]": "business_day",
    "shipping_options[0][shipping_rate_data][delivery_estimate][maximum][value]": R.max,
    "metadata[shop]": R.shop,
    "payment_intent_data[metadata][shop]": R.shop,
    allow_promotion_codes: "true",   // the one-off reward codes (rewardCode: Hoodini hunt, vote page)
  });
  if (Object.keys(form).some((k) => k.endsWith("[metadata][personal]"))) form["custom_text[submit][message]"] = "Personalised items can’t be returned for a change of mind. Faulty, damaged or misnamed items are always put right, and the rest of your order can be returned as normal.";
  if (!(await getSecret(env, "stripe_secret_key"))) return json({ error: "The shop isn't connected to Stripe yet (the Stripe key hasn't been saved in the approvals app)." }, 503);
  try {
    const session = await stripe(env, "POST", "/checkout/sessions", form);
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: "Checkout couldn't be opened. Please try again in a minute." }, 502);
  }
}

// The name rules agreed with Barry (20 Nov): capitals; letters of any alphabet, spaces, hyphens and apostrophes; no
// digits or symbols; up to max characters; at least one letter. Returns "" if what was sent doesn't fit them.
function personalName(raw, max) {
  const v = String(raw || "").toUpperCase().replace(/[’`]/g, "'").replace(/ +/g, " ").trim();
  return v && v.length <= max && /^[\p{L} '\-]+$/u.test(v) && /\p{L}/u.test(v) ? v : "";
}

// ---------------- Stripe webhook ----------------

async function verifyStripe(request, secret) {
  const sig = request.headers.get("Stripe-Signature") || "";
  const raw = await request.text();
  const parts = Object.fromEntries(sig.split(",").map((kv) => kv.split("=")).filter((x) => x.length === 2).map(([k, v]) => [k, v]));
  const v1s = sig.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
  const t = parts.t;
  if (!t || !v1s.length || !secret) return null;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  const same = (a, b) => a.length === b.length && [...a].reduce((acc, ch, i) => acc | (ch.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
  return v1s.some((v) => same(v, hex)) ? JSON.parse(raw) : null;
}

async function stripeWebhook(request, env, ctx) {
  const event = await verifyStripe(request, await getSecret(env, "stripe_webhook_secret"));
  if (!event) return new Response("bad signature", { status: 400 });
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return json({ ignored: event.type });
  const s = event.data.object;
  if (s.payment_status !== "paid") return json({ waiting: s.payment_status });
  if ((s.metadata || {}).kind === "digital") { await dlRecord(env, s); await dlOrder(env, s); return json({ download: true }); }
  if ((s.metadata || {}).product === "doris") { await dorisIssue(env, s.id, !!s.livemode); return json({ game: true }); }   // not a clothing order
  if ((s.metadata || {}).product === "silent") { await snIssue(env, s.id, !!s.livemode); return json({ game: true }); }
  const key = "shop:order:" + s.id;
  if (await env.PENDING.get(key)) return json({ duplicate: true });
  await env.PENDING.put(key, JSON.stringify({ status: "processing", at: Date.now() }));
  ctx.waitUntil(placeOrder(env, s.id).catch((e) => console.error(e)));
  return json({ received: true });
}

async function placeOrder(env, sessionId) {
  const key = "shop:order:" + sessionId;
  const record = { session: sessionId, at: Date.now(), status: "failed", livemode: false };
  try {
    const s = await stripe(env, "GET", `/checkout/sessions/${sessionId}?expand[]=line_items.data.price.product`);
    record.livemode = !!s.livemode;
    const ship = (s.collected_information && s.collected_information.shipping_details) || s.shipping_details || {};
    const addr = ship.address || {};
    const cust = s.customer_details || {};
    const name = String(ship.name || cust.name || "Customer").trim();
    const first = name.split(/\s+/)[0], last = name.split(/\s+/).slice(1).join(" ") || "-";
    const all = s.line_items.data.map((li) => { const m = li.price.product.metadata || {}; return {
      product_id: m.printify_product_id, variant_id: Number(m.printify_variant_id), quantity: li.quantity,
      code: m.code, name: li.description, amount: li.amount_total,
      personal: m.personal === "yes" ? { name: m.name, colour: m.colour, size: m.size } : null }; });
    // In Person lines have no ready-made Printify product. They are recorded for the approvals app's In Person queue
    // (print made with the buyer's name, checked by Barry, then ordered) and are not part of the Printify order below.
    const lines = all.filter((l) => !l.personal), personal = all.filter((l) => l.personal);
    Object.assign(record, { name, email: cust.email, total: s.amount_total,
      items: all.map(({ code, name, quantity, amount, personal: p }) => ({ code, name: p ? `${name} (${p.colour}, ${p.size}, name: ${p.name})` : name, quantity, amount })),
      address: [addr.line1, addr.line2, addr.city, addr.postal_code].filter(Boolean).join(", ") });
    if (personal.length) {
      record.personal = personal.map(({ code, quantity, amount, personal: p }) => ({ code, quantity, amount, name: p.name, colour: p.colour, size: p.size, status: "waiting" }));
      record.ship = { name, email: cust.email || "", phone: cust.phone || "", first_line: addr.line1 || "", second_line: addr.line2 || "", city: addr.city || "", state: addr.state || "", zip: addr.postal_code || "", country: addr.country || "GB" };
    }
    const order = {
      external_id: sessionId, label: "IH shop " + sessionId.slice(-8),
      line_items: lines.map(({ product_id, variant_id, quantity }) => ({ product_id, variant_id, quantity })),
      shipping_method: 1, send_shipping_notification: true,
      address_to: { first_name: first, last_name: last, email: cust.email || "", phone: cust.phone || "", country: addr.country || "GB",
        region: addr.state || "", address1: addr.line1 || "", address2: addr.line2 || "", city: addr.city || "", zip: addr.postal_code || "" },
    };
    if (!lines.length) {
      record.status = record.livemode ? "in-person" : "test-not-sent";
      record.note = record.livemode ? "In Person only: waiting in the In Person queue for the name check." : "Test payment: not sent to Printify.";
    } else if (!record.livemode && env.TEST_ORDERS_TO_PRINTIFY !== "yes") {
      record.status = "test-not-sent"; record.note = "Test payment: not sent to Printify.";
    } else {
      const token = await getSecret(env, "printify_token");
      const res = await fetch(`https://api.printify.com/v1/shops/${PRINTIFY_SHOP}/orders.json`, {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "User-Agent": "IntrovertHereShop/1.0" },
        body: JSON.stringify(order) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.id) throw new Error("Printify: " + JSON.stringify(out).slice(0, 300));
      record.printifyOrder = out.id;
      if (env.AUTO_SEND === "yes") {
        // Normal orders go straight to print (Barry, 21 Nov: "I don't want to spend all day authorising sales"); In Person
        // items never get here: they wait in the In Person queue for his name check. If Printify refuses, the order stays
        // on hold for him to send from the app.
        const go = await fetch(`https://api.printify.com/v1/shops/${PRINTIFY_SHOP}/orders/${out.id}/send_to_production.json`, { method: "POST", headers: { Authorization: "Bearer " + token, "User-Agent": "IntrovertHereShop/1.0" } });
        if (go.ok) record.status = "sent-to-production";
        else { record.status = "on-hold"; record.note = "Couldn't send to Printify automatically (" + go.status + "): send it from the app."; }
      } else record.status = "on-hold";
    }
  } catch (e) {
    record.error = String(e.message || e).slice(0, 500);
  }
  await env.PENDING.put(key, JSON.stringify(record));
  const list = (await env.PENDING.get("shop:orders", "json")) || [];
  list.unshift(record);
  await env.PENDING.put("shop:orders", JSON.stringify(list.slice(0, 500)));
  if (env.ALERT_URL && env.INGEST_SECRET) {
    const title = record.status === "failed" ? "Shop order NOT placed – needs you" : (record.livemode ? "New shop order" : "Test shop order");
    const body = `${record.name || ""} · ${record.total != null ? money(record.total) : ""}\n${(record.items || []).map((i) => `${i.quantity} × ${i.name}`).join("\n")}\n${record.error || record.note || "Printify order " + (record.printifyOrder || "") + " (" + record.status + ")"}${record.personal ? "\nIn Person: " + record.personal.map((p) => p.name).join(", ") + " to check" : ""}`;
    await fetch(env.ALERT_URL, { method: "POST", headers: { "Content-Type": "application/json", "X-Ingest-Secret": env.INGEST_SECRET }, body: JSON.stringify({ title, body, source: "Shop", link: "/orders" }) }).catch(() => {});
  }
}

// ---------------- pages ----------------

// Bump ASSET_V whenever an image in KV changes, so browsers fetch the new one instead of a saved copy.
const ASSET_V = "3";
// The header carries the wide logo on every page (Barry, 21 Nov); the stacked logos stay on the banners and tiles.
const LOGO = `/logo-wide.png?v=${ASSET_V}`;
const STYLE = `
  :root{--bg:#121211;--panel:rgba(22,22,20,.86);--line:#3b3a35;--text:#f2f0ea;--muted:#c4c0b6;--accent:#f2f0ea}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
/* Page backgrounds carry a light wash (Barry, 20 Nov) so each banner, cut from the same texture, stands apart from the wall behind it. Exclusive's paper banner needs none. */
body{margin:0;background:linear-gradient(rgba(255,255,255,.3),rgba(255,255,255,.3)),#121211 url(/concrete.jpg?v=${ASSET_V}) center top/1800px auto repeat;color:var(--text);font:16px/1.55 "Montserrat",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:inherit}.wrap{max-width:1100px;margin:0 auto;padding:0 16px}
header{border-bottom:1px solid var(--line);background:rgba(10,10,9,.55)}header .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:12px;padding-bottom:12px}
header img{height:56px;width:auto;display:block;border-radius:4px}
header img.wl{height:38px;border-radius:0}
/* the Christmas logo: its frame lines up exactly with the normal logo's (--fw = the frame's width) */
header{--fw:256px}header img.wl.xm{height:auto;width:calc(var(--fw)*1.0692);max-width:none;margin:calc(var(--fw)*-.02) 0 calc(var(--fw)*-.0394) calc(var(--fw)*-.0499)}
/* In the Escape Room the header logo wears its DO NOT ENTER hanger, which dangles below the header bar. */
header{position:relative;z-index:5}header img.wl.er{height:72px;margin-bottom:-34px;filter:drop-shadow(0 6px 10px rgba(0,0,0,.35))}
.door .badge{position:absolute;right:clamp(10px,1.6vw,22px);top:clamp(10px,1.6vw,22px);width:clamp(70px,9vw,124px);height:auto;filter:drop-shadow(0 6px 14px rgba(0,0,0,.6))}
.door.wide .badge{width:clamp(76px,11vw,150px)}
.door.er{--fc:#fad00c}
.strap{text-align:center;font-weight:800;text-transform:uppercase;letter-spacing:.2em;font-size:clamp(13px,1.7vw,20px);margin:clamp(22px,3.4vw,44px) 0 clamp(4px,1vw,12px);text-wrap:balance}
.basket-link{text-decoration:none;border:1px solid var(--line);border-radius:999px;padding:6px 14px;font-weight:600;white-space:nowrap}
nav.top{display:flex;align-items:center;gap:clamp(10px,2.4vw,26px);font-size:14px;font-weight:600;letter-spacing:.08em;text-transform:uppercase}
nav.top a{text-decoration:none;opacity:.78;white-space:nowrap}nav.top a:hover,nav.top a.on{opacity:1}nav.top a.on:not(.basket-link){border-bottom:2px solid currentColor;padding-bottom:2px}
nav.top .basket-link{opacity:1;letter-spacing:.02em;text-transform:none}
@media(max-width:520px){nav.top{font-size:12px;gap:10px;letter-spacing:.04em}header img{height:40px}header img.wl{height:auto;width:29vw;max-width:150px}header{--fw:min(29vw,150px)}header img.wl.er{height:auto;margin-bottom:-3.8vw}nav.top .basket-link{padding:5px 10px}}
/* Front page: two doors of equal weight, then a strip from each side */
.deer{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:12px 0}.deer span{background:#6b3e1f;color:#f6efdf;border-radius:999px;padding:6px 12px;font-weight:800;font-size:14px}
.rides{display:grid;gap:8px;margin:12px 0}.rides div{display:grid;grid-template-columns:30px 1fr;gap:2px 10px;background:#24231f;border-radius:10px;padding:10px 12px}.rides b{grid-row:span 2;color:#fad00c;font-size:20px;align-self:center}.rides span{font-weight:800}.rides i{font-style:normal;color:#fad00c;margin-left:6px}.rides small{color:var(--muted);line-height:1.35}
.abc{display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:3px;margin:10px 0;font-size:11px;text-align:center;color:var(--muted)}.abc span{background:#24231f;border-radius:4px;padding:3px 0}.abc b{display:block;color:#f2f0ea;font-size:13px}
.steam{margin:12px auto;max-width:380px;padding:22px 14px;text-align:center;border-radius:6px;background:linear-gradient(160deg,#9fb6c8,#d6e0e8 50%,#a9bccb);color:rgba(30,45,60,.75);font:800 22px/1.4 Montserrat,sans-serif;letter-spacing:.06em}
.doors{display:grid;grid-template-columns:1fr 1fr;gap:clamp(12px,2vw,22px);margin:clamp(14px,2.4vw,26px) 0 0}
.door{position:relative;display:block;overflow:hidden;border-radius:clamp(14px,1.8vw,22px);aspect-ratio:4/5;max-height:74vh;width:100%;text-decoration:none;color:#fff;background:#000;box-sizing:border-box;border:clamp(4px,.55vw,7px) solid #f2f0ea;border-bottom-width:clamp(11px,1.5vw,19px);box-shadow:0 24px 60px rgba(0,0,0,.45);isolation:isolate}
.door .fi>img.pic{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:transform 1.4s cubic-bezier(.2,.7,.2,1),opacity 1.6s ease}
.door .fi>img.pic.on{opacity:1}
.door .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.08) 0%,rgba(0,0,0,0) 30%,rgba(0,0,0,.55) 68%,rgba(0,0,0,.9) 100%)}
.door .in{position:absolute;left:0;right:0;bottom:0;padding:clamp(18px,3vw,38px);display:flex;flex-direction:column;gap:8px}
.door .kicker{font-size:12px;font-weight:700;letter-spacing:.28em;text-transform:uppercase;opacity:.82}
.door b{font-size:clamp(30px,4.6vw,60px);line-height:1;font-weight:800;letter-spacing:.01em;text-transform:uppercase;text-wrap:balance}
.door .say{font-size:clamp(15px,1.5vw,19px);line-height:1.45;max-width:30ch;opacity:.94}
.door .go{align-self:flex-start;margin-top:10px;display:inline-flex;align-items:center;gap:10px;background:#f2f0ea;color:#141412;font-weight:700;font-size:15px;padding:12px 20px;border-radius:999px;transition:gap .3s,background .3s}
.door .go i,.sh a i{font-style:normal;transition:transform .3s}
@media (hover:hover){.door:hover .go{gap:16px;background:#fff}}   /* no picture zoom: on a tablet it stuck after a tap and looked like the door shrinking (Barry, 2 Dec) */
.door.wide{aspect-ratio:21/9;max-height:46vh;margin-top:clamp(14px,2.4vw,26px)}.door.wide .fi>img.pic{object-position:50% var(--fy,30%)}
.strip{margin:clamp(40px,6vw,80px) 0 0}
.pret{border-left:3px solid #4a8fe7;padding-left:10px}.nbadge{position:absolute;z-index:2;top:calc(var(--ft) + 8px);left:calc(var(--ft) + 8px);display:flex;flex-direction:column;align-items:center;width:clamp(58px,34%,84px);overflow:hidden;border-radius:7px;background:#4a8fe7;box-shadow:0 3px 10px rgba(0,0,0,.45);transform:rotate(-6deg);font-family:Montserrat,sans-serif;line-height:1;text-align:center;pointer-events:none}
.nbadge b{display:block;padding:4px 0 0;color:#fff;font-size:clamp(11px,2.6cqw,15px);font-weight:800;text-transform:uppercase;letter-spacing:.06em}.nbadge i{display:block;padding:1px 0 3px;color:#fff;font-size:clamp(6px,1.3cqw,8px);font-style:normal;font-weight:700;text-transform:uppercase;letter-spacing:.08em}
.nbadge em{display:block;width:100%;margin-bottom:5px;padding:4px 0;background:#fff;color:#1d1d1b;font-style:normal;font-size:clamp(10px,2.4cqw,14px);font-weight:800;letter-spacing:.04em;font-family:'Comic Sans MS','Marker Felt','Segoe Print',cursive}
.tile{container-type:inline-size}
.rev{margin:8px 0 4px;font-size:15px;line-height:1.4}.rev span{color:#f6c445;letter-spacing:2px;margin-right:4px}.rev small{color:var(--muted);white-space:nowrap}
.xn{margin:14px 0 0;padding:10px 14px;border-radius:10px;background:#5b1316;border:1px solid #a7322d;color:#f6efe0;font-size:14px;line-height:1.4;text-align:center}.xn b{color:#fff}.xn a{color:#f6d06b;white-space:nowrap}
.xgift{display:flex;flex-direction:column;gap:4px;margin:clamp(28px,4vw,48px) 0 0;padding:18px 20px;border-radius:14px;background:linear-gradient(135deg,#5b1316,#2a3d24);border:1px solid #a7322d;color:#f6efe0;text-decoration:none}.xgift b{font-size:clamp(20px,3vw,26px);text-transform:uppercase;letter-spacing:.02em}.xgift span{color:#e9d9a0}.strip:last-of-type{margin-bottom:clamp(40px,6vw,80px)}
.sh{display:flex;align-items:baseline;justify-content:space-between;gap:16px;border-bottom:1px solid var(--line);padding-bottom:12px;margin-bottom:20px}
.sh h2{margin:0;font-size:clamp(18px,2.2vw,24px);font-weight:800;letter-spacing:.14em;text-transform:uppercase}
.sh a{text-decoration:none;font-weight:600;font-size:14px;white-space:nowrap;opacity:.85}.sh a:hover{opacity:1}.sh a:hover i{transform:translateX(4px);display:inline-block}
.grid.four{grid-template-columns:repeat(4,1fr);margin:0}
.things{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}
.shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:18px;margin:22px 0}
.book{position:relative;display:flex;flex-direction:column;gap:10px;text-decoration:none;color:inherit;background:var(--panel);border:1px solid var(--line);border-top:6px solid #c3161c;border-radius:12px;padding:20px 18px 18px;transition:transform .3s,border-color .3s}.book:hover{transform:translateY(-3px);border-color:var(--text)}
.book img{width:100%;height:auto;max-height:150px;object-fit:contain}.book .bt{font-family:Creepster,Montserrat,sans-serif;font-weight:400;color:#c3161c;font-size:52px;line-height:1;text-align:center;padding:40px 0 34px}.book .bl{line-height:1.45}.book small{color:var(--muted)}.book .btn{align-self:flex-start;margin-top:auto}.book .tag{position:absolute;top:10px;right:10px;background:#fad00c;color:#141412;font-weight:800;font-size:12px;letter-spacing:.08em;text-transform:uppercase;border-radius:999px;padding:3px 10px}
.thing{display:flex;flex-direction:column;gap:8px;text-decoration:none;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:clamp(18px,2.4vw,28px);min-height:150px}
.thing b{font-size:clamp(20px,2.2vw,26px);font-weight:800;text-transform:uppercase;letter-spacing:.03em;line-height:1.1}
.thing span{color:var(--muted);line-height:1.5}.thing .tag{align-self:flex-start;font-size:11px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;border:1px solid var(--line);border-radius:999px;padding:4px 10px;color:var(--text)}
a.thing{transition:transform .3s,border-color .3s}a.thing:hover{transform:translateY(-3px);border-color:var(--text)}
.ranges{display:grid;grid-template-columns:repeat(6,1fr);gap:clamp(10px,1.4vw,18px);align-items:stretch}
.ranges a{display:flex;flex-direction:column;gap:8px;text-decoration:none;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;transition:transform .3s,border-color .3s}
.ranges a:hover{transform:translateY(-4px);border-color:var(--text)}
/* every logo sits in the same-sized box, pinned to its top, so the cards line up whatever shape the logo's tag is */
.ranges .lg{display:block;aspect-ratio:1.6;width:100%}.ranges .lg img{width:100%;height:100%;object-fit:contain;object-position:50% 0;display:block}
.ranges b{font-size:13px;line-height:1.35;min-height:2.7em;font-weight:800;letter-spacing:.1em;text-transform:uppercase;margin-top:2px}.ranges span:not(.lg){font-size:13px;line-height:1.45;color:var(--muted)}
.lead{font-size:clamp(16px,1.6vw,19px);max-width:62ch;margin:clamp(18px,3vw,30px) 0}
@media(max-width:760px){.doors{grid-template-columns:1fr}.door{aspect-ratio:1/1.08;max-height:none}.door .fi>img.pic{object-position:50% 12%}.door.wide{aspect-ratio:16/10}.grid.four{grid-template-columns:1fr 1fr}.ranges{grid-template-columns:1fr 1fr}}
@media(min-width:761px) and (max-width:1000px){.ranges{grid-template-columns:repeat(3,1fr)}}
@media(prefers-reduced-motion:no-preference){.door,.strip{animation:rise .9s cubic-bezier(.2,.7,.2,1) both}.door:nth-child(2){animation-delay:.12s}@keyframes rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}}
h1{font-size:clamp(26px,5vw,40px);margin:24px 0 6px;letter-spacing:.02em;text-transform:uppercase;font-weight:800}
.hero{display:block;width:100%;height:auto;border-radius:clamp(8px,1.4vw,16px);margin:18px 0 6px;box-shadow:0 10px 30px rgba(0,0,0,.5);box-sizing:border-box;border:clamp(3px,.6vw,7px) solid var(--frame,#f2f0ea)}
h2{font-size:22px;margin:28px 0 8px;text-transform:uppercase;letter-spacing:.04em}
.muted{color:var(--muted)}
.tabs{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}.tabs a{text-decoration:none;border:1px solid var(--line);border-radius:999px;padding:6px 14px;font-size:14px;color:var(--muted)}
.tabs a.on{background:var(--text);color:var(--bg);border-color:var(--text)}
.tabs.kinds{margin-top:-6px}.tabs.kinds a{border-radius:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px;margin:12px 0 40px}.grid .tile[hidden]{display:none}
.more{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;margin:-12px 0 44px}
.more>span{font-size:14px;color:var(--muted,#bdb8ad);letter-spacing:.02em;text-align:center}
.mv{display:inline-flex;flex-direction:column;align-items:center;gap:8px;text-decoration:none;color:var(--text);-webkit-tap-highlight-color:transparent}
.mv.ret{justify-self:start}.mv.dots{justify-self:end}
.mv i{display:block;padding:8px 10px;background:var(--fc);border-radius:99px;box-shadow:0 6px 16px rgba(0,0,0,.35);transition:transform .15s}
.mv:hover i,.mv:focus-visible i{transform:translateY(-2px)}.mv:active i{transform:translateY(1px)}
.mv b{display:flex;align-items:center;justify-content:space-evenly;width:96px;height:30px;border-radius:99px;background:#1a1a18;padding:0 10px;box-sizing:border-box}
.mv em{width:14px;height:14px;border-radius:50%;background:var(--fc)}
.mv svg{width:26px;height:26px;fill:none;stroke:var(--fc);stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round}
.mv small{font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase}
.mv.dots.busy em{animation:mvtype .9s ease-in-out infinite}.mv.dots.busy em:nth-child(2){animation-delay:.15s}.mv.dots.busy em:nth-child(3){animation-delay:.3s}
@keyframes mvtype{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-4px)}}
@media(max-width:520px){.mv b{width:78px;height:26px}.mv em{width:12px;height:12px}.mv small{font-size:11px;letter-spacing:.12em}.more>span{font-size:13px}}
.tile{text-decoration:none;background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
.tile img{width:100%;aspect-ratio:1;object-fit:cover;background:#000}
.tile .cap{padding:10px 12px;display:flex;align-items:flex-start;gap:10px;flex:1}.tile .cap>div{flex:1;min-width:0}.tile b{display:block;font-size:15px}.tile span{color:var(--muted);font-size:14px}
.tile img.rl{width:84px;height:auto;aspect-ratio:auto;object-fit:contain;background:none;flex:none}
.tile span{display:block}
@media(max-width:520px){.grid{grid-template-columns:1fr 1fr;gap:10px}.tile .cap{padding:8px 9px;gap:6px}.tile b{font-size:14px}.tile span{font-size:13px}.tile img.rl{width:56px}}
.btn{display:inline-block;background:var(--text);color:var(--bg);border:0;border-radius:8px;padding:13px 20px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none;text-align:center}
.btn.ghost{background:transparent;color:var(--text);border:1px solid var(--line)}
.btn:disabled{opacity:.4;cursor:not-allowed}
.dbuy{display:flex;align-items:center;gap:14px;border:2px solid #fad00c;border-radius:12px;padding:12px 14px;margin:14px 0 0}.dbuy div{flex:1;min-width:0}.dbuy div b{display:block}.dbuy div span{display:block;font-size:13px;color:var(--muted,#aaa)}.dbuy .pr{font-size:20px;white-space:nowrap}
.dtext{margin-top:18px}.dtext h3{margin:18px 0 6px;font-size:16px;text-transform:uppercase;letter-spacing:.04em}.dtext ul{margin:0;padding-left:20px;line-height:1.55}
.dfiles{display:grid;gap:10px;margin:18px 0}.dfile{display:block;text-decoration:none;color:inherit;border:2px solid #fad00c;border-radius:12px;padding:12px 16px}.dfile b{display:block}.dfile span{font-size:13px;opacity:.7}.dfile:hover{background:rgba(250,208,12,.08)}
@media(max-width:520px){.dbuy{flex-wrap:wrap}.dbuy .btn{width:100%}}
.design{display:grid;grid-template-columns:1.1fr 1fr;gap:28px;margin:20px 0 40px}.design>div{min-width:0}
.main-img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:7%;border:4px solid #f2f0ea;background:#000;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.thumbs{display:flex;gap:8px;overflow-x:auto;margin-top:10px;padding:2px}.thumbs img{width:64px;height:64px;object-fit:cover;border-radius:14px;cursor:pointer;opacity:.75;border:2px solid rgba(242,240,234,.45)}.vthumb{position:relative;display:inline-block;flex:none;line-height:0}.vthumb b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:20px;text-shadow:0 1px 6px rgba(0,0,0,.8);pointer-events:none}#mainv[hidden],#main[hidden]{display:none}
.thumbs img.on{opacity:1;border-color:#f2f0ea;border-width:3px}
.gag{white-space:pre-line;font-weight:700;font-size:18px;letter-spacing:.03em;margin:10px 0 16px}
.label{font-size:13px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted);margin:16px 0 6px}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{border:1px solid var(--line);background:transparent;color:var(--text);border-radius:8px;padding:8px 12px;font:inherit;cursor:pointer}
.chip.on{border-color:var(--text);background:var(--text);color:var(--bg)}
.stage{position:relative;container-type:inline-size;line-height:0;border-radius:7%;border:4px solid #f2f0ea;overflow:hidden;background:#000;box-shadow:0 10px 30px rgba(0,0,0,.5)}.stage .main-img{display:block;width:100%;border:0;border-radius:0;box-shadow:none}
.nav{position:absolute;top:50%;transform:translateY(-50%);width:42px;height:42px;border-radius:50%;border:0;background:rgba(0,0,0,.45);color:#fff;font:400 28px/1 system-ui,sans-serif;padding:0 0 4px;cursor:pointer;display:flex;align-items:center;justify-content:center}
.nav.prev{left:10px}.nav.next{right:10px}.nav:hover{background:rgba(0,0,0,.7)}
.count{position:absolute;right:12px;bottom:10px;background:rgba(0,0,0,.5);color:#fff;font-size:12px;line-height:1;padding:5px 8px;border-radius:999px}
.live{position:absolute;display:none;color:#fff;opacity:.8;font-weight:400;line-height:1.4;text-align:right;white-space:pre-line;text-transform:uppercase;pointer-events:none}
.pname{width:100%;max-width:340px;font:inherit;font-size:20px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:10px 12px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--text)}
.pname::placeholder{font-weight:400;opacity:.5}
.swatch{width:34px;height:34px;border-radius:50%;border:2px solid var(--line);cursor:pointer;padding:0}.swatch.on{outline:3px solid var(--text);outline-offset:2px}
.price{font-size:26px;font-weight:800;margin:18px 0 6px}
.note{font-size:14px;color:var(--muted)}
.box{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px;margin:16px 0}
.row{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--line)}
.row img{width:64px;height:64px;object-fit:cover;border-radius:6px}
.qty{display:flex;gap:6px;align-items:center}.qty button{width:30px;height:30px;border-radius:6px;border:1px solid var(--line);background:transparent;color:var(--text)}
footer{border-top:1px solid var(--line);margin-top:40px;padding:24px 0 36px;color:var(--muted);font-size:14px}
footer a{margin-right:14px}
/* Range looks: each collection gets its own background, like the video renderer */
body.r-PC{background:linear-gradient(rgba(255,255,255,.14),rgba(255,255,255,.14)),#0d1420 url(/bg-PC.jpg?v=${ASSET_V}) center top/1800px auto repeat}
body.r-PC .muted,body.r-PC .tabs a:not(.on),body.r-OS .muted,body.r-OS .tabs a:not(.on){color:#ded9cf}
body.r-OS{background:linear-gradient(rgba(255,255,255,.14),rgba(255,255,255,.14)),#2a0c0b url(/bg-OS.jpg?v=${ASSET_V}) center top/1800px auto repeat}
/* In Person: pale oak page (Barry's picture, 20 Nov) behind the blue-slat banner. A light page, so its text is dark. */
body.r-IP{background:#e3b47e;--text:#201c17;--muted:#4f463b;--line:#a88f72;--bg:#f6ecdc;--panel:rgba(250,243,232,.9);--accent:#201c17}
body.r-IP::before{content:"";position:fixed;inset:0;z-index:-1;background:#e3b47e url(/bg-IP2.jpg?v=${ASSET_V}) center/cover no-repeat}
body.r-IP header{--text:#f2f0ea;--line:#3b3a35;color:#f2f0ea}
/* ...but its product tiles and info boxes are the same dark panels as every other range (Barry, 21 Nov) */
body.r-IP .tile,body.r-IP .box{--text:#f2f0ea;--muted:#c4c0b6;--line:#3b3a35;--panel:rgba(22,22,20,.86);color:#f2f0ea}
body.r-EX{background:#2a1410}
body.r-EX::before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(rgba(12,6,5,.5),rgba(12,6,5,.5)),#2a1410 url(/bg-EX.jpg?v=${ASSET_V}) center/cover no-repeat}
body.r-EX .muted,body.r-EX .tabs a:not(.on){color:#eadfd6}
/* SHHH.: sage wall with leaf shadows (Barry's picture, 20 Nov) behind the wood banner. */
body.r-SH{background:#7b7c4b}
body.r-SH::before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(rgba(30,32,14,.28),rgba(30,32,14,.28)),#7b7c4b url(/bg-SH2.jpg?v=${ASSET_V}) center/cover no-repeat}
body.r-SH .muted,body.r-SH .tabs a:not(.on){color:#f1efe2}body.r-SH{--line:#a9aa80}
.countries{display:grid;gap:10px;max-width:420px;margin:24px auto}.countries a{text-align:left}
.centre{text-align:center}
@media(max-width:760px){.design{grid-template-columns:1fr}}
/* ---- House style (Barry, 21 Nov): everything is framed like the stacked logo. A line of the frame colour round
   three sides, a fat bottom edge, rounded corners inside as well as out, and the logo's little window with three
   dots at the right of the bottom edge. --fc is the frame colour: white by default, a range's own colour on its
   pages, tiles and cards, yellow for the Escape Room. Proportions follow the logo (edge 72, bottom 179, corners 60/34). */
:root{--fc:#f2f0ea}
.door,.hero,.stagefr,.tile,.ranges a,.thing,.box,.vc{--ft:4px;--fb:15px;--fR:13px;--fr:8px;--pad:0px;position:relative;isolation:isolate;background:var(--fc);border:0;border-radius:var(--fR);
  padding:calc(var(--ft) + var(--pad)) calc(var(--ft) + var(--pad)) calc(var(--fb) + var(--pad));overflow:visible;box-sizing:border-box}
.door::after,.hero::after,.stagefr::after,.tile::after,.ranges a::after,.thing::after,.box::after,.vc::after{content:"";position:absolute;right:calc(var(--ft) + var(--fb)*.12);bottom:calc(var(--fb)*.22);height:calc(var(--fb)*.56);width:calc(var(--fb)*3.2);border-radius:99px;pointer-events:none;
  background:radial-gradient(circle at 21% 50%,var(--fc) 0,var(--fc) calc(var(--fb)*.135),transparent calc(var(--fb)*.135 + .7px)),radial-gradient(circle at 50% 50%,var(--fc) 0,var(--fc) calc(var(--fb)*.135),transparent calc(var(--fb)*.135 + .7px)),radial-gradient(circle at 79% 50%,var(--fc) 0,var(--fc) calc(var(--fb)*.135),transparent calc(var(--fb)*.135 + .7px)),#1a1a18}
/* panels with words in them: the dark inside is drawn behind the content */
.tile::before,.ranges a::before,.thing::before,.box::before,.vc::before{content:"";position:absolute;inset:var(--ft) var(--ft) var(--fb);border-radius:var(--fr);background:#1a1a18;z-index:-1}
.tile>img{border-radius:var(--fr) var(--fr) 0 0}
.ranges a{--pad:11px}.thing{--pad:clamp(14px,2vw,24px);--fc:#fad00c;--ft:5px;--fb:18px;--fR:15px;--fr:9px}.box{--pad:13px}
.ranges a:hover,a.thing:hover{border-color:transparent}
/* pictures: the frame goes round a clipped inner */
.door{--ft:clamp(5px,.62vw,8px);--fb:clamp(20px,2.7vw,34px);--fR:clamp(14px,1.8vw,22px);--fr:clamp(8px,1vw,13px);background:var(--fc)}
.door .fi{position:relative;display:block;height:100%;border-radius:var(--fr);overflow:hidden;background:#000;isolation:isolate}
.door{color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent}.door .hit{position:absolute;inset:0;z-index:3;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}
.door .drow{display:flex;align-items:center;flex-wrap:wrap;gap:8px 18px;margin-top:10px}.door .drow .go{margin-top:0}
.doors .door{contain:size}   /* both doors exactly the same size, whatever their text (Barry, 2 Dec) */
.door .xp{position:relative;z-index:4;color:#e8e4da;font-size:13px;text-decoration:underline;text-underline-offset:4px;opacity:.9}.door .xp:hover{color:#fff;opacity:1}.door .xp i{font-style:normal}
.hero{--ft:clamp(4px,.55vw,7px);--fb:clamp(15px,2.1vw,27px);--fR:clamp(11px,1.5vw,18px);--fr:clamp(6px,.85vw,11px);display:block;width:100%;height:auto;margin:18px 0 6px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.hero img{display:block;width:100%;height:auto;border-radius:var(--fr)}
/* no dots window on the banners: each already shows the stacked logo, dots and all (Barry, 21 Nov) */
.hero::after{content:none}
.stagefr{--ft:5px;--fb:19px;--fR:18px;--fr:11px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.stagefr .stage{border:0;border-radius:var(--fr);box-shadow:none}
/* ---- the warning gate: one screen, no scrolling ---- */
html:has(body.gate){overflow:hidden}
body.gate{background:#0d0d0c;color:#f2f0ea;height:100dvh;overflow:hidden;display:flex;flex-direction:column}
body.gate footer{display:none}
body.gate main{flex:1;min-height:0;width:100%;max-width:1560px;box-sizing:border-box}
.gate{height:100%;display:flex;flex-direction:column;text-align:center;font-weight:800;text-transform:uppercase}
.tape{flex:none;height:clamp(14px,2.6vh,30px);width:100vw;margin:clamp(8px,1.4vh,16px) 0 clamp(8px,1.4vh,16px) calc(50% - 50vw);background:repeating-linear-gradient(-45deg,#f6cf0b 0 20px,#141412 20px 40px);box-shadow:0 6px 18px rgba(0,0,0,.6)}
.gtop{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px}
.gk{flex:1;letter-spacing:.2em;font-size:clamp(10px,1.7vh,16px);margin:0;opacity:.8;text-wrap:balance}
.tri{flex:none;width:clamp(44px,8.5vh,82px);transform:rotate(var(--r));animation:flick 9s 2s infinite}
.tri:last-child{animation-delay:6s}
.tri svg{display:block;width:100%;filter:drop-shadow(0 6px 10px rgba(0,0,0,.6))}
.tri b{display:block;font-size:clamp(8px,1.35vh,12px);letter-spacing:.14em;color:#f6cf0b;margin-top:2px}
.gmid{flex:1;min-height:0;display:grid;grid-template-columns:1.12fr minmax(0,1.5fr) .95fr;grid-template-areas:"map hope side";align-items:center;gap:clamp(12px,2.4vw,34px);padding:clamp(6px,1.4vh,16px) 0}
/* the way in */
.hope{grid-area:hope;justify-self:center;display:block;text-decoration:none;color:#f2f0ea;background:#c8161d;border:clamp(4px,.7vh,7px) solid #141412;outline:clamp(2px,.45vh,4px) solid #f2f0ea;outline-offset:calc(-1*clamp(11px,1.9vh,19px));border-radius:clamp(10px,1.6vh,16px);
  container-type:inline-size;width:min(100%,74vh);padding:0;transform:rotate(-2deg);box-shadow:0 22px 50px rgba(0,0,0,.75);line-height:1;box-sizing:border-box}
/* the words are sized from the sign's own width, so they always fit inside it */
.hope b{display:block;font-size:15.6cqw;line-height:.98;letter-spacing:.01em;margin-top:9cqw}.hope b em{display:block;font-style:normal}
.hope span{display:block;font-size:6.2cqw;letter-spacing:.2em;margin:.6em 0 .6em}
.hope i{display:inline-block;font-style:normal;background:#f6cf0b;color:#141412;border:clamp(3px,.5vh,5px) solid #141412;border-radius:999px;padding:.34em .7em .3em;font-size:9.6cqw;white-space:nowrap;margin-bottom:9cqw;box-shadow:0 0 0 0 rgba(246,207,11,.55);animation:beckon 3.2s ease-in-out infinite}
.hope u,.gx u{text-decoration:none;display:inline-block;transition:transform .3s}
.hope:hover i,.hope:focus-visible i{background:#fff}.hope:hover u{transform:translateX(.25em)}
.hope,.alarm,.tresp,.tri{backface-visibility:hidden;-webkit-backface-visibility:hidden}
.gmap{grid-area:map;text-transform:none;transform:rotate(-4deg);filter:drop-shadow(0 14px 22px rgba(0,0,0,.7))}
.gmap svg{display:block;width:100%;height:auto;max-height:58vh}
.gside{grid-area:side;display:flex;flex-direction:column;align-items:center;gap:clamp(10px,2.2vh,24px)}
.alarm{background:#f2f0ea;color:#141412;border:clamp(3px,.55vh,5px) solid #141412;outline:3px solid #141412;outline-offset:-11px;border-radius:9px;padding:clamp(14px,2.6vh,26px) clamp(14px,1.8vw,24px);transform:rotate(4deg);box-shadow:0 14px 30px rgba(0,0,0,.7);line-height:1.08;animation:flick 11s 4s infinite}
.alarm b{display:block;font-size:min(2.9vw,5.4vh)}.alarm span{display:block;font-size:min(1.7vw,3.1vh);letter-spacing:.08em;margin-top:.5em}
.tresp{background:#f6cf0b;color:#141412;border:3px solid #141412;border-radius:7px;padding:.6em .9em;font-size:min(1.5vw,2.6vh);letter-spacing:.06em;transform:rotate(-5deg);box-shadow:0 10px 22px rgba(0,0,0,.6)}
.gbot .tri{width:clamp(34px,6.4vh,62px)}.gbot .tri:first-child{animation-delay:8s}
.gx{flex:1;margin:0;font-size:clamp(11px,1.7vh,14px);font-weight:400;text-transform:none}.gx a{color:#c4c0b6;text-decoration:underline;text-underline-offset:4px}.gx a:hover{color:#fff}
/* upright screens: the way in on top, the map and the alarmed sign side by side beneath it */
@media(max-aspect-ratio:1/1){.gmid{grid-template-columns:1.15fr 1fr;grid-template-areas:"hope hope" "map side";grid-template-rows:auto minmax(0,1fr);align-content:space-evenly}
 .hope{width:min(100%,62vh)}.hope b{font-size:9.7cqw;white-space:nowrap;margin-top:8cqw}.hope b em{display:inline}.hope span{font-size:4.5cqw;margin:.5em 0 .55em}.hope i{font-size:7.2cqw;margin-bottom:8cqw}
 .gmap svg{max-height:30vh}.alarm b{font-size:min(5vw,2.9vh)}.alarm span{font-size:min(3.2vw,1.9vh)}.tresp{font-size:min(2.9vw,1.6vh)}}
/* Slow and small: a brief dip every 9 to 11 seconds, like a faulty fitting, and a gentle glow on the way in. */
@keyframes flick{0%,91%,100%{opacity:1}92%{opacity:.55}93.5%{opacity:1}95%{opacity:.7}96%{opacity:1}}
@keyframes beckon{0%,100%{box-shadow:0 0 0 0 rgba(246,207,11,.5)}50%{box-shadow:0 0 0 .5em rgba(246,207,11,0)}}
@media(prefers-reduced-motion:reduce){.tri,.alarm,.hope i{animation:none}}
/* ---- the Excuse Generator ---- */
.thing.xq{min-height:clamp(170px,26vh,240px);justify-content:center;margin-top:clamp(18px,3vw,30px);max-width:820px}
.thing.xq p{margin:6px 0 0;font-size:clamp(22px,3.4vw,36px);line-height:1.25;font-weight:700;color:var(--text);text-wrap:balance;user-select:text;-webkit-user-select:text}
.xb{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0 6px}
.mascot-msg{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;max-width:460px;margin:36px auto 48px}.mascot-msg img{width:min(190px,48vw);height:auto;margin-bottom:6px}.mascot-msg h1{margin:0}.mascot-msg p{margin:0 0 12px}
.mascot-wave{display:block;width:110px;height:auto;margin:26px auto 0}
/* Escape From Aunt Doris: the full escape room (spoof horror). */
.dz{max-width:660px;margin:0 auto}.dz .box{--fc:#fad00c;--pad:clamp(14px,3vw,22px);margin:16px 0 18px}
.dz h2{margin:2px 0 8px;font-size:clamp(20px,4.6vw,26px)}.dz p{line-height:1.5}
.dz .ttl{font-family:Creepster,Montserrat,sans-serif;font-weight:400;color:#c3161c;font-size:clamp(40px,10vw,74px);line-height:.95;letter-spacing:.02em;text-shadow:0 3px 0 #3b0507,0 0 26px rgba(195,22,28,.35);margin:24px 0 6px;text-transform:none}
.dz .chap{text-align:center;padding:30px 10px}.dz .tlogo{margin:6px auto 18px;max-width:560px}.dz .tlogo img{display:block;width:100%;height:auto}.dz .chap .pt{font-size:13px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:var(--muted)}
.dz .chap h2{font-family:Creepster,Montserrat,sans-serif;font-weight:400;color:#c3161c;font-size:clamp(34px,8vw,54px);letter-spacing:.03em;text-transform:none;margin:6px 0 12px}
.dz .coo{font-style:italic;color:#e9d9a0}
.dz .step{font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#fad00c}
.dz .clues{margin:10px 0;padding-left:20px}.dz .clues li{margin:6px 0;line-height:1.45}
.dz .coats{grid-template-columns:repeat(4,1fr)}@media(max-width:520px){.dz .coats{grid-template-columns:repeat(4,1fr);gap:6px}}
.dz .say{min-height:1.5em;text-align:center;color:var(--muted);margin:4px 0}
.dz .got{display:none;margin:14px 0 4px;padding:12px 14px;border-radius:10px;background:#24231f;border-left:4px solid #fad00c}.dz .got.on{display:block}.dz .got b{color:#fad00c}
.dz .next{display:none;text-align:center}.dz .next.on{display:block}
.dz .hints p{color:#e9d9a0;font-style:italic;margin:8px 0}.dz .hints p.ans,.ep .hints p.ans{font-style:normal;font-weight:700;color:#fad00c}.hint.give{border-color:#c3161c;color:#f2b8b8}
.dz [hidden],.ep [hidden]{display:none!important}
.bnav{display:flex;justify-content:space-between;gap:10px;margin:-4px 0 6px}.bnav .btn{padding:7px 12px;font-size:13px;margin:0}.bnav .btn[hidden]{display:none}
.talk .d{background:#3a1416;border-radius:14px 14px 14px 4px;padding:11px 14px;margin:10px 0;max-width:88%}.talk .d small{display:block;color:#e8a5a7;font-size:12px;margin-bottom:3px}
.talk .opts{display:flex;flex-direction:column;gap:8px;margin:12px 0}.talk .opts button{text-align:left;font-weight:600}
.talk .me{background:#24231f;border-radius:14px 14px 4px 14px;padding:10px 14px;margin:8px 0 8px auto;max-width:80%;text-align:right}
.magnets{display:flex;flex-wrap:wrap;gap:14px;justify-content:center;background:#e9e6df;border-radius:12px;padding:18px 10px;margin:12px 0}.magnets span{display:flex;gap:3px}.magnets i{font:800 26px/1 Montserrat,sans-serif;font-style:normal;padding:4px 6px;border-radius:5px;box-shadow:0 2px 0 rgba(0,0,0,.25)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:12px 0}.card{position:relative;background:#f3efe7;color:#2a2410;border-radius:4px;padding:26px 12px 12px;font-size:14px;line-height:1.45;box-shadow:0 3px 8px rgba(0,0,0,.3)}.card b{position:absolute;top:6px;right:9px;color:#a7322d;font-size:15px}
.crumbs a{color:inherit;text-decoration:none;border-bottom:1px solid rgba(246,239,224,.35)}.crumbs a:hover{border-color:currentColor}
.note-y{background:#f6e27a;color:#2a2410;padding:10px 12px;border-radius:3px;transform:rotate(-1.5deg);max-width:300px;margin:8px auto;font-weight:600;box-shadow:0 4px 10px rgba(0,0,0,.3)}
.playlist{background:#141412;border-radius:12px;padding:6px 0;margin:12px 0}.playlist div{display:flex;gap:12px;padding:9px 14px;border-bottom:1px solid #2a2925}.playlist div:last-child{border:0}.playlist b{color:var(--muted);width:18px;font-variant-numeric:tabular-nums}.playlist em{font-style:normal;color:var(--muted);font-size:13px;white-space:nowrap}.playlist b.pl{width:26px;height:26px;border-radius:50%;background:#fad00c;color:#141412;display:flex;align-items:center;justify-content:center;font-size:13px;flex:none}.playlist div{align-items:center}
.rounds{width:100%;border-collapse:collapse;margin:12px 0;font-size:14px}.rounds td,.rounds th{border:1px solid #3b3a35;padding:7px 8px;text-align:left}.rounds th{color:var(--muted);font-weight:700}
.photos{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}.photos figure{margin:0;background:#f2efe6;color:#2a2622;border-radius:3px;padding:7px 7px 9px;box-shadow:0 3px 8px rgba(0,0,0,.35);font-size:12px;line-height:1.3}.photos figure:nth-child(odd){transform:rotate(-1.5deg)}.photos figure:nth-child(even){transform:rotate(1.2deg)}.photos b{display:flex;align-items:center;justify-content:center;aspect-ratio:1;background:#8b8172;color:#f2efe6;font-size:22px;margin-bottom:6px}.photos small{display:block;color:#6d665c;margin-top:3px}@media(max-width:520px){.photos{grid-template-columns:repeat(2,1fr)}}
.kit{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.kit span{background:#24231f;border:1px solid #3b3a35;border-radius:999px;padding:6px 12px;font-size:14px}
.dzpic{display:block;width:100%;height:auto;border-radius:10px;margin:6px 0 16px}
.dzhave{margin:18px auto 0;max-width:420px;text-align:center}.dzhave summary{cursor:pointer;color:var(--muted);font-size:14px}.dzhave form{display:flex;gap:8px;margin-top:10px}.dzhave input{flex:1;min-width:0;padding:11px 12px;border-radius:8px;border:1px solid var(--line);background:#141412;color:var(--text);font:700 17px Montserrat,sans-serif;letter-spacing:.14em;text-transform:uppercase;text-align:center}.dzhave .btn{margin:0}
.dzi{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4vmin;background:#0e0d0c;transition:opacity .7s}.dzi.bye{opacity:0;pointer-events:none}
.dzil{position:relative;width:min(78vw,560px);opacity:0;transition:opacity .9s}.dzi.on .dzil{opacity:1}.dzil img{display:block;width:100%;height:auto}
.dzil i{position:absolute;top:58%;height:18%;width:2.2%;background:#0e0d0c;transition:opacity .25s}.dzil i:nth-of-type(1){left:88.07%}.dzil i:nth-of-type(2){left:90.35%}.dzil i:nth-of-type(3){left:92.62%}.dzil i.off{opacity:0}
.dzi p{margin:0;min-height:1.3em;font:600 clamp(18px,4.2vmin,34px) Montserrat,sans-serif;letter-spacing:.32em;color:#f2f0ea;text-transform:lowercase;opacity:0;transition:opacity 1s}.dzi p.on{opacity:1}
.dzi button{position:absolute;right:16px;bottom:16px;background:none;border:1px solid #3b3a35;color:#9a958a;border-radius:999px;padding:7px 14px;font:600 13px Montserrat,sans-serif;cursor:pointer}
.gtee{margin:22px auto 6px;text-align:center}.gtee .tile{text-align:left}
.sting{text-align:center}.sting .txt{margin:14px auto;text-align:left}
.dm{--k:0;display:flex;align-items:center;gap:12px;margin:10px 0 8px;padding:8px 12px;border-radius:10px;background:#24231f;transition:background .4s}
.dmf{width:86px;height:86px;flex:none;display:flex;align-items:flex-end;justify-content:center;overflow:hidden;border-radius:8px;background:#2f2d28}
.dmf img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain}.dm[data-lv="0"] .dmf img{max-height:46%}.dm[data-lv="1"] .dmf img{max-height:66%}.dm[data-lv="2"] .dmf img{max-height:86%}.dm[data-lv="3"] .dmf img{max-height:none;width:118%;max-width:none;margin-bottom:-10%}
.dml{margin:0;font-size:14px;font-weight:600;line-height:1.35}.dm[data-lv="2"]{background:#33201e}.dm[data-lv="3"]{background:#4a1518}
.hug.kitd .in{text-align:left;width:min(440px,100%);max-height:86vh;overflow:auto;background:#1d1a17;border:2px solid #fad00c;border-radius:12px;padding:18px}.kitd h2{margin:0 0 10px}.kitd ol{margin:0 0 14px;padding-left:22px}.kitd li{margin:0 0 10px}.kitd li b{color:#fad00c}.kitd .none{color:#b8b0a3}
.hug{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(24,5,7,.95)}.hug[hidden]{display:none}
.hug .in{max-width:420px;text-align:center}.hugpic{width:min(60vw,250px);margin:0 auto}.hugpic img{display:block;width:100%;height:auto;max-height:52vh;object-fit:contain;animation:hugsq 1.1s ease-in-out infinite;transform-origin:50% 90%}
.hug .ttl{font-size:clamp(60px,16vw,110px);margin:4px 0 8px}@keyframes hugsq{0%,100%{transform:scale(1)}50%{transform:scale(1.06,.96)}}
@media (prefers-reduced-motion:reduce){.hugpic img{animation:none}}
/* Silent Night: five steps of the horde instead of Doris's four; badges, cracker slips, the karaoke screen, Hoodini's hiding places, the party report. */
.sn .dm[data-lv="0"] .dmf img{max-height:52%}.sn .dm[data-lv="1"] .dmf img{max-height:60%}.sn .dm[data-lv="2"] .dmf img{max-height:78%}.sn .dm[data-lv="3"] .dmf img{max-height:96%;width:auto;margin:0}.sn .dm[data-lv="4"] .dmf img{max-height:none;width:122%;max-width:none;margin-bottom:-6%}
.sn .dm[data-lv="2"]{background:#24231f}.sn .dm[data-lv="3"]{background:#33201e}.sn .dm[data-lv="4"]{background:#4a1518}
.badges{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}.badges div{background:#f2f0ea;color:#141412;border-radius:8px;padding:6px 3px 8px;text-align:center;border-top:12px solid #c3161c}.badges small{display:block;font-size:9px;letter-spacing:.1em;color:#6b665c;font-weight:800}.badges b{display:block;font-size:clamp(10px,2.8vw,16px);letter-spacing:0;margin:3px 0 2px;white-space:nowrap}.badges i{display:block;font-style:normal;font-weight:800;font-size:12px;color:#c3161c}
.slip{background:#f6efdf;color:#2a2620;border-radius:3px;padding:12px 14px;margin:10px auto;max-width:360px;font:700 15px/1.5 "Courier New",monospace;transform:rotate(-.8deg);box-shadow:0 4px 10px rgba(0,0,0,.3)}
.kara{background:#0f1430;border:3px solid #3b3a35;border-radius:10px;padding:12px 14px 12px 40px;margin:12px 0;font:700 16px/1.9 "Courier New",monospace;color:#9fe3ff}
.hid{position:relative;cursor:pointer;margin:6px 0 4px}.hid .dzpic{margin:0}.hid .ring{position:absolute;border:4px solid #fad00c;border-radius:50%;transform:translate(-50%,-50%);aspect-ratio:1;height:auto!important;pointer-events:none;box-shadow:0 0 0 3px rgba(0,0,0,.45)}.hidl{margin:6px 0 14px}
.report{background:#24231f;border-left:4px solid #fad00c;border-radius:10px;padding:12px 16px;margin:14px auto;max-width:420px;text-align:left}.report h3{margin:0 0 6px;font-size:16px}.report p{margin:0}.report .grade{margin-top:10px;font-family:Creepster,Montserrat,sans-serif;color:#c3161c;font-size:26px}
.snc img{animation:none}
.mugs{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}.mug{border-radius:8px 8px 14px 14px;padding:8px 5px;text-align:center;min-height:96px;display:flex;flex-direction:column;justify-content:space-between}.mug.white{background:#f2f0ea;color:#141412}.mug.blue{background:#2a62c9;color:#fff}.mug b{font-size:13px}.mug span{font-weight:800;font-size:clamp(9px,2.4vw,12px);line-height:1.2;margin:4px 0}.mug small{font-size:10px;opacity:.75}
.kbd{margin:10px auto;max-width:420px;display:flex;flex-direction:column;align-items:center;gap:4px}.kbd div{display:flex;gap:4px}.kbd div:nth-child(2){margin-left:3.5vw}.kbd div:nth-child(3){margin-left:10vw}.kbd b{width:clamp(20px,7vw,30px);height:clamp(24px,7.6vw,32px);display:flex;align-items:center;justify-content:center;background:#24231f;border:1px solid #3b3a35;border-radius:5px;font-size:14px}
.bdoors{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:12px 0}.bdoors div{background:rgba(160,200,230,.12);border:2px solid #8fb4cc;border-radius:4px;padding:8px 4px 10px;text-align:center;min-height:120px;display:flex;flex-direction:column;justify-content:space-between}.bdoors b{font-size:18px;color:#fad00c}.bdoors span{font-weight:800;font-size:clamp(10px,2.6vw,13px);line-height:1.2}.bdoors small{font-size:clamp(9px,2.3vw,12px);color:var(--muted);line-height:1.3}
.slides{margin:12px 0;padding-left:24px}.slides li{margin:0 0 8px;line-height:1.45}
.wb{background:#f7f7f2;color:#1d3a8a;border:6px solid #b8b8b0;border-radius:6px;padding:12px 16px;margin:12px auto;max-width:360px;font:700 17px/1.6 Montserrat,sans-serif;letter-spacing:.03em}.wb ol{margin:6px 0 10px;padding-left:26px}.wb small{display:block;text-align:right;color:#a3241d;font-size:13px}
.bingo{border-collapse:collapse;margin:12px auto;width:100%;max-width:420px;table-layout:fixed}.bingo td{border:2px solid #fad00c;padding:12px 4px;text-align:center;font-weight:800;font-size:clamp(11px,3vw,14px);background:#24231f}
.lcard{background:#f6efdf;color:#2a2620;border-radius:4px;padding:14px 16px;margin:12px 0;box-shadow:0 4px 12px rgba(0,0,0,.3);font-size:15px}.lcard p{margin:0 0 10px;line-height:1.45}.lcard p:last-child{margin:0}.lcard i{color:#7a6f63}
.fnotes{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}.fnotes div{background:#f6e27a;color:#2a2410;padding:9px 10px;border-radius:3px;font-weight:600;font-size:14px;line-height:1.35;box-shadow:0 4px 10px rgba(0,0,0,.3)}.fnotes div:nth-child(odd){transform:rotate(-1.5deg)}.fnotes div:nth-child(even){transform:rotate(1.2deg);background:#f7c6d4}.fnotes small{display:block;font-weight:800;opacity:.6;margin-bottom:2px}
.sn .bnav{align-items:center}.sn .clk{font:800 17px/1 Montserrat,sans-serif;font-variant-numeric:tabular-nums;color:#fad00c;letter-spacing:.04em}
/* Escape the Party: a sample paper escape room. One puzzle at a time; each answer opens a padlock. */
.ep{max-width:640px;margin:0 auto}.ep .box{--fc:#fad00c;--pad:clamp(14px,3vw,22px);margin:16px 0 18px}
.ep h2{margin:2px 0 8px;font-size:clamp(20px,4.6vw,26px)}.ep p{line-height:1.5}
.ep .step{font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#fad00c}
.ep .clues{margin:10px 0;padding-left:20px}.ep .clues li{margin:6px 0;line-height:1.45}
.coats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0}.coats svg{width:100%;height:auto;display:block;background:#24231f;border-radius:10px}
.txt{background:#24231f;border-radius:14px 14px 14px 4px;padding:11px 14px;max-width:85%;margin:10px 0;line-height:1.45}.txt small{display:block;color:var(--muted);font-size:12px;margin-bottom:3px}
.lock{display:flex;flex-direction:column;align-items:center;gap:12px;margin:18px 0 6px}
.lock svg{width:74px;height:auto;overflow:visible}.lock .sh{transition:transform .5s cubic-bezier(.3,1.6,.5,1)}.lock.open .sh{transform:translateY(-16px)}
.lock.no svg{animation:lockno .45s}@keyframes lockno{20%,60%{transform:translateX(-7px)}40%,80%{transform:translateX(7px)}}
.lock form{display:flex;gap:8px;width:100%;max-width:340px}.lock input{flex:1;min-width:0;padding:12px 14px;border-radius:8px;border:1px solid var(--line);background:#141412;color:var(--text);font:700 20px Montserrat,sans-serif;letter-spacing:.18em;text-transform:uppercase;text-align:center}
.lock .btn{margin:0}.ep .say{min-height:1.5em;text-align:center;color:var(--muted);margin:4px 0}
.keys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:260px;margin:12px auto}.keys b{display:flex;flex-direction:column;align-items:center;justify-content:center;height:52px;border-radius:10px;background:#24231f;font-size:20px;line-height:1}.keys b small{font-size:10px;letter-spacing:.14em;color:var(--muted);margin-top:3px;font-weight:700}
.ep .hint{margin:0}.ep .hints p{color:#e9d9a0;font-style:italic;margin:8px 0}
@media (prefers-reduced-motion:reduce){.lock .sh{transition:none}.lock.no svg{animation:none}}
/* Vote on the next gag: three cards, each the gag on its range's video background, typed out like the videos. */
.vlead{max-width:640px}
.vgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin:20px 0 10px}
@media(max-width:820px){.vgrid{grid-template-columns:1fr;max-width:440px;margin-left:auto;margin-right:auto}}
.vc{--fc:#fad00c;--ft:5px;--fb:18px;--fR:15px;--fr:9px;display:flex;flex-direction:column;transition:opacity .4s,filter .4s}
.vc .art{position:relative;aspect-ratio:1;border-radius:var(--fr) var(--fr) 0 0;overflow:hidden;container-type:inline-size;background:#111}
.vc .art img{position:absolute;inset:0;width:100%;height:100%;display:block}
.vc .gt{position:absolute;left:26.48%;top:37.4%;width:47.13%;text-align:right;font-family:Montserrat,sans-serif;font-weight:400;line-height:1.2;letter-spacing:-.04em;color:#fff;font-size:calc(var(--k,3.9) * 1cqw)}
.vc .gt div{white-space:normal}.vc .gt .ch{visibility:hidden}.vc .gt .ch.on{visibility:visible}
.vc .cap{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 12px 10px}
.vc .cap b{display:block;font-size:16px}.vc .cap span{display:block;font-size:13px;color:var(--muted)}
.vc .cap .btn{margin:0;padding:9px 16px;white-space:nowrap}
.vgrid.done .vc{--fc:#6b6a64;opacity:.55;filter:saturate(.6)}.vgrid.done .vc.mine{--fc:#fad00c;opacity:1;filter:none}
.vgrid.done .vc .btn{display:none}.vc .mine-tag{display:none;font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#fad00c}.vgrid.done .vc.mine .mine-tag{display:block}
.vthanks{display:none;max-width:560px;margin:8px auto 40px;text-align:center}.vthanks.on{display:block}
.vthanks h2{margin:0 0 6px}.vcode{display:inline-flex;align-items:center;gap:10px;margin:14px 0 6px;padding:10px 12px 10px 18px;border:2px dashed #fad00c;border-radius:12px;font:800 22px/1 Montserrat,sans-serif;letter-spacing:.12em}
.vcode[hidden]{display:none}.vcode .btn{margin:0;padding:8px 14px;font-size:13px;letter-spacing:0}
/* Spot the Introvert: a painting in a frame, with someone hiding in it. The painting gets nearly all of the screen
   (Barry, 21 Nov: "just too small"); everything else is two thin strips above it and two below. */
body.spot main{max-width:none;padding:0;margin:0}.sp [hidden]{display:none!important}
.sp{height:calc(100dvh - var(--hh,63px));min-height:420px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 8px 8px;box-sizing:border-box;background:radial-gradient(ellipse at 50% 40%,#4b4135,#1d1711 85%);color:#f6efe0;-webkit-tap-highlight-color:transparent}
.sp .tp{width:100%;max-width:560px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin:0;padding:0 6px;box-sizing:border-box;font-size:13px;font-weight:700;letter-spacing:.04em}
.sp .tp a{justify-self:end;color:#f6efe0;opacity:.85}.sp .tm{font-variant-numeric:tabular-nums;color:#fad00c;font-weight:800}
.sp .br{margin:0;text-align:center;font-weight:700;font-size:clamp(14px,2vh,18px);line-height:1.25;max-width:560px;text-wrap:balance}
.sp .fw{flex:1;min-height:0;width:100%;display:flex;justify-content:center;align-items:center;container-type:size}
.sp .fr{position:relative;box-sizing:border-box;width:min(100cqw,66.6cqh);aspect-ratio:2/3;border:clamp(4px,.9cqh,12px) solid #6a421f;border-color:#8a5a2c #5e3817 #4a2b10 #7a4d24;border-radius:3px;box-shadow:0 0 0 1px #2a1808,0 0 0 2px #b08a48,0 10px 26px rgba(0,0,0,.5);overflow:hidden;cursor:crosshair;touch-action:manipulation;user-select:none}.sp .fr.wide{width:min(100cqw,150cqh);aspect-ratio:3/2}
.sp .fr>img{position:absolute;inset:0;width:100%;height:100%;display:block}
.sp .miss{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;pointer-events:none;color:#fff;font:800 20px/26px Montserrat,sans-serif;text-align:center;text-shadow:0 1px 4px #000;animation:spmiss 1s forwards}
@keyframes spmiss{0%{opacity:1;transform:scale(1.3)}100%{opacity:0;transform:scale(.8)}}
.sp .ring{position:absolute;border-radius:50%;border:4px solid #fad00c;box-shadow:0 0 0 3px rgba(20,14,6,.7),0 0 22px 6px rgba(250,208,12,.6);pointer-events:none;transform:translate(-50%,-50%)}
.sp .clue{position:absolute;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%);box-shadow:0 0 0 200vmax rgba(10,8,5,.62)}
.sp .ms{margin:0;min-height:2.6em;display:flex;align-items:center;text-align:center;font-weight:600;font-size:clamp(14px,2vh,17px);line-height:1.3;max-width:560px;text-wrap:balance}
.sp .bt{width:100%;max-width:560px;margin:0;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px}
.sp .bt .btn{margin:0;padding:9px 14px;font-size:14px;white-space:nowrap}.sp .bt .btn:disabled{opacity:.3;cursor:default}
.sp .bt #sp0{justify-self:start}.sp .bt #sn{justify-self:end}.sp .bt .mid{display:flex;gap:8px;justify-content:center}
/* The Hoodini hunt */
.hoodb{position:absolute;z-index:6;display:block;overflow:hidden;aspect-ratio:268/238;cursor:pointer;-webkit-tap-highlight-color:transparent}
.hoodb img{position:absolute;left:0;top:0;width:100%!important;height:auto!important;aspect-ratio:auto!important;object-fit:contain!important;background:none!important;border-radius:0!important;transition:transform .5s cubic-bezier(.3,1.4,.5,1);pointer-events:none}
.hb-r img{transform:translateX(-102%)}.hb-r.out img{transform:translateX(-38%)}
.hb-l img{transform:translateX(102%) scaleX(-1)}.hb-l.out img{transform:translateX(38%) scaleX(-1)}
.hb-u img{transform:translateY(102%)}.hb-u.out img{transform:translateY(30%)}
.hoodb.gone{pointer-events:none}.hoodb.gone img{transition-duration:.18s}
.hoodt{position:fixed;left:50%;bottom:22px;z-index:60;transform:translate(-50%,20px);opacity:0;padding:12px 18px;border-radius:12px;background:#1d2747;border:2px solid #f2a27a;color:#f6efe0;font:700 15px/1.3 Montserrat,sans-serif;transition:opacity .3s,transform .3s;box-shadow:0 10px 30px rgba(0,0,0,.5);white-space:nowrap}.hoodt.on{opacity:1;transform:translate(-50%,0)}
.hoodm{position:fixed;inset:0;z-index:61;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(10,12,22,.9)}.hoodm>div{max-width:380px;text-align:center;background:#1d2747;border:3px solid #f2a27a;border-radius:18px;padding:24px 20px;color:#f6efe0}
.hoodm img{width:120px;height:auto}.hoodm h2{margin:8px 0 4px}.hoodc b{font-size:22px;letter-spacing:.12em;margin-right:8px}.hoodm .btn{margin:4px}
.hoodz{display:inline-flex;align-items:flex-end;gap:2px;margin-left:10px;vertical-align:middle;cursor:pointer}.hoodz img{width:44px;height:auto}
.hoodz i{font:800 14px Montserrat,sans-serif;font-style:normal;color:#c9d2f2;animation:hoodzz 2.4s ease-in-out infinite}.hoodz i:nth-child(3){animation-delay:.8s;font-size:12px}.hoodz i:nth-child(4){animation-delay:1.6s;font-size:10px}
@keyframes hoodzz{0%,100%{opacity:.2;transform:translateY(0)}50%{opacity:1;transform:translateY(-6px)}}
.hoodwig{animation:hoodwig .5s}@keyframes hoodwig{25%{transform:rotate(-6deg)}75%{transform:rotate(6deg)}}
@media (prefers-reduced-motion:reduce){.hoodb img{transition:none}.hoodz i{animation:none;opacity:.7}}
/* The Escape Room itself: one picture of the room filling the screen, with things in it to tap. */
body.room main{max-width:none;padding:0;margin:0}
.rm{position:relative;height:calc(100dvh - var(--hh,63px));min-height:320px;overflow:hidden;background:#17120d;-webkit-tap-highlight-color:transparent}
.rm .bk{position:absolute;inset:-40px;background-size:cover;background-position:center;filter:blur(28px) brightness(.5)}
.rm .rv{position:absolute;display:none}.rm .rv.on{display:block}
.rm .rv>img{position:absolute;inset:0;width:100%;height:100%;display:block;user-select:none;-webkit-user-drag:none}
.hs{position:absolute;display:block;padding:0;margin:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer;border-radius:14px;outline:0;transition:background .5s}
.hs:hover,.hs:focus-visible,.hs.lit{background:radial-gradient(ellipse at center,rgba(255,216,130,.3),rgba(255,216,130,.1) 45%,transparent 70%)}
.hs .dot{font-style:normal;position:absolute;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#fff3d0;box-shadow:0 0 0 2px rgba(20,14,6,.55),0 0 12px 3px rgba(255,214,120,.75);pointer-events:none}
.hs .dot::after{content:"";position:absolute;inset:-2px;border-radius:50%;border:2px solid #ffe7a6;opacity:0;animation:rmping 7.2s ease-out infinite;animation-delay:var(--d,0s)}
@keyframes rmping{0%{transform:scale(1);opacity:.9}14%{transform:scale(3.4);opacity:0}100%{transform:scale(3.4);opacity:0}}
.hs .lb{position:absolute;bottom:calc(100% + 12px);left:50%;transform:translate(-50%,4px);white-space:nowrap;padding:6px 11px;border-radius:8px;background:rgba(18,14,9,.9);border:1px solid rgba(255,231,166,.4);color:#f6efe0;font-size:13px;font-weight:700;letter-spacing:.02em;line-height:1.2;opacity:0;transition:opacity .3s,transform .3s;box-shadow:0 6px 18px rgba(0,0,0,.45)}
.hs .lb small{font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#fad00c;margin-left:8px}
.hs .dot.b .lb{bottom:auto;top:calc(100% + 12px)}
.hs .dot.l .lb{left:-6px;transform:translate(0,4px)}.hs .dot.r .lb{left:auto;right:-6px;transform:translate(0,4px)}
.hs:hover .lb,.hs:focus-visible .lb,.hs.lit .lb,.rm.all .lb{opacity:1;transform:translate(-50%,0)}
.hs:hover .dot.l .lb,.hs:focus-visible .dot.l .lb,.hs.lit .dot.l .lb,.rm.all .dot.l .lb,.hs:hover .dot.r .lb,.hs:focus-visible .dot.r .lb,.hs.lit .dot.r .lb,.rm.all .dot.r .lb{transform:none}
.hs:hover,.hs:focus-visible,.hs.lit{z-index:3}
.rm .rtour{position:absolute;left:14px;bottom:14px;z-index:6;padding:9px 14px;border-radius:999px;border:1px solid rgba(255,231,166,.45);background:rgba(18,14,9,.82);color:#f6efe0;font:700 13px/1 Montserrat,sans-serif;cursor:pointer}
.rm .rmsg{position:absolute;left:50%;bottom:62px;z-index:6;transform:translate(-50%,10px);width:max-content;max-width:min(86vw,460px);padding:13px 18px;border-radius:12px;background:rgba(18,14,9,.94);border:2px solid #fad00c;border-bottom-width:5px;color:#f6efe0;font-size:15px;font-weight:600;line-height:1.4;text-align:center;text-wrap:balance;opacity:0;pointer-events:none;transition:opacity .35s,transform .35s;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.rm .rmsg.on{opacity:1;transform:translate(-50%,0)}
@media (prefers-reduced-motion:reduce){.hs .dot::after{animation:none}.hs,.hs .lb,.rm .rmsg{transition:none}}
`;
// ---------------- The Hoodini hunt (Barry, 22 Nov) ----------------
// Hoodini (the mascot) hides in seven places. Most only turn up about one page in six, peek out for four seconds and
// duck away; tap him to find him. All seven earns a one-off 5% code (rewardCode). No hint
// anywhere that the hunt exists. Progress is kept on the visitor's device. The reward is a one-off code (see rewardCode).
//   1 tile: a product tile in the shop        2 footer: over the footer, on long pages
//   3 room: behind the curtain in the Escape Room   4 basket: the empty basket's Hoodini, tapped
//   5 lost: the page-not-found Hoodini, tapped     6 night: asleep on the front page, 10pm to 6am
//   7 excuse: after the 10th excuse in the Excuse Generator
const huntJs = () => `(function(){var K='ih_hood',N=7,S;try{S=JSON.parse(localStorage.getItem(K)||'{}')}catch(_){S={}}S.f=S.f||[];
function save(){try{localStorage.setItem(K,JSON.stringify(S))}catch(_){}}
function toast(t){var d=document.createElement('div');d.className='hoodt';d.textContent=t;document.body.appendChild(d);setTimeout(function(){d.classList.add('on')},20);setTimeout(function(){d.classList.remove('on');setTimeout(function(){d.remove()},400)},3200)}
function reward(){var m=document.createElement('div');m.className='hoodm';m.innerHTML='<div><img src="/s/mascot-head-sticker.png?v=1" alt=""><h2>You found him.</h2><p>He’s not happy about it.</p><div class="hoodr"><p>Getting your reward…</p></div><p><button class="btn hoodx" type="button">Leave him alone</button></p></div>';document.body.appendChild(m);
 m.querySelector('.hoodx').onclick=function(){m.remove()};var box=m.querySelector('.hoodr');
 function show(o){if(o&&o.code){S.code=o.code;save();box.innerHTML='<p>Here’s 5% off anything in the shop:</p><p class="hoodc"><b>'+o.code+'</b> <button class="btn ghost" type="button">Copy</button></p><p class="note">Yours alone: one use, on orders of £25 or more, for 30 days.'+(o.sample?' (Preview copy: a real code is made on the live site.)':'')+'</p>';var c=box.querySelector('button');c.onclick=function(){if(navigator.clipboard)navigator.clipboard.writeText(o.code).then(function(){c.textContent='Copied'})}}
  else box.innerHTML=o&&o.full?'<p>He’s hiding properly this month: all the codes have gone. Try again next month.</p>':'<p>He slipped away before we could get your code. Try tapping him again later.</p>'}
 if(S.code){show({code:S.code});return}
 fetch('/api/reward',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'hoodini'})}).then(function(r){return r.json()}).then(function(o){if(!o.code)S.shown=0,save();show(o)}).catch(function(){S.shown=0;save();show(null)})}
function found(id,el){if(el){el.classList.remove('out');el.classList.add('gone')}if(S.f.indexOf(id)<0){S.f.push(id);save()}var n=S.f.length;
 if(n>=N){if(!S.shown){S.shown=1;save();reward()}else toast(S.code?'He’s had enough. Your code: '+S.code:'He’s had enough.')}else toast('You found Hoodini. '+n+' of '+N+'.')}
function peek(id,parent,css,dir,now){if(!parent)return;var b=document.createElement('span');b.className='hoodb hb-'+dir;b.style.cssText=css;b.innerHTML='<img src="/s/mascot-head-sticker.png?v=1" alt="">';parent.appendChild(b);
 b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();found(id,b)});
 var go=function(){setTimeout(function(){if(b.classList.contains('gone'))return;b.classList.add('out');setTimeout(function(){b.classList.remove('out')},4000)},now?200:1200)};
 if(now||!('IntersectionObserver' in window))go();else{var io=new IntersectionObserver(function(es){if(es[0].isIntersecting){io.disconnect();go()}},{threshold:.9});io.observe(b)}return b}
window.ihHood={found:found,peek:peek};
var R=function(){return Math.random()<1/6},P=location.pathname;${STAMP ? `try{if(/[?&]hoodini=all/.test(location.search))sessionStorage.setItem('ih_hood_all','1');if(sessionStorage.getItem('ih_hood_all'))R=function(){return true}}catch(_){}` : ''}
document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('[data-hood]');if(t){found(t.dataset.hood);t.classList.add('hoodwig');setTimeout(function(){t.classList.remove('hoodwig')},600)}});
if(/^\\/uk\\/shop/.test(P)&&R()){var ts=document.querySelectorAll('.grid .tile:not([hidden])');if(ts.length)peek('tile',ts[Math.floor(Math.random()*Math.min(ts.length,12))],'right:14px;top:-34px;width:40px','u')}
if(R()){var f=document.querySelector('footer');if(f&&document.documentElement.scrollHeight>innerHeight*2){f.style.position='relative';peek('footer',f,'left:10%;top:-48px;width:56px','u')}}
[].forEach.call(document.querySelectorAll('[data-hood-room]'),function(v){if(R())peek('room',v,v.dataset.hoodRoom,v.dataset.hoodDir)});
var h=new Date().getHours();if((P==='/uk'||P==='/uk/')&&(h>=22||h<6)){var st=document.querySelector('.strap');if(st){var z=document.createElement('span');z.className='hoodz';z.innerHTML='<img src="/s/mascot-sit-sticker.png?v=1" alt=""><i>z</i><i>z</i><i>z</i>';z.dataset.hood='night';st.appendChild(z)}}
})();`;

function page(title, body, opts = {}) {
  if (opts.bare) return barePage(title, body, opts);
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | ${SHOP_NAME}</title><meta name="description" content="${esc(opts.desc || "Clothing for introverts, quiet people and the reluctantly sociable.")}">
${opts.noindex ? '<meta name="robots" content="noindex">' : ""}${seoHead(title, opts)}<link rel="icon" href="/icon.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800${opts.font ? "&family=" + opts.font : ""}&display=swap" rel="stylesheet"><style>${STYLE}</style></head><body${opts.body ? ` class="${opts.body}"` : opts.coll && opts.coll !== "IH" ? ` class="r-${opts.coll}" style="--fc:${FRAME[opts.coll] || FRAME.IH}"` : ""}>
<header><div class="wrap"><a href="/uk">${opts.nav === "hub" ? `<img class="wl er" src="/logo-ER-wide.png?v=5" alt="${SHOP_NAME}: ${esc(HUB.name)}">` : (xmasOn() ? `<img class="wl xm" src="/logo-xmas.png?v=1" alt="${SHOP_NAME}">` : `<img class="wl" src="${LOGO}" alt="${SHOP_NAME}">`)}</a>${opts.noBasket ? "" : `<nav class="top"><a href="/uk/shop"${opts.nav === "shop" ? ' class="on"' : ""}>Shop</a><a href="${HUB.path}" data-gate${opts.nav === "hub" ? ' class="on"' : ""}>${esc(HUB.short)}</a><a class="basket-link" href="/uk/basket">Basket <span id="bc">0</span></a></nav>`}</div></header>
<main class="wrap">${opts.nav === "shop" || opts.nav === "home" || opts.coll ? (opts.noXmas ? "" : xmasNotice(false)) : ""}${body}</main>
<footer><div class="wrap"><a href="/terms">Terms</a><a href="/returns">Returns</a><a href="/privacy">Privacy</a><a href="/contact">Contact</a><a href="/?change=1">Change country</a>
<p>Introvert Here is a Mosspit Studios brand. Payments are handled securely by Stripe.</p>${STAMP ? `<p>Preview copy, updated ${esc(STAMP)}.</p>` : ""}</div></footer>
<script>${BASKET_JS}</script><script>${huntJs()}</script><script>if("serviceWorker"in navigator)addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})})</script>${opts.script ? `<script>${opts.script}</script>` : ""}</body></html>`;
}
// Search and sharing (30 Nov): canonical address on introverthere.com, Open Graph tags for link previews, Product
// structured data on product pages, the web app manifest, and Google Search Console's verification tag (GSC_TOKEN).
const CANON_KEEP = ["c", "t"];   // shop filters make different pages; other query strings don't
function canonical() { const q = new URLSearchParams(CUR.search), k = new URLSearchParams(); for (const n of CANON_KEEP) if (q.get(n)) k.set(n, q.get(n)); const qs = k.toString(); return SITE + CUR.path + (qs ? "?" + qs : ""); }
const CUR_REGION = () => Object.values(REGIONS).find((r) => CUR.path === r.pre || CUR.path.startsWith(r.pre + "/"));
let GSC_TOKEN = "";
function seoHead(title, opts) {
  const url = canonical(), img = opts.image ? (opts.image.startsWith("/") ? SITE + opts.image : opts.image) : SITE + "/s/og-default.jpg";
  const desc = opts.desc || "Clothing for introverts, quiet people and the reluctantly sociable.";
  let ld = "";
  if (opts.product) {
    const R = CUR_REGION(), cur = (R ? R.cur : "gbp").toUpperCase(), pr = opts.product;
    ld = `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: pr.name, description: desc, image: [img], sku: pr.sku, brand: { "@type": "Brand", name: SHOP_NAME },
      offers: { "@type": "Offer", url, priceCurrency: cur, price: (pr.price / 100).toFixed(2), availability: "https://schema.org/InStock", itemCondition: "https://schema.org/NewCondition" } }).replace(/</g, "\\u003c")}</script>`;
  }
  return `<link rel="canonical" href="${esc(url)}"><meta property="og:site_name" content="${SHOP_NAME}"><meta property="og:type" content="${opts.product ? "product" : "website"}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(img)}"><meta name="twitter:card" content="summary_large_image">${ld}
<meta name="p:domain_verify" content="adffedef357b823edcb1002004ef15cd"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#121211"><link rel="apple-touch-icon" href="/s/icon-192.png">${GSC_TOKEN && (CUR.path === "/" || CUR.path === "/uk") ? `<meta name="google-site-verification" content="${esc(GSC_TOKEN)}">` : ""}`;
}
// Every public page, for Google (/sitemap.xml). Each country shop is listed with its own product pages.
function sitemap(cat) {
  const today = new Date().toISOString().slice(0, 10), urls = new Set();
  const add = (u) => urls.add(SITE + u);
  add("/");
  const shops = [null, ...Object.values(REGIONS)];
  for (const R of shops) {
    const pre = R ? R.pre : "/uk", c = R ? regionCatalog(cat, R) : cat;
    add(pre); add(pre + "/shop"); add(pre + "/gifts");
    for (const k of [...new Set(c.designs.map((d) => d.coll))]) add(pre + "/shop?c=" + k);
    add(pre + "/shop?c=ID");
    for (const d of c.designs) for (const t of Object.keys(d.garments)) add(pre + "/p/" + productSlug(d, t));
    for (const id of Object.keys(DIGITAL)) if (dShown(id)) add(pre + "/d/" + DIGITAL[id].slug);
  }
  for (const p of ["", "/look-busy", "/excuses", "/newsletter", "/spot", "/hoodini", "/paper", "/silent-night", "/aunt-doris", "/vote"]) add(HUB.path + p);
  for (const p of ["/terms", "/returns", "/privacy", "/contact"]) add(p);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...urls].map((u) => `<url><loc>${esc(u)}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`;
}
// Installable site (Barry's to-do, 30 Nov): the web app manifest, and a small service worker. Pages are fetched fresh
// whenever there's a connection (so the shop is never stale) and kept as a fallback for offline; the Escape Room
// games are saved on install so they work offline. Checkout, basket, downloads and APIs are never cached.
const MANIFEST = { name: "Introvert Here", short_name: "Introvert Here", description: "Clothing and distractions for introverts.", start_url: "/?source=app", scope: "/", display: "standalone", background_color: "#121211", theme_color: "#121211",
  icons: [{ src: "/s/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" }, { src: "/s/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }] };
const SW_JS = `const V='ih-v2',GAMES=['/uk/escape-room','/uk/escape-room/excuses','/uk/escape-room/look-busy','/uk/escape-room/spot','/uk/escape-room/paper','/uk/escape-room/silent-night','/uk/escape-room/aunt-doris'];
const NEVER=/^\\/(api|dl)\\/|\\/(basket|thanks)$|^\\/uk\\/escape-room\\/(aunt-doris|silent-night)\\/unlocked/;
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>Promise.all(GAMES.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||NEVER.test(u.pathname))return;
 const asset=/^\\/(s|p|v|m)\\/|\\.(png|jpg|webp)$/.test(u.pathname);
 if(asset){e.respondWith(caches.match(r).then(h=>h||fetch(r).then(res=>{if(res.ok&&u.pathname.indexOf('/v/')!==0){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res})));return}
 if(r.mode==='navigate'||(r.headers.get('accept')||'').includes('text/html')){e.respondWith(fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res}).catch(()=>caches.match(r).then(h=>h||caches.match(u.pathname).then(h2=>h2||new Response('<!doctype html><title>Offline</title><meta name=viewport content="width=device-width"><body style="background:#121211;color:#f2f0ea;font-family:sans-serif;padding:24px"><h1>You\\'re offline.</h1><p>Honestly, good for you. The Escape Room games still work: <a style="color:#fad00c" href="/uk/escape-room">go in</a>.</p>',{headers:{'Content-Type':'text/html'}})))))}});`;
// A page with no way into the shop or the rest of the site (Barry, 28 Nov): the answer checker for the printed Aunt Doris
// booklet, which is sold on Etsy. Etsy doesn't allow listings to send buyers off Etsy to shop elsewhere, so this page
// has the logo but no menu, no basket, no footer links and no Hoodini hunt.
function barePage(title, body, opts) {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="robots" content="noindex"><link rel="icon" href="/icon.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800${opts.font ? "&family=" + opts.font : ""}&display=swap" rel="stylesheet"><style>${STYLE}</style></head><body>
<main class="wrap" style="padding-top:18px">${body}</main>
<footer><div class="wrap"><p>Escape From Aunt Doris · © Introvert Here (Mosspit Studios). For your own use.</p>${STAMP ? `<p>Preview copy, updated ${esc(STAMP)}.</p>` : ""}</div></footer>
${opts.script ? `<script>${opts.script}</script>` : ""}</body></html>`;
}
const BASKET_JS = `
// The Escape Room's warning gate: links marked data-gate go to the room itself, and a first-time visitor is sent
// through the gate instead. Going through it once (or taking an express route) is remembered on their device.
(function(){var seen=false;try{seen=!!localStorage.getItem('ih_gate')}catch(e){seen=true}
 if(!seen&&location.pathname!=='/uk/escape-room/gate')[].forEach.call(document.querySelectorAll('a[data-gate]'),function(a){a.setAttribute('href','/uk/escape-room/gate')});
 [].forEach.call(document.querySelectorAll('a[data-express]'),function(a){a.addEventListener('click',function(){try{localStorage.setItem('ih_gate','1')}catch(e){}})})})();
var B={get:function(){try{return JSON.parse(localStorage.getItem('ih_basket')||'[]')}catch(e){return[]}},
set:function(b){try{localStorage.setItem('ih_basket',JSON.stringify(b))}catch(e){}B.count()},
count:function(){var n=B.get().reduce(function(a,i){return a+i.qty},0);var el=document.getElementById('bc');if(el)el.textContent=n}};B.count();`;

function countryPage(guess) {
  // Barry, 28 Nov: the countries with their own shop, then one "Everywhere else" that goes straight to Etsy.
  const opts = [["GB", "United Kingdom"], ["US", "United States"], ["CA", "Canada"], ["AU", "Australia"], ["NZ", "New Zealand"], ["XX", "Everywhere else"]];
  if (!opts.some(([c]) => c === guess)) guess = "XX";
  const order = opts.slice().sort((a, b) => (b[0] === guess) - (a[0] === guess));
  return page("Choose your country", `<img class="hero" src="/hero.jpg?v=${ASSET_V}" alt="Introvert Here: quiet humour for socially exhausted people"><div class="centre"><h1>Where are we sending it?</h1>
<p class="muted">Pick your country so we can show you the right prices and delivery.</p></div>
<div class="countries">${order.map(([c, n], i) => `<a class="btn ${i ? "ghost" : ""}" href="/country?c=${c}">${n}${c === "XX" ? " (on Etsy)" : ""}${i ? "" : " ✓"}</a>`).join("")}</div>
<p class="centre note">We remember your choice on this device. You can change it at the bottom of any page.</p>
<p class="centre" style="margin-top:22px">Not shopping? <a href="${HUB.path}">Hide in the Escape Room →</a></p>`, { noBasket: true });
}

function elsewherePage(c) {
  return page("Buy on Etsy", `<div class="centre"><h1>We don't post there directly yet</h1>
<p>Our own shop only delivers in the UK for now. Every design is also on Etsy, which delivers to you and handles any local tax and duties.</p>
<p><a class="btn" href="${ETSY_SHOP}" rel="noopener">Shop Introvert Here on Etsy →</a></p>
<p class="note"><a href="/?change=1">Choose a different country</a></p></div>`, { noBasket: true });
}

// Each banner is framed in its range logo's own colour (Barry, 20 Nov), so it reads as a sign on the wall, not a patch of it.
const FRAME = { ID: "#E2C07C", IH: "#f2f0ea", SH: "#a8cea8", PC: "#a7322d", OS: "#e1aa3b", EX: "#d9141b", IP: "#4a8fe7" };
function heroImg(coll) {
  if (coll && COLLECTIONS[coll] && coll !== "IH" && !COLLECTIONS[coll].plain) return `<div class="hero" style="--fc:${FRAME[coll] || FRAME.IH}"><img src="/hero-${coll}.jpg?v=${ASSET_V}" alt="${esc(COLLECTIONS[coll].name)}"></div>`;
  return `<div class="hero"><img src="/hero.jpg?v=${ASSET_V}" alt="Introvert Here: quiet humour for socially exhausted people"></div>`;
}
// The shop is product-led (Barry, 20 Nov): every garment is its own tile and its own page, and the gag is its name.
const TYPE_SLUG = { "T-SHIRT": "t-shirt", "LONG-SLEEVE": "long-sleeve", "SWEATSHIRT": "sweatshirt", "HOODIE": "hoodie", "AIRPODS-CASE": "airpods-case" };
const TYPE_PLURAL = { "T-SHIRT": "T-shirts", "LONG-SLEEVE": "Long sleeves", "SWEATSHIRT": "Sweatshirts", "HOODIE": "Hoodies", "AIRPODS-CASE": "AirPods cases" };
function productSlug(d, t) { return d.slug.slice(0, -d.id.length) + TYPE_SLUG[t] + "-" + d.id.toLowerCase(); }
// The shop shows 24 at a time with a "Show more" button (Barry, 21 Nov), so it stays manageable as the gags pile up.
// ?n= is how many are showing; the button adds the next 24 in place and updates the address, so going back to the
// shop from a product lands on the same spot. Without scripts the button is a plain link to the bigger page.
const SHOP_BATCH = 24;
function shopPage(cat, only, type, n, R) {
  if (!COLLECTIONS[only]) only = null;
  if (!TYPE_SLUG[type]) type = null;
  const present = [...new Set(cat.designs.map((d) => d.coll))];
  const link = (c, t) => "/uk/shop" + (c || t ? "?" + [c && "c=" + c, t && "t=" + t].filter(Boolean).join("&") : "");
  const tabs = `<nav class="tabs"><a href="${link(null, type)}" class="${only ? "" : "on"}">All ranges</a>${Object.entries(COLLECTIONS).filter(([k]) => present.includes(k)).map(([k, c]) => `<a href="${link(k, type)}" class="${only === k ? "on" : ""}">${esc(c.name)}</a>`).join("")}<a href="${XSU_HREF}">${esc(XSU.name)}</a></nav>`;
  const list = cat.designs.filter((d) => !only || d.coll === only);
  const types = cat.garmentOrder.filter((t) => list.some((d) => d.garments[t]));
  const kinds = `<nav class="tabs kinds"><a href="${link(only, null)}" class="${type ? "" : "on"}">Everything</a>${types.map((t) => `<a href="${link(only, t)}" class="${type === t ? "on" : ""}">${TYPE_PLURAL[t]}</a>`).join("")}</nav>`;
  // The .xsu tiles lead the full list, and count towards each batch of 24, so the rows always come out full (Barry, 4 Dec)
  const dc = !only && !type ? Object.keys(DIGITAL).filter(dShown).length : 0;
  const items = mixedItems(cat, list, type ? [type] : types), total = items.length + dc;
  n = Math.min(total, Math.max(SHOP_BATCH, Math.ceil((parseInt(n, 10) || 0) / SHOP_BATCH) * SHOP_BATCH));
  const tiles = items.map((it, k) => (k < n - dc ? tileHtml(it) : tileHtml(it).replace('<a class="tile"', '<a class="tile later" hidden'))).join("");
  const moreHref = (m) => link(only, type) + (only || type ? "&" : "?") + "n=" + m;
  // Bottom of the list (Barry, 21 Nov): on the right, the logo's three-dot window is the "Show more" button (an
  // ellipsis means there's more); on the left, "Retreat" takes you back up to the top. When everything is showing,
  // the dots go and the line says so.
  const END = "That’s everything. For now.";
  const more = total > SHOP_BATCH ? `<div class="more"><a class="mv ret" id="mret" href="#"><i><b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg></b></i><small>Retreat</small></a><span id="mcount">${total > n ? `${n} of ${total}` : END}</span>${total > n ? `<a class="mv dots" id="mbtn" href="${moreHref(n + SHOP_BATCH)}"><i><b><em></em><em></em><em></em></b></i><small>Show more</small></a>` : "<span></span>"}</div>` : "";
  const intro = only ? `<p class="muted">${esc(COLLECTIONS[only].line)}</p>` : `<p class="muted">Clothing for introverts, quiet people and the reluctantly sociable. Free UK delivery on everything.</p>`;
  return page(only ? COLLECTIONS[only].name : "Shop", `${heroImg(only)}<h1>${only ? esc(COLLECTIONS[only].name) : "The shop"}</h1>${intro}${tabs}${kinds}<div class="grid">${!only && !type ? digitalTiles(R) : ""}${tiles || '<p class="muted">Nothing here yet.</p>'}</div>${more}`, { coll: only, nav: "shop", script: total > SHOP_BATCH ? `
(function(){var b=document.getElementById('mbtn'),c=document.getElementById('mcount'),N=${n},T=${total},B=${SHOP_BATCH},busy=false,calm=false;
try{calm=matchMedia('(prefers-reduced-motion:reduce)').matches}catch(_){}
document.getElementById('mret').addEventListener('click',function(e){e.preventDefault();var t=document.querySelector('nav.tabs');scrollTo({top:t?Math.max(0,t.getBoundingClientRect().top+scrollY-12):0,behavior:calm?'auto':'smooth'})});
if(b)b.addEventListener('click',function(e){e.preventDefault();if(busy)return;busy=true;b.classList.add('busy');
 // the dots light up one after another for a moment, like someone typing, then the next 24 appear
 setTimeout(function(){var h=document.querySelectorAll('.grid .tile.later[hidden]');for(var k=0;k<B&&k<h.length;k++)h[k].hidden=false;N=Math.min(T,N+B);
  try{var u=new URL(location.href);u.searchParams.set('n',N);history.replaceState(null,'',u)}catch(_){}
  b.classList.remove('busy');busy=false;
  if(N>=T){c.textContent=${JSON.stringify(END)};var sp=document.createElement('span');b.replaceWith(sp);b=null}else{c.textContent=N+' of '+T;var u2=new URL(b.href,location.href);u2.searchParams.set('n',N+B);b.href=u2}},calm?0:900)})})();` : "" });
}
// One list per garment type, newest gag first. With several types they are dealt out in turn (tee, long sleeve,
// sweatshirt, hoodie, ...), each list starting a quarter of the way further on so neighbours are different gags.
function mixedItems(cat, list, types) {
  const per = types.map((t) => list.filter((d) => d.garments[t]).map((d) => ({ d, t })));
  if (per.length === 1) return per[0];
  const turned = per.map((l, k) => { const by = l.length ? Math.round((k * l.length) / per.length) % l.length : 0; return l.slice(by).concat(l.slice(0, by)); });
  const items = [];
  for (let i = 0; turned.some((l) => i < l.length); i++) turned.forEach((l) => { if (i < l.length) items.push(l[i]); });
  return items;
}
function tileHtml({ d, t }) {
  const g = d.garments[t], img = g.tile || (g.images[0] || {}).thumb || "";
  const varies = g.variants.some((v) => v.price !== g.priceFrom);
  // In Person tiles carry a name-badge sticker (Barry, 24 Nov): the "Hello, my name is" kind, in the range's blue.
  const badge = g.personal ? `<span class="nbadge" aria-label="Personalised with your name"><b>Hello</b><i>my name is</i><em>YOU</em></span>` : "";
  return `<a class="tile" style="--fc:${FRAME[d.coll] || FRAME.IH}" href="/uk/p/${productSlug(d, t)}">${badge}<img loading="lazy" src="${esc(img)}" alt="${esc(d.title + " " + g.label)}"><div class="cap"><div><b>${esc(d.title)}</b><span>${esc(g.label)}</span><span>${varies ? "from " : ""}${money(g.priceFrom)}</span></div><img class="rl" loading="lazy" src="/logo-${d.coll}.png?v=${ASSET_V}" alt="${esc((COLLECTIONS[d.coll] || {}).name || "")}"></div></a>`;
}

// ---------------- Google Shopping product feed (/google-products.xml) ----------------
// Free product listings on Google (Barry, 22 Nov). Google Merchant Center reads this list; it's built from the
// catalogue, so every new garment appears by itself. One item per colour and size, grouped by garment; each links to
// the product page with that colour and size already chosen, so the price Google shows is the price on the page.
// In Person is left out (each one needs the buyer's name). Delivery is free in the UK.
function googleFeed(cat, origin) {
  const x = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const abs = (u) => (u && u.startsWith("/") ? origin + u : u);
  const items = [];
  for (const d of cat.designs) {
    if (d.coll === "IP") continue;
    const coll = (COLLECTIONS[d.coll] || COLLECTIONS.IH).name.replace(/[.…]+$/, "");
    const gag = String(d.text || "").replace(/^[.…\s]+/, "").replace(/\s*\n+\s*/g, " ").trim();
    for (const t of cat.garmentOrder) {
      const g = d.garments[t]; if (!g) continue;
      const desc = `“${gag}” ${g.label} from the ${coll} range by Introvert Here. ` + String(g.features || "").replace(/•\s*/g, "").replace(/\n+/g, ". ").replace(/\.\./g, ".").replace(/([^.])\s*$/, "$1.") + " Printed to order. Free UK delivery.";
      for (const v of g.variants) {
        const pics = g.images.filter((i) => i.colour === v.colour).map((i) => abs(i.url));
        const img = pics[0] || abs((g.images[0] || {}).url || g.tile);
        if (!img) continue;
        items.push(`<item><g:id>${x(g.code + "-" + v.id)}</g:id><g:item_group_id>${x(g.code)}</g:item_group_id>
<title>${x(`${d.title} ${g.label}, ${v.colour}, ${v.size}`.slice(0, 150))}</title><description>${x(desc.slice(0, 4900))}</description>
<link>${x(origin + "/uk/p/" + productSlug(d, t) + "?colour=" + encodeURIComponent(v.colour) + "&size=" + encodeURIComponent(v.size))}</link>
<g:image_link>${x(img)}</g:image_link>${pics.slice(1, 6).map((u) => `<g:additional_image_link>${x(u)}</g:additional_image_link>`).join("")}
<g:availability>in_stock</g:availability><g:price>${(v.price / 100).toFixed(2)} GBP</g:price><g:brand>Introvert Here</g:brand><g:condition>new</g:condition><g:identifier_exists>no</g:identifier_exists>
<g:google_product_category>${t === "HOODIE" || t === "SWEATSHIRT" ? "1604" : "212"}</g:google_product_category><g:product_type>${x(coll + " > " + g.label)}</g:product_type>
<g:gender>unisex</g:gender><g:age_group>adult</g:age_group><g:color>${x(v.colour)}</g:color><g:size>${x(v.size)}</g:size><g:size_system>UK</g:size_system>
<g:shipping><g:country>GB</g:country><g:price>0.00 GBP</g:price></g:shipping></item>`);
      }
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Introvert Here</title><link>${x(origin)}/uk</link><description>Clothing for introverts, quiet people and the reluctantly sociable.</description>\n${items.join("\n")}\n</channel></rss>`;
}

// ---------------- Christmas (Barry, 22 Nov) ----------------
// The gift guide (/uk/gifts) and the order-by notice. The dates are provisional: Printify publishes no UK Christmas
// cut-offs, so they allow a week's printing and Royal Mail's last posting days for UK-printed garments, and longer for
// long sleeves, which are printed abroad. Change them here. The notice shows across the site from XMAS.from (on the
// preview always), and after the last date says it's too late. It disappears after Christmas Day.
const XMAS = { from: "2026-11-27", uk: "2026-12-11", abroad: "2026-12-05", end: "2026-12-25" };
const XMAS_FOR = [   // picked by Barry's gag codes; anything not in the catalogue is skipped. A draft for Barry.
  ["For the colleague who’d rather be on mute", ["PC-00001", "PC-00004", "PC-00003", "PC-00002", "PC-00005"]],
  ["For the friend who always cancels", ["IH-00010", "IH-00012", "IH-00014", "IH-00011", "IH-00003"]],
  ["For the one who’d rather be reading", ["OS-00008", "OS-00067"]],
  ["For the quiet one who’s had quite enough", ["IH-00015", "IH-00006", "SH-00001", "SH-00003", "IH-00001"]],
  ["For someone you love. Quietly.", ["IH-00008", "SH-00002", "IH-00004"]],
];
// The Christmas logo (brand-logos/christmas/) replaces the normal one in the header from XMAS.from to XMAS.end.
function xmasOn() { const t = new Date().toISOString().slice(0, 10); return t <= XMAS.end && (!!STAMP || t >= XMAS.from); }
function xmasDay(d) { const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]; const [y, mo, da] = d.split("-").map(Number); return da + " " + m[mo - 1]; }
function xmasNotice(full) {
  const today = new Date().toISOString().slice(0, 10);
  if (today > XMAS.end || (!STAMP && today < XMAS.from)) return "";
  if (today > XMAS.uk) return `<div class="xn"><b>Too late for Christmas.</b> Perfect for avoiding New Year.</div>`;
  const ls = today > XMAS.abroad ? " Long sleeves are now too late." : full ? ` Long sleeves by <b>${xmasDay(XMAS.abroad)}</b> (they’re printed abroad).` : "";
  return `<div class="xn">Order by <b>${xmasDay(XMAS.uk)}</b> for Christmas delivery.${ls}${full ? "" : ` <a href="/uk/gifts">Gift guide →</a>`}</div>`;
}
function giftsPage(cat) {
  const by = Object.fromEntries(cat.designs.map((d) => [d.id, d]));
  const types = cat.garmentOrder;
  const pick = (list, ts, n) => mixedItems(cat, list, ts.filter((t) => list.some((d) => d.garments[t]))).slice(0, n);
  const row = (title, line, items, more) => items.length ? `<section class="strip"><div class="sh"><h2>${title}</h2>${more || ""}</div>${line ? `<p class="muted" style="margin:-8px 0 16px">${line}</p>` : ""}<div class="grid four">${items.map(tileHtml).join("")}</div></section>` : "";
  const notIP = cat.designs.filter((d) => d.coll !== "IP"), ip = cat.designs.filter((d) => d.coll === "IP");
  const fors = XMAS_FOR.map(([t, ids]) => row(t, "", pick(ids.map((i) => by[i]).filter(Boolean), types, 4))).join("");
  return page("Christmas gifts for introverts", `${xmasNotice(true)}<h1 style="margin-top:22px">Gifts for the introvert who’d rather not open them in front of you</h1>
<p class="muted lead">Clothing that says it, so they don’t have to. Free UK delivery on everything. Wrap it, hand it over, leave the room.</p>
${row("Stocking fillers", "T-shirts, from £25.99.", pick(notIP, ["T-SHIRT"], 4), `<a href="/uk/shop?t=T-SHIRT">All T-shirts <i>→</i></a>`)}
${row("Something to hide in", "Sweatshirts and hoodies. Hood up, world off.", pick(notIP, ["HOODIE", "SWEATSHIRT"], 4), `<a href="/uk/shop?t=HOODIE">All hoodies <i>→</i></a>`)}
${row("With their name on", "In Person: their name, printed, so they never have to say it again.", pick(ip, types, 4), `<a href="/uk/shop?c=IP">In Person <i>→</i></a>`)}
${fors}
<section class="strip"><div class="sh"><h2>Not sure?</h2></div><p class="muted">Every design comes in four garments and most come in several colours. Unworn items can be returned within 30 days (except personalised ones). Or let them choose: <a href="/uk/shop">send them the shop</a> and pretend it was your idea.</p></section>`, { nav: "shop", noXmas: true, desc: "Christmas gifts for introverts, quiet people and the reluctantly sociable. Free UK delivery." });
}

// ---------------- front page and the hub ----------------
// One site, two halves of equal weight (Barry, 20 Nov): the shop, and a hub for introverts (phone toys for the bus
// queue, paper escape rooms, a vote on the next gag...). The hub's name and wording are placeholders for Barry.
const HUB = { path: "/uk/escape-room", name: "The Escape Room", short: "Escape Room",   // Barry's name for it (21 Nov)
  logo: "/logo-ER.png?v=6",   // the stacked logo with its DO NOT ENTER door hanger (brand-logos/escape-room/)
  line: "Salvation lies within.", cta: "Go undercover",   // was "Enter" (Barry, 2 Dec: pairs with "Go shopping")   // Barry's wording (21 Nov); "interaction distractions" is his phrase for what's inside
  things: [
    { name: "Look Busy", line: "A very important screen for your phone. Nobody interrupts a person with 3 unread messages from Work.", href: "/uk/escape-room/look-busy" },
    { name: "The Excuse Generator", line: "One tap. One watertight reason you can't make it.", href: "/uk/escape-room/excuses" },
  ] };
// The doors' pictures. Each door can hold several and fades through them, starting somewhere different on every visit.
// Site pictures (not product photos) live in R2 under site/<name>.jpg, served at /s/<name>.jpg; copies in shop/assets/site/.
// Shop door: an introvert hiding in the scenery of a shop. Hub door: someone mid-escape from a party by a ridiculous
// route. (Barry's pictures, 21 Nov; he wants one clear idea, fully committed, deadpan, dark clothes.)
const DOOR = {
  shop: ["mannequins", "clothes-rail", "jumper-shelf", "teddy-bears", "tent"].map((n) => "/s/shop-" + n + ".jpg"),   // Barry's picks
  hub: ["dog-flap", "lawn-crawl", "bathroom-window", "buffet-table", "bedsheets"].map((n) => "/s/escape-" + n + ".jpg") };   // the lengths people go to
const SITE_V = "1";
// How far down each picture the face is, for the wide banner on the hub page (which shows only a band of the picture).
const FOCUS = { "escape-dog-flap": 39, "escape-lawn-crawl": 32, "escape-bathroom-window": 2, "escape-buffet-table": 23, "escape-bedsheets": 17 };
// The pictures of one door, in a fresh order each time; only the first is loaded straight away.
function doorPics(list) {
  const a = list.slice(), by = Math.floor(Math.random() * a.length), turned = a.slice(by).concat(a.slice(0, by));
  return turned.map((u, i) => { const f = FOCUS[u.split("/").pop().replace(".jpg", "")];
    return `<img ${i ? "data-src" : "src"}="${u}?v=${SITE_V}" class="pic${i ? "" : " on"}"${f == null ? "" : ` style="--fy:${f}%"`} alt="">`; }).join("");
}
function hubCards() {
  return HUB.things.map((x) => `<${x.href ? `a href="${x.href}"` : "div"} class="thing"><span class="tag">${x.soon ? "Coming soon" : "Open"}</span><b>${esc(x.name)}</b><span>${esc(x.line)}</span></${x.href ? "a" : "div"}>`).join("");
}
function frontPage(cat) {
  const types = cat.garmentOrder.filter((t) => cat.designs.some((d) => d.garments[t]));
  const newest = mixedItems(cat, cat.designs, types).slice(0, 4).map(tileHtml).join("");
  const present = new Set(cat.designs.map((d) => d.coll));
  const ranges = Object.entries(COLLECTIONS).filter(([k]) => present.has(k)).map(([k, c]) => `<a style="--fc:${FRAME[k] || FRAME.IH}" href="/uk/shop?c=${k}"><span class="lg"><img loading="lazy" src="/logo-${k}.png?v=${ASSET_V}" alt="${esc(c.name)}"></span><b>${esc(c.name)}</b><span>${esc(RANGE_SHORT[k] || "")}</span></a>`).join("");
  const door = (href, pics, label, title, line, cta, badge, gate) => `<div class="door${badge ? " er" : ""}"><span class="fi">${doorPics(pics)}<span class="shade"></span>${badge ? `<img class="badge" src="${badge}" alt="">` : ""}<a class="hit" href="${href}"${gate ? " data-gate" : ""} aria-label="${title}"></a><span class="in"><span class="kicker">${label}</span><b>${title}</b><span class="say">${line}</span><span class="drow"><span class="go">${cta} <i>→</i></span>${gate ? `<a class="xp" href="${href}" data-express>Express route (no flashing) <i>→</i></a>` : ""}</span></span></span></div>`;
  // No banner here (Barry, 21 Nov): one line of type, so the two doors are the first thing on the page.
  // The site's one-line mission statement (Barry, 21 Nov).
  return page("Everything you need to be left the hell alone", `<p class="strap">Everything you need to be left the hell alone.</p>
<section class="doors">
${door("/uk/shop", DOOR.shop, "Wear it", "The Shop", "Clothing that says it, so you don’t have to.", "Go shopping")}
${door(HUB.path, DOOR.hub, "Hide in it", esc(HUB.name), esc(HUB.line), HUB.cta, HUB.logo, true)}
</section>
${STAMP || new Date().toISOString().slice(0, 10) >= XMAS.from && new Date().toISOString().slice(0, 10) <= XMAS.end ? `<a class="xgift" href="/uk/gifts"><b>The Christmas gift guide</b><span>For the introvert who’d rather not open presents in front of you →</span></a>` : ""}
<section class="strip"><div class="sh"><h2>New in the shop</h2><a href="/uk/shop">See everything <i>→</i></a></div><div class="grid four">${newest}</div></section>
<section class="strip"><div class="sh"><h2>Interaction distractions</h2><a href="${HUB.path}" data-gate>Into ${esc(HUB.name)} <i>→</i></a></div><div class="things">${hubCards()}</div></section>
<section class="strip"><div class="sh"><h2>Find your range</h2><a href="/uk/shop">All ranges <i>→</i></a></div><div class="ranges">${ranges}</div></section>`, { nav: "home", script: DOOR_JS });
}
// Doors with more than one picture fade to the next every few seconds (the two doors out of step), unless the visitor
// has asked their device for less motion. The next picture is fetched just before it is needed.
const DOOR_JS = `
(function(){if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 [].forEach.call(document.querySelectorAll('.door'),function(d,n){var p=d.querySelectorAll('img.pic');if(p.length<2)return;var i=0;
  function load(k){var im=p[k%p.length];if(!im.src&&im.dataset.src)im.src=im.dataset.src;return im}
  function next(){var nx=load(i+1);if(!nx.complete||!nx.naturalWidth){setTimeout(next,600);return}
   p[i%p.length].classList.remove('on');i++;nx.classList.add('on');load(i+1);setTimeout(next,6500)}
  setTimeout(function(){load(1);setTimeout(next,2000)},3500+n*2200)})})();`;
// ---------------- interaction distractions ----------------
// The first two things in the Escape Room. All the wording below is a first draft for Barry to edit.

// Look Busy: a full-screen, very important-looking phone screen to stare at while someone decides not to talk to you.
// Tap anywhere for the next one. It is its own bare page (no site header), because it has to pass for the real thing
// at a glance. Everything on it is made up and generic; it copies no real app.
const BUSY = {
  mail: [["Head Office", "URGENT: re: re: fwd: re: the thing"], ["Compliance", "Action required: confirm you have seen this"], ["The Team", "Per my last email"],
    ["IT Helpdesk", "Quick question (47 attachments)"], ["Facilities", "Following up on my follow-up"], ["Calendar", "Reminder: your reminder"],
    ["Head Office", "Can you jump on a call?"], ["Finance", "FINAL_final_v7_ACTUAL.xlsx"], ["The Team", "Do you have five minutes? (It will not be five minutes)"],
    ["Compliance", "Mandatory: please acknowledge the acknowledgement"], ["Head Office", "Did you get my email about my message?"], ["Calendar", "Meeting moved. Again."]],
  chat: ["Are you free?", "Quick one", "It can’t wait", "Did you see my email?", "The one about my message", "Calling you now", "Actually, can you call me", "URGENT", "Ignore that", "No, don’t ignore that"],
  sync: ["Syncing 4,812 items", "Reconciling the figures", "Uploading the big file", "Verifying the verification", "Backing up the backup"],
};
// The noticeboard (Barry, 25 Nov): the MailerLite sign-up form (form jF2XBx). MailerLite's own script draws the form
// into the div; it needs the account number from MailerLite's embed code (Forms > the form > Embed > JavaScript snippet).
const ML_ACCOUNT = "2825119";
const ML_FORM = "jF2XBx";
function newsletterPage() {
  // MailerLite draws its form white; these rules repaint it in the Escape Room's colours (dark, cream text, yellow button).
  const mlCss = `<style>#nlf #nlf2 .ml-embedded,#nlf #nlf2 .ml-embedded *{font-family:Montserrat,sans-serif!important}
#nlf #nlf2 .ml-embedded .ml-form-embedContainer,#nlf #nlf2 .ml-embedded .ml-form-embedWrapper,#nlf #nlf2 .ml-embedded .ml-form-embedBody,#nlf #nlf2 .ml-embedded .ml-form-successBody,#nlf #nlf2 .ml-embedded .ml-form-align-center,#nlf #nlf2 .ml-embedded form{background:transparent!important;background-color:transparent!important;border:0!important;box-shadow:none!important;width:100%!important;max-width:100%!important}
#nlf #nlf2 .ml-embedded .ml-form-embedBody,#nlf #nlf2 .ml-embedded .ml-form-successBody{padding:6px 0 0!important}
#nlf #nlf2 .ml-embedded h4,#nlf #nlf2 .ml-embedded p,#nlf #nlf2 .ml-embedded span,#nlf #nlf2 .ml-embedded label,#nlf #nlf2 .ml-embedded li{color:#f6efe0!important}
#nlf #nlf2 .ml-embedded .ml-form-embedPermissions p,#nlf #nlf2 .ml-embedded .ml-form-embedPermissions span,#nlf #nlf2 .ml-embedded .ml-form-recaptcha + p{color:#b8b0a3!important;font-size:12px!important}
#nlf #nlf2 .ml-embedded input[type=email],#nlf #nlf2 .ml-embedded input[type=text]{background:#141412!important;background-color:#141412!important;color:#f6efe0!important;border:2px solid #f6efe0!important;border-radius:10px!important;font-size:16px!important;padding:12px 14px!important;height:auto!important;box-shadow:none!important}
#nlf #nlf2 .ml-embedded input::placeholder{color:#9b9488!important}
#nlf #nlf2 .ml-embedded button,#nlf #nlf2 .ml-embedded .primary{background:#fad00c!important;background-color:#fad00c!important;color:#141412!important;border:0!important;border-radius:10px!important;font-weight:800!important;font-size:16px!important;padding:12px 18px!important;height:auto!important;box-shadow:none!important}
#nlf #nlf2 .ml-embedded button:hover{background:#ffe04a!important}</style>`;
  const form = ML_ACCOUNT ? `${mlCss}<div class="ml-embedded" data-form="${ML_FORM}"></div>` : `<p class="note">The sign-up form is being pinned up. Come back soon.</p>`;
  return page("Minimal Contact", `<div class="nlb" id="nlf"><section class="box" id="nlf2"><h1>Minimal contact</h1>${form}
<div class="hello" id="hello" hidden><p class="step">Your 5% off</p><p class="vcode" style="margin:6px 0"><span id="hcode"></span></p><p class="note" id="hnote">Use it at checkout on your first order of £25 or more, within 30 days. One use.</p></div>
<p class="note">We only email people who sign up. See our <a href="/privacy">privacy notice</a>.</p></section><p class="note"><a href="${HUB.path}">← Back to the room</a></p></div>`,
    { nav: "hub", desc: "Minimal contact: the Introvert Here newsletter. Occasional, quiet, and easy to leave.", script: ML_ACCOUNT ? `(function(w,d,e,u,f,l,n){w[f]=w[f]||function(){(w[f].q=w[f].q||[]).push(arguments)},l=d.createElement(e),l.async=1,l.src=u,n=d.getElementsByTagName(e)[0],n.parentNode.insertBefore(l,n)})(window,document,'script','https://assets.mailerlite.com/js/universal.js','ml');ml('account','${ML_ACCOUNT}');
// the 5% the form promises (Barry, 25 Nov): once MailerLite shows its "thanks" message, fetch a one-off code (first order only)
(function(){var K='ih_hello',box=document.getElementById('hello');function show(o){if(!o||!o.code){if(o&&o.full){document.getElementById('hcode').textContent='All gone this month';document.getElementById('hnote').textContent='We’ve given out this month’s codes. Your newsletter will have the next offer.';box.hidden=false}return}document.getElementById('hcode').textContent=o.code;if(o.sample)document.getElementById('hnote').textContent='Preview copy: real codes start on launch day.';box.hidden=false}
 var prev=null;try{prev=JSON.parse(localStorage.getItem(K)||'null')}catch(_){}if(prev)show(prev);var asked=!!prev;
 var t=setInterval(function(){var ok=document.querySelector('.ml-embedded .ml-form-successBody');if(!ok||asked||!ok.offsetParent)return;asked=true;clearInterval(t);
  fetch('/api/reward',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'hello'})}).then(function(r){return r.json()}).then(function(o){if(o.code){try{localStorage.setItem(K,JSON.stringify({code:o.code,sample:o.sample}))}catch(_){}}show(o)}).catch(function(){})},600)})();` : "" });
}
function lookBusyPage() {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Look Busy | ${SHOP_NAME}</title><meta name="description" content="A very important screen for your phone. Nobody interrupts a person with 3 unread messages from Work."><link rel="icon" href="/icon.png">
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:#101114;color:#e9ebf0;font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
.scr{position:fixed;inset:0;display:none;flex-direction:column;padding:max(14px,env(safe-area-inset-top)) 0 0}.scr.on{display:flex}
.bar{display:flex;align-items:center;justify-content:space-between;padding:10px 18px 12px;border-bottom:1px solid #262830;font-weight:700;font-size:19px}
.bar small{font-weight:600;font-size:13px;background:#d1232b;color:#fff;border-radius:99px;padding:2px 9px;min-width:30px;text-align:center}
.x{position:fixed;left:8px;bottom:max(8px,env(safe-area-inset-bottom));z-index:9;color:#5d606b;font-size:12px;text-decoration:none;padding:8px}
.hint{position:fixed;left:50%;bottom:16%;transform:translateX(-50%);z-index:8;background:rgba(0,0,0,.82);color:#fff;padding:10px 16px;border-radius:99px;font-size:14px;white-space:nowrap;transition:opacity .8s;pointer-events:none}
/* inbox */
#mail .list{flex:1;overflow:hidden}
.row{display:grid;grid-template-columns:10px 1fr auto;gap:2px 10px;padding:12px 18px;border-bottom:1px solid #1d1f26;animation:in .45s ease}
.row i{grid-row:1/3;align-self:center;width:9px;height:9px;border-radius:50%;background:#3d8bff}
.row b{font-size:15px}.row time{font-size:12px;color:#8b8f9c}.row span{grid-column:2/4;font-size:14px;color:#aeb2bf;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* progress */
#sync{align-items:center;justify-content:center;text-align:center;padding:0 9vw}
#sync h1{font-size:clamp(20px,5.6vw,30px);margin:0 0 8px}#sync p{margin:0;color:#9aa0ad}
.track{width:100%;max-width:440px;height:12px;border-radius:99px;background:#23262e;margin:26px 0 12px;overflow:hidden}.track u{display:block;height:100%;width:3%;background:#3d8bff;border-radius:99px;transition:width 1.6s ease}
#sync em{font-style:normal;font-variant-numeric:tabular-nums;font-size:34px;font-weight:700}
#sync strong{display:block;margin-top:26px;color:#f0b429;font-size:14px;letter-spacing:.08em;text-transform:uppercase}#sync small{display:block;margin-top:8px;color:#9aa0ad;font-size:13px}
/* messages */
#chat .list{flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:8px;padding:14px 16px 54px;overflow:hidden}
.bub{align-self:flex-start;max-width:78%;background:#262a35;border-radius:18px 18px 18px 5px;padding:9px 14px;font-size:16px;animation:in .35s ease}
.typing{align-self:flex-start;background:#262a35;border-radius:18px;padding:12px 14px;display:flex;gap:5px}.typing b{width:7px;height:7px;border-radius:50%;background:#8b8f9c;animation:dot 1.2s infinite}.typing b:nth-child(2){animation-delay:.2s}.typing b:nth-child(3){animation-delay:.4s}
/* on a call */
#call{align-items:center;justify-content:center;text-align:center;background:#0c1512}
#call .av{width:112px;height:112px;border-radius:50%;background:#1f3a31;display:flex;align-items:center;justify-content:center;font-size:44px;font-weight:700;color:#8fd9bd;margin-bottom:22px}
#call h1{margin:0;font-size:30px}#call p{margin:6px 0 0;color:#8fb8a8}#call em{font-style:normal;font-variant-numeric:tabular-nums;font-size:22px;display:block;margin-top:18px}
#call .btns{display:flex;gap:26px;margin-top:44px}#call .btns b{width:62px;height:62px;border-radius:50%;background:#1b2622;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;color:#a9c9bd}#call .btns b.end{background:#c8232b;color:#fff}
/* security code */
#code{align-items:center;justify-content:center;text-align:center;padding:0 8vw}
#code p{margin:0;color:#9aa0ad}#code h1{font-size:clamp(44px,15vw,84px);letter-spacing:.08em;margin:14px 0;font-variant-numeric:tabular-nums}
#code small{color:#f0b429;font-size:15px}
@keyframes in{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}@keyframes dot{0%,60%,100%{opacity:.3}30%{opacity:1}}
@media(prefers-reduced-motion:reduce){.row,.bub{animation:none}.typing b{animation:none;opacity:.7}.track u{transition:none}}
</style></head><body>
<section class="scr on" id="mail"><div class="bar">Inbox <small id="mc">37</small></div><div class="list" id="ml"></div></section>
<section class="scr" id="sync"><h1 id="st"></h1><p>Step 3 of 9</p><div class="track"><u id="sb"></u></div><em id="sp">3%</em><strong>Do not interrupt</strong><small>Do not switch off your device</small></section>
<section class="scr" id="chat"><div class="bar">Work <small id="cc">3</small></div><div class="list" id="cl"></div></section>
<section class="scr" id="call"><div class="av">HO</div><h1>Head Office</h1><p>On a call · muted</p><em id="ct">14:22</em><div class="btns"><b>Mute</b><b>Keypad</b><b class="end">End</b></div></section>
<section class="scr" id="code"><p>Your security code</p><h1 id="cd">482 913</h1><small>Expires in <span id="ce">0:29</span>. Do not share it. Do not look up.</small></section>
<a class="x" href="${HUB.path}">Exit</a><div class="hint" id="hint">Tap for a different excuse</div>
<script>
var D=${JSON.stringify(BUSY).replace(/</g, "\\u003c")};
function $(i){return document.getElementById(i)}
function pick(a){return a[Math.floor(Math.random()*a.length)]}
var order=['mail','sync','chat','call','code'],at=0,timers=[];
function every(ms,f){timers.push(setInterval(f,ms))}
function stop(){timers.forEach(clearInterval);timers=[]}
function row(m,t){return '<div class="row"><i></i><b>'+m[0]+'</b><time>'+t+'</time><span>'+m[1]+'</span></div>'}
var run={
 mail:function(){var n=37,L=$('ml'),k=0;L.innerHTML=D.mail.slice(0,7).map(function(m,i){return row(m,i?i*3+' min':'now')}).join('');$('mc').textContent=n;
  every(3400,function(){k++;n++;$('mc').textContent=n;L.insertAdjacentHTML('afterbegin',row(D.mail[(6+k)%D.mail.length],'now'));if(L.children.length>12)L.lastChild.remove()})},
 sync:function(){var p=3;$('st').textContent=pick(D.sync);$('sb').style.width='3%';$('sp').textContent='3%';
  // Creeps up to 99% and stalls there for good, now and then slipping back to 98% (Barry, 21 Nov): true to life, and
  // it explains why you are still staring at it ten minutes later.
  var t=0,stuck=false;every(1700,function(){if(!stuck){p=Math.min(99,p+(99-p)*0.06+0.3);stuck=p>=99}else{t++;p=t%7===5||t%7===6?98:99}$('sb').style.width=p+'%';$('sp').textContent=Math.floor(p)+'%'})},
 chat:function(){var L=$('cl'),n=3,k=3;L.innerHTML=D.chat.slice(0,3).map(function(t){return '<div class="bub">'+t+'</div>'}).join('')+'<div class="typing"><b></b><b></b><b></b></div>';$('cc').textContent=n;
  every(3000,function(){var t=L.lastChild;t.insertAdjacentHTML('beforebegin','<div class="bub">'+D.chat[k%D.chat.length]+'</div>');k++;n++;$('cc').textContent=n;if(L.children.length>9)L.firstChild.remove()})},
 call:function(){var s=14*60+22;function show(){$('ct').textContent=Math.floor(s/60)+':'+('0'+s%60).slice(-2)}show();every(1000,function(){s++;show()})},
 code:function(){var s=29;function fresh(){var a=String(100+Math.floor(Math.random()*900)),b=String(100+Math.floor(Math.random()*900));$('cd').textContent=a+' '+b;s=29}
  fresh();every(1000,function(){s--;if(s<0)fresh();$('ce').textContent='0:'+('0'+s).slice(-2)})}
};
function show(i){stop();at=(i+order.length)%order.length;order.forEach(function(id,k){$(id).classList.toggle('on',k===at)});run[order[at]]()}
document.addEventListener('click',function(e){if(e.target.closest('.x'))return;show(at+1);$('hint').style.opacity=0});
setTimeout(function(){$('hint').style.opacity=0},3800);
show(Math.floor(Math.random()*order.length));
</script></body></html>`;
}

// The Excuse Generator: one tap, one completely absurd reason not to go.
// Barry's own (25 Nov, replacing his first 40). His rule: they must be absolutely absurd.
const EXCUSES = [
  "I’M DEFROSTING THE VICAR.",
  "MY NAN’S GOT INTO THE WALLS AGAIN.",
  "THE BADGER’S ASKED ME TO BE HIS ALIBI.",
  "THE PRAWNS HAVE CALLED AN EMERGENCY MEETING.",
  "MY SCARECROW NEEDS A LIFT TO WORK.",
  "I’M EXPECTING A CEASEFIRE FROM THE GEESE.",
  "THE SQUID CAN’T FASTEN HER BRA.",
  "I’VE DOUBLE-BOOKED THE EXORCIST.",
  "MY SHADOW’S HAVING ITS WISDOM TEETH OUT.",
  "THE FERRET’S RENEWING HIS VOWS.",
  "I’M THE DESIGNATED DRIVER FOR A SWARM OF BEES.",
  "MY CLONE’S DEMANDING A PATERNITY TEST.",
  "I CAN’T LEAVE WHILE THE PUFFER FISH IS STILL MARINATING.",
  "I’M CREOSOTING THE HAMSTER.",
  "MY GRAN’S BEEN RECALLED.",
  "THE LLAMA’S BRIDESMAIDS HAVE PULLED OUT.",
  "I’VE GOT TO PICK MY DAD UP FROM THE TAXIDERMIST.",
  "THE EELS NEED UNTANGLING.",
  "I’M GRAVY BOAT CAPTAIN THIS WEEK.",
  "MY ELBOWS HAVE FILED FOR SEPARATE CUSTODY.",
  "THE TORTOISE HAS LOCKED HERSELF OUT.",
  "I’M CHAPERONING THE MOTH TO A LAMPSHADE.",
  "MY AUNT’S COME BACK AS A GERBIL.",
  "THE GOLDFISH HAS BEEN SELECTED FOR A LINE-UP.",
  "THE PENGUIN’S TROUSERS NEED TAKING UP.",
  "I’M WAITING FOR MY SKELETON TO COOL.",
  "THE CARPET FITTER WON’T WORK WHILE THE FLOOR’S AWAKE.",
  "I’M COLLECTING MY UNCLE’S ASHES FROM THE DISCO.",
  "THE WALRUS NEEDS SOMEONE TO HOLD THE LADDER.",
  "MY REFLECTION’S REFUSING TO COME HOME.",
  "I’M PINNING NAME LABELS ONTO THE WASPS.",
  "THE OSTRICH HAS SWALLOWED THE BABYSITTER.",
  "I’VE GOT TO TURN MY GRAN HALFWAY THROUGH.",
  "I’M WAITING FOR THE ANAESTHETIST TO DO THE HEDGE.",
  "MY GHOST’S GOT SOMETHING STUCK IN HIS ZIP.",
  "THE HIPPO NEEDS HELP GETTING OUT OF HER WEDDING DRESS.",
  "I’M WAITING FOR THE COUNCIL TO EMPTY MY UNCLE.",
  "MY SKELETON’S LOCKED ITSELF IN THE CAR.",
  "I’M HOLDING THE TORCH WHILE THE MOLES REWIRE.",
  "THE SWAN’S ANKLE TAG NEEDS CHARGING.",
  "MY GRAN’S STUCK ON THE SPIN CYCLE.",
  "THE WARDROBE WON’T GIVE MY HUSBAND BACK.",
  "I’M HELPING THE CENTIPEDE BREAK IN HIS NEW SHOES.",
  "MY GRAN’S TRACKING COLLAR SAYS SHE’S IN COLOMBIA.",
  "I’M WAITING FOR THE LOCKSMITH TO OPEN THE CABBAGE.",
  "I’VE GLUED MYSELF TO THE WRONG PROTEST.",
  "THE BAT’S DENTURES HAVE FALLEN BEHIND THE FREEZER.",
  "I’M HANDING MY ACCOUNTANT OVER TO HIS NEW OWNERS.",
  "THE GARDEN GNOME’S BARRICADED HIMSELF IN THE SHED.",
  "I’VE GOT TO SIGN FOR A HORSE.",
  "MY TROUSERS ARE BEING QUESTIONED SEPARATELY.",
  "THE WOODLICE NEED ME TO REACH SOMETHING.",
  "THE TOOTH FAIRY’S ASKED ME TO IDENTIFY SOME REMAINS.",
  "I’M WAITING FOR THE BAILIFFS TO FINISH WITH THE TRAMPOLINE.",
  "MY LAWN’S FAILED ITS BACKGROUND CHECK.",
  "THE FUNERAL DIRECTOR’S LOST MY LOYALTY CARD.",
  "I’M SUPERVISING A PRISONER EXCHANGE BETWEEN THE HEDGES.",
  "THE BOUNCY CASTLE’S STILL GOT MY DENTIST IN IT.",
  "I’M WAITING FOR THE TREE SURGEON TO SCRUB IN.",
  "THE HOMING PIGEON’S PUT ME DOWN AS NEXT OF KIN.",
  "MY NAN’S BEEN CLAMPED.",
  "I’M WAITING FOR THE NEGOTIATOR TO TALK THE SOUFFLÉ DOWN.",
  "THE ALPACA NEEDS ME TO WORK THE SHREDDER.",
  "I’VE GOT TO TAKE THE WITNESS PROTECTION PEOPLE OFF SPEAKERPHONE.",
  "I’M HOLDING THE FUNNEL WHILE MY DAD MOULTS.",
  "MY DECOY’S STARTING TO SUSPECT.",
  "I’M WAITING FOR THE COBBLER TO REMOVE MY ANKLE MONITOR.",
  "THE RACCOON NEEDS A SECOND SIGNATURE ON THE CHEQUE.",
  "I’M WAITING FOR MY BROTHER TO FINISH PUPATING.",
  "THE AUCTIONEER’S ALREADY STARTED ON MY HUSBAND.",
  "I’VE GOT TO RETURN THE RENTAL OWL.",
  "I’M WAITING FOR THE GAS MAN TO RELIGHT THE DRAGON.",
  "THE WASHING MACHINE’S REJECTED MY BLOOD TYPE.",
  "I’M PUTTING THE LITTLE SOCKS ON THE CHAIR LEGS.",
  "THE GOAT WON’T SIGN UNTIL HIS SOLICITOR GETS HERE.",
  "I’M WAITING FOR THE NOTARY TO CERTIFY MY TAIL.",
  "MY GRAN’S LOST HER PLACE IN THE CONGA.",
  "I’M TAKING THE LEOPARD TO HAVE HIS SPOTS REALIGNED.",
  "I’VE GOT TO HELP THE BURGLAR WITH HIS TWO-FACTOR AUTHENTICATION.",
  "I’M WAITING FOR THE STUNT DOUBLE TO FINISH MY BATH.",
  "THE HEDGEHOG’S CAUGHT HIS CARDIGAN ON HIMSELF.",
  "I’M WAITING FOR THE PARROT TO FINISH MY VICTIM IMPACT STATEMENT.",
  "THE CAMEL’S GOT HIS HUMP CAUGHT IN THE CAT FLAP.",
  "I’VE GOT TO COLLECT MY TEETH FROM LOST PROPERTY.",
  "THE ESTATE AGENT’S SHOWING SOMEONE ROUND MY TORTOISE.",
  "MY KIDNAPPER’S WORKING FROM HOME.",
  "I’M HOLDING THE BAG WHILE THE SQUIRREL REVERSES.",
  "THE PIANO TUNER’S FOUND A NEST.",
  "THE CROCODILE NEEDS ME TO UNZIP HIM.",
  "I’M WAITING FOR THE COURIER TO SCAN MY GRAN.",
  "THE DEER’S ANTLERS ARE STILL IN THE DISHWASHER.",
  "I’M WITNESSING THE SNAIL’S ATTEMPT AT A THREE-POINT TURN.",
  "I’VE GOT TO KEEP THE DRAUGHT EXCLUDER SEDATED.",
  "THE PEACOCK NEEDS HELP FOLDING HIMSELF INTO THE TAXI.",
  "MY REPLACEMENT’S ARRIVED WITHOUT INSTRUCTIONS.",
  "I’VE GOT TO FETCH THE EMERGENCY STILTS.",
  "I’M KEEPING THE DRAWBRIDGE UP WHILE THE DUCKS REVERSE.",
  "MY KNEECAPS HAVE BEEN SENT TO DIFFERENT SORTING OFFICES.",
  "I’VE GOT TO PEEL THE PROTECTIVE FILM OFF MY STEPFATHER.",
  "THE OSTRICH WON’T LET ME CHANGE THE DUVET.",
  "I’M WAITING FOR THE MEERKATS TO FINISH MY HOUSE SURVEY.",
  "MY BUTLER’S BEEN ACCIDENTALLY VACUUM-PACKED.",
  "I’VE GOT TO PUT THE TRAFFIC WARDEN BACK IN HIS BOX.",
  "THE FLAMINGO NEEDS SOMEONE TO HOLD HER OTHER LEG.",
  "I’VE GOT TO STOP MY NAN ANSWERING THE BABY MONITOR.",
  "THE VENTRILOQUIST’S DUMMY’S ASKED FOR A PRIVATE WORD.",
  "I’M WAITING FOR THE SPIDER TO FINISH LACING MY BOOTS.",
  "MY GODMOTHER’S STUCK IN THE COIN RETURN.",
  "THE PELICAN NEEDS ME TO CHECK HIS HAND LUGGAGE.",
  "I’VE GOT TO SAND DOWN MY BROTHER-IN-LAW.",
  "THE POLICE ARE DRAINING MY WATERBED.",
  "I’M HELPING THE SLOTH THROUGH A REVOLVING DOOR.",
  "MY STUNTMAN’S REFUSING TO MEET MY MOTHER.",
  "THE SNAKE’S GOT HIMSELF INTO A CHILDPROOF BOTTLE.",
  "I’M WAITING FOR THE REGISTRAR TO ANNUL MY ADOPTION BY THE DUCKS.",
  "THE HOT-AIR BALLOON WON’T RELEASE MY CLEANER.",
  "I’M WAITING FOR THE FIRE BRIGADE TO UNFOLD MY FATHER.",
  "THE MAGPIE’S ASKED ME TO PAWN SOMETHING DISCREETLY.",
  "MY GODFATHER’S NOT SUITABLE FOR THE DISHWASHER.",
  "I’VE GOT TO HOLD THE HIPPO’S CONTACT LENSES.",
  "THE SCAFFOLDERS ARE TAKING MY AUNT DOWN.",
  "I’M WAITING FOR THE WOLF TO SPIT OUT MY DRIVING LICENCE.",
  "MY TWIN’S BEEN RETURNED WITHOUT A RECEIPT.",
  "THE SWORDFISH NEEDS HELP CHANGING THE LIGHT BULB.",
  "I’VE GOT TO WIND THE WINDOW DOWN FOR THE GARGOYLE.",
  "THE POSTMAN’S ASKED ME TO SIGN FOR MYSELF.",
  "THE ANTEATER’S BLOCKED AND I’M HOLDING THE PLUNGER.",
  "I’M WAITING FOR THE WITNESS TO FINISH IDENTIFYING MY LEGS.",
  "THE STORK’S DELIVERED TO THE WRONG CHIMNEY.",
  "I’VE GOT TO EXPLAIN THE RANSOM NOTE TO THE HAMSTER.",
  "MY MOTHER-IN-LAW’S NOT CLEARED FOR RE-ENTRY.",
  "THE CHAMELEON’S DISAPPEARED DURING HIS EYE TEST.",
  "I’M HELPING THE GIANT GET HIS SUPPORT STOCKINGS ON.",
  "THE RING BEARER’S EATEN THE BEST MAN.",
  "I’M WAITING FOR THE HYPNOTIST TO GIVE MY CHICKEN BACK.",
  "MY ACCOUNTANT’S GOT HIS CHEEK POUCHES FULL.",
  "I’M WAITING FOR THE BISHOP TO COME OUT OF THE VENDING MACHINE.",
  "I’VE GOT TO READ THE GAS METER THROUGH THE PORTAL.",
  "THE SALMON NEEDS SOMEONE TO HOLD HIS PLACE IN THE QUEUE.",
  "I’M WAITING FOR THE PIANO REMOVERS TO LOWER MY SISTER.",
  "THE MUMMY’S COME UNDONE IN THE CAR WASH.",
  "I’VE GOT TO GET THE BASSOON OUT OF THE GREYHOUND.",
  "THE FORTUNE TELLER’S ASKED ME TO COME BACK YESTERDAY.",
  "I’M HOLDING THE SACK WHILE THE WEATHERCOCK CLIMBS IN.",
  "MY OSTEOPATH’S PUT MY ARMS ON BACKWARDS.",
  "THE BEAVER’S BUILT ACROSS THE ONLY EXIT.",
  "I’VE GOT TO COLLECT MY WIFE FROM THE POTTERY KILN.",
  "THE GIRAFFE’S GOT HIS HEAD STUCK THROUGH NEXT DOOR’S SUNROOF.",
  "THE KRAKEN NEEDS ME TO UNTIE HIS APRON.",
  "I’VE BEEN ASKED TO KEEP THE TRAPDOOR SHUT DURING THE CHRISTENING.",
  "THE SUIT OF ARMOUR’S GOT ME PINNED IN THE FITTING ROOM.",
  "I’M WAITING FOR THE MAGICIAN TO RESTORE ACCESS TO MY LEGS.",
  "THE FERRET’S SWALLOWED THE ONLY COPY OF MY SPEECH.",
  "I’VE GOT TO HELP THE MINOTAUR FIT A STAIRGATE.",
  "MY CARER’S TURNED INTO A PUMPKIN.",
  "THE SWARM’S STILL DECIDING WHICH TROUSER LEG.",
  "I’M WAITING FOR THE DRAWING OF MY PASSPORT TO BE ACCEPTED.",
  "THE GOAT’S EATEN MY RELEASE PAPERS.",
  "I’VE GOT TO HOLD THE FUNERAL URN WHILE THEY DRILL THE AIR HOLES.",
  "THE KANGAROO’S WALKED OFF WITH MY CLOAKROOM TICKET.",
  "I’M WAITING FOR MY LEGS TO FINISH THE SOFTWARE UPDATE.",
  "THE LOCKSMITH’S LOCKED HIMSELF IN MY TROUSERS.",
  "I’M WAITING FOR THE CHICKENS TO RATIFY MY RELEASE.",
  "MY GRAN’S EMERGENCY STOP BUTTON’S JAMMED.",
  "I’VE GOT TO KEEP THE LIGHTHOUSE POINTED AT THE WEREWOLF.",
  "THE REMOVAL MEN HAVE PUT MY FRONT DOOR IN STORAGE.",
  "I’M HELPING THE GORILLA THREAD A NEEDLE.",
  "THE SNOWMAN’S GOT MY CAR KEYS IN HIS OTHER COAT.",
  "I’VE GOT TO TALK MY DOUBLE OUT OF JOINING THE FAMILY.",
  "THE DRAWBRIDGE REMOTE’S IN THE MOAT.",
  "I’M WAITING FOR THE COASTGUARD TO FIND MY BATH.",
  "I’M WAITING FOR THE BAGPIPER TO DEFLATE.",
  "THE HIPPO’S FALLEN ASLEEP ON MY TROUSERS.",
  "I’VE GOT TO HELP THE CENTAUR THROUGH THE TURNSTILE.",
  "MY MOTHER’S ONLY LICENSED FOR INDOOR USE.",
  "THE GIANT’S USING MY CAR AS A HOT-WATER BOTTLE.",
  "I’M WAITING FOR THE MIME TO LET ME OUT.",
  "THE MOTH’S GOT HIS HEAD STUCK IN MY ENGAGEMENT RING.",
  "THE SALVAGE CREW HAVEN’T FINISHED WITH MY SLIPPERS.",
  "I’M WAITING FOR THE HAZMAT TEAM TO OPEN MY LUNCHBOX.",
  "THE RHINO’S GOT HIS HORN STUCK IN THE LETTERBOX.",
  "THE STAIRLIFT’S TAKEN MY HUSBAND INTO THE LOFT.",
  "MY SHOELACES ARE PART OF AN ONGOING INVESTIGATION.",
  "I’M WAITING FOR THE SHEPHERD TO SORT MY CURLS OUT.",
  "THE TROLL WON’T ACCEPT MY PARKING VALIDATION.",
  "I’VE GOT TO HELP THE PRAWN GET HIS CUFFLINKS OFF.",
  "THE FIRE EXIT’S BEEN BRICKED UP BY THE LEGO MEN.",
  "I’M WAITING FOR THE CRANE TO LOWER MY TROUSERS.",
  "THE PANGOLIN’S ROLLED UP WITH A SUBPOENA.",
  "I’M WAITING FOR THE BLACKSMITH TO FINISH MY FLIP-FLOPS.",
  "MY FAIRY GODMOTHER’S PARKED ACROSS THE DRIVE.",
  "I’VE GOT TO KEEP THE BELL DIVER’S BISCUIT DRY.",
  "THE CATERPILLAR’S GOT HIS LEARNER PLATES CAUGHT IN THE HEDGE.",
  "THE HERON’S GOT MY WEDDING RING HALFWAY DOWN.",
  "MY HAIRDRESSER’S PUT THE CHAIR INTO ORBIT.",
  "THE WELDER’S STILL ATTACHING MY POCKETS.",
  "I’M WAITING FOR THE ELEPHANT TO FINISH MY BALLOON ANIMAL.",
  "THE DRIVING EXAMINER’S GOT HIS ANTLERS CAUGHT IN THE HEADREST.",
  "I’VE GOT TO GET MY ACCORDION THROUGH CUSTOMS WITHOUT WAKING IT.",
  "THE GNOMES HAVE DUG A TRENCH ACROSS THE DRIVE.",
  "MY PARACHUTE’S STILL IN THE DISHWASHER.",
  "I’M HOLDING THE FUNNEL WHILE THE SCARECROW GETS REFILLED.",
  "THE WOODPECKER’S FITTING MY PACEMAKER.",
  "I’VE GOT TO GET THE GENIE BACK IN HIS TRAVEL BOTTLE.",
  "THE OCTOPUS IS USING ALL THE GRAB HANDLES.",
  "I’M WAITING FOR THE BOMB SQUAD TO CLEAR MY CHRISTMAS CRACKER.",
  "THE NARWHAL’S PUNCTURED MY WATERBED.",
  "I’M WAITING FOR THE FARRIER TO FINISH MY TAP SHOES.",
  "MY INVISIBILITY CLOAK’S CAUGHT IN THE ESCALATOR.",
  "THE HEDGEHOG NEEDS HELP TAKING OFF HIS HIGH-VIS.",
  "I’VE GOT TO GET MY MOTHER’S SHIP OUT OF THE BOTTLE.",
  "THE PARAKEET’S FLOWN OFF WITH MY BAIL MONEY.",
  "I’M WAITING FOR THE REMOVAL MEN TO TIP MY UNCLE UPRIGHT.",
  "THE GARGOYLE’S SWALLOWED THE GARAGE REMOTE.",
  "I’VE GOT TO HOLD THE SIEVE WHILE THE MERMAID LOOKS FOR HER EARRING.",
  "THE CHAUFFEUR’S BEEN TURNED INTO A FOOTSTOOL.",
  "I’M WAITING FOR THE BAT TO FINISH HANGING MY WALLPAPER.",
  "THE GIANT’S FALLEN ASLEEP WITH MY HOUSE IN HIS POCKET.",
  "I’VE GOT TO HELP THE CRAB OUT OF HIS STRAITJACKET.",
  "MY MOTHER-IN-LAW’S BROOM HAS BEEN IMPOUNDED.",
  "THE SEAL’S REFUSING TO RETURN MY SECURITY DEPOSIT.",
  "I’M WAITING FOR THE ARCHAEOLOGISTS TO RELEASE MY CARDIGAN.",
  "THE COBRA’S GOT MY SEAT BELT IN A MATING GRIP.",
  "I’VE GOT TO GET THE KNIGHT OFF THE SCRAPYARD MAGNET.",
  "MY DRIVING INSTRUCTOR’S PLAYING DEAD AGAIN.",
  "THE DRAGON’S INCUBATING MY MOTORBIKE.",
  "I’M WAITING FOR THE SHERPA TO BRING MY SHOPPING DOWN.",
  "THE ARMADILLO’S GOT HIMSELF WHEEL-CLAMPED.",
  "I’VE GOT TO KEEP THE BAGPIPES MUZZLED UNTIL THE VET ARRIVES.",
  "MY UNCLE’S EXPANDING AND THE LIFT DOORS WON’T SHUT.",
  "I’M WAITING FOR THE KNITTING CIRCLE TO FINISH MY ESCAPE ROPE.",
  "THE GHOST’S GOT MY ONLY SUIT ON.",
  "I’VE GOT TO HELP THE WITCH GET HER BROOM OFF THE ROOF RACK.",
  "I’M WAITING FOR THE SNAIL TO FINISH LAYING THE BRAKE CABLE.",
  "I’M WAITING FOR THE SLEEPWALKER TO BRING MY TROUSERS BACK.",
  "THE SPHINX WON’T ACCEPT MY PASSWORD RESET ANSWER.",
  "I’VE GOT TO HELP THE POLTERGEIST FIND THE RECEIPT.",
  "MY SUITCASE HAS SWALLOWED THE PORTER.",
  "THE RAM’S GOT HIS HORNS CAUGHT IN THE COAT HANGERS.",
  "I’M WAITING FOR THE MERMAID’S TAIL TO CLEAR THE PAPER SHREDDER.",
  "THE SWAN’S GOT MY ANKLE IN A CITIZEN’S ARREST.",
  "I’VE GOT TO GET THE GOLEM THROUGH THE METAL DETECTOR.",
  "THE UNICORN’S PUNCTURED THE LAST AIRBED.",
  "I’M HOLDING THE HATCH OPEN WHILE THE CHIMNEY SWEEP REVERSES.",
  "THE SLUG’S HALFWAY THROUGH MY CHANGE-OF-ADDRESS FORM.",
  "I’M WAITING FOR THE STUNT COORDINATOR TO APPROVE MY STAIRS.",
  "MY MOTHER-IN-LAW’S MOAT HAS FROZEN OVER WITH ME IN IT.",
  "THE WEREWOLF’S GOT HIS CONE STUCK IN THE DOG FLAP.",
  "I’VE GOT TO GET THE MAGIC CARPET THROUGH ITS EMISSIONS TEST.",
  "THE PIGEON’S TAKEN MY LIFT PASS TO ANOTHER MOUNTAIN.",
  "I’M WAITING FOR THE WATCHMAKER TO RESTART MY GRANDAD.",
  "THE GRYPHON’S GOT HIS TALONS THROUGH MY BOOT.",
  "I’VE GOT TO KEEP THE WRESTLER STILL WHILE THE SOUFFLÉ RISES.",
  "THE PORTCULLIS HAS COME DOWN ON MY DRESSING GOWN.",
  "I’M WAITING FOR THE CHAMELEON TO STOP MATCHING MY CAR KEYS.",
  "THE NUTCRACKER’S GOT MY THUMB AND WON’T NEGOTIATE.",
  "I’VE GOT TO GET THE CENTAUR’S BACK HALF OUT OF THE HORSEBOX.",
  "MY TAILOR’S PINNED ME TO ANOTHER CUSTOMER.",
  "THE FALCONER’S FORGOTTEN WHICH FIELD HE LEFT MY MOTHER IN.",
  "I’M WAITING FOR THE TROMBONIST TO RELEASE MY SLEEVE.",
  "THE DRAWSTRING’S COME OUT OF MY PARACHUTE.",
  "I’VE GOT TO HELP THE GRIM REAPER FIND HIS READING GLASSES.",
  "THE GARDENER’S PRUNED MY EMERGENCY EXIT.",
  "I’M WAITING FOR THE MOUNTAIN RESCUE TEAM TO RETRIEVE MY HAT.",
  "THE SWORD SWALLOWER’S GOT MY LETTER OPENER.",
  "I’M WAITING FOR THE BUTTERFLY TO RETURN MY BORROWED WINGS.",
  "MY CHAIN MAIL’S GOT CAUGHT IN THE MAGNETIC CAT FLAP.",
  "THE WITCH’S FAMILIAR WON’T ACCEPT MY AUTHORITY TO COLLECT.",
  "I’VE GOT TO GET THE TENT PEG OUT OF MY STUNT DOUBLE.",
  "THE HERMIT CRAB’S MOVED INTO MY CRASH HELMET.",
  "I’M WAITING FOR THE DRAWBRIDGE OPERATOR TO LOWER MY SHOPPING.",
  "I’M WAITING FOR THE DIVERS TO BRING MY HALLWAY BACK UP.",
  "THE STAG’S GOT THE CHRISTMAS LIGHTS CAUGHT IN HIS ANTLERS.",
  "I’VE GOT TO HOLD THE BAG OPEN WHILE THE VACUUM CLEANER IS SICK.",
  "MY CHAUFFEUR’S BEEN ENTERED IN A SHEEPDOG TRIAL.",
  "THE DRAWING OF MY ESCAPE TUNNEL HAS BEEN REFUSED PLANNING PERMISSION.",
  "I’M WAITING FOR THE OYSTER TO RETURN MY HEARING AID.",
  "THE MAGICIAN’S SAWN THROUGH MY ONLY PAIR OF TROUSERS.",
  "I’VE GOT TO GET MY FATHER-IN-LAW THROUGH THE LOFT HATCH BEFORE HE THAWS.",
  "THE GIANT’S USING MY LADDER TO FLOSS.",
  "I’M WAITING FOR THE MONKS TO FINISH ILLUMINATING MY BUS PASS.",
  "THE BULL’S GOT MY CAR IN A HEADLOCK.",
  "I’M WAITING FOR THE POTTER TO FIT MY NEW EARS.",
  "MY HOUSEKEEPER’S BEEN SHORTLISTED FOR BEST IN SHOW.",
  "I’VE GOT TO HELP THE SALAMANDER APPLY HIS NICOTINE PATCH.",
  "THE JOUSTING’S BLOCKING MY DROPPED KERB.",
  "I’M WAITING FOR THE TREE SURGEON TO RELEASE MY FAMILY.",
  "THE TUBA’S GOT MY SCARF AND IS TAKING IN THE SLACK.",
  "I’VE GOT TO GET MY WIFE OUT OF THE TROPHY CABINET BEFORE THE VALUER ARRIVES.",
  "THE RAVEN’S REFUSING TO READ ME THE VERIFICATION CODE.",
  "I’M HOLDING THE HEDGE OPEN WHILE THE TOPIARY HORSE GIVES BIRTH.",
  "THE PTERODACTYL’S NESTING ON MY ROOF RACK.",
  "I’M WAITING FOR THE BEEKEEPER TO EXTRACT MY CUFFLINKS.",
  "THE COUNT’S BORROWED MY COFFIN AND WON’T ANSWER DURING DAYLIGHT.",
  "I’VE GOT TO GET MY STEPMOTHER OUT OF THE PICKLING JAR.",
  "THE PIANIST’S GOT MY SLEEVES CAUGHT IN THE PIANOLA.",
  "I’M HOLDING THE ROPE WHILE THE CHIMNEY COMES BACK DOWN.",
  "I’M WAITING FOR THE FERRYMAN TO FIND CHANGE FOR A TWENTY.",
  "THE PRAYING MANTIS NEEDS ME TO WITNESS THE PRENUP.",
  "MY AIRLOCK’S FAILED ITS GAS SAFETY CHECK.",
  "I’VE GOT TO GET THE SUNDIAL OFF MY WRIST.",
  "THE PALACE GUARDS WON’T LET ME RETURN THE CORGI.",
  "I’M WAITING FOR THE BAKER TO PROVE MY ALIBI.",
  "THE DUNG BEETLE’S BLOCKED ME IN WITH HIS CARAVAN.",
  "I’VE GOT TO KEEP THE GHOST TRAIN DRIVER AWAKE.",
  "THE DENTURES HAVE GOT HOLD OF THE RELEASE CORD.",
  "I’M WAITING FOR THE GONDOLIER TO FINISH IN THE DOWNSTAIRS TOILET.",
  "THE SCALES WON’T LET ME OFF UNTIL I GUESS THE PASSWORD.",
  "I’M WAITING FOR THE CAVALRY TO CLEAR MY LANDING.",
  "THE HAMMOCK’S CLOSED UP WITH MY SOLICITOR INSIDE.",
  "I’VE GOT TO HELP THE MARTIAN COMPLETE HIS PROOF OF ADDRESS.",
  "THE SUCTION CUP SALESMAN’S STUCK TO MY WINDSCREEN.",
  "I’M WAITING FOR THE KNIFE THROWER TO GIVE ME MY COAT BACK.",
  "THE FROG WON’T LET ME GO UNTIL I MEET HIS PARENTS.",
  "I’VE GOT TO GET THE BELLRINGER OUT OF THE SPIN DRYER.",
  "THE AMATEUR DRAMATICS SOCIETY’S BOARDED UP MY REAL EXIT.",
  "I’M WAITING FOR THE PROSTHETICS DEPARTMENT TO FIND MY OTHER FACE.",
  "THE BOOMERANG’S STILL GOT MY HOUSE KEYS ON IT.",
  "I’M WAITING FOR THE JUDGE TO RETURN MY LUCKY WIG.",
  "THE BARBER’S LOST THE KEY TO MY FRINGE.",
  "I’VE GOT TO KEEP THE VOLCANO COVERED WHILE THE PLASTER SETS.",
  "THE PUPPETEER’S GOT MY MARIONETTE STRINGS TANGLED IN THE CEILING FAN.",
  "I’M WAITING FOR THE PIRATE TO TAKE HIS LEG OUT OF MY UMBRELLA STAND.",
  "THE MANNEQUIN’S REFUSING TO SWAP BACK.",
  "I’VE GOT TO GET THE QUARTET OUT OF THE SERVICE LIFT.",
  "THE BOUNCER WON’T LET ME BACK INTO MY BODY.",
  "I’M WAITING FOR THE HUNTSMAN TO TRANQUILLISE MY DRESSING GOWN.",
  "THE CAROUSEL OPERATOR WON’T STOP UNTIL MY MOTHER PICKS A HORSE.",
  "MY DIVING BELL’S BEEN CLAMPED.",
  "THE JELLY’S SET AROUND MY ANKLES.",
  "I’M WAITING FOR THE POLE VAULTER TO RETURN MY CURTAIN RAIL.",
  "THE CYCLOPS NEEDS ME TO HOLD HIS CONTACT LENS CASE.",
  "I’VE GOT TO GET MY WEDDING RING OFF THE ARCHBISHOP’S TOE.",
  "THE DRAWBRIDGE INSPECTOR’S REFUSING TO GET OFF THE COUNTERWEIGHT.",
  "I’M WAITING FOR THE RAT CATCHER TO BRING MY PASSWORDS BACK.",
  "THE SALT CIRCLE’S BEEN RECLASSIFIED AS A ROUNDABOUT.",
  "I’M WAITING FOR THE ACROBATS TO FINISH WITH MY CLOTHES HORSE.",
  "MY GRAN WON’T FIT BACK INTO THE RUSSIAN DOLL.",
  "I’VE GOT TO GET THE GOLDFISH TO SPIT OUT MY ENGAGEMENT PHOTOS.",
  "THE PRINCE’S WHITE HORSE HAS EATEN MY RETURN TICKET.",
  "I’M WAITING FOR THE CRYPT KEEPER TO VALIDATE MY PARKING.",
  "THE STREET PERFORMER’S STILL GOT MY ELBOW IN ESCROW.",
  "I’VE GOT TO HELP THE PLATYPUS COMPLETE HIS FAMILY TREE.",
  "THE HOT TUB’S DEVELOPED AN UNDERTOW.",
  "I’M WAITING FOR THE MORRIS DANCERS TO RELEASE MY TROUSER CLIPS.",
  "THE RAT KING’S GOT MY TROUSER LEG IN THE KNOT.",
  "I’M WAITING FOR THE CHOCOLATIER TO RELEASE MY MOTHER FROM THE MOULD.",
  "THE SAILMAKER’S STILL MEASURING MY NIGHTIE.",
  "I’VE GOT TO HOLD THE TORCH WHILE THE CYCLOPS CHECKS HIS BLIND SPOT.",
  "MY SANDALS HAVE BEEN WELDED TO THE WRONG PILGRIM.",
  "THE CRICKET UMPIRE’S REFUSING TO GIVE MY LEG BACK.",
  "I’M WAITING FOR THE INFLATABLE SANTA TO STOP BLOCKING THE DRIVE.",
  "THE APOTHECARY’S GOT MY TROUSERS ON REPEAT PRESCRIPTION.",
  "I’VE GOT TO GET THE VIKING OUT OF THE PEDALO.",
  "THE MAGICIAN’S ASSISTANT HAS POSTED MY OTHER HALF TO THE WRONG ADDRESS.",
  "THE AUCTION HOUSE WON’T LET ME LEAVE UNTIL SOMEONE BIDS ON MY HAT.",
  "I’M WAITING FOR THE LOBSTER TO RELEASE THE HANDBRAKE.",
  "MY FRONT PORCH’S BEEN HIRED OUT AS A PHOTO BOOTH.",
  "I’VE GOT TO KEEP THE PANTO COW TOGETHER UNTIL THE COUNSELLOR ARRIVES.",
  "THE TOWN CRIER’S STILL ANNOUNCING MY PIN.",
  "I’M WAITING FOR THE BELL FOUNDRY TO CAST MY REPLACEMENT KNEES.",
  "THE PRINCESS HAS FALLEN ASLEEP ON MY RETURN ADDRESS LABEL.",
  "I’VE GOT TO GET THE BANJO PLAYER OUT OF THE LAUNDRY CHUTE.",
  "THE SNAKE CHARMER’S TAKEN MY BELT ON TOUR.",
  "I’M WAITING FOR THE CABLE CAR TO RETURN MY CONSERVATORY.",
  "THE TAX INSPECTOR’S GOT HIS HEAD STUCK IN MY BISCUIT TIN.",
  "I’M WAITING FOR THE CIRCUS TO DISMANTLE MY ROUNDABOUT.",
  "MY CHAIN MAIL’S SHRUNK WITH ME STILL IN IT.",
  "I’VE GOT TO GET THE PENGUIN TO TAKE HIS FLIPPER OFF THE CENTRAL LOCKING.",
  "THE POLTERGEIST’S HIDDEN THE INSTRUCTIONS FOR MY LEGS.",
  "I’M WAITING FOR THE WORM TO FINISH READING MY BUS TICKET.",
];
function excusesPage() {
  return page("The Excuse Generator", `<p class="label" style="margin-top:26px">${esc(HUB.name)} · Interaction distractions</p><h1 style="margin-top:4px">The Excuse Generator</h1>
<p class="muted lead" style="margin-top:8px">One tap. One watertight reason you can’t make it.</p>
<div class="thing xq"><span class="tag">Your excuse</span><p id="xt" aria-live="polite"></p></div>
<p class="xb"><button class="btn" id="xn" type="button">Give me another</button><button class="btn ghost" id="xc" type="button">Copy</button><button class="btn ghost" id="xs" type="button" hidden>Send it</button></p>
<p class="note" id="xm" style="min-height:1.5em"></p>
<p class="note"><a href="${HUB.path}">← Back to ${esc(HUB.name)}</a> · Need to look occupied as well? <a href="${HUB.path}/look-busy">Look Busy</a></p>`, { nav: "hub", desc: "One tap. One watertight reason you can't make it.", script: `
var X=${JSON.stringify(EXCUSES).replace(/</g, "\\u003c")},last=-1,cur='';
function $(i){return document.getElementById(i)}
function next(){var i;do{i=Math.floor(Math.random()*X.length)}while(i===last&&X.length>1);last=i;cur=X[i];$('xt').textContent=cur;$('xm').textContent=''}
var asked=0;$('xn').addEventListener('click',function(){next();if(++asked===10&&window.ihHood)ihHood.peek('excuse',document.querySelector('.thing.xq'),'right:16%;top:-52px;width:58px','u',true)});
$('xc').addEventListener('click',function(){var done=function(){$('xm').textContent='Copied. Paste it and put your phone down.'};
 if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(cur).then(done,function(){$('xm').textContent='Could not copy. Press and hold the excuse to copy it.'});
 else $('xm').textContent='Press and hold the excuse to copy it.'});
if(navigator.share){$('xs').hidden=false;$('xs').addEventListener('click',function(){navigator.share({text:cur}).catch(function(){})})}
next();` });
}

// ---------------- the warning gate ----------------
// The way into the Escape Room (Barry, 21 Nov): a screenful of excessive warnings, drawn here (no pictures), that fits
// the screen without scrolling. The way in is the ENTER HERE in "Abandon hope, all ye who enter here". Nothing flashes
// fast or fills the screen, it all stops for anyone whose device asks for less motion, and an "express route" link
// skips the gate altogether.
const GATE_ICON = {
  skull: '<circle cx="50" cy="52" r="15"/><rect x="41" y="60" width="18" height="11" rx="2"/><circle cx="44" cy="52" r="4.2" fill="#f6cf0b"/><circle cx="56" cy="52" r="4.2" fill="#f6cf0b"/><path d="M47 66v5M50 66v5M53 66v5" stroke="#f6cf0b" stroke-width="1.4"/><path d="M30 74l40 12M70 74L30 86" stroke="#141412" stroke-width="5" stroke-linecap="round"/>',
  rad: '<circle cx="50" cy="62" r="4.5"/>' + [0, 120, 240].map((a) => `<path transform="rotate(${a} 50 62)" d="M50 62 L39.5 43.8 A21 21 0 0 1 60.5 43.8 Z"/>`).join("") + '<circle cx="50" cy="62" r="7" fill="#f6cf0b"/><circle cx="50" cy="62" r="4"/>',
};
GATE_ICON.bolt = '<path d="M55 36L38 64h10l-5 22 19-30H51z"/>';
GATE_ICON.bang = '<rect x="46" y="38" width="8" height="30" rx="3"/><circle cx="50" cy="78" r="5"/>';
const gateTri = (icon, word, r) => `<div class="tri" style="--r:${r}deg"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 8L96 92H4Z" fill="#f6cf0b" stroke="#141412" stroke-width="5" stroke-linejoin="round"/><g fill="#141412">${GATE_ICON[icon]}</g></svg>${word ? `<b>${word}</b>` : ""}</div>`;
// "Here be dragons" as a scrap of old sea chart: coast, hills, compass rose, a dotted course, and an arrow to the words.
const GATE_MAP = `<svg viewBox="0 0 360 260" role="img" aria-label="An old sea chart. An arrow points past a sea serpent to the words: Here be dragons.">
<defs><filter id="gpap" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="3" seed="7"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .3  0 0 0 0 .13  0 0 0 .5 -.12"/><feComposite in2="SourceGraphic" operator="in"/></filter>
<radialGradient id="gage" cx="50%" cy="48%" r="62%"><stop offset=".55" stop-color="#7a5524" stop-opacity="0"/><stop offset="1" stop-color="#6b4619" stop-opacity=".55"/></radialGradient>
<path id="gsheet" d="M10 16 34 9 70 15 108 8 150 14 192 9 236 15 280 8 318 14 350 10 354 50 348 92 355 134 349 176 354 216 348 250 312 254 270 248 226 254 182 247 136 254 92 248 50 254 14 249 7 212 13 168 6 126 12 82 7 44Z"/></defs>
<use href="#gsheet" fill="#e9d6a6"/><use href="#gsheet" filter="url(#gpap)"/><use href="#gsheet" fill="url(#gage)"/><use href="#gsheet" fill="none" stroke="#6b4a1f" stroke-width="2.2"/>
<g fill="none" stroke="#5b3d1c" stroke-linecap="round" stroke-linejoin="round">
<g stroke-width=".7" opacity=".4"><path d="M62 58L340 30M62 58L330 250M62 58L190 250M62 58L20 240M62 58L14 26M62 58L200 12"/></g>
<path d="M14 150c12-4 16-22 32-28 14-5 22 6 36 0 12-5 12-22 28-28 13-5 22 4 32-2 8-5 10-14 20-16" stroke-width="2.2"/>
<path d="M14 150c8 10 4 24 18 34 12 8 24 0 38 8 10 6 10 20 24 26 10 4 18 0 26 6" stroke-width="2.2"/>
<path d="M28 146c4 8 2 16 10 24M52 136c2 9 8 14 8 24M78 128c0 10 6 18 4 30M104 112c2 8-2 18 4 26" stroke-width=".8" opacity=".5"/>
<path d="M40 128l9-14 9 14M62 122l10-16 10 16M86 112l8-12 8 12M112 100l7-11 7 11" stroke-width="1.7"/>
<path d="M30 192c2-6 8-6 9 0M50 204c2-6 8-6 9 0M74 214c2-6 8-6 9 0" stroke-width="1.3" opacity=".8"/>
<path d="M44 178q22 16 48 6t50 2 40-10" stroke-dasharray="2.2 7.5" stroke-width="2.4"/>
<path d="M190 168Q198 138 220 118" stroke-width="3"/><path d="M207 117l14 0-3 14" stroke-width="3"/>
<!-- the sea serpent: a head and neck, three humps and a tail, breaking the waves -->
<g stroke-width="7"><path d="M216 222c-3-26 4-46 20-50"/><path d="M246 222q13-30 26 0"/><path d="M280 222q11-24 22 0"/><path d="M310 222q8-18 20-20"/></g>
<path d="M330 202l10-9-1 13" stroke-width="3"/>
<path d="M233 164c6-9 20-9 26-2-4 8-16 12-26 8z" fill="#5b3d1c" stroke-width="2"/>
<path d="M259 164l10-4M259 165l10 3" stroke="#a3231c" stroke-width="1.8"/>
<path d="M236 160l-4-8 8 5M243 158l-2-9 7 6" stroke-width="1.6" fill="#5b3d1c"/>
<path d="M200 226q7-6 14 0t14 0 14 0 14 0 14 0 14 0 14 0 14 0 14 0 14 0" stroke-width="1.6"/>
<path d="M214 238q7-6 14 0t14 0 14 0 14 0 14 0 14 0 14 0" stroke-width="1.3" opacity=".7"/>
<path d="M150 208q7-6 14 0t14 0M252 132q6-5 12 0t12 0M300 150q6-5 12 0t12 0" stroke-width="1.2" opacity=".6"/>
</g>
<circle cx="248" cy="165" r="1.7" fill="#e9d6a6"/>
<!-- a small ship, and the compass rose -->
<g stroke="#5b3d1c" stroke-width="1.6" stroke-linejoin="round" fill="#5b3d1c"><path d="M150 198h24l-5 8h-14z"/><path d="M162 198v-18" fill="none"/><path d="M163 181q11 6 0 14z" fill="#e9d6a6"/></g>
<g transform="translate(62 58)" stroke="#5b3d1c" stroke-width="1.5" fill="none"><circle r="23"/><circle r="17" stroke-width=".8"/><path d="M0-31L6 0 0 31-6 0Z" fill="#5b3d1c"/><path d="M-31 0L0-6 31 0 0 6Z" fill="#e9d6a6"/><path d="M-15-15L3 0-15 15M15-15L-3 0 15 15" stroke-width=".9"/></g>
<g font-family="Georgia,'Times New Roman',serif" font-style="italic" fill="#3d2810">
<text x="62" y="20" text-anchor="middle" font-size="12" font-style="normal">N</text>
<text x="34" y="196" font-size="10.5">you are here</text>
<text x="96" y="244" font-size="9.5" letter-spacing="3" opacity=".75">MARE INCOGNITVM</text>
<text x="262" y="60" text-anchor="middle" font-weight="700" font-size="25">Here be</text>
<text x="262" y="93" text-anchor="middle" font-weight="700" font-size="33" textLength="118" lengthAdjust="spacingAndGlyphs">dragons</text></g>
<path d="M38 172l9 9M47 172l-9 9" stroke="#a3231c" stroke-width="2.8" stroke-linecap="round"/>
</svg>`;
function gatePage() {
  return page("Abandon hope", `<div class="gate">
<div class="tape" aria-hidden="true"></div>
<div class="gtop">${gateTri("skull", "Danger", -7)}<p class="gk">You are approaching ${esc(HUB.name)}</p>${gateTri("rad", "Warning", 6)}</div>
<div class="gmid">
<a class="hope" id="enter" href="${HUB.path}"><b><em>Abandon</em> <em>hope</em></b><span>all ye who</span><i>Enter here <u>→</u></i></a>
<div class="gmap">${GATE_MAP}</div>
<div class="gside"><div class="alarm"><b>This door is alarmed.</b><span>So is the occupant.</span></div><div class="tresp">Trespassers will be ignored</div></div>
</div>
<div class="gtop gbot">${gateTri("bolt", "", 5)}<p class="gx"><a href="${HUB.path}" id="express">Express route (no flashing) <u>→</u></a></p>${gateTri("bang", "", -6)}</div>
<div class="tape" aria-hidden="true"></div></div>`, { nav: "hub", body: "gate", noindex: true, script: `
// remember that this visitor has been through the gate, so later visits can go straight in
[].forEach.call(document.querySelectorAll('#enter,#express'),function(a){a.addEventListener('click',function(){try{localStorage.setItem('ih_gate','1')}catch(e){}})});` });
}
// ---------------- Escape From Aunt Doris (the full paper escape room) ----------------
// Barry's title (21 Nov); made bigger (13 puzzles, then 19 on 25 Nov) for selling at £4.99. Aunt Doris (your cousin Gareth's mum) stalks you through Gareth's housewarming; what she
// wants is a hug. Every wrong answer brings her a step closer; the fourth is a hug (and 5 minutes on your time).
// Nineteen puzzles in four parts, about 45 to 60 minutes; Part One (1 to 3) is free. Part Three (10 to 15) was added on
// 25 Nov after a 21-minute test run. Puzzles 1 to 18 each add something to your kit; their first letters, in the order
// you get them, read DO NOT DIST / GO AWAY / URB: the front door code is DO NOT DISTURB GO AWAY (the sign's two sides). Progress is saved on the player's device. Doris is Barry's (brand-logos/doris/, R2 site/doris-N.png):
// frames 1 to 4 as she gets closer, doris-hug.png (her crushing the mascot) on the hug screen. The title
// is his (brand-logos/aunt-doris/, R2 site/doris-title.png). All wording is a draft for Barry.
const DZ_COATS = [["#a7322d", 1, 2, 14], ["#4d7a3a", 1, 4, 27], ["#26355c", 0, 5, 31], ["#8c8c88", 1, 3, 42], ["#26355c", 1, 4, 53], ["#111111", 1, 1, 66], ["#26355c", 1, 6, 75], ["#8c8c88", 1, 4, 89]];
const DZ_PHOTOS = [["Elf costume, howling", "Christmas, aged 2"], ["Paddling pool, giggling", "Summer, aged 3"], ["Sheep in the nativity, sobbing", "Christmas, aged 4"], ["The bowl haircut, scowling", "Spring, aged 4"],
  ["In a little suit at a wedding, in floods of tears", "Summer, aged 3"], ["Pirate at a party, grinning", "Summer, aged 4"], ["Sailor suit at the seaside, wailing", "Summer, aged 4"], ["Pumpkin costume, wailing", "Autumn, aged 4"]];
// Gareth's cue cards (puzzle 12), shown in this jumbled order; the corner numbers in story order read 416253.
const DZ_CARDS = [[2, "instead. A special thank you to Gran, who is ninety-four and was still the last one on the dance floor at"], [3, "… hang on, where’ve they gone? Has anyone seen them? Never mind. Raise your glasses! Cheers!"],
  [4, "Thank you all for coming. When Jo and I first saw this house, the estate agent said it was “full of"], [6, "without Dad, who put up every shelf, and Mum, who told him where every shelf should have gone"],
  [1, "character”. That turned out to mean the boiler. And the damp. And the man next door, who still hasn’t given us our football back. But we’ve made it a home, and we couldn’t have done it"], [5, "Dave’s wedding. And finally, my cousin, who is"]];
const DZ_KEYS = [["1", ""], ["2", "ABC"], ["3", "DEF"], ["4", "GHI"], ["5", "JKL"], ["6", "MNO"], ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"], ["*", ""], ["0", ""], ["#", ""]];
// Sharing a result (Barry, 22 Nov): the phone's own share sheet where there is one, otherwise copy to the clipboard.
const SHARE_JS = `function ihShare(text,url,btn,short){var full=text+' '+url;function done(m){var o=btn.textContent;btn.textContent=m;setTimeout(function(){btn.textContent=o},2200)}
 if(navigator.share){navigator.share({text:text,url:url}).catch(function(){})}else if(navigator.clipboard){navigator.clipboard.writeText(full).then(function(){done(short?'Copied':'Copied. Paste it anywhere.')},function(){done('Couldn’t copy')})}else done('Couldn’t share')}`;
// The tee shown at the end of a game: a gag that fits it, in the first garment it comes in.
function gameTee(cat, ids, line) {
  for (const id of ids) { const d = (cat.designs || []).find((x) => x.id === id); if (!d) continue; const t = cat.garmentOrder.find((g) => d.garments[g]); if (t) return `<div class="gtee"><p class="pt step">${line}</p><div class="grid four" style="grid-template-columns:minmax(0,260px);justify-content:center">${tileHtml({ d, t })}</div></div>`; }
  return "";
}
// ---- The printable edition (Barry, 22 Nov): the same story and puzzles laid out for paper, at /aunt-doris/print, saved
// as a PDF by shop/doris-print/make.mjs. Answers are checked online at /doris (the checker below), which also gives
// hints, reveals what each puzzle adds to your kit, and brings Doris closer on wrong answers.
function dzTalk(v = "TALK") { return new Function(DZ_TALK_JS + ";return " + v)(); }
function dzTalkPrint(v = "TALK", who = "Aunt Doris", intro = "Get out of the conversation without giving her anything.") {
  return `<p>${intro} For each thing ${v === "TALK" ? "she says" : "they say"}, pick a reply. Your answer is the four letters of your replies, in order.</p>` +
    dzTalk(v).map(([line, opts], k) => `<div class="txt" style="background:#3a1416"><small>${who}</small>${esc(line)}</div><ol class="abc" type="A">${opts.map((o) => `<li>${esc(o[0])}</li>`).join("")}</ol>`).join("");
}
function dzPrintDoc(steps, opt = {}) {
  const body = steps.filter((x) => !/data-end/.test(x)).map((x) => x.replace(/ hidden>/g, ">").replace(/<p><button class="btn go"[^]*?<\/p>/g, "").replace(/<p class="note" id="resume"[^]*?<\/p>/, "").replace(/<p class="note">Your progress is saved on this device\.<\/p>/, "")).join("")
    .replace('<div class="kit" id="kitlist"></div>', `<ol class="kitw">${Array.from({ length: 18 }, () => "<li></li>").join("")}</ol>`);
  let how = `<section class="box pz how"><h2>How to play</h2><p>Nineteen puzzles stand between you and your sofa. Solve them in order. Each answer is checked online:</p><p class="big">introverthere.com/doris</p>
<p>Pick the puzzle, type your answer. If you’re right, you’ll be told what you’ve added to your kit. <b>Write it down</b>, along with anything else it tells you: there’s a space on the last page, and you’ll need it.</p>
<p>Get one wrong and Aunt Doris takes a step closer. Get the same puzzle wrong four times and she hugs you. You’ve been warned.</p><p>Stuck? The checker has hints. The second one gives you the answer, so only press it if you mean it.</p>
<p class="small">You’ll need: a pen, this booklet, a phone, and somewhere nobody will talk to you.</p></section>`;
  if (opt.how) how = opt.how;
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>${opt.title || "Escape From Aunt Doris"} | Introvert Here</title><meta name="robots" content="noindex">
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800&family=Creepster&display=swap" rel="stylesheet"><style>
@page{size:A4;margin:16mm 15mm}*{box-sizing:border-box}body{margin:0;font:400 11.5pt/1.5 Montserrat,sans-serif;color:#1d1a17;background:#fff}
.pz{break-before:page;padding:0}.pz:first-child{break-before:auto}h1,h2{text-transform:uppercase;letter-spacing:.02em}h2{font-size:17pt;margin:4px 0 10px}
.step,.pt{font-size:9pt;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#a7322d;margin:0}
.chap{text-align:center;padding-top:70mm}.chap h2{font-family:Creepster,Montserrat;font-weight:400;color:#c3161c;font-size:44pt;text-transform:none;letter-spacing:.03em}
.chap[data-intro]{padding-top:12mm}.dzpic{display:block;width:100%;height:auto;border-radius:6px;margin:4mm 0 6mm}.tlogo{margin:0 auto 10mm;max-width:150mm}.tlogo img{width:100%;height:auto}.coo{font-style:italic;color:#6b4a1f}
.clues{padding-left:18px}.clues li{margin:5px 0}.coats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.coats svg{width:100%;background:#f3efe7;border:1px solid #d8d1c4;border-radius:8px}
.txt{background:#efe9df;border-radius:10px;padding:9px 12px;margin:8px 0;max-width:150mm}.txt[style]{background:#f6dcdc!important}.txt small{display:block;color:#7a6f63;font-size:8.5pt}
.abc{margin:4px 0 12px 22px}.abc li{margin:3px 0}.magnets{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;background:#e9e6df;border-radius:10px;padding:14px;margin:10px 0}.magnets span{display:flex;gap:3px}.magnets i{font:800 20pt/1 Montserrat;font-style:normal;padding:3px 6px;border-radius:4px}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}.card{position:relative;border:1px solid #bdb4a5;border-radius:4px;padding:18px 9px 9px;font-size:10pt}.card b{position:absolute;top:4px;right:7px;color:#a7322d}
.note-y{background:#f6e27a;padding:9px 12px;max-width:95mm;margin:8px auto;transform:rotate(-1.5deg);font-weight:600}
.photos{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.photos figure{margin:0;border:1px solid #cfc7b8;border-radius:3px;padding:6px;font-size:9pt}.photos b{display:flex;align-items:center;justify-content:center;aspect-ratio:1;background:#bdb4a5;color:#fff;font-size:18pt;margin-bottom:4px}.photos small{display:block;color:#7a6f63}
.playlist{border:1px solid #cfc7b8;border-radius:8px;margin:10px 0}.playlist div{display:flex;gap:10px;align-items:center;padding:6px 10px;border-bottom:1px solid #e3ddd1}.playlist div:last-child{border:0}.playlist em{font-style:normal;color:#6b6258;font-size:9.5pt}.playlist b.pl{width:22px;height:22px;border-radius:50%;background:#e1aa3b;display:flex;align-items:center;justify-content:center;font-size:9pt}
.rounds{border-collapse:collapse;margin:10px 0}.rounds td,.rounds th{border:1px solid #bdb4a5;padding:6px 9px;text-align:left}
.keys{display:grid;grid-template-columns:repeat(3,22mm);gap:5px;justify-content:center;margin:10px 0}.keys b{display:flex;flex-direction:column;align-items:center;justify-content:center;height:14mm;border:1px solid #bdb4a5;border-radius:6px;font-size:14pt}.keys small{font-size:7pt;color:#7a6f63}
.ans{display:flex;align-items:flex-end;gap:10px;margin:14mm 0 4px}.ans span{flex:1;border-bottom:1.5px solid #1d1a17;height:9mm}.chk{font-size:9.5pt;color:#6b6258;margin:2px 0 0}
.kitw{columns:2;margin:6px 0 12px 20px}.kitw li{height:9mm;border-bottom:1px solid #9a9184;margin:0 10mm 4px 0}
.how .big{font-size:20pt;font-weight:800;text-align:center;margin:8mm 0}.how{padding-top:10mm}.small{font-size:9.5pt;color:#6b6258}
.foot{position:fixed;bottom:0;left:0;right:0;text-align:center;font-size:8pt;color:#9a9184}
${opt.css || ""}
</style></head><body>${body.replace(/(<section class="box pz chap" data-intro>[^]*?<\/section>)/, (m) => m.replace('src="/s/doris-title.png?v=1"', 'src="/s/doris-title-light.png?v=1"') + how)}<div class="foot">${opt.title || "Escape From Aunt Doris"} · © Introvert Here (Mosspit Studios) · For your own use</div></body></html>`;
}
// ---- The screen-free edition for Etsy (Barry, 28 Nov): no website, no phone. It works like a gamebook: the booklet is
// numbered in entries, shuffled, starting at entry 1. Each puzzle's answer is looked up in the Answer index at the back,
// which sends you to the right entry (your kit item, then the next puzzle) or to Aunt Doris (tick a box on the Doris
// meter; four ticks on one puzzle and she hugs you). Hints are at the back, upside down. Saved as a PDF from
// /aunt-doris/paper (preview only) by shop/doris-print/make.mjs.
const DZ_PAPER_ANSWERS = {
  1: ["53", ["14", "27", "31", "42", "66", "75", "89"]],
  2: ["ACBB", ["ABCA", "BACC", "ACBA", "CCBB", "AABB", "BCBB"]],
  3: ["169", ["196", "619", "691", "916", "961"]],
  4: ["7", ["1", "2", "3", "4", "5", "6", "8"]],
  5: ["59", ["95", "68", "77", "57", "145"]],
  6: ["LEAVE ME ALONE", ["AUTUMN LEAVES", "LEAF ME ALONE", "LEAVE ME A LOAN", "FALL FOR ME", "LEAVE IT OUT"]],
  7: ["DORIS", ["DAVE", "GARETH", "MIKE", "GRAN"]],
  8: ["BOILER", ["FRIDGE", "WINDOW", "TOILET", "HEATER", "ROOF"]],
  9: ["LOO WINDOW", ["FRONT DOOR", "KITCHEN DOOR", "GARDEN DOOR", "GARAGE"]],
  10: ["GMCPT", ["GPMCT", "GMCTP", "MGCPT", "GCMPT", "GMPCT"]],
  11: ["9:35", ["9:27", "9:28", "9:32", "9:39", "9:41"]],
  12: ["416253", ["412653", "456213", "426153", "415263", "246153"]],
  13: ["865", ["845", "855", "866", "864", "965"]],
  14: ["BBCA", ["AACB", "BACA", "CBCA", "BBCC", "ABCA"]],
  15: ["27", ["21", "23", "26", "29", "72"]],
  16: ["10:17", ["10:13", "10:19", "10:20", "10:21", "10:24"]],
  17: ["10:19", ["10:17", "10:18", "10:20", "10:21"]],
  18: ["466343", ["4663", "466304", "466317", "466321", "466344"]],
  19: ["DO NOT DISTURB GO AWAY", ["DO NOT DISTURB", "GO AWAY", "GO AWAY DO NOT DISTURB", "DO NOT GO AWAY"]],
};
const DZ_PAPER_DORIS = ["“Coo-ee!” She’s spotted you across the room.", "She’s weaving through the guests towards you, arms already opening.",
  "“There you are!” She’s stopped to tell someone about her hip. You have seconds.", "A waft of hairspray. She’s close.",
  "She’s asking Gareth where you’ve got to. Gareth points.", "“Hoo-diii-niii!” Every head in the room turns. Including hers.",
  "She’s put her sherry down. That’s never a good sign.", "She’s redone her lipstick. For the kissing."];
function dzPaperDoc(steps) {
  const P = new Function(DZ_P_JS + ";return P")();
  const intro = steps[0], puzzles = {}, chaps = [];
  let lastN = 0;
  for (const h of steps.slice(1)) {
    const m = /data-n="(\d+)"/.exec(h);
    if (m) { puzzles[m[1]] = h; lastN = +m[1]; }
    else if (/class="box pz chap"/.test(h)) chaps.push({ after: lastN, html: h });
  }
  // entries: Part one is 1; everything else is shuffled (always the same shuffle, so the PDF is repeatable)
  const keys = [];
  for (let n = 1; n <= DZ_N; n++) { keys.push("p" + n); if (n < DZ_N) keys.push("r" + n); }
  chaps.forEach((c, i) => { if (i) keys.push("c" + i); });
  DZ_PAPER_DORIS.forEach((_, i) => keys.push("d" + i));
  keys.push("hug");
  let seed = 1123; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const order = keys.map((k) => [rnd(), k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  // pack the short entries in fours between the full-page ones, so the booklet doesn't waste paper (Barry, 28 Nov)
  { const full = order.filter((k) => /^p\d|^hug$/.test(k)), short = order.filter((k) => !/^p\d|^hug$/.test(k)); order.length = 0;
    while (full.length || short.length) { order.push(...full.splice(0, 3), ...short.splice(0, 4)); } }
  order.push("end");   // the ending is always the last entry, as in any gamebook, so flicking through never spoils it
  const no = { c0: 1 }; order.forEach((k, i) => { no[k] = i + 2; });
  const nextAfter = (n) => { const ci = chaps.findIndex((c) => c.after === n); return ci >= 0 ? "c" + ci : "p" + (n + 1); };
  const turn = (k) => `<p class="turn">Turn to <b>${no[k]}</b>.</p>`;
  const entry = (k, cls, inner) => `<section class="ent ${cls}"><div class="eno">${no[k]}</div>${inner}</section>`;
  const E = {};
  chaps.forEach((c, i) => { E["c" + i] = entry("c" + i, "short chapent", c.html.replace("</section>", turn("p" + (c.after + 1)) + "</section>")); });
  for (let n = 1; n <= DZ_N; n++) {
    E["p" + n] = entry("p" + n, "full", puzzles[n].replace(/<p class="chk">[^]*?<\/p>/, `<p class="chk">Find your answer under <b>Puzzle ${n}</b> in the Answer index at the back. It tells you where to turn. If your answer isn’t there, it’s wrong.</p>`)
      .replace('<div class="kit" id="kitlist"></div>', `<p><b>Your kit is on the Doris meter page, at the front.</b></p>`));
    if (n < DZ_N) { const g = P[n].got;
      E["r" + n] = entry("r" + n, "short", `<p class="pt">Puzzle ${n}: correct</p><h3>Added to your kit: ${esc(g[1])}</h3><p>${esc(g[2])}</p><p class="small">Write <b>${esc(g[1])}</b> on line ${n} of your kit.</p>${turn(nextAfter(n))}`); }
  }
  DZ_PAPER_DORIS.forEach((line, i) => { E["d" + i] = entry("d" + i, "short doris", `<p class="pt">Wrong</p><p class="dz-line">${line}</p><p>Tick one box for this puzzle on your Doris meter. If that was the fourth tick, turn to <b>${no.hug}</b>. If not, go back and try again.</p>`); });
  E.hug = entry("hug", "full", `<section class="box pz chap"><h2>Hug.</h2><img class="hugimg" src="/s/doris-hug.png?v=2" alt=""><p>She holds on. And holds on. “Ooh, it’s so lovely to see you! You’ve lost weight! Have you met anyone?”</p><p>Five minutes later, she lets go.</p><p><b>Add five minutes to your time.</b> Rub out the ticks for this puzzle, then go back and try again.</p></section>`);
  E.end = entry("end", "full", `<section class="box pz chap"><h2>You’re home.</h2><img class="dzpic" src="/s/doris-home.jpg?v=1" alt=""><p>Door locked. Kettle on. Hood up. On the handle, the sign goes up: DO NOT DISTURB. On the back, facing you: GO AWAY. Nobody knows you’ve gone.</p>
<p>Write down the time. Take away your start time, add five minutes for every hug. That’s your escape.</p><p>And then your phone buzzes.</p><div class="txt" style="background:#f6dcdc"><small>Aunt Doris</small>Lovely to see you Hoodini!! Same time at Christmas? xx</div><p style="font-family:Creepster,Montserrat;font-size:34pt;color:#c3161c;margin-top:8mm">She’ll be back.</p></section>`);
  const ents = [E.c0, ...order.map((k) => E[k])];
  // the Answer index: every puzzle's likely answers, in order, each with where to turn
  let di = 0;
  const idx = Object.entries(DZ_PAPER_ANSWERS).map(([n, [right, wrong]]) => {
    const rows = [[right, n == DZ_N ? "end" : "r" + n], ...wrong.map((w) => [w, "d" + (di++ % DZ_PAPER_DORIS.length)])]
      .sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }));
    return `<div class="ix"><b>Puzzle ${n}</b>${rows.map(([a, k]) => `<span>${esc(a)} <i>→ ${no[k]}</i></span>`).join("")}</div>`;
  }).join("");
  const index = `<section class="box pz backsec"><h2>Answer index</h2><p class="small">Find the puzzle, find your answer, turn to that entry. If your answer isn’t listed, it’s wrong: tick a box on your Doris meter and try again.</p><div class="ixs">${idx}</div></section>`;
  const hint2 = { 2: "Mm. It’s fine. I’ve got a bad knee. Lovely to see you too: ACBB.", 14: "BBCA." };
  const hintRows = Array.from({ length: DZ_N }, (_, i) => { const n = i + 1, h = P[n].h || ["Silence and short answers make smokers curious. Pick the reply that would bore anyone to tears.", ""];
    return `<div class="hn"><b>Puzzle ${n}</b><p>1. ${esc(h[0])}</p><p>2. The answer: ${esc(hint2[n] || h[1])}</p></div>`; });
  const hints = [0, 7, 14].map((a) => `<section class="box pz backsec"><div class="upside"><h2>Hints</h2><p class="small">Only read the second hint if you mean it.</p>${hintRows.slice(a, a + 7).join("")}</div></section>`).join("");
  const meter = `<section class="box pz meter"><h2>Your Doris meter and kit</h2><p class="small">A wrong answer: tick a box for that puzzle. The fourth tick is a hug (turn to <b>${no.hug}</b>). Right answers: write what you got on that line of your kit.</p>
<div class="mk"><table class="dzm"><tr><th>Puzzle</th><th colspan="4">Doris</th></tr>${Array.from({ length: DZ_N }, (_, i) => `<tr><td>${i + 1}</td><td>☐</td><td>☐</td><td>☐</td><td>☐ <small>hug</small></td></tr>`).join("")}</table>
<div><p><b>Your kit</b></p><ol class="kitw">${Array.from({ length: DZ_N - 1 }, () => "<li></li>").join("")}</ol><p class="small">Start time ________ &nbsp; Finish time ________</p></div></div></section>`;
  const how = `<section class="box pz how"><h2>How to play</h2><p>Nineteen puzzles stand between you and your sofa. No website, no app, no phone. Just this booklet and a pen.</p>
<p><b>The booklet is numbered in entries, not pages, and they’re shuffled.</b> Each entry tells you where to go next. Start at <b>entry 1</b>.</p>
<p><b>Solved a puzzle?</b> Find your answer under that puzzle in the Answer index at the back. It tells you which entry to turn to. If your answer isn’t listed, it’s wrong.</p>
<p><b>Right answers</b> carry on the story and add something to your kit. Write it down on the next page: you’ll need it.</p>
<p><b>Wrong answers</b> bring Aunt Doris a step closer. Tick a box for that puzzle on the Doris meter. Four ticks on one puzzle and she hugs you. You’ve been warned.</p>
<p><b>Stuck?</b> The hints at the back are printed upside down, so you don’t read one by accident. The second hint for each puzzle gives you the answer.</p>
<p class="small">You’ll need: this booklet, a pen, a clock, and somewhere nobody will talk to you. Write down the time, then turn to entry 1.</p></section>${meter}`;
  const css = `.ent{break-inside:avoid}.ent.full{break-before:page;break-after:page}.ent .pz{break-before:auto!important}
.ent.short{margin:0 0 7mm;padding:5mm 6mm 3mm;border:1px solid #d8d1c4;border-radius:6px}.ent.short h3{font-size:12pt;margin:2px 0 6px}
.eno{float:right;margin:0 0 3mm 5mm;font:800 20pt Montserrat;color:#a7322d;border:2px solid #a7322d;border-radius:8px;padding:1px 9px;background:#fff}
.ent.short .eno{font-size:15pt}.ent{position:static}
.chapent .chap{padding-top:2mm;text-align:left}.chapent .chap h2{font-size:24pt}.turn{font-size:13pt;margin:6px 0 2px}.turn b{color:#a7322d}
.doris{background:#fbf1f1}.dz-line{font-style:italic;color:#6b4a1f}.hugimg{display:block;margin:6mm auto;max-width:70mm;height:auto}
.ent.full .chap{padding-top:20mm}.backsec{break-before:page}.ixs{columns:2;column-gap:10mm}.ix{break-inside:avoid;margin:0 0 5mm}.ix b{display:block;color:#a7322d;font-size:10pt}
.ix span{display:block;font-size:9.5pt;line-height:1.5}.ix i{font-style:normal;font-weight:800}.upside{transform:rotate(180deg)}.hn{margin:0 0 4mm;font-size:9.5pt}.hn p{margin:1px 0}
.mk{display:grid;grid-template-columns:1fr 1fr;gap:10mm}.dzm{border-collapse:collapse;font-size:9.5pt}.dzm td,.dzm th{border:1px solid #bdb4a5;padding:2px 7px;text-align:center}.meter .kitw{columns:1;margin-left:18px}.meter .kitw li{height:7mm;margin:0}`;
  const body = [intro, ...ents];
  return dzPrintDoc(body, { how, css }).replace("</body>", index + hints + "</body>").replace('<div class="foot">', '<div class="foot">');
}

// The answer checker for the printed booklet (introverthere.com/doris).
function dorisCheckPage() {
  const opts = Array.from({ length: DZ_N }, (_, k) => `<option value="${k + 1}">Puzzle ${k + 1}</option>`).join("");
  return page("Escape From Aunt Doris: check your answer", `<div class="dz"><h1 class="tlogo" style="max-width:420px"><img src="/s/doris-title.png?v=1" alt="Introvert Here: Escape From Aunt Doris" width="1200" height="662"></h1>
<section class="box pz" data-n="0"><p class="step">The printed edition · check your answer</p>
<div class="dm" data-lv="0"><div class="dmf"><img src="/s/doris-1.png?v=1" alt="Aunt Doris"></div><p class="dml">Aunt Doris is at the far end of the room.</p></div>
<p><label>Which puzzle? <select id="pn">${opts}</select></label></p>
<div class="lock">${PARTY_LOCK}<form><input id="pa" autocomplete="off" autocapitalize="characters" placeholder="Your answer" aria-label="Your answer"><button class="btn" type="submit">Try it</button></form></div>
<p class="say" role="status" aria-live="polite"></p><div class="got"></div><div class="hints"></div><p style="text-align:center" class="hintp"><button class="btn ghost hint" type="button">Hint, please</button></p></section>
<div class="hug" id="hug" hidden role="dialog" aria-label="Caught"><div class="in"><div class="hugpic"><img src="/s/doris-hug.png?v=2" alt="Aunt Doris crushing you in a hug"></div><p class="ttl">Hug.</p><p>She holds on. And holds on. “Ooh, it’s so lovely to see you!”</p><p><button class="btn" type="button" id="hugok">Back away slowly</button></p></div></div></div>`, { bare: true, font: "Creepster", script: `
(function(){${DZ_P_JS}
${DZ_TALK_JS}
P[2].a=new RegExp('^'+TALK.map(function(n){return 'ABC'[n[1].findIndex(function(o){return o[1]})]}).join('')+'$');
P[2].no=['That gave her something to work with. Try again.','She’s still talking. Check your replies.','No. Give her nothing. Shorter is better.'];
P[2].h=['Pick the replies that give her nothing to talk about: no topics, no questions, no days of the week.','The answer: '+TALK.map(function(n){return 'ABC'[n[1].findIndex(function(o){return o[1]})]}).join('')+'.'];
var K2=TALK2.map(function(n){return 'ABC'[n[1].findIndex(function(o){return o[1]})]}).join('');P[14].a=new RegExp('^'+K2+'$');
P[14].no=['That only made them more interested. Try again.','Another smoker wanders over. Check your replies.','No. Short answers make smokers curious. Bore them.'];
P[14].h=['Silence and short answers make smokers curious. Pick the reply that would bore anyone to tears.','The answer: '+K2+'.'];
var $=function(q){return document.querySelector(q)},lv={},tries={},used={};
var DL=['Aunt Doris is at the far end of the room.','“Coo-ee!” She’s spotted you.','She’s weaving through the guests towards you.','Arms open. One more wrong move.'];
function n(){return $('#pn').value}
function meter(){var l=lv[n()]||0;$('.dm').dataset.lv=l;$('.dm img').src='/s/doris-'+(l+1)+'.png?v=1';$('.dml').textContent=DL[l]}
function reset(){$('.say').textContent='';$('.got').classList.remove('on');$('.got').innerHTML='';$('.hints').innerHTML='';$('.hint').hidden=false;$('.hint').textContent='Hint, please';$('.hint').classList.remove('give');$('.lock').classList.remove('open');$('#pa').value='';meter()}
$('#pn').addEventListener('change',reset);
$('form').addEventListener('submit',function(e){e.preventDefault();var k=n(),p=P[k],v=String($('#pa').value).toUpperCase().replace(/[^A-Z0-9]/g,'');if(!v)return;
 if(p.a.test(v)){$('.lock').classList.add('open');$('.say').textContent='Correct.';var g=$('.got');g.innerHTML=p.got?'<b>Add to your kit: '+p.got[1]+'</b><br>'+p.got[2]:(k==='${DZ_N}'?'<b>You’re home.</b><br>Door locked. Kettle on. Hood up. On the handle, the sign goes up: DO NOT DISTURB. On the back, facing you: GO AWAY.<br><br>And then your phone buzzes. Aunt Doris: “Lovely to see you Hoodini!! Same time at Christmas? xx”':'Click. It opens. On to the next.');g.classList.add('on')}
 else{var l=$('.lock');l.classList.remove('no');void l.offsetWidth;l.classList.add('no');tries[k]=(tries[k]||0);$('.say').textContent=p.no[tries[k]++%p.no.length];var x=(lv[k]||0)+1;if(x>=4){x=0;$('#hug').hidden=false}lv[k]=x;meter()}});
$('#hugok').addEventListener('click',function(){$('#hug').hidden=true});
$('.hint').addEventListener('click',function(){var k=n(),p=P[k],u=$('.hints').children.length;if(u<p.h.length){var q=document.createElement('p'),last=u===p.h.length-1,t=p.h[u];q.textContent=last&&!/^The answer/.test(t)?'The answer: '+t:t;if(last)q.className='ans';$('.hints').appendChild(q)}if($('.hints').children.length>=p.h.length)this.hidden=true;else{this.textContent='Just tell me the answer';this.classList.add('give')}});
meter()})();` });
}

// The escape room's answers, kit and hints, and Doris's conversation: shared by the game, the printable edition's
// answer checker and the printed booklet.
const DZ_P_JS = String.raw`var P={
1:{a:/^53$/,got:['D','Disguise','Your coat. Hood up. You are now nobody.'],no:['That coat belongs to someone who enjoys parties.','Not yours. It smells of networking.','No. Read the clues again. Quietly.'],h:['Cross out the coats with no hood, then the green one and the grey ones. The red coat has two buttons.','It’s the navy coat with a hood and four buttons: tag 53.']},
2:{got:['O','One-word answers','You’ve found the most powerful weapon there is. You will use it sparingly. In one word.'],h:['Short, closed answers. Never give her a topic, a question, or a day of the week.','Mm. It’s fine. I’ve got a bad knee. Lovely to see you too.']},
3:{a:/^169$/,got:['N','Night bus','Phone charged. The last night bus leaves at 11:04. Plenty of time. Probably.'],no:['The drawer doesn’t budge. Somewhere, Doris laughs.','Click. Nothing. The kids have a lot to answer for.','No. Unscramble the fridge.'],h:['Each group of magnets is a number with its letters jumbled up.','ONE, SIX, NINE: the code is 169.']},
4:{a:/^7$/,got:['O','Old photo','It slides out of the sleeve and into your pocket. On the back, in Doris’s handwriting, one word is underlined three times: “Wouldn’t leave the house, even then. Happiest at HOME.” Doris turns the page to find a gap. “Well, I never.”'],no:['That’s not the one. Doris is nearly at the end of her sherry.','Wrong photo. Everyone saw you take it. Put it back. Smile.','No. Doris and Gareth have told you everything you need.'],h:['Dressed up, crying, and the summer before starting school. Gareth says when school started.','Starting school the September after turning four means the summer you were four. Dressed up and crying, summer, aged 4: photo 7.']},
5:{a:/^59$/,got:['T','Tupperware','Teas done, every one right. Gareth’s partner presses a tub of leftovers into your hands as thanks. You slip out of the kitchen with it.'],no:['Gran sends hers back. “I said sweeteners.”','Uncle Mike looks at his tea, then at his belly, then at you.','No. Two numbers: sugars first, then sweeteners.'],h:['Work out everyone’s number first, then sort them into sugars and sweeteners. Gran’s number is everyone else’s added up.','Doris 2, Gareth 2, Dave 1, Mike 2, Gran 7. Mike and Gran have sweeteners: 9. Sugars: 5. Type 59.']},
6:{a:/LEAVEMEALONE/,got:['D','Distraction','“LEAVE ME ALONE!” Doris shrieks it at the top of her voice, delighted to have got one. Every head turns to her. Not one turns to you.'],no:['No. Uncle Mike does the whole thing again, slower.','Doris shouts “Bananas!” for no reason. Wrong, but so are you.','Not quite. Each mime is one word, and the ear tug means “sounds like”.'],h:['Word one is what falls from a tree. Word two is easy. Word three sounds like something you borrow and pay back.','A leaf falling: LEAVE. Pointing at himself: ME. Sounds like “a loan”: ALONE. LEAVE ME ALONE.']},
7:{a:/DORIS/,got:['I','Invisibility','Click. You’re tucked in behind Aunt Doris’s perm, the one place in the house she’ll never look. The photo will go on her mantelpiece. You won’t be in it.'],no:['Click. There you are, in the middle, mid-blink. Doris wants a copy.','Click. They weren’t standing at the back. Your whole head is showing.','No. Work out who will actually be standing at the back when the timer goes.'],h:['Mike and Gran are sitting, and Gareth will be kneeling at the front once he’s run back from the timer.','That leaves Dave and Doris standing. In heels, Doris is taller. Stand behind Aunt Doris.']},
8:{a:/^BOILER$/,got:['S','Story','Your cover story: a leaking boiler. Nobody has ever questioned a boiler.'],no:['That’s not what it says. Sam would be disappointed.','No. Work out how far each letter has moved first. They don’t all move the same.','Not quite. Compare SAMMY with what Sam’s phone made of it.'],h:['Compare SAMMY with TCPQD, letter by letter. How far has each one moved? Look at the two Ms: they come out different.','In each word the first letter moves 1 place, the second 2, the third 3, and so on. Move them back: SAY THE BOILER IS LEAKING.']},
9:{a:/LOO|WINDOW|TOILET|BATHROOM|WC|LAV/,got:['T','Toilet window','The downstairs loo window. Small, but so are your social ambitions.'],no:['Someone’s guarding that one. They’ve seen you.','Too risky. Somebody would want a chat.','No. Think about who’s standing where.'],h:['Gareth has the kitchen door, Dave the garden, Mike the garage.','Doris is at the front door saying goodbye to everyone. That leaves the downstairs loo window.']},
16:{a:/^(1017|1017PM)$/,got:['U','Unwatched hall','10:17: “Hold Me Closer, Auntie”. Everyone pairs off. Nobody is watching the hall.'],no:['That’s the conga. Somebody grabs your waist.','No. Shuffle is on: go by the play order, not the list.','Not quite. Add up the songs that play before it.'],h:['The slow song is the one with by far the lowest bpm. Shuffle is on, so use the play-order numbers on the right, not the list.','Plays 1 to 5 are Small Talk, Gareth’s, the Conga, the Ukulele and Shots: 4 + 3 + 5 + 2 + 3 = 17 minutes. It starts at 10:17.']},
17:{a:/^(1019|19|1019PM)$/,got:['R','Run','10:19. Nobody in the hall. You run. Quietly.'],no:['Gareth walks straight into you. “Off already?”','Doris rounds the corner. You freeze. She doesn’t see you. This time.','No. List who is in the hall each minute while the slow song plays.'],h:['The slow song starts at 10:17 and lasts 4 minutes, so it plays from 10:17 to 10:21. List who is in the hall each minute.','Gareth 10:18 and 10:21, Doris 10:17 and 10:21, Dave 10:20, Pat 10:20. That leaves 10:19.']},
18:{a:/^466343$/,got:['B','Back gate','The gate clicks open. At the end of the road, the night bus is just pulling in.'],no:['The gate stays shut. The dog next door starts barking.','Beep. Wrong. Very loud beep.','No. Four digits from your pocket, two from your bus.'],h:['The first four digits are the word Doris underlined on the back of the photo you took, typed on the keypad. The last two: your night bus leaves at 11:04, and it’s 10:21.','HOME is 4663. From 10:21 to 11:04 is 43 minutes. The code is 466343.']},
19:{a:/^(DONOTDISTURBGOAWAY|GOAWAYDONOTDISTURB)$/,no:['The door stays locked. You’re so close you can smell the teabags.','No. Look at your kit again. Both sides of the sign.','Not quite. The front of the sign first, then the back.'],h:['Take the first letter of each thing in your kit. A short phrase has been dropped into the middle of a longer one: lift it out and put it on the end.','DO NOT DISTURB, then GO AWAY: DONOTDISTURBGOAWAY.']},
10:{a:/^GMCPT$/,got:['G','Gloves','Jo lets you go, and you leave with the rubber gloves still on. No fingerprints on anything from now on.'],no:['Doris, through the hatch: “Not like THAT!”','The water’s gone grey. Jo makes you start again.','No. Take Doris’s rules one at a time.'],h:['Glasses go first. Mugs and cutlery stay together, mugs first. Now where can the plates go, if not straight after the glasses?','Glasses, mugs, cutlery, plates, tin: GMCPT.']},
11:{a:/^(935|0935|2135|935PM)$/,got:['O','Out of order sign','On a hook behind the loo door: the sign Gareth made when the flush broke. OUT OF ORDER. You take it. Later tonight, this loo needs to be very, very empty.'],no:['Someone’s rattling the handle. You’re not in yet.','You knock. “Occupied!” says Uncle Mike, and turns a page.','No. Work out the order first. Not everyone is ahead of you.'],h:['Alfie is in front of everyone except Gran, so the order starts Gran, Alfie. Mike and Dave have to stay together, and you can’t be last.','Gran, Alfie, you, Mike, Dave. Gran takes 8 minutes, Alfie 4 plus 3 for his hands: 15 minutes. You’re in at 9:35.']},
12:{a:/^416253$/,got:['A','Applause','He reaches “Cheers!”, the room bursts into applause, and under cover of the noise nobody hears you crawl out from behind the sofa.'],no:['Gareth squints at the card. “That doesn’t follow.” He starts looking for you.','Doris: “Gareth, you’ve muddled it, love.” Everyone looks round. Duck.','No. Each card finishes the sentence the last one started.'],h:['Only one card starts with a capital letter: it goes first. Each card ends mid-sentence, and only one card finishes it.','The order is “Thank you”, “character”, “without Dad”, “instead”, “Dave’s wedding”, “hang on”. Their corner numbers: 416253.']},
13:{a:/^865$/,got:['W','Walkie-talkie','Under the dressing-up clothes: a walkie-talkie, switched on. The other one is clipped to Doris’s handbag. Poppy put it there. Every word Doris says, you’ll hear.'],no:['The padlock doesn’t budge. Footsteps on the stairs.','Click. Nothing. “Coo-ee? Is someone up there?”','No. Read Poppy’s note again. Count carefully.'],h:['Count carefully: a starfish has arms, not legs. There are two socks, with two eyes on each. A wheelbarrow has one wheel.','Legs: 2 + 4 + 2 = 8. Eyes: 1 + 4 + 1 = 6. Wheels: 3 + 1 + 1 = 5. The code is 865.']},
14:{got:['A','Alibi','Kev and Shelley go back inside and tell everyone you’ve been out in the garden all night, “boring the life out of us”. When Doris asks, that’s where you are.']},
15:{a:/^27$/,got:['Y','“Your taxi’s here”','The app finds you. Nearest driver: 94 minutes away. Price: £86. Night bus it is. But the app has a button that plays its “Your taxi’s here” alert. Hold up your phone, look sorry, and you can leave any conversation instantly.'],no:['“No address found.” The app suggests a car park in Wolverhampton.','That’s next door. The app sends a driver who already hates you.','No. Doris doesn’t tell the truth about everything.'],h:['Doris says the house number is her age backwards. Gran knows her real age.','Doris is really 72, so the house is number 27: it starts with a 2 and it’s on the odd side.']}};`;
const DZ_TALK_JS = String.raw`var TALK=[["Coo-ee! There you are, Hoodini! Still on your own, are you?",[["Mm.",1,"Doris pauses. She isn’t used to “Mm.”"],["Yes, and honestly I’m very happy.",0,"Happy? On your own? Oh, you poor thing. My neighbour’s son is single, you know. He collects lighthouses..."],["Is that a new cardigan, Doris?",0,"Ooh, do you like it? Marks and Spencer. Well. Let me tell you about the queue..."]]],
 ["And how’s work? Still doing that... computer thing?",[["Actually it’s really interesting, I’ve just started a new project—",0,"Ooh, a project! Tell me everything. Start from the beginning. Don’t leave anything out."],["What do you mean, “that computer thing”?",0,"Well, you know. Typing. Our Kevin does typing. Have I told you about our Kevin?"],["It’s fine.",1,"“Fine,” says Doris, slowly. Her eyes narrow. She’s regrouping."]]],
 ["You should come to my Zumba class! Thursday nights!",[["Maybe.",0,"Lovely! I’ll put you down. Bring a towel. And a friend. Do you have friends?"],["I’ve got a bad knee.",1,"“Oh, say no more!” Doris looks at your knee with deep sympathy. She takes a step back."],["I’d love to, but Thursdays are tricky.",0,"Wednesdays, then! There’s a Wednesday class! Silver Steppers!"]]],
 ["Well, I’d better find Gareth. Lovely to—",[["Oh, before you go, Doris...",0,"She turns back. Oh no. Oh no, she’s turned back."],["Lovely to see you too!",1,"And she’s gone. You exhale for the first time in four minutes."],["Doris, can I ask you something?",0,"“Of course, love!” She settles in. She’s cancelled all her plans. For you."]]]];
var TALK2=[["Alright? Don’t see you out here usually. Escaping, are you?",[["Mm.",0,"“Mm,” says Kev. “Ooh, a mystery! Here, Shell, we’ve got a mystery one.” Two more smokers drift over."],["Just getting some air. I’ve been reading about air quality, actually. There’s a new monitoring scheme for postcodes...",1,"Kev’s eyes glaze over. He takes a long drag and looks at the sky."],["Yes. Please don’t tell Doris.",0,"Kev’s face lights up. “Oh, we won’t tell Doris,” he says, loud enough for Doris to hear."]]],
 ["So what do you do with yourself, then?",[["This and that.",0,"“This and that! Sounds dodgy. Go on, what’s “that”?”"],["I’m in compliance. Mainly the reconciliation of quarterly ledgers. Would you like me to walk you through the process?",1,"“No,” says Kev, quickly. He turns slightly away."],["I’d rather not say.",0,"Now he has to know. Everyone has to know. A small crowd has formed."]]],
 ["You coming down the pub after? We always go to the Feathers.",[["I can’t, I’ve got an early start.",0,"“Early start! On a Sunday? What for?”"],["No.",0,"“No?” Kev is delighted. “Why not? One drink. Shell, tell them.”"],["Maybe. Has the Feathers still got that fuse box by the gents? I’ve got a lot of thoughts about fuse boxes.",1,"Kev decides he isn’t going to the Feathers after all. Not if you are."]]],
 ["Here, have you heard about Shelley’s divorce?",[["Is it long? I should say, I collect bus timetables. Mostly the 1990s. I can tell you about those after.",1,"Shelley, who was about to start, stubs out her cigarette and goes inside. Kev follows. You’re alone in the garden."],["No, what happened?",0,"Shelley settles in. It’s a story in eleven parts. You are on part one."],["Mm.",0,"“Mm? MM? She’s been through hell!” Now Shelley’s upset, and Kev wants an apology. A long one."]]]];`;
const DZ_N = 19;
// "Introvert Here... presents" title card, for any of the site's games (Barry, 23 Nov). Put ${PRESENTS_HTML()} at the
// top of the page body and ${PRESENTS_JS} in its script, then call ihPresents(key, skip): key names the game (the card
// shows once per visit per key), skip=true leaves it out (e.g. when carrying on a saved game). The logo fades in without
// its dots, "presents" fades in, then the three dots appear one by one, then it fades away (about 5 seconds; tap to
// skip; never shown to anyone whose device asks for less motion). Styles: .dzi in STYLE. Logo files: brand-logos/presents/.
const PRESENTS_HTML = () => `<div class="dzi" id="dzi" aria-hidden="true"><div class="dzil"><img src="/logo-wide.png?v=${ASSET_V}" alt=""><i></i><i></i><i></i></div><p id="dzip">presents</p><button type="button" id="dzis">Skip</button></div>`;
const PRESENTS_JS = `function ihPresents(key,skip){var o=document.getElementById('dzi');if(!o)return;var done=false,calm=false;try{calm=matchMedia('(prefers-reduced-motion:reduce)').matches||sessionStorage.getItem('ih_dzi_'+key)}catch(_){}
 function end(){if(done)return;done=true;try{sessionStorage.setItem('ih_dzi_'+key,'1')}catch(_){}o.classList.add('bye');setTimeout(function(){o.remove()},800)}
 if(calm||skip){o.remove();return}o.addEventListener('click',end);
 var dots=o.querySelectorAll('i');setTimeout(function(){o.classList.add('on')},150);
 setTimeout(function(){document.getElementById('dzip').classList.add('on')},1400);
 [0,1,2].forEach(function(n){setTimeout(function(){dots[n].classList.add('off')},2900+n*450)});
 setTimeout(end,5000)}`;

// ---------------- Escape From Aunt Doris: pay to unlock (Barry, 23 Nov) ----------------
// Part One is free. After it the game asks £5.99 (was £4.99 until 5 Dec) to unlock the rest (Stripe Checkout, no delivery). On payment the
// buyer gets an unlock code, kept in a cookie on that device and shown to them for use on others ("Already bought it?").
// Without a valid code the page doesn't contain Parts Two and Three at all. Codes live in KV doris:codes
// ({ code: { s: session id, at, live } }). DORIS_PRICE is in pence. On the preview, PREVIEW-DORIS unlocks it for testing.
const DORIS_PRICE = 599;   // £5.99 from 5 Dec (Barry: "I'm undercharging for it")
function dorisCodeFor(sessionId) { let h = 2166136261; for (const c of sessionId + "|doris") { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } let h2 = h ^ 0x9e3779b9; for (const c of sessionId) { h2 ^= c.charCodeAt(0); h2 = Math.imul(h2, 2246822519) >>> 0; }
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let out = ""; for (const n of [h, h2]) for (let i = 0; i < 4; i++) out += A[(n >>> (i * 8)) % 32]; return out.slice(0, 4) + "-" + out.slice(4); }
async function dorisCodes(env) { return (await env.PENDING.get("doris:codes", "json")) || {}; }
async function dorisIssue(env, sessionId, live) {
  const code = dorisCodeFor(sessionId), all = await dorisCodes(env);
  if (!all[code]) { all[code] = { s: sessionId, at: Date.now(), live }; await env.PENDING.put("doris:codes", JSON.stringify(all)); }
  return code;
}
const dorisNorm = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
async function dorisUnlocked(env, code) {
  code = dorisNorm(code); if (!code) return false;
  if (isPreview(env) && code === "PREVIEWDORIS") return true;
  return !!(await dorisCodes(env))[code];
}
const dorisCookie = (code, secure = true) => `ih_doris=${encodeURIComponent(code)}; Path=/; Max-Age=63072000; SameSite=Lax${secure ? "; Secure" : ""}`;
async function dorisCodeApi(request, env) {
  let b = {}; try { b = await request.json(); } catch (_) {}
  const code = dorisNorm(b.code);
  if (!(await dorisUnlocked(env, code))) return json({ ok: false, error: "That code doesn’t work. Check it and try again." }, 400);
  return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json", "Set-Cookie": dorisCookie(code, request.url.startsWith("https:")) } });
}
async function dorisCheckout(env, url) {
  if (isPreview(env)) return json({ error: "This is the preview copy, so payments are switched off. Use the code PREVIEW-DORIS to test." }, 403);
  if (!(await getSecret(env, "stripe_secret_key"))) return json({ error: "Payments aren’t switched on yet. Please try again soon." }, 503);
  const dR = REGIONS[url.searchParams.get("r")] || null, dcur = dR ? dR.cur : "gbp";   // the Interaction Distractions page sells it in local money
  const form = {
    mode: "payment", locale: dR ? dR.locale : "en-GB", allow_promotion_codes: "true",
    "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": dcur, "line_items[0][price_data][unit_amount]": String(DIGITAL["aunt-doris"].online[dcur] || DORIS_PRICE),
    "line_items[0][price_data][product_data][name]": "Escape From Aunt Doris: the full game",
    "line_items[0][price_data][product_data][description]": "The whole game, on this device and any other with your unlock code.",
    "metadata[product]": "doris", "payment_intent_data[metadata][product]": "doris",
    success_url: `${url.origin}${HUB.path}/aunt-doris/unlocked?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${url.origin}${HUB.path}/aunt-doris`,
  };
  try { const s = await stripe(env, "POST", "/checkout/sessions", form); return json({ url: s.url }); }
  catch (e) { console.error("doris checkout", e); return json({ error: "Sorry, payment is unavailable right now." }, 502); }
}
async function dorisThanks(env, url) {
  const id = url.searchParams.get("session_id") || "";
  let s = null; try { if (/^cs_/.test(id)) s = await stripe(env, "GET", "/checkout/sessions/" + id); } catch (_) {}
  if (!s || s.payment_status !== "paid" || (s.metadata || {}).product !== "doris") return html(page("Escape From Aunt Doris", mascotMsg("peek", "Hmm.", "We couldn’t confirm that payment. If you were charged, email admin@mosspit.org and we’ll sort it.", HUB.path + "/aunt-doris", "Back to the game"), { nav: "hub", noindex: true }));
  const code = await dorisIssue(env, s.id, !!s.livemode);
  return html(page("Unlocked", `<div class="dz"><section class="box pz chap"><h1 class="tlogo" style="max-width:420px"><img src="/s/doris-title.png?v=1" alt="Introvert Here: Escape From Aunt Doris" width="1200" height="662"></h1>
<h2 style="font-family:Montserrat;color:#f6efe0;font-size:24px;text-transform:uppercase">Unlocked. Thank you.</h2><p>The whole game is open on this device.</p>
<p>Playing on another phone or computer? Use this code:</p><p class="vcode" style="justify-content:center;margin:6px auto 4px"><span>${esc(code)}</span></p><p class="note">Keep it somewhere. We’ve also emailed your receipt.</p>
<p><a class="btn" href="${HUB.path}/aunt-doris?go=1">Carry on escaping</a></p></section></div>`, { nav: "hub", noindex: true }), 200, { "Set-Cookie": dorisCookie(code) });
}

// ---------------- Silent Night: pay to unlock (Barry, 2 Dec) ----------------
// Floor one is free. After it the game asks £6.99 to unlock floors two to five (Stripe Checkout, no delivery), exactly
// like Aunt Doris: an unlock code, kept in a cookie on that device and shown to the buyer for use on others. Without a
// valid code the page doesn't contain floors two to five. Codes live in KV silent:codes. On the preview, PREVIEW-SILENT
// unlocks it for testing (and payments are switched off there). Local prices come with the .xsu page (ID-00003).
const SN_PRICE = 699;
function snCodeFor(sessionId) { return dorisCodeFor(sessionId + "|silent"); }
async function snCodes(env) { return (await env.PENDING.get("silent:codes", "json")) || {}; }
async function snIssue(env, sessionId, live) {
  const code = snCodeFor(sessionId), all = await snCodes(env);
  if (!all[code]) { all[code] = { s: sessionId, at: Date.now(), live }; await env.PENDING.put("silent:codes", JSON.stringify(all)); }
  return code;
}
async function snUnlocked(env, code) {
  code = dorisNorm(code); if (!code) return false;
  if (isPreview(env) && code === "PREVIEWSILENT") return true;
  return !!(await snCodes(env))[code];
}
const snCookie = (code, secure = true) => `ih_silent=${encodeURIComponent(code)}; Path=/; Max-Age=63072000; SameSite=Lax${secure ? "; Secure" : ""}`;
async function snCodeApi(request, env) {
  let b = {}; try { b = await request.json(); } catch (_) {}
  const code = dorisNorm(b.code);
  if (!(await snUnlocked(env, code))) return json({ ok: false, error: "That code doesn’t work. Check it and try again." }, 400);
  return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json", "Set-Cookie": snCookie(code, request.url.startsWith("https:")) } });
}
async function snCheckout(env, url) {
  if (isPreview(env)) return json({ error: "This is the preview copy, so payments are switched off. Use the code PREVIEW-SILENT to test." }, 403);
  if (!(await getSecret(env, "stripe_secret_key"))) return json({ error: "Payments aren’t switched on yet. Please try again soon." }, 503);
  const sR = REGIONS[url.searchParams.get("r")] || null, scur = sR ? sR.cur : "gbp";   // sold in local money from the .xsu page
  const form = {
    mode: "payment", locale: sR ? sR.locale : "en-GB", allow_promotion_codes: "true",
    "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": scur, "line_items[0][price_data][unit_amount]": String(DIGITAL["silent-night"].online[scur] || SN_PRICE),
    "line_items[0][price_data][product_data][name]": "Silent Night, No Exit in Sight: the full game",
    "line_items[0][price_data][product_data][description]": "Floors two to five, on this device and any other with your unlock code.",
    "metadata[product]": "silent", "payment_intent_data[metadata][product]": "silent",
    success_url: `${url.origin}${HUB.path}/silent-night/unlocked?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${url.origin}${HUB.path}/silent-night?go=1`,
  };
  try { const ss = await stripe(env, "POST", "/checkout/sessions", form); return json({ url: ss.url }); }
  catch (e) { console.error("silent checkout", e); return json({ error: "Sorry, payment is unavailable right now." }, 502); }
}
async function snThanks(env, url) {
  const id = url.searchParams.get("session_id") || "";
  let ss = null; try { if (/^cs_/.test(id)) ss = await stripe(env, "GET", "/checkout/sessions/" + id); } catch (_) {}
  if (!ss || ss.payment_status !== "paid" || (ss.metadata || {}).product !== "silent") return html(page("Silent Night", mascotMsg("peek", "Hmm.", "We couldn’t confirm that payment. If you were charged, email admin@mosspit.org and we’ll sort it.", HUB.path + "/silent-night", "Back to the game"), { nav: "hub", noindex: true }));
  const code = await snIssue(env, ss.id, !!ss.livemode);
  return html(page("Unlocked", `<div class="dz"><section class="box pz chap"><h1 class="tlogo" style="max-width:420px"><img src="/s/sn-title-ih.png?v=1" alt="Introvert Here: Silent Night, no exit in sight" width="1200" height="662"></h1>
<h2 style="font-family:Montserrat;color:#f6efe0;font-size:24px;text-transform:uppercase">Unlocked. Thank you.</h2><p>The whole game is open on this device.</p>
<p>Playing on another phone or computer? Use this code:</p><p class="vcode" style="justify-content:center;margin:6px auto 4px"><span>${esc(code)}</span></p><p class="note">Keep it somewhere. We’ve also emailed your receipt.</p>
<p><a class="btn" href="${HUB.path}/silent-night?go=1">Carry on escaping</a></p></section></div>`, { nav: "hub", noindex: true }), 200, { "Set-Cookie": snCookie(code) });
}

// ---------------- Interaction Distractions: downloads sold on the site (Barry, 29 Nov) ----------------
// Things that aren't clothing: The Escape Plan (digital planner) and Escape From Aunt Doris (the screen-free PDF, plus
// the online game's unlock). Same prices as Etsy (Barry, 29 Nov). Bought one at a time through Stripe Checkout, no
// delivery. The files live in R2 under digital/<id>/ (private: nothing serves that folder except /dl/ below). Each
// purchase gets a random token: /dl/<token> lists the downloads for 7 days (Barry, 29 Nov), checked against Stripe.
// Planner buyers here also get the light 2027 versions (no 20 MB limit off Etsy). Only the five country shops sell
// these; everyone else is sent to Etsy (selling downloads straight to EU buyers would need EU VAT registration).
const DIGITAL = {
  "escape-plan": { code: "ID-00002", slug: "the-escape-plan-id-00002", name: "The Escape Plan", sub: "Digital planner · 2027 and undated", etsy: "https://www.etsy.com/listing/4627941141",
    price: { gbp: 1299, usd: 1599, cad: 2199, aud: 2499, nzd: 2799 },
    pics: ["plan-01", "plan-02", "plan-03", "plan-04", "plan-05", "plan-06", "plan-07", "plan-08", "plan-09", "plan-10", "plan-11", "plan-12", "plan-13", "plan-14"],
    lede: "A proper planner for people who’d rather not have plans.",
    body: `<p>The Escape Plan works every day like any good planner: year, months, weeks and days, all linked, with tabs you can tap from any page. The jokes stay in the headings, the side panels and the Extras, never in the way of your week.</p>
<h3>What you get</h3><ul><li>Digital planner, dark: undated, 504 pages</li><li>Digital planner, light: the same, on warm cream</li><li>2027 dated planners, weeks starting Monday or Sunday, in dark <b>and light</b> (the light ones are a bonus for buying here)</li><li>Printables in A4, A5 and US Letter (49 pages each, light on ink)</li><li>25 stickers</li></ul>
<h3>Inside every planner</h3><ul><li>The year, at a safe distance</li><li>12 months, each with a month in review</li><li>53 weeks, with a social battery for every day</li><li>371 daily pages, each with a different excuse</li><li>The Extras: the RSVP flowchart (every route ends at “No”), event survival plans, people I owe a reply, party bingo, out-of-office lines, the Annual General Meeting (of one) and more</li><li>Hoodini is hiding on twelve pages. There is no prize.</li></ul>
<p class="note">Works in GoodNotes, Notability, Samsung Notes, Noteshelf and any app that lets you write on a PDF. Instant download; nothing is posted.</p>`,
    files: [["The Escape Plan - dark.pdf", "Undated, dark"], ["The Escape Plan - light.pdf", "Undated, light"], ["The Escape Plan 2027 - weeks start Monday.pdf", "2027, Monday start, dark"], ["The Escape Plan 2027 - weeks start Sunday.pdf", "2027, Sunday start, dark"],
      ["The Escape Plan 2027 - weeks start Monday - light.pdf", "2027, Monday start, light"], ["The Escape Plan 2027 - weeks start Sunday - light.pdf", "2027, Sunday start, light"], ["The Escape Plan - printables and stickers.zip", "Printables (A4, A5, US Letter) and 25 stickers"]] },
  "aunt-doris": { code: "ID-00001", slug: "escape-from-aunt-doris-id-00001", name: "Escape From Aunt Doris", sub: "Printable escape room · screen-free", etsy: ETSY_SHOP,
    price: { gbp: 1299, usd: 1599, cad: 2199, aud: 2499, nzd: 2799 },   // £12.99 from 5 Dec (was £9.99), the planner's prices abroad
    pics: ["doris-l1", "doris-l2", "doris-l3", "doris-l4", "doris-l5", "doris-l6"],
    lede: "She’s at every party. Now she’s in a printable escape room.",
    body: `<p>You promised you’d show your face at your cousin Gareth’s housewarming. Your face has been shown. Now you need to get home. Unseen. Unchatted-to. Unhugged. Because somewhere in this house is Gareth’s mum.</p>
<h3>Two ways to play</h3><ul><li><b>The screen-free booklet:</b> a 37-page A4 PDF that works like a gamebook. Print it, grab a pen, and look your answers up in the index at the back. No website, no app, no phone.</li><li><b>Online:</b> play in your browser. Part One is free; unlock the rest for one payment, on any device.</li></ul>
<p class="note">One player. About an hour. No gore: the stakes are a hug.</p>`,
    files: [["Escape From Aunt Doris.pdf", "The screen-free booklet (37 A4 pages)"]],
    online: { gbp: 599, usd: 799, cad: 999, aud: 1099, nzd: 1199 }, game: { path: "/aunt-doris", api: "/api/doris-checkout", free: "play Part One free" } },
  // Silent Night (Barry, 2 Dec): preview only until he puts it live. Prices agreed 2 Dec. The PDF goes into R2 under
  // digital/silent-night/ once Barry approves the final gamebook.
  "silent-night": { code: "ID-00003", slug: "silent-night-no-exit-in-sight-id-00003", name: "Silent Night, No Exit in Sight", sub: "Printable escape room · screen-free", etsy: "https://www.etsy.com/listing/4630974438",   // live on Etsy 2 Dec
    price: { gbp: 1699, usd: 2199, cad: 2999, aud: 3299, nzd: 3699 },
    pics: ["sn-l1", "sn-l2", "sn-l3", "sn-l4", "doris-l5", "doris-l6"],
    lede: "The office Christmas party. Five floors. One fire exit. Everyone wants a word.",
    body: `<p>You said you’d “pop in” to the office Christmas party. You’ve popped. Now you need to get from the fourth floor to the street without a single conversation. Because your colleagues are everywhere: paper crowns, plastic cups, and every one of them wants to know what you’re doing for Christmas.</p>
<h3>Two ways to play</h3><ul><li><b>The screen-free gamebook:</b> a 60-page A4 PDF. Print it, grab a pen, and look your answers up in the index at the back. No website, no app, no phone.</li><li><b>Online:</b> play in your browser. Floor one is free; unlock the other four for one payment, on any device.</li></ul>
<h3>Inside</h3><ul><li>25 puzzles over five floors, plus 5 optional side puzzles: name badges, a cracker joke, Secret Santa, the fridge thief, buzzword bingo, a riddle from security and a very chatty taxi driver</li><li>The horde meter: every wrong answer brings your colleagues a step closer. Five, and you’re Cornered</li><li>A party report and a grade at the end</li></ul>
<p class="note">1 to 6 players. Ideally 1. About 75 minutes. No gore: the stakes are small talk.</p>`,
    files: [["Silent Night, No Exit in Sight.pdf", "The screen-free gamebook (60 A4 pages)"]],
    online: { gbp: 699, usd: 899, cad: 1199, aud: 1299, nzd: 1499 }, game: { path: "/silent-night", api: "/api/silent-checkout", free: "play floor one free" } },
};
const DL_DAYS = 7, DL_MAX = 60;
// The .xsu range (code ID, as in Core's DIGITAL_PRODUCTS; Barry, 29 Nov): its own tab in the shop's row of ranges.
const XSU = { name: ".XSU", line: "Interaction distractions: things to do instead of talking to people. Instant downloads; nothing is posted." };
const XSU_HREF = "/uk/shop?c=ID";
const dSlug = (id) => DIGITAL[id].slug;
const dShown = (id) => !!DIGITAL[id] && (!DIGITAL[id].previewOnly || PV);   // previewOnly: not on the live site until Barry says
const dById = (slug) => Object.keys(DIGITAL).find((k) => DIGITAL[k].slug === slug && dShown(k));
const dlMoney = (p, cur) => (cur === "gbp" ? "£" : "$") + (p / 100).toFixed(2);
function distractionsPage(R, cat) {
  const cur = R ? R.cur : "gbp";
  const present = [...new Set(cat.designs.map((d) => d.coll))];
  const tabs = `<nav class="tabs"><a href="/uk/shop">All ranges</a>${Object.entries(COLLECTIONS).filter(([k]) => present.includes(k)).map(([k, c]) => `<a href="/uk/shop?c=${k}">${esc(c.name)}</a>`).join("")}<a href="${XSU_HREF}" class="on">${esc(XSU.name)}</a></nav>`;
  const tiles = digitalTiles(R);
  return page(".xsu", `<h1>.xsu</h1><p class="muted">${esc(XSU.line)}</p>${tabs}<div class="grid">${tiles}</div>`, { nav: "shop" });
}
function digitalTiles(R) {
  const cur = R ? R.cur : "gbp";
  return Object.entries(DIGITAL).filter(([id]) => dShown(id)).map(([id, d]) => `<a class="tile" style="--fc:${FRAME.ID}" href="/uk/d/${d.slug}"><img loading="lazy" src="/s/${d.pics[0]}.jpg" alt="${esc(d.name)}"><div class="cap"><div><b>${esc(d.name)}</b><span>${esc(d.sub)}</span><span>${dlMoney(d.price[cur], cur)}</span></div><img class="rl" loading="lazy" src="/logo-ID.png?v=1" alt=".xsu"></div></a>`).join("");
}
function digitalPage(id, R) {
  const d = DIGITAL[id], cur = R ? R.cur : "gbp", rk = R ? R.key : "";
  const pics = d.pics.map((p) => `/s/${p}.jpg`);
  const script = `var P=${JSON.stringify(pics)},i=0;function $(x){return document.getElementById(x)}
function show(k){i=(k+P.length)%P.length;$('main').src=P[i];$('count').textContent=(i+1)+' / '+P.length;[].forEach.call($('thumbs').children,function(t,n){t.className=n===i?'on':''})}
$('thumbs').innerHTML=P.map(function(p,n){return '<img src="'+p+'" data-i="'+n+'" alt="">'}).join('');
document.addEventListener('click',function(e){if(e.target.dataset.i)show(+e.target.dataset.i)});$('prev').onclick=function(){show(i-1)};$('next').onclick=function(){show(i+1)};
(function(){var el=document.querySelector('.stage'),x0=null;el.addEventListener('touchstart',function(e){x0=e.touches[0].clientX},{passive:true});el.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>40)show(i+(dx<0?1:-1))},{passive:true})})();
show(0);
function buy(btn,url){btn.disabled=true;var t=btn.textContent;btn.textContent='Opening secure checkout…';fetch(url,{method:'POST'}).then(function(r){return r.json()}).then(function(o){if(o.url){location.href=o.url;return}$('bm').textContent=o.error||'Sorry, payment is unavailable right now.';btn.disabled=false;btn.textContent=t}).catch(function(){$('bm').textContent='Sorry, payment is unavailable right now.';btn.disabled=false;btn.textContent=t})}
$('buy').onclick=function(){buy(this,'/api/digital-checkout?p=${id}&r=${rk}')};if($('buyon'))$('buyon').onclick=function(){buy(this,'${d.game ? d.game.api : ""}?r=${rk}')};`;
  const online = d.online ? `<div class="dbuy"><div><b>Play online</b><span>The rest of the game in your browser</span></div><b class="pr">${dlMoney(d.online[cur], cur)}</b><button class="btn ghost" id="buyon" type="button">Unlock online</button></div><p class="note" style="margin-top:4px">Or <a href="${HUB.path}${d.game.path}" data-gate>${d.game.free}</a> first.</p>` : "";
  return page(d.name, `<div class="design"><div><div class="stagefr"><div class="stage"><img id="main" class="main-img" alt="${esc(d.name)}"><button id="prev" class="nav prev" type="button" aria-label="Previous picture">‹</button><button id="next" class="nav next" type="button" aria-label="Next picture">›</button><div id="count" class="count"></div></div></div><div id="thumbs" class="thumbs"></div></div>
<div><p class="label crumbs"><a href="${XSU_HREF}">← .xsu</a></p><h1 style="margin-top:4px">${esc(d.name)}</h1><p class="gag">${esc(d.lede)}</p>
<div class="dbuy"><div><b>${d.online ? "The booklet (PDF)" : "Instant download"}</b><span>${d.online ? "Print it, play it, no screen" : "All seven files, links for 7 days"}</span></div><b class="pr">${dlMoney(d.price[cur], cur)}</b><button class="btn" id="buy" type="button">Buy now</button></div>${online}<p class="say" id="bm"></p>
<div class="dtext">${d.body}</div></div></div>`, { nav: "shop", desc: d.lede, script, image: `/s/${d.pics[0]}.jpg`, product: { name: d.name, sku: d.code, price: d.price[R ? R.cur : "gbp"] } });
}
async function digitalCheckout(env, url) {
  const id = url.searchParams.get("p"), d = dShown(id) ? DIGITAL[id] : null, R = REGIONS[url.searchParams.get("r")] || null, cur = R ? R.cur : "gbp", pre = R ? R.pre : "/uk";
  if (!d) return json({ error: "That isn’t for sale here." }, 404);
  if (!(await getSecret(env, "stripe_secret_key"))) return json({ error: "Payments aren’t switched on yet. Please try again soon." }, 503);
  const token = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
  const form = {
    mode: "payment", locale: R ? R.locale : "en-GB", allow_promotion_codes: "true",
    "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": cur, "line_items[0][price_data][unit_amount]": String(d.price[cur]),
    "line_items[0][price_data][product_data][name]": d.name + (d.online ? ": the screen-free booklet (PDF)" : ": digital planner"),
    "line_items[0][price_data][product_data][description]": "Instant download. Nothing is posted.",
    "line_items[0][price_data][product_data][images][0]": `${url.origin}/s/${d.pics[0]}.jpg`,
    "metadata[kind]": "digital", "metadata[product]": id, "metadata[token]": token, "metadata[shop]": R ? R.shop : "IH-UK",
    "payment_intent_data[metadata][kind]": "digital", "payment_intent_data[metadata][product]": id,
    "payment_intent_data[description]": `${d.name}. Your downloads (for ${DL_DAYS} days): ${url.origin}/dl/${token}`,
    "custom_text[submit][message]": `Your download links open straight after payment, and stay open for ${DL_DAYS} days.`,
    success_url: `${url.origin}/dl/${token}?s={CHECKOUT_SESSION_ID}`, cancel_url: `${url.origin}${pre}/d/${d.slug}`,
  };
  try { const s = await stripe(env, "POST", "/checkout/sessions", form); return json({ url: s.url }); }
  catch (e) { console.error("digital checkout", e); return json({ error: "Sorry, payment is unavailable right now." }, 502); }
}
// Makes (or finds) a purchase's download record from a paid Stripe session. Used by the webhook and the thank-you page.
async function dlRecord(env, s) {
  const m = s.metadata || {};
  if (m.kind !== "digital" || !DIGITAL[m.product] || !/^[a-z2-9]{18}$/.test(m.token || "") || s.payment_status !== "paid") return null;
  const key = "dl:" + m.token, old = await env.PENDING.get(key, "json");
  if (old) return old;
  const rec = { p: m.product, s: s.id, at: Date.now(), exp: Date.now() + DL_DAYS * 864e5, n: 0, live: !!s.livemode };
  await env.PENDING.put(key, JSON.stringify(rec), { expirationTtl: 400 * 86400 });
  return rec;
}
async function dlOrder(env, s) {   // the order list in the approvals app: a download needs no Printify order
  const key = "shop:order:" + s.id; if (await env.PENDING.get(key)) return;
  const d = DIGITAL[(s.metadata || {}).product] || {}, cust = s.customer_details || {};
  const record = { session: s.id, at: Date.now(), livemode: !!s.livemode, kind: "digital", status: "delivered", note: "Download: links sent on the thank-you page and in the receipt.",
    name: cust.name || "", email: cust.email || "", total: s.amount_total, items: [{ code: (s.metadata || {}).product, name: d.name + " (download)", quantity: 1, amount: s.amount_total }] };
  await env.PENDING.put(key, JSON.stringify(record));
  const list = (await env.PENDING.get("shop:orders", "json")) || []; list.unshift(record); await env.PENDING.put("shop:orders", JSON.stringify(list.slice(0, 500)));
  if (env.ALERT_URL && env.INGEST_SECRET) await fetch(env.ALERT_URL, { method: "POST", headers: { "Content-Type": "application/json", "X-Ingest-Secret": env.INGEST_SECRET }, body: JSON.stringify({ title: record.livemode ? "New download sale" : "Test download sale", body: `${record.name} · ${d.name}`, source: "Shop", link: "/orders" }) }).catch(() => {});
}
async function dlPage(env, url, token) {
  let rec = null;
  if (isPreview(env) && token === "preview-test") rec = { p: DIGITAL[url.searchParams.get("p")] ? url.searchParams.get("p") : "escape-plan", exp: Date.now() + DL_DAYS * 864e5, n: 0, test: true };
  else if (/^[a-z2-9]{18}$/.test(token)) {
    rec = await env.PENDING.get("dl:" + token, "json");
    const sid = url.searchParams.get("s") || "";
    if (!rec && /^cs_/.test(sid)) { try { const s = await stripe(env, "GET", "/checkout/sessions/" + sid); if ((s.metadata || {}).token === token) rec = await dlRecord(env, s); } catch (_) {} }
  }
  const sorry = (h, l) => html(page("Your downloads", mascotMsg("peek", h, l, XSU_HREF, "Back to .xsu"), { noindex: true }));
  if (!rec) return sorry("We can’t find that.", "If you’ve just paid, give it a minute and refresh. Still nothing? Email admin@mosspit.org and we’ll sort it.");
  if (Date.now() > rec.exp) return sorry("These links have closed.", `Download links stay open for ${DL_DAYS} days. Email admin@mosspit.org with your receipt and we’ll open them again.`);
  const d = DIGITAL[rec.p], left = Math.max(1, Math.ceil((rec.exp - Date.now()) / 864e5));
  const list = d.files.map(([f, label], i) => `<a class="dfile" href="/dl/${token}/${i + 1}${rec.test ? "?p=" + rec.p : ""}"><b>${esc(label)}</b><span>${esc(f)}</span></a>`).join("");
  return html(page("Your downloads", `<div class="dl"><h1>Thank you. Here’s ${esc(d.name)}.</h1><p class="muted">Tap each one to download it. These links stay open for ${left} more day${left === 1 ? "" : "s"}; the link is in your email receipt too.</p>
${rec.test ? `<p class="note">Preview test page: the buttons below explain themselves instead of downloading.</p>` : ""}<div class="dfiles">${list}</div>
${rec.p === "escape-plan" ? `<p class="note">On a tablet: open a file in GoodNotes, Notability, Samsung Notes or any PDF app. The stickers are inside the zip.</p>` : `<p class="note">Print it at 100% (“actual size”). Black and white is fine.</p>`}
<p><a class="btn ghost" href="${XSU_HREF}">Back to .xsu</a></p></div>`, { nav: "shop", noindex: true }));
}
async function dlFile(env, url, token, n) {
  if (isPreview(env) && token === "preview-test") return html(page("Preview", mascotMsg("peek", "This is the preview.", "On the real site this button downloads the file.", "/dl/preview-test?p=" + (url.searchParams.get("p") || "escape-plan"), "Back"), { noindex: true }));
  const key = "dl:" + token, rec = /^[a-z2-9]{18}$/.test(token) ? await env.PENDING.get(key, "json") : null;
  if (!rec || Date.now() > rec.exp || rec.n >= DL_MAX) return Response.redirect(url.origin + "/dl/" + token, 302);
  const f = (DIGITAL[rec.p].files[n - 1] || [])[0]; if (!f || !env.PHOTOS) return new Response("Not found", { status: 404 });
  const obj = await env.PHOTOS.get(`digital/${rec.p}/${f}`); if (!obj) return new Response("That file isn’t ready yet. Please email admin@mosspit.org.", { status: 404 });
  rec.n++; await env.PENDING.put(key, JSON.stringify(rec), { expirationTtl: 400 * 86400 });
  return new Response(obj.body, { headers: { "Content-Type": f.endsWith(".zip") ? "application/zip" : "application/pdf", "Content-Disposition": `attachment; filename="${f}"`, "Cache-Control": "private, no-store" } });
}

function dorisPage(cat, print, full) {
  const lock = print ? (ph) => `<p class="ans"><b>Your answer</b><span></span></p>` : (ph, num) => `<div class="lock">${PARTY_LOCK}<form><input name="a" autocomplete="off" autocapitalize="characters" ${num ? 'inputmode="numeric"' : ""} placeholder="${ph}" aria-label="Your answer"><button class="btn" type="submit">Try it</button></form></div>`;
  const meter = print ? "" : `<div class="dm" data-lv="0"><div class="dmf"><img src="/s/doris-1.png?v=1" alt="Aunt Doris"></div><p class="dml">Aunt Doris is at the far end of the room.</p></div>`;
  const tail = print ? `<p class="chk">Check your answer at <b>introverthere.com/doris</b></p>` : `<p class="say" role="status" aria-live="polite"></p><div class="got"></div><div class="hints"></div><p style="text-align:center" class="hintp"><button class="btn ghost hint" type="button">Hint, please</button></p><p class="next"><button class="btn go" type="button">Carry on</button></p>`;
  const chap = (pt, title, body) => `<section class="box pz chap" hidden><p class="pt">${pt}</p><h2>${title}</h2>${body}<p><button class="btn go" type="button">Carry on</button></p></section>`;
  const pz = (n, title, h, body) => `<section class="box pz" data-n="${n}" hidden><p class="step">${n} of ${DZ_N} · ${title}</p>${meter}<h2>${h}</h2>${body}${tail}</section>`;
  const mag = (w, cols) => `<span>${[...w].map((c, i) => `<i style="background:${cols[i % cols.length]};color:#fff">${c}</i>`).join("")}</span>`;
  const steps = [
    `<section class="box pz chap" data-intro><h1 class="tlogo"><img src="/s/doris-title.png?v=1" alt="Introvert Here: Escape From Aunt Doris" width="1200" height="662"></h1>
<img class="dzpic" src="/s/doris-party.jpg?v=1" alt="Hoodini, hood up and hands in his pockets, shuffling past a crowded housewarming party towards the door." width="1672" height="941">
<p>It’s 8pm. Your cousin Gareth’s housewarming. You promised you’d show your face. Your face has been shown.</p><p>Now you need to get home. Unseen. Unchatted-to. Unhugged.</p><p class="coo">Because somewhere in this house is Gareth’s mum. Aunt Doris.</p>
<p><button class="btn go" type="button" id="start">Begin</button></p><p class="note" id="resume" hidden><button class="btn ghost" type="button" id="carry">Carry on where you left off</button></p><p class="note">Your progress is saved on this device.</p></section>`,
    chap("Part one", "She has arrived", `<p class="coo">From the hallway, a voice like a car alarm in a cardigan: “Coo-ee! Hoo-diii-niii!”</p>`),
    pz(1, "The coat pile", "Find your coat.", `<p>Every coat in the house is heaped on the spare bed. Yours is in there somewhere.</p>
<ul class="clues"><li>It has a hood. (Hoods are for hiding in.)</li><li>It isn’t green.</li><li>It has more buttons than the red one.</li><li>It isn’t grey. Grey coats belong to Aunt Doris. Never touch Aunt Doris’s coats.</li><li>Its tag number is under 60.</li></ul>
<div class="coats">${DZ_COATS.map(partyCoat).join("")}</div>${lock("Tag number", 1)}`),
    `<section class="box pz talk" data-n="2" hidden><p class="step">2 of ${DZ_N} · Cornered</p>${meter}<h2>She’s found you.</h2><p>You turn round with your coat and there she is, between you and the door. Her arms are already starting to open.</p>${print ? dzTalkPrint() : `<div class="tk"></div>`}${tail}</section>`,
    pz(3, "The dead phone", "Charge your phone.", `<p>Your phone is on 2%. Gareth’s chargers live in a kitchen drawer with a three-digit lock, and there’s a note stuck to it:</p>
<div class="note-y">Charger drawer! Code’s on the fridge. Sorry, the kids keep moving the letters. G x</div><p>The fridge:</p>
<div class="magnets">${mag("ENO", ["#c3161c", "#2a62c9", "#e1aa3b"])}${mag("XSI", ["#3f8a3a", "#c3161c", "#2a62c9"])}${mag("NNIE", ["#e1aa3b", "#3f8a3a", "#c3161c", "#2a62c9"])}</div>${lock("Drawer code", 1)}`),
    chap("Part two", "She’s got the photo album", `<p class="coo">Doris is asking Gareth if he’s seen you. Gareth says you were here a minute ago. Thanks, Gareth.</p><p class="coo">Then, from the conservatory: “Ooh, everyone, come and look at these!”</p>`),
    pz(4, "The photo album", "Steal the evidence.", `<p>Doris has the family album open on the coffee table and a small crowd round her. She’s working up to your baby photos, and she’s saving “the best one” for last. It’s on this page. You have one chance to slip it out while she’s pouring a sherry.</p>
<div class="photos">${DZ_PHOTOS.map(([cap, yr], i) => `<figure><b>${i + 1}</b><figcaption>${cap}<small>${yr}</small></figcaption></figure>`).join("")}</div>
<div class="txt" style="background:#3a1416"><small>Aunt Doris, to the room</small>Wait till you see this one. All dressed up, the little love, and crying their eyes out. It was the summer before they started school.</div>
<div class="txt"><small>Gareth, muttering</small>We both started school the September after we turned four. She always gets that wrong.</div>
<p>Which photo do you take?</p>${lock("Number", 1)}`),
    pz(5, "The tea round", "Make the teas.", `<p>You’re halfway to the back door when Doris spots you. “Ooh, you’re near the kettle! Be a love and do the teas.” Then she reels off the orders, and goes to find a plate for the biscuits.</p>
<div class="txt" style="background:#3a1416"><small>Aunt Doris</small>Mine’s milk and two sugars. Gareth has the same as me, he always has. Our Dave has one less than Gareth, he’s cutting down for his marathon. Uncle Mike has double whatever Dave has. And your Gran has as many as the rest of us put together, she’s ninety-four, she can do what she likes.</div>
<div class="txt"><small>Gran, from her chair</small>I can’t have sugar, I’m diabetic. She knows that. Give me sweeteners instead. However many sugars she just said for me, that many sweeteners.</div>
<div class="txt"><small>Gareth, passing</small>Dad’s off sugar too since his check-up. Same for him: sweeteners instead, the number Mum said.</div>
<p>How many sugars go on the tray, and how many sweeteners? (Sugars first, then sweeteners.)</p>${lock("Sugars, sweeteners", 1)}`),
    pz(6, "Charades", "Guess the phrase.", `<p>Uncle Mike has started a game of charades in the living room, and you’ve been put on Doris’s team. Nobody can leave until your team gets one right. Uncle Mike stands up.</p>
<ul class="clues"><li>He holds up three fingers. Three words.</li><li>First word: he holds his arm up like a branch, then flutters his fingers slowly down to the carpet.</li><li>Second word: he points at himself.</li><li>Third word: he tugs his ear. Then he takes out his wallet, hands Gareth a fiver, and wags his finger: he wants it back.</li></ul>
<div class="txt" style="background:#3a1416"><small>Aunt Doris</small>Autumn! Tree! Falling over! Paying the milkman!</div><p>What’s the phrase?</p>${lock("The phrase", 0)}`),
    pz(7, "The group photo", "Stay out of the picture.", `<p>“Family photo! Everyone in the garden!” Gareth is setting up his phone on a wall. The only way to stay out of it is to stand directly behind somebody tall enough to hide you.</p>
<ul class="clues"><li>Uncle Mike is the tallest of them all, but he’s done his back in, so he’s sitting on a chair at the front.</li><li>Gran is in a chair at the front too.</li><li>Cousin Dave is taller than Aunt Doris, and shorter than Gareth.</li><li>Doris has her heels on tonight, which make her two inches taller than Dave.</li><li>Even in heels, she’s shorter than Gareth.</li><li>Gareth sets a ten-second timer, then runs round and kneels at the front, next to Gran.</li></ul><p>Who do you stand behind?</p>${lock("Their name", 0)}`),
    pz(8, "Sam’s text", "Get your story straight.", `<p>Your phone buzzes. It’s Sam, the only friend who gets it, with your excuse for leaving. Sam’s phone has a fault: it shifts letters along the alphabet, and the further into a word it gets, the worse it is. Sam has never fixed it. Sam signs every message, and when it’s urgent, signs it SAMMY.</p>
<div class="txt"><small>Sam</small>TCB UJH CQLPJX JU MGDONTN<br>— TCPQD</div><p>What’s broken at your house tonight? (One word.)</p>${lock("One word", 0)}`),
    pz(9, "The exits", "Choose your way out.", `<p>There are five ways out: the front door, the kitchen door, the garden door, the garage, and the window in the downstairs loo. Four of them are guarded:</p>
<ul class="clues"><li><b>Gareth</b> hasn’t left his sourdough starter all night. It lives by the kitchen door.</li><li><b>Cousin Dave</b> is doing calf stretches for his marathon, somewhere he can feel grass under his feet.</li><li><b>Uncle Mike</b> is standing next to his new car, waiting for someone to ask about it.</li><li><b>Aunt Doris</b> has positioned herself where she can catch everyone on their way out, and she would never, ever stand near a toilet.</li></ul><p>Which way do you go?</p>${lock("Your exit", 0)}`),
    chap("Part three", "Deeper in the house", `<p class="coo">The loo window it is. One problem: it’s only nine o’clock, and this party is nowhere near over.</p><p>Until the house goes quiet: keep moving, keep out of sight, keep your mouth shut.</p>`),
    pz(10, "The washing-up", "Do it her way.", `<p>You duck into the kitchen. Bad move. Gareth’s partner Jo hands you a pair of rubber gloves and points at the sink. Five lots of washing-up, one sink of water. Then Doris’s head appears through the serving hatch.</p>
<div class="txt" style="background:#3a1416"><small>Aunt Doris, through the hatch</small>Not like that! There’s a proper way! Glasses first, while the water’s clean. Cutlery straight after the mugs, so the spoons can soak. The roasting tin goes in after the plates, never before, it ruins the water. And don’t do the plates straight after the glasses, they’ll go all greasy.</div>
<p>On the side: the roasting <b>T</b>in, <b>P</b>lates, <b>G</b>lasses, <b>C</b>utlery and <b>M</b>ugs. In what order do you wash them? (Type the first letters.)</p>${lock("Five letters", 0)}`),
    pz(11, "The loo queue", "Get in the loo.", `<p>Your way out is the window in the downstairs loo. So is everyone else’s way in. There’s a queue, and Gran goes in at exactly 9:20.</p>
<ul class="clues"><li>Alfie (five, desperate) is in front of everyone except Gran.</li><li>Cousin Dave is right behind Uncle Mike. They’re talking about Dave’s splits.</li><li>You’re not at the back. Somebody let you in, sadly.</li></ul>
<table class="rounds"><tr><th>Who</th><th>How long they take</th></tr><tr><td>Gran</td><td>8 minutes</td></tr><tr><td>Alfie</td><td>4 minutes, then Jo makes him wash his hands for another 3, singing</td></tr><tr><td>Uncle Mike</td><td>6 minutes (he takes the paper)</td></tr><tr><td>Cousin Dave</td><td>2 minutes (he times it)</td></tr></table>
<p>What time do you get in? (Type it like 9:30.)</p>${lock("Time", 0)}`),
    pz(12, "Gareth’s speech", "Put the speech in order.", `<p>Gareth taps a glass. Speech. You dive behind the sofa. Gareth drops his cue cards, and they slide under the sofa, right to you. “Can someone pass those back? In order, please!” If they come out wrong, he’ll come round to look for them. And find you.</p>
<div class="cards">${DZ_CARDS.map(([n, t]) => `<div class="card"><b>${n}</b>${t}</div>`).join("")}</div>
<p>What order do they go in? (Type the corner numbers.)</p>${lock("Six numbers", 1)}`),
    pz(13, "The kids’ room", "Hide in the toy box.", `<p>You slip upstairs into the kids’ room. Then, from the landing: “Coo-ee? Hoodini? Are you up here, love?” The only thing big enough to hide in is the toy box, and Poppy has put a padlock on it. Taped to the lid, in crayon:</p>
<div class="note-y">SEKRET CODE. 1st number = how many LEGS on the top shelf. 2nd number = how many EYES on the middle shelf. 3rd number = how many WHEELS on the bottom shelf. From Poppy (6)</div>
<ul class="clues"><li><b>Top shelf:</b> a teddy bear, a rocking horse, a toy penguin and a starfish.</li><li><b>Middle shelf:</b> a pirate with an eyepatch, a pair of socks with two googly eyes on each sock, an owl that’s lost one of its button eyes, and a bouncy ball.</li><li><b>Bottom shelf:</b> a tricycle, a wheelbarrow and a unicycle.</li></ul>${lock("3-digit code", 1)}`),
    `<section class="box pz talk" data-n="14" data-who="Kev" data-no="That only made them more interested. Another smoker wanders over." hidden><p class="step">14 of ${DZ_N} · The smokers</p>${meter}<h2>Bore them.</h2><p>Doris has gone back down. You slip out of the back door for one breath of air. The smokers are out here: Uncle Mike’s mate Kev and Shelley from next door. They turn, as one.</p><p>Careful. Short answers won’t work out here. Smokers love a mystery.</p>${print ? dzTalkPrint("TALK2", "Kev", "Get away from the smokers.") : `<div class="tk"></div>`}${tail}</section>`,
    pz(15, "The taxi app", "Book your way out.", `<p>Back in the kitchen, you open the taxi app. It wants Gareth’s address, and you’ve no idea what number it is. You’ve only been here once. Tonight.</p>
<ul class="clues"><li>A card on the fridge: “Welcome to number 2_!” Someone’s spilt wine on the second digit.</li><li>Gareth’s text from last week: “We’re on the odd side of Larkspur Close.”</li></ul>
<div class="txt" style="background:#3a1416"><small>Aunt Doris, to someone by the kettle</small>Isn’t it lovely? And the house number’s my age backwards! Sixty-two, I am. Well. Sixty-two and a bit.</div>
<div class="txt"><small>Gran, from her chair</small>She’s ten years older than she says. I should know. I was there.</div><p>What number is Gareth’s house?</p>${lock("House number", 1)}`),
    chap("Part four", "Don’t look behind you", `<p class="coo">She’s checked the garden. She’s checked the loo queue. She is now checking the coats. She will notice one is missing.</p><p>Time to go.</p>`),
    pz(16, "The playlist", "Wait for the slow one.", `<p>When the slow song comes on, everyone pairs off in the living room and nobody watches the hall. Gareth’s speaker is showing tonight’s playlist, A to Z. Shuffle is on: the number on the right of each song is the order it will actually play in. The first song started at exactly 10:00.</p>
<div class="playlist"><div><span style="flex:1">Grab Your Partner, Don’t Grab Me</span><em>3:00</em><em>120 bpm</em><b class="pl">7</b></div><div><span style="flex:1">Hold Me Closer, Auntie</span><em>4:00</em><em>64 bpm</em><b class="pl">6</b></div><div><span style="flex:1">Let’s All Go Round Gareth’s</span><em>3:00</em><em>118 bpm</em><b class="pl">2</b></div><div><span style="flex:1">Nobody Leaves This Party</span><em>4:00</em><em>126 bpm</em><b class="pl">8</b></div><div><span style="flex:1">Oh No, It’s the Conga</span><em>5:00</em><em>132 bpm</em><b class="pl">3</b></div><div><span style="flex:1">Shots! Shots! Shots! (Doris Remix)</span><em>3:00</em><em>128 bpm</em><b class="pl">5</b></div><div><span style="flex:1">Small Talk (Extended Mix)</span><em>4:00</em><em>124 bpm</em><b class="pl">1</b></div><div><span style="flex:1">Who Brought the Ukulele?</span><em>2:00</em><em>140 bpm</em><b class="pl">4</b></div></div><p>What time does the slow song start? (Type it like 10:30.)</p>${lock("Time", 0)}`),
    pz(17, "The hallway", "Time your run.", `<p>To reach the loo window you have to cross the hall, and four people keep walking through it, exactly on these minutes:</p>
<table class="rounds"><tr><th>Who</th><th>Walks through the hall at</th></tr><tr><td>Gareth</td><td>10:00, then every 3 minutes</td></tr><tr><td>Aunt Doris</td><td>10:01, then every 4 minutes</td></tr><tr><td>Cousin Dave</td><td>10:00, then every 5 minutes</td></tr><tr><td>Pat, Gran’s carer</td><td>10:02, then every 6 minutes</td></tr></table>
<p>You need a minute while the slow song is playing when none of them is in the hall. You know when it starts. The playlist says how long it lasts.</p><p>What time do you go? (Type it like 10:30.)</p>${lock("Time", 0)}`),
    pz(18, "The back gate", "Crack the gate code.", `<p>You’re out of the loo window and into the garden. It’s 10:21. The back gate has a keypad, and a new sticker from Jo: SIX DIGITS NOW. Your phone buzzes:</p>
<div class="txt"><small>Sam</small>Gate code is the word on the back of something in your pocket, typed on the keypad. Jo’s added two digits on the end: how many minutes you’ve got left till your bus.</div>
<div class="txt" style="background:#3a1416"><small>The walkie-talkie, crackling</small>Has anyone seen Hoodini’s coat?</div>
<div class="keys" aria-hidden="true">${DZ_KEYS.map(([n, l]) => `<b>${n}<small>${l || "&nbsp;"}</small></b>`).join("")}</div>${lock("6-digit code", 1)}`),
    pz(19, "Your front door", "One last code.", `<p>The night bus drops you at the end of your road. Your street. Your door. Your own keypad.</p><p>You set this code years ago. It’s the sign you’d hang on your whole life, if you could, both sides of it: the front first, then the back. And tonight, you’ve been collecting it all along. Though somewhere along the way, you picked up the back halfway through the front.</p>
<p>Your kit, in the order you got it:</p><div class="kit" id="kitlist"></div>${lock("Your code", 0)}`),
    `<section class="box pz sting" data-end hidden><p class="pt step">The end</p><h2>You’re home.</h2><img class="dzpic" src="/s/doris-home.jpg?v=1" alt="Hoodini home at last, slumped against his front door, a Do Not Disturb sign on the handle and a mug of tea steaming by the lamp." width="1672" height="941" loading="lazy"><p>Door locked. Kettle on. Hood up. On the handle, the sign goes up: DO NOT DISTURB. On the back, facing you: GO AWAY. Nobody knows you’ve gone.</p><p id="won"></p>
<p>And then your phone buzzes.</p><div class="txt"><small>Aunt Doris</small>Lovely to see you Hoodini!! Same time at Christmas? xx</div><h2 class="ttl" style="font-size:clamp(34px,8vw,54px)">She’ll be back.</h2>
<p style="text-align:center"><button class="btn" type="button" id="share">Share your escape</button></p>
${gameTee(cat || { designs: [], garmentOrder: [] }, ["IH-00012", "IH-00010", "IH-00014"], "Survived Doris? Dress for the next one.")}
<p style="text-align:center"><button class="btn ghost" type="button" id="again">Play again</button> <a class="btn ghost" href="${HUB.path}">Back to the room</a></p></section>`,
  ];
  const hug = `<div class="hug" id="hug" hidden role="dialog" aria-label="Caught"><div class="in"><div class="hugpic"><img src="/s/doris-hug.png?v=2" alt="Aunt Doris, eyes shut and beaming, crushing you in a hug, your feet off the ground"></div><p class="ttl">Hug.</p><p>She holds on. And holds on. “Ooh, it’s so lovely to see you! You’ve lost weight! Have you met anyone?”</p><p>Five minutes later, she lets go.</p><p class="note">+5 minutes on your time</p><p><button class="btn" type="button" id="hugok">Back away slowly</button></p></div></div><div class="hug kitd" id="kitd" hidden role="dialog" aria-label="Your kit"><div class="in"><h2>Your kit</h2><div id="kitl"></div><p style="text-align:center;margin:0"><button class="btn" type="button" id="kitok">Back to it</button></p></div></div>`;
  if (print === "paper") return dzPaperDoc(steps);
  if (print) return dzPrintDoc(steps);
  if (!full) {   // Part One only, then the paywall where Part Two would begin
    const k = steps.findIndex((x) => x.includes(">Part two<"));
    const pay = `<section class="box pz chap" data-pay hidden><p class="pt">End of Part One</p><h2>She’s still out there</h2>
<p class="coo">Doris has the photo album out. Your coat’s on, your phone’s charged, and you’re nowhere near the door.</p>
<p>Sixteen more puzzles, in three more parts, stand between you and your sofa: the photo album, the tea round, charades, the washing-up, the loo queue, Gareth’s speech, the kids’ room, the smokers, the slow dance, the back gate and your own front door.</p>
<p style="font-size:20px;font-weight:800;margin:14px 0 4px">Two ways to carry on</p><p class="note" style="margin-top:0">Unlock the rest online, or get the screen-free booklet to print. Both are in Interaction Distractions.</p>
<p><a class="btn" href="/uk/d/escape-from-aunt-doris-id-00001" id="dzgo">Carry on escaping</a></p>
<details class="dzhave"><summary>Already bought it? Enter your code</summary><form id="dzcf"><input id="dzci" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX" aria-label="Your unlock code"><button class="btn ghost" type="submit">Unlock</button></form><p class="say" id="dzcm"></p></details></section>`;
    steps.splice(k, steps.length - k - 1, pay);
  }
  // "Introvert Here... presents" (Barry, 23 Nov): a five-second title card, like a film studio's. The logo fades in
  // without its dots, "presents" fades in, then the three dots appear one by one, then it fades into the game. Tap to skip; skipped for
  // anyone whose device asks for less motion, and shown once per visit.
  const intro = PRESENTS_HTML();
  return page("Escape From Aunt Doris", `${intro}<div class="dz">${steps.join("")}${hug}<p class="note"><a href="${HUB.path}">← Back to the room</a></p></div>`, { nav: "hub", font: "Creepster", desc: "Escape From Aunt Doris: a spoof horror escape room for people who'd rather be at home.", script: `
(function(){var $=function(q,r){return (r||document).querySelector(q)},$$=function(q,r){return [].slice.call((r||document).querySelectorAll(q))};
var S=$$('.pz'),cur=0,st={at:0,ms:0,hints:0,done:{}},t0=0,N=${DZ_N};
// answers (letters and digits only), what each puzzle leaves you with, wrong-answer lines, and two hints each
${DZ_P_JS}
// Aunt Doris walks towards you: each wrong answer is a step closer; the fourth is a hug. Hints are free.
var DL=['Aunt Doris is at the far end of the room.','“Coo-ee!” She’s spotted you.','She’s weaving through the guests towards you.','Arms open. One more wrong move.'];
function setLv(m,lv){m.dataset.lv=lv;$('img',m).src='/s/doris-'+(lv+1)+'.png?v=1';$('.dml',m).textContent=DL[lv]}
[1,2,3,4,'hug'].forEach(function(k){new Image().src='/s/doris-'+k+'.png?v=1'});
function closer(s){var m=$('.dm',s);if(!m)return;var lv=+m.dataset.lv+1;if(lv>=4){lv=0;tick();st.ms+=300000;st.hugs=(st.hugs||0)+1;save();$('#hug').hidden=false;$('#hugok').focus()}setLv(m,lv)}
$('#hugok').addEventListener('click',function(){$('#hug').hidden=true});
// "Your kit" (Barry, 25 Nov): everything collected so far, with what each one said, so clues like the bus time can be looked up again.
function kitOpen(){var ks=Object.keys(P).map(Number).filter(function(k){return st.done[k]&&P[k].got}).sort(function(a,b){return a-b});
 var l=$('#kitl');l.innerHTML='';if(!ks.length){l.innerHTML='<p class="none">Nothing yet. Your pockets are empty.</p>'}else{var ol=document.createElement('ol');ks.forEach(function(k){var li=document.createElement('li'),b=document.createElement('b');b.textContent=P[k].got[1];li.appendChild(b);li.appendChild(document.createElement('br'));li.appendChild(document.createTextNode(P[k].got[2]));ol.appendChild(li)});l.appendChild(ol)}
 $('#kitd').hidden=false;$('#kitd .in').scrollTop=0;$('#kitok').focus({preventScroll:true})}
$('#kitok').addEventListener('click',function(){$('#kitd').hidden=true});
function save(){try{localStorage.setItem('ih_doris',JSON.stringify(st))}catch(_){}}
function load(){try{return JSON.parse(localStorage.getItem('ih_doris')||'null')}catch(_){return null}}
function fmt(ms){var m=Math.floor(ms/60000),s=Math.round(ms/1000)%60;return m+' min '+s+' sec'}
function tick(){if(t0){st.ms+=Date.now()-t0;t0=Date.now()}}
function show(i){i=Math.max(0,Math.min(i,S.length-1));tick();cur=i;st.at=i;st.max=Math.max(st.max||0,i);save();S.forEach(function(s,k){s.hidden=k!==i});var s=S[i];var fw=$('.bnav .fw',s);if(fw)fw.hidden=i>=st.max;if(s.dataset.n&&st.done[s.dataset.n]&&!s.dataset.r)looksSolved(s);var bk=$('.bnav .bk',s);if(bk)bk.hidden=i<=1;if(i>0&&!t0)t0=Date.now();if(s.hasAttribute('data-pay'))t0=0;var dm=$('.dm',s);if(dm)setLv(dm,0);
 if(s.classList.contains('talk')&&!st.done[s.dataset.n])talkStart(s);if(s.dataset.n===String(N))$('#kitlist').innerHTML=Object.keys(P).map(Number).filter(function(k){return k<N}).sort(function(a,b){return a-b}).map(function(k){return '<span>'+P[k].got[1]+'</span>'}).join('');
 if(s.hasAttribute('data-end')){st.fin=1;save();$('#won').textContent='Time: '+fmt(st.ms)+'. Hints used: '+st.hints+'. Hugs: '+(st.hugs||0)+'.';t0=0}
 window.scrollTo(0,Math.max(0,s.getBoundingClientRect().top+scrollY-90));var inp=$('input',s);if(inp)setTimeout(function(){inp.focus({preventScroll:true})},300)}
function looksSolved(s){var n=s.dataset.n,p=P[n];s.dataset.r=1;$('.say',s).textContent='';var l=$('.lock',s);if(l)l.classList.add('open');$('.hintp',s).hidden=true;
 if(p.got){var g=$('.got',s);g.innerHTML='<b>Added to your kit: '+p.got[1]+'</b><br>'+p.got[2];g.classList.add('on')}else $('.say',s).textContent='Click. It opens.';
 if(n!==String(N))$('.next',s).classList.add('on')}
function solved(s){var n=s.dataset.n;st.done[n]=1;save();looksSolved(s);if(n===String(N))setTimeout(function(){show(cur+1)},900)}
// Back and Forward (Barry, 21 Nov): every screen after the first can go back, so earlier clues can be looked at again.
// Forward returns to the furthest screen reached. Solved puzzles show as solved when revisited.
S.forEach(function(s,k){if(!k||s.hasAttribute('data-end'))return;var nav=document.createElement('p');nav.className='bnav';nav.innerHTML='<button class="btn ghost bk" type="button">← Back</button><button class="btn ghost kb" type="button">Your kit</button><button class="btn ghost fw" type="button" hidden>Forward →</button>';$('.kb',nav).addEventListener('click',kitOpen);s.insertBefore(nav,s.firstChild);
 $('.bk',nav).addEventListener('click',function(){show(Math.max(1,cur-1))});$('.fw',nav).addEventListener('click',function(){show(st.max)})});
$$('.go').forEach(function(b){b.addEventListener('click',function(){if(b.id==='start')fresh();show(cur+1)})});
var prev=load(),go=false;try{go=/[?&]go=1/.test(location.search)||sessionStorage.getItem('ih_doris_go');sessionStorage.removeItem('ih_doris_go')}catch(_){}
if(prev&&prev.at>0&&!prev.fin){$('#resume').hidden=false;$('#carry').addEventListener('click',function(){st=prev;show(prev.at)})}
// a fresh game: forget progress and put every puzzle back as it was
function fresh(){st={at:0,ms:0,hints:0,done:{},max:0};t0=0;S.forEach(function(x){delete x.dataset.r;var l=$('.lock',x);if(l)l.classList.remove('open','no');var g=$('.got',x);if(g){g.classList.remove('on');g.innerHTML=''}var nx=$('.next',x);if(nx)nx.classList.remove('on');var hp=$('.hintp',x);if(hp)hp.hidden=false;var hs=$('.hints',x);if(hs)hs.innerHTML='';var hb=$('.hint',x);if(hb){hb.hidden=false;hb.textContent='Hint, please';hb.classList.remove('give')}var inp=$('input',x);if(inp)inp.value='';var sy=$('.say',x);if(sy)sy.textContent=''});save()}
$('#again').addEventListener('click',function(){fresh();show(0)});
$('#share').addEventListener('click',function(){var m=Math.max(1,Math.round(st.ms/60000)),h=st.hugs||0;
 ihShare('I escaped Aunt Doris in '+m+' minute'+(m===1?'':'s')+(h?' and only got hugged '+(h===1?'once':h===2?'twice':h+' times'):' without a single hug')+'. Can you get out?',location.origin+location.pathname,this)});
${SHARE_JS}
S.forEach(function(s){var n=s.dataset.n;if(!n)return;var p=P[n],tries=0;
 var f=$('form',s);if(f)f.addEventListener('submit',function(e){e.preventDefault();if(st.done[n]&&$('.next.on',s))return;var v=String($('input',s).value).toUpperCase().replace(/[^A-Z0-9]/g,'');if(!v)return;
  if(p.a.test(v))solved(s);else{var l=$('.lock',s);l.classList.remove('no');void l.offsetWidth;l.classList.add('no');$('.say',s).textContent=p.no[tries++%p.no.length];closer(s)}});
 $('.hint',s).addEventListener('click',function(){var used=$('.hints',s).children.length;if(used<p.h.length){var q=document.createElement('p'),last=used===p.h.length-1;q.textContent=(last?'The answer: ':'')+p.h[used++];if(last)q.className='ans';$('.hints',s).appendChild(q);st.hints++;save()}if(used>=p.h.length)this.hidden=true;else{this.textContent='Just tell me the answer';this.classList.add('give')}})});
// puzzle 2: the conversation. The right reply gives her nothing; any other reply keeps her going.
${DZ_TALK_JS}
var TALKS={2:TALK,14:TALK2},tk={};function talkStart(s){var n=s.dataset.n;if(st.done[n])return;tk[n]=0;$('.tk',s).innerHTML='';talkNode(s)}
function talkNode(s){var n=s.dataset.n,T=TALKS[n],who=s.dataset.who||'Aunt Doris',box=$('.tk',s),node=T[tk[n]],d=document.createElement('div');d.className='d';d.innerHTML='<small>'+who+'</small>';d.appendChild(document.createTextNode(node[0]));box.appendChild(d);
 var o=document.createElement('div');o.className='opts';node[1].forEach(function(r){var b=document.createElement('button');b.className='btn ghost';b.type='button';b.textContent=r[0];b.addEventListener('click',function(){
  o.remove();var me=document.createElement('div');me.className='me';me.textContent=r[0];box.appendChild(me);var back=document.createElement('div');back.className='d';back.innerHTML='<small>'+who+'</small>';back.appendChild(document.createTextNode(r[2]));box.appendChild(back);
  if(r[1]){tk[n]++;if(tk[n]<T.length)setTimeout(function(){talkNode(s)},500);else solved(s)}else{var say=$('.say',s);say.textContent=s.dataset.no||'That gave her something to work with. She edges closer.';closer(s);setTimeout(function(){box.innerHTML='';say.textContent='';tk[n]=0;talkNode(s)},2200)}});o.appendChild(b)});box.appendChild(o)}
addEventListener('pagehide',function(){tick();save()});setInterval(function(){tick();save()},5000);if(go&&prev&&prev.at>0&&!prev.fin){st=prev;show(prev.at)}else show(0);
${PRESENTS_JS}
ihPresents('dorisgame',st.at>0||!!go);
var buy=$('#dzcf');if(buy){var go2=$('#dzgo');if(go2)go2.addEventListener('click',function(){tick();save()});
 $('#dzcf').addEventListener('submit',function(e){e.preventDefault();var c=$('#dzci').value;fetch('/api/doris-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:c})}).then(function(r){return r.json()}).then(function(o){if(o.ok){tick();save();try{sessionStorage.setItem('ih_doris_go','1')}catch(_){}location.reload()}else $('#dzcm').textContent=o.error}).catch(function(){$('#dzcm').textContent='Couldn’t check that just now. Try again.'})})}})();` });
}

// ---------------- Silent Night, No Exit in Sight (the second full escape room) ----------------
// Barry's title and plan (1 Dec, docs/shop/SILENT_NIGHT_PLAN.md): the office Christmas party, and you have to get from
// the fourth floor to the street without a single conversation. The threat is the horde: your colleagues, all of them,
// in paper crowns. Every wrong answer brings them a step closer (frames sn-1 to sn-5); a wrong answer at the fifth is
// "Cornered" (sn-cornered.png, +5 minutes). 25 main puzzles and 7 optional side puzzles over five floors; each floor
// has a boss puzzle. (Finding Hoodini in each floor's picture was tried and dropped: Barry, 2 Dec.)
// Built a floor at a time on the preview; live at /uk/escape-room/silent-night since 2 Dec (Barry).
// Floors one (the party: puzzles 1 to 5, side puzzle A), two (the kitchen: 6 to 10, B) and three (the meeting rooms: 11 to 15, C) four (the stairs: 16 to 20, D) and five (reception: 21 to 25, E) are built: the whole game. The floor bosses' kit items spell the front door code, HOME. The art is Barry's (ChatGPT): R2 site/sn-*.
// All wording is a draft for Barry.
const SN_N = 25;
// Name badges (puzzle 1): HR's new system moves every vowel one along (A>E, E>I, I>O, O>U, U>A). Only badge 6 is
// HOODINI moved that way; the others are colleagues' (Linda, Priya, Gary, Sue) or near misses.
const SN_BADGES = ["LONDE", "HUUDINI", "PROYE", "GERY", "HOODONO", "HUUDONO", "SAI", "HUADUNU"];
// The karaoke screen (side puzzle A): first letters of the missing words read SHUSH.
// The mug cupboard (side puzzle B): only mug 8 fits every clue.
const SN_MUGS = [["WORLD’S BEST BOSS", "white", 1], ["I ♥ SPREADSHEETS", "white", 1], ["LIVE LAUGH LOVE", "white", 1], ["DO NOT TALK TO ME UNTIL I’VE HAD THIS", "white", 0],
  ["TEAM PLAYER", "blue", 1], ["PLEASE GO AWAY", "blue", 1], ["WORLD’S OKAYEST COLLEAGUE", "white", 1], ["I’M NOT ANTISOCIAL. I’M JUST NOT SOCIAL", "white", 1]];
// The slideshow (side puzzle C): only slide 6 fits every clue.
// The booking signs (puzzle 11, Barry 2 Dec: replaced a who-goes-where puzzle). Ida Way = hide away.
const SN_DOORS = [["Slideshow", "Linda (HR)"], ["Photo booth", "Sue"], ["Speech rehearsal", "The boss"], ["Private meeting", "Ida Way"], ["Quick call", "Gary"]];
const SN_SLIDES = ["Summer barbecue: everyone round the grill, waving.", "Bowling night: Gary mid-throw, the whole team cheering behind him.", "The charity bake sale: Sue holding a cake, and a figure in a hood at the very edge, facing away.",
  "The away day: everyone in hard hats, and a figure in a hood at the end of the row, looking straight at the camera.", "Quiz night: a table of six in paper hats, one of them wearing it on top of a hood.", "The office move: boxes everywhere, and a hooded figure behind a pot plant, facing away.",
  "Linda’s birthday: cake, candles, everyone singing.", "Five-a-side football: the team in matching shirts."];
// The boss's buzzword bingo card (puzzle 15): the middle column finishes on FAMILY.
const SN_BINGO = [["SYNERGY", "GOING FORWARD", "LEVERAGE"], ["JOURNEY", "FAMILY", "BANDWIDTH"], ["TEAM", "PASSION", "DEEP DIVE"]];
// The taxi app (puzzle 23): only ride 4 fits every clue.
const SN_RIDES = [["Shared", "£6", "Riding with 2 others going your way: Linda, Gary"], ["Standard", "£13", "Ray. Quiet ride. Via the High Street (past the Fox and Hounds)"], ["Standard", "£14", "Bev. “Loves a chat!” Five stars for conversation. Via Station Road"],
  ["Standard", "£16", "Pat. Quiet ride. Via Station Road"], ["Executive", "£52", "Quiet ride. Any route you like"]];
const SN_SONGS = ["▒▒▒▒▒▒ Night", "Deck the ▒▒▒▒▒", "▒▒ on the Housetop", "Frosty the ▒▒▒▒▒▒▒", "The ▒▒▒▒▒ and the Ivy"];
// Answers, what each puzzle leaves you with (kit), wrong-answer lines and two hints each. Keys: puzzle numbers, and
// A to G for the side puzzles.
// The game data as real objects (the worker can't evaluate code from a string), and as the script text the page uses.
const SN_PT = (function () { var P={
1:{a:/^6$/,got:['Name badge','Badge 6 on. It says HUUDONO. Nobody will know it’s you. Nobody ever knows it’s you.'],no:['That’s someone else’s. They’ll want it back. And a chat.','Not yours. Close, but HR are consistent, if nothing else.','No. Work out what the system did to DAVE.'],h:['Compare DAVE with DEVI. What happened to each vowel? Do the same to HOODINI.','Every vowel moves one along: A to E, E to I, I to O, O to U, U to A. HOODINI comes out as HUUDONO: badge 6.']},
2:{a:/^NOBODYNOTICES$/,got:['Paper crown','Crown on. In a paper crown, everyone looks the same: slightly ashamed. You blend right in.'],no:['Linda waits. “No, that’s not it. Read it properly!”','Linda laughs anyway. She laughs at everything. It doesn’t help.','No. The wrapper tells you exactly what the printer did.'],h:['The wrapper should say HATS INSIDE. Find H and J on a keyboard. Where is each printed letter, compared with the real one?','Every letter was printed as the key to its right. Move them all one key left: NOBODY NOTICES.']},
3:{a:/^SUE$/,got:['Unopened present','It’s from Sue. You now know which way not to walk for the rest of the night. You put it in your bag unopened. You’ll say you loved it.'],no:['They’re nowhere near you. Whoever it really is, they’re getting closer.','No. Linda checks her list and shakes her head.','Not quite. Go round the circle one person at a time.'],h:['Write the circle out: You, then Dave, then Priya, then whoever Priya bought for, who bought for Gary.','Linda and Sue are the gaps either side of Gary, and Linda isn’t buying for you. You, Dave, Priya, Linda, Gary, Sue, back to you. Sue.']},
A:{a:/^SHUSH$/,side:'Took your name off the karaoke list',got:0,no:['ACCESS DENIED. The machine plays a fanfare. Heads turn.','Wrong passcode. The screen flashes your name. Up next!','No. One missing word in each title, top to bottom.'],h:['Each line is a Christmas song with one word missing. Take the first letter of each missing word.','Silent, Halls, Up, Snowman, Holly: SHUSH.']},
4:{a:/^247$/,got:['Ticket swap','Ticket 247 is now in Gary’s jacket pocket. When it’s drawn, every head in the room will turn to Gary. Gary will love it.'],no:['That’s not the winner. You’d be keeping the fixed one.','Gary leans over. “Odd, I said. Odd!”','No. Take Gary’s clues one at a time.'],h:['Cross out the even tickets. Then cross out any that are in the three times table: their digits add up to 3, 6, 9, 12 or 15.','Odd: 243, 245, 247, 249. 243 and 249 are in the three times table. 245 adds up to 11, 247 to 13. Ticket 247.']},
5:{a:/^2476$/,got:['Huudono has left the building','Click. Through the fire exit, one second before the conga reaches the photocopier. The door shuts behind you and the music goes muffled. Somewhere behind you, Linda shouts: “Where’s Huudono?”'],no:['The keypad beeps. The whole conga turns its head.','A red light. Linda waves from the front of the conga. “Join in!”','No. The winning raffle ticket first, then your badge number.'],h:['Both numbers are things you’ve already sorted out tonight. Your kit will remind you.','The winning ticket was 247, and your badge was number 6: 2476.']},
6:{a:/^615$/,got:['An empty queue','Click. Lid off, tin on the counter, and the whole microwave queue swarms it like seagulls. You walk straight past, to the back corner by the sink.'],no:['The lid doesn’t budge. Somebody in the queue looks round.','Click. Nothing. Linda’s tins are tighter than Linda.','No. Count again, carefully. Read what fell off the snowman.'],h:['Count carefully. A snowman has no legs, and this one has lost an arm and an eye.','Legs: reindeer 4 + robin 2 = 6. Arms: the snowman’s one stick arm = 1. Eyes: reindeer 2 + robin 2 + snowman 1 = 5. The code is 615.']},
7:{a:/^GARY$/,got:['Gary’s turn','“Gary! It’s you!” Gary is handed the rubber gloves. You are handed nothing, which is all you ever wanted.'],no:['Linda frowns. “No, they did theirs.” She holds the gloves out to you.','That one did theirs. They tell everyone. At length.','No. Read the window again, one word at a time.'],h:['Every word on the window is written backwards. Read each one from right to left.','IF IN DOUBT, IT’S GARY’S TURN.']},
B:{a:/^8$/,side:'Rescued your own mug',got:0,no:['Not yours. Somebody’s going to want that back. And a chat about it.','No. Read the clues again. One at a time.','Not that one. It’s still in the cupboard. Look again.'],h:['Cross out the boss, the spreadsheets and the live-laugh-love. Then the blue ones, and the one without a chip.','That leaves 7 and 8. You’d never call yourself a colleague: mug 8.']},
8:{a:/^EXIT$/,got:['The thief’s plan','EXIT. Whoever the thief is, they’ve been eating their way to the door. While Linda searches Gary’s pockets for trifle, you follow their lead.'],no:['Linda narrows her eyes. At you.','No. Everyone turns to look at whoever said that.','Not quite. Time order first, then first letters.'],h:['Put the notes in time order. Each one points to one thing in the fridge, by the name on the label and what kind of thing it is.','10:20 egg mayo sandwich, 12:05 Xmas pudding, 2:40 ice lolly, 4:15 trifle: E, X, I, T. EXIT.']},
9:{a:/^GONOWNOBODYWILLNOTICE$/,got:['Brian’s blessing','GO NOW, NOBODY WILL NOTICE. You sign the card “All the best” (no name), hand it back, and slip through the door to the meeting rooms while Linda reads the messages out.'],no:['Linda holds out her hand for the card. “Have you signed it yet?”','No. Read Brian’s P.S. again.','Not quite. The second word of each message, top to bottom.'],h:['Brian’s P.S. tells you where to look. Take the second word of each message, starting at the top.','Go, now, nobody, will, notice: GO NOW, NOBODY WILL NOTICE.']},
11:{a:/^4$/,got:['Room 4','You slip into room 4 and stand very still behind the door. Linda walks straight past, calling your name. Well, Huudono.'],no:['That one’s really booked. Somebody looks up through the glass. Back out slowly.','Wrong room. Someone waves you in for a chat. You wave back and keep walking.','No. Say the names on the signs out loud.'],h:['One of those names isn’t anyone who works here. Say each name out loud.','Ida Way: hide away. Brian booked room 4 for you.']},
12:{a:/^417$/,got:['The stairwell code','417. The stairwell door has a keypad, and now you know what to type into it.'],no:['That doesn’t make sense of what he said. Listen again.','No. Every word has lost its first letter. Put them back.','Not quite. The last three words are the code.'],h:['Every word has lost its first letter. “ELLO” is “HELLO”. Put a letter back on the front of each word so the sentence makes sense.','Hello? Can you hear me? The code for the stairs is four, one, seven: 417.']},
C:{a:/^6$/,side:'Deleted the evidence',got:0,no:['That’s not you. Somebody’s going to want to know why you deleted it.','No. Read the clues again.','Not that one. You’re still up there on the screen. Look again.'],h:['Rule out every photo without a hood in it. Then the one facing the camera, and the one with a paper hat.','That leaves the bake sale and the office move. You booked the bake sale off months ago: slide 6.']},
13:{a:/^STAIRS$/,got:['Brian’s route','STAIRS. Not the lift. Brian knew. Brian always knew.'],no:['No. Brian’s note says the number tells you which letter.','Not quite. Line 1, letter 1. Line 2, letter 2. And so on.','No. Count the letters carefully, including any after a space.'],h:['Take letter 1 of priority 1, letter 2 of priority 2, letter 3 of priority 3, and so on.','S from SYNERGY, T from STAKEHOLDERS, A from BRAINSTORMING, I from REVIEWS, R from INTERNAL, S from PROCESS: STAIRS.']},
14:{a:/^INEED(TO|TWO|2)GO$/,got:['A reason to leave','“I need to go!” you say. “Correct!” says Linda. “Off you go, then. Get the next round in.” You go. You don’t get the next round in.'],no:['“No!” Linda shouts. “Keep guessing!” Everyone looks at you.','Gary draws a bigger knee. It doesn’t help.','No. Say each picture out loud, then say them all together.'],h:['It’s a picture puzzle: say what each drawing is, out loud, then run the words together.','Eye, knee-D, two, go: I NEED TO GO.']},
15:{a:/^FAMILY$/,got:['Mayhem at the bingo','“BINGO!” forty people shout at once. Linda only printed one card and photocopied it. In the chaos, nobody sees you reach the end of the corridor.'],no:['Nobody shouts. The speech goes on. And on.','Not yet. That line isn’t finished.','No. Mark each buzzword as she says it, and check every row, column and diagonal.'],h:['Mark the card as you read, one buzzword at a time. After each one, check every row, column and diagonal.','Team, journey, going forward, leverage, passion, then family: the middle column (going forward, family, passion) is complete. FAMILY.']},
21:{a:/^HUUDONO$/,got:['Signed out','You sign out as HUUDONO. Derek nods. As far as the building is concerned, you were never really here.'],no:['Derek checks your badge. “That’s not what it says here.”','No. As it says on your badge: HR’s spelling, not yours.','Not quite. Look at your name badge, in your kit.'],h:['Derek wants the name exactly as it’s printed on your badge. Your kit will remind you.','Your badge says HUUDONO.']},
22:{a:/^(FOOT)?STEPS$/,got:['Derek’s respect','“Footsteps! First one all week.” He presses the button for the revolving doors. “Go on, then. Merry Christmas.”'],no:['“Nope,” says Derek, delighted. “Have another go.”','“Wrong! Ha! Nobody gets it.”','Derek leans in. “You’ve been taking them all night. Four floors of them.”'],h:['Think about what you’ve been doing all night. Down four floors.','Footsteps.']},
E:{a:/^KEVIN$/,side:'Peeled Kevin off the window',got:0,no:['That one’s real. Santa would notice.','No. That’s one of Santa’s.','Not quite. One of these names works in Sales.'],h:['Santa’s reindeer are Dasher, Dancer, Prancer, Vixen, Comet, Cupid, Donner and Blitzen.','Kevin. He did it himself.']},
23:{a:/^4$/,got:['A quiet ride (supposedly)','Pat is two minutes away. “Quiet ride” is ticked. What could possibly go wrong?'],no:['Not that one. Read your list again.','No. Check the route, and what it says about the driver.','Not quite. Remember where the after-party is.'],h:['Cross out the shared ride, then anything going past the Fox and Hounds, then anyone who loves a chat.','That leaves Pat and the £52 car. Pat: ride 4.']},
24:{got:['Nearly there','The taxi pulls away. The street is empty. Snow is falling. Your front door is twelve steps away.'],h:['Short, closed answers. Let Pat put the football on.','Work do. Sleeping. Go ahead. Thanks, I’m fine.']},
25:{a:/^HOME$/,no:['The keypad beeps. Across the road, a door opens.','No. Your neighbour is putting her slippers on.','Not quite. The first letter of each.'],h:['Take the first letter of each of the four.','H, O, M, E: HOME.']},
16:{a:/^417$/,got:['Into the stairwell','Beep. Click. The stairwell door closes behind you, and the party goes quiet. Concrete steps. Echoes. Bliss.'],no:['The keypad beeps angrily. Someone in the corridor looks round.','Red light. Not that one.','No. You heard this code earlier tonight. Check your kit.'],h:['You heard it on the speakerphone. It’s in your kit.','417.']},
17:{a:/^(THE)?FOX(AND|N)?HOUNDS$/,got:['Where not to be','The Fox and Hounds. Your usual bus stop is right outside it. Tonight, you’ll be getting a taxi.'],no:['That one’s shut, according to Sue.','Not quite. Read the emojis out loud.','No. Look at what everyone agrees on in the end.'],h:['Gary’s pub is shut for a refurb. Read Sue’s emojis out loud.','A fox, and two dogs (hounds): the Fox and Hounds.']},
D:{a:/^HOODIE$/,side:'Finished Maureen’s crossword',got:0,no:['Maureen counts the squares. “Doesn’t fit, love.”','No. Six letters. Look down.','Not quite. You might be wearing the answer.'],h:['Six letters, starting with H. Look at what you’re wearing.','HOODIE.']},
18:{a:/^TINSEL$/,got:['The other staircase','The lock clicks. You slip through to the back stairs. Behind you, Steve and Jo from Marketing carry on, none the wiser.'],no:['The lock beeps. Steve and Jo come up for air and look straight at you.','That’s an anagram of SILENT, but it isn’t hanging over the door.','No. Rearrange the letters of SILENT.'],h:['Rearrange the six letters of SILENT. The note says it’s hanging over the door.','Tinsel is hanging over the door: TINSEL.']},
19:{a:/^BEHINDTHEBINS$/,got:['Brian’s umbrella','Behind the bins on the landing: a big black umbrella, and a note. “It’s snowing. You’ll need this more than me. Put it up and nobody sees your face. B.”'],no:['Not quite. Check each number against the strip.','No. One number, one letter.','Close? Check the long words letter by letter.'],h:['Each number is a letter: 1 is A, 2 is B, and so on. Use the strip under the note.','2 5 8 9 14 4 is BEHIND, 20 8 5 is THE, 2 9 14 19 is BINS.']},
20:{got:['Empty stairs','Kevin bounds away upstairs, two steps at a time. Below you: one more flight, and the door to reception.'],h:['Give him nothing to do with fitness, or with you. Point him back up the stairs.','The lift’s broken. You’ve just come from there. Mm. Go! Your heart rate!']},
10:{got:['One cup of tea','The kettle clicks off. You pour, nod, and walk away holding a full mug. Nobody stops a person holding a full mug. “Sorry. It’ll go cold.”'],h:['Give him nothing he can build on. Unless it’s so boring he wants to leave.','The kettle, the competency framework, and “Mm.”']}};
// the floor boss conversations: the right reply gives them nothing; anything else keeps them going
var TALKS={10:[["Have you got a sec? Just a quick word.",[["Sure!",0,"“Great!” He pulls up a chair. Nobody pulls up a chair for a quick word."],["I’m waiting for the kettle.",1,"“Oh, it’s nearly boiled,” he says, glancing at it. Good. Now he’s on the clock too."],["What about?",0,"“Well, it’s a few things, really.” He takes out his phone. It’s a list."]]],
 ["So, how do you think this year’s gone, overall?",[["Fine.",1,"He waits for more. There is no more. He nods slowly."],["Honestly? Mixed. There are a few things I wanted to raise—",0,"“Ooh, let’s unpack that.” He’s delighted. Unpacking is his favourite."],["How do you think it’s gone?",0,"Big mistake. He tells you. Starting in January."]]],
 ["I’d love to see you come out of your shell a bit next year. Maybe run the team quiz?",[["I’ll think about it.",0,"“Brilliant. I’ll put you down as a yes.”"],["I’m not sure I’m a quiz person.",0,"“That’s exactly why you should do it! Growth!”"],["Would that count towards my objectives? Could we go through the competency framework together? I’ve printed it out.",1,"He glances at the door. “Let’s... park that till the new year.”"]]],
 ["Anyway, I’ll let you get on. Unless... any plans for Christmas?",[["Yes, loads!",0,"“Ooh, go on then!” He settles back in."],["Mm.",1,"The kettle clicks off. “Ah, there’s your tea.” He drifts off to find someone else."],["Not really. Why?",0,"“Not really?! Right. You’re coming to ours on Boxing Day.”"]]]],
 20:[["Alright! Taking the stairs? Good for you! You doing the step challenge?",[["Yes, I love it!",0,"“Amazing! What’s your daily average? I’m on twenty-three thousand. Let me show you my app.”"],["No.",0,"“No?! You should! I’ll sign you up. What’s your email?”"],["The lift’s broken.",1,"“Ha! Best thing that ever happened to it.” He jogs on the spot, already looking past you."]]],
 ["Going back up to the party? Come on, I’ll race you!",[["Just popping out for a minute.",0,"“A minute? I’ll wait! I’ll do some lunges.”"],["I’ve just come from there.",1,"“Ah, right.” He glances up the stairs. He wants to get there."],["Maybe later?",0,"“Later! I’ll hold you to that. I’ll come and find you.”"]]],
 ["Have you tried protein porridge? Changed my life.",[["Mm.",1,"He nods. He’s lost you, and he knows it."],["What’s in it?",0,"He tells you. In grams."],["I don’t really eat breakfast.",0,"“Don’t EAT BREAKFAST?” He stops jogging. You’re a project now."]]],
 ["Right, can’t stop, heart rate’s dropping! See you up there?",[["Definitely!",0,"“Great! I’ll save you a place in the conga!”"],["Actually, Kevin, can I ask you something?",0,"He stops. He jogs back down. “Always!”"],["Go! Your heart rate!",1,"“You’re right!” He bounds off upwards, two steps at a time."]]]],
 24:[["Evening! Been anywhere nice?",[["Oh, it was brilliant, actually, there was this conga—",0,"“A conga! Go on!” Pat turns the radio down."],["Work do.",1,"“Ah. Say no more.” Pat turns the radio up a notch."],["Where have you been?",0,"Pat tells you. All of it. Since 1986."]]],
 ["Doing much for Christmas?",[["Seeing family. Loads of them!",0,"“Ooh, how many? I’ve got eleven grandkids, me...”"],["Not sure yet.",0,"“Not sure? Everyone’s down the Fox and Hounds tonight. I could turn round?”"],["Sleeping.",1,"“Fair enough,” says Pat, nodding slowly. Approving."]]],
 ["Mind if I put the football on?",[["Go ahead.",1,"Pat does. Pat is happy. You are invisible."],["Who’s playing?",0,"Big mistake. Pat explains the whole league."],["I don’t really follow football.",0,"“Don’t FOLLOW it?” Pat turns round in the seat. Eyes on the road, please."]]],
 ["Here we are! Want me to wait while you find your keys?",[["Yes, please!",0,"Pat waits, engine running, and starts telling you about a hip operation."],["Could you walk me to the door?",0,"Pat could. Pat does. Pat tells you about the hip."],["Thanks, I’m fine.",1,"“Merry Christmas, then!” And Pat is gone, into the snow."]]]]},tk={};
return [P, TALKS]; })();
function jsLit(v) { if (v instanceof RegExp) return v.toString(); if (Array.isArray(v)) return "[" + v.map(jsLit).join(",") + "]"; if (v && typeof v === "object") return "{" + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ":" + jsLit(x)).join(",") + "}"; return JSON.stringify(v); }
const SN_P_JS = "var P=" + jsLit(SN_PT[0]) + ";var TALKS=" + jsLit(SN_PT[1]) + ",tk={};";
function silentPage(cat, full) {
  const paper = full === "paper";
  const lock = paper ? () => `<p class="ans"><b>Your answer</b><span></span></p>` : (ph, num) => `<div class="lock">${PARTY_LOCK}<form><input name="a" autocomplete="off" autocapitalize="characters" ${num ? 'inputmode="numeric"' : ""} placeholder="${ph}" aria-label="Your answer"><button class="btn" type="submit">Try it</button></form></div>`;
  const meter = paper ? "" : `<div class="dm" data-lv="0"><div class="dmf"><img src="/s/sn-1.png?v=1" alt="The horde"></div><p class="dml">Someone has spotted you.</p></div>`;
  const tail = paper ? () => `<p class="chk"></p>` : (side) => `<p class="say" role="status" aria-live="polite"></p><div class="got"></div><div class="hints"></div><p style="text-align:center" class="hintp"><button class="btn ghost hint" type="button">Hint, please</button>${side ? ` <button class="btn ghost skip" type="button">Skip this one</button>` : ""}</p><p class="next"><button class="btn go" type="button">Carry on</button></p>`;
  const pz = (n, floor, title, h, body) => `<section class="box pz" data-n="${n}" hidden><p class="step">${floor} · ${n} of ${SN_N} · ${title}</p>${meter}<h2>${h}</h2>${body}${tail()}</section>`;
  const side = (k, floor, title, h, body) => `<section class="box pz side" data-n="${k}" hidden><p class="step">${floor} · Side puzzle (optional) · ${title}</p>${meter}<h2>${h}</h2>${body}${tail(1)}</section>`;
  // a floor's title card: the floor's picture, with Hoodini hiding in it somewhere
  const floorCard = (f, pt, title, img, alt, body) => `<section class="box pz chap" data-floor="${f}" hidden><p class="pt">${pt}</p><h2>${title}</h2><img class="dzpic" src="/s/${img}?v=4" alt="${alt}" width="1672" height="941">${body}<p><button class="btn go" type="button">Carry on</button></p></section>`;
  const F1 = "Fourth floor", F2 = "The kitchen", F3 = "Meeting rooms", F4 = "The stairs", F5 = "Reception";
  const steps = [
    `<section class="box pz chap" data-intro><h1 class="tlogo"><img src="/s/sn-title-ih.png?v=1" alt="Introvert Here: Silent Night, no exit in sight" width="1200" height="662"></h1>
<img class="dzpic" src="/s/sn-opening.jpg?v=2" alt="Hoodini, hood up and hands in his pockets, edging along the wall of the office Christmas party towards the fire exit." width="1671" height="941">
<p>It’s 7:30pm. The office Christmas party, fourth floor. You said you’d “pop in”. You’ve popped.</p><p>Now you need to get out. Down four floors, past reception and into the street, without a single conversation.</p>
<p class="coo">Because your colleagues are everywhere. Paper crowns. Plastic cups. They move as one. And every one of them wants to know what you’re doing for Christmas.</p>
<p class="note">1 to 6 players. Ideally 1.</p>
<p><button class="btn go" type="button" id="start">Begin</button></p><p class="note" id="resume" hidden><button class="btn ghost" type="button" id="carry">Carry on where you left off</button></p><p class="note">Your progress is saved on this device.</p></section>`,
    floorCard(1, "Floor one of five", "The party", "sn-f1.jpg", "The fourth floor party: a conga line, a karaoke machine and a buffet, with Hoodini crouched behind the photocopier.",
      `<p class="coo">Somebody has turned the lights down and the music up. Linda from HR is organising a conga. Nobody is safe.</p>`),
    pz(1, F1, "Name badges", "Pick up your badge.", `<p>A table by the lifts, and a sign: <b>EVERYONE MUST WEAR A NAME BADGE!! HR x</b>. Leave yours behind and they’ll come looking for you with it. And a lanyard.</p>
<div class="note-y">The new system printed these. Sorry if it’s got a few names wrong! Linda, HR</div>
<p>Dave from Accounts is already wearing his. It says <b>DEVI</b>.</p>
<div class="badges">${SN_BADGES.map((b, i) => `<div><small>HELLO, I’M</small><b>${b}</b><i>${i + 1}</i></div>`).join("")}</div><p>Which badge is yours?</p>${lock("Badge number", 1)}`),
    pz(2, F1, "The cracker", "Get the joke.", `<p>Linda has cornered you with a cracker. You pull. It bangs. Out falls a hat, a plastic moustache and a joke, and Linda won’t let you go until you’ve read the punchline out loud.</p>
<p>It’s a cheap box. The wrapper should say HATS INSIDE. It says:</p><div class="slip">JSYD OMDOFR</div>
<p>The joke:</p><div class="slip">What’s the best thing about leaving the office party early?<br><br>MPNPFU MPYOVRD.</div>
<p class="note">The keyboard printed on the back of the wrapper:</p><div class="kbd">${["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].map((r) => `<div>${[...r].map((c) => `<b>${c}</b>`).join("")}</div>`).join("")}</div><p>What’s the punchline?</p>${lock("The punchline", 0)}`),
    pz(3, F1, "Secret Santa", "Find your Secret Santa.", `<p>Linda is handing out the Secret Santa presents. Whoever bought yours will hover nearby to watch you open it, and then they’ll want to talk about it. Work out who it is, and you’ll know who to avoid.</p>
<ul class="clues"><li>Six of you are in it: you, Dave, Linda, Priya, Gary and Sue.</li><li>It’s one big circle: everyone bought for one person, and one person bought for them.</li><li>You drew Dave. He’s getting a candle from the garage.</li><li>Priya’s present came from Dave. It’s socks. It’s always socks.</li><li>Gary’s present came from whoever Priya bought for.</li><li>Linda has never bought you anything in eleven years, and she isn’t starting now.</li></ul><p>Who bought your present?</p>${lock("Their name", 0)}`),
    side("A", F1, "Karaoke", "Get off the list.", `<p>Somebody has put your name down for karaoke. You’re next. The song list can be changed with a passcode, and Gary has stuck a note on the machine:</p>
<div class="note-y">Passcode = first letters of the missing words, top to bottom. G</div><p>The screen is cracked, and every title is missing a word:</p>
<ol class="kara">${SN_SONGS.map((s) => `<li>${s}</li>`).join("")}</ol><p>What’s the passcode?</p>${lock("Passcode", 0)}`),
    pz(4, F1, "The raffle", "Lose the winning ticket.", `<p>Linda is about to draw the raffle. First prize: a team-building weekend in Wales. With the team. You bought seven tickets to be polite, numbers 243 to 249.</p>
<p>The raffle is fixed. Linda has told Gary the winning number, and Gary is telling everyone by the buffet, one clue at a time:</p>
<div class="txt"><small>Gary</small>It’s odd.</div><div class="txt"><small>Gary</small>It’s not in the three times table.</div><div class="txt"><small>Gary</small>And the digits add up to thirteen. Don’t tell anyone.</div>
<p>Which of your tickets do you need to get rid of?</p>${lock("Ticket number", 1)}`),
    pz(5, F1, "The conga (floor boss)", "Get past the conga.", `<p>The conga has started. It’s coming round the room, sweeping up anyone standing on their own, and it’s three desks away. Your way out is the fire exit by the photocopier. After 8pm it has a keypad, and there’s a fresh note stuck to it:</p>
<div class="note-y">NEW SECURITY! Fire doors after 8pm: type the winning raffle number, then the number on your name badge. Don’t tell anyone the raffle’s fixed!! Linda, HR x</div>
<p>What’s the code?</p>${lock("4-digit code", 1)}`),
    `<section class="box pz chap" hidden><p class="pt">End of floor one</p><h2>The back corridor</h2>
<p class="coo">The fire exit opens onto the back corridor. You can hear someone filling the kettle. You can hear someone practising a speech.</p>
<div class="report"></div><p><button class="btn go" type="button">Carry on</button></p></section>`,
    floorCard(2, "Floor two of five", "The kitchen", "sn-f2.jpg", "The office kitchen at night: a queue for the microwave, a sink full of mugs and a fridge covered in notes, with Hoodini crouched behind the fridge.",
      `<p class="coo">The back corridor leads to the kitchen. Everything leads to the kitchen. It’s where the real party is: the people who came for the free food, and the people hiding from the people who came for the free food.</p>`),
    pz(6, F2, "The biscuit tin", "Open the biscuit tin.", `<p>The way through the kitchen is past the microwave, and the microwave has a queue. Nobody leaves a microwave queue: it’s where the gossip is. Unless there are biscuits. Linda’s good biscuits are on the counter, in a tin with a padlock, and there’s a note on the lid:</p>
<div class="note-y">The GOOD biscuits. For later!! Code = how many legs, then arms, then eyes on the windowsill. No cheating, Gary. Linda x</div>
<p>On the windowsill:</p><ul class="clues"><li>A wooden reindeer, on four legs, with two painted eyes.</li><li>A robin ornament, on its two little legs, with two beady eyes.</li><li>A snowman with coal eyes and stick arms. One of his arms has fallen off. So has one of his eyes.</li></ul>
<p>Open the tin and leave it on the counter, and the whole queue will swarm it. What’s the code?</p>${lock("3-digit code", 1)}`),
    pz(7, F2, "The washing-up", "It’s not your turn.", `<p>The sink is full of mugs, and Linda is holding a pair of rubber gloves out to the room. “Whose turn is it today? Come on. If nobody knows, it’s whoever’s nearest.” You are nearest.</p><p>Nobody filled in the rota this week. But someone has written on the steamed-up window above the sink, with their finger. It’s signed B. Brian from Accounts always wrote things backwards, so Linda couldn’t read them.</p>
<div class="steam">FI NI TBUOD, S’TI S’YRAG NRUT. B</div><p>Whose turn is it?</p>${lock("Their name", 0)}`),
    side("B", F2, "The mug cupboard", "Rescue your mug.", `<p>Someone has used your mug. Again. It’s back in the cupboard now, washed, among seven others. Take it with you tonight, or it’ll be used again by Monday.</p>
<div class="mugs">${SN_MUGS.map(([t, c, chip], i) => `<div class="mug ${c}"><b>${i + 1}</b><span>${t}</span><small>${c}${chip ? ", chipped" : ""}</small></div>`).join("")}</div>
<ul class="clues"><li>Nobody has ever given you a boss mug.</li><li>You would never own anything that says LIVE, LAUGH or LOVE.</li><li>Or anything about spreadsheets, whatever Linda thinks.</li><li>It isn’t blue.</li><li>It’s chipped, from the time Linda “borrowed” it.</li><li>You would never call yourself a colleague. You barely call yourself an employee.</li></ul><p>Which one is yours?</p>${lock("Mug number", 1)}`),
    pz(8, F2, "The fridge", "Find out what’s been taken.", `<p>Linda has turned the music off. Someone has been stealing from the fridge, and nobody leaves the kitchen until the thief is found. Everyone is looking at everyone. Work out what’s gone, quickly, before anyone looks at you.</p>
<p>What’s in the fridge, by label:</p><table class="rounds"><tr><th>Label</th><th>Food</th></tr><tr><td>Linda</td><td>Olives, an egg mayo sandwich</td></tr><tr><td>Dave</td><td>Ham, an Xmas pudding</td></tr><tr><td>Sue</td><td>An apple, an ice lolly (in the freezer drawer)</td></tr><tr><td>Gary</td><td>Kippers, a trifle</td></tr><tr><td>Priya</td><td>A mango lassi, some dal</td></tr></table>
<p>The notes on the fridge door:</p><div class="fnotes"><div><small>4:15pm</small>My PUDDING has gone. Whoever you are. G</div><div><small>2:40pm</small>Someone has taken the thing from my freezer drawer. Sue</div><div><small>10:20am</small>WHOEVER ATE MY SANDWICH: I KNOW. Linda</div><div><small>12:05pm</small>Has anyone seen my pudding? It had a whole bottle of brandy in it. Dave</div></div>
<p>Take what went missing, in the order it went missing. The first letters spell out the thief’s plan. What is it?</p>${lock("One word", 0)}`),
    pz(9, F2, "The leaving card", "Read between the lines.", `<p>The door to the meeting rooms is behind Linda, and Linda is going round the kitchen with an enormous card. It’s for Brian from Accounts, who retires tonight after thirty-one years, and who left his own leaving do twenty minutes ago without telling anyone. Everyone has to sign it.</p>
<p>It reaches you. Brian has already seen it: he’s written a P.S. inside the cover.</p>
<div class="note-y">P.S. To the one in the hood: second word of every message, top to bottom. B</div>
<div class="lcard"><p>Just go and enjoy it, Brian! Thirty-one years! <i>Linda x</i></p><p>Right now I’m so jealous. Don’t forget us. <i>Gary</i></p><p>Honestly, nobody knows where anything is without you. <i>Sue</i></p><p>Who will fix the printer now? <i>Dave</i></p><p>You’ll notice how much better your back feels. <i>Priya</i></p></div>
<p>What’s Brian’s message?</p>${lock("The message", 0)}`),
    `<section class="box pz talk" data-n="10" data-who="Martin" data-no="That gave him something to work with. He pulls up a chair." hidden><p class="step">${F2} · 10 of ${SN_N} · Just a quick word (floor boss)</p>${meter}<h2>Don’t get drawn in.</h2><p>You’re one step from the door when your manager, Martin, appears from nowhere. You grab the kettle and switch it on: you need a reason to be standing here.</p><div class="txt"><small>Martin</small>Ooh, are you making one? Have you got a sec? Just a quick word, while it boils.</div><p>The kettle takes four questions to boil. Get through them without giving him anything to work with.</p><div class="tk"></div>${tail()}</section>`,
    `<section class="box pz chap" hidden><p class="pt">End of floor two</p><h2>Out of the kitchen</h2>
<p class="coo">Tea in hand, you’re through the door. Behind you, Martin has found someone else to have a quick word with.</p>
<div class="report"></div><p><button class="btn go" type="button">Carry on</button></p></section>`,
    floorCard(3, "Floor three of five", "The meeting rooms", "sn-f3.jpg", "A corridor of glass meeting rooms: a slideshow of the team on a screen, colleagues watching, and Hoodini crouched behind a pot plant at the far end.",
      `<p class="coo">A long corridor of glass meeting rooms. Glass. Every room. Whoever designed this building had never wanted to hide from anyone in their life.</p>`),
    pz(11, F3, "The booking signs", "Find your hiding place.", `<p>Linda is coming down the corridor, looking for you. You need to duck into a room, now. Brian from Accounts has been along here before you, and he’s booked you somewhere to hide. Not under your name, obviously.</p><p>The signs on the five glass doors:</p>
<div class="bdoors">${SN_DOORS.map(([what, who], i) => `<div><b>${i + 1}</b><span>${what}</span><small>Booked by:<br>${who}</small></div>`).join("")}</div>
<p>Which room has Brian booked for you?</p>${lock("Room number", 1)}`),
    pz(12, F3, "The speakerphone", "Listen to the call.", `<p>Room 4 is empty, but the speakerphone on the table is on. Someone from Facilities has dialled in from home to leave a message for security, and the line is so bad that the first letter of every word drops out. This is what you hear:</p>
<div class="slip">ELLO? AN OU EAR E? HE ODE OR HE TAIRS S OUR NE EVEN.</div><p>What’s the code?</p>${lock("The code", 1)}`),
    side("C", F3, "The slideshow", "Delete the photo you’re in.", `<p>Next door, the team slideshow is playing on a loop, and Linda has promised everyone it will be “the highlight of the night”. You’re in one of the photos. Nobody has ever noticed. Tonight, everyone will be staring at it. The laptop is unlocked.</p>
<ol class="slides">${SN_SLIDES.map((t) => `<li>${t}</li>`).join("")}</ol>
<ul class="clues"><li>You’re in your hood. You’re always in your hood.</li><li>You never face the camera.</li><li>You have never, ever worn a paper hat.</li><li>You booked the day of the bake sale off months in advance.</li></ul><p>Which slide do you delete?</p>${lock("Slide number", 1)}`),
    pz(13, F3, "The whiteboard", "Read the whiteboard nobody wiped.", `<p>Room 4’s whiteboard still has last week’s brainstorm on it, under the boss’s heading: HOW DO WE GET EVERYONE TO THE PARTY? And in the bottom corner, in small neat writing, someone has added a note.</p>
<div class="wb"><b>Q4 PRIORITIES</b><ol><li>SYNERGY</li><li>STAKEHOLDERS</li><li>BRAINSTORMING</li><li>REVIEWS</li><li>INTERNAL COMMS</li><li>PROCESS</li></ol><small>The number tells you which letter. B</small></div><p>What does it spell?</p>${lock("One word", 0)}`),
    pz(14, F3, "Team-building Pictionary", "Guess the drawing.", `<p>Room 2 is having a game of Pictionary on the flip chart, and Linda grabs your arm as you pass. “You’re on Gary’s team! Get it right and you can go and fetch the next round.” Gary draws, in this order:</p>
<ul class="clues"><li>An eye.</li><li>A knee, with a big letter D after it.</li><li>The number 2.</li><li>A traffic light, on green.</li></ul><p>What’s the phrase?</p>${lock("The phrase", 0)}`),
    pz(15, F3, "The speech (floor boss)", "Wait for the bingo.", `<p>The boss has come out into the corridor to give her speech, and everyone has crowded round. The stairwell door is behind them. Linda has handed out buzzword bingo cards (she printed one and photocopied it, so everyone’s is the same). The second someone shouts BINGO, every head will turn, and you can go.</p>
<table class="bingo">${SN_BINGO.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>
<p>A line is a full row, column or diagonal. The speech:</p>
<div class="txt"><small>The boss</small>Right! Can everyone hear me? Lovely. What a year, team. Honestly, what a journey it’s been. Now, going forward, I want us to really leverage everything we’ve learned. Because the passion in this room... it’s something else. We’re not just colleagues. We’re a family. And yes, bandwidth has been tight this year, but the synergy we’ve built means next year we can take a real deep dive into...</div>
<p>Which word makes everyone shout BINGO?</p>${lock("The word", 0)}`),
    `<section class="box pz chap" hidden><p class="pt">End of floor three</p><h2>The end of the corridor</h2>
<p class="coo">Behind you, forty people are arguing about who shouted BINGO first. In front of you: the lifts, and the door to the stairs.</p>
<div class="report"></div><p><button class="btn go" type="button">Carry on</button></p></section>`,
    floorCard(4, "Floor four of five", "The stairs", "sn-f4.jpg", "The lift lobby: an OUT OF ORDER sign on the lift, a green fire door, and a colleague in a Santa hat jogging up the stairs, with Hoodini hiding behind a potted plant.",
      `<p class="coo">Four floors down to the street. The lift is out of order. Of course it is. It’s the stairs, then. And on every landing, someone.</p>`),
    pz(16, F4, "The stairwell door", "Get into the stairwell.", `<p>The stairwell door has a keypad. You know this one. You heard it earlier tonight, from someone who didn’t know you were listening.</p>
<div class="keys" aria-hidden="true">${DZ_KEYS.map(([n]) => `<b>${n}<small>&nbsp;</small></b>`).join("")}</div><p>What’s the code?</p>${lock("The code", 1)}`),
    pz(17, F4, "The team chat", "Find out where the after-party is.", `<p>Halfway down the first flight, your phone buzzes. Then again. Then forty-seven more times. It’s the team group chat. Your bus stop is outside one of the pubs on the high street, and you need to know which one to avoid.</p>
<div class="txt"><small>Linda</small>WHERE IS EVERYONE GOING AFTER?? 🎉🎉</div>
<div class="txt"><small>Gary</small>🔴🦁 !!!</div>
<div class="txt"><small>Sue</small>It’s shut for a refurb. <span style="white-space:nowrap">🦊 + 🐕🐕</span> instead?</div>
<div class="txt"><small>Linda</small>Ooh yes!! Everyone there for 11!! Even HUUDONO 😘</div>
<p>Which pub is the after-party at?</p>${lock("The pub", 0)}`),
    side("D", F4, "Maureen’s crossword", "Help with the crossword.", `<p>Maureen, the cleaner, is sitting on the stairs on landing 3 with her crossword. She won’t move till she’s finished it, and she’s stuck on the last clue. Of all the questions anyone has asked you tonight, it’s the only one you actually want to answer.</p>
<div class="slip">14 across: Worn by someone who’d rather not be seen (6)<br><br>H _ _ D _ E</div><p>What’s the answer?</p>${lock("The answer", 0)}`),
    pz(18, F4, "Landing 3", "Get past the landing.", `<p>Steve and Jo from Marketing are on landing 3, “secretly” kissing. If they see you, you will have to have a conversation about it every day for the rest of your working life. There’s a side door to the back stairs, with a word lock, and Facilities have left a note for themselves on it:</p>
<div class="note-y">Password = an anagram of SILENT. It’s hanging right over this door. F</div><p>What’s the password?</p>${lock("The password", 0)}`),
    pz(19, F4, "Brian’s note", "Read Brian’s note.", `<p>On landing 2, there’s a note taped to the wall at exactly your eye level. Brian from Accounts has been this way, and he’s written it in numbers, in case Linda comes down the stairs.</p>
<div class="slip" style="text-align:center;font-size:18px;letter-spacing:.06em">2 5 8 9 14 4<br>20 8 5<br>2 9 14 19<br><span style="display:block;text-align:right;font-size:14px">B</span></div>
<div class="abc">${[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((c, i) => `<span><b>${c}</b>${i + 1}</span>`).join("")}</div><p>What does it say?</p>${lock("The message", 0)}`),
    `<section class="box pz talk" data-n="20" data-who="Kevin" data-no="That gave him something to work with. He starts jogging on the spot." hidden><p class="step">${F4} · 20 of ${SN_N} · The steps challenge (floor boss)</p>${meter}<h2>Get past Kevin.</h2><p>One flight from the bottom, you hear it: trainers, slapping up the stairs, two at a time. Kevin from Sales, in a Santa hat, doing the stairs “for his steps”. He’s seen you.</p><p>Four questions, and he’s gone. Give him nothing.</p><div class="tk"></div>${tail()}</section>`,
    `<section class="box pz chap" hidden><p class="pt">End of floor four</p><h2>The bottom of the stairs</h2>
<p class="coo">Somewhere above you, Kevin is telling someone about protein porridge. In front of you: one door, and behind it, reception.</p>
<div class="report"></div><p><button class="btn go" type="button">Carry on</button></p></section>`,
    floorCard(5, "Floor five of five", "Reception", "sn-f5.jpg", "The ground floor reception at night: a security guard at the desk, revolving doors, snow and a taxi outside, and Hoodini crouched behind a big plant.",
      `<p class="coo">A marble floor. A security desk. Revolving doors. And beyond them: snow, the street, and freedom. So close you can almost hear your kettle.</p>`),
    pz(21, F5, "The security desk", "Sign out.", `<p>Derek, the night security guard, looks up from his crossword. “Everyone signs out after six. No exceptions. Name as it’s printed on your badge, please. HR’s rules.”</p><p>He slides the book across. What name do you sign out under?</p>${lock("The name", 0)}`),
    pz(22, F5, "Derek’s riddle", "Answer Derek’s riddle.", `<p>Derek doesn’t get many visitors on the night shift, and he’s not letting this one go to waste. His finger hovers over the button for the revolving doors.</p>
<div class="txt"><small>Derek</small>Before you go. Riddle. Nobody’s got it all week. The more of them you take, the more of them you leave behind. What are they?</div>${lock("The answer", 0)}`),
    side("E", F5, "The reindeer", "Find the impostor.", `<p>Someone has stuck cut-out reindeer all over the reception window, each with a name on its collar. One of them is not one of Santa’s reindeer. Peel it off.</p>
<div class="deer">${["Dasher", "Dancer", "Prancer", "Vixen", "Kevin", "Comet", "Cupid", "Donner", "Blitzen"].map((d) => `<span>${d}</span>`).join("")}</div><p>Which one goes?</p>${lock("The name", 0)}`),
    pz(23, F5, "The taxi app", "Book the right ride.", `<p>Through the revolving doors, the snow is coming down properly. The night bus is out of the question: the stop is outside the Fox and Hounds. You open the taxi app.</p>
<div class="rides">${SN_RIDES.map(([kind, price, info], i) => `<div><b>${i + 1}</b><span>${kind} <i>${price}</i></span><small>${info}</small></div>`).join("")}</div>
<ul class="clues"><li>You are not sharing.</li><li>You are not going anywhere near the after-party.</li><li>You do not want a chat.</li><li>And you are not paying £52 for any of it.</li></ul><p>Which ride do you book?</p>${lock("Ride number", 1)}`),
    `<section class="box pz talk" data-n="24" data-who="Pat" data-no="That gave Pat something to work with. Pat turns the radio off." hidden><p class="step">${F5} · 24 of ${SN_N} · The taxi</p>${meter}<h2>The quiet ride.</h2><p>Pat pulls up. You get in the back. “Quiet ride” is ticked in the app, in big letters. Pat looks at you in the mirror and smiles.</p><p>Four questions to your front door. Give Pat nothing.</p><div class="tk"></div>${tail()}</section>`,
    pz(25, F5, "Your front door (final boss)", "One last code.", `<p>Your street. Your door. Your own keypad. Across the road, a curtain twitches: your neighbour, who loves a doorstep chat, has heard the taxi. You have about ten seconds.</p>
<p>You set this code years ago, to remind you what all of this is for. Four letters. Tonight, the big moment on every floor has given you one of them:</p>
<ol class="clues"><li>Floor one: Huudono has left the building</li><li>Floor two: One cup of tea</li><li>Floor three: Mayhem at the bingo</li><li>Floor four: Empty stairs</li></ol><p>What’s the code?</p>${lock("Four letters", 0)}`),
    `<section class="box pz sting" data-end hidden><p class="pt step">The end</p><h2>You’re home.</h2><img class="dzpic" src="/s/sn-home.jpg?v=2" alt="Hoodini home at last, leaning against the inside of his front door, a Do Not Disturb sign on the handle, snow outside and a mug of tea by the lamp." width="1672" height="941" loading="lazy">
<p>Door locked. Kettle on. Hood up. The sign goes on the handle: DO NOT DISTURB. Across the road, the curtain falls back. Nobody knows you’ve gone.</p><div class="report"></div>
<p>And then your phone buzzes.</p><div class="txt"><small>Team chat · 47 new messages</small>Same again next year?! 🎉🎉</div><h2 class="ttl" style="font-size:clamp(34px,8vw,54px)">They’ll be back.</h2>
<p style="text-align:center"><button class="btn" type="button" id="share">Share your escape</button></p>
${gameTee(cat || { designs: [], garmentOrder: [] }, ["IH-00012", "IH-00010", "IH-00014"], "Survived the office party? Dress for the next one.")}
<p style="text-align:center"><button class="btn ghost" type="button" id="again">Play again</button> <a class="btn ghost" href="${HUB.path}">Back to the room</a></p></section>`,
  ];
  if (!full) {   // floor one only, then the paywall where the end of floor one was (the end screen stays, unreachable, for the script)
    const k = steps.findIndex((x) => x.includes(">End of floor one<"));
    const pay = `<section class="box pz chap" data-pay hidden><p class="pt">End of floor one</p><h2>Four floors to go</h2>
<p class="coo">You’re through the fire exit. Behind you, the conga. Ahead of you: the kitchen, the meeting rooms, the stairs and reception. Every one of them full of people who want “a quick word”.</p>
<div class="report"></div>
<p>Twenty more puzzles stand between you and your sofa: the biscuit tin, the fridge thief, Martin’s quick word, Brian’s secret messages, the boss’s speech, Kevin on the stairs, Derek’s riddle, the “quiet” taxi and your own front door.</p>
<p style="font-size:20px;font-weight:800;margin:14px 0 4px">Two ways to carry on</p><p class="note" style="margin-top:0">Unlock the rest online, or get the screen-free gamebook to print. Both are in the .xsu range. Your progress is saved.</p>
<p><a class="btn" href="/uk/d/silent-night-no-exit-in-sight-id-00003" id="sngo">Carry on escaping</a></p>
<details class="dzhave"><summary>Already bought it? Enter your code</summary><form id="sncf"><input id="snci" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX" aria-label="Your unlock code"><button class="btn ghost" type="submit">Unlock</button></form><p class="say" id="sncm"></p></details></section>`;
    steps.splice(k, steps.length - k - 1, pay);
  }
  if (paper) return snPaperDoc(steps);
  const hug = `<div class="hug" id="hug" hidden role="dialog" aria-label="Cornered"><div class="in"><div class="hugpic snc"><img src="/s/sn-cornered.png?v=1" alt="Hoodini pressed against the wall while four grinning colleagues in paper crowns crowd round him with a cracker, mince pies and a question."></div><p class="ttl">Cornered.</p><p>“So! What are you up to for Christmas? Going anywhere nice? Seeing family? How many? What are you having? Turkey? We’re doing a goose this year...”</p><p>Five minutes later, someone’s crown catches fire on a candle and you slip away.</p><p class="note">+5 minutes on your time</p><p><button class="btn" type="button" id="hugok">Edge away</button></p></div></div><div class="hug kitd" id="kitd" hidden role="dialog" aria-label="Your kit"><div class="in"><h2>Your kit</h2><div id="kitl"></div><p style="text-align:center;margin:0"><button class="btn" type="button" id="kitok">Back to it</button></p></div></div>`;
  return page("Silent Night, No Exit in Sight", `${PRESENTS_HTML()}<div class="dz sn">${steps.join("")}${hug}<p class="note"><a href="${HUB.path}">← Back to the room</a></p></div>`, { nav: "hub", font: "Creepster", noindex: true, desc: "Silent Night, No Exit in Sight: an escape room for introverts, set at the office Christmas party.", script: `
(function(){var $=function(q,r){return (r||document).querySelector(q)},$$=function(q,r){return [].slice.call((r||document).querySelectorAll(q))};
var S=$$('.pz'),cur=0,st={at:0,ms:0,hints:0,done:{},wrong:0,corn:0,hid:{}},t0=0,N=${SN_N};
${SN_P_JS}
// The horde: each wrong answer brings them a step closer; a wrong answer at the fifth step corners you. Hints are free.
var DL=['Someone has spotted you.','A few heads turn.','They’re shuffling over, plates out.','They’re closing in. Someone’s holding a cracker.','Surrounded. One more wrong move.'];
function setLv(m,lv){m.dataset.lv=lv;$('img',m).src='/s/sn-'+(lv+1)+'.png?v=1';$('.dml',m).textContent=DL[lv]}
[1,2,3,4,5,'cornered'].forEach(function(k){new Image().src='/s/sn-'+k+'.png?v=1'});
function closer(s){st.wrong++;var m=$('.dm',s);if(!m)return;var lv=+m.dataset.lv+1;if(lv>=5){lv=0;tick();st.ms+=300000;st.corn++;save();$('#hug').hidden=false;$('#hugok').focus()}setLv(m,lv);save()}
$('#hugok').addEventListener('click',function(){$('#hug').hidden=true;clock()});
function kitOpen(){var ks=Object.keys(P).filter(function(k){return st.done[k]&&P[k].got}).sort(function(a,b){return S.indexOf($('.pz[data-n="'+a+'"]'))-S.indexOf($('.pz[data-n="'+b+'"]'))});
 var l=$('#kitl');l.innerHTML='';if(!ks.length){l.innerHTML='<p class="none">Nothing yet. Your pockets are empty.</p>'}else{var ol=document.createElement('ol');ks.forEach(function(k){var li=document.createElement('li'),b=document.createElement('b');b.textContent=P[k].got[0];li.appendChild(b);li.appendChild(document.createElement('br'));li.appendChild(document.createTextNode(P[k].got[1]));ol.appendChild(li)});l.appendChild(ol)}
 $('#kitd').hidden=false;$('#kitd .in').scrollTop=0;$('#kitok').focus({preventScroll:true})}
$('#kitok').addEventListener('click',function(){$('#kitd').hidden=true});
function save(){try{localStorage.setItem('ih_silent',JSON.stringify(st))}catch(_){}}
function load(){try{return JSON.parse(localStorage.getItem('ih_silent')||'null')}catch(_){return null}}
function fmt(ms){var m=Math.floor(ms/60000),s=Math.round(ms/1000)%60;return m+' min '+s+' sec'}
function tick(){if(t0){st.ms+=Date.now()-t0;t0=Date.now()}}
// the party report: so far, at the end of each floor
function report(fin){var sides=Object.keys(P).filter(function(k){return P[k].side&&st.done[k]}).map(function(k){return P[k].side});
 var g=st.corn?'Seen, and spoken to':st.wrong>3?'Noticed, but not caught':'Ghosted the lot of them';
 return '<h3>'+(fin?'Your party report':'Party report so far')+'</h3><p>Time: <b>'+fmt(st.ms)+'</b><br>Conversations endured: <b>'+st.corn+'</b><br>Near misses: <b>'+st.wrong+'</b><br>Hints used: <b>'+st.hints+'</b>'+(sides.length?'<br>Also: '+sides.join('. ')+'.':'')+'</p><p class="grade">'+g+'</p>'}
function show(i){i=Math.max(0,Math.min(i,S.length-1));tick();cur=i;st.at=i;st.max=Math.max(st.max||0,i);save();S.forEach(function(s,k){s.hidden=k!==i});var s=S[i];var fw=$('.bnav .fw',s);if(fw)fw.hidden=i>=st.max;if(s.dataset.n&&st.done[s.dataset.n]&&!s.dataset.r)looksSolved(s);var bk=$('.bnav .bk',s);if(bk)bk.hidden=i<=1;if(i>0&&!t0)t0=Date.now();var dm=$('.dm',s);if(dm)setLv(dm,0);
 var end=s.hasAttribute('data-end');if(end){st.fin=1;t0=0;save()}var rp=$('.report',s);if(rp)rp.innerHTML=report(end);if(s.hasAttribute('data-pay'))t0=0;if(s.classList.contains('talk')&&!st.done[s.dataset.n])talkStart(s);

 window.scrollTo(0,Math.max(0,s.getBoundingClientRect().top+scrollY-90));var inp=$('input',s);if(inp)setTimeout(function(){inp.focus({preventScroll:true})},300);clock()}
function looksSolved(s){var n=s.dataset.n,p=P[n];s.dataset.r=1;$('.say',s).textContent='';var l=$('.lock',s);if(l)l.classList.add('open');$('.hintp',s).hidden=true;
 var g=$('.got',s);if(p.got){g.innerHTML='<b>Added to your kit: '+p.got[0]+'</b><br>'+p.got[1];g.classList.add('on')}else if(p.side){g.innerHTML='<b>Done: '+p.side+'.</b><br>It’ll go on your party report.';g.classList.add('on')}
 $('.next',s).classList.add('on')}
function solved(s){st.done[s.dataset.n]=1;save();looksSolved(s);if(s.dataset.n===String(N))setTimeout(function(){show(cur+1)},900)}
S.forEach(function(s,k){if(!k||s.hasAttribute('data-end'))return;var nav=document.createElement('p');nav.className='bnav';nav.innerHTML='<button class="btn ghost bk" type="button">← Back</button><span class="clk" title="Your time, including any minutes for being cornered">0:00</span><button class="btn ghost kb" type="button">Your kit</button><button class="btn ghost fw" type="button" hidden>Forward →</button>';$('.kb',nav).addEventListener('click',kitOpen);s.insertBefore(nav,s.firstChild);
 $('.bk',nav).addEventListener('click',function(){show(Math.max(1,cur-1))});$('.fw',nav).addEventListener('click',function(){show(st.max)})});
$$('.go').forEach(function(b){b.addEventListener('click',function(){if(b.id==='start')fresh();show(cur+1)})});
// the running clock (Barry, 1 Dec): your time so far, cornered minutes included; it stops on the end-of-floor screen
function clock(){var ms=st.ms+(t0?Date.now()-t0:0),m=Math.floor(ms/60000),sc=Math.floor(ms/1000)%60,c=$('.clk',S[cur]);if(c)c.textContent=m+':'+(sc<10?'0':'')+sc}setInterval(clock,1000);
$('#again').addEventListener('click',function(){fresh();show(0)});
$('#share').addEventListener('click',function(){var m=Math.max(1,Math.round(st.ms/60000)),c=st.corn||0;
 ihShare('I escaped the office Christmas party in '+m+' minute'+(m===1?'':'s')+(c?' and only got cornered '+(c===1?'once':c===2?'twice':c+' times'):' without a single conversation')+'. Can you get out?',location.origin+location.pathname,this)});
${SHARE_JS}
$$('.skip').forEach(function(b){b.addEventListener('click',function(){show(cur+1)})});
var prev=load(),go=false;try{go=/[?&]go=1/.test(location.search)||sessionStorage.getItem('ih_silent_go');sessionStorage.removeItem('ih_silent_go')}catch(_){}
if(prev&&prev.at>0&&!prev.fin){$('#resume').hidden=false;$('#carry').addEventListener('click',function(){st=prev;st.hid=st.hid||{};show(prev.at)})}
function fresh(){st={at:0,ms:0,hints:0,done:{},max:0,wrong:0,corn:0,hid:{}};t0=0;S.forEach(function(x){delete x.dataset.r;var l=$('.lock',x);if(l)l.classList.remove('open','no');var g=$('.got',x);if(g){g.classList.remove('on');g.innerHTML=''}var nx=$('.next',x);if(nx)nx.classList.remove('on');var hp=$('.hintp',x);if(hp)hp.hidden=false;var hs=$('.hints',x);if(hs)hs.innerHTML='';var hb=$('.hint',x);if(hb){hb.hidden=false;hb.textContent='Hint, please';hb.classList.remove('give')}var inp=$('input',x);if(inp)inp.value='';var sy=$('.say',x);if(sy)sy.textContent='';});save()}
S.forEach(function(s){var n=s.dataset.n;if(!n)return;var p=P[n],tries=0;
 var fm=$('form',s);if(fm)fm.addEventListener('submit',function(e){e.preventDefault();if(st.done[n])return;var v=String($('input',s).value).toUpperCase().replace(/[^A-Z0-9]/g,'');if(!v)return;
  if(p.a.test(v))solved(s);else{var l=$('.lock',s);l.classList.remove('no');void l.offsetWidth;l.classList.add('no');$('.say',s).textContent=p.no[tries++%p.no.length];closer(s)}});
 $('.hint',s).addEventListener('click',function(){var used=$('.hints',s).children.length;if(used<p.h.length){var q=document.createElement('p'),last=used===p.h.length-1;q.textContent=(last?'The answer: ':'')+p.h[used++];if(last)q.className='ans';$('.hints',s).appendChild(q);st.hints++;save()}if(used>=p.h.length)this.hidden=true;else{this.textContent='Just tell me the answer';this.classList.add('give')}})});
function talkStart(s){var n=s.dataset.n;if(st.done[n])return;tk[n]=0;$('.tk',s).innerHTML='';talkNode(s)}
function talkNode(s){var n=s.dataset.n,T=TALKS[n],who=s.dataset.who,box=$('.tk',s),node=T[tk[n]],d=document.createElement('div');d.className='d';d.innerHTML='<small>'+who+'</small>';d.appendChild(document.createTextNode(node[0]));box.appendChild(d);
 var o=document.createElement('div');o.className='opts';node[1].forEach(function(r){var b=document.createElement('button');b.className='btn ghost';b.type='button';b.textContent=r[0];b.addEventListener('click',function(){
  o.remove();var me=document.createElement('div');me.className='me';me.textContent=r[0];box.appendChild(me);var back=document.createElement('div');back.className='d';back.innerHTML='<small>'+who+'</small>';back.appendChild(document.createTextNode(r[2]));box.appendChild(back);
  if(r[1]){tk[n]++;if(tk[n]<T.length)setTimeout(function(){talkNode(s)},500);else solved(s)}else{var say=$('.say',s);say.textContent=s.dataset.no;closer(s);setTimeout(function(){box.innerHTML='';say.textContent='';tk[n]=0;talkNode(s)},2200)}});o.appendChild(b)});box.appendChild(o)}
addEventListener('pagehide',function(){tick();save()});setInterval(function(){tick();save()},5000);
if(go&&prev&&prev.at>0&&!prev.fin){st=prev;st.hid=st.hid||{};show(Math.min(prev.at,S.length-1))}else show(0);
// the paywall: Stripe Checkout, or a code bought before
var sg=$('#sngo');if(sg){sg.addEventListener('click',function(){tick();save()});
 $('#sncf').addEventListener('submit',function(e){e.preventDefault();fetch('/api/silent-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:$('#snci').value})}).then(function(r){return r.json()}).then(function(o){if(o.ok){tick();save();try{sessionStorage.setItem('ih_silent_go','1')}catch(_){}location.reload()}else $('#sncm').textContent=o.error}).catch(function(){$('#sncm').textContent='Couldn’t check that just now. Try again.'})})}
${PRESENTS_JS}
ihPresents('silentgame',st.at>0||!!go)})();` });
}

// ---------------- Silent Night: the screen-free gamebook (Barry, 2 Dec) ----------------
// Like the Aunt Doris paper edition: numbered entries, shuffled, starting at entry 1; every answer is looked up in the
// Answer index at the back, which sends you to the right entry or to the horde (tick a box on the horde meter; the fifth
// tick on one puzzle and you're Cornered: five minutes on your time). Conversations become A, B or C. Side puzzles can be
// skipped. Hints at the back, upside down. 1 to 6 players. Saved as a PDF from /silent-night/paper (preview only).
const SN_PAPER_ANSWERS = {
  1: ["6", ["1", "2", "3", "4", "5", "7", "8"]], 2: ["NOBODY NOTICES", ["HATS INSIDE", "MOBODY MOTICES", "NOBODY CARES", "BOBODY BOTICES", "LEAVE EARLY"]],
  3: ["SUE", ["DAVE", "LINDA", "PRIYA", "GARY"]], A: ["SHUSH", ["NHUSH", "SHHHH", "QUIET", "SNUSH", "SHUSS"]], 4: ["247", ["243", "244", "245", "246", "248", "249"]],
  5: ["2476", ["2467", "6247", "247", "2436", "2456"]], 6: ["615", ["625", "614", "616", "515", "715", "624"]], 7: ["GARY", ["DAVE", "LINDA", "PRIYA", "SUE", "BRIAN"]],
  B: ["8", ["1", "2", "3", "4", "5", "6", "7"]], 8: ["EXIT", ["ETXI", "IXET", "TEXI", "EXTI", "OXIT"]],
  9: ["GO NOW NOBODY WILL NOTICE", ["GO NOW", "JUST RIGHT HONESTLY WHO YOU’LL", "ENJOY JEALOUS KNOWS FIX HOW", "LINDA GARY SUE DAVE PRIYA"]],
  11: ["4", ["1", "2", "3", "5"]], 12: ["417", ["471", "714", "147", "741", "174"]], C: ["6", ["1", "2", "3", "4", "5", "7", "8"]],
  13: ["STAIRS", ["STAIRWAY", "SYNERGY", "STRAIR", "LIFT", "SSBRIP"]], 14: [["I NEED TO GO", "I NEED 2 GO"], ["EYE KNEE TWO GO", "I KNEED TO GO", "I NEED TO STOP", "EYE NEEDY TWO GO"]],
  15: ["FAMILY", ["PASSION", "LEVERAGE", "JOURNEY", "GOING FORWARD", "BANDWIDTH", "SYNERGY", "DEEP DIVE", "TEAM"]], 16: ["417", ["471", "714", "147", "741"]],
  17: ["FOX AND HOUNDS", ["RED LION", "THE RED LION", "FOX AND HOUND", "FOX AND DOGS", "DOG AND FOX"]], D: ["HOODIE", ["HIDDEN", "HOODED", "HOODIES", "HOODLE"]],
  18: ["TINSEL", ["LISTEN", "ENLIST", "INLETS", "SILENT", "TINSLE"]], 19: ["BEHIND THE BINS", ["BEHIND THE BIN", "BEHIND THE DOOR", "BEGIND THE BINS", "BEHIND THE BAND"]],
  21: ["HUUDONO", ["HOODINI", "HUUDINI", "HOODONO", "HUADUNU", "HUDDONO"]], 22: [["FOOTSTEPS", "STEPS"], ["BREATHS", "STAIRS", "PHOTOS", "FINGERPRINTS", "TRACKS", "MEMORIES"]],
  E: ["KEVIN", ["RUDOLPH", "DASHER", "DANCER", "PRANCER", "VIXEN", "COMET", "CUPID", "DONNER", "BLITZEN"]], 23: ["4", ["1", "2", "3", "5"]],
  25: ["HOME", ["HOOD", "EXIT", "OMEH", "HMOE", "SOFA"]],
};
// What to write in your kit, where the item's name alone won't remind you later
const SN_KIT_NOTE = { 1: "badge 6, says HUUDONO", 4: "ticket 247", 12: "417" };
const SN_PAPER_HORDE = ["Someone at the buffet raises a plastic cup at you. You’ve been spotted.", "A few paper crowns turn your way.", "Linda’s voice, somewhere close: “Has anyone seen Huudono?”",
  "They’re shuffling over, paper plates out, smiling.", "Someone’s holding a cracker in your direction. They want you to pull it.", "Gary waves. Gary is coming over. Gary has a story.",
  "A conga line changes course. Towards you.", "Somebody says your name. Well, HUUDONO. Close enough."];
function snPaperDoc(steps) {
  const [P, TALKS] = SN_PT;
  const intro = steps[0].replace('src="/s/sn-title-ih.png?v=1"', 'src="/s/sn-title-ih-light.png?v=1"'), seq = [];
  for (const h of steps.slice(1)) {
    if (/data-end/.test(h)) continue;
    const m = /data-n="(\w+)"/.exec(h);
    if (m) seq.push({ k: "p" + m[1], n: m[1], html: h, side: /class="box pz side"/.test(h), talk: /class="box pz talk"/.test(h) });
    else seq.push({ k: "c" + seq.filter((x) => x.k[0] === "c").length, html: h, floor: /data-floor/.test(h) });
  }
  // talks become multiple choice: the answer is the letters of the right replies
  const talkAns = {}; Object.entries(TALKS).forEach(([n, T]) => { talkAns[n] = T.map((q) => "ABC"[q[1].findIndex((o) => o[1])]).join(""); });
  const answers = { ...SN_PAPER_ANSWERS };
  Object.entries(talkAns).forEach(([n, a]) => { const w = new Set(); for (let i = 0; i < a.length; i++) for (const L of "ABC") if (L !== a[i] && w.size < 6) w.add(a.slice(0, i) + L + a.slice(i + 1)); answers[n] = [a, [...w]]; });
  const keys = seq.slice(1).map((x) => x.k); seq.filter((x) => x.n).forEach((x) => { if (x.n !== String(SN_N)) keys.push("r" + x.n); });
  SN_PAPER_HORDE.forEach((_, i) => keys.push("h" + i)); keys.push("corner");
  let seed = 1201; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const order = keys.map((k) => [rnd(), k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const isFull = (k) => /^p|^corner$/.test(k) || (/^c/.test(k) && seq.find((x) => x.k === k).floor);
  { const full = order.filter(isFull), short = order.filter((k) => !isFull(k)); order.length = 0;
    while (full.length || short.length) { order.push(...full.splice(0, 3), ...short.splice(0, 4)); } }
  order.push("end");
  const no = { c0: 1 }; order.forEach((k, i) => { no[k] = i + 2; });
  const nextOf = (k) => { const i = seq.findIndex((x) => x.k === k); return i + 1 < seq.length ? seq[i + 1].k : "end"; };
  const turn = (k) => `<p class="turn">Turn to <b>${no[k]}</b>.</p>`;
  const entry = (k, cls, inner) => `<section class="ent ${cls}"><div class="eno">${no[k]}</div>${inner}</section>`;
  const E = {};
  seq.forEach((x) => {
    if (!x.n) { E[x.k] = entry(x.k, x.floor ? "full" : "short chapent", x.html.replace(/<div class="report"><\/div>/, `<p class="small">Floor done. Note the time on your party report, if you like.</p>`).replace(/<\/section>\s*$/, turn(nextOf(x.k)) + "</section>")); return; }
    let h = x.html;
    if (x.talk) h = h.replace('<div class="tk"></div>', `<p>For each thing ${x.n === "24" ? "Pat says" : "he says"}, pick a reply. Your answer is the four letters of your replies, in order.</p>` +
      TALKS[x.n].map(([line, opts]) => `<div class="txt"><small>${esc(h.match(/data-who="(\w+)"/)[1])}</small>${esc(line)}</div><ol class="abc" type="A">${opts.map((o) => `<li>${esc(o[0])}</li>`).join("")}</ol>`).join(""));
    h = h.replace('<p class="chk"></p>', `<p class="chk">Find your answer under <b>${x.side ? "Side puzzle " + x.n : "Puzzle " + x.n}</b> in the Answer index at the back. It tells you where to turn. If your answer isn’t there, it’s wrong.${x.side ? ` <b>Rather skip it? Turn to ${no[nextOf(x.k)]}.</b>` : ""}</p>`);
    E[x.k] = entry(x.k, "full", h);
    if (x.n === String(SN_N)) return;
    const g = P[x.n];
    E["r" + x.n] = entry("r" + x.n, "short", x.side ? `<p class="pt">Side puzzle ${x.n}: correct</p><h3>${esc(g.side)}.</h3><p class="small">Tick side puzzle ${x.n} on your party report.</p>${turn(nextOf(x.k))}`
      : `<p class="pt">Puzzle ${x.n}: correct</p><h3>Added to your kit: ${esc(g.got[0])}</h3><p>${esc(g.got[1])}</p><p class="small">Write <b>${esc(g.got[0])}</b>${SN_KIT_NOTE[x.n] ? ` (${SN_KIT_NOTE[x.n]})` : ""} next to puzzle ${x.n} in your kit.</p>${turn(nextOf(x.k))}`);
  });
  SN_PAPER_HORDE.forEach((line, i) => { E["h" + i] = entry("h" + i, "short horde", `<p class="pt">Wrong</p><p class="dz-line">${line}</p><p>Tick one box for this puzzle on your horde meter. If that was the fifth tick, turn to <b>${no.corner}</b>. If not, go back and try again.</p>`); });
  E.corner = entry("corner", "full", `<section class="box pz chap"><h2>Cornered.</h2><img class="hugimg" src="/s/sn-cornered.png?v=1" alt=""><p>“So! What are you up to for Christmas? Going anywhere nice? Seeing family? How many? What are you having? Turkey? We’re doing a goose this year...”</p><p>Five minutes later, someone’s crown catches fire on a candle and you slip away.</p><p><b>Add five minutes to your time, and tick “Cornered” on your party report.</b> Rub out the ticks for this puzzle, then go back and try again.</p></section>`);
  E.end = entry("end", "full", `<section class="box pz chap"><h2>You’re home.</h2><img class="dzpic" src="/s/sn-home.jpg?v=2" alt=""><p>Door locked. Kettle on. Hood up. The sign goes on the handle: DO NOT DISTURB. Across the road, the curtain falls back. Nobody knows you’ve gone.</p>
<p>Write down the time, then fill in your party report.</p><p>And then your phone buzzes.</p><div class="txt"><small>Team chat · 47 new messages</small>Same again next year?! 🎉🎉</div><p style="font-family:Creepster,Montserrat;font-size:34pt;color:#c3161c;margin-top:8mm">They’ll be back.</p></section>`);
  const ents = [E.c0, ...order.map((k) => E[k])];
  // the Answer index
  let hi = 0;
  const idx = seq.filter((x) => x.n).map((x) => { const [right, wrong] = answers[x.n], R = [].concat(right);
    const rows = [...R.map((a) => [a, x.n === String(SN_N) ? "end" : "r" + x.n]), ...wrong.map((w) => [w, "h" + (hi++ % SN_PAPER_HORDE.length)])].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }));
    return `<div class="ix"><b>${x.side ? "Side puzzle " + x.n : "Puzzle " + x.n}</b>${rows.map(([a, k]) => `<span>${esc(a)} <i>→ ${no[k]}</i></span>`).join("")}</div>`; }).join("");
  const index = `<section class="box pz backsec"><h2>Answer index</h2><p class="small">Find the puzzle, find your answer, turn to that entry. If your answer isn’t listed, it’s wrong: tick a box on your horde meter and try again.</p><div class="ixs">${idx}</div></section>`;
  const talkHint = (n) => P[n].h[0];
  const hintRows = seq.filter((x) => x.n).map((x) => { const h = P[x.n].h; return `<div class="hn"><b>${x.side ? "Side puzzle " + x.n : "Puzzle " + x.n}</b><p>1. ${esc(h[0])}</p><p>2. The answer: ${esc(x.talk ? talkAns[x.n] + " (" + h[1] + ")" : h[1])}</p></div>`; });
  const hints = [0, 10, 20].map((a) => `<section class="box pz backsec"><div class="upside"><h2>Hints</h2><p class="small">Only read the second hint if you mean it.</p>${hintRows.slice(a, a + 10).join("")}</div></section>`).join("");
  const rowsOf = seq.filter((x) => x.n);
  const meter = `<section class="box pz meter"><h2>Your horde meter</h2><p class="small">A wrong answer: tick a box for that puzzle. The fifth tick on one puzzle means you’re Cornered: turn to <b>${no.corner}</b>.</p>
<table class="dzm"><tr><th>Puzzle</th><th colspan="5">The horde</th><th class="kh">Your kit</th></tr>${rowsOf.map((x) => `<tr><td>${x.side ? "Side " + x.n : x.n}</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐ <small>cornered</small></td><td class="kl">${x.side || x.n === String(SN_N) ? "" : "&nbsp;"}</td></tr>`).join("")}</table></section>
<section class="box pz meter"><h2>Your party report</h2><table class="rep"><tr><td>Start time</td><td></td></tr><tr><td>Finish time</td><td></td></tr><tr><td>Times cornered (5 minutes each)</td><td></td></tr><tr><td>Your time</td><td></td></tr><tr><td>Hints used</td><td></td></tr></table>
<p><b>Side puzzles done</b> &nbsp; ☐ A &nbsp; ☐ B &nbsp; ☐ C &nbsp; ☐ D &nbsp; ☐ E</p><p class="small">Playing as a group? <b>Most talkative player:</b> ______________________ (penalty applied)</p>
<h3>Your grade</h3><ul class="clues"><li><b>Ghosted the lot of them:</b> never cornered, and fewer than four ticks in total.</li><li><b>Noticed, but not caught:</b> never cornered.</li><li><b>Seen, and spoken to:</b> cornered at least once.</li></ul></section>`;
  const how = `<section class="box pz how"><h2>How to play</h2><p>Twenty-five puzzles, five floors, one fire exit. No website, no app, no phone. Just this booklet, a pen and a clock.</p>
<p><b>The booklet is numbered in entries, not pages, and they’re shuffled.</b> Each entry tells you where to go next. Start at <b>entry 1</b>.</p>
<p><b>Solved a puzzle?</b> Find your answer under that puzzle in the Answer index at the back. It tells you which entry to turn to. If your answer isn’t listed, it’s wrong.</p>
<p><b>Right answers</b> carry on the story and add something to your kit. Write it down on the horde meter page: you’ll need it.</p>
<p><b>Wrong answers</b> bring the horde a step closer. Tick a box for that puzzle on the horde meter. Five ticks on one puzzle and you’re Cornered.</p>
<p><b>Side puzzles</b> are optional. Skip them if you like, but they go on your party report.</p>
<p><b>Stuck?</b> The hints at the back are printed upside down, so you don’t read one by accident. The second hint for each puzzle gives you the answer.</p>
<p class="small">You’ll need: this booklet, a pen, a clock, and somewhere nobody will talk to you. Write down the time, then turn to entry 1.</p></section>
<section class="box pz how"><h2>Playing as a group</h2><p class="big" style="font-size:16pt">1 to 6 players. Ideally 1.</p>
<p>An escape room for introverts is best played alone. It also works with up to six people you’re related to.</p>
<ul class="clues"><li><b>Print it and spread it out.</b> One person reads the entry out loud. Everyone works on the puzzle.</li><li><b>The horde meter is shared.</b> Anyone’s wrong answer brings the horde closer, so agree before you look anything up.</li><li><b>Side puzzles are a good job for someone else</b> while the rest of you carry on.</li><li><b>One person keeps the kit.</b> Things you pick up on the fourth floor matter on the ground floor.</li><li><b>At the end,</b> vote for the Most talkative player. It goes on the party report.</li></ul></section>${meter}`;
  const css = `.ent{break-inside:avoid}.ent.full{break-before:page;break-after:page}.ent .pz{break-before:auto!important}
.ent.short{margin:0 0 7mm;padding:5mm 6mm 3mm;border:1px solid #d8d1c4;border-radius:6px}.ent.short h3{font-size:12pt;margin:2px 0 6px}
.eno{float:right;margin:0 0 3mm 5mm;font:800 20pt Montserrat;color:#a7322d;border:2px solid #a7322d;border-radius:8px;padding:1px 9px;background:#fff}
.ent.short .eno{font-size:15pt}.chapent .chap{padding-top:2mm;text-align:left}.chapent .chap h2{font-size:24pt}.turn{font-size:13pt;margin:6px 0 2px}.turn b{color:#a7322d}
.horde{background:#fbf1f1}.dz-line{font-style:italic;color:#6b4a1f}.hugimg{display:block;margin:6mm auto;max-width:110mm;height:auto}
.chap[data-intro] .dzpic{max-height:88mm;object-fit:contain}.chap[data-intro] .tlogo{max-width:125mm;margin-bottom:6mm}.foot{display:none}@page{@bottom-center{content:"Silent Night, No Exit in Sight · © Introvert Here (Mosspit Studios) · For your own use";font:400 8pt Montserrat,sans-serif;color:#9a9184}}.ent.full .chap{padding-top:12mm}.ent.full .chap .dzpic{max-height:110mm;object-fit:contain}.backsec{break-before:page}.ixs{columns:2;column-gap:10mm}.ix{break-inside:avoid;margin:0 0 5mm}.ix b{display:block;color:#a7322d;font-size:10pt}
.ix span{display:block;font-size:9.5pt;line-height:1.5}.ix i{font-style:normal;font-weight:800}.upside{transform:rotate(180deg)}.hn{margin:0 0 3.5mm;font-size:9pt}.hn p{margin:1px 0}
.meter{break-before:page}.dzm{border-collapse:collapse;font-size:9pt;width:100%}.dzm td,.dzm th{border:1px solid #bdb4a5;padding:1.5px 5px;text-align:center}.dzm .kl{width:45%;text-align:left}.dzm .kh{width:45%}
.rep{border-collapse:collapse;width:100%;margin:6mm 0}.rep td{border:1px solid #bdb4a5;padding:4mm 4mm}.rep td:first-child{width:55%;font-weight:700}
.badges{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:10px 0}.badges div{border:1px solid #bdb4a5;border-top:8px solid #c3161c;border-radius:6px;padding:5px;text-align:center}.badges small{display:block;font-size:7pt;letter-spacing:.1em;color:#7a6f63}.badges b{display:block;font-size:12pt}.badges i{font-style:normal;font-weight:800;color:#a7322d;font-size:9pt}
.slip{border:1px dashed #9a9184;border-radius:4px;padding:10px 14px;margin:10px auto;max-width:130mm;font:700 12pt/1.5 "Courier New",monospace}
.kara{border:2px solid #1d1a17;border-radius:8px;padding:10px 12px 10px 34px;margin:10px 0;font:700 12pt/1.8 "Courier New",monospace}
.mugs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:10px 0}.mug{border:1px solid #9a9184;border-radius:6px 6px 12px 12px;padding:6px;text-align:center;font-size:8.5pt;display:flex;flex-direction:column;gap:3px}.mug.blue{background:#cfdcf3}.mug span{font-weight:800}
.fnotes{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}.fnotes div{background:#f6e27a;padding:8px 10px;font-weight:600;font-size:10pt}.fnotes div:nth-child(even){background:#f7d3dd}.fnotes small{display:block;font-weight:800;opacity:.6}
.lcard{border:1px solid #bdb4a5;padding:10px 14px;margin:10px 0}.lcard p{margin:0 0 7px}.lcard i{color:#7a6f63}
.steam{margin:10px auto;max-width:120mm;padding:16px;text-align:center;border-radius:6px;background:#dbe4ea;color:#36475a;font:800 16pt/1.4 Montserrat;letter-spacing:.06em}
.kbd{margin:8px auto;display:flex;flex-direction:column;align-items:center;gap:3px}.kbd div{display:flex;gap:3px}.kbd div:nth-child(2){margin-left:4mm}.kbd div:nth-child(3){margin-left:11mm}.kbd b{width:8.5mm;height:8.5mm;display:flex;align-items:center;justify-content:center;border:1px solid #9a9184;border-radius:3px;font-size:11pt}
.bdoors{display:grid;grid-template-columns:repeat(5,1fr);gap:5px;margin:10px 0}.bdoors div{border:2px solid #8fb4cc;border-radius:4px;padding:6px 4px;text-align:center;display:flex;flex-direction:column;gap:6px;font-size:9pt}.bdoors b{color:#a7322d;font-size:14pt}.bdoors span{font-weight:800}.bdoors small{color:#6b6258}
.slides{padding-left:20px}.slides li{margin:3px 0}.wb{border:5px solid #b8b8b0;border-radius:6px;padding:10px 14px;margin:10px auto;max-width:110mm;color:#1d3a8a;font:700 13pt/1.6 Montserrat}.wb ol{margin:4px 0 6px;padding-left:24px}.wb small{display:block;text-align:right;color:#a3241d;font-size:10pt}
.bingo{border-collapse:collapse;margin:10px auto;width:120mm;table-layout:fixed}.bingo td{border:2px solid #1d1a17;padding:9px 4px;text-align:center;font-weight:800;font-size:10pt}
div.abc{display:grid;grid-template-columns:repeat(13,1fr);gap:2px;margin:8px 0;font-size:8pt;text-align:center;color:#6b6258}div.abc span{border:1px solid #d8d1c4;border-radius:3px}div.abc b{display:block;color:#1d1a17;font-size:10pt}
.deer{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:10px 0}.deer span{border:1.5px solid #6b3e1f;border-radius:999px;padding:4px 10px;font-weight:800;font-size:10pt}
.rides{display:grid;gap:5px;margin:10px 0}.rides div{display:grid;grid-template-columns:22px 1fr;gap:1px 8px;border:1px solid #d8d1c4;border-radius:6px;padding:6px 8px}.rides b{grid-row:span 2;color:#a7322d;font-size:14pt}.rides span{font-weight:800}.rides i{font-style:normal;color:#a7322d;margin-left:5px}.rides small{color:#6b6258}`;
  return dzPrintDoc([intro, ...ents], { how, css, title: "Silent Night, No Exit in Sight" }).replace("</body>", index + hints + "</body>");
}

// ---------------- The bookcase: paper escape rooms (Barry, 2 Dec) ----------------
// Tapping the bookcase in the room opens this shelf, newest first. Silent Night went live on 2 Dec.
function paperPage(env) {
  const rooms = [
    { href: HUB.path + "/silent-night", img: ["/s/sn-title-ih.png?v=1", 1200, 662], name: "Silent Night, No Exit in Sight", tag: "New",
      line: "The office Christmas party. Five floors, twenty-five puzzles, one fire exit, and everyone wants to know what you’re doing for Christmas.", meta: "Floor one free · about 75 minutes · £6.99 for the rest" },
    { href: HUB.path + "/aunt-doris", img: ["/s/doris-title.png?v=1", 1200, 662], name: "Escape From Aunt Doris",
      line: "Your cousin Gareth’s housewarming. Somewhere in the house is Gareth’s mum, and she wants a hug.", meta: "Part one free · about an hour · £5.99 for the rest" },
  ].filter(Boolean);
  return page("Paper escape rooms", `<p class="label" style="margin-top:26px">${esc(HUB.name)} · The bookcase</p><h1 style="margin-top:4px">Paper escape rooms</h1>
<p class="muted lead" style="margin-top:8px">Puzzles, codes and padlocks, and somebody who wants a word. Pick one. Nobody’s watching.</p>
<div class="shelf">${rooms.map((r) => `<a class="book" href="${r.href}">${r.tag ? `<span class="tag">${r.tag}</span>` : ""}${r.img ? `<img src="${r.img[0]}" alt="${esc(r.name)}" width="${r.img[1]}" height="${r.img[2]}" loading="lazy">` : `<b class="bt">${esc(r.name)}</b>`}<span class="bl">${esc(r.line)}</span><small>${esc(r.meta)}</small><span class="btn">Play</span></a>`).join("")}</div>
<p class="note"><a href="${HUB.path}">← Back to the room</a></p>`, { nav: "hub", font: "Creepster", desc: "Paper escape rooms for introverts: escape the office Christmas party, Aunt Doris, and more." });
}

// ---------------- Escape the Party (a sample paper escape room) ----------------
// Bookshelf in the room (Barry, 21 Nov: "build the sample"). Three short puzzles; each answer opens a padlock and the
// next step. Hints come one at a time; the second hint gives the answer away. A trial to see whether paper escape
// rooms are worth doing properly (a printable version would follow). The wording is a draft for Barry.
const PARTY_COATS = [   // colour, hood, buttons, tag: only one fits all four clues (53)
  ["#a7322d", 1, 2, 14], ["#4d7a3a", 1, 4, 27], ["#26355c", 0, 5, 31], ["#8c8c88", 1, 3, 42], ["#26355c", 1, 4, 53], ["#111111", 1, 1, 66],
];
// Each coat is labelled with its colour (Barry, 28 Nov): the puzzle has to work printed in black and white, and for
// colour-blind players.
const COAT_NAMES = { "#a7322d": "Red", "#4d7a3a": "Green", "#26355c": "Navy", "#8c8c88": "Grey", "#111111": "Black" };
function partyCoat([col, hood, buttons, tag]) {
  const b = Array.from({ length: buttons }, (_, k) => `<circle cx="60" cy="${56 + k * (60 / Math.max(buttons, 1))}" r="3.4" fill="#e9e4d6"/>`).join("");
  return `<svg viewBox="0 0 120 168" role="img" aria-label="A ${(COAT_NAMES[col] || "").toLowerCase()} coat with tag ${tag}: ${hood ? "hood" : "no hood"}, ${buttons} button${buttons === 1 ? "" : "s"}">
<path d="M60 2v7M45 13q15-11 30 0" fill="none" stroke="#9a958a" stroke-width="3" stroke-linecap="round"/>
${hood ? `<path d="M31 50Q28 16 60 13Q92 16 89 50Q75 42 60 42Q45 42 31 50z" fill="${col}" stroke="#000" stroke-opacity=".45" stroke-width="2"/><path d="M40 47Q40 25 60 23Q80 25 80 47Q70 41 60 41Q50 41 40 47z" fill="#0d0c0b" fill-opacity=".72"/><path d="M47 44l-2 12M73 44l2 12" stroke="#e9e4d6" stroke-width="2.2" stroke-linecap="round"/><circle cx="45" cy="57" r="2.4" fill="#e9e4d6"/><circle cx="75" cy="57" r="2.4" fill="#e9e4d6"/>` : ""}
<path d="M42 38l-22 14-8 60 14 4 8-44v66h52V82l8 44 14-4-8-60-22-14q-6 10-18 10t-18-10z" fill="${col}" stroke="#000" stroke-opacity=".35" stroke-width="2"/>
<path d="M60 48v80" stroke="#000" stroke-opacity=".3" stroke-width="2"/>${b}
<g transform="translate(78 92) rotate(10)"><rect x="0" y="0" width="30" height="22" rx="3" fill="#f2f0ea"/><text x="15" y="16" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="800" font-size="13" fill="#141412">${tag}</text></g>${COAT_NAMES[col] ? `<text x="60" y="160" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="700" font-size="13" fill="#8f897d" letter-spacing="1">${COAT_NAMES[col].toUpperCase()}</text>` : ""}</svg>`;
}
const PARTY_LOCK = `<svg viewBox="0 0 80 96" aria-hidden="true"><path class="sh" d="M20 44V28a20 20 0 0 1 40 0v16" fill="none" stroke="#c9c4b6" stroke-width="9" stroke-linecap="round"/><rect x="6" y="40" width="68" height="52" rx="10" fill="#fad00c"/><circle cx="40" cy="62" r="7" fill="#141412"/><path d="M40 64v14" stroke="#141412" stroke-width="5" stroke-linecap="round"/></svg>`;
const PARTY_KEYS = [["1", ""], ["2", "ABC"], ["3", "DEF"], ["4", "GHI"], ["5", "JKL"], ["6", "MNO"], ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"], ["*", ""], ["0", ""], ["#", ""]];
function partyPage() {
  const lock = (k, ph, mode) => `<div class="lock" data-k="${k}">${PARTY_LOCK}<form><input name="a" autocomplete="off" autocapitalize="characters" ${mode === "num" ? 'inputmode="numeric"' : ""} placeholder="${ph}" aria-label="Your answer"><button class="btn" type="submit">Try it</button></form></div><p class="say" role="status" aria-live="polite"></p>`;
  const hints = `<div class="hints"></div><p style="text-align:center"><button class="btn ghost hint" type="button">Hint, please</button></p>`;
  return page("Escape the Party", `<div class="ep"><p class="label" style="margin-top:26px">${esc(HUB.name)} · Paper escape room (sample)</p><h1 style="margin-top:4px">Escape the Party</h1>
<section class="box pz" data-k="0"><p class="step">The situation</p><h2>You’re at Gareth’s housewarming.</h2>
<p>You’ve done forty minutes. You’ve admired the kitchen. You’ve heard about the boiler. That’s enough.</p>
<p>Three things stand between you and your sofa: your coat, a way out, and the code for the back gate. Nobody can see you leave.</p>
<p style="text-align:center"><button class="btn" id="go" type="button">Start sneaking</button></p></section>
<section class="box pz" data-k="1" hidden><p class="step">1 of 3 · The coat pile</p><h2>Find your coat.</h2>
<p>Every coat in the house is in a heap on the spare bed. You can’t remember which tag is yours. Luckily you remember four things about your coat:</p>
<ul class="clues"><li>It has a hood. (Obviously. Hoods are for hiding in.)</li><li>It isn’t green.</li><li>It has more buttons than the red one.</li><li>Its tag number is odd.</li></ul>
<div class="coats">${PARTY_COATS.map(partyCoat).join("")}</div><p>The tag number opens the padlock.</p>${lock(1, "Tag number", "num")}${hints}</section>
<section class="box pz" data-k="2" hidden><p class="step">2 of 3 · The way out</p><h2>Pick your exit.</h2>
<p>There are four ways out of the house: the front door, the kitchen door, the garden door, and the window in the downstairs loo. Three of them are guarded, by accident, by people who want to talk to you:</p>
<ul class="clues"><li><b>Gareth</b> wants to show you his sourdough starter. He hasn’t left it all night.</li><li><b>Dave from accounts</b> is stretching for his marathon, somewhere he can feel grass under his feet.</li><li><b>Aunt Doris</b> wants to know why you’re still single. She’s standing by an exit she can say goodbye to everyone from, and she would never loiter near a toilet.</li></ul>
<p>Which way do you go?</p>${lock(2, "Your exit", "text")}${hints}</section>
<section class="box pz" data-k="3" hidden><p class="step">3 of 3 · The back gate</p><h2>Crack the gate code.</h2>
<p>You’re out. The back gate has a keypad. Your phone buzzes:</p>
<div class="txt"><small>Sam (the only friend who gets it)</small>Gate code is where your evening was supposed to be spent. On the ____. 4 letters. Go. 🛋</div>
<div class="keys" aria-hidden="true">${PARTY_KEYS.map(([n, l]) => `<b>${n}<small>${l || "&nbsp;"}</small></b>`).join("")}</div>${lock(3, "4-digit code", "num")}${hints}</section>
<section class="box pz" data-k="4" hidden><p class="step">Escaped</p><h2>You’re out. Nobody noticed.</h2>
<p id="won"></p><p>Tomorrow you’ll text Gareth to say what a lovely evening it was. He’ll never know.</p>
<p class="note">This is a sample. If it’s fun, more are on the way: escape the office do, the wedding, the family Christmas.</p>
<p style="text-align:center"><a class="btn" href="${HUB.path}">Back to the room</a></p></section>
<p class="note"><a href="${HUB.path}">← Back to the room</a></p></div>`, { nav: "hub", desc: "Escape the Party: a short paper escape room for people who'd rather be at home.", script: `
(function(){var t0=0,$=function(q,r){return (r||document).querySelector(q)};
// answers (letters and digits only), the lines for a wrong try, and two hints each (the second gives it away)
var A={1:/^53$/,2:/LOO|WINDOW|TOILET|BATHROOM|WC|LAV/,3:/^7632$/};
var NO={1:['That coat belongs to someone who enjoys parties.','Not yours. Smells of networking.','No. Read the clues again. Quietly.'],2:['Someone’s guarding that one. They’ve seen you.','Too risky. Somebody would want a chat.','No. Think about who’s standing where.'],3:['The gate stays shut. The dog next door starts barking.','Beep. Wrong. Very loud beep.','No. Look at the letters on the keypad.']};
var H={1:['Cross out the coats without hoods first, then the green one. That leaves four. The red coat has two buttons.','It’s the navy coat with a hood and four buttons: tag 53.'],2:['Gareth won’t leave his sourdough, so he’s in the kitchen. Grass means the garden.','Doris is at the front door saying goodbye to everyone. That leaves the downstairs loo window. Type LOO.'],3:['Each number on the keypad has letters under it, like an old phone. Spell the word with numbers.','The word is SOFA: S is 7, O is 6, F is 3, A is 2. The code is 7632.']};
var tries={1:0,2:0,3:0},used={1:0,2:0,3:0};
function show(k){[].forEach.call(document.querySelectorAll('.pz'),function(s){s.hidden=+s.dataset.k!==k});var s=$('.pz[data-k="'+k+'"]');s.scrollIntoView({block:'start'});scrollBy(0,-80);var i=$('input',s);if(i)setTimeout(function(){i.focus({preventScroll:true})},300)}
function fmt(ms){var m=Math.floor(ms/60000),s=Math.round(ms/1000)%60;return m+' min '+s+' sec'}
$('#go').addEventListener('click',function(){t0=Date.now();show(1)});
[].forEach.call(document.querySelectorAll('.lock'),function(l){var k=+l.dataset.k,s=l.closest('.pz'),say=$('.say',s);
 $('form',l).addEventListener('submit',function(e){e.preventDefault();var v=String($('input',l).value).toUpperCase().replace(/[^A-Z0-9]/g,'');if(!v)return;
  if(A[k].test(v)){l.classList.add('open');say.textContent='Click. It opens.';setTimeout(function(){if(k<3)show(k+1);else{$('#won').textContent='Time: '+fmt(Date.now()-t0)+'. Hints used: '+(used[1]+used[2]+used[3])+'.';show(4)}},900)}
  else{l.classList.remove('no');void l.offsetWidth;l.classList.add('no');say.textContent=NO[k][tries[k]++%NO[k].length]}});
 $('.hint',s).addEventListener('click',function(){var h=H[k];if(used[k]<h.length){var p=document.createElement('p'),last=used[k]===h.length-1;p.textContent=(last?'The answer: ':'')+h[used[k]++];if(last)p.className='ans';$('.hints',s).appendChild(p)}if(used[k]>=h.length)this.hidden=true;else{this.textContent='Just tell me the answer';this.classList.add('give')}})})})();` });
}

// ---------------- Vote on the next gag ----------------
// The jar in the room (Barry, 21 Nov). Three gags that aren't out yet, picked automatically: the next three on the
// release schedule ("we're creating the illusion of choice"), so they all come out anyway, in schedule order. Vote
// counts are kept but never shown, so the order of release can't contradict them. Each card is the gag on its range's
// video background (backgrounds/, R2 site/vid-<range in lower case>.jpg), laid out like the videos and typed out the same way.
// Voting shows a 5% discount code; the code itself is Barry's to name, and needs setting up in Stripe before launch.
// Where the gags come from: KV shop:upcoming, which the app is to keep current from Core (see the app thread's note).
// Until it does, VOTE_FALLBACK is a copy of the next three from Core's GAGS_TABLE (read 21 Nov), skipping In Person
// and Exclusive, which have no regular schedule.
const VOTE_FALLBACK = [
  { id: "IH-00119", coll: "IH", title: "Karaoke", due: "2026-11-23", text: "... OH GOD.\n\nWHY'D IT HAVE\nTO BE KARAOKE?" },
  { id: "IH-00017", coll: "IH", title: "I Do Overthink", due: "2026-11-30", text: "... I DO OVERTHINK.\n\nBEATS WHAT\nYOU DO." },
  { id: "OS-00002", coll: "OS", title: "Unreliable Narrator", due: "2026-12-04", text: "... I DO ENJOY A\nNOVEL WITH AN\nUNRELIABLE NARRATOR.\n\nREMINDS ME OF WHEN I\nPUT KAREN IN HER PLACE.\n\nEVERYONE CLAPPED." },
];
async function upcoming(env) {
  let list = null;
  try { list = await env.PENDING.get("shop:upcoming", "json"); } catch (_) {}
  const today = new Date().toISOString().slice(0, 10);
  list = (Array.isArray(list) && list.length ? list : VOTE_FALLBACK).filter((g) => !g.due || g.due > today);
  return (list.length >= 2 ? list : VOTE_FALLBACK).slice(0, 3);
}
// ---------------- Reward codes (Barry, 25 Nov) ----------------
// Finding all seven Hoodinis, or voting, earns 5% off. Each person gets their own code, made in Stripe at that moment:
// single use, expires after 30 days, minimum spend £25, at most REWARD_CAP a month per kind, and one per kind per
// month from the same internet address. The code isn't in any page, so it can't be read from the source.
// The 5% coupon is created once in Stripe (id IH5OFF). On the preview no code is made: it shows a sample.
const REWARD_CAP = 50, REWARD_MIN = 2500, REWARD_DAYS = 30;
const REWARD_PREFIX = { hoodini: "HOODINI", vote: "VOTED", hello: "HELLO" };   // hello: newsletter sign-up, first order only
async function rewardCode(request, env, kind) {
  if (!REWARD_PREFIX[kind]) return { error: "bad kind" };
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", rnd = crypto.getRandomValues(new Uint8Array(6));
  const code = REWARD_PREFIX[kind] + "-" + [...rnd].map((n) => A[n % 32]).join("");
  if (isPreview(env) || !(await getSecret(env, "stripe_secret_key"))) return { code: REWARD_PREFIX[kind] + "-SAMPLE", sample: true };
  const month = new Date().toISOString().slice(0, 7), ip = request.headers.get("CF-Connecting-IP") || "";
  const ck = `reward:${kind}:${month}`, count = (await env.PENDING.get(ck, "json")) || { n: 0, ips: {} };
  const ipk = ip ? String(Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|ih")))).slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("")) : "";
  if (ipk && count.ips[ipk]) return { code: count.ips[ipk], again: true };
  if (count.n >= REWARD_CAP) return { full: true };
  try { await stripe(env, "POST", "/coupons", { id: "IH5OFF", percent_off: "5", duration: "once", name: "Introvert Here 5% off" }); } catch (e) { if (!/already exists/i.test(String(e.message))) throw e; }
  const base = { code, max_redemptions: "1", expires_at: String(Math.floor(Date.now() / 1000) + REWARD_DAYS * 86400),
    "restrictions[minimum_amount]": String(REWARD_MIN), "restrictions[minimum_amount_currency]": "gbp", "restrictions[currency_options][usd][minimum_amount]": "3200", "restrictions[currency_options][cad][minimum_amount]": "4500", "restrictions[currency_options][aud][minimum_amount]": "5000", "restrictions[currency_options][nzd][minimum_amount]": "5500", "metadata[kind]": kind, ...(kind === "hello" ? { "restrictions[first_time_transaction]": "true" } : {}) };
  try { await stripe(env, "POST", "/promotion_codes", { ...base, "promotion[type]": "coupon", "promotion[coupon]": "IH5OFF" }); }
  catch (e) { await stripe(env, "POST", "/promotion_codes", { ...base, coupon: "IH5OFF" }); }   // older Stripe API versions
  count.n++; if (ipk) count.ips[ipk] = code; await env.PENDING.put(ck, JSON.stringify(count));
  return { code };
}
async function rewardApi(request, env) {
  let b = {}; try { b = await request.json(); } catch (_) {}
  try { return json(await rewardCode(request, env, b.kind)); } catch (e) { console.error("reward", e); return json({ error: true }, 502); }
}

async function castVote(request, env) {
  let b = {}; try { b = await request.json(); } catch (_) {}
  const list = await upcoming(env), round = list.map((g) => g.id).join("+");
  if (!list.some((g) => g.id === b.id)) return json({ ok: false }, 400);
  const key = isPreview(env) ? "shop:votes-preview" : "shop:votes", all = (await env.PENDING.get(key, "json")) || {};
  const r = (all[round] = all[round] || {}); r[b.id] = (r[b.id] || 0) + 1;
  await env.PENDING.put(key, JSON.stringify(all));
  let rw = {}; try { rw = await rewardCode(request, env, "vote"); } catch (e) { console.error("vote reward", e); }
  return json({ ok: true, ...rw });
}
function votePage(list) {
  const round = list.map((g) => g.id).join("+");
  const card = (g) => {
    const lines = String(g.text || "").split("\n").map((l) => (l.trim() ? `<div>${[...l].map((c) => `<span class="ch">${c === " " ? " " : esc(c)}</span>`).join("")}</div>` : "<div>&nbsp;</div>")).join("");
    const c = COLLECTIONS[g.coll] || COLLECTIONS.IH;
    return `<div class="vc" data-id="${esc(g.id)}"><div class="art"><img src="/s/vid-${esc(String(g.coll).toLowerCase())}.jpg?v=1" alt="" loading="lazy"><div class="gt" aria-label="${esc(String(g.text).replace(/\n+/g, " "))}">${lines}</div></div><div class="cap"><div><b>${esc(g.title)}</b><span>${esc(c.name)}</span><em class="mine-tag">Your vote</em></div><button class="btn" type="button" data-vote="${esc(g.id)}">This one</button></div></div>`;
  };
  return page("Vote on the next gag", `<p class="label" style="margin-top:26px">${esc(HUB.name)} · The jar</p><h1 style="margin-top:4px">Vote on the next gag</h1>
<p class="muted lead vlead" style="margin-top:8px">Three new designs are on their way. Pick the one you want first. Voting is anonymous. Obviously.</p>
<div class="vgrid" id="vg">${list.map(card).join("")}</div>
<div class="vthanks" id="vt" role="status" aria-live="polite"><h2>Your vote’s in.</h2><p class="muted">We’ll let you know what’s next. As a thank you, here’s 5% off anything in the shop:</p>
<div class="vcode"><span id="vcode">…</span><button class="btn ghost" id="vcopy" type="button">Copy</button></div><p class="note" id="vnote">Your own code: one use, on orders of £25 or more, for 30 days.</p></div>
<p class="note"><a href="${HUB.path}">← Back to the room</a></p>`, { nav: "hub", desc: "Vote on the next Introvert Here design.", script: `
(function(){var R=${JSON.stringify(round)},g=document.getElementById('vg'),calm=false;try{calm=matchMedia('(prefers-reduced-motion:reduce)').matches}catch(_){}
// the text is laid out like the videos: the size at which 12 capital Ws fill the text box exactly
function fit(){var m=document.createElement('span');m.style.cssText='position:absolute;left:-9999px;white-space:nowrap;font:400 100px Montserrat,sans-serif;letter-spacing:-.04em';m.textContent='WWWWWWWWWWWW';document.body.appendChild(m);var w=m.getBoundingClientRect().width;m.remove();if(w)g.style.setProperty('--k',(47.13*100/w).toFixed(3))}
(document.fonts&&document.fonts.load?document.fonts.load('400 100px Montserrat'):Promise.resolve()).then(fit,fit);
// each card types itself out when it comes into view
function type(c){var ch=c.querySelectorAll('.ch');if(calm){[].forEach.call(ch,function(x){x.classList.add('on')});return}var i=0;(function t(){if(i<ch.length){ch[i++].classList.add('on');setTimeout(t,42)}})()}
var cards=g.querySelectorAll('.vc');if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.unobserve(e.target);setTimeout(function(){type(e.target)},250)}})},{threshold:.5});[].forEach.call(cards,function(c){io.observe(c)})}else[].forEach.call(cards,type);
function done(id){g.classList.add('done');[].forEach.call(g.querySelectorAll('.ch'),function(x){x.classList.add('on')});[].forEach.call(cards,function(c){c.classList.toggle('mine',c.dataset.id===id)});document.getElementById('vt').classList.add('on')}
function showCode(o){var c=document.getElementById('vcode'),n=document.getElementById('vnote');if(o&&o.code){c.textContent=o.code;if(o.sample)n.textContent='Preview copy: a real code is made on the live site.'}else{document.querySelector('#vt .vcode').hidden=true;n.textContent=o&&o.full?'We’ve given out all this month’s codes. Thanks for voting anyway.':'Thanks for voting.'}}
var prev=null;try{prev=JSON.parse(localStorage.getItem('ih_vote')||'null')}catch(_){}if(prev&&prev.round===R){done(prev.id);showCode(prev.reward)}
g.addEventListener('click',function(e){var b=e.target.closest('[data-vote]');if(!b||g.classList.contains('done'))return;var id=b.dataset.vote;
 try{localStorage.setItem('ih_vote',JSON.stringify({round:R,id:id,at:Date.now()}))}catch(_){}done(id);
 fetch('/api/vote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:id})}).then(function(r){return r.json()}).then(function(o){showCode(o);try{localStorage.setItem('ih_vote',JSON.stringify({round:R,id:id,at:Date.now(),reward:o.code?{code:o.code,sample:o.sample}:{full:o.full}}))}catch(_){}}).catch(function(){showCode(null)});
 document.getElementById('vt').scrollIntoView({behavior:calm?'auto':'smooth',block:'center'})});
document.getElementById('vcopy').addEventListener('click',function(){var c=document.getElementById('vcode').textContent,n=document.getElementById('vnote');if(navigator.clipboard)navigator.clipboard.writeText(c).then(function(){n.textContent='Copied. Use it at checkout.'},function(){})})})();` });
}

// ---------------- Spot the Introvert ----------------
// The painting in the room (Barry, 21 Nov): tap it and you are looking at a painting with one person hiding in it.
// Find them: five paintings a game, drawn from the set (the ones you didn't get last time first), easiest first (lv). Wrong taps get a dry line: one of the scene's own for the thing
// tapped (zones, each said once), otherwise the next in its list (then the last four go round). A clue is offered
// after 20 seconds, and the best total time is remembered on the player's device.
// The paintings are Barry's (ChatGPT, oil-painting style, 1024 x 1536); R2 site/spot-<name>.jpg, copies in shop/assets/site/.
// ?all=1 plays every painting in one go (for checking them). also = other places that count as finding them.
// A scene: brief; spot = where they are [x%, y%, radius as % of the width]; found; clue + clueAt [x%, y%, radius];
// zones = [[x%, y%, w%, h%], line]; wrong = the general lines, in order. The wording is a draft for Barry to edit.
const SPOT = [
  { img: "xmas", lv: 1, alt: "A painting of a crowded Christmas party, with a heap of coats on a bench in the hall.",
    brief: "Someone at this Christmas party has had enough. Find them.", spot: [52, 49, 5],
    found: "Found. One sock. They’d like you to pretend you didn’t.", clue: "A clue, since you asked. Check the cloakroom.", clueAt: [62, 40, 24],
    zones: [[[48, 23, 30, 22], "It’s a pile of coats. Mostly."], [[88, 40, 12, 22], "That’s the fire. It’s the opposite of hiding."], [[9, 60, 30, 22], "She’s having a lovely time. Not who we’re after."]],
    wrong: ["No. They’re enjoying themselves.", "Also enjoying themselves.", "Enjoying themselves.", "It’s a party. Most of them want to be here.", "That one’s fine.", "Colder.", "No.", "They can hear you tapping, you know."] },
  { img: "wedding", lv: 2, alt: "A painting of a wedding reception in a marquee, with a cake on a table with a long cloth.",
    brief: "Someone at this wedding would rather not be. Find them.", spot: [75.5, 70.9, 5],
    found: "Found. They’ve been under there since the speeches.", clue: "A clue, since you asked. Lower than you’re looking.", clueAt: [72, 66, 24],
    zones: [[[70, 35, 16, 13], "That’s the cake. Everyone found the cake."], [[54, 49, 45, 18], "That’s a tablecloth. Have a think about tablecloths."], [[35, 5, 65, 12], "Bunting. Nobody has ever hidden in bunting."]],
    wrong: ["No. That’s a guest.", "Also a guest.", "Guest.", "There are ninety of them. Narrow it down.", "That one came for the free bar.", "No.", "Colder.", "Wrong, but they do look happy."] },
  { img: "salon", lv: 3, alt: "A painting of a candlelit party in a grand old room, with a heavy red curtain on the right.",
    brief: "Someone was told there’d be “just a few people”. Find them.", spot: [90.3, 88.9, 5.5],
    found: "Found. Nice shoes. They’re not coming out.", clue: "A clue, since you asked. Not everyone is in the room, exactly.", clueAt: [82, 82, 24],
    zones: [[[84, 0, 16, 84], "It’s a curtain. A long one. Goes all the way to the floor."], [[44, 0, 22, 17], "That’s the chandelier. Nobody’s up there. We checked."], [[23, 0, 22, 18], "That’s a painting in a painting. Eyes down."], [[3, 74, 22, 10], "Those are grapes."]],
    wrong: ["No. That one’s mid-anecdote.", "Also not hiding. Loudly not hiding.", "No.", "People who hide don’t bring a lute.", "Colder.", "Still no.", "They’re all having a marvellous time. That’s the problem.", "No."] },
  { img: "garden", lv: 4, alt: "A painting of a sunny garden party beside a glasshouse, with a clipped bush in a terracotta pot.",
    brief: "Someone said they’d “pop along for an hour”. Find them.", spot: [29.3, 40.8, 3.5],
    found: "Found. Four fingers. That’s all you’re getting.", clue: "A clue, since you asked. Somebody’s very attached to that pot.", clueAt: [30, 42, 22],
    zones: [[[19, 57.5, 8, 6], "That’s a bun. Buns aren’t hiding. Buns are just low."], [[15, 29, 17, 9], "It’s a bush. A suspiciously well-kept one."], [[50, 0, 50, 28], "That’s a glasshouse. You’d be seen from every angle."]],
    wrong: ["No. That’s a hat with a person under it.", "Another hat.", "Hat.", "It’s a garden party. Most of it is going to be hats.", "That’s a flower.", "Colder.", "No.", "Also a hat."] },
  { img: "library", lv: 5, alt: "A painting of a drinks reception in an old library, with a tall wooden cupboard among the bookshelves.",
    brief: "Someone came here for the quiet and got a drinks reception. Find them.", spot: [69.7, 26.7, 3.2],
    found: "Found. They saw you first.", clue: "A clue, since you asked. Try the furniture.", clueAt: [68, 30, 22],
    zones: [[[54, 13, 32, 38], "A cupboard. Shut. Mostly."], [[38, 15, 6, 7], "That’s a bust. He’s been ignoring people since 1840."], [[87, 17, 13, 25], "Books. The original way to avoid people."], [[6, 0, 24, 26], "That’s outside. Tempting, but no."]],
    wrong: ["No. Nobody’s reading, either.", "No.", "That one’s talking. In a library.", "Also talking.", "Colder.", "Somebody here remembers what libraries are for.", "No.", "Look for someone looking at you."] },
  { img: "feast", lv: 2, alt: "A painting of a feast in the courtyard of a grand Italian house, with an olive tree in a huge terracotta pot.",
    brief: "Someone was promised a quiet lunch. Find them.", spot: [22.6, 35.8, 4.5],
    found: "Found. One ear. They heard everything.", clue: "A clue, since you asked. Somebody’s gone green.", clueAt: [24, 32, 22],
    zones: [[[2, 8, 44, 24], "It’s an olive tree. Leafy. Very leafy."], [[10, 38, 24, 16], "That’s the pot. Look up a bit."], [[50, 79, 26, 7], "That’s the chicken."], [[84, 0, 10, 8], "That’s a bell tower. Too many stairs."]],
    wrong: ["No. That one’s mid-laugh.", "Also laughing.", "No. Loud, though.", "It’s a feast. They all came on purpose.", "Colder.", "No.", "That one’s on their third glass.", "Not them either."] },
  { img: "station", lv: 2, alt: "A painting of a crowded railway waiting room on a winter evening, with a large wicker hamper among the luggage.",
    brief: "Someone’s train is delayed and the waiting room has turned into a party. Find them.", spot: [68.2, 39, 3.5],
    found: "Found. Four fingers and a lid. They’re travelling as luggage.", clue: "A clue, since you asked. Check the luggage.", clueAt: [62, 42, 22],
    zones: [[[40, 35, 31, 16], "A hamper. Big one. Roomy."], [[0, 33, 18, 30], "That’s the stove. Warm, but no."], [[75, 13, 25, 10], "That’s the train. If only."], [[5, 87, 33, 13], "That trunk’s too small. They checked."]],
    wrong: ["No. That one’s making friends.", "Also making friends.", "Making friends.", "Strangers in a waiting room, talking. Imagine.", "Colder.", "No.", "That one’s offering round a flask.", "Not them either."] },
  { img: "fete", lv: 3, alt: "A painting of a village fête on the lawn of an old stone house, with a striped deckchair propped upright by a stall.",
    brief: "Someone was volunteered to help at the fête. Find them.", spot: [84.2, 31.8, 3.5], also: [[81.4, 37.8, 4]],
    found: "Found. They’ve been holding that deckchair up for an hour.", clue: "A clue, since you asked. Deckchairs are for sitting in. Usually.", clueAt: [82, 38, 22],
    zones: [[[72, 31, 19, 26], "It’s a deckchair. Odd way to store one."], [[85, 6, 10, 10], "That’s the church. The vicar would find you in minutes."], [[93, 34, 7, 12], "Cakes. A reasonable guess, but no."], [[16, 62, 26, 10], "That’s a teapot."]],
    wrong: ["No. They’re mingling.", "Also mingling.", "Mingling.", "It’s a fête. Mingling is most of it.", "Colder.", "No.", "That one’s judging the sponge cakes.", "Not them either."] },
  { img: "festival", lv: 3, alt: "A Japanese woodblock print of a crowded evening festival with lanterns and cherry blossom, and a tall rolled-up mat standing by a stall.",
    brief: "Someone came for the dumplings and stayed for nobody. Find them.", spot: [34.5, 57.7, 4],
    found: "Found. Sandals. That mat has never been so still.", clue: "A clue, since you asked. Not everything rolled up is just a mat.", clueAt: [35, 52, 22],
    zones: [[[29, 38, 10, 17.5], "It’s a rolled-up mat. Standing very upright, for a mat."], [[80, 2, 10, 7], "That’s the moon. Too far, even for them."], [[12, 84, 24, 8], "Those are fish. They’re not hiding. They’ve stopped."], [[76, 39, 24, 14], "A screen. Good thinking. Wrong thing to hide behind."]],
    wrong: ["No. That one’s laughing.", "Also laughing.", "Laughing.", "It’s a festival. Most of them are going to be laughing.", "Colder.", "No.", "Still no.", "Not them either."] },
  { img: "cafe", lv: 4, alt: "A painting in dots of a busy riverside café terrace, with open parasols and one closed parasol by the wall.",
    brief: "Someone agreed to “a quick coffee”. Find them.", spot: [32.9, 47.3, 3.5],
    found: "Found. One shoe. That parasol is taken.", clue: "A clue, since you asked. One of the parasols isn’t open.", clueAt: [33, 38, 22],
    zones: [[[27, 19, 9, 27], "A parasol. Closed. On a day like this."], [[88, 20, 7, 6], "That’s a boat. Good plan, wrong person."], [[37, 16, 48, 9], "Open parasols hide nobody. Think it through."], [[0, 0, 22, 13], "That’s the awning."]],
    wrong: ["No. They’re having a lovely chat.", "Also chatting.", "Chatting.", "It’s a café. Chatting is the whole idea.", "Colder.", "No.", "That one’s ordered a second coffee. Staying.", "Not them either."] },  // ten more (Barry, 26 Nov): a different art style each
  { img: "rococo", lv: 1, alt: "A rococo painting of a pink and gold garden party at a palace, with dancers, a fountain and a tall clipped hedge.",
    brief: "Someone was told it’s a garden party. Nobody mentioned the dancing. Find them.", spot: [86.7, 29.6, 4],
    found: "Found. A face in the hedge. The gardener is going to be furious.", clue: "A clue, since you asked. That hedge is unusually alert.", clueAt: [84, 30, 22],
    zones: [[[4, 20, 26, 15], "A fountain. Cherubs. No introverts."], [[5, 38, 18, 13], "A lute. People who hide don’t bring a lute."], [[66, 0, 34, 18], "The palace. Far too many windows."], [[42, 77, 40, 12], "Tea and grapes. Not a hiding place."]],
    wrong: ["No. That one’s mid-curtsey.", "Also curtseying.", "No.", "It’s a garden party. They all wore pink on purpose.", "Colder.", "No.", "That one’s been laughing for an hour.", "Not them either."] },
  { img: "cubist", lv: 1, alt: "A cubist painting of a crowded Paris café terrace, with a guitarist, wine and coffee.",
    brief: "Someone just wanted a coffee on their own. In Paris. Find them.", spot: [32.7, 30.9, 4],
    found: "Found. One eye over the paper. They’ve read that page eleven times.", clue: "A clue, since you asked. Nobody reads a newspaper that hard.", clueAt: [33, 34, 22],
    zones: [[[38, 0, 18, 16], "A guitarist. The exact opposite."], [[72, 0, 28, 15], "That’s a church on a hill. Too far."], [[60, 28, 22, 12], "Wine. Tempting, but no."], [[0, 0, 30, 14], "The awning. Stripy. Empty."]],
    wrong: ["No. That one’s laughing.", "Also laughing.", "Laughing.", "It’s a café in Paris. Everyone’s being very French about it.", "Colder.", "No.", "That one’s been here since breakfast. Talking.", "Not them either."] },
  { img: "tavern", lv: 1, alt: "A painting of a crowded old tavern with a fiddler, a card game, a sleeping dog and a big barrel in the middle of the room.",
    brief: "Someone popped in for one quiet drink. Find them.", spot: [58.8, 35.7, 4],
    found: "Found. Two eyes and a thumb. The barrel is theirs now.", clue: "A clue, since you asked. Not every barrel is full of ale.", clueAt: [58, 36, 22],
    zones: [[[0, 4, 22, 15], "A fiddler. The loudest person here."], [[45, 13, 20, 14], "The fire. Warm. Far too sociable."], [[80, 72, 20, 13], "The dog. Asleep. Living the dream."], [[69, 23, 13, 10], "That barrel’s on tap. Different barrel."]],
    wrong: ["No. That one’s mid-song.", "Also singing.", "No. Loud, though.", "It’s a tavern. They all came for the noise.", "Colder.", "No.", "That one’s winning at cards. Staying.", "Not them either."] },
  { img: "rome", lv: 1, alt: "A Roman wall painting of a feast on couches in a courtyard, with musicians, a fig tree and a huge clay pot.",
    brief: "Someone was promised a quiet supper. Then the emperor’s cousin heard. Find them.", spot: [82, 40.9, 4],
    found: "Found. Two eyes over the rim. That pot is spoken for.", clue: "A clue, since you asked. One of the pots has a lid. And eyes.", clueAt: [80, 44, 22],
    zones: [[[0, 22, 12, 15], "A lyre. Music. People."], [[26, 25, 14, 10], "A fountain. Splashy. Very public."], [[60, 0, 40, 18], "A fig tree. Leafy, but you’d fall out."], [[59, 49, 12, 10], "Too small. They tried."]],
    wrong: ["No. That one’s lying down to eat. Committed.", "Also reclining.", "No.", "It’s a Roman feast. They’ll be here for days.", "Colder.", "No.", "That one’s on the grapes.", "Not them either."] },
  { img: "banquet", lv: 2, alt: "A painting in the style of an illuminated manuscript of a medieval banquet in a great hall, with minstrels, a long embroidered tablecloth and a dog.",
    brief: "Someone was summoned to the banquet. By the king. Find them.", spot: [20.3, 61.4, 4],
    found: "Found. The dog found them first, to be fair.", clue: "A clue, since you asked. Follow the dog.", clueAt: [26, 62, 22],
    zones: [[[38, 19, 36, 10], "The minstrels. Paid to be noticed."], [[6, 15, 15, 17], "A tapestry of a deer. Also hiding, in a way."], [[28, 58, 17, 8], "That’s the dog. Good boy. Warm, though."], [[5, 46, 55, 15], "It’s a tablecloth. A long one. Goes all the way to the floor."]],
    wrong: ["No. That one’s mid-toast.", "Also toasting.", "No. Loud, though.", "It’s a banquet. They all came for the pie.", "Colder.", "No.", "That one’s on their fourth goblet.", "Not them either."] },
  { img: "liner", lv: 3, alt: "An art deco painting of a glamorous ball on an ocean liner, with a jazz band, a sweeping staircase and a gold-and-navy folding screen.",
    brief: "Someone booked a quiet crossing. Then came the ball. Find them.", spot: [23.9, 36.1, 3.5], also: [[24.4, 41, 3]],
    found: "Found. Half a face behind the screen. They’re not coming out till New York.", clue: "A clue, since you asked. Screens fold. Gaps happen.", clueAt: [24, 39, 22],
    zones: [[[75, 18, 25, 13], "The band. Paid to be seen."], [[37, 16, 34, 9], "Portholes. Tempting. You wouldn’t fit."], [[30, 0, 50, 12], "The chandelier. Nobody’s up there."], [[7, 23, 29, 31], "A folding screen. Look closer."]],
    wrong: ["No. That one’s doing the Charleston.", "Also dancing.", "No.", "Everyone on this ship came to be looked at.", "Colder.", "No.", "That one’s on their third cocktail.", "Not them either."] },
  { img: "platform", lv: 3, alt: "A painting of a busy Victorian railway platform with families greeting each other, a steam train and a luggage trolley piled with cases and a tartan blanket.",
    brief: "Someone’s whole family has come to meet them off the train. All of them. Find them.", spot: [33.2, 47.2, 4],
    found: "Found. Under the blanket, travelling as luggage.", clue: "A clue, since you asked. Check the luggage trolley.", clueAt: [30, 46, 22],
    zones: [[[24, 10, 14, 11], "The station clock. Everyone’s late."], [[70, 15, 30, 33], "The train. They’ve just got off it. Shame."], [[70, 84, 28, 16], "The dog. Delighted to see everyone. Suspicious."], [[52, 28, 18, 28], "They’re hugging. Wrong person entirely."]],
    wrong: ["No. That one’s waving.", "Also waving.", "No.", "It’s a reunion. They’re all going to hug someone.", "Colder.", "No.", "That one’s brought flowers.", "Not them either."] },
  { img: "egypt", lv: 4, alt: "An Egyptian-style wall painting of a banquet in three rows, with lotus columns, musicians and dancers.",
    brief: "Someone was invited to the pharaoh’s party. Attendance was not optional. Find them.", spot: [38.6, 43.6, 3.5], also: [[37.8, 51.7, 3]],
    found: "Found. One eye and four fingers. They’ve been there since the last dynasty.", clue: "A clue, since you asked. Columns are thicker than they look.", clueAt: [38, 47, 22],
    zones: [[[33, 63, 32, 14], "Dancers. The opposite of hiding."], [[0, 66, 13, 18], "A harp. Nobody hides behind a harp. Too many gaps."], [[30, 92, 40, 7], "Ducks. Unbothered."], [[89, 36, 11, 26], "Another column. Good thinking. Wrong column."]],
    wrong: ["No. That one’s having a lovely time.", "Also having a lovely time.", "No.", "It’s a feast. Everyone’s facing sideways and loving it.", "Colder.", "No.", "That one’s on the figs.", "Not them either."] },
  { img: "persia", lv: 4, alt: "A painting in the style of a Persian miniature of a terraced garden party, with a patterned carpet hung over a balcony, musicians and a fountain.",
    brief: "Someone was told it’s a small garden party. It has three floors. Find them.", spot: [84.7, 34, 3.5], also: [[83.2, 36.7, 3]],
    found: "Found. One eye. They’re holding that carpet very still.", clue: "A clue, since you asked. Somebody’s hung a carpet out. Or hidden behind it.", clueAt: [80, 30, 22],
    zones: [[[25, 80, 36, 12], "A fountain. Wet, loud and very public."], [[13, 84, 10, 12], "A peacock. Showing off. Not our type."], [[38, 51, 32, 14], "The band. They want an audience."], [[56, 19, 25, 19], "It’s a carpet. A very nice one. Look round the edges."]],
    wrong: ["No. That one’s mid-poem.", "Also reciting.", "No.", "It’s a garden party. They’re all thrilled to be here.", "Colder.", "No.", "That one’s had six pomegranates.", "Not them either."] },
  { img: "masque", lv: 5, alt: "A baroque painting of a masked ball in a marble palace, with dancers, a harpsichord and a heavy red velvet curtain.",
    brief: "Someone came to the masked ball thinking a mask would be enough. Find them.", spot: [89.4, 28.5, 3], also: [[89.2, 32.4, 3]],
    found: "Found. Four fingers and one eye. The curtain is doing all the work.", clue: "A clue, since you asked. Some people want a mask. Some want a curtain.", clueAt: [88, 31, 22],
    zones: [[[0, 0, 22, 22], "A statue. Ignoring everyone since 1650."], [[30, 27, 17, 8], "A harpsichord. Far too loud to hide near."], [[30, 5, 34, 20], "The balcony. Everyone up there wants to be seen."], [[66, 0, 34, 14], "Curtain. Keep looking. Lower."]],
    wrong: ["No. That one’s laughing behind a mask.", "Also laughing.", "No.", "It’s a masked ball. The masks aren’t helping anyone hide.", "Colder.", "No.", "That one’s on their fifth dance.", "Not them either."] },  // six more (Barry, 26 Nov); the tapestry is landscape (wide: true gets a 3:2 frame)
  { img: "treehouse", lv: 1, alt: "A folk-art painting of a snowy village on market day, with a brass band, a sleigh, a snowman and a treehouse in a big old tree.",
    brief: "Someone’s village is having a winter parade. Find them.", spot: [18.3, 9.6, 6],
    found: "Found. Up the tree, ladder coming up. Nobody’s getting in.", clue: "A clue, since you asked. Look up. Further.", clueAt: [16, 12, 24],
    zones: [[[40, 50, 30, 15], "The brass band. The loudest people in the county."], [[63, 70, 27, 10], "The snowman. Cold, quiet, stays put. Close, but no."], [[78, 55, 22, 10], "A sleigh. Someone’s being taken somewhere. Against their will."], [[75, 5, 22, 13], "The church. Too many people sing in there."]],
    wrong: ["No. That one’s waving at the band.", "Also waving.", "No.", "It’s a parade. They all came out on purpose.", "Colder.", "No.", "That one’s on their second mince pie.", "Not them either."] },
  { img: "beach", lv: 1, alt: "An impressionist painting of a crowded Edwardian beach, with bathing huts, striped deckchairs, swimmers and a small rock out in the sea.",
    brief: "Someone was dragged to the seaside on a bank holiday. Find them.", spot: [84, 18.9, 5],
    found: "Found. On their own rock. With a book. The tide can do what it likes.", clue: "A clue, since you asked. Further out than you’d think.", clueAt: [80, 20, 24],
    zones: [[[0, 25, 18, 12], "A bathing hut. Good thinking. Somebody’s changing in it."], [[70, 63, 25, 14], "A sandcastle. Big enough to hide in? Almost."], [[70, 35, 30, 12], "Beach ball. The opposite of what we’re after."], [[20, 33, 30, 25], "Deckchairs. Too close to everybody else."]],
    wrong: ["No. That one’s paddling.", "Also paddling.", "No.", "It’s a bank holiday. The whole town came.", "Colder.", "No.", "That one’s been talking about the weather for an hour.", "Not them either."] },
  { img: "auction", lv: 2, alt: "A painting of a crowded Victorian auction room full of antiques, with an auctioneer at his rostrum, vases and a tall grandfather clock.",
    brief: "Someone came to the auction for one small lamp. Find them.", spot: [79.6, 46.2, 5], also: [[79.6, 52.1, 4]],
    found: "Found. In the clock. Going “shh”. Lot 47, one careful owner.", clue: "A clue, since you asked. Time to look at the furniture.", clueAt: [78, 48, 22],
    zones: [[[42, 3, 40, 18], "The auctioneer. Paid to be noticed."], [[0, 70, 55, 25], "Two men carrying a table. They’d notice."], [[32, 54, 22, 14], "A vase. Pretty. Too narrow."], [[70, 12, 20, 6], "That’s a painting. The only quiet thing here."]],
    wrong: ["No. That one’s bidding.", "Also bidding.", "No.", "It’s an auction. Everybody’s waving their arms.", "Colder.", "No.", "That one’s examining a teapot. Very closely.", "Not them either."] },
  { img: "store", lv: 3, alt: "An art nouveau painting of a grand department store with a glass dome, a sweeping staircase, hat stands and glove counters.",
    brief: "Someone only came in for one pair of gloves. Find them.", spot: [85.9, 61.8, 4.5],
    found: "Found. Crouched by the hats, going “shh”. Their shopping can wait.", clue: "A clue, since you asked. Try millinery.", clueAt: [84, 60, 22],
    zones: [[[15, 30, 22, 30], "The staircase. Far too public."], [[55, 82, 35, 14], "The glove counter. That’s why they came. Not where they are."], [[0, 66, 20, 15], "Shoes. Someone’s trying on boots. Badly."], [[30, 0, 50, 12], "The dome. Lovely. Empty."]],
    wrong: ["No. That one’s shopping.", "Also shopping.", "No.", "It’s a department store. Everyone wants help.", "Colder.", "No.", "That one’s asked to see it in another colour.", "Not them either."] },
  { img: "rain", lv: 4, alt: "A Japanese woodblock print of a busy street in the rain, with umbrellas, market stalls, a bridge and a bookshop doorway.",
    brief: "It’s raining and the whole town is out anyway. Find the one who isn’t.", spot: [18.1, 26.7, 5],
    found: "Found. In the bookshop doorway. Reading. Not in a hurry to go anywhere.", clue: "A clue, since you asked. Somewhere dry. With books.", clueAt: [18, 28, 22],
    zones: [[[0, 52, 22, 20], "A fish stall. Nobody hides behind fish."], [[40, 85, 30, 10], "The bridge. Very exposed."], [[85, 85, 15, 15], "A boat. Good plan. Empty."], [[58, 10, 40, 22], "A crowded shop. The opposite."]],
    wrong: ["No. That one’s running.", "Also running.", "No.", "It’s raining. They’re all in a hurry.", "Colder.", "No.", "That one’s sharing an umbrella. Brave.", "Not them either."] },
  { img: "tapestry", lv: 4, wide: true, alt: "A medieval embroidered tapestry of an army on the march, with knights on horseback, archers and soldiers pushing a cart under a striped cloth.",
    brief: "Someone was told to report for battle. Find them.", spot: [29.8, 72.8, 3],
    found: "Found. Under the cart cloth, travelling as supplies. History will not record them.", clue: "A clue, since you asked. Check the baggage.", clueAt: [26, 68, 20],
    zones: [[[18, 15, 25, 30], "The man in charge, pointing. Never hide near someone pointing."], [[45, 25, 25, 25], "Archers. Busy."], [[0, 80, 100, 20], "The border. Someone’s ploughing. Wrong job entirely."], [[83, 18, 10, 12], "The castle. Too far to run."]],
    wrong: ["No. That one’s charging.", "Also charging.", "No.", "It’s a battle. They all signed up.", "Colder.", "No.", "That one’s on a horse. Very visible.", "Not them either."] },
];
function spotPage() {
  const data = SPOT.map((x) => ({ src: `/s/spot-${x.img}.jpg?v=1`, alt: x.alt, brief: x.brief, lv: x.lv, wide: !!x.wide, spot: x.spot, also: x.also || [], found: x.found, clue: x.clue, clueAt: x.clueAt, zones: x.zones, wrong: x.wrong }));
  return page("Spot the Introvert", `<h1 style="position:absolute;left:-9999px">Spot the Introvert</h1><div class="sp" id="sp">
<p class="tp"><span id="sc"></span><span class="tm" id="st">0:00.0</span><a href="${HUB.path}">Back to the room</a></p><p class="br" id="sb"></p>
<div class="fw"><div class="fr" id="sf"><img id="si" alt="" draggable="false"></div></div>
<p class="ms" id="sm" role="status" aria-live="polite"></p>
<p class="bt"><button class="btn ghost" id="sp0" type="button" aria-label="Previous painting">← Back</button><span class="mid"><button class="btn ghost" id="sq" type="button" hidden>Clue</button><button class="btn" id="sa" type="button" hidden>Go again</button><button class="btn ghost" id="ssh" type="button" hidden>Share</button></span><button class="btn ghost" id="sn" type="button" aria-label="Next painting">Next →</button></p></div>`, { nav: "hub", body: "spot", desc: "Spot the Introvert: someone in this painting would rather not be found. Find them.", script: `
(function(){var ALL=${JSON.stringify(data).replace(/</g, "\\u003c")},S=[],T=[],every=/[?&]all=1/.test(location.search),$=function(i){return document.getElementById(i)},fr=$('sf'),im=$('si'),i=0,t0=0,run=false,cl,lastTot=0;
${SHARE_JS}

var hd=document.querySelector('header');$('sp').style.setProperty('--hh',(hd?hd.offsetHeight:63)+'px');
function fmt(ms){var s=ms/1000,m=Math.floor(s/60);s-=m*60;return m+':'+(s<10?'0':'')+s.toFixed(1)}
function clear(){[].forEach.call(fr.querySelectorAll('.ring,.clue,.miss'),function(x){x.remove()})}
function put(c,x,y,d){var e=document.createElement('div');e.className=c;e.style.left=x+'%';e.style.top=y+'%';if(d){e.style.width=d+'%';e.style.aspectRatio='1'}fr.appendChild(e);return e}
// a game is five paintings: those not in the last game first, in a random order, then sorted easiest to hardest
function deal(){var last=[];try{last=JSON.parse(localStorage.getItem('ih_spot_last')||'[]')}catch(_){}
 var ix=ALL.map(function(_,k){return k}),mix=function(a){return a.map(function(v){return[Math.random(),v]}).sort(function(a,b){return a[0]-b[0]}).map(function(v){return v[1]})};
 var pick=every?ix:mix(ix.filter(function(k){return last.indexOf(k)<0})).concat(mix(ix.filter(function(k){return last.indexOf(k)>=0}))).slice(0,5);
 if(!every){try{localStorage.setItem('ih_spot_last',JSON.stringify(pick))}catch(_){}}
 S=pick.sort(function(a,b){return ALL[a].lv-ALL[b].lv||a-b}).map(function(k){return ALL[k]});
 // what has happened on each painting so far: time spent looking, found or not, wrong taps, lines used, clue shown
 T=S.map(function(){return{t:0,done:false,n:0,used:{},clue:false,say:''}})}
function total(){return T.reduce(function(a,x){return a+x.t},0)+(run?Date.now()-t0:0)}
function left(){return T.filter(function(x){return !x.done}).length}
// Back and Next move between the paintings at any time (Barry, 21 Nov). A painting's clock only runs while it is on
// screen and its hider is still hiding, and only from when its picture has arrived.
function stop(){if(run){T[i].t+=Date.now()-t0;run=false}clearTimeout(cl)}
function go(){if(T[i].done||run)return;t0=Date.now();run=true;clearTimeout(cl);if(!T[i].clue)cl=setTimeout(function(){if(run)$('sq').hidden=false},Math.max(0,20000-T[i].t))}
function show(k){stop();i=k;var s=S[i],t=T[i];clear();fr.classList.toggle('wide',!!s.wide);$('sb').textContent=s.brief;$('sc').textContent=(i+1)+' of '+S.length;$('sp0').disabled=i===0;$('sn').disabled=i===S.length-1;
 $('sn').className='btn'+(t.done&&left()&&i<S.length-1?'':' ghost');$('sq').hidden=true;$('sa').hidden=$('ssh').hidden=left()>0;
 if(t.done)put('ring',s.spot[0],s.spot[1],Math.max(s.spot[2]*2.6,14));else if(t.clue)put('clue',s.clueAt[0],s.clueAt[1],s.clueAt[2]*2);
 $('sm').textContent=t.say||(t.done?s.found:'Tap where they’re hiding.');
 im.alt=s.alt;im.onload=im.onerror=go;if(im.getAttribute('src')!==s.src)im.src=s.src;if(im.complete&&im.naturalWidth)go();if(S[i+1]){new Image().src=S[i+1].src}}
fr.addEventListener('click',function(e){if(!run)return;var r=fr.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*100,y=(e.clientY-r.top)/r.height*100,s=S[i],t=T[i];
 var hit=[s.spot].concat(s.also).some(function(q){var dx=(x-q[0])*r.width/100,dy=(y-q[1])*r.height/100,rad=Math.max(q[2]*r.width/100,24);return dx*dx+dy*dy<=rad*rad});
 if(hit){stop();t.done=true;var n=left();
  if(n)t.say=s.found+(i===S.length-1?' '+n+' still hiding. Go back for them.':'');
  else{var key=every?'ih_spot_bestall':'ih_spot_best5',best=0,tot=total();try{best=+localStorage.getItem(key)||0}catch(_){}
   var rec=!best||tot<best;if(rec){try{localStorage.setItem(key,tot)}catch(_){}}
   t.say=s.found+(every?' All of them in ':' All five in ')+fmt(tot)+(rec?(best?'. A new best.':'. That’s your time to beat.'):'. Your best is '+fmt(best)+'.');lastTot=tot}
  show(i)}
 else{var w=s.wrong,m=put('miss',x,y),line=null;m.textContent='×';setTimeout(function(){m.remove()},1000);
  s.zones.some(function(z,k){var q=z[0];if(!t.used[k]&&x>=q[0]&&x<=q[0]+q[2]&&y>=q[1]&&y<=q[1]+q[3]){t.used[k]=1;line=z[1];return true}});
  if(!line){line=t.n<w.length?w[t.n]:w[w.length-4+(t.n-w.length)%4];t.n++}t.say=line;$('sm').textContent=line}});
$('sq').addEventListener('click',function(){var c=S[i].clueAt;T[i].clue=true;T[i].say=S[i].clue;put('clue',c[0],c[1],c[2]*2);$('sm').textContent=S[i].clue;$('sq').hidden=true});
$('sp0').addEventListener('click',function(){if(i>0)show(i-1)});$('sn').addEventListener('click',function(){if(i<S.length-1)show(i+1)});
document.addEventListener('keydown',function(e){if(e.key==='ArrowLeft'&&i>0)show(i-1);if(e.key==='ArrowRight'&&i<S.length-1)show(i+1)});
$('sa').addEventListener('click',function(){stop();deal();show(0)});
$('ssh').addEventListener('click',function(){ihShare('I found all five hidden introverts in '+fmt(lastTot)+'. They’d rather I hadn’t. Can you find them?',location.origin+location.pathname,this,1)});
setInterval(function(){$('st').textContent=fmt(total())},100);deal();show(0)})();` });
}

// The room (Barry, 21 Nov): one picture of the cosiest room imaginable fills the screen, and the things in it are the
// way to everything in the Escape Room. Two pictures of the same room (shop/room/): a wide one and a tall one, picked
// by the shape of the screen. Places are in percent of the picture: r = the areas to tap, d = where the glowing dot
// sits, f = where its label goes (l/r = starts at the dot and runs left/right-anchored, b = below the dot).
// A thing with "soon" isn't built yet and answers with that line instead of going anywhere.
const ROOM = [
  { name: "Hoodini: The OK Escape", href: HUB.path + "/hoodini",
    wide: { r: [[2.5, 67, 13.5, 14], [0.8, 16, 13, 35.5]], d: [9.6, 73.6], f: "l" }, tall: { r: [[2, 49.5, 25.5, 36.5]], d: [22.5, 76.6], f: "l" } },
  { name: "Paper escape rooms", href: HUB.path + "/paper",   // the bookcase: a shelf of escape rooms to choose from (Barry, 2 Dec)
    wide: { r: [[19, 44.3, 16, 31.5]], d: [27, 58] }, tall: { r: [[36.5, 36.3, 22, 13]], d: [55, 42.5], f: "r" } },
  { name: "Spot the Introvert", href: HUB.path + "/spot",
    wide: { r: [[20.5, 19, 12.2, 21]], d: [26.6, 29] }, tall: { r: [[37.3, 12.6, 20, 9.5]], d: [47.3, 15.6], f: "rb" } },
  { name: "Look Busy", href: HUB.path + "/look-busy",
    wide: { r: [[41, 46.5, 7.6, 11.5]], d: [44.8, 52.5] }, tall: { r: [[34, 49.6, 13.8, 6.8]], d: [41, 53.2] } },
  { name: "Excuse Generator", href: HUB.path + "/excuses",
    wide: { r: [[49.3, 53.5, 6.4, 9.5]], d: [52.4, 58.1], f: "b" }, tall: { r: [[50.5, 52.6, 10.5, 6]], d: [55.9, 55.6], f: "b" } },
  { name: "Minimal contact", href: HUB.path + "/newsletter",
    wide: { r: [[66.5, 16.5, 7.2, 26.5]], d: [70.1, 22] }, tall: { r: [[41, 23, 13.5, 11.8]], d: [47.7, 28.5], f: "r" } },
  { name: "The shop", href: "/uk/shop",
    wide: { r: [[74.4, 21, 9.6, 35.5]], d: [79, 44], f: "b" }, tall: { r: [[85, 24.5, 13, 16.5]], d: [91.5, 32], f: "rb" } },
  { name: "Vote on the next gag", href: HUB.path + "/vote",
    wide: { r: [[84.3, 23, 6.2, 13]], d: [87, 30.5], f: "r" }, tall: { r: [[86, 15.5, 10.5, 8]], d: [90.8, 19.2], f: "r" } },
  { name: "The way out", href: "/uk",
    wide: { r: [[91.2, 4, 8.8, 85]], d: [92.9, 53.5], f: "rb" }, tall: { r: [[63, 19, 23, 26.5]], d: [72, 27] } },
];
function roomView(v) {
  const spots = ROOM.map((t, i) => t[v].r.map(([x, y, w, h], k) => {
    const at = `style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"`, d = t[v].d;
    const inner = k ? "" : `<i class="dot ${(t[v].f || "").split("").join(" ")}" style="left:${(((d[0] - x) / w) * 100).toFixed(1)}%;top:${(((d[1] - y) / h) * 100).toFixed(1)}%;--d:${(i * 0.9).toFixed(1)}s"><span class="lb">${esc(t.name)}${t.soon ? "<small>Soon</small>" : ""}</span></i>`;
    const more = k ? ' tabindex="-1" aria-hidden="true"' : "";
    return t.soon ? `<button type="button" class="hs" ${at} data-soon="${esc(t.soon)}"${k ? more : ` aria-label="${esc(t.name)} (coming soon)"`}>${inner}</button>` : `<a class="hs" ${at} href="${t.href}"${k ? more : ` aria-label="${esc(t.name)}"`}>${inner}</a>`;
  }).join("")).join("");
  return `<div class="rv ${v}" data-src="/s/room-${v}.jpg?v=1" data-hood-room="${v === "wide" ? "right:62.6%;top:53%;width:3.6%" : "left:14.6%;top:36.5%;width:6.5%"}" data-hood-dir="${v === "wide" ? "l" : "r"}"><img alt="A small, warm room at dusk with rain on the window: an armchair with a blanket, a lamp, a bookshelf, a television and games console, a tablet, a phone, a noticeboard, a hoodie on a hook, a jar on a shelf, and a door with a Do Not Enter hanger." draggable="false">${spots}</div>`;
}
function hubPage() {
  return page(HUB.name, `<h1 style="position:absolute;left:-9999px">${esc(HUB.name)}</h1><div class="rm" id="rm"><div class="bk"></div>${roomView("wide")}${roomView("tall")}
<button type="button" class="rtour" id="rtour" aria-pressed="false">Show me round</button><div class="rmsg" id="rmsg" role="status" aria-live="polite"></div></div>`, { nav: "hub", body: "room", desc: HUB.name + ": " + HUB.line + " A room to get away from people.", script: `
(function(){var rm=document.getElementById('rm'),msg=document.getElementById('rmsg'),tour=document.getElementById('rtour'),cur=null,mt,calm=false;
try{calm=matchMedia('(prefers-reduced-motion:reduce)').matches}catch(e){}
// Fit the picture: fill the screen where that only trims empty wall, ceiling and rug; never trim anything you can tap.
var FIT={wide:{ar:2508/1412,cx:.02,cy:.2,by:.22},tall:{ar:1412/2508,cx:.09,cy:.12,by:.4}};
function lay(){var hd=document.querySelector('header');rm.style.setProperty('--hh',(hd?hd.offsetHeight:63)+'px');
 var W=rm.clientWidth,H=rm.clientHeight,v=W/H<1?'tall':'wide',f=FIT[v],el=rm.querySelector('.rv.'+v);
 if(cur!==el){[].forEach.call(rm.querySelectorAll('.rv'),function(x){x.classList.toggle('on',x===el)});var im=el.querySelector('img');if(!im.getAttribute('src'))im.src=el.dataset.src;rm.querySelector('.bk').style.backgroundImage='url('+el.dataset.src+')';cur=el;lit=-1}
 var w=Math.min(Math.max(W,H*f.ar),W*(1+f.cx)),h=w/f.ar;if(h>H*(1+f.cy)){h=H*(1+f.cy);w=h*f.ar}
 el.style.width=w+'px';el.style.height=h+'px';el.style.left=(W-w)/2+'px';el.style.top=(H-h)*(h>H?f.by:.5)+'px'}
function say(t,ms){msg.textContent=t;msg.classList.add('on');clearTimeout(mt);mt=setTimeout(function(){msg.classList.remove('on')},ms||4500)}
rm.addEventListener('click',function(e){var b=e.target.closest('[data-soon]');if(b)say(b.dataset.soon)});
tour.addEventListener('click',function(){var on=rm.classList.toggle('all');tour.textContent=on?'Hide the labels':'Show me round';tour.setAttribute('aria-pressed',on)});
// The things take turns to glow and show their name, so nobody has to guess what can be tapped.
var lit=-1,busy=false;
rm.addEventListener('pointerover',function(e){if(e.pointerType==='mouse'&&e.target.closest('.hs'))busy=true});rm.addEventListener('pointerout',function(e){if(e.target.closest('.hs'))busy=false});
function turn(){if(!cur||calm||busy||rm.classList.contains('all')||document.hidden)return;var s=cur.querySelectorAll('.hs:not([tabindex])');[].forEach.call(s,function(x){x.classList.remove('lit')});lit=(lit+1)%s.length;s[lit].classList.add('lit')}
addEventListener('resize',lay);lay();setInterval(turn,2600);setTimeout(turn,1800);
setTimeout(function(){say(calm?'You’re in. Nobody knows you’re here. Press “Show me round” to see what’s what.':'You’re in. Nobody knows you’re here. Have a poke about.',5200)},700)})();` });
}

// Genuine Etsy reviews, shown on the page of the garment they were left on (Barry, 22 Nov), by Etsy listing id. Copied
// word for word. No star average across the site until there are enough reviews for it to mean something.
const REVIEWS = {
  "4579908668": [{ rating: 5, text: "Excellent quality comfortable and matches the description" }],   // Excuse The Sigh hoodie, Nov 2026
};
function reviewHtml(g) {
  const r = REVIEWS[String(g.etsyId || "")]; if (!r || !r.length) return "";
  return r.map((x) => `<p class="rev"><span aria-label="${x.rating} out of 5 stars">${"★".repeat(x.rating)}${"☆".repeat(5 - x.rating)}</span> “${esc(x.text)}” <small>Etsy buyer</small></p>`).join("");
}
// Accessories (sizeLabel set): the size row is the model to choose, with no size guide (Barry, 4 Dec)
function productPage(d, type, cat) {
  const out = productPageBase(d, type, cat), lab = (d.garments[type] || {}).sizeLabel;
  return lab ? out.replace(/Choose a size/g, "Choose yours").replace(/<div class="label">Size <a id="sg"[^>]*>\(size guide\)<\/a><\/div>/, `<div class="label">${esc(lab)}</div>`) : out;
}
function productPageBase(d, type, cat) {
  const g0 = d.garments[type], name = d.title + " " + g0.label;
  const others = cat.garmentOrder.filter((t) => d.garments[t] && t !== type);
  const data = { id: d.id, title: d.title, garments: { [type]: g0 }, order: [type] };
  const coll = COLLECTIONS[d.coll] || COLLECTIONS.IH;
  const script = `
var D=${JSON.stringify(data).replace(/</g, "\\u003c")};var st={g:D.order[0],colour:null,size:null,img:0,name:''};
// In Person: the buyer's name. Letters (any alphabet's accents), spaces, hyphens and apostrophes; always capitals.
var P=D.garments[D.order[0]].personal||null;
function cleanName(v){v=String(v||'').toUpperCase().replace(/[’\`]/g,"'").replace(/[^\\p{L} '\\-]/gu,'').replace(/ +/g,' ').replace(/^ +/,'');return P?v.slice(0,P.max):v}
function nameOk(){return !P||/\\p{L}/u.test(st.name.trim())}
function $(i){return document.getElementById(i)}function money(p){return '£'+(p/100).toFixed(2)}
function G(){return D.garments[st.g]}
function colours(){var seen={},out=[];G().variants.forEach(function(v){if(!seen[v.colour]){seen[v.colour]=1;out.push(v)}});return out}
function sizes(){return G().variants.filter(function(v){return v.colour===st.colour})}
function pics(){var g=G(),c=st.colour,m=(g.mockups||[]).filter(function(x){return x.colour===c}),own=g.images.filter(function(i){return i.colour===c}),any=g.images.filter(function(i){return !i.colour});var sg=g.sizeGuide?[{url:g.sizeGuide,thumb:g.sizeGuide,alt:'Size guide'}]:[];var gen=function(i){return /_(AGM|RANGE|BRAND|PROMO)$/.test(String(i.alt||'').toUpperCase())};var v=g.video?[{video:g.video.url,thumb:g.video.poster||((own[0]||{}).thumb)||g.tile,alt:'Video'}]:[];return v.concat((c===g.mainColour?own.concat(m):m.concat(own)).concat(any.filter(function(i){return !gen(i)}),sg,any.filter(gen)))}
function variant(){return G().variants.find(function(v){return v.colour===st.colour&&v.size===st.size})}
function render(){var g=G();
 var cs=colours();if(!cs.some(function(v){return v.colour===st.colour}))st.colour=g.mainColour||cs[0].colour;
 $('colours').innerHTML=cs.map(function(v){return '<button class="swatch'+(v.colour===st.colour?' on':'')+'" title="'+v.colour+'" aria-label="'+v.colour+'" data-c="'+v.colour+'" style="background:'+(v.hex||'#888')+'"></button>'}).join('');
 $('cname').textContent=st.colour;
 var ss=sizes();if(!ss.some(function(v){return v.size===st.size}))st.size=null;
 $('sizes').innerHTML=ss.map(function(v){return '<button class="chip'+(v.size===st.size?' on':'')+'" data-s="'+v.size+'">'+v.size+'</button>'}).join('');
 var v=variant();$('price').textContent=money(v?v.price:g.priceFrom);$('add').disabled=!v||!nameOk();$('add').textContent=!nameOk()?'Type your name':v?'Add to basket':'Choose a size';
 var ps=pics();if(st.img>=ps.length)st.img=0;var cur=ps[st.img]||{},nm=st.name.trim(),lv=P&&nm&&cur.live?cur.live:null;
 // A photo with a "live" spot shows the buyer's own name: the same photo without its gag text, with the text drawn on top.
 var ov=$('live');if(lv){ov.style.cssText='left:'+lv.x+'%;top:'+lv.y+'%;width:'+lv.w+'%;'+(lv.h?'height:'+lv.h+'%;':'')+'font-size:'+lv.s+'cqw;'+(lv.r?'transform:rotate('+lv.r+'deg);':'')+'display:block';ov.textContent=P.text.replace('[NAME]',nm)}else ov.style.display='none';
 var mv=$('mainv');if(cur.video){$('main').hidden=true;mv.hidden=false;if(mv.getAttribute('src')!==cur.video){mv.src=cur.video;mv.poster=cur.thumb||''}mv.play().catch(function(){})}else{mv.hidden=true;mv.pause();$('main').hidden=false}
 $('main').src=(lv?cur.base:cur.url)||'';$('main').alt=D.title+(ps[st.img]&&ps[st.img].colour?' in '+ps[st.img].colour:'');
 $('thumbs').innerHTML=ps.map(function(im,i){return im.video?'<span class="vthumb'+(i===st.img?' on':'')+'"><img src="'+im.thumb+'" class="'+(i===st.img?'on':'')+'" data-i="'+i+'" alt="Video"><b aria-hidden="true">▶</b></span>':'<img src="'+im.thumb+'" class="'+(i===st.img?'on':'')+'" data-i="'+i+'" alt="">'}).join('');
 $('count').textContent=ps.length>1?(st.img+1)+' / '+ps.length:'';$('prev').style.display=$('next').style.display=ps.length>1?'':'none';
 var on=$('thumbs').querySelector('.on');if(on&&$('thumbs').scrollWidth>$('thumbs').clientWidth)$('thumbs').scrollLeft=on.offsetLeft-$('thumbs').offsetLeft-($('thumbs').clientWidth-on.offsetWidth)/2;
 $('sg').style.display=g.sizeGuide?'':'none';$('sg').href=g.sizeGuide||'#';$('features').textContent=g.features||'';if($('etsy'))$('etsy').href=g.etsyUrl;}
document.addEventListener('click',function(e){var t=e.target;
 if(t.dataset.c){if(st.colour!==t.dataset.c)st.img=G().video?1:0;st.colour=t.dataset.c;render()}if(t.dataset.s){st.size=t.dataset.s;render()}if(t.dataset.i){st.img=+t.dataset.i;render()}});
// Left/right arrows, a swipe, or the keyboard's arrow keys step through the photos.
function step(d){var n=pics().length;if(n<2)return;st.img=(st.img+d+n)%n;render()}
$('prev').addEventListener('click',function(){step(-1)});$('next').addEventListener('click',function(){step(1)});
(function(){var el=document.querySelector('.stage'),x0=null,y0=0;
 el.addEventListener('touchstart',function(e){x0=e.touches[0].clientX;y0=e.touches[0].clientY},{passive:true});
 el.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;x0=null;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.5)step(dx<0?1:-1)},{passive:true})})();
document.addEventListener('keydown',function(e){if(/^(INPUT|TEXTAREA)$/.test((e.target||{}).tagName||''))return;if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1)});
if(P){$('pname').addEventListener('input',function(){var had=st.name;st.name=cleanName(this.value);if(this.value!==st.name)this.value=st.name;
 // the first letter typed jumps to a photo that can show the name
 if(!had.trim()&&st.name.trim()){var ps=pics(),i=ps.findIndex(function(x){return x.live});if(i>=0&&!(ps[st.img]||{}).live)st.img=i}render()})}
$('add').addEventListener('click',function(){var v=variant(),g=G();if(!v)return;var b=B.get();
 var nm=P?st.name.trim():'';var ex=b.find(function(i){return i.code===g.code&&i.variant===v.id&&(i.name||'')===nm});if(ex)ex.qty=Math.min(10,ex.qty+1);
 else b.push({code:g.code,variant:v.id,qty:1,title:D.title,garment:g.label,colour:v.colour,size:v.size,price:v.price,name:nm,img:(pics()[0]||{}).thumb||''});
 B.set(b);$('added').style.display='block';});
(function(){try{var q=new URLSearchParams(location.search),c=q.get('colour'),z=q.get('size');if(c&&G().variants.some(function(v){return v.colour===c})){st.colour=c;if(z&&G().variants.some(function(v){return v.colour===c&&v.size===z}))st.size=z}}catch(_){}})();
render();`;
  return page(name, `<div class="design"><div><div class="stagefr"><div class="stage"><img id="main" class="main-img" alt="${esc(name)}"><video id="mainv" class="main-img" muted loop playsinline preload="none" hidden></video><div id="live" class="live" aria-hidden="true"></div><button id="prev" class="nav prev" type="button" aria-label="Previous photo">‹</button><button id="next" class="nav next" type="button" aria-label="Next photo">›</button><div id="count" class="count"></div></div></div><div id="thumbs" class="thumbs"></div></div>
<div><p class="label crumbs"><a href="/uk/shop?c=${esc(d.coll)}">← ${esc(coll.name)}</a> · <a href="/uk/shop?c=${esc(d.coll)}&amp;t=${esc(type)}">${esc(g0.label)}s</a></p><h1 style="margin-top:4px">${esc(d.title)}</h1>
<div class="gag">${esc(d.text)}</div>
<div class="label">Colour: <span id="cname"></span></div><div id="colours" class="chips"></div>
<div class="label">Size <a id="sg" href="#" target="_blank" rel="noopener" class="note" style="text-transform:none;letter-spacing:0">(size guide)</a></div><div id="sizes" class="chips"></div>
${g0.personal ? `<div class="label">Your name</div><input id="pname" class="pname" maxlength="${g0.personal.max}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="e.g. ${esc(g0.personal.sample || "SAM")}">
<p class="note" style="margin-top:6px">Up to ${g0.personal.max} letters, printed in capitals. The picture is a preview: we check every name before printing, and may decline an order and refund it.</p><p class="note pret">Personalised items are made just for you, so they can’t be returned if you change your mind. If one arrives faulty, damaged or with a different name from the one you typed, we’ll put it right. Anything else in the same order can still be returned as normal. <a href="/returns">Returns</a></p>` : ""}
<div id="price" class="price"></div>${reviewHtml(g0)}<p class="note">Free UK delivery · Printed to order, usually with you in 4–10 working days</p>
<button id="add" class="btn" style="width:100%;margin-top:10px">Choose a size</button>
<div id="added" class="box" style="display:none">Added. <a href="/uk/basket"><b>Go to basket →</b></a></div>
<div class="box"><p class="note" style="margin:0 0 8px">${esc(coll.line)}</p><p id="features" class="note" style="white-space:pre-line;margin:0"></p></div>
${others.length ? `<p class="note">Also on: ${others.map((t) => `<a href="/uk/p/${productSlug(d, t)}">${esc(d.garments[t].label)}</a>`).join(" · ")}</p>` : ""}
${g0.etsyUrl ? `<p class="note">Prefer Etsy? <a id="etsy" href="#" rel="noopener">This ${esc(g0.label.toLowerCase())} on Etsy</a></p>` : `<p class="note">New here first: this one isn’t on Etsy yet.</p>`}</div></div>`, { script, coll: d.coll, desc: `${name}: ${d.text.replace(/\s+/g, " ")}`, image: g0.tile || (g0.images[0] || {}).url, product: { name, sku: g0.code, price: g0.priceFrom } });
}

// The mascot (Barry's hoodie character, brand-logos/mascot/): a short message with him in a pose, for empty or lost
// pages. The "sticker" versions (white outline) are used because most of the site is dark.
function mascotMsg(pose, title, line, href, cta) {
  return `<div class="mascot-msg"><img src="${pose === "peek" ? "/s/mascot-peek2.png?v=1" : `/s/mascot-${pose}-sticker.png?v=1`}" alt="" width="${pose === "peek" ? 130 : 200}" data-hood="${pose === "sit" ? "basket" : "lost"}"><h1>${title}</h1><p class="muted">${line}</p><a class="btn" href="${href}">${cta}</a></div>`;
}
function basketPage() {
  const script = `
function money(p){return '£'+(p/100).toFixed(2)}
function draw(){var b=B.get(),el=document.getElementById('list');
 if(!b.length){el.innerHTML=${JSON.stringify(mascotMsg("sit", "Your basket’s empty.", "Just him in here, and he likes it that way. You don’t have to.", "/uk/shop", "Go shopping"))};document.getElementById('pay').style.display='none';document.getElementById('total').textContent='';document.getElementById('bh').hidden=document.getElementById('bn').hidden=true;return}
 el.innerHTML=b.map(function(i,n){return '<div class="row"><img src="'+i.img+'" alt=""><div style="flex:1"><b>'+i.title+'</b><br><span class="note">'+i.garment+' · '+i.colour+' · '+i.size+(i.name?' · Name: '+i.name:'')+'</span></div><div class="qty"><button data-d="'+n+'">−</button>'+i.qty+'<button data-u="'+n+'">+</button></div><b>'+money(i.price*i.qty)+'</b></div>'}).join('');
 var pn=document.getElementById('pnote');if(pn)pn.hidden=!b.some(function(i){return i.name});
 document.getElementById('total').textContent='Total '+money(b.reduce(function(a,i){return a+i.price*i.qty},0))+' · free UK delivery';document.getElementById('pay').style.display='';}
document.addEventListener('click',function(e){var b=B.get(),t=e.target;
 if(t.dataset.u){b[+t.dataset.u].qty=Math.min(10,b[+t.dataset.u].qty+1)}else if(t.dataset.d){var i=+t.dataset.d;b[i].qty--;if(b[i].qty<1)b.splice(i,1)}else return;B.set(b);draw()});
document.getElementById('pay').addEventListener('click',async function(){var btn=this;btn.disabled=true;btn.textContent='Opening secure checkout…';
 try{var r=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:B.get().map(function(i){return{code:i.code,variant:i.variant,qty:i.qty,name:i.name||''}})})});
 var o=await r.json();if(o.url){location.href=o.url;return}alert(o.error||'Sorry, checkout is unavailable right now.')}catch(e){alert('Sorry, checkout is unavailable right now.')}
 btn.disabled=false;btn.textContent='Checkout securely';});
draw();`;
  return page("Basket", `<h1 id="bh">Your basket</h1><div id="list"></div><p id="total" class="price" style="font-size:20px"></p>
<p class="note pret" id="pnote" hidden>Personalised items are made just for you, so they can’t be returned if you change your mind. If one arrives faulty, damaged or with a different name from the one you typed, we’ll put it right. Anything else in the same order can still be returned as normal. <a href="/returns">Returns</a></p>
<button id="pay" class="btn" style="width:100%;max-width:420px">Checkout securely</button>
<p class="note" id="bn">You'll pay on Stripe's secure checkout page. We never see your card details.</p>`, { script, noindex: true });
}

function thanksPage() {
  return page("Thank you", `<div class="centre"><img class="mascot-wave" src="/s/mascot-wave-sticker.png?v=1" alt="" width="120"><h1>Thank you</h1><p>Your order's in. You'll get a receipt by email now, and tracking details once it's on its way, usually within 4–10 working days.</p>
<p id="ipnote" class="box" style="display:none;text-align:left"></p>
<p class="muted">We'll try not to make conversation about it.</p><p><a class="btn ghost" href="/uk/shop">Back to the shop</a></p></div>`, { script: "try{var b=B.get(),p=b.filter(function(i){return i.name}),o=b.length-p.length,n=document.getElementById('ipnote');if(p.length){n.style.display='block';n.textContent='Your In Person '+(p.length>1?'items are':'item is')+' printed with your name, which we check by hand first, so allow an extra day or two.'+(o?' It will arrive separately from the rest of your order, so expect two parcels.':'')}localStorage.removeItem('ih_basket')}catch(e){}B.count();", noindex: true });
}

function legalPage(which) {
  const ADDRESS = "Bay B52, Unit 66 Queens Court Trading Estate, Greets Green Road, West Bromwich, West Midlands, B70 9EQ";   // mail address service (Barry, 27 Nov)
  const EMAIL = "admin@mosspit.org";
  const pages = {
    terms: ["Terms of sale", `<p>These terms apply to orders placed on introverthere.com. The seller is Mosspit Studios (sole trader), trading as Introvert Here, ${ADDRESS}. Contact: ${EMAIL}.</p>
<p>Prices are in pounds sterling and include delivery to UK addresses. On our US shop (introverthere.com/us), prices are in US dollars and include delivery to US addresses; US orders are printed in the US and usually arrive in 5–12 working days. No US sales tax is added. On our Canadian shop (introverthere.com/ca), prices are in Canadian dollars and include delivery to Canadian addresses; most items are printed in Canada and usually arrive in 6–14 working days (long sleeves and In Person items are printed in the US, and may take longer). On our Australian shop (introverthere.com/au), prices are in Australian dollars and include delivery to Australian addresses; most items are printed in Australia and usually arrive in 7–15 working days (some colours, and In Person items, are printed in the US and may take longer). On our New Zealand shop (introverthere.com/nz), prices are in New Zealand dollars and include delivery to New Zealand addresses; items are printed in the US and usually arrive in 10–20 working days. We are not VAT-registered, so no VAT is charged. Every item is printed to order by our production partner and posted directly to you, usually within 4–10 working days.</p>
<p>A contract is formed when your payment is accepted and we email your receipt. If we can't fulfil an order we'll refund you in full.</p>
<p>You can return items within 30 days if you change your mind, except personalised (In Person) items, which are made to your order. Faulty, damaged or wrongly printed items are always put right. See <a href="/returns">Returns</a> for details.</p>
<p>Nothing in these terms affects your statutory rights.</p>`],
    returns: ["Returns and refunds", `<p><b>Faulty or wrong item:</b> if your item arrives damaged, misprinted or isn't what you ordered, email ${EMAIL} within 30 days with a photo and we'll replace it or refund you in full. You won't need to send it back.</p>
<p><b>Changed your mind:</b> you have 30 days from receiving your order to change your mind (the law gives you 14; we give you 30). Tell us by email within that time, then return the item unworn within 14 days of telling us, and we'll refund the price within 14 days of receiving it. Return postage is paid by you.</p>
<p><b>Personalised items (In Person):</b> these are printed with the name you give us, so they can't be returned or refunded for a change of mind. If one arrives faulty, damaged, or with a name different from the one you typed, the faulty-item promise above applies in full. Other items in the same order keep the change-of-mind right above.</p>
<p><b>Sending something back:</b> changed your mind? Email us first and we’ll tell you where to send it.</p>`],
    privacy: ["Privacy", `<p>We collect only what we need to take payment and deliver your order: your name, email, phone number and delivery address. Payment is handled by Stripe; we never see your card details. Your delivery details are passed to our print partner (Printify) to make and post your order.</p>
<p>We keep order records for as long as the law requires for accounts. We don't sell your data or use advertising cookies. This site stores your chosen country and basket on your own device only.</p>
<p>Newsletter: we send an occasional newsletter, only to people who sign up for it on our website. Your email address is held by our email provider, MailerLite, for that purpose alone. Every email has an unsubscribe link, and you can unsubscribe any time; or email us and we'll take you off.</p>
<p>Controller: Mosspit Studios, ${ADDRESS}. Questions or requests: ${EMAIL}. You can also complain to the Information Commissioner's Office (ico.org.uk).</p>`],
    contact: ["Contact", `<p>Email: ${EMAIL}</p><p>Post: Mosspit Studios, ${ADDRESS}</p><p>We reply as soon as we can, usually within two working days. In writing. Obviously.</p>`],
  };
  const [title, body] = pages[which];
  return page(title, `<h1>${title}</h1><div class="box">${body}</div>`, {});
}
