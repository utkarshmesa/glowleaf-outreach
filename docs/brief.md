# AI with Mihirr Sose — Term 2 Mid-term Build: Glowleaf Skincare

*Verbatim copy of `brief.pdf` (MESA_T2_Mid-term_Build_GlowleafSkincare). The PDF is the source of truth.*

## Locking Creator Collaborations at Glowleaf

Glowleaf is a direct-to-consumer skincare brand based in Mumbai. It runs about four influencer campaigns a month, and each one needs 12 to 15 micro-creators to post about a product. Today the brand manager emails every creator herself, reads the replies and negotiates fees one by one. It takes about nine days to lock a campaign, and by then the launch window is often gone. About one deal in four also closes above the rate the brand had approved.

The owner wants deals to close in a day, without the brand manager being the bottleneck on every fee. The manager should be able to upload the list of creators for a campaign and hear back once, with every creator either confirmed or clearly accounted for. She should not have to wonder who is still being chased.

## The roster

The roster is an Excel file (template provided). One sheet lists the creators Glowleaf works with: ID, name, email, niche, the standard fee the brand normally pays, and the maximum fee it has approved for that creator. A second sheet lists the invitations for the campaign. For each one it gives the invite ID, the creator, the campaign and product, what the creator is expected to deliver, the posting deadline, and the email of the brand manager to report to. Creators are reachable by email only.

Template columns:

- `Creators`: `creator_id, name, email, niche, standard_fee, max_fee` (example: `C001, Riya Kapoor, riya.kapoor@example.com, Skincare, 10000, 14000`)
- `Invitations`: `invite_id, creator_id, campaign, deliverables, post_deadline, manager_email` (example: `INV-001, C001, Glow Serum Launch, 1 Reel and 2 Stories, 2026-12-15, manager@example.com`)

## Constraints

Each creator is offered the standard fee that is on file for them. A creator who asks for more than that, up to their approved maximum, can be agreed to. If a creator asks for more than their maximum, the system may come back once with the maximum, and must not go beyond it, whatever the creator says about their audience or their other offers. If the creator still wants more, the answer is a polite no. A deal exists only when a creator has clearly said yes to a specific fee.

Creators reply in their own words, and some ask for things the brief doesn't cover. If a creator asks for exclusivity, or for the right to reuse their content in ads, and the brief doesn't mention it, the system should neither agree to it nor turn it down. That is the manager's call, and she should hear about it. If a reply is unclear, the system asks once for clarification, and if it's still unclear it treats the reply as a no. A creator who hasn't replied gets one reminder. If there is still no reply, they are marked as no response and not contacted again. A creator who asks not to be emailed again is not emailed again.

## What the owner expects to see

The manager is told about each invitation that needs her decision in a separate email with the subject ESCALATION [INV-004]. When all invitations have been dealt with, which the owner expects within two hours of the upload, she gets one email with the subject Creator outreach summary. It has one line per invitation, in this form:

```
INV-001 | CONFIRMED | 12000
INV-002 | DECLINED | -
INV-003 | NO_RESPONSE | -
INV-004 | ESCALATED | -
```

Every email the system sends should start its subject with the invite ID, for example [INV-001], so that the creator and the manager can find the thread.

If the file is incomplete or doesn't make sense (a missing sheet, an invitation for a creator who isn't on the list, a creator with no email, or an invitation with no manager email), the manager should be told clearly what's wrong, and nothing should go out to creators.
