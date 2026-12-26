const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
});

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(origin) }
  });
}

function isAllowedYouTubeUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    const allowed = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);
    return allowed.has(host) && (url.pathname.length > 1);
  } catch {
    return false;
  }
}

async function verifyTurnstile(token, secret, ip) {
  const body = new FormData();
  body.append("secret", secret);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body
  });
  const result = await response.json();
  return result.success === true;
}

async function enforceRateLimit(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = `ip:${ip}`;
  const current = Number(await env.RATE_LIMIT.get(key) || "0");
  const limit = Math.max(1, Number(env.MAX_REQUESTS_PER_HOUR || "5"));
  if (current >= limit) return false;
  await env.RATE_LIMIT.put(key, String(current + 1), { expirationTtl: 3600 });
  return true;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.SITE_ORIGIN;
    if (request.method === "OPTIONS") {
      if (origin !== allowedOrigin) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: corsHeaders(allowedOrigin) });
    }
    if (origin !== allowedOrigin) return json({ error: "Origin non autorisée." }, 403, allowedOrigin);
    if (request.method !== "POST" || new URL(request.url).pathname !== "/download") {
      return json({ error: "Route introuvable." }, 404, allowedOrigin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête JSON invalide." }, 400, allowedOrigin);
    }

    const { url, format, quality, turnstileToken } = body || {};
    if (typeof url !== "string" || !isAllowedYouTubeUrl(url)) {
      return json({ error: "URL invalide. Seules les URL YouTube sont acceptées." }, 400, allowedOrigin);
    }
    if (!["video", "audio"].includes(format)) {
      return json({ error: "Format non pris en charge." }, 400, allowedOrigin);
    }
    if (!["360", "480", "720", "1080"].includes(String(quality))) {
      return json({ error: "Qualité non prise en charge." }, 400, allowedOrigin);
    }
    if (typeof turnstileToken !== "string" || !turnstileToken) {
      return json({ error: "Vérification anti-robot manquante." }, 400, allowedOrigin);
    }

    const verified = await verifyTurnstile(turnstileToken, env.TURNSTILE_SECRET, request.headers.get("CF-Connecting-IP"));
    if (!verified) return json({ error: "Vérification anti-robot échouée." }, 403, allowedOrigin);

    if (!(await enforceRateLimit(request, env))) {
      return json({ error: "Limite atteinte : réessaie dans une heure." }, 429, allowedOrigin);
    }

    const apiUrl = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/actions/workflows/${env.WORKFLOW_FILE}/dispatches`;
    const ghResponse = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "yt-dlp-public-web-gateway"
      },
      body: JSON.stringify({
        ref: env.GITHUB_REF,
        inputs: { url, format, quality: String(quality) }
      })
    });

    if (ghResponse.status !== 204) {
      return json({ error: "GitHub n'a pas accepté la demande. Vérifie la configuration du dépôt et du jeton." }, 502, allowedOrigin);
    }

    return json({
      ok: true,
      message: "Demande envoyée à GitHub Actions.",
      actionsUrl: `https://github.com/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/actions`
    }, 202, allowedOrigin);
  }
};
