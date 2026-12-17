// ===== Spunti: diario settimanale di gruppo =====
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, sendPasswordResetEmail, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, collection,
  query, where, writeBatch, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { spuntiDellaSettimana } from "./spunti.js";
import { prossimoSblocco, sbloccoPrecedente, formattaSblocco } from "./settimana.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ---------- Utilità ----------
const $ = (s) => document.querySelector(s);
const VISTE = ["caricamento", "login", "profilo", "home", "gruppo"];
function mostra(v) { VISTE.forEach((x) => ($("#v-" + x).hidden = x !== v)); window.scrollTo(0, 0); }
function avviso(el, testo, ok = false) { el.textContent = testo; el.className = "avviso " + (ok ? "ok" : "err"); }
function pulisci(el) { el.textContent = ""; el.className = "avviso"; }
function crea(tag, classe, testo) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (testo != null) e.textContent = testo;
  return e;
}
function linkSicuro(url) {
  const a = crea("a", "link", "🔗 " + url);
  a.href = /^https?:\/\//i.test(url) ? url : "#";
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
function mescola(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function erroreLeggibile(err) {
  const c = err?.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "Email o password errate.";
  if (c.includes("email-already-in-use")) return "Questa email è già registrata: usa Entra.";
  if (c.includes("weak-password")) return "La password deve avere almeno 6 caratteri.";
  if (c.includes("invalid-email")) return "Email non valida.";
  if (c.includes("permission-denied")) return "Operazione non permessa.";
  if (c.includes("network") || c.includes("unavailable")) return "Problema di connessione, riprova.";
  console.error(err);
  return "Errore: " + (err?.message || err);
}

// ---------- Stato ----------
let utente = null;
let profilo = null;
let gruppoId = null;
let gruppoDati = null;
const profiliCache = new Map();

// Link d'invito: https://.../?invito=CODICE
const invitoUrl = new URLSearchParams(location.search).get("invito");
if (invitoUrl) localStorage.setItem("invito", invitoUrl);

// ---------- Login ----------
async function accedi(nuovo) {
  const email = $("#l-email").value.trim();
  const pw = $("#l-pw").value;
  if (!email || !pw) return avviso($("#l-avviso"), "Inserisci email e password.");
  try {
    if (nuovo) await createUserWithEmailAndPassword(auth, email, pw);
    else await signInWithEmailAndPassword(auth, email, pw);
  } catch (err) { avviso($("#l-avviso"), erroreLeggibile(err)); }
}
$("#f-login").addEventListener("submit", (e) => { e.preventDefault(); accedi(false); });
$("#b-registrati").addEventListener("click", () => accedi(true));
$("#b-reset").addEventListener("click", async () => {
  const email = $("#l-email").value.trim();
  if (!email) return avviso($("#l-avviso"), "Scrivi prima la tua email.");
  try {
    await sendPasswordResetEmail(auth, email);
    avviso($("#l-avviso"), "Ti ho mandato un'email per reimpostare la password.", true);
  } catch (err) { avviso($("#l-avviso"), erroreLeggibile(err)); }
});
$("#b-esci").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (u) => {
  utente = u;
  if (!u) { profilo = null; pulisci($("#l-avviso")); return mostra("login"); }
  mostra("caricamento");
  try {
    const snap = await getDoc(doc(db, "profili", u.uid));
    if (!snap.exists()) return apriProfilo(true);
    profilo = snap.data();
    profiliCache.set(u.uid, profilo);
    const msg = await gestisciInvito();
    await apriHome(msg);
  } catch (err) { mostra("login"); avviso($("#l-avviso"), erroreLeggibile(err)); }
});

// ---------- Profilo ----------
function apriProfilo(primo) {
  $("#p-titolo").textContent = primo ? "Crea il tuo profilo" : "Modifica profilo";
  $("#p-nome").value = profilo?.nome || "";
  $("#p-emoji").value = profilo?.emoji || "🙂";
  $("#p-bio").value = profilo?.bio || "";
  $("#b-p-annulla").hidden = primo;
  pulisci($("#p-avviso"));
  mostra("profilo");
}
$("#b-modifica-profilo").addEventListener("click", () => apriProfilo(false));
$("#b-p-annulla").addEventListener("click", () => apriHome());
$("#f-profilo").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dati = {
    nome: $("#p-nome").value.trim().slice(0, 30),
    emoji: $("#p-emoji").value,
    bio: $("#p-bio").value.trim().slice(0, 150)
  };
  if (!dati.nome) return avviso($("#p-avviso"), "Scrivi il tuo nome.");
  try {
    await setDoc(doc(db, "profili", utente.uid), dati);
    profilo = dati;
    profiliCache.set(utente.uid, dati);
    const msg = await gestisciInvito();
    await apriHome(msg);
  } catch (err) { avviso($("#p-avviso"), erroreLeggibile(err)); }
});

// ---------- Inviti ----------
function estraiCodice(testo) {
  const t = testo.trim();
  const m = t.match(/[?&]invito=([A-Za-z0-9]+)/);
  return m ? m[1] : t;
}
async function unisciti(gid) {
  if (!/^[A-Za-z0-9]{10,40}$/.test(gid)) throw new Error("codice non valido");
  const ref = doc(db, "gruppi", gid);
  try {
    const s = await getDoc(ref);
    if (s.exists()) return; // sei già membro
  } catch { /* non sei ancora membro: normale */ }
  await updateDoc(ref, { membri: arrayUnion(utente.uid) });
}
async function gestisciInvito() {
  const gid = localStorage.getItem("invito");
  if (!gid) return null;
  localStorage.removeItem("invito");
  history.replaceState(null, "", location.pathname);
  try { await unisciti(estraiCodice(gid)); return { testo: "Sei entrato nel gruppo! 🎉", ok: true }; }
  catch { return { testo: "Link d'invito non valido o gruppo pieno.", ok: false }; }
}

// ---------- Home ----------
async function apriHome(msg) {
  mostra("home");
  $("#h-ciao").textContent = `${profilo.emoji} Ciao, ${profilo.nome}!`;
  if (msg) avviso($("#h-avviso"), msg.testo, msg.ok); else pulisci($("#h-avviso"));
  const ul = $("#h-gruppi");
  ul.replaceChildren(crea("li", "vuoto", "Caricamento..."));
  try {
    const snap = await getDocs(query(collection(db, "gruppi"), where("membri", "array-contains", utente.uid)));
    ul.replaceChildren();
    if (snap.empty) {
      ul.append(crea("li", "vuoto", "Non sei ancora in nessun gruppo. Creane uno o usa un link d'invito."));
      return;
    }
    snap.docs
      .sort((a, b) => a.data().nome.localeCompare(b.data().nome))
      .forEach((d) => {
        const li = crea("li");
        const b = crea("button", "gruppo-btn");
        b.type = "button";
        b.append(crea("strong", null, d.data().nome), crea("small", null, `${d.data().membri.length} membri ›`));
        b.addEventListener("click", () => apriGruppo(d.id));
        li.append(b);
        ul.append(li);
      });
  } catch (err) { ul.replaceChildren(crea("li", "avviso err", erroreLeggibile(err))); }
}

$("#f-nuovo").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nome = $("#n-nome").value.trim().slice(0, 40);
  if (!nome) return;
  try {
    const ref = doc(collection(db, "gruppi"));
    await setDoc(ref, { nome, creatore: utente.uid, membri: [utente.uid] });
    $("#n-nome").value = "";
    apriGruppo(ref.id, "invita");
  } catch (err) { avviso($("#h-avviso"), erroreLeggibile(err)); }
});

$("#f-unisciti").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await unisciti(estraiCodice($("#u-codice").value));
    $("#u-codice").value = "";
    apriHome({ testo: "Sei entrato nel gruppo! 🎉", ok: true });
  } catch { avviso($("#h-avviso"), "Codice non valido o gruppo pieno."); }
});

// ---------- Gruppo ----------
async function caricaProfili(uids) {
  const mancanti = [...new Set(uids)].filter((u) => !profiliCache.has(u));
  await Promise.all(mancanti.map(async (u) => {
    try {
      const s = await getDoc(doc(db, "profili", u));
      profiliCache.set(u, s.exists() ? s.data() : { nome: "Utente", emoji: "👤", bio: "" });
    } catch { profiliCache.set(u, { nome: "Utente", emoji: "👤", bio: "" }); }
  }));
}

async function apriGruppo(gid, scheda = "settimana") {
  try {
    const s = await getDoc(doc(db, "gruppi", gid));
    gruppoId = gid;
    gruppoDati = s.data();
    $("#g-nome").textContent = gruppoDati.nome;
    mostra("gruppo");
    await caricaProfili(gruppoDati.membri);
    apriScheda(scheda);
  } catch (err) { avviso($("#h-avviso"), erroreLeggibile(err)); }
}
$("#b-indietro").addEventListener("click", () => apriHome());

const SCHEDE = { settimana: mostraSettimana, recap: mostraRecap, membri: mostraMembri, invita: mostraInvito };
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => apriScheda(b.dataset.scheda)));
function apriScheda(nome) {
  document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.scheda === nome)));
  Object.keys(SCHEDE).forEach((x) => ($("#s-" + x).hidden = x !== nome));
  SCHEDE[nome]();
}

// --- Scheda "Settimana": spunti e le mie risposte ---
async function mostraSettimana() {
  const box = $("#s-settimana");
  const gid = gruppoId;
  box.replaceChildren(crea("p", "vuoto", "Caricamento..."));
  const sblocco = prossimoSblocco();
  const spunti = spuntiDellaSettimana(sblocco, gid);
  try {
    const mie = await Promise.all(spunti.map((_, i) =>
      getDoc(doc(db, "utenti", utente.uid, "mie", `${gid}_${sblocco}_${i}`))));
    if (gid !== gruppoId) return;
    box.replaceChildren(crea("p", "info",
      `🔒 Il recap si sblocca ${formattaSblocco(sblocco)}. Fino ad allora vedi solo le tue risposte.`));
    spunti.forEach((sp, i) => box.append(cartaSpunto(sp, i, sblocco, mie[i])));
  } catch (err) { box.replaceChildren(crea("p", "avviso err", erroreLeggibile(err))); }
}

function cartaSpunto(sp, i, sblocco, mia) {
  const c = crea("article", "carta");
  c.append(crea("h3", null, sp.testo));
  if (sp.anonimo) c.append(crea("span", "badge", "🎭 Risposte anonime"));

  if (mia.exists()) {
    const d = mia.data();
    c.append(crea("p", "mia-label", "✅ La tua risposta"), crea("p", "testo", d.testo));
    if (d.link) c.append(linkSicuro(d.link));
    return c;
  }

  const f = crea("form");
  const ta = crea("textarea");
  ta.maxLength = 1000; ta.rows = 3; ta.required = true;
  ta.placeholder = "Scrivi la tua risposta...";
  ta.setAttribute("aria-label", "Risposta a: " + sp.testo);
  const ln = crea("input");
  ln.type = "url"; ln.maxLength = 300; ln.placeholder = "Link (facoltativo)";
  ln.setAttribute("aria-label", "Link facoltativo");
  const b = crea("button", null, "Invia");
  b.type = "submit";
  const av = crea("p", "avviso");
  av.setAttribute("aria-live", "polite");
  f.append(ta, ln, b, av);

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const testo = ta.value.trim().slice(0, 1000);
    const link = ln.value.trim();
    if (!testo) return avviso(av, "Scrivi qualcosa.");
    if (link && !/^https?:\/\/\S+$/i.test(link)) return avviso(av, "Il link deve iniziare con http:// o https://");
    const conferma = sp.anonimo
      ? "Inviare? La risposta sarà anonima e non potrai più modificarla."
      : "Inviare? Non potrai più modificarla.";
    if (!confirm(conferma)) return;
    b.disabled = true;
    try {
      const gid = gruppoId;
      const rispostaRef = doc(collection(db, "gruppi", gid, "settimane", String(sblocco), "risposte"));
      const dati = { testo, idx: i, anonimo: sp.anonimo, spunto: sp.testo };
      if (link) dati.link = link;
      if (!sp.anonimo) dati.autore = utente.uid; // nelle risposte anonime l'autore NON viene salvato

      // Scrittura atomica: risposta (visibile nel recap) + copia privata (solo per me)
      const batch = writeBatch(db);
      batch.set(rispostaRef, dati);
      batch.set(doc(db, "utenti", utente.uid, "mie", `${gid}_${sblocco}_${i}`), {
        rid: rispostaRef.id, testo, link: link || "", idx: i, gid,
        sblocco: String(sblocco), spunto: sp.testo, anonimo: sp.anonimo
      });
      await batch.commit();
      mostraSettimana();
    } catch (err) { b.disabled = false; avviso(av, erroreLeggibile(err)); }
  });
  c.append(f);
  return c;
}

// --- Scheda "Recap": risposte di tutti, dopo lo sblocco ---
function mostraRecap() {
  const box = $("#s-recap");
  const ultimo = sbloccoPrecedente(prossimoSblocco());
  const sel = crea("select");
  sel.id = "r-settimana";
  let s = ultimo;
  for (let k = 0; k < 8; k++) {
    const op = crea("option", null, (k === 0 ? "Ultimo recap – " : "Settimana del ") + formattaSblocco(s, true));
    op.value = String(s);
    sel.append(op);
    s = sbloccoPrecedente(s);
  }
  const lab = crea("label", null, "Scegli la settimana");
  lab.htmlFor = "r-settimana";
  const out = crea("div");
  out.setAttribute("aria-live", "polite");
  const wrap = crea("div", "colonna");
  wrap.append(lab, sel);
  box.replaceChildren(wrap, out);
  sel.addEventListener("change", () => caricaRecap(Number(sel.value), out));
  caricaRecap(ultimo, out);
}

async function caricaRecap(sblocco, out) {
  out.replaceChildren(crea("p", "vuoto", "Caricamento..."));
  try {
    const snap = await getDocs(collection(db, "gruppi", gruppoId, "settimane", String(sblocco), "risposte"));
    if (snap.empty) return out.replaceChildren(crea("p", "vuoto", "Nessuna risposta per questa settimana."));
    const risposte = snap.docs.map((d) => d.data());
    await caricaProfili(risposte.filter((r) => r.autore).map((r) => r.autore));

    const perSpunto = new Map();
    for (const r of risposte) {
      if (!perSpunto.has(r.idx)) perSpunto.set(r.idx, { spunto: r.spunto, anonimo: r.anonimo, lista: [] });
      perSpunto.get(r.idx).lista.push(r);
    }
    out.replaceChildren();
    [...perSpunto.keys()].sort((a, b) => a - b).forEach((idx) => {
      const g = perSpunto.get(idx);
      const c = crea("article", "carta");
      c.append(crea("h3", null, g.spunto));
      if (g.anonimo) c.append(crea("span", "badge", "🎭 Anonimo"));
      mescola(g.lista).forEach((r) => {
        const div = crea("div", "risposta-recap");
        const p = r.autore ? profiliCache.get(r.autore) : null;
        div.append(
          crea("p", "autore", r.anonimo ? "🎭 Qualcuno" : `${p?.emoji || "👤"} ${p?.nome || "Utente"}`),
          crea("p", "testo", r.testo)
        );
        if (r.link) div.append(linkSicuro(r.link));
        c.append(div);
      });
      out.append(c);
    });
  } catch (err) { out.replaceChildren(crea("p", "avviso err", erroreLeggibile(err))); }
}

// --- Scheda "Membri" ---
function mostraMembri() {
  const box = $("#s-membri");
  const ul = crea("ul", "lista");
  gruppoDati.membri.forEach((uid) => {
    const p = profiliCache.get(uid) || { nome: "Utente", emoji: "👤", bio: "" };
    const li = crea("li", "carta membro");
    const testo = crea("div");
    testo.append(crea("strong", null, p.nome + (uid === utente.uid ? " (tu)" : "")));
    if (p.bio) testo.append(crea("small", null, p.bio));
    li.append(crea("span", "avatar", p.emoji), testo);
    ul.append(li);
  });
  const esci = crea("button", "secondario", "Esci dal gruppo");
  esci.type = "button";
  esci.addEventListener("click", async () => {
    if (!confirm(`Vuoi davvero uscire da "${gruppoDati.nome}"?`)) return;
    try {
      await updateDoc(doc(db, "gruppi", gruppoId), { membri: arrayRemove(utente.uid) });
      apriHome({ testo: "Sei uscito dal gruppo.", ok: true });
    } catch (err) { alert(erroreLeggibile(err)); }
  });
  box.replaceChildren(ul, esci);
}

// --- Scheda "Invita" ---
function mostraInvito() {
  const box = $("#s-invita");
  const link = location.origin + location.pathname + "?invito=" + gruppoId;
  const av = crea("p", "avviso");
  av.setAttribute("aria-live", "polite");
  const bottoni = crea("div", "bottoni");
  if (navigator.share) {
    const b = crea("button", null, "Condividi link");
    b.type = "button";
    b.addEventListener("click", () =>
      navigator.share({ title: "Spunti", text: `Entra nel gruppo "${gruppoDati.nome}"`, url: link }).catch(() => {}));
    bottoni.append(b);
  }
  const copia = crea("button", "secondario", "Copia link");
  copia.type = "button";
  copia.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(link); avviso(av, "Link copiato!", true); }
    catch { avviso(av, "Copia non riuscita: seleziona il link qui sopra."); }
  });
  bottoni.append(copia);
  const carta = crea("div", "carta");
  carta.append(
    crea("p", null, "Manda questo link ai tuoi amici. Dopo la registrazione entreranno nel gruppo."),
    crea("p", "codice", link),
    bottoni, av
  );
  box.replaceChildren(carta);
}

// ---------- Service Worker ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);
