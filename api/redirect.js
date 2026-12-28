// ── Server-side subdomain redirect ────────────────────────
// Checks the Host header and redirects business subdomain
// ───────────────────────────────────────────────────────────

module.exports = async function redirect(req, res) {
  const host = req.headers.host || req.headers['x-forwarded-host'] || '';
  
  // If business subdomain, redirect to business page
  if (host === 'business.accprivateschool.com') {
    res.setHeader('Location', '/business.html');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(302).end();
  }
  
  // For all other domains, return 404 so the static file is served instead
  return res.status(404).end();
};
