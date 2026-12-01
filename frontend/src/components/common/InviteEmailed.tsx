export type Emailed = 'sent' | 'not-configured' | 'failed' | undefined;

/** Whether an invitation went by email (29 Nov 2026 review, item 12). The
 * link is shown either way, to copy and share (e.g. on WhatsApp). */
export function inviteEmailedText(emailed: Emailed, email?: string) {
  if (emailed === 'sent') return `Emailed to ${email ?? 'them'}. You can also copy the link below and share it. It works for 7 days.`;
  if (emailed === 'failed') return `The email to ${email ?? 'them'} could not be sent. Copy the link below and share it (e.g. on WhatsApp). It works for 7 days.`;
  return `Email isn't set up on the platform yet, so copy this link and send it to ${email ?? 'them'} (e.g. on WhatsApp). It works for 7 days.`;
}
