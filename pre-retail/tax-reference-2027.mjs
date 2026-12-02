// Palkka: published 2027 TAX EXAMPLE reference, not a personalized calculator.
// Primary source: Verohallinto, "Esimerkkejä palkan, eläkkeen ja etuuden
// veroprosenteista vuonna 2027" (sample wages and euro tax amounts).
// https://www.vero.fi/henkiloasiakkaat/verokortti-ja-veroilmoitus/tulot/ansiotulot/palkan-el%C3%A4kkeen-ja-etuuden-veroprosentit/
//
// EXACT SAMPLE ASSUMPTIONS: 17–64 years, Helsinki, member of the Evangelical
// Lutheran church, no minor dependent children, only pay, year-start tax card,
// automatic deductions. Source employee pension + unemployment contribution
// is 8.04% of annual gross IN ADDITION to the example's income tax amount.
// The figures are published examples for this scenario, not a universal curve.
// Interpolate only inside the exact range of published example points;
// secant slopes are NOT legislated marginal rates. No extrapolation.
//
// Use this module only when the chosen planning year is 2027; 2026 remains
// sourced from Veronmaksajat and is NOT directly comparable (different assumptions).
import { registerYearReference } from "./net-reference-2026.mjs";

const sourceUrl = "https://www.vero.fi/henkiloasiakkaat/verokortti-ja-veroilmoitus/tulot/ansiotulot/palkan-el%C3%A4kkeen-ja-etuuden-veroprosentit/";
const employeeContributionRate = 0.0804;
const taxExamples = Object.freeze([
  [10000, 0.00],
  [16000, 2.50],
  [20000, 266.50],
  [30000, 2218.16],
  [40000, 5076.17],
  [50000, 8893.09],
  [60000, 12866.54],
  [70000, 17041.63]
]);

const netAnchors = Object.freeze(taxExamples.map(([gross, tax]) => {
  const net = Math.round((gross - tax - gross*employeeContributionRate)*100)/100;
  return Object.freeze([gross,net]);
}));

export function referenceNet2027(gross) {
  if(typeof gross!=="number" || !Number.isFinite(gross) ||
     gross<netAnchors[0][0] || gross>netAnchors.at(-1)[0]) return null;
  for(let i=0;i<netAnchors.length-1;i++){
    const [g1,n1]=netAnchors[i], [g2,n2]=netAnchors[i+1];
    if(gross<g1||gross>g2)continue;
    const net=n1+(gross-g1)*(n2-n1)/(g2-g1);
    return {gross,net,effectiveAllInPercent:100*(1-net/gross),
      interpolated:gross!==g1&&gross!==g2,publishedExample:true};
  }
  const [g,n]=netAnchors.at(-1);
  return {gross:g,net:n,effectiveAllInPercent:100*(1-n/g),
    interpolated:false,publishedExample:true};
}

// Piecewise net retention gives interval rates; it cannot represent the exact
// marginal rate of income tax on a single additional euro.
const marginalAnchors=Object.freeze(netAnchors.map(([gross],i)=>{
  const [g1,n1]=netAnchors[Math.max(0,i-1)];
  const [g2,n2]=netAnchors[i===0?1:i];
  return Object.freeze([gross,100*(1-(n2-n1)/(g2-g1))]);
}));

registerYearReference({
  year:2027,
  publishedExample:true,
  sourceUrl,
  sourceName:"Verohallinto, palkkaveron esimerkit 2027",
  assumptions:"Helsinki · ev.lut. jäsen · 17–64 v · vain palkkatuloa · vuoden alun verokortti · ilman alaikäisiä huollettavia · automaattiset vähennykset",
  employeeContributionRate,
  netAnchors,
  marginalAnchors,
  netAt:referenceNet2027
});
