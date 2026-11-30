# Palkka Pre-retail — 2027 vero- ja nettokäyrän ennakkoviite

Päiväys: 30.11.2026. Tila: **ennakkoarvio — ei julkaisuvalmis lopullinen verolaskuri**.

## Lähde ja rajaus

Veronmaksajain Keskusliitto, 20.11.2026, [Arvioita palkansaajan veroprosentin muutoksesta 2026–2027](https://www.veronmaksajat.fi/globalassets/2-tutkimustilastot/21-suomen-verot--menot/palkansaajan-veroprosentin-muutos-2027_201126.pdf).

Julkaistu taulukko antaa vuositulon **2026-euroina** ja vuoden 2027 arvioidun **kaikki verot ja työntekijämaksut sisältävän** keskimääräisen kokonaisveroasteen. Lähde olettaa palkkojen nousevan **3,2 % vuonna 2027**, käyttää keskimääräisiä kunnallis- ja kirkollisveroprosentteja sekä automaattisesti tehtäviä vähennyksiä (ei lapsi-/ikäkorotuksia). Kokonaisveroaste on taulukossa pyöristetty 0,1 %-yksikköön.

Malli muuntaa ensin 2026-sarakkeen lähtövuositulon vuoden 2027 brutoksi kertomalla 1,032:lla. **Vasta sitten** arvioitu 2027 veroaste vähennetään vuoden 2027 brutosta. Nettotulos sisältää jo työntekijän pakolliset vakuutusmaksut. Niitä ei vähennetä toistamiseen.

Esimerkit: 50 000 € (2026-lähtötulo) → 51 600 € (2027 brutto) → 28,9 % kokonaisveroaste → noin 36 688 € vuosinetto. 125 000 € (2026-lähtötulo) → 129 000 € (2027 brutto) → 42,8 % → noin 73 788 € vuosinetto.

Viiteväli on **20 640–129 000 €** vuosituloa vuonna 2027. Taulukon väliset luvut ovat **lineaarista interpolointia**; ulkopuolelle ei ekstrapoloida. Näytön katkoviiva on julkaistun 0,1 %-yksikköön pyöristetyn aineiston peräkkäisten pisteiden välinen arvioitu lisäveroaste, **ei virallinen seuraavan euron marginaaliveroaste**.

## Oikeellisuuserottelu

- **A/B** ovat edelleen käyttäjän omilla tulorajoilla ja ennakonpidätysprosenteilla laskettuja skenaarioita, eivät lopullista vuotuista verotusta.
- **C ja veroprogressiokuva** valitsevat vuoden 2027 julkaistun ennakkoviitteen vain kun suunnitteluvuosi on 2027; vuoden 2026 vertailu pysyy omalla julkaistulla aineistollaan.
- Jos suunnitteluvuosi on muu kuin tuettu vuosi, näkymän on ilmoitettava, minkä vuoden viitettä käytetään. Mitään vuodenvaihdon yli hiljaisesti siirrettyä verovuoden laskelmaa ei saa kutsua kyseisen vuoden veroksi.
- Todellinen henkilökohtainen lopullinen verotus ja ennakonpidätys voivat erota kunnasta, kirkkoon kuulumisesta, tulolajeista, vähennyksistä, tulorajoista ja palkkajakaumasta johtuen.
- Vuoden 2027 Verohallinnon veroprosenttilaskurin ilmoitettu julkaisupäivä on **2.12.2026**. Silloin verrataan pisteet viralliseen laskuriin ja lähde päivitetään tarvittaessa. Käytössä oleva ennakkoarvio merkitään siihen saakka sellaiseksi.

## Toteutus

Pre-retailin oma `pre-retail/tax-reference-2027.mjs` rekisteröi 2027-aineiston. Yhteinen moduuli `beta-net-reference-2026.mjs` tarjoaa vuosivalinnan, mutta **erillisessä Beta-tuotteessa rekisteröintiä ei tehdä**, joten julkaistun Betan 2026-vuositiedot säilyvät ennallaan. Ei muutoksia tallennusskeemaan tai PDF-tuontiin.

## Testit

Playwright tarkistaa kaksi vuotta erikseen, 2027-pisteiden oikeat brutot ja kokonaisnetot, käyrän ja lähteen vuosimerkinnät, interpo­loinnin rajat sekä A/B:n erillisyyden. Ennen yhdistämistä vaaditaan Pre-retail- ja Quality-gate-tarkistusten onnistuminen. Fyysisen puhelimen tarkistus jää käyttäjän hyväksyttäväksi.
