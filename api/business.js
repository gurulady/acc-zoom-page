// ── ACC Business Enquiry Handler ───────────────────────────
// Supports both legacy enquiry form and B-FLOW lead capture.
// ───────────────────────────────────────────────────────────

module.exports = async function business(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Please use the enquiry form.' });
  }

  const body = req.body || {};

  // ══ B-FLOW field mapping ══
  // B-FLOW sends: firstName, surname, email, businessName, mobile, consent
  // Legacy sends: firstName, lastName, businessName, email, phone, interest, notes, updates
  const firstName = (body.firstName || '').trim();
  const lastName = (body.lastName || body.surname || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const businessName = (body.businessName || '').trim();
  const phone = (body.phone || body.mobile || '').trim();
  const interest = (body.interest || 'design').trim();
  const notes = (body.notes || '').trim();
  const updates = !!body.updates;
  const consent = !!body.consent;

  // ══ Validation ══
  const errors = {};

  if (!firstName) {
    errors.firstName = 'Please enter your first name.';
  } else if (firstName.length > 120 || /[\u0000-\u001f]/.test(firstName)) {
    errors.firstName = 'First name appears invalid.';
  }

  if (!lastName) {
    errors.lastName = 'Please enter your surname.';
  } else if (lastName.length > 120 || /[\u0000-\u001f]/.test(lastName)) {
    errors.lastName = 'Surname appears invalid.';
  }

  if (!email) {
    errors.email = 'Please enter your email address.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Please enter a valid email address.';
  }

  // Optional mobile validation — only if provided
  if (phone && !phone.replace(/\D/g, '').match(/^\d{7,16}$/)) {
    errors.phone = 'Please enter a valid mobile number with country code (e.g. +27 82 123 4567).';
  }

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, errors });
  }

  const now = new Date().toISOString();
  const GOOGLE_WEBHOOK = process.env.GOOGLE_WEBHOOK_URL;
  const RESEND_KEY = process.env.RESEND_API_KEY;
  const API_KEY = process.env.GCC_API_KEY;
  const FROM_EMAIL = 'ACC Private School <acc@accprivateschool.com>';
  const REPLY_TO = 'collabswithmatildacole@gmail.com';

  const full_name = `${firstName} ${lastName}`;
  const interestLabel = { design: 'Design', referrals: 'Referrals', both: 'Both' }[interest] || interest;
  const displayBusiness = businessName || 'Not provided';

  let saved = false;
  let emailSent = false;

  // ── 1. Save to Google Sheet ────────────────────────────────
  if (GOOGLE_WEBHOOK) {
    try {
      await fetch(GOOGLE_WEBHOOK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name,
          business_name: displayBusiness,
          email,
          phone: phone || 'Not provided',
          interest: interestLabel,
          notes: notes || 'None',
          updates: updates ? 'Yes' : 'No',
          consent: consent ? 'Yes' : 'No',
          type: 'business-enquiry',
          source: body.source || 'acc-business-campaign',
          campaign: body.campaign || 'business-fundraising',
          submitted_at: now,
        }),
        signal: AbortSignal.timeout(10000)
      });
      saved = true;
      console.log('Business enquiry saved to Sheet:', email);
    } catch (e) {
      console.log('Google Sheet save failed:', e.message);
    }
  }

  // ── 2. Save to GCC ─────────────────────────────────────────
  if (API_KEY) {
    try {
      const meta = [
        { key: 'acc_campaign', value: body.campaign || 'business-fundraising' },
        { key: 'acc_source', value: body.source || 'business-enquiry-page' },
        { key: 'acc_business_enquiry', value: interest },
        { key: 'acc_business_name', value: displayBusiness },
        { key: 'acc_enquired_at', value: now },
      ];
      if (phone) meta.push({ key: 'mobile', value: phone });
      if (notes) meta.push({ key: 'notes', value: notes });
      if (updates) meta.push({ key: 'acc_marketing_consent', value: 'yes' });
      if (consent) meta.push({ key: 'delivery_consent', value: 'yes' });

      await fetch('https://api.globalcontrol.io/api/ai/contacts', {
        method: 'POST',
        headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName, lastName, email, meta }),
      });
      console.log('GCC contact saved:', email);

      // Fire ACC Business Fundraising Enquiry tag
      const BUSINESS_TAG = '6b226acd7c1bd9ab651b822b';
      await fetch(`https://api.globalcontrol.io/api/ai/tags/fire-tag/${BUSINESS_TAG}`, {
        method: 'POST',
        headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      console.log('Fired business tag for', email);
    } catch (e) {
      console.error('GCC save error:', e.message);
    }
  }

  // ── 3. Email notification to Matilda ───────────────────────
  if (RESEND_KEY) {
    try {
      const notifyHtml = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
body{margin:0;padding:0;background:#f8f5eb;font-family:Georgia,serif;line-height:1.7;color:#172033}
.container{max-width:600px;margin:0 auto;padding:2rem 1.5rem}
.header{background:#102454;color:#fff;padding:1.5rem;text-align:center;border-bottom:3px solid #e8bd24}
.header h1{margin:0;font-size:1.3rem}
.content{background:#fff;padding:1.5rem;border-radius:0 0 12px 12px;box-shadow:0 2px 12px rgba(0,0,0,.06)}
.field{margin-bottom:1rem}
.field-label{font-weight:700;color:#102454;font-size:.9rem}
.field-value{margin-top:.25rem;font-size:1rem}
.footer{margin-top:1.5rem;font-size:.85rem;color:#64748b;text-align:center}
</style></head>
<body>
<div class="container">
  <div class="header"><h1>💼 New ACC Business Enquiry</h1></div>
  <div class="content">
    <div class="field"><div class="field-label">Name</div><div class="field-value">${full_name}</div></div>
    <div class="field"><div class="field-label">Business</div><div class="field-value">${displayBusiness}</div></div>
    <div class="field"><div class="field-label">Email</div><div class="field-value">${email}</div></div>
    <div class="field"><div class="field-label">Phone</div><div class="field-value">${phone || 'Not provided'}</div></div>
    <div class="field"><div class="field-label">Interest</div><div class="field-value">${interestLabel}</div></div>
    <div class="field"><div class="field-label">Notes</div><div class="field-value">${notes || 'None'}</div></div>
    <div class="field"><div class="field-label">Consent</div><div class="field-value">${consent ? 'Yes' : 'No'}</div></div>
    <div class="field"><div class="field-label">Submitted</div><div class="field-value">${now}</div></div>
  </div>
  <div class="footer">ACC Business Fundraising Campaign · Businesses with Heart</div>
</div>
</body></html>`;

      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: FROM_EMAIL,
          to: REPLY_TO,
          reply_to: email,
          subject: `💼 New ACC Business Enquiry — ${displayBusiness} (${interestLabel})`,
          html: notifyHtml,
        }),
        signal: AbortSignal.timeout(15000)
      });
      emailSent = true;
      console.log('Notification email sent for', email);
    } catch (e) {
      console.error('Email send failed:', e.message);
    }
  }

  res.status(200).json({
    success: true,
    message: "Request sent! We'll be in touch within 24 hours.",
    saved,
    emailSent
  });
};
