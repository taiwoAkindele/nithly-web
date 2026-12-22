# Websites

A website is the business resource that forms, analytics and campaigns will belong to. This release covers registering a website and proving the business controls its domain. Nothing is collected from websites yet.

## Journey

1. **Add.** From **Websites** (or Home's "Add your website"), give a name and a domain. A pasted page address is accepted; the dialog shows the host that will be used ("We'll use lagosshop.ng. The page path is ignored."). The website opens with its domain unverified.
2. **Verify.** The Domain section shows a TXT record (name and value, each with a copy button). After adding it at the DNS provider, **Check now** looks it up and says what it found, in place. Codes last 7 days; an expired code offers **Get a new code**.
3. **Verified.** Readiness shows the domain verified and production eligible. The code is no longer shown.
4. **Change or remove.** While unverified, **Change domain** replaces the domain and **Remove domain** leaves the website without one. A verified domain must be released before another is set.
5. **Release.** **Release domain** asks the person to type the host to confirm. Production stops being eligible and another workspace could then verify the domain. The website keeps a list of previous domains.
6. **No domain.** A website with no domain says so and offers **Set domain**. Home suggests the next step.
7. **Archive and restore.** Archiving pauses changes and production eligibility. The domain stays with the workspace, and it can still be released while archived. Archived websites move to the **Archived** tab and don't count toward the limit; restoring needs a free place.

## States and words

| Where | States |
|---|---|
| Domain | Verified · Not verified · No domain |
| Production | Eligible · Not eligible, with the reasons: archived, no domain, domain not verified |
| Website | Active · Archived |

Each state has one label and tone everywhere (`status-badge.tsx`). Check results:

| Result | Shown as |
|---|---|
| verified | Domain verified |
| not_found | Record not found yet |
| mismatch | A different code was found |
| lookup_failed | Your domain's DNS didn't answer |
| expired | This code has expired |
| code_replaced | The code changed while checking |
| claimed_elsewhere | Another workspace has verified this domain (contact support) |

## Who can do what

Owners can do everything. Members can see websites and their status, but not the DNS record, and can't change anything. Every action is shown by permission, not role, so the page follows the Roles and permissions settings.

## Limits

Each workspace has a limit on active websites (10 by default, changed by Nithly support). The directory shows "N of M active websites in use"; at the limit, **Add website** is disabled with the reason.

## Deliberately not here yet

Installation instructions and detection, data collection status, environment identifiers, allowed origins, forms, analytics, more than one domain per website, subdomain coverage, periodic re-verification, deleting websites, and an activity history. They appear when the capability behind them works.
