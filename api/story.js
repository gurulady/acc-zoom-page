// ── Bakery story click tracker ─────────────────────────────
// Records "How it works clicked on zoom" tag when a registered
// contact clicks the bakery story link from the confirmation page.
// ───────────────────────────────────────────────────────────

module.exports = async function story(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');

  const { email, event } = req.query || {};
  const ACC_STORY_TAG = '6b2232c941239fb5fd209c08'; // How it works clicked on zoom
  const API_KEY = process.env.GCC_API_KEY;

  // If email and event provided, record the tag
  if (email && event && API_KEY) {
    try {
      // Check if already recorded
      const checkRes = await fetch(`https://api.globalcontrol.io/api/ai/contacts?email=${encodeURIComponent(email)}`, {
        headers: { 'X-API-KEY': API_KEY }
      });
      const checkData = await checkRes.json();
      const contacts = checkData.data?.contacts || checkData.data || [];
      const contact = Array.isArray(contacts) ? contacts[0] : contacts;

      if (contact && contact._id) {
        const meta = contact.meta || [];
        const storyKey = `acc_story_click_${event}`;
        const alreadyClicked = meta.some(m => m.key === storyKey);

        if (!alreadyClicked) {
          // Record click
          const newMeta = meta.filter(m => m.key !== storyKey);
          newMeta.push({ key: storyKey, value: new Date().toISOString() });
          await fetch('https://api.globalcontrol.io/api/ai/contacts', {
            method: 'POST',
            headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, meta: newMeta }),
          });

          // Fire tag
          await fetch(`https://api.globalcontrol.io/api/ai/tags/fire-tag/${ACC_STORY_TAG}`, {
            method: 'POST',
            headers: { 'X-API-KEY': API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });

          console.log(`Story click recorded for ${email} on ${event}`);
        }
      }
    } catch (e) {
      console.error('Story click tracking error:', e.message);
    }
  }

  // Always redirect to the story
  res.setHeader('Location', 'https://acc-family-fundraising.vercel.app#story');
  return res.status(302).end();
};
