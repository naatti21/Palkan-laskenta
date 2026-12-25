# Palkkarivit ja työaikapankki

## Mitä laskelmasta tallennetaan

Jokainen kauden palkka- ja vähennysrivi tallentuu: mahdollinen numero, nimi, määrä, yksikkö, hinta ja summa. `pay-rows.js` ryhmittää rivit nimen mukaan aina katsottaessa, joten uusi tunnistus koskee myös vanhoja laskelmia.

- Jos määrä × hinta ei anna rivin summaa, rivi säilyy summansa kanssa, mutta sen tunteja ei käytetä. Muihin riveihin se ei vaikuta.
- Prosenttirivi, kuten `Lomaraha 50,00 2 400,00 1 200,00`, hyväksytään.
- Saman lajin rivit lasketaan yhteen.

**Rajaukset:** tuntematon nimi näkyy ryhmässä "Muut rivit". Luontoisetuja ei lasketa erikseen vuosisummiksi. Kaikki tämä on testattu vain keksityillä laskelmilla.

## Lukijan versio 0.5.0

Versio 0.5.0 (22.–24.12.2026) jätti tallentamatta rivit, joissa määrä × hinta ei antanut summaa, ja tyhjensi samalla kaikki pankki-, ylityö-, sunnuntai- ja viikkolepotunnit. Kun sama PDF valitaan uudelleen, puuttuvat rivit ja tyhjät arvot täydentyvät. Tallennettuja summia, omia korjauksia ja tulolähdettä ei muuteta, eikä laskelma tallennu kahdesti.

Versio 0.5.1 ei vielä tallentanut rivejä ilman palkkalajin numeroa. Sovellus pyytää valitsemaan PDF:n uudelleen vain, jos laskelman rivit eivät täsmää bruttoon ja maksettuun summaan.

## Työaikapankin saldo päivälle

Käyttäjä kirjaa saldon ja päivän, jonka lopussa se oli voimassa. Laskettu saldo = viimeisin aiempi vahvistettu saldo + laskelmien siirrot pankkiin − käyttö pankista. Kun käyttäjä kirjaa uuden saldon, sovellus näyttää eron laskettuun.

- Laskelma kertoo kirjaukset koko palkkakaudelta. Vain osittain mukana olevaa kautta ei jaeta päiville, vaan se jätetään pois ja kerrotaan.
- Puuttuvat laskelmat kerrotaan päivinä.
- Jos pankkirivejä on usealta tulolähteeltä, saldoa ei lasketa.
- Pankkiin siirto on tunnetulla laskelmalla miinusmerkkinen rivi, koska palkka siirtyy pankkiin.
- Saldot ovat vain laitteella ja kulkevat varmuuskopiossa (`bankSnapshots`).

## Lainsäädäntö (tarkistettu 24.12.2026)

- Työaikalaki 872/2019, 14 §: pankkiin enintään 180 tuntia kalenterivuodessa, saldo enintään kuuden kuukauden työaika, vapaata vähintään kaksi viikkoa vuodessa. 32 §: työnantaja pitää kirjaa säästetyistä eristä. Lähde: [lain englanninkielinen käännös, Finlex](https://finlex.fi/api/media/statute-foreign-language-translation/40781/mainPdf/main.pdf). Suomenkielistä säädöstekstiä ei saatu luettua.
- Lomapalkka ja lomakorvaus perustuvat vuosilomalakiin (162/2005). Lomaraha tai lomaltapaluuraha ei perustu lakiin vaan työehtosopimukseen tai käytäntöön, usein 50 % lomapalkasta. Lähde: [Ammattiliitto Pro, vuosilomaopas 2025](https://proliitto.fi/sites/default/files/2026-01/pro_vuosilomaopas_2025.pdf).

Sovellus ei laske, paljonko lomarahaa tai vapaata käyttäjälle kuuluisi. Se riippuu työehtosopimuksesta.
