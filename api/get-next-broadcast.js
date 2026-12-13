/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: api/get-next-broadcast.js
Version: 4.3.1
Role: Vercel serverless endpoint fetching the next scheduled TooginTV broadcast
      from Google Calendar using platform environment variables.
Interactions:
  - Called by `js/main.js` (`GET /api/get-next-broadcast`) for the home page
    countdown timer.
  - Reads `GOOGLE_CALENDAR_API_KEY` (or `GOOGLE_API_KEY` / `CALENDAR_API_KEY`)
    and `GOOGLE_CALENDAR_ID` (or `CALENDAR_ID`) from Vercel environment
    variables (never `.env` files).
Dependencies: Node 18+ global `fetch` and `AbortController`.
Layout: api/get-next-broadcast.js
================================================================================
*/

export default async function handler(req, res) {
    if (req.method && req.method !== "GET" && req.method !== "HEAD") {
        res.setHeader("Allow", "GET, HEAD");
        return res.status(405).json({ error: "Method not allowed" });
    }

    const apiKey =
        process.env.GOOGLE_CALENDAR_API_KEY ||
        process.env.GOOGLE_API_KEY ||
        process.env.CALENDAR_API_KEY;
    const calendarId =
        process.env.GOOGLE_CALENDAR_ID ||
        process.env.CALENDAR_ID;

    if (!apiKey || !calendarId) {
        const missing = [];
        if (!apiKey) missing.push("GOOGLE_CALENDAR_API_KEY (or GOOGLE_API_KEY / CALENDAR_API_KEY)");
        if (!calendarId) missing.push("GOOGLE_CALENDAR_ID (or CALENDAR_ID)");
        res.setHeader("Cache-Control", "no-store");
        return res.status(500).json({
            error: "Missing Calendar environment variables",
            missing
        });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
        const nowIso = new Date().toISOString();
        const url =
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events` +
            `?key=${encodeURIComponent(apiKey)}` +
            `&timeMin=${encodeURIComponent(nowIso)}` +
            `&orderBy=startTime&singleEvents=true&maxResults=1`;

        const calendarRes = await fetch(url, { signal: controller.signal });
        if (!calendarRes.ok) {
            let upstreamReason = "";
            try {
                const errJson = await calendarRes.json();
                upstreamReason =
                    (errJson && errJson.error && (errJson.error.message || errJson.error.status)) || "";
            } catch (_) {}
            res.setHeader("Cache-Control", "no-store");
            return res.status(502).json({
                error: "Calendar API Failure",
                upstreamStatus: calendarRes.status,
                upstreamReason: String(upstreamReason).slice(0, 200)
            });
        }
        const data = await calendarRes.json();
        res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");

        const item = Array.isArray(data.items) ? data.items[0] : null;
        if (item && item.start) {
            if (req.method === "HEAD") return res.status(200).end();
            return res.status(200).json({
                title: item.summary || "Toogin Thursday Jam",
                startTime: item.start.dateTime || item.start.date,
                location: item.location || ""
            });
        }
        return res.status(404).json({ error: "No upcoming events" });
    } catch (err) {
        const isAbort = err && err.name === "AbortError";
        res.setHeader("Cache-Control", "no-store");
        return res.status(isAbort ? 504 : 500).json({
            error: isAbort ? "Calendar API Timeout" : "Calendar API Failure"
        });
    } finally {
        clearTimeout(timeout);
    }
}
