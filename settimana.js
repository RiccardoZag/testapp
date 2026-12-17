// Calcolo della settimana: il recap si sblocca ogni SABATO alle 16:00 (ora italiana).
// La "chiave" di una settimana è l'istante di sblocco in secondi (es. "1766242800").
const TZ = "Europe/Rome";
const GIORNI = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function partiRoma(t) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  });
  const p = {};
  for (const x of f.formatToParts(new Date(t))) p[x.type] = x.value;
  return p;
}

// Differenza (ms) tra ora italiana e UTC nell'istante t (gestisce ora legale/solare)
function offsetRoma(t) {
  const p = partiRoma(t);
  const comeUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return comeUtc - Math.floor(t / 1000) * 1000;
}

// Converte una data/ora italiana in millisecondi UTC
function romaInUtc(y, m, d, h) {
  const g = Date.UTC(y, m - 1, d, h);
  let t = g - offsetRoma(g);
  t = g - offsetRoma(t);
  return t;
}

function sabatoAlle16(p, giorniAvanti) {
  const b = new Date(Date.UTC(+p.year, +p.month - 1, +p.day + giorniAvanti));
  return romaInUtc(b.getUTCFullYear(), b.getUTCMonth() + 1, b.getUTCDate(), 16);
}

// Prossimo sblocco (in secondi) dopo l'istante "ora" (ms)
export function prossimoSblocco(ora = Date.now()) {
  const p = partiRoma(ora);
  const diff = (6 - GIORNI[p.weekday] + 7) % 7;
  let t = sabatoAlle16(p, diff);
  if (t <= ora) t = sabatoAlle16(p, diff + 7);
  return Math.floor(t / 1000);
}

// Sblocco della settimana precedente
export function sbloccoPrecedente(sblocco) {
  return prossimoSblocco(sblocco * 1000 - 7 * 86400000 - 2 * 3600000);
}

export function formattaSblocco(sblocco, breve = false) {
  const opz = breve
    ? { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }
    : { timeZone: TZ, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" };
  return new Intl.DateTimeFormat("it-IT", opz).format(new Date(sblocco * 1000));
}
