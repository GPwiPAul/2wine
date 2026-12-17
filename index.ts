// 2Wine : fonction "analyse". Reçoit une consigne de l'appli et la transmet à Gemini.
// Secret requis dans Supabase : GEMINI_API_KEY (clé gratuite de Google AI Studio).
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    // Seuls les membres connectés peuvent lancer une analyse.
    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return json({ error: "non connecté" }, 401);

    const { prompt, search, quick } = await req.json();
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 8000) return json({ error: "consigne invalide" }, 400);

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return json({ error: "GEMINI_API_KEY manquant" }, 500);

    // 2.5 Flash : recherche Google gratuite (jusqu'à 500 requêtes/jour). Flash-Lite pour les tâches rapides.
    const model = quick && !search ? "gemini-2.5-flash-lite" : "gemini-2.5-flash";
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3 },
    };
    if (search) body.tools = [{ google_search: {} }];

    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
    });
    if (r.status === 429) return json({ error: "quota atteint, réessayez plus tard" }, 429);
    if (!r.ok) return json({ error: "Gemini : " + (await r.text()).slice(0, 300) }, 502);
    const g = await r.json();
    const cand = g.candidates?.[0];
    const text = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    const sources = (cand?.groundingMetadata?.groundingChunks ?? [])
      .map((c: { web?: { uri?: string; title?: string } }) => c.web)
      .filter((w: { uri?: string } | undefined) => w?.uri)
      .slice(0, 8)
      .map((w: { uri: string; title?: string }) => ({ uri: w.uri, title: w.title ?? "" }));
    return json({ text, sources });
  } catch (e) {
    return json({ error: String(e?.message ?? e) }, 500);
  }
});
