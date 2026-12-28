const crypto = require('crypto');

const SALT = process.env.TRACK_SALT || 'acc-zoom-track-2026';

function hashToken(email, eventDate) {
  return crypto.createHmac('sha256', SALT).update(`${email}:${eventDate}`).digest('hex').slice(0, 24);
}

function isSuperSaturday(eventDateStr) {
  // eventDateStr format: YYYY-MM-DD
  const [y, m, d] = eventDateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCDay() === 6; // Saturday
}

module.exports = async function track(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();

  // GET returns the current click status (for the join page to check)
  if (req.method === 'GET') {
    const { token, email, event } = req.query || {};
    if (!token || !email || !event) {
      return res.status(400).json({ valid: false });
    }
    const expected = hashToken(email, event);
    if (token !== expected) {
      return res.status(400).json({ valid: false });
    }
    return res.status(200).json({ valid: true });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { token, email, event } = req.body || {};
  if (!token || !email || !event) {
    return res.status(400).json({ success: false, error: 'Missing tracking data' });
  }

  const expected = hashToken(email, event);
  if (token !== expected) {
    return res.status(400).json({ success: false, error: 'Invalid token' });
  }

  const API_KEY = process.env.GCC_API_KEY;
  const now = new Date().toISOString();

  // ── Record click in GCC meta ───────────────────────────────
  let recorded = false;
  if (API_KEY) {
    try {
      const checkRes = await fetch(`https://api.globalcontrol.io/api/ai/contacts?email=${encodeURIComponent(email)}`, {
        headers: { 'X-API-KEY': API_KEY }
      });
      const checkData = await checkRes.json();
      const contacts = checkData.data?.contacts || checkData.data || [];
      const contact = Array.isArray(contacts) ? contacts[0] : contacts;

      if (contact && contact._id) {
        const meta = contact.meta || [];
        const clickKey = `acc_zoom_click_${event}`;
        const alreadyClicked = meta.some(m => m.key === clickKey);

        if (!alreadyClicked) {
          const newMeta = meta.filter(m => m.key !== clickKey);
          newMeta.push({ key: clickKey, value: now });

          await fetch('https://api.globalcontrol.io/api/ai/contacts', {
            method: 'POST',
            headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, meta: newMeta }),
          });

          const ACC_JOIN_TAG = '6b22325541239fb5fd209b4a';
          await fetch(`https://api.globalcontrol.io/api/ai/tags/fire-tag/${ACC_JOIN_TAG}`, {
            method: 'POST',
            headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });

          console.log(`Zoom click recorded for ${email} on ${event}`);
        } else {
          console.log(`Zoom click already recorded for ${email} on ${event}`);
        }
        recorded = true;
      }
    } catch (e) {
      console.error('GCC click record error:', e.message);
    }
  }

  // Determine redirect based on event date
  const isSat = isSuperSaturday(event);
  const redirect = isSat
    ? 'https://BrandSavagePresentation.com'
    : 'https://us06web.zoom.us/j/8321161036';

  return res.status(200).json({
    success: true,
    recorded,
    redirect,
    isSuperSaturday: isSat,
  });
};
