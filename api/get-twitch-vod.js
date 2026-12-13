/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: api/get-twitch-vod.js
Version: 4.3.1
Role: Vercel serverless endpoint fetching the latest Thursday Twitch VOD archive
      for TooginTV offline embed fallback using platform environment variables.
Interactions:
  - Called by `js/main.js` (`GET /api/get-twitch-vod`) when the live Twitch
    stream is offline.
  - Reads `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, and `TWITCH_BROADCASTER_ID`
    from Vercel environment variables (never `.env` files).
Dependencies: Node 18+ global `fetch`, `AbortController`, `Intl.DateTimeFormat`.
Layout: api/get-twitch-vod.js
================================================================================
*/

let _cachedTwitchToken = "";
let _cachedTwitchTokenExp = 0;

async function getTwitchAppToken(clientId, clientSecret, signal) {
    if (_cachedTwitchToken && Date.now() < _cachedTwitchTokenExp) {
        return _cachedTwitchToken;
    }
    const tokenBody = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "client_credentials"
    });
    const tokenRes = await fetch("https://id.twitch.tv/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: tokenBody.toString(),
        signal
    });
    if (!tokenRes.ok) {
        throw new Error(`Twitch OAuth HTTP ${tokenRes.status}`);
    }
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
        throw new Error("Missing Twitch access token");
    }
    const expiresInSec = Math.max(120, Number(tokenData.expires_in) || 3600);
    _cachedTwitchToken = tokenData.access_token;
    _cachedTwitchTokenExp = Date.now() + (expiresInSec - 60) * 1000;
    return _cachedTwitchToken;
}

export default async function handler(req, res) {
    if (req.method && req.method !== "GET" && req.method !== "HEAD") {
        res.setHeader("Allow", "GET, HEAD");
        return res.status(405).json({ error: "Method not allowed" });
    }

    const clientId = process.env.TWITCH_CLIENT_ID;
    const clientSecret = process.env.TWITCH_CLIENT_SECRET;
    const broadcasterId = process.env.TWITCH_BROADCASTER_ID;
    if (!clientId || !clientSecret || !broadcasterId) {
        res.setHeader("Cache-Control", "no-store");
        return res.status(500).json({ error: "Missing Twitch environment variables" });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
        let accessToken = await getTwitchAppToken(clientId, clientSecret, controller.signal);

        const videoUrl =
            `https://api.twitch.tv/helix/videos?user_id=${encodeURIComponent(broadcasterId)}` +
            `&type=archive&first=20`;
        let videoRes = await fetch(videoUrl, {
            headers: {
                "Client-ID": clientId,
                Authorization: `Bearer ${accessToken}`
            },
            signal: controller.signal
        });
        if (videoRes.status === 401) {
            _cachedTwitchToken = "";
            _cachedTwitchTokenExp = 0;
            accessToken = await getTwitchAppToken(clientId, clientSecret, controller.signal);
            videoRes = await fetch(videoUrl, {
                headers: {
                    "Client-ID": clientId,
                    Authorization: `Bearer ${accessToken}`
                },
                signal: controller.signal
            });
        }
        if (!videoRes.ok) {
            throw new Error(`Twitch Helix HTTP ${videoRes.status}`);
        }
        const videoData = await videoRes.json();
        const videos = Array.isArray(videoData.data) ? videoData.data : [];

        const weekdayFmt = new Intl.DateTimeFormat("en-US", {
            timeZone: "America/Edmonton",
            weekday: "short"
        });

        let thursdayVod = null;
        for (const video of videos) {
            if (weekdayFmt.format(new Date(video.created_at)) === "Thu") {
                thursdayVod = video;
                break;
            }
        }
        const chosen = thursdayVod || videos[0] || null;
        res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");

        if (chosen) {
            if (req.method === "HEAD") return res.status(200).end();
            return res.status(200).json({
                videoId: chosen.id,
                title: chosen.title || "",
                createdAt: chosen.created_at || "",
                isThursday: Boolean(thursdayVod)
            });
        }
        return res.status(404).json({ error: "No Twitch VODs found" });
    } catch (err) {
        const isAbort = err && err.name === "AbortError";
        res.setHeader("Cache-Control", "no-store");
        return res.status(isAbort ? 504 : 500).json({
            error: isAbort ? "Twitch API Timeout" : "Twitch API Failure"
        });
    } finally {
        clearTimeout(timeout);
    }
}
