module.exports = async function book(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Please use the booking form.' });
  }

  const body = req.body || {};
  const full_name = (body.full_name || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const mobile = (body.mobile || '').trim();
  const topic = body.topic || '';
  const preferred_time = body.preferred_time || '';
  const notes = (body.notes || '').trim();

  if (!full_name || !email || !topic || !preferred_time) {
    return res.status(400).json({ success: false, error: 'Please fill in all required fields.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
  }

  const now = new Date().toISOString();
  const GOOGLE_WEBHOOK = process.env.GOOGLE_WEBHOOK_URL;
  const RESEND_KEY = process.env.RESEND_API_KEY;
  const FROM_EMAIL = 'ACC Private School <acc@accprivateschool.com>';
  const REPLY_TO = 'collabswithmatildacole@gmail.com';

  let saved = false;
  let emailSent = false;

  // ── 1. Send to Google Sheet ────────────────────────────────
  if (GOOGLE_WEBHOOK) {
    try {
      await fetch(GOOGLE_WEBHOOK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name,
          email,
          mobile: mobile || 'Not provided',
          topic,
          preferred_time,
          notes: notes || 'None',
          type: 'booking-request',
          source: 'acc-zoom-follow-up',
          submitted_at: now,
        }),
        signal: AbortSignal.timeout(10000)
      });
      saved = true;
    } catch (e) {
      console.log('Google Sheet save failed:', e.message);
    }
  }

  // ── 2. Notify Matilda via Resend ───────────────────────────
  if (RESEND_KEY) {
    try {
      const topicLabels = {
        'missed-presentation': 'Missed presentation',
        'question': 'Question about opportunity',
        'next-steps': 'Ready for next steps',
        'other': 'Other',
      };
      const timeLabels = {
        'morning': 'Morning (9am–12pm)',
        'afternoon': 'Afternoon (12pm–3pm)',
        'evening': 'Evening (3pm–6pm)',
      };

      const notifyHtml = `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f8f5eb;font-family:Georgia,serif;color:#172033">
<div style="max-width:560px;margin:0 auto;background:#fff">
<div style="background:#102454;padding:24px;text-align:center;border-bottom:3px solid #e8bd24">
<h1 style="color:#e8bd24;font-size:1.2rem;font-weight:400;margin:0">New booking request</h1>
</div>
<div style="padding:28px">
<p style="margin:0 0 12px"><strong>Name:</strong> ${full_name}</p>
<p style="margin:0 0 12px"><strong>Email:</strong> ${email}</p>
<p style="margin:0 0 12px"><strong>Mobile:</strong> ${mobile || 'Not provided'}</p>
<p style="margin:0 0 12px"><strong>Topic:</strong> ${topicLabels[topic] || topic}</p>
<p style="margin:0 0 12px"><strong>Preferred time:</strong> ${timeLabels[preferred_time] || preferred_time}</p>
<p style="margin:0 0 12px"><strong>Notes:</strong> ${notes || 'None'}</p>
<p style="margin:0 0 12px"><strong>Submitted:</strong> ${now}</p>
</div>
</div>
</body></html>`;

      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: FROM_EMAIL,
          to: [REPLY_TO],
          subject: `Booking request: ${full_name} — ${topicLabels[topic] || topic}`,
          html: notifyHtml,
          reply_to: email,
        }),
      });

      if (emailRes.ok || emailRes.status === 202) {
        emailSent = true;
        const emailData = await emailRes.json();
        console.log('Booking notification sent:', emailData.id);
      }
    } catch (err) {
      console.error('Booking notification error:', err);
    }
  }

  return res.status(200).json({
    success: true,
    message: emailSent
      ? 'Request sent! We\'ll confirm your slot within 24 hours.'
      : 'Request sent! We\'ll be in touch soon.',
    saved,
    emailSent,
  });
};
