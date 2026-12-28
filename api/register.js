// ── Brand separation helpers ───────────────────────────────
async function getGCCContact(email, apiKey) {
  try {
    const res = await fetch(`https://api.globalcontrol.io/api/ai/contacts?email=${encodeURIComponent(email)}`, {
      headers: { 'X-API-KEY': apiKey }
    });
    const data = await res.json();
    const contacts = data.data?.contacts || data.data || [];
    return Array.isArray(contacts) ? contacts[0] : contacts;
  } catch (e) { return null; }
}

async function fireTag(contactEmail, tagId, apiKey) {
  try {
    await fetch(`https://api.globalcontrol.io/api/ai/tags/fire-tag/${tagId}`, {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: contactEmail })
    });
  } catch (e) { console.error('Tag fire error:', e.message); }
}

// ── Brand config ────────────────────────────────────────────
const BLOCK_TAGS = ['y2ww-member', 'matilda-member', 'vanuatu-member'];

// ── Click token helper ────────────────────────────────────
const SALT = process.env.TRACK_SALT || 'acc-zoom-track-2026';
function hashToken(email, eventDate) {
  const crypto = require('crypto');
  return crypto.createHmac('sha256', SALT).update(`${email}:${eventDate}`).digest('hex').slice(0, 24);
}

// ── Schedule Config ────────────────────────────────────────
const SCHEDULE = {
  weekday: { hour: 19, minute: 0, joinMinutesBefore: 10 },
  saturday: { usEasternHour: 11, joinMinutesBefore: 10 },
  graceMinutes: 60
};

// ── Timezone Helpers ───────────────────────────────────────
function isUSEasternDST(date) {
  const utcNoon = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12, 0, 0));
  const etStr = utcNoon.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const match = etStr.match(/(\d{2})\/(\d{2})\/(\d{4}), (\d{2}):(\d{2}):(\d{2})/);
  if (!match) return false;
  const [, m, d, y, h, min, s] = match;
  const etDate = new Date(Date.UTC(+y, +m - 1, +d, +h, +min, +s));
  const offsetHours = (utcNoon - etDate) / (1000 * 60 * 60);
  return offsetHours === -4;
}

function getSuperSaturdaySAST(date) {
  const isDST = isUSEasternDST(date);
  const utcHour = isDST ? 15 : 16;
  const sastHour = utcHour + 2;
  const hour12 = sastHour > 12 ? sastHour - 12 : sastHour;
  const ampm = sastHour >= 12 ? 'pm' : 'am';
  return {
    sastHour,
    sastMinute: 0,
    label: `${hour12}:00 ${ampm}`,
    joinLabel: `${hour12 - 1}:50 ${ampm}`,
    utcHour,
    isDST
  };
}

function getSASTWeekdayEventUTC(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 17, 0, 0));
}

function getSASTSuperSaturdayEventUTC(date) {
  const ss = getSuperSaturdaySAST(date);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), ss.utcHour, 0, 0));
}

function getNextEventDate() {
  const now = new Date();
  let candidate = new Date(now);

  for (let i = 0; i < 10; i++) {
    const day = candidate.getUTCDay();
    let eventUTC;
    let isSuperSaturday = false;

    if (day >= 1 && day <= 5) {
      eventUTC = getSASTWeekdayEventUTC(candidate);
    } else if (day === 6) {
      eventUTC = getSASTSuperSaturdayEventUTC(candidate);
      isSuperSaturday = true;
    } else {
      candidate.setUTCDate(candidate.getUTCDate() + 1);
      continue;
    }

    const graceMs = SCHEDULE.graceMinutes * 60 * 1000;
    if (now.getTime() < eventUTC.getTime() + graceMs) {
      return { date: candidate, eventUTC, isSuperSaturday };
    }

    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }

  return { date: candidate, eventUTC: getSASTWeekdayEventUTC(candidate), isSuperSaturday: false };
}

function formatEventDate(date) {
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  return `${days[date.getUTCDay()]}, ${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

// ── Multi-timezone formatter for emails ────────────────────
function formatTimeInZone(utcDate, timeZone) {
  return utcDate.toLocaleString('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).toLowerCase().replace(/\s+/g, ' ');
}

function formatDateInZone(utcDate, timeZone) {
  return utcDate.toLocaleString('en-US', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
}

function getMultiTimezoneTimes(eventUTC) {
  const sastTime = formatTimeInZone(eventUTC, 'Africa/Johannesburg');
  const etTime = formatTimeInZone(eventUTC, 'America/New_York');
  const aestTime = formatTimeInZone(eventUTC, 'Australia/Brisbane');

  const sastDateStr = new Date(eventUTC.toLocaleString('en-US', { timeZone: 'Africa/Johannesburg' })).toDateString();
  const etDateStr = new Date(eventUTC.toLocaleString('en-US', { timeZone: 'America/New_York' })).toDateString();
  const aestDateStr = new Date(eventUTC.toLocaleString('en-US', { timeZone: 'Australia/Brisbane' })).toDateString();

  const sastDate = formatDateInZone(eventUTC, 'Africa/Johannesburg');
  const etDate = formatDateInZone(eventUTC, 'America/New_York');
  const aestDate = formatDateInZone(eventUTC, 'Australia/Brisbane');

  return {
    sast: { time: sastTime, date: sastDate, sameDay: true },
    et: { time: etTime, date: etDate, sameDay: etDateStr === sastDateStr },
    aest: { time: aestTime, date: aestDate, sameDay: aestDateStr === sastDateStr }
  };
}

// ── Main handler ───────────────────────────────────────────
module.exports = async function register(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Please use the registration form.' });
  }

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

  // Dynamic event date
  const nextEvent = getNextEventDate();
  const eventDate = nextEvent.date;
  const isSuperSaturday = nextEvent.isSuperSaturday;
  const eventUTC = nextEvent.eventUTC;
  const eventDateFormatted = formatEventDate(eventDate);
  const eventDateShort = eventDate.toISOString().split('T')[0];

  // Multi-timezone times
  const tz = getMultiTimezoneTimes(eventUTC);

  // Event time strings
  let eventTimeLabel = SCHEDULE.weekday.label;
  let joinTimeLabel = SCHEDULE.weekday.joinLabel;
  let zoomLinkUrl = 'https://us06web.zoom.us/j/8321161036';
  let eventTitle = 'ACC Family Fundraising — LIVE Opportunity Presentation';

  if (isSuperSaturday) {
    const ss = getSuperSaturdaySAST(eventDate);
    eventTimeLabel = ss.label;
    joinTimeLabel = ss.joinLabel;
    zoomLinkUrl = 'https://BrandSavagePresentation.com';
    eventTitle = 'ACC Family Fundraising — SUPER SATURDAY LIVE Presentation';
  }

  // Config
  const API_KEY = process.env.GCC_API_KEY;
  const RESEND_KEY = process.env.RESEND_API_KEY;
  const GOOGLE_WEBHOOK = process.env.GOOGLE_WEBHOOK_URL;
  const ACC_ZOOM_TAG = process.env.ACC_ZOOM_TAG_ID || '6aeec0a5b573553fba905c99';
  const FROM_EMAIL = 'ACC Private School <acc@accprivateschool.com>';
  const REPLY_TO = 'collabswithmatildacole@gmail.com';

  let saved = false;
  let gccSaved = false;
  let emailSent = false;
  let emailError = null;
  let duplicate = false;

  try {
    // ── 1. Check for duplicate in GCC ──────────────────────────
    let existingContact = null;
    if (API_KEY) {
      try {
        existingContact = await getGCCContact(email, API_KEY);
        if (existingContact && existingContact._id) {
          const existingTags = existingContact.tags || [];
          const tagIds = existingTags.map(t => typeof t === 'string' ? t : t._id);
          const hasBlockTag = BLOCK_TAGS.some(bt => tagIds.includes(bt));
          if (hasBlockTag) {
            console.log(`Brand conflict: ${email} belongs to another brand. Skipping tag fire.`);
          }
          const meta = existingContact.meta || [];
          const alreadyRegistered = meta.some(m => m.key === 'acc_zoom_registered' && m.value === eventDateShort);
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
        { key: 'acc_event', value: `zoom-presentation-${eventDateShort}` },
        { key: 'acc_zoom_registered', value: eventDateShort },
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
        if (!duplicate) {
          await fireTag(email, ACC_ZOOM_TAG, API_KEY);
          console.log('Fired ACC Zoom tag for', email);
        }
      } else {
        console.error('GCC save failed:', await contactRes.text());
      }
    }

    // ── 3. Google Sheet webhook ────────────────────────────────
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
            event_date: eventDateShort,
            source: 'acc-zoom-registration-page',
            event: isSuperSaturday ? 'super-saturday-presentation' : 'zoom-presentation'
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
        const clickToken = hashToken(email, eventDateShort);
        const joinUrl = `https://zoom.accprivateschool.com/join?t=${encodeURIComponent(clickToken)}&e=${encodeURIComponent(email)}&d=${encodeURIComponent(eventDateShort)}`;

        const etDayNote = !tz.et.sameDay ? ' (next day)' : '';
        const aestDayNote = !tz.aest.sameDay ? ' (next day)' : '';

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
.time-box .tz-row{color:#1f3f91;font-size:.95rem;margin-top:.35rem}
.time-box .tz-flag{font-size:1.1rem;margin-right:.3rem}
.time-box .join{color:#667085;font-size:.9rem;margin-top:.5rem}
.footer{padding:24px 32px;text-align:center;font-size:.8rem;color:#667085;background:#f8f5eb;border-top:2px solid #e8bd24}
</style></head>
<body>
<div class="container">
<div class="header"><h1>You're registered for the ACC ${isSuperSaturday ? 'SUPER SATURDAY' : 'Live Presentation'}</h1></div>
<div class="body">
<p>Hi ${full_name},</p>
<p>Thank you for registering for our ${isSuperSaturday ? 'SUPER SATURDAY LIVE' : 'LIVE Opportunity Presentation &amp; Training'}.</p>
<div class="time-box">
<strong>${eventDateFormatted}</strong>
<div class="tz-row"><span class="tz-flag">🇿🇦</span><strong>${tz.sast.time}</strong> SAST</div>
<div class="tz-row"><span class="tz-flag">🇺🇸</span><strong>${tz.et.time}</strong> US Eastern${etDayNote}</div>
<div class="tz-row"><span class="tz-flag">🇦🇺</span><strong>${tz.aest.time}</strong> AEST${aestDayNote}</div>
<div class="join">Please join 10 minutes early so you can introduce yourself before we begin</div>
</div>
<p>Click the button below to join the ${isSuperSaturday ? 'Super Saturday presentation' : 'Zoom meeting'}. We'll confirm you're on your way.</p>
<div class="button-wrap"><a href="${joinUrl}" class="button">${isSuperSaturday ? 'Join Super Saturday →' : 'Join Zoom Now →'}</a></div>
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
            subject: `You're registered! ACC ${isSuperSaturday ? 'Super Saturday' : 'Live Presentation'} — ${eventDateFormatted}`,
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

    // ── 5. Fallback notification to Matilda ────────────────────
    if (!saved && !gccSaved) {
      try {
        const emailBody = new URLSearchParams();
        emailBody.append('from', 'ACC Zoom <noreply@m.wereply.com>');
        emailBody.append('to', 'collabswithmatildacole@gmail.com');
        emailBody.append('subject', 'New ACC Zoom Registration (fallback)');
        emailBody.append('text', `New ACC Zoom registration:\n\nName: ${full_name}\nEmail: ${email}\nMobile: ${mobile || 'Not provided'}\nTime: ${now}\n\nEvent: ${eventDateFormatted}\nSAST: ${tz.sast.time}\nUS Eastern: ${tz.et.time}${!tz.et.sameDay ? ' (next day)' : ''}\nAEST: ${tz.aest.time}${!tz.aest.sameDay ? ' (next day)' : ''}${isSuperSaturday ? ' (SUPER SATURDAY)' : ''}`);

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
        zoomLink: zoomLinkUrl,
      });
    }

    const clickToken = hashToken(email, eventDateShort);

    return res.status(200).json({
      success: true,
      message: emailSent
        ? 'Registered! Check your email for the Zoom link.'
        : 'Registered successfully!',
      zoomLink: zoomLinkUrl,
      emailSent,
      gccSaved,
      clickToken,
      eventDate: eventDateShort,
      isSuperSaturday,
    });

  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error. Please try again.' });
  }
};
