// 2Wine : branchement sur Supabase (comptes, caves, analyses Gemini, photos).
// Ce fichier remplace les services de Claude par les vôtres. Rien à modifier ici.
(function () {
  const C = window.APP_CONFIG || {};
  if (!window.supabase || !C.SUPABASE_URL || C.SUPABASE_URL.includes("VOTRE-PROJET")) {
    document.addEventListener("DOMContentLoaded", () => {
      document.body.insertAdjacentHTML("afterbegin",
        '<div style="padding:16px;background:#b23a2e;color:#fff;font:15px system-ui">Configuration incomplète : remplissez config.js (URL et clé Supabase).</div>');
    });
    return;
  }
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.sb = sb;

  let resolveSession;
  const sessionP = new Promise(r => (resolveSession = r));
  const uid = async () => (await sessionP).user.id;

  /* ---------- écran de connexion ---------- */
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function showLogin() {
    if (document.getElementById("login")) return;
    const el = document.createElement("div");
    el.id = "login";
    el.innerHTML = `<form class="box" novalidate>
      <h1><svg viewBox="0 0 40 48" width="30" height="36" aria-hidden="true"><path d="M20 9c0-4 2-7 5-8" stroke="#7b5a3a" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M21 8c4-6 13-6 16-2-5 3-11 4-16 2z" fill="#6f9c63"/><g fill="#d4561c"><circle cx="11" cy="15" r="5.5"/><circle cx="21" cy="14" r="5.5"/><circle cx="31" cy="15" r="5.5"/><circle cx="16" cy="24" r="5.5"/><circle cx="26" cy="24" r="5.5"/><circle cx="21" cy="33" r="5.5"/><circle cx="21" cy="42" r="5"/></g></svg>2Wine</h1>
      <p id="lgMsg">Entrez votre e-mail pour recevoir un code de connexion.</p>
      <input id="lgEmail" type="email" autocomplete="email" inputmode="email" placeholder="vous@exemple.fr" required>
      <input id="lgCode" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="Code reçu par e-mail" hidden>
      <button class="btn" id="lgBtn" type="submit">Recevoir le code</button>
      <div class="err" id="lgErr" role="alert"></div>
    </form>`;
    document.body.appendChild(el);
    const f = el.querySelector("form"), email = el.querySelector("#lgEmail"), code = el.querySelector("#lgCode"),
      btn = el.querySelector("#lgBtn"), err = el.querySelector("#lgErr"), msg = el.querySelector("#lgMsg");
    let step = 1;
    f.addEventListener("submit", async e => {
      e.preventDefault(); err.textContent = ""; btn.disabled = true;
      try {
        if (step === 1) {
          const v = email.value.trim();
          if (!/^\S+@\S+\.\S+$/.test(v)) throw new Error("Adresse e-mail invalide.");
          const { error } = await sb.auth.signInWithOtp({ email: v, options: { emailRedirectTo: location.origin + location.pathname } });
          if (error) throw error;
          step = 2; code.hidden = false; code.focus();
          msg.innerHTML = `Un e-mail a été envoyé à <b>${esc(v)}</b>. Tapez le code reçu, ou touchez le lien de l'e-mail.`;
          btn.textContent = "Se connecter";
        } else {
          const { error } = await sb.auth.verifyOtp({ email: email.value.trim(), token: code.value.trim(), type: "email" });
          if (error) throw error;
        }
      } catch (x) {
        err.textContent = /rate|limit/i.test(x.message || "") ? "Trop de demandes. Réessayez dans quelques minutes." :
          /signups? not allowed|not allowed/i.test(x.message || "") ? "Cette adresse n'a pas été invitée." :
          (x.message || "Erreur. Réessayez.");
      }
      btn.disabled = false;
    });
  }
  function hideLogin() { document.getElementById("login")?.remove(); }

  sb.auth.onAuthStateChange((ev, s) => {
    if (s) { hideLogin(); resolveSession(s); }
    if (ev === "SIGNED_OUT") location.reload();
  });
  sb.auth.getSession().then(({ data }) => {
    if (data.session) resolveSession(data.session);
    else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", showLogin);
    else showLogin();
  });
  window.appSignOut = () => sb.auth.signOut();

  /* ---------- stockage des caves ---------- */
  const db = {
    collection() {
      return {
        doc(id) {
          return {
            set: async data => {
              const { error } = await sb.from("bottles").upsert({ user_id: await uid(), id, data, updated_at: new Date().toISOString() });
              if (error) throw error;
            },
            delete: async () => {
              const { error } = await sb.from("bottles").delete().eq("user_id", await uid()).eq("id", id);
              if (error) throw error;
            }
          };
        },
        onSnapshot(cb, onErr) {
          const load = async () => {
            await sessionP;
            const { data, error } = await sb.from("bottles").select("id,data");
            if (error) { onErr && onErr(error); return; }
            cb({ docs: data.map(r => ({ id: r.id, data: () => r.data })) });
          };
          load();
          document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
          return () => {};
        }
      };
    }
  };
  const user = { id: uid };

  /* ---------- analyses (Gemini, via la fonction "analyse") ---------- */
  async function callAnalyse(input, opts) {
    await sessionP;
    const prompt = typeof input === "string" ? input : (input.at(-1) || {}).content || "";
    const { data, error } = await sb.functions.invoke("analyse", {
      body: { prompt, search: !!opts.webSearch, quick: opts.modelTier === "quick" }
    });
    if (opts.signal && opts.signal.aborted) throw new DOMException("aborted", "AbortError");
    if (error) {
      let status = error.context && error.context.status;
      const e = new Error(error.message || "erreur");
      e.code = status === 429 ? "rate_limited" : status === 401 ? "not_granted" : "error";
      throw e;
    }
    return data || {};
  }
  function parseJSON(t) {
    t = String(t || "").replace(/```(?:json)?/g, "");
    const a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b < a) throw new Error("Réponse illisible");
    return JSON.parse(t.slice(a, b + 1));
  }
  const sample = async (input, opts = {}) => {
    const r = await callAnalyse(input, opts);
    const text = r.text || "";
    opts.onText && opts.onText({ text, delta: text });
    return { text, truncated: false, sources: (r.sources || []).map(s => ({ url: s.uri, title: s.title })) };
  };
  sample.json = async (input, opts = {}) => {
    const r = await callAnalyse(input, opts);
    const o = parseJSON(r.text);
    if (o && typeof o === "object" && !Array.isArray(o) && opts.webSearch && (r.sources || []).length)
      o.sources = r.sources.slice(0, 5).map(s => ({ titre: s.title || "source", url: s.uri }));
    return o;
  };
  sample.limits = async () => ({ webSearch: true, images: false });

  /* ---------- photos (fonction "photo") ---------- */
  window.findPhoto = async b => {
    await sessionP;
    const { data, error } = await sb.functions.invoke("photo", { body: b });
    if (error) throw error;
    return data && data.url ? data.url : null;
  };

  window.claude = { use: async name => ({ db, user, sample }[name] || null) };
})();
