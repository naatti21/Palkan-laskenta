# Palkkarivit ja työaikapankki

## Mitä laskelmasta tallennetaan

Jokainen kauden palkka- ja vähennysrivi tallentuu: mahdollinen numero, nimi, määrä, yksikkö, hinta ja summa. `pay-rows.js` ryhmittää rivit nimen mukaan aina katsottaessa, joten uusi tunnistus koskee myös vanhoja laskelmia.

- Jos määrä × hinta ei anna rivin summaa, rivi säilyy summansa kanssa, mutta sen tunteja ei käytetä. Muihin riveihin se ei vaikuta.
- Prosenttirivi, kuten `Lomaraha 50,00 2 400,00 1 200,00`, hyväksytään.
- Saman lajin rivit lasketaan yhteen.

**Rajaukset:** tuntematon nimi näkyy ryhmässä "Muut rivit". Luontoisetuja ei lasketa erikseen vuosisummiksi. Kaikki tämä on testattu vain keksityillä laskelmilla.

## Perusansio

`base-pay.js` laskee perusansion laskelman riveistä. Yhtään työnantajan nimeä tai palkkalajin numeroa ei ole koodissa.

**Palkkio peruspalkaksi vai bonukseksi**, ensimmäinen osuva ratkaisee:

1. Käyttäjä on valinnut sen Analyysissä.
2. Palkkion tunnit ovat samat kuin perustyön tunnit yli puolessa laskelmista: peruspalkkaa.
3. Lähes sama summa (±5 %) vähintään neljällä laskelmalla ja 80 prosentilla laskelmista: peruspalkkaa.
4. Yhdellä laskelmalla tai enintään noin joka kolmannella: bonus.
5. Muuten sovellus kysyy. Rivi, jonka nimeä sovellus ei tunne, jää auki ja sen summa näytetään erikseen, ellei kohta 2 ratkaise sitä.

**Ylityötunnit:** ylityörivillä voi olla koko palkka (50 %: 1,5 × tuntipalkka) tai pelkkä korotus (0,5 ×). Se päätellään rivin tuntihinnasta ja KTA:sta tai tuntipalkasta. Jos rivi on pelkkä korotus, samojen tuntien peruspalkka vähennetään perustyöstä. Jos ylityöllä on oma peruspalkkarivi, mitään ei vähennetä.

**Kuukausi** on työn tekemisen kuukausi. Kuun vaihteen yli menevä kausi jaetaan työpäivien (ma–pe) suhteessa, mikä on arvio. Kuukausi on vajaa, jos jokin sen työpäivä puuttuu laskelmista.

**Aukot:** jos vuosikertymä kasvaa enemmän kuin laskelman brutto, erotus on puuttuvaa palkkaa. Laskelma, jonka rivit eivät anna bruttoa, jää pois ja se kerrotaan.

**Rajaukset:** vain uusimman laskelman tulolähde. Jos samalta tunnilta maksetaan kaksi ylityökorotusta eri riveillä, tunti vähennetään kahdesti. Päättelyä ei ole kokeiltu aidoilla laskelmilla.

## Lukijan versio 0.6.3

Versiot 0.6.0–0.6.2 lukivat laskelman toisen sivun tiedot (loma-ansio, työkohtaisuusosa, lomapäivät) rahariveiksi, joten rivien ja maksetun summan välille jäi lähes sama ero joka laskelmaan. Versio 0.6.3 lukee ne tiedoiksi. Jo tallennetut laskelmat korjautuvat katsottaessa: vähennysten jälkeinen rivi ilman palkkalajin numeroa jää pois vain, jos muut rivit antavat maksetun summan sentilleen.

Samat versiot hukkasivat päivämäärillä merkityn palkkarivin, jos myös seuraavalla rivillä oli päivämäärät, esimerkiksi kaksi lomapalkkariviä. Rivi palautuu vain valitsemalla saman PDF:n uudelleen, ja sovellus pyytää sitä.

## Lukijan versio 0.6.2

Versiot 0.6.0 ja 0.6.1 tallensivat yhteenvedon rivin "Lomarahat" lomaraharivin lisäksi, joten lomaraha laskettiin kahteen kertaan. Versio 0.6.2 jättää toiston pois. Jo tallennetut laskelmat korjautuvat katsottaessa (`nameRows`), eikä PDF:iä tarvitse valita uudelleen. Laskuri täyttää lomarahan omaksi eräkseen uusimman vuoden laskelmista.

## Lukijan versio 0.6.1

Versio 0.6.0 saattoi tallentaa rivin "INFO Työajanlyhennysvapaa (palkaton)" saman suuruisen arkipyhäkorvauksen sijasta ja yhteenvedon vähennykset toiseen kertaan. Se myös kysyi tällaisista riveistä turhaan. Versio 0.6.1 korjaa nämä. Sovellus pyytää valitsemaan PDF:n uudelleen, jos vanhan laskelman rivit eivät täsmää.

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
