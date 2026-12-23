import express from "express";
import rateLimit from "express-rate-limit";

const app = express();
const PORT = process.env.PORT || 3000;
const PLACE_ID = "107778070777162"; // Steal An Egg
app.disable("x-powered-by");

// The browser only talks to this same-origin server.
// This endpoint is fixed to Roblox's public-server listing; arbitrary proxy URLs are not accepted.
app.use("/api/", rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Trop de requêtes. Attends une minute puis réessaie." }
}));

let cached = null;
let cachedAt = 0;
const CACHE_MS = 12_000;

app.get("/api/servers", async (req, res) => {
  const limit = String(req.query.limit || "100");
  const sortOrder = String(req.query.sortOrder || "Asc");
  const excludeFullGames = String(req.query.excludeFullGames || "false");
  const cursor = req.query.cursor ? String(req.query.cursor) : "";

  if (!["10", "25", "50", "100"].includes(limit)) {
    return res.status(400).json({ error: "Paramètre limit invalide." });
  }
  if (!["Asc", "Desc"].includes(sortOrder)) {
    return res.status(400).json({ error: "Paramètre sortOrder invalide." });
  }
  if (!["true", "false"].includes(excludeFullGames)) {
    return res.status(400).json({ error: "Paramètre excludeFullGames invalide." });
  }
  if (cursor.length > 1024) {
    return res.status(400).json({ error: "Curseur trop long." });
  }

  const cacheKey = `${limit}|${sortOrder}|${excludeFullGames}|${cursor}`;
  if (cached && cached.key === cacheKey && Date.now() - cachedAt < CACHE_MS) {
    return res.json(cached.data);
  }

  const upstream = new URL(`https://games.roblox.com/v1/games/${PLACE_ID}/servers/Public`);
  upstream.searchParams.set("limit", limit);
  upstream.searchParams.set("sortOrder", sortOrder);
  upstream.searchParams.set("excludeFullGames", excludeFullGames);
  if (cursor) upstream.searchParams.set("cursor", cursor);

  try {
    const response = await fetch(upstream, {
      headers: { "Accept": "application/json", "User-Agent": "StealAnEggRadar/1.1" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      return res.status(502).json({ error: `Roblox a répondu avec le statut ${response.status}.` });
    }
    const data = await response.json();
    if (!Array.isArray(data.data)) {
      return res.status(502).json({ error: "Réponse inattendue de Roblox." });
    }
    cached = { key: cacheKey, data };
    cachedAt = Date.now();
    res.set("Cache-Control", "no-store");
    return res.json(data);
  } catch {
    return res.status(502).json({ error: "Impossible de joindre Roblox pour le moment." });
  }
});

app.use(express.static("public"));
app.get("*", (_req, res) => res.sendFile(process.cwd() + "/public/index.html"));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Steal An Egg Radar listening on port ${PORT}`);
});
