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

  /* ---------- écran de connexion (e-mail + mot de passe) ---------- */
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function showLogin() {
    if (document.getElementById("login")) return;
    const el = document.createElement("div");
    el.id = "login";
    el.innerHTML = `<form class="box" novalidate>
      <h1><svg viewBox="0 0 40 48" width="30" height="36" aria-hidden="true"><path d="M20 9c0-4 2-7 5-8" stroke="#7b5a3a" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M21 8c4-6 13-6 16-2-5 3-11 4-16 2z" fill="#6f9c63"/><g fill="#d4561c"><circle cx="11" cy="15" r="5.5"/><circle cx="21" cy="14" r="5.5"/><circle cx="31" cy="15" r="5.5"/><circle cx="16" cy="24" r="5.5"/><circle cx="26" cy="24" r="5.5"/><circle cx="21" cy="33" r="5.5"/><circle cx="21" cy="42" r="5"/></g></svg>2Wine</h1>
      <p id="lgMsg">Connectez-vous pour retrouver votre cave.</p>
      <input id="lgEmail" type="email" autocomplete="email" inputmode="email" placeholder="E-mail" required>
      <input id="lgPass" type="password" autocomplete="current-password" placeholder="Mot de passe (8 caractères minimum)" required>
      <button class="btn" id="lgBtn" type="submit">Se connecter</button>
      <button class="nmlink" id="lgSwitch" type="button" style="justify-self:start">Pas encore de compte ? Créer mon compte</button>
      <div class="err" id="lgErr" role="alert"></div>
    </form>`;
    document.body.appendChild(el);
    const f = el.querySelector("form"), email = el.querySelector("#lgEmail"), pass = el.querySelector("#lgPass"),
      btn = el.querySelector("#lgBtn"), sw = el.querySelector("#lgSwitch"), err = el.querySelector("#lgErr"), msg = el.querySelector("#lgMsg");
    let creating = false;
    const sync = () => {
      btn.textContent = creating ? "Créer mon compte" : "Se connecter";
      sw.textContent = creating ? "J'ai déjà un compte : me connecter" : "Pas encore de compte ? Créer mon compte";
      msg.textContent = creating ? "Choisissez votre e-mail et un mot de passe." : "Connectez-vous pour retrouver votre cave.";
      pass.autocomplete = creating ? "new-password" : "current-password";
      err.textContent = "";
    };
    sw.addEventListener("click", () => { creating = !creating; sync(); });
    f.addEventListener("submit", async e => {
      e.preventDefault(); err.textContent = ""; btn.disabled = true;
      try {
        const v = email.value.trim(), p = pass.value;
        if (!/^\S+@\S+\.\S+$/.test(v)) throw new Error("Adresse e-mail invalide.");
        if (p.length < 8) throw new Error("Le mot de passe doit faire au moins 8 caractères.");
        if (creating) {
          const { data, error } = await sb.auth.signUp({ email: v, password: p });
          if (error) throw error;
          if (!data.session) throw new Error("Compte créé, mais la confirmation par e-mail est encore activée dans Supabase (voir la liste d'actions).");
        } else {
          const { error } = await sb.auth.signInWithPassword({ email: v, password: p });
          if (error) throw error;
        }
      } catch (x) {
        const m = x.message || "";
        err.textContent = /invalid login|invalid credentials/i.test(m) ? "E-mail ou mot de passe incorrect." :
          /already registered|already exists/i.test(m) ? "Ce compte existe déjà : connectez-vous." :
          /signups? not allowed|not allowed/i.test(m) ? "Les inscriptions sont fermées : demandez à l'administrateur de créer votre compte." :
          /rate|limit/i.test(m) ? "Trop d'essais. Réessayez dans quelques minutes." :
          /email not confirmed/i.test(m) ? "Compte non confirmé : désactivez « Confirm email » dans Supabase." :
          (m || "Erreur. Réessayez.");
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

  /* ---------- affichage des erreurs serveur ---------- */
  let lastDiag = "";
  function showDiag(msg) {
    msg = String(msg || "").slice(0, 400);
    if (!msg || msg === lastDiag) return;
    lastDiag = msg;
    let bar = document.getElementById("diagBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "diagBar";
      bar.setAttribute("role", "alert");
      bar.style.cssText = "position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top) + 10px);z-index:6000;background:#b23a2e;color:#fff;font:13px/1.4 system-ui,sans-serif;padding:12px 14px;border-radius:4px;box-shadow:0 6px 20px rgba(0,0,0,.25);word-break:break-word";
      bar.addEventListener("click", () => { bar.remove(); lastDiag = ""; });
      document.body.appendChild(bar);
    }
    bar.textContent = "Problème serveur (touchez pour fermer) : " + msg;
    clearTimeout(showDiag.t);
    showDiag.t = setTimeout(() => { bar.remove(); lastDiag = ""; }, 20000);
  }
  async function errText(error) {
    try {
      const res = error && error.context;
      if (res && typeof res.json === "function") { const j = await res.clone().json(); if (j && j.error) return j.error; }
      if (res && typeof res.text === "function") { const t = await res.text(); if (t) return t.slice(0, 300); }
    } catch (_) {}
    const m = (error && error.message) || "erreur inconnue";
    return /Failed to send|fetch/i.test(m) ? "fonction introuvable ou injoignable (vérifiez son nom exact dans Edge Functions)" : m;
  }
  window.showDiag = showDiag;

  /* ---------- analyses (Gemini, via la fonction "analyse") ---------- */
  async function callAnalyse(input, opts) {
    await sessionP;
    const prompt = typeof input === "string" ? input : (input.at(-1) || {}).content || "";
    const call = sb.functions.invoke("analyse", {
      body: { prompt, search: !!opts.webSearch, quick: opts.modelTier === "quick" }
    });
    const timeout = new Promise(res => setTimeout(() => res({ data: null, error: { message: "__timeout" } }), 120000));
    const { data, error } = await Promise.race([call, timeout]);
    if (error && error.message === "__timeout") {
      showDiag("analyse : aucune réponse du serveur après 2 minutes (voir Edge Functions > analyse > Logs)");
      const e = new Error("délai dépassé"); e.code = "error"; throw e;
    }
    if (opts.signal && opts.signal.aborted) throw new DOMException("aborted", "AbortError");
    if (error) {
      let status = error.context && error.context.status;
      const detail = await errText(error);
      showDiag("analyse : " + detail);
      const e = new Error(detail || error.message || "erreur");
      e.code = status === 429 ? "rate_limited" : status === 401 ? "not_granted" : "error";
      throw e;
    }
    if (data && data.model) console.log("2Wine analyse :", data.model, data.searched ? "avec recherche" : "sans recherche");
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
    const { data, error } = await Promise.race([
      sb.functions.invoke("photo", { body: b }),
      new Promise(res => setTimeout(() => res({ data: null, error: { message: "aucune réponse du serveur après 2 minutes" } }), 120000))
    ]);
    if (error) { const d = await errText(error); showDiag("photo : " + d); throw new Error(d); }
    if (data && !(data.candidates || []).length && !data.url && data.note && /HTTP|délai|absent/.test(data.note)) showDiag("photo : " + data.note);
    if (data && data.model) console.log("2Wine photo via", data.via);
    return data && Array.isArray(data.candidates) ? data.candidates : (data && data.url ? [data.url] : []);
  };

  window.claude = { use: async name => ({ db, user, sample }[name] || null) };
})();
