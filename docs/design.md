# Screen design direction

**Who and what:** a working tool for one brand manager at a D2C skincare brand. One job: upload the roster, then watch every invitation settle. It also has to look clear in the demo video.

**Avoid:** cream background + serif + terracotta, which is the generic skincare look and reads as AI-made. Also avoid grids of rounded cards with soft shadows, labels above headings in capitals, numbered markers (01/02/03), gradients, emoji, arrows in buttons, and fade-in-on-load effects.

## Idea: the page behaves like the spreadsheet / a ledger

### Upload page

- One calm column.
- Title: "Glowleaf creator outreach".
- One sentence: "Upload the campaign roster. Every creator gets their standard fee offer by email, and you'll get one summary within 2 hours."
- A large labelled drop area with a file input.
- "Fast demo timing" checkbox.
- Template download link.
- **Upload roster** button.
- On error: "Nothing was sent to creators. Fix these and upload again:" followed by a list. Each item names the sheet, row and problem.

### Run page

- A table with one row per invitation: Invite · Creator · Offer · Status · Final fee.
- **The one bold element is the fee track.** It's a thin bar from standard fee to max fee with a marker at the offer on the table, and it shows the fee limit working live. The marker slides (CSS transition) when a counter happens and can never pass the max end.
- Status words match the summary exactly: CONFIRMED, DECLINED, NO_RESPONSE, ESCALATED; "In talks" while open.
- Each invitation has a `<details>` row showing its email thread and how each reply was labelled, plus a "Send test reply" box (testing tool).
- When the run completes: the exact summary lines in a `<pre>`, with a **Copy summary** button.

## Tokens

| Name | Hex | Use |
|---|---|---|
| bg | `#FFFFFF` | page |
| ink | `#1B2421` | text |
| muted | `#5D6763` | secondary text |
| line | `#E3E7E5` | rules, track background |
| leaf | `#2F6B4F` | primary button, CONFIRMED |
| amber | `#E8A33D` | offer on the table, focus ring |
| rose | `#C2366B` | ESCALATED |
| stone | `#8A938F` | DECLINED, NO_RESPONSE |

**Type:** Schibsted Grotesk (via `next/font/google`), with figures that line up (tabular). Four sizes, sentence case.

## Quality floor

- Works at 390 px (table rows stack).
- Visible keyboard focus, 44 px touch targets.
- Status contrast ≥ 4.5:1.
- `prefers-reduced-motion` disables transitions.
- Status changes announced with `aria-live`.
