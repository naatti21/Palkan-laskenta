# Palkka Pre-retail — julkaistut vuoden 2027 veroesimerkit

Päivitetty 2.12.2026. **Tila: lähdeaineistoon perustuva rajattu vertailu, ei henkilökohtainen lopullinen verolaskenta.**

## Ensisijainen lähde ja oletukset

[Verohallinto: Esimerkkejä palkan, eläkkeen ja etuuden veroprosenteista vuonna 2027](https://www.vero.fi/henkiloasiakkaat/verokortti-ja-veroilmoitus/tulot/ansiotulot/palkan-el%C3%A4kkeen-ja-etuuden-veroprosentit/).

Jokaisessa julkaistussa esimerkkipisteessä oletetaan:

- 17–64-vuotias palkansaaja, Helsinki, evankelisluterilaisen kirkon jäsen.
- Vain palkkatuloa; ei alaikäisiä huollettavia; verokortti vuoden alussa.
- Verohallinnon automaattiset vähennykset.
- Julkaistu palkasta menevä tulovero euroissa.
- Työntekijän työeläke- ja työttömyysvakuutusmaksut **yhteensä 8,04 % brutosta lisätään erikseen**, koska Verohallinto ilmoittaa ne veroprosentin ulkopuolisiksi.

**Vuosinetto = vuosibrutto – julkaistu tuloveroeuromäärä – (8,04 % × vuosibrutto).** Työntekijämaksuja ei vähennetä kahdesti.

| Vuosibrutto | Julkaistu palkkavero | Työntekijämaksut (8,04 %) | Vertailun vuosinetto |
|---:|---:|---:|---:|
| 10 000 € | 0,00 € | 804,00 € | 9 196,00 € |
| 16 000 € | 2,50 € | 1 286,40 € | 14 711,10 € |
| 20 000 € | 266,50 € | 1 608,00 € | 18 125,50 € |
| 30 000 € | 2 218,16 € | 2 412,00 € | 25 369,84 € |
| 40 000 € | 5 076,17 € | 3 216,00 € | 31 707,83 € |
| 50 000 € | 8 893,09 € | 4 020,00 € | 37 086,91 € |
| 60 000 € | 12 866,54 € | 4 824,00 € | 42 309,46 € |
| 70 000 € | 17 041,63 € | 5 628,00 € | 47 330,37 € |

Julkaistujen bruttopisteiden välillä interpoloidaan suoraan vuosinettoa. Vertailu **ei ekstrapoloi alle 10 000 € eikä yli 70 000 €** ja näyttää rajoituksen C-nettotavoitteelle. Pisteiden välinen laskennallinen lisäveroaste **ei ole virallinen täsmällinen marginaalivero**.

## Erot muihin laskentamuotoihin

**A ja B** ovat käyttäjän syöttämien oikeiden verokorttien tai erillisten oletusten mukaisia ennakonpidätys-/kassavirtaskenaarioita. Ne eivät muutu Verohallinnon yleisestä esimerkkiaineistosta.

**C ja veroprogressiokuva** käyttävät suunnitteluvuonna 2027 tätä julkaistua rajattua esimerkkiaineistoa. Vuoden 2026 käyrä käyttää Veronmaksajien omaa vuoden 2026 viitetaulukkoa, jossa käytetään keskimääräisiä kunta- ja kirkollisvero-oletuksia. **Kahden vuosikäyrän euromääräistä erotusta ei pidä tulkita veromuutokseksi, koska esimerkkien henkilö- ja kuntaoletukset poikkeavat.**

Tampereen tai muun kunnan henkilökohtainen verokortti, kirkkoon kuulumattomuus, muut ansiotulot, erilaiset vähennykset ja verokortin tulorajojen voimassaoloaika voivat muuttaa tulosta olennaisesti. Kunnan vuoden 2027 veroprosentit löytyvät [Verohallinnolta](https://www.vero.fi/syventavat-vero-ohjeet/paatokset/47465/kuntien-ja-seurakuntien-tuloveroprosentit-vuonna-2027/).

Verohallinto ilmoitti [veroprosenttilaskurin](https://www.vero.fi/henkiloasiakkaat/verokortti-ja-veroilmoitus/verokortti/veroprosenttilaskuri/) vuoden 2027 version julkaisupäiväksi 2.12.2026; se arvioi **ennakonpidätysprosentin**, ei anna tässä sovelluksessa hyödynnettävää yleispätevää julkista brutto–netto-taulukkoa.

## Tuotekehityksen rajaus

- Vuosikohtaiset tietolähteet kirjataan koodiin ja näytetään käyttöliittymässä.
- Beta ja Pre-retail käyttävät samaa julkaistuun esimerkkiin pohjautuvaa datamoduulia, mutta eri GitHub-haaroissa ja omilla välimuisteillaan.
- Ei uusia pakollisia kysymyksiä käyttäjälle; henkilötietoja ei haeta OmaVerosta.
- Pre-retail: erillinen lähes musta teema, korkeakontrastinen neutraali käyttöliittymä, värit vain nettotuloille, riskeille ja vertailukäyrille.
- PDF-tuonnin ja tallennettujen palkkojen rakennetta ei muuteta.

## Ennen julkaisemista

Kaikkien regressioiden tulee mennä läpi. Fyysisen Androidin tarkistus erikseen: 2027-valinta, C, A/B, kuvaajat, 2026-paluu, offline, sivun uudelleenavaus. Tarkista erityisesti käyttäjälle näkyvä esimerkin rajaus.
