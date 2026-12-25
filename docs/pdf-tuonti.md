# PDF-tuonti eri työnantajien laskelmista

PDF luetaan selaimessa. Mitään ei lähetetä palvelimelle.

## Miten lukeminen toimii

1. `pdf-reader.js` hakee pdf.js:llä tekstit ja niiden paikat sivulla.
2. `payslip-layout.js` kokoaa rivit ja sarakkeet, yhtenäistää luvut ja päivämäärät ja etsii palkan tiedot. Se tuntee suomen-, ruotsin- ja englanninkielisiä nimikkeitä, kauden ja vuoden sarakkeet sekä ruudukot, joissa otsikko on arvon yläpuolella.
3. `parser.js` lukee ennestään tutut rakenteet ja yhdistää molempien lukijoiden tulokset.
4. `payslip-verify.js` tarkistaa lopputuloksen samalla tavalla kaikilta lukijoilta, myös käyttäjän opettamilta kentiltä. Summat todistaa `payslip-proof.js`.

## Palkkarivit

`readPayRows` lukee kauden jokaisen palkka- ja vähennysrivin sen paikan mukaan, myös ilman palkkalajin numeroa. Se osaa vierekkäiset ansio- ja vähennyslistat, erilliset ansio- ja vähennyssarakkeet, otsikoidut osiot, kausi- ja vuosisarakkeet sekä rivikirjoittimen pisteviivat.

Rivin laji tulee nimestä (suomi, ruotsi, englanti), ei koskaan numerosta, koska jokaisella palkkajärjestelmällä on omat numeronsa. Jos nimeä ei tunneta, laji saadaan järjestyksessä:

1. Käyttäjän antamasta nimestä. Hän valitsee lajin kerran kohdassa Analyysi > Palkat > Nimeä tunnistamattomat rivit.
2. Saman tulolähteen toiselta riviltä, jolla on sama numero ja tunnettu nimi. Jos numerolla on kaksi eri merkitystä, siitä ei päätellä mitään.

Muuten rivi jää ryhmään "Muut rivit". Annetut nimet ovat laitteella ja kulkevat varmuuskopiossa (`rowNames`). Tallennettu laskelma ei muutu.

## Jokainen laskelma tarkistaa itsensä

Laskelman mukana tallentuu kaksi eroa: `rowGap` (brutto − palkkarivit) ja `netGap` (maksettu − kaikki rivit). Kun molemmat ovat nolla, yhtään summaa ei puutu. Analyysi > Palkat kertoo, montako laskelmaa täsmää, ja näyttää muiden eron euroina. Tarkistus ei todista rivin lajia: väärin nimetty rivi täsmää silti.

## Mitattu tarkkuus

`pdf-corpus.spec.mjs` vertaa tallennettuja rivejä painettuihin. Kaikki aineisto on keksittyä.

| Aineisto | Rivejä | Versio 0.5.1 | Versio 0.6.0 |
| --- | --- | --- | --- |
| Pohjat, joita käytettiin kehityksessä | 1551 | 302 löytyi | 1545 löytyi |
| Viisi uutta pohjaa (`fresh.mjs`) | 515 | 36 löytyi | 515 löytyi |

Kolmella uudella pohjalla ensimmäinen yritys epäonnistui: yksikään 60 laskelmasta ei tallentunut kysymättä, ja kolmasosa riveistä oli väärin tai puuttui. Viat korjattiin. Sen jälkeen tehdyt kaksi pohjaa löytyivät heti summineen, mutta niissä oli samat rivien nimet, ja osasta puuttui aluksi tuntimäärä. Aidon uuden pohjan tulos voi siis olla selvästi taulukkoa huonompi.

Kuusi puuttuvaa riviä ovat julkisen sektorin mallissa, jossa kaksi ennakonpidätystä tallentuu painettuna yhteissummana.

## Milloin palkka tallentuu kysymättä

Kaikkien näiden pitää täyttyä, ellei käyttäjä ole vahvistanut rakennetta (katso alla):

- Brutto, luontoisedut, jokainen vähennys, verottomat korvaukset ja maksettava summa täsmäävät sentilleen. Myös rivit, joiden nimeä sovellus ei tunne, pitää saada selitetyksi.
- Maksupäivä ja palkkakausi ovat yksiselitteiset ja sopivat toisiinsa.
- Vuoden veronalainen kertymä on nimetty vuoden kertymäksi. Pelkkä "Kertymä", rahapalkan kertymä ja tammikuussa poikkeuksellisen suuri summa kysytään.
- Summat ovat euroja, eikä sivu ole skannattu.

Kun laskelmassa lukee ennakonpidätyksen alainen tulo, vähennysten yläpuolella saa olla myös pelkkiä tietorivejä, kunhan palkkarivit antavat yhteensä saman summan. Tietoriviltä näyttävä palkka, kuten "Arkipyhäkorvaus KTA", lasketaan mukaan, kun summa vaatii sen.

Jos summat täsmäävät ja vain rivin nimi on vieras, sovellus kysyy sen kerran. Kun käyttäjä tallentaa luvut muuttamatta niitä, rivin nimen tiiviste jää muistiin tälle laskelman rakenteelle. Seuraava samanlainen laskelma tallentuu kysymättä. Summat tarkistetaan silti joka kerta, ja uudesta rivistä kysytään.

Sama koskee vähennystä, jonka nimi näyttää tiedolta, kuten "Sairausvakuutusmaksu", ja laskelmaa, jossa on sekä vieras vähennys että tietorivi. Sovellus etsii enintään neljä riviä, jotka selittävät eron sentilleen, ja kysyy ne kerran.

Jos mikään rivi ei selitä eroa, tarkistus näyttää laskun: bruton, löydetyt vähennykset, maksettavan, eron ja rivit, joita ei laskettu mukaan. Kun käyttäjä tallentaa luvut muuttamatta niitä, sovellus muistaa sen tälle rakenteelle. Seuraava laskelma tallentuu silloin kysymättä, vaikka summat eivät täsmää, jos kaikki nämä toteutuvat: veronalainen palkka ja vuoden kertymä on nimetty selvästi, maksettava on painettu vähintään kahdesti samana, ennakonpidätys löytyy ja muita vähennyksiä on enintään 15 % brutosta.

Muuten sovellus pyytää vahvistamaan vain avoimet kentät. Jokaisen kohdalla näkyy syy ja PDF:n rivi, jolta luku on luettu. Riviä ei tallenneta.

Vuoden kertymää ja päivämääriä ei voi laskea muista luvuista. Niistä tarkistetaan nimike ja järkevyys. Jos palkkaohjelma on itse painanut väärän kertymän oikealla nimellä, sovellus ei huomaa sitä.

## Testiaineisto

`tests/payslip-corpus/` on tehty erillään lukijasta. Oikeat arvot ovat taulukossa `expected.csv`, ja ne tulevat laskentakaavoista tai käsin luetuista julkisista malleista. `tests/pre-retail/pdf-corpus.spec.mjs` vie jokaisen tiedoston sovelluksen tiedostovalitsimen kautta ja vertaa tallennettua palkkaa taulukkoon.

| Alkuperä | Määrä | Mitä se on |
| --- | --- | --- |
| Aito palkkaohjelman PDF | 0 | Mistään ohjelmasta ei löytynyt julkista, keksityillä tiedoilla tehtyä PDF:ää repoon |
| Julkinen mallikuva | 8 | Rakenne ja luvut kirjoitettu kuvasta tai ohjeesta, PDF tehty itse |
| Itse tehty | 479 | Viisitoista rakennetta, 20 palkkatilannetta, kolme kieltä, yhdeksän lukujen kirjoitusasua, puuttuvat tiedot, muutetut luvut ja riskitapaukset |
| Teemun testipaketti | 36 | Keksityt PDF:t kansiossa `package/`, lisäksi salasanalla suojattu tiedosto |

Mallien lähteet:

- [Netvisor: palkkalaskelman PDF](https://support.netvisor.fi/en/articles/766628-payslip-pdf), kuvat vuosilta 2019 ja 2023
- [Asteri: palkanmaksusta tulostaminen](https://www.asteri.fi/palkanmaksusta-tulostaminen)
- Palkka.fi: esikatselu [MLL:n ohjeessa](https://www.mll.fi)
- [Monetra: palkkalaskelman lukuohje](https://monetra.fi/konserni/wp-content/uploads/2023/03/Palkkalaskelman-lukuohje_riviselitteet.pdf) ja hyvinvointialueen takaisinperintä
- Procountor: palkkatodistus ohjeesta 531930
- [SEL: esimerkkipalkkalaskelma 2026](https://www.selry.fi/wp-content/uploads/2026/01/tarkista-onko-palkkasi-maksettu-oikein-a3-2026-suomi.pdf), ruudukko

`tests/payslip-layouts/layouts.mjs` sisältää lisäksi 41 aiempaa rakennetestiä.

## Testaamatta

Minkään nimetyn palkkaohjelman aitoa PDF:ää ei ole ajettu testeissä. Kaksi julkaistua esimerkkilaskelmaa (Nuorten Akatemia ja Teollisuusliitto) ajettiin vain paikallisesti, koska niiden käyttöoikeutta repossa ei ole selvitetty. Kumpikaan ei tallentunut kysymättä. Mallikuvaan perustuva testi on Netvisorista, Asterista, Palkka.fi:stä ja Monetrasta sekä Procountorin palkkatodistuksesta. Mepco, Fivaldi, Sarastia ja Procountorin palkkalaskelma ovat kokonaan testaamatta. Mikään testi ei lupaa, että jokainen laskelma tunnistetaan.

## Rajat

- Skannatusta kuvasta ei lueta lukuja. Jos skannauksessa on valmis tekstikerros, luvut näytetään, mutta kaikki pitää vahvistaa.
- Paikallista tekstintunnistusta (tesseract.js) selvitettiin, mutta sitä ei otettu mukaan. Ohjelman ja suomen kielen npm-paketit ovat purettuina noin 45 Mt, joista sovellus tarvitsisi osan. Tulos pitäisi joka tapauksessa vahvistaa käsin.
- Vuoden kertymä vaaditaan tallennukseen. Jos sitä ei ole laskelmassa, käyttäjä täyttää sen.
- Hyvinvointialueen laskelmassa vuoden kertymä on rahapalkka, joten sovellus pyytää vahvistamaan sen joka kerta.
- Jos tunnit, hinta ja summa eivät täsmää, tunteja ei tallenneta.

## Uuden rakenteen lisääminen

Älä vie aitoa palkkalaskelmaa repoon, testiin tai kuvakaappaukseen. Kirjoita sama rakenne keksityillä luvuilla `tests/payslip-corpus/templates.mjs`:ään, päivitä `expected.csv` funktiolla `toCsv` ja lisää puuttuva nimike `payslip-layout.js`:n sanastoon.
