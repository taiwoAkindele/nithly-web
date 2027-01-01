# Campaigns

A campaign is something a business promotes, such as a December sale. Nithly keeps its aim, dates, links, goals and money in one place, and shows what it brought: visits, conversions and contacts. Results come from what Nithly already records, so a campaign can also take in links shared before it existed.

## The Campaigns page

**Campaigns** in the side menu, for people with campaign access. Two tabs:

- **All campaigns:** search, state, owner and date filters, sorting, optional columns and a CSV export. Budget, Spent and Remaining columns appear only for people who may see budgets.
- **Tracking links:** every link in the workspace, with what each brought.

Filters are kept in the address, so a link opens the same view.

## States

| State | When |
| --- | --- |
| Draft | Not started |
| Scheduled | Started, with a start date to come |
| Active | Started, and its dates cover today |
| Ended | Its end date has passed, or someone ended it |
| Archived | Put away. Can be read and restored, not changed |

States follow the dates by themselves. They never decide what counts: a link in a draft or ended campaign still counts.

## A campaign

- **Overview:** goals, then results for a period: visits, conversions, new contacts, existing contacts and the conversion rate, each compared in words with the period before where both can be relied on ("Up 24% from 1,000"). Rates are compared in points. A period that isn't over is compared up to the same point. Then costs, a chart by day or month, and results by channel, link and form. "What Nithly can't see" says what is missing, such as QR scans, WhatsApp chats and calls.
- **Assets:** the forms and pages it uses. **All activity** and **From this campaign** are separate columns, because adding a form never credits the campaign with its responses.
- **Tracking links:** create, copy, rename and archive links, and get a QR code as PNG or SVG. QR codes are drawn in the browser. A link to a page asks which website first, then fills in that website’s address.
- **Contacts:** the people who responded, new or existing, for the same period and model. Needs contact access.
- **Budget:** one budget and dated spending. Needs budget access.
- **Settings:** details, goals and the names it is found by. **Add older results** finds campaign names already in use that no campaign has, and shows what each would bring before adding it.

A form's **Share** tab shows the campaigns it is in, and adds it to one.

## What the numbers mean

- **Conversion rate:** the share of tracked visits in which someone sent an accepted response. Someone who sends two forms in one visit counts once. Marking a visit's only response as spam takes it out, and undoing that puts it back. Reports and the export show the same rate.
- **"Counted from 12 Dec 2026"** under a number: Nithly has nothing reliable from before, and doesn't guess it. **"Still being updated"**: it will be right shortly.
- **New contacts:** people whose first response made their contact and came from the campaign. Anyone added by hand or imported before is **existing**.
- **Converting visit** credits the visit a response was sent in. **First touch** credits the earliest known one.
- **Goals** cover the campaign's own dates, credit the converting visit, and count past activity as soon as dates or names change. Responses after the last day still show in the results, but don't move a goal.
- **Costs:** spending divided by results, for the same period.
- **A dash** means Nithly doesn't count it, such as visits to a form's own page. It is never shown as nought.

Counts of new contacts can be higher than the list of people: a count stays, with nothing personal behind it, when someone is deleted or erased. For responses from before campaigns, Nithly works out who was new in the background and says so meanwhile. Where that can't be known, it says how many.

## Money

Amounts use the workspace's currency, which is chosen once, the first time someone records an amount, or in **Settings → General**. Nithly assumes none. A campaign keeps the currency of its first amount.

Costs that depend on every result being counted are left out, with the reason, for a period that is missing visits. A page added to a campaign is kept under the website's rules for hiding parts of addresses, so `/staff/ada-obi` becomes `/staff/:id` once `/staff` is hidden. A page added before the rule stays as it was and counts no new visits; the preview of a rule names these pages first. A page whose address is hidden says "Not counted": `/staff/:id` stands for every page under `/staff`, so its visits can't be told from the others'. The campaign's own results come from its links and don't change.

## Consent

Campaigns follows what the business has set for each website ([product-analytics.md](product-analytics.md)) and adds nothing to it. A response is credited to a campaign only when it was sent in a visit whose visitor accepted analytics. So a link that leads straight to a form's own page brings responses, and none of them are credited: nobody has agreed to anything there. Consent stays with the business and its own banner.

## Who can do what

Owners and administrators can do everything. Members see no campaigns until someone gives them access, in the invitation or on the Team page: view, create and change, view budgets, change budgets.

Someone with Reports but not campaign access still sees the campaign names links carry, as before, but not that a campaign exists for them.

## Not here yet

Sending email or messages, ad account connections, short links, comparing campaigns with each other, revenue, multi-touch models, and cost per qualified lead.
