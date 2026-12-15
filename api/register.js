module.exports = async function register(req, res) {
  // CORS + cache headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Please use the registration form.' });
  }

  // Parse body (supports both JSON and form-data)
  let fields = {};
  if (typeof req.body === 'string') {
    try {
      fields = JSON.parse(req.body);
    } catch {
      fields = Object.fromEntries(new URLSearchParams(req.body));
    }
  } else if (req.body && typeof req.body === 'object') {
    fields = req.body;
  }

  const clean = k => typeof fields[k] === 'string' ? fields[k].trim() : '';
  const full_name = clean('full_name');
  const email = clean('email').toLowerCase();
  const mobile = clean('mobile');
  const marketing_consent = fields.marketing_consent === 'yes' || fields.marketing_consent === true;

  // Validation
  if (!full_name || full_name.length > 120 || /[\u0000-\u001f]/.test(full_name)) {
    return res.status(400).json({ success: false, error: 'Please enter your full name.' });
  }
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
  }
  if (mobile && (mobile.length > 32 || !mobile.replace(/\D/g, '').match(/^\d{7,16}$/))) {
    return res.status(400).json({ success: false, error: 'Please enter a valid mobile number with country code (e.g. +27 82 123 4567).' });
  }

  const cleanMobile = mobile ? mobile.replace(/\D/g, '') : '';
  const now = new Date().toISOString();

  // Config
  const API_KEY = process.env.GCC_API_KEY;
  const RESEND_KEY = process.env.RESEND_API_KEY;
  const GOOGLE_WEBHOOK = process.env.GOOGLE_WEBHOOK_URL;
  const ACC_ZOOM_TAG = process.env.ACC_ZOOM_TAG_ID || '6aeec0a5b573553fba905c99'; // ACC – Zoom Registered
  const FROM_EMAIL = 'Matilda | ACC Private School <hello@yestowildwealth.com>';
  const REPLY_TO = 'collabswithmatildacole@gmail.com';
  const ZOOM_LINK = 'https://us06web.zoom.us/j/8321161036';

  let saved = false;
  let gccSaved = false;
  let emailSent = false;
  let emailError = null;
  let duplicate = false;

  try {
    // ── 1. Check for duplicate in GCC ──────────────────────────
    if (API_KEY) {
      try {
        const searchRes = await fetch(`https://api.globalcontrol.io/api/ai/contacts?email=${encodeURIComponent(email)}`, {
          headers: { 'X-API-KEY': API_KEY }
        });
        const searchData = await searchRes.json();
        const contacts = searchData.data?.contacts || searchData.data || [];
        const existing = Array.isArray(contacts) ? contacts[0] : contacts;

        if (existing && existing._id) {
          // Check if already registered for this event
          const meta = existing.meta || [];
          const alreadyRegistered = meta.some(m => m.key === 'acc_zoom_registered' && m.value === 'yes');
          if (alreadyRegistered) {
            duplicate = true;
          }
        }
      } catch (e) {
        console.log('Duplicate check error (non-critical):', e.message);
      }
    }

    // ── 2. Save to GCC ─────────────────────────────────────────
    if (API_KEY && !duplicate) {
      const meta = [
        { key: 'acc_campaign', value: 'family-fundraising-pilot' },
        { key: 'acc_event', value: 'zoom-presentation-15-dec-2026' },
        { key: 'acc_zoom_registered', value: 'yes' },
        { key: 'acc_registered_at', value: now },
        { key: 'acc_source', value: 'zoom-registration-page' },
      ];
      if (cleanMobile) meta.push({ key: 'mobile', value: cleanMobile });
      if (marketing_consent) meta.push({ key: 'acc_marketing_consent', value: 'yes' });

      const contactRes = await fetch('https://api.globalcontrol.io/api/ai/contacts', {
        method: 'POST',
        headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName: full_name, email, meta }),
      });

      if (contactRes.ok) {
        gccSaved = true;
        console.log('GCC contact saved:', email);

        // Fire ACC Zoom Registered tag
        try {
          await fetch(`https://api.globalcontrol.io/api/ai/tags/fire-tag/${ACC_ZOOM_TAG}`, {
            method: 'POST',
            headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, firstName: full_name }),
          });
        } catch (tagErr) {
          console.error('Tag fire error:', tagErr.message);
        }
      } else {
        console.error('GCC save failed:', await contactRes.text());
      }
    }

    // ── 3. Google Sheet webhook (preserve existing integration) ─
    if (GOOGLE_WEBHOOK && !duplicate) {
      try {
        await fetch(GOOGLE_WEBHOOK, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name,
            mobile: cleanMobile,
            email,
            registered_at: now,
            source: 'acc-zoom-15-dec-2026',
            event: 'zoom-presentation'
          }),
          signal: AbortSignal.timeout(10000)
        });
        saved = true;
        console.log('Saved to Google Sheet:', email);
      } catch (e) {
        console.log('Google Sheet save failed:', e.message);
      }
    }

    // ── 4. Send confirmation email via Resend ──────────────────
    if (RESEND_KEY && !duplicate) {
      try {
        const confirmHtml = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
body{margin:0;padding:0;background:#f8f5eb;font-family:Georgia,serif;line-height:1.7;color:#172033}
.container{max-width:560px;margin:0 auto;background:#fff}
.header{background:#102454;padding:32px 28px;text-align:center;border-bottom:3px solid #e8bd24}
.header h1{color:#e8bd24;font-size:1.3rem;font-weight:400;margin:0}
.body{padding:36px 32px 40px}
.body p{margin:0 0 18px;font-size:1.05rem}
.button-wrap{text-align:center;margin:32px 0}
.button{display:inline-block;background:#e8bd24;color:#102454!important;text-decoration:none;padding:16px 32px;border-radius:10px;font-weight:700;font-size:1rem;font-family:system-ui,sans-serif}
.time-box{background:#f0f4ff;border:1px solid #d0d8f0;border-radius:10px;padding:20px;margin:24px 0;text-align:center}
.time-box strong{color:#102454;font-size:1.1rem}
.footer{padding:24px 32px;text-align:center;font-size:.8rem;color:#667085;background:#f8f5eb;border-top:2px solid #e8bd24}
</style></head>
<body>
<div class="container">
<div class="header"><h1>You're registered for the ACC Live Presentation</h1></div>
<div class="body">
<p>Hi ${full_name},</p>
<p>Thank you for registering for our LIVE Opportunity Presentation &amp; Training.</p>
<div class="time-box">
<strong>Tuesday, 15 December 2026<br>7:00 pm SAST</strong><br>
<span style="color:#667085">Please join at 6:50 pm</span>
</div>
<p>Join the Zoom meeting using the button below:</p>
<div class="button-wrap"><a href="${ZOOM_LINK}" class="button">Join Zoom Now →</a></div>
<p>We're excited to share how YOU Refer, WE Design, and YOU Get Paid in ONE SECOND.</p>
<p>See you there!<br><strong>Mrs Matilda Cole</strong><br>Founder Director, ACC Private School NPC</p>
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
            subject: 'You\'re registered! ACC Live Presentation — Tuesday 15 Dec at 7pm SAST',
            html: confirmHtml,
            reply_to: REPLY_TO,
          }),
        });

        if (emailRes.ok || emailRes.status === 202) {
          emailSent = true;
          const emailData = await emailRes.json();
          console.log('Confirmation email sent:', emailData.id);
        } else {
          emailError = await emailRes.text();
          console.error('Email failed:', emailRes.status, emailError);
        }
      } catch (err) {
        emailError = err.message;
        console.error('Email error:', err);
      }
    }

    // ── 5. Fallback notification to Matilda if no other save worked ─
    if (!saved && !gccSaved) {
      try {
        const emailBody = new URLSearchParams();
        emailBody.append('from', 'ACC Zoom <noreply@m.wereply.com>');
        emailBody.append('to', 'collabswithmatildacole@gmail.com');
        emailBody.append('subject', 'New ACC Zoom Registration (fallback)');
        emailBody.append('text', `New ACC Zoom registration:\n\nName: ${full_name}\nEmail: ${email}\nMobile: ${mobile || 'Not provided'}\nTime: ${now}\n\nEvent: Tuesday 15 Dec 2026 · 7:00 pm SAST`);

        await fetch('https://api.mailgun.net/v3/m.wereply.com/messages', {
          method: 'POST',
          headers: {
            'Authorization': 'Basic ' + Buffer.from('api:' + (process.env.MAILGUN_API_KEY || '')).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: emailBody.toString(),
          signal: AbortSignal.timeout(10000)
        });
        saved = true;
      } catch (e) {
        console.log('Fallback email failed:', e.message);
      }
    }

    // ── Response ───────────────────────────────────────────────
    if (duplicate) {
      return res.status(200).json({
        success: true,
        message: 'You are already registered for this event! Check your email for the Zoom link.',
        duplicate: true,
        zoomLink: ZOOM_LINK,
      });
    }

    return res.status(200).json({
      success: true,
      message: emailSent
        ? 'Registered! Check your email for the Zoom link.'
        : 'Registered successfully!',
      zoomLink: ZOOM_LINK,
      emailSent,
      gccSaved,
    });

  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error. Please try again.' });
  }
};
