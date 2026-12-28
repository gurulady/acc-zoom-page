module.exports = async function calendar(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { type } = req.query || {};

  // ── Schedule Config ────────────────────────────────────────
  const SCHEDULE = {
    weekday: { hour: 19, minute: 0, label: '7:00 pm', joinLabel: '6:50 pm' },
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

  // ── Get next event ─────────────────────────────────────────
  const nextEvent = getNextEventDate();
  const eventDate = nextEvent.date;
  const isSuperSaturday = nextEvent.isSuperSaturday;

  // Calendar starts at join time (10 min before) and ends 1.5 hours after start
  let startUTC, endUTC;
  if (isSuperSaturday) {
    const ss = getSuperSaturdaySAST(eventDate);
    startUTC = new Date(Date.UTC(eventDate.getUTCFullYear(), eventDate.getUTCMonth(), eventDate.getUTCDate(), ss.utcHour, 0, 0));
    startUTC.setUTCMinutes(startUTC.getUTCMinutes() - 10); // 10 min before
    endUTC = new Date(Date.UTC(eventDate.getUTCFullYear(), eventDate.getUTCMonth(), eventDate.getUTCDate(), ss.utcHour, 0, 0));
    endUTC.setUTCMinutes(endUTC.getUTCMinutes() + 90); // 1.5 hours after start
  } else {
    startUTC = new Date(Date.UTC(eventDate.getUTCFullYear(), eventDate.getUTCMonth(), eventDate.getUTCDate(), 17, 0, 0));
    startUTC.setUTCMinutes(startUTC.getUTCMinutes() - 10); // 6:50 pm SAST = 16:50 UTC
    endUTC = new Date(Date.UTC(eventDate.getUTCFullYear(), eventDate.getUTCMonth(), eventDate.getUTCDate(), 18, 30, 0)); // 8:30 pm SAST
  }

  const pad = n => String(n).padStart(2, '0');
  const sy = startUTC.getUTCFullYear();
  const sm = pad(startUTC.getUTCMonth() + 1);
  const sd = pad(startUTC.getUTCDate());
  const sh = pad(startUTC.getUTCHours());
  const smin = pad(startUTC.getUTCMinutes());

  const ey = endUTC.getUTCFullYear();
  const em = pad(endUTC.getUTCMonth() + 1);
  const ed = pad(endUTC.getUTCDate());
  const eh = pad(endUTC.getUTCHours());
  const emin = pad(endUTC.getUTCMinutes());

  const start = `${sy}${sm}${sd}T${sh}${smin}00`;
  const end = `${ey}${em}${ed}T${eh}${emin}00`;

  // ISO format with SAST timezone
  const startIso = `${sy}-${sm}-${sd}T${pad(startUTC.getUTCHours() + 2)}:${smin}:00+02:00`;
  const endIso = `${ey}-${em}-${ed}T${pad(endUTC.getUTCHours() + 2)}:${emin}:00+02:00`;

  const zoomLink = isSuperSaturday ? 'https://BrandSavagePresentation.com' : 'https://us06web.zoom.us/j/8321161036';
  const eventTitle = isSuperSaturday
    ? 'ACC Family Fundraising — SUPER SATURDAY LIVE Presentation'
    : 'ACC Family Fundraising — LIVE Opportunity Presentation';

  const event = {
    title: eventTitle,
    description: `Join Mrs Matilda Cole for the ACC Family Fundraising ${isSuperSaturday ? 'SUPER SATURDAY LIVE' : 'LIVE Opportunity'} Presentation. Discover how YOU Refer, WE Design, and YOU Get Paid in ONE SECOND.\n\n${isSuperSaturday ? 'Super Saturday' : 'Zoom'}: ${zoomLink}`,
    location: isSuperSaturday ? 'Online (BrandSavagePresentation.com)' : 'Zoom (online)',
    start,
    end,
    startIso,
    endIso,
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
UID:acc-zoom-${sy}${sm}${sd}@accprivateschool.com
DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z
END:VEVENT
END:VCALENDAR`;

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="acc-zoom-presentation.ics"');
  return res.end(icsContent);
};
