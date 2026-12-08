# Policy documents

`generate.js` is the source for all six PDFs. Run `node legal/generate.js` from the
project root; it writes identical copies to `legal/` and `apps/web/public/legal/`.
The website and native apps link to those public URLs. Owner onboarding emails
fetch the PDFs from the deployed website, so local regeneration does not update
already-sent attachments or the live site.

## December 2026 revision (review fixes, not yet published)

Text aligned with what the code does: Privacy Notice section 6C (Groq for review
replies, owner summaries and coaching, programme builder, owner reports, WhatsApp
assistant; Firecrawl for owner reports), a retention list in section 7 (only
periods that exist in code), Ask Whirl distances in 6A, and a Cookie Policy note
that Sentry is website-only and that the apps use a Settings switch for analytics.
DPA Annex 2 now lists Groq and explains the verification providers. Terms 3,
Merchant Agreement 6 and Privacy 6B now say the same thing about when a shop is
shown (it depends on `business_verification_settings.mode`). The CC0 credit is now
a small grey line at the end of each PDF; the website JSON still lists it as a
final section because `LegalDocument.tsx` renders every section. Effective dates
were NOT changed; set them when publishing. Still open: legal entity name, company
number and address; retention for other data; liability cap review; solicitor review.

## 6 October 2026 revision (template rebuild)

All six documents were rebuilt from General Legal's CC0 `legal-templates` repo 
(Terms of Use, Privacy Policy GDPR, Cookie Notice, Master Services Agreement and 
Data Processing Addendum Global) and converted to England and Wales law. Text now lives in 
`documents-terms.js`, `documents-privacy.js` and `documents-merchant.js`; `generate.js` only renders. 
Removed as inapplicable: arbitration, class-action waiver, California and other US state sections, 
advertising and sale/sharing clauses, EU/UK representatives, Swiss and SCC annexes. Kept from the 
previous version: Fidel card-linking, spend rewards, refund adjustments and manual-entry rules. 
Added: Sentry and named sub-processors, UK GDPR rights and ICO details, consumer-law wording. 
Still needs review by a UK solicitor; see CLAUDE_HANDOFF.md for open items.

## 23 September 2026 revision

Adds optional Fidel consent, card and transaction data, spend rewards and refund
adjustments, withdrawal and deletion, merchant enrolment permission, provider
roles and the distinction between usage analytics and transaction processing.
Existing programmes and unshipped features are described as a rollout.
New web terms/privacy acceptance rows use `2026-09-23`; historical acceptances
are preserved. Acceptance of a privacy notice is not card-monitoring consent.

## Release review still required

- Product owner: confirm the legal controller/entity name and contact details.
  The existing public support address, `help@the-loyalty-loop.com`, is
  retained. The trading name alone may not identify the legal controller.
- Confirm actual provider agreements, controller/processor roles, lawful bases,
  transfer safeguards and retention criteria against operational practice. No
  fixed retention period, deletion SLA or provider contract was invented here.
- Obtain and record existing merchants' acceptance of the enrolment permission
  before declaring their consent to Fidel. Updating PDFs does not collect it.
- Present material policy changes to existing users. The current change updates
  new acceptance records, not a notice/reacceptance workflow for existing users.
- Verify the selected SDK's actual consent text and link these notices there.
  Fidel's current v4 documentation describes a Single.id flow different from
  the configuration in CARD_LINKING_PLAN.md; resolve this in CL-1.
- Ship and verify card unlink, provider-removal retries and complete account
  deletion before enabling real shopper card linking. Policy text alone does
  not implement these controls. Confirm refund reconciliation and manual-entry
  limits against the planned rollout.
- Deploy the website to publish these files. No deployment or email dispatch
  was performed during drafting. Publication was subsequently authorised by the
  product owner; see the shared CLAUDE_HANDOFF.md for deployment evidence.

## Evidence consulted

Repository: `ARCH_PLAN.md` sections 0a/0b, `CARD_LINKING_PLAN.md` decisions P1-P7,
the Fidel webhook, web usage analytics, cookie choice and legal acceptance code.

Official sources checked on 23 September 2026:

- [Fidel SDK v3](https://docs.fidelapi.com/docs/select/sdks/web/v3/)
- [Fidel SDK v4](https://docs.fidelapi.com/docs/select/sdks/web/v4/)
- [Fidel privacy notice](https://www.fidelapi.com/legal/privacy)
- [Fidel FAQ](https://www.fidelapi.com/faq)
- [ICO: privacy information to provide](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/the-right-to-be-informed/what-privacy-information-should-we-provide/)

These are implementation-aligned policy drafts for release review, not a finding
that the planned integration or existing policies satisfy every legal obligation.
