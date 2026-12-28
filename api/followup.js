// ── Post-event follow-up ───────────────────────────────────
// Trigger this after the event ends. It sends one follow-up email
// to each registration that has a recorded Zoom join click.
//
// Usage: POST /api/followup
// Body: { eventDate: "2026-12-16", dryRun: true }
// Set dryRun:false to actually send.
//
// Required env vars:
//   RESEND_API_KEY, GCC_API_KEY, ACC_FOLLOWUP_TAG_ID
// ───────────────────────────────────────────────────────────

const SALT = process.env.TRACK_SALT || 'acc-zoom-track-2026';
const EVENT_HOUR = 19;
const EVENT_MINUTE = 0;
const TZ_OFFSET = 2;
const GRACE_MINUTES = 60;

function getEventEndUtc(eventDateStr) {
  // eventDateStr = "2026-12-16"
  const [y, m, d] = eventDateStr.split('-').map(Number);
  // Event ends at 20:30 SAST = 18:30 UTC
  return new Date(Date.UTC(y, m - 1, d, 20, 30, 0, 0));
}

module.exports = async function followup(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' });
  }

  const { eventDate, dryRun = true } = req.body || {};
  if (!eventDate || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    return res.status(400).json({ error: 'eventDate required (YYYY-MM-DD)' });
  }

  const eventEnd = getEventEndUtc(eventDate);
  const now = new Date();
  if (now < eventEnd) {
    return res.status(400).json({
      error: 'Event has not ended yet.',
      eventEnd: eventEnd.toISOString(),
      now: now.toISOString(),
    });
  }

  const API_KEY = process.env.GCC_API_KEY;
  const RESEND_KEY = process.env.RESEND_API_KEY;
  const ACC_FOLLOWUP_TAG = process.env.ACC_FOLLOWUP_TAG_ID || '';
  const FROM_EMAIL = 'ACC Private School <acc@accprivateschool.com>';
  const REPLY_TO = 'collabswithmatildacole@gmail.com';
  const BOOKING_URL = 'https://zoom.accprivateschool.com/book.html';

  if (!API_KEY) {
    return res.status(500).json({ error: 'GCC_API_KEY not configured' });
  }
  if (!RESEND_KEY) {
    return res.status(500).json({ error: 'RESEND_API_KEY not configured' });
  }

  const results = {
    eventDate,
    dryRun,
    eventEnd: eventEnd.toISOString(),
    checked: 0,
    eligible: 0,
    skippedAlreadySent: 0,
    skippedNoClick: 0,
    sent: 0,
    failed: 0,
    errors: [],
  };

  try {
    // We can't easily query all contacts by meta from GCC without pagination.
    // Instead, this endpoint expects a list of emails to process,
    // or we can fetch contacts by tag and filter.
    // For now, fetch contacts with the ACC Zoom Registered tag for this event.
    const ACC_ZOOM_TAG = '6aeec0a5b573553fba905c99';

    // Fetch contacts by tag (GCC supports this)
    const tagRes = await fetch(`https://api.globalcontrol.io/api/ai/tags/${ACC_ZOOM_TAG}/contacts`, {
      headers: { 'X-API-KEY': API_KEY },
    });

    if (!tagRes.ok) {
      const errText = await tagRes.text();
      return res.status(500).json({ error: 'Failed to fetch contacts by tag', details: errText });
    }

    const tagData = await tagRes.json();
    const contacts = tagData.data?.contacts || tagData.data || [];
    results.checked = contacts.length;

    for (const contact of contacts) {
      const email = contact.email;
      const firstName = contact.firstName || 'there';
      const meta = contact.meta || [];

      // Check registered for this specific event
      const regDate = meta.find(m => m.key === 'acc_zoom_registered')?.value;
      if (regDate !== eventDate) continue;

      // Check click recorded
      const clickKey = `acc_zoom_click_${eventDate}`;
      const clickMeta = meta.find(m => m.key === clickKey);
      if (!clickMeta) {
        results.skippedNoClick++;
        continue;
      }

      // Check already sent
      const sentKey = `acc_followup_sent_${eventDate}`;
      const alreadySent = meta.find(m => m.key === sentKey);
      if (alreadySent) {
        results.skippedAlreadySent++;
        continue;
      }

      results.eligible++;

      if (dryRun) {
        console.log(`[DRY RUN] Would send to ${email}`);
        continue;
      }

      // Send follow-up email
      try {
        const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
body{margin:0;padding:0;background:#f8f5eb;font-family:Georgia,serif;line-height:1.7;color:#172033}
.container{max-width:560px;margin:0 auto;background:#fff}
.header{background:#102454;padding:32px 28px;text-align:center;border-bottom:3px solid #e8bd24}
.header h1{color:#e8bd24;font-size:1.2rem;font-weight:400;margin:0}
.body{padding:36px 32px 40px}
.body p{margin:0 0 18px;font-size:1.05rem}
.button-wrap{text-align:center;margin:32px 0}
.button{display:inline-block;background:#e8bd24;color:#102454!important;text-decoration:none;padding:16px 32px;border-radius:10px;font-weight:700;font-size:1rem;font-family:system-ui,sans-serif}
.footer{padding:24px 32px;text-align:center;font-size:.8rem;color:#667085;background:#f8f5eb;border-top:2px solid #e8bd24}
</style></head>
<body>
<div class="container">
<div class="header"><h1>Did you manage to join us on Zoom? 💙</h1></div>
<div class="body">
<p>Hi ${firstName},</p>
<p>Thank you for registering for our ACC Family Fundraising overview. Did you manage to join us?</p>
<p>If you joined and have a question, I'd be happy to talk it through. If you had trouble getting in or missed the presentation, just reply and I'll help you catch up.</p>
<div class="button-wrap"><a href="${BOOKING_URL}" class="button">Book a quick 10-minute call</a></div>
<p>You're also welcome to reply with your question or a time that suits you.</p>
<p>Warm regards,<br><strong>Mrs Matilda Cole</strong><br>Founder Director, ACC Private School NPC</p>
</div>
<div class="footer"><p>© ACC Private School NPC · Bloemfontein, South Africa</p></div>
</div>
</body></html>`;

        const emailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: FROM_EMAIL,
            to: [email],
            subject: 'Did you manage to join us on Zoom? 💙',
            html,
            reply_to: REPLY_TO,
          }),
        });

        if (emailRes.ok || emailRes.status === 202) {
          const emailData = await emailRes.json();
          results.sent++;

          // Record sent in GCC
          const newMeta = meta.filter(m => m.key !== sentKey);
          newMeta.push({ key: sentKey, value: new Date().toISOString() });
          await fetch('https://api.globalcontrol.io/api/ai/contacts', {
            method: 'POST',
            headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, meta: newMeta }),
          });

          // Fire Fundraise Introduction letter tag (provider accepted)
          const ACC_INTRO_TAG = '6b22331d7c1bd9ab651a77f9';
          await fetch(`https://api.globalcontrol.io/api/ai/tags/fire-tag/${ACC_INTRO_TAG}`, {
            method: 'POST',
            headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });

          console.log(`Follow-up sent to ${email}, ID: ${emailData.id}`);
        } else {
          const errText = await emailRes.text();
          results.failed++;
          results.errors.push({ email, error: `Resend ${emailRes.status}: ${errText}` });
        }
      } catch (err) {
        results.failed++;
        results.errors.push({ email, error: err.message });
      }
    }

    return res.status(200).json(results);

  } catch (error) {
    console.error('Follow-up error:', error);
    return res.status(500).json({ error: error.message });
  }
};
