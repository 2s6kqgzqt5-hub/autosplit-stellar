# AutoSplit — payment routing studio

## Reference research and choice
Reviewed actual published design analyses:
- Ramp / Refero Styles: https://styles.refero.design/style/b38702a0-75ab-474c-9106-00b624535825 — warm editorial surface, hairline hierarchy, one conspicuous money-motion action, compact labels. Choose its visual discipline, not the brand.
- Stripe / getdesign.md: https://getdesign.md/stripe/design-md — tabular figures, terse infrastructure labels and clear light-dark separation. Use its financial precision principle; avoid gradient-heavy marketing.
- Mercury / getdesign.md: https://getdesign.md/mercury/design-md — strong studio-like dark workspace and quiet banking typography. Use its separation of workspace and canvas, not its pill buttons or violet branding.

Decision: an original warm-paper routing desk with a dark, diagrammatic payment rail. The old design duplicated three allocation amounts in two equally weighted cards, used green on every action, surfaced advanced deployment too early and made users scroll the entire page. The new hierarchy begins with editable payment, three explicit destinations, a no-wallet simulator then an actual simulated ledger. Distinct live testnet workflow and proof link sit below. No brand marks, fonts or imagery from references are copied. No external font or asset load.

## Local tokens
Paper #f5f2e9, panel #fffdf6, ink #212720, muted #666d61, border #d9d9ca. Route desk #202820.
Primary money-motion: lime #d8f85a. Savings route #c9c9ff; cash-out destination #ffd0a2. Route colors are informative, not competing button accents.
Heading Georgia regular with tight tracking, body Segoe UI/Arial with tabular numerals. Display 82 (desktop) / 43–64 mobile, page title 58, product heading 29, workflow title 21; body 13–16; labels 9–12. Existing 7-decimal exact amounts remain in screen-reader-accessible nodes, visual labels trim redundant trailing zeroes and preserve every significant digit.
Spacing rhythm 4/8/12/16/24/32, minimal elevation, 9–18 radii. Custom SVG split-mark, original routing paths, linework and text. No external assets.

## Acceptance
The first viewport should establish what is being split before action; actual controls precede simulation. Keep demo distinct from live actions. The ledger is an actual simulated result (never fabricated on initial view), not the projected allocation. The three actual financial actions remain review → sign → submit → receipt, with untouched SDK and original custody/receipt safeguards. Test exact first-use journey and mobile overflow before any release.
## R5 consumer revision, pending acceptance
Recipient feedback supersedes the prior R2 editorial dashboard direction. Consumer product references focus on one financial task at a time, not documentation as product: Monzo Salary Sorter (remember rule), Wise freelancer (recognizable amount and destinations). Original AutoSplit mark, frost-gray surface #f0f2f6, navy #142142 and single cobalt #244be8 action, no lime palette. Dense 4/8/12/16px rhythm and tabular numbers; 3 direct rows instead of repeated cards or diagram. Initial screen has one real decision, one primary CTA, wallet/Blend separate-deposit explicit. Docs/evidence moved below or behind disclosure. Old design documented above remains historical; no claimed partner acceptance.
