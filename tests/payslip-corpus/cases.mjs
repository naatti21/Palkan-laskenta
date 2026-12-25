import { calculate, rowsOf, scenarios, truthOf } from "./ledger.mjs";
import { render, templates } from "./templates.mjs";
import { models } from "./models.mjs";
import { freshCases } from "./fresh.mjs";
import { hazards } from "./hazards.mjs";
import { codedCases } from "./coded.mjs";

// origin: "mallikuva" = numbers and structure copied from a public picture or
// guide, "oma" = invented here. No file is a genuine export of a payroll system.
const make = (options, more = {}) => {
  const slip = calculate({ ...scenarios[options.scenario], ...options.change });
  return { origin: "oma", group: "rakenne", truth: truthOf(slip, options.hide), rows: rowsOf(slip), html: () => render({ ...options, slip }), ...more };
};
const names = Object.keys(templates);
const finnishOnly = new Set(["asteri", "palkkafi", "julkinen", "koodirivit", "koodirivitPohja", "ruudukko"]);
const base = "jäsenmaksu ja ulosotto";

export const cases = [
  ...models,
  ...names.flatMap(template => Object.keys(scenarios).map(scenario => make({ template, scenario }, { id: `${template} / ${scenario}` }))),
  ...names.filter(name => !finnishOnly.has(name)).flatMap(template => ["sv", "en"].flatMap(lang =>
    ["kuukausipalkka", "tuntipalkka ja ylityöt", "etu ja päiväraha yhdessä", base, "takautuva palkankorjaus"].map(scenario =>
      make({ template, scenario, lang, style: lang === "en" ? "english" : "nbsp" }, { id: `${template} / ${scenario} / ${lang}`, group: "kieli" })))),
  ...["tight", "dotted", "nbsp", "thin", "euro", "trailing", "unicodeMinus"].flatMap(style => names.filter(name => name !== "julkinen").map(template =>
    make({ template, scenario: base, style }, { id: `${template} / rahamuoto ${style}`, group: "rahamuoto" }))),
  // A missing fact has to be asked, whatever the structure is.
  ...["year", "payDate", "period"].flatMap(hidden => names.map(template =>
    make({ template, scenario: "kuukausipalkka", hide: [hidden] }, { id: `${template} / puuttuu ${hidden}`, group: "puuttuva tieto", mustAsk: true }))),
  // One printed amount is wrong, so the sums cannot agree.
  ...names.flatMap(template => [["month", 1], ["pension", 1], ["tax", -1], ["paid", 1], ["union", 1000]].map(([key, cents]) =>
    make({ template, scenario: base, tamper: { key, cents } }, { id: `${template} / muutettu ${key}`, group: "muutettu luku", mustAsk: true }))),
  ...freshCases,
  ...hazards,
  ...codedCases
];
