// 2Wine : fonction "photo". Trouve la photo d'une bouteille sans moteur d'images payant :
// 1. Gemini (recherche Google gratuite) trouve des pages qui présentent ce vin.
// 2. La fonction lit la photo de partage de ces pages (balise og:image).
// 3. La photo est copiée dans le stockage "photos" et gardée en cache pour tout le monde.
// Secret requis : GEMINI_API_KEY. SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const norm = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function timed(url: string, init: RequestInit = {}, ms = 7000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...init, signal: ac.signal, redirect: "follow" }); } finally { clearTimeout(t); }
}

function ogImage(html: string, base: string): string | null {
  const pats = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']twitter:image(?::src)?["']/i,
    /<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i,
  ];
  for (const p of pats) {
    const m = html.match(p);
    if (m) { try { return new URL(m[1].replace(/&amp;/g, "&"), base).href; } catch { /* suivante */ } }
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const sbUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await sbUser.auth.getUser();
    if (!user) return json({ error: "non connecté" }, 401);

    const { nom, domaine = "", appellation = "", millesime = null, force = false } = await req.json();
    if (typeof nom !== "string" || !nom.trim()) return json({ error: "nom manquant" }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const key = [norm(domaine), norm(nom), millesime || "nm"].join("|");

    // Déjà trouvée pour quelqu'un ? On la réutilise.
    const { data: cached } = await admin.from("photo_cache").select("url,source").eq("key", key).maybeSingle();
    if (cached?.url && !force) return json({ url: cached.url, cached: true });

    const gkey = Deno.env.get("GEMINI_API_KEY");
    if (!gkey) return json({ error: "GEMINI_API_KEY manquant" }, 500);
    const label = [domaine, nom, appellation, millesime ? `millésime ${millesime}` : ""].filter(Boolean).join(", ");
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": gkey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `Trouve des pages web (cavistes en ligne, site officiel du domaine, fiches produit) qui montrent une photo de la bouteille de ce vin : ${label}. Donne la liste des adresses des pages produit, une par ligne, en commençant par la plus pertinente.` }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.2 },
      }),
    });
    if (r.status === 429) return json({ error: "quota atteint" }, 429);
    if (!r.ok) return json({ error: "Gemini indisponible" }, 502);
    const g = await r.json();
    const cand = g.candidates?.[0];
    const text = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    const fromText = [...text.matchAll(/https?:\/\/[^\s)\]"'<>]+/g)].map((m) => m[0]);
    const fromSearch = (cand?.groundingMetadata?.groundingChunks ?? []).map((c: { web?: { uri?: string } }) => c.web?.uri).filter(Boolean);
    const skip = (cached?.source && force) ? cached.source : "";
    const pages = [...new Set([...fromText, ...fromSearch])].filter((u) => u !== skip).slice(0, 8) as string[];

    for (const page of pages) {
      try {
        const res = await timed(page, { headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9" } });
        if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) continue;
        const html = (await res.text()).slice(0, 600_000);
        const img = ogImage(html, res.url);
        if (!img || /logo|favicon|placeholder|default/i.test(img)) continue;
        const ir = await timed(img, { headers: { "User-Agent": UA, Referer: res.url } });
        const type = ir.headers.get("content-type") ?? "";
        if (!ir.ok || !/^image\/(jpeg|png|webp)/.test(type)) continue;
        const buf = new Uint8Array(await ir.arrayBuffer());
        if (buf.byteLength < 4_000 || buf.byteLength > 2_500_000) continue;
        const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
        const path = `${crypto.randomUUID()}.${ext}`;
        const up = await admin.storage.from("photos").upload(path, buf, { contentType: type, upsert: true });
        if (up.error) continue;
        const url = admin.storage.from("photos").getPublicUrl(path).data.publicUrl;
        await admin.from("photo_cache").upsert({ key, url, source: res.url });
        return json({ url });
      } catch { /* page suivante */ }
    }
    if (!cached) await admin.from("photo_cache").upsert({ key, url: null, source: null });
    return json({ url: null });
  } catch (e) {
    return json({ error: String(e?.message ?? e) }, 500);
  }
});
