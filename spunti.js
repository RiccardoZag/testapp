// ===== Elenco automatico degli spunti =====
// Ogni settimana l'app sceglie 2 spunti "normali" + 1 spunto anonimo.
// Puoi aggiungere spunti liberamente: il testo viene salvato con ogni risposta,
// quindi i recap delle settimane passate restano corretti.

export const SPUNTI_NORMALI = [
  "Il momento più bello della settimana",
  "Una cosa che ho imparato",
  "Una cosa che ho scoperto (musica, film, posto, libro...)",
  "La foto o il link che riassume la mia settimana",
  "La cosa più divertente che mi è successa",
  "Una piccola vittoria di questa settimana",
  "Cosa ho mangiato di più buono",
  "Una persona che mi ha fatto stare bene e perché",
  "Una cosa che voglio fare la prossima settimana",
  "La canzone che ho ascoltato di più",
  "Il momento più strano della settimana",
  "Un consiglio che darei a tutti",
  "Cosa mi ha fatto ridere",
  "Una cosa nuova che ho provato",
  "Un posto dove sono stato e che consiglio",
  "Il pensiero che mi è girato in testa più spesso"
];

export const SPUNTI_ANONIMI = [
  "Il momento peggiore della settimana",
  "Una cosa che non ho detto a nessuno",
  "Una figuraccia che ho fatto",
  "Cosa mi ha dato più fastidio",
  "Una cosa di cui mi vergogno un po'",
  "Una confessione su questo gruppo",
  "Una cosa che vorrei cambiare di me",
  "Il messaggio che avrei voluto mandare (ma non ho mandato)",
  "Una cosa che mi preoccupa in questo periodo",
  "Il mio guilty pleasure della settimana"
];

// Numero semplice ricavato dal codice del gruppo (così gruppi diversi hanno spunti diversi)
function hashTesto(s) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

// Restituisce i 3 spunti della settimana: [{ testo, anonimo }, ...]
export function spuntiDellaSettimana(sblocco, gruppoId) {
  const settimana = Math.floor(Number(sblocco) / 604800);
  const n = SPUNTI_NORMALI.length, a = SPUNTI_ANONIMI.length;
  const seme = (settimana + hashTesto(gruppoId)) >>> 0;
  const i1 = (seme * 2) % n;
  const i2 = (seme * 2 + 1) % n;
  return [
    { testo: SPUNTI_NORMALI[i1], anonimo: false },
    { testo: SPUNTI_NORMALI[i2], anonimo: false },
    { testo: SPUNTI_ANONIMI[seme % a], anonimo: true }
  ];
}
