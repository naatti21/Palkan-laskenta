// Palkka Pre-retail: PRELIMINARY 2027 all-in tax reference for C and the
// progression chart. Not a personalized tax calculation.
//
// Source: Veronmaksajain Keskusliitto, "Arvioita palkansaajan veroprosentin
// muutoksesta 2026–2027", 20.11.2026 (2027 per government proposal HE 174/2026).
// https://www.veronmaksajat.fi/globalassets/2-tutkimustilastot/21-suomen-verot--menot/palkansaajan-veroprosentin-muutos-2027_201126.pdf
//
// Same basis as the 2026 reference table (Veronmaksajat, palkansaajan
// veroprosentit 2026): average municipal and church tax, employee social
// security contributions included, automatic deductions only. The 2026 column
// of this source matches the 2026 table's euro taxes (e.g. 20 000 € → 2 013 €),
// so 2026 and 2027 curves are comparable. Rates are published to 0.1 %, so a
// point's net is accurate to about ±0.05 % of gross. Marginal rates are not
// published: the dashed line is the rate between two points, not a marginal tax.
import { registerYearReference } from "./net-reference-2026.mjs";

const sourceUrl = "https://www.veronmaksajat.fi/globalassets/2-tutkimustilastot/21-suomen-verot--menot/palkansaajan-veroprosentin-muutos-2027_201126.pdf";
// [annual gross €, all-in tax % 2027]
const RATES_2027 = Object.freeze([
  [20000, 9.5], [25000, 14.4], [30000, 18.4], [35000, 21.1], [37500, 22.3],
  [40000, 23.8], [45000, 26.5], [50000, 28.9], [56250, 31.3], [62500, 33.3],
  [75000, 36.5], [87500, 38.7], [100000, 40.4], [125000, 42.8]
]);

export const NET_ANCHORS_2027 = Object.freeze(RATES_2027.map(([gross, rate]) =>
  Object.freeze([gross, Math.round(gross * (100 - rate)) / 100])));

export function referenceNet2027(gross) {
  if (typeof gross !== "number" || !Number.isFinite(gross) ||
      gross < NET_ANCHORS_2027[0][0] || gross > NET_ANCHORS_2027.at(-1)[0]) return null;
  for (let i = 0; i < NET_ANCHORS_2027.length - 1; i++) {
    const [g1, n1] = NET_ANCHORS_2027[i], [g2, n2] = NET_ANCHORS_2027[i + 1];
    if (gross < g1 || gross > g2) continue;
    const net = n1 + (gross - g1) * (n2 - n1) / (g2 - g1);
    return {gross, net, effectiveAllInPercent: 100 * (1 - net / gross), interpolated: gross !== g1 && gross !== g2};
  }
  const [g, n] = NET_ANCHORS_2027.at(-1);
  return {gross: g, net: n, effectiveAllInPercent: 100 * (1 - n / g), interpolated: false};
}

// Rate on the euros between two published points (secant), placed at the upper point.
const marginalAnchors = Object.freeze(NET_ANCHORS_2027.map(([gross], i) => {
  const [g1, n1] = NET_ANCHORS_2027[Math.max(0, i - 1)];
  const [g2, n2] = NET_ANCHORS_2027[i === 0 ? 1 : i];
  return Object.freeze([gross, Math.round(1000 * (1 - (n2 - n1) / (g2 - g1))) / 10]);
}));

registerYearReference({
  year: 2027,
  sourceUrl,
  netAnchors: NET_ANCHORS_2027,
  marginalAnchors,
  netAt: referenceNet2027,
  text: {
    badge: "ennakkoarvio",
    short: "ennakkoarviota (Veronmaksajat 20.11.2026, keskimääräiset kunta- ja kirkollisverot)",
    note: "Vuoden 2027 C perustuu Veronmaksajien ennakkoarvioon hallituksen esityksen mukaisista veroista. Luvut voivat vielä muuttua.",
    marginal: "Pistevälin veroaste (ei marginaalivero)",
    source: "Lähde: Veronmaksajat, veroprosentin muutos 2026–2027 (20.11.2026)",
    caveat: "A/B-pisteet näyttävät ennakonpidätyksen ja muiden vähennysten osuuden. Vuoden 2027 viite on Veronmaksajien ennakkoarvio samalla perusteella kuin vuoden 2026 taulukko: verot ja työntekijämaksut, keskimääräiset kunta- ja kirkollisverot. Katkoviiva on kahden julkaistun pisteen välinen veroaste, ei tarkka marginaalivero.",
    intro: "Koko vuoden perusansio ilman ylityöviikonloppuja. Vuoden 2027 ennakkoarvio verojen ja työntekijämaksujen yhteisvaikutuksesta, ei oma verokortti.",
    method: "Vuoden 2027 viite perustuu Veronmaksajien 20.11.2026 julkaisemiin veroprosentteihin 14 tulotasolla (20 000–125 000 €/v), hallituksen esityksen HE 174/2026 mukaan. Peruste on sama kuin vuoden 2026 taulukossa: keskimääräinen kunnallis- ja kirkollisvero, automaattiset vähennykset ja työntekijämaksut. Välitulot interpoloidaan; maksuja ei vähennetä kahdesti.",
    yearNote: "Verovuoden 2027 ennakkoarvio, ei henkilökohtainen verokortti. Vertailukelpoinen vuoden 2026 viitteen kanssa."
  }
});
