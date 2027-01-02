# Analytics and attribution

How a business sees its website's visits and where its conversions came from. Analytics is off until the deployment switches it on (`VISIT_ANALYTICS`), and stays off for customers until Releases B and C are validated, and production passes its own checks (owner decision, 2027-01-01). A source is recorded only from a visit the visitor agreed to. Decisions A1–A4 in `Nithly-analytics-decision-pack.md` are on the go-live checklist (PRD §9).

## Setting it up (website page → Analytics)

- **Tracking code:** one tag for every page.
- **Consent:** the business's own consent tool calls `nithly('consent', 'granted')` or `'denied'`. Nothing is sent or stored before `granted`. Withdrawal stops collection in every tab, clears the browser's tracking references and ends the visit on the server; if that can't be reached, the browser tells it later. Deleting past visits is the separate `nithly('forget')`, which also works after withdrawal. Global Privacy Control counts as a refusal. There's no Nithly banner.
- **Switch** (owners): "Count visits on this website", on by default. Nithly's deployment setting can switch it off for everyone; a website can't turn on what the deployment has switched off.
- **Consent call:** `nithly('consent', 'granted' | 'denied')`, or `nithly('consent', { analytics: true | false })` for consent tools with categories.
- **Status:** "Receiving events" once a production event arrived in the last 7 days, otherwise "Not seen yet".
- **When something isn't working,** the panel says why and what still works: visits switched off for the website, no verified domain (production events refused), or an archived website. Where Nithly itself doesn't offer analytics, the section isn't shown at all: a business can't change that.
- **Today's use:** events against the website's own daily limit (10,000 unless support sets another), and when it starts again (midnight UTC, shown in local time). It warns at 80% and when the limit is reached, lists the days in the last 30 that are missing visits, and how many events weren't counted and why (another site, too fast, over the limit, malformed, automated). Forms are never affected.
- **Visitors with a bad connection:** a visit that began without one is counted once the visitor is back online, for up to 20 hours, on the day it happened. So yesterday's numbers can still grow a little. If they close the page first, the visit and its first page are counted when they come back to the website within that time. Forms never wait for it: one sent before the visit could be recorded is counted without a source, and stays so.
- **Page addresses:** the query and fragment are never kept. Emails, phone numbers, long numbers and codes become `:id`, as does what follows words such as `customers` or `orders`. Everything after `reset`, `verify`, `confirm`, `invite` or `token` is hidden.
- **Hide parts of page addresses** (closed until opened): for addresses that hold names, such as `/staff/ada-obi`. Someone who may change the website types `/staff`, sees which of the last 20 events and which campaign pages it affects, and adds it. There is one kind of rule and at most 20. It applies from then on; support can clean what was recorded before.
- **Retention:** set per workspace in Settings → Privacy (page views 1–396 days, default 90; visits 30–760 days, default 396), for what is received afterwards.
- **Recent events:** page, where the visit came from, and time. Never anything that identifies a visitor.
- **Guides:** connecting a consent tool (custom code, WordPress, Shopify, Wix, React and Next.js), linking the business's own forms through the API, and what's collected.

## Reports

- **Visits:** all tabs of a browser are one visit. It ends after 30 quiet minutes or when another campaign link is opened. Before Release B each tab was its own; Reports says from which day that changed, where a period has both.
- **Days that weren't counted** (analytics off, a website archived or without a verified domain, a rollback, a server down for more than an hour) are named and shown as not counted, never as nought. A website whose tracking code was removed can't be told from one without visitors.
- **Days that are missing some visits** (the limit was reached, or a crowd came too fast) are named. Visits and the conversion rate are then marked as not counted the whole time. Costs that depend on everything being counted, and the comparison with the period before, are left out. Conversions themselves are always complete. Days on which some **may** be missing, because a few addresses sent too much, are only mentioned.
- **Traffic:** visitors, visits and page views, plus landing pages, channels, sources and devices, for visitors who accepted analytics. The page says so. Left out while no visit was ever recorded.
- **Where conversions came from:** conversions by channel, campaign, source and landing page, under one of two models:
  - **Converting visit:** the visit in which the form was sent.
  - **First touch:** how the visitor first found the website.
- **Conversions without a source:** counted and explained ("not sent in a visit that accepted analytics", or "counted before sources were kept").
- **Conversion rate:** shown only for tracked visits, and only from when Nithly can tell which of them sent a response. It follows spam reviews.

## How conversions are linked

| Form | How |
| --- | --- |
| Hosted page | Never linked: that page can't tell whether the visitor still agrees. Link campaigns to a page of the website with the form on it |
| Embedded form | The form asks the page as it is sent, and the page answers only while the visitor agrees |
| The business's own form (API) | The page asks `nithly('session', callback)` each time the form is sent; the business's server sends it on as `attribution.session`. It works once, for two minutes |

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
