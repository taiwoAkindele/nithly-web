# Analytics and attribution

How a business sees its website's visits and where its conversions came from. Analytics and arrival context are on by default and can each be switched off (`ANALYTICS`, `ANALYTICS_ARRIVAL_CONTEXT`). Decisions A1–A4 in `Nithly-analytics-decision-pack.md` are on the go-live checklist (PRD §9).

## Setting it up (website page → Analytics)

- **Tracking code:** a two-line snippet for every page. There's a separate test code for `localhost`, whose visits never reach reports.
- **Consent:** the business's own consent tool calls `nithly('consent', 'granted')` or `'denied'`. Nothing is sent or stored before `granted`. Withdrawal stops collection and clears the browser's tracking references; deleting past visits is the separate `nithly('forget')`, which also works after withdrawal. Global Privacy Control counts as a refusal. There's no Nithly banner.
- **Switches** (owners): "Count visits on this website" and "Record campaign links without analytics consent", both on by default. Nithly's deployment settings can switch either off for everyone; a website can't turn on what the deployment has switched off.
- **Consent call:** `nithly('consent', 'granted' | 'denied')`, or `nithly('consent', { analytics: true | false })` for consent tools with categories.
- **Status:** "Receiving events" once a production event arrived in the last 7 days, otherwise "Not seen yet".
- **When something isn't working,** the panel says exactly why, what still works and the setting involved: analytics switched off, no public forms host on the deployment, arrival context switched off, no verified domain (production events refused), or an archived website.
- **Today's use:** against the limit, with a warning at 80% and when the limit is reached, plus how many events weren't counted and why (another site, too fast, over the limit, malformed, automated).
- **Retention:** set per workspace in Settings → Privacy (page views 1–396 days, default 90; visits 30–760 days, default 396), for what is received afterwards.
- **Recent events:** page, where the visit came from, and time. Never anything that identifies a visitor.
- **Guides:** connecting a consent tool (custom code, WordPress, Shopify, Wix, React and Next.js), linking the business's own forms through the API, and what's collected.

## Reports

- **Traffic:** visitors, visits and page views, plus landing pages, channels, sources and devices, for visitors who accepted analytics. The page says so.
- **Where conversions came from:** conversions by channel, campaign, source and landing page, under one of two models:
  - **Converting visit:** the visit in which the form was sent.
  - **First touch:** how the visitor first found the website.
- **Conversions without a source:** counted and explained ("no analytics consent or campaign link", or "counted before sources were kept").
- **Conversion rate:** shown only for tracked visits, and only from when Nithly can tell which of them sent a response. It follows spam reviews.

## How conversions are linked

| Form | How |
| --- | --- |
| Hosted page | A visit from the business's site is passed in the link's fragment. With arrival context on, the page's campaign tags and referring site are sealed in its signed token |
| Embedded form | The tracking code passes the visit into the form; with arrival context on, the embed script passes the page's tags and referring site |
| The business's own form (API) | The page reads `nithly('session')` into a hidden field; the business's server sends it as `attribution.session` |

- **Optional:** attribution never stops or slows a response beyond a quarter of a second.
- **Snapshots only:** conversions keep channels, tags and pages, never who the visitor was.

## Channels

| Channel | When |
| --- | --- |
| Paid | Campaign tags with `utm_medium` cpc, ppc, paid, paidsocial, display or cpm |
| Email | Campaign tags with `utm_medium` email |
| Campaign | Any other campaign tags |
| Search | A search engine referred the visit |
| Social | A social network referred it (Facebook, Instagram, X, LinkedIn, TikTok, WhatsApp, YouTube, Pinterest, Snapchat, Threads) |
| Referral | Another site referred it |
| Direct | Nothing referred it |

Apps such as WhatsApp and Instagram often send no referrer, so their visits count as Direct unless the link carries campaign tags.

## Not yet

- custom events
- a Nithly consent banner
- country and browser
- last non-direct and multi-touch models
- email notices about usage
- plans and billing
