// ===== Logica dell'app: lista di cose da fare salvata sul telefono =====
const form  = document.getElementById("form");
const input = document.getElementById("input");
const lista = document.getElementById("lista");
const vuoto = document.getElementById("vuoto");

// Carica i dati salvati (localStorage = memoria del browser sul telefono)
let elementi = JSON.parse(localStorage.getItem("elementi") || "[]");

function salva() {
  localStorage.setItem("elementi", JSON.stringify(elementi));
}

function disegna() {
  lista.innerHTML = "";
  elementi.forEach((el, i) => {
    const li = document.createElement("li");
    if (el.fatto) li.classList.add("fatto");

    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = el.fatto;
    check.addEventListener("change", () => {
      elementi[i].fatto = check.checked;
      salva(); disegna();
    });

    const testo = document.createElement("span");
    testo.textContent = el.testo;

    const btn = document.createElement("button");
    btn.textContent = "✕";
    btn.className = "elimina";
    btn.addEventListener("click", () => {
      elementi.splice(i, 1);
      salva(); disegna();
    });

    li.append(check, testo, btn);
    lista.appendChild(li);
  });
  vuoto.style.display = elementi.length ? "none" : "block";
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const testo = input.value.trim();
  if (!testo) return;
  elementi.push({ testo, fatto: false });
  input.value = "";
  salva(); disegna();
});

disegna();

// ===== Registrazione del Service Worker (serve per funzionare offline) =====
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js")
    .then(() => console.log("Service Worker registrato"))
    .catch((err) => console.error("Errore Service Worker:", err));
}
