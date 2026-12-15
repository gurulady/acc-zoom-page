module.exports = async function calendar(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { type } = req.query || {};

  const event = {
    title: 'ACC Family Fundraising — LIVE Opportunity Presentation',
    description: 'Join Mrs Matilda Cole and Bob Reina for the ACC Family Fundraising LIVE Opportunity Presentation. Discover how YOU Refer, WE Design, and YOU Get Paid in ONE SECOND.\n\nZoom: https://us06web.zoom.us/j/8321161036',
    location: 'Zoom (online)',
    start: '20261215T185000',
    end: '20261215T203000',
    startIso: '2026-12-15T18:50:00+02:00',
    endIso: '2026-12-15T20:30:00+02:00',
    tz: 'Africa/Johannesburg',
  };

  // Google Calendar
  if (type === 'google') {
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: event.title,
      dates: `${event.start}/${event.end}`,
      details: event.description,
      location: event.location,
    });
    res.setHeader('Location', `https://calendar.google.com/calendar/render?${params.toString()}`);
    return res.status(302).end();
  }

  // Outlook / Office 365
  if (type === 'outlook') {
    const params = new URLSearchParams({
      subject: event.title,
      body: event.description,
      startdt: event.startIso,
      enddt: event.endIso,
      location: event.location,
    });
    res.setHeader('Location', `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`);
    return res.status(302).end();
  }

  // Yahoo Calendar
  if (type === 'yahoo') {
    const duration = '0130'; // 1 hour 30 minutes
    const params = new URLSearchParams({
      v: '60',
      title: event.title,
      st: event.start,
      dur: duration,
      desc: event.description,
      in_loc: event.location,
    });
    res.setHeader('Location', `https://calendar.yahoo.com/?v=60&view=d&type=20&${params.toString()}`);
    return res.status(302).end();
  }

  // Apple / Generic .ics (default)
  const icsContent = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//ACC Private School NPC//Zoom Presentation//EN
CALSCALE:GREGORIAN
METHOD:PUBLISH
BEGIN:VEVENT
DTSTART;TZID=${event.tz}:${event.start}
DTEND;TZID=${event.tz}:${event.end}
SUMMARY:${event.title}
DESCRIPTION:${event.description.replace(/\n/g, '\\n')}
LOCATION:${event.location}
UID:acc-zoom-2026-12-15@accprivateschool.com
DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z
END:VEVENT
END:VCALENDAR`;

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="acc-zoom-presentation.ics"');
  return res.end(icsContent);
};
