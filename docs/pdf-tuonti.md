# PDF-tuonti eri työnantajien laskelmista

PDF luetaan selaimessa. Mitään ei lähetetä palvelimelle.

## Miten lukeminen toimii

1. `pdf-reader.js` hakee pdf.js:llä tekstit ja niiden paikat sivulla.
2. `payslip-layout.js` kokoaa rivit ja sarakkeet, yhtenäistää luvut ja päivämäärät ja etsii palkan tiedot. Se tuntee suomen-, ruotsin- ja englanninkielisiä nimikkeitä, kauden ja vuoden sarakkeet sekä ruudukot, joissa otsikko on arvon yläpuolella.
3. `parser.js` lukee ensin ennestään tutut rakenteet. Uusi lukija täydentää puuttuvat tiedot.

## Milloin palkka tallentuu kysymättä

Uuden lukijan arvot tallentuvat kysymättä vain, kun brutto, vähennykset ja maksettava summa täsmäävät sentilleen ja vuoden kertymä on nimetty selvästi. Muuten sovellus pyytää tarkistuksen. Jos kaksi lukutapaa antaa eri tuloksen, käyttäjä valitsee.

Ennestään tutut rakenteet toimivat kuten ennen, ilman summatarkistusta.

## Testatut rakenteet

`tests/payslip-layouts/layouts.mjs` sisältää 36 synteettistä PDF:ää. Rakenteiden lähteet:

- [Netvisor: palkkalaskelman PDF](https://support.netvisor.fi/en/articles/766628-payslip-pdf) ja [laskennalliset palkkalajit](https://support.netvisor.fi/en/articles/766764-calculatory-salary-types)
- [Monetra: palkkalaskelman lukuohje](https://monetra.fi/konserni/wp-content/uploads/2023/03/Palkkalaskelman-lukuohje_riviselitteet.pdf), hyvinvointialueen laskelma
- [SEL: esimerkkipalkkalaskelma 2026](https://www.selry.fi/wp-content/uploads/2026/01/tarkista-onko-palkkasi-maksettu-oikein-a3-2026-suomi.pdf), ruudukko
- [Forms Legal: palkkalaskelmapohja](https://forms-legal.com/fi/suomi/employment/hr-forms/palkkalaskelma), pieni työnantaja

Muut rakenteet ja kaikki ruotsin- ja englanninkieliset laskelmat on laadittu itse. Yksikään testi ei todista, että tietyn palkkajärjestelmän aito PDF luetaan oikein.

## Rajat

- Skannatusta kuvasta ei lueta lukuja. Sovellus kertoo sen ja tarjoaa käsin täyttöä.
- Vuoden kertymä vaaditaan tallennukseen. Jos sitä ei ole laskelmassa, käyttäjä täyttää sen.
- Hyvinvointialueen laskelmassa vuoden kertymä on rahapalkka, joten sovellus pyytää vahvistamaan sen joka kerta.
- Tuntien ja lisien erittely toimii vain riveiltä, joilla on 4–6-numeroinen palkkalaji.

## Uuden rakenteen lisääminen

Älä vie aitoa palkkalaskelmaa repoon, testiin tai kuvakaappaukseen. Kirjoita sama rakenne keksityillä luvuilla `layouts.mjs`:ään ja lisää puuttuva nimike `payslip-layout.js`:n sanastoon.
