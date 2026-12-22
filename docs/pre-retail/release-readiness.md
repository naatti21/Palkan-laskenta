# Julkaisuarvio · Palkka Pre-retail v0.1

## Retailin Laskuri · puhelinhyväksyntä kesken

Retailin viisi vaihetta, KTA-laskentatavan valinta ja verokorttien tarkistus näkyvät suoraan. Vain pitkä 53 rivin vertailutaulukko avataan erikseen. A/B-yhteenvedossa kummankin kortin vuosinetto perustuu sen omaan viikonloppumäärään. Kuvaajassa vaihtoehtoja verrataan samalla työmäärällä. Palkkakaavoihin, veroviitteisiin, tietokantaan ja varmuuskopioihin ei tehty muutoksia.

**Kuvallinen tarkistus synteettisillä luvuilla** · [360 px ennen](../design/laskurin-vaiheet/before-filled-360.webp) · [tyhjä laskuri](../design/laskurin-vaiheet/review-empty.webp) · [320 px](../design/laskurin-vaiheet/review-filled-320.webp) · [360 px](../design/laskurin-vaiheet/review-filled-360.webp) · [390 px](../design/laskurin-vaiheet/review-filled-390.webp) · [1280 px](../design/laskurin-vaiheet/review-filled-1280.webp) · [KTA](../design/laskurin-vaiheet/kta.webp) · [viikonloput](../design/laskurin-vaiheet/jump-weekends-title.webp)

### Tarkista puhelimella ennen tuotantopäätöstä

- [ ] Avaa Laskuri selaimessa ja asennetussa PWA:ssa. Tarkista jokainen vaihe ja paluu ylös myös numeronäppäimistön sulkemisen jälkeen.
- [ ] Syötä vuosiansioksi 35 000 €, 16 tunnin brutoksi 1 000 € ja muiksi tuloiksi sekä korotukseksi 0. Valitse 8 + 8 tuntia ja A:lle 3 sekä B:lle 7 viikonloppua. A:n tuloraja on 43 000 € ja prosentit 22/45. B:n tuloraja on 48 000 € ja prosentit 25/45. Muut vähennykset ovat 10 %. Tarkista A:n vuosinetto 38 000 × 0,68 = 25 840 € ja B:n 42 000 × 0,65 = 27 300 €. Nämä ovat pidätysarvioita.
- [ ] Vaihda laskentatavaksi Tunnit ja KTA. Kokeile puuttuvaa vahvistusta ja tarkista virheviesti. Palaa 16 tunnin summaan ja tarkista, että oma summa säilyi.
- [ ] Merkitse testikortit tarkistetuiksi. Muuta A:n prosenttia ja tarkista, että vain A vaatii uuden tarkistuksen. Vuoden vaihto nollaa kummankin vahvistuksen.
- [ ] Tarkista verkkoyhteydettä käynnistyminen, aiemman historian säilyminen päivityksessä ja varmuuskopion palautus erillisessä testiprofiilissa.

## Aiemman v0.1-vedoksen varmennus ja mittaukset

Paikallinen Node-suite läpäisi 284 testiä. Pre-retailin yhdeksän Playwright-testiä läpäisivät katselmointikorjausten jälkeen. Ne kattavat 320, 360, 390, 430, 768 ja 1280 px, viisi näkymää, näppäimistöohituksen, tuonnin Esc-paluun, kuusi valittua axe-sääntöä, vanhan varmuuskopion palautuksen, vioittuneen JSON:n, varmuuskopion lataamisen, puutteellisen PDF:n, duplikaatin, jonon sulkemisen ja offline-päivityksen. Historiasta verrataan myös ennen ja jälkeen otetun kuvan tiivistettä samassa selaimessa. Testi vaihtaa service workerin revisiota, odottaa uuden workerin valmiiksi ja sulkee vanhan asiakkaan ennen aktivointia. Se osoittaa saman alkuperän historian säilymisen, ei koko kauppajakelun päivitysketjua.

Synteettisessä aineistossa on tavallisia palkkoja, ylityötä, lomaraha, korvattu laskelma, kaksi tulolähdettä samana maksupäivänä, vuodenvaihde ja muuttuva verokortti. Senttitestissä vuoden 2026 tarkistussumma on 1 200,30 € brutto ja 959,95 € netto negatiivisen oikaisun jälkeen. Joulukuun 2025 netto 2 000,10 € säilyy omalla vuodellaan. Testi ei todista henkilökohtaista verotusta. Levytilavirhe simuloidaan IndexedDB-kirjoituksessa ja aiempi historia tarkistetaan sen jälkeen.

### Suorituskyky

Yksi paikallinen Chromium-ajo, 390 px, 4× CPU-hidastus, 150 synteettistä palkkalaskelmaa ja paikallinen HTTP-palvelin. Mittaus kattaa käyttöliittymän näkyvään valmiustilaan kuluvan ajan ja Playwrightin toiminto-odotukset. Yhteyttä ei hidastettu.

| Mittaus | Tulos |
|---|---:|
| Tyhjä käynnistys, tuontipainike näkyy | 1 794 ms |
| Käynnistys historialla, summa ja tuontipainike näkyvät | 1 641 ms |
| Historian avaus, ensimmäinen rivi näkyy | 245 ms |
| Paketin koko pakkaamattomana | 2 275 290 tavua |

Mittaus on suuntaa antava, eikä 150 tietuetta osoita tuhansien maksujen käsittelyä. Ennen optimointia 150 tietueen koe ylitti 5 sekunnin odotuksen tässä simulaatiossa. Projektiossa on edelleen parivertailu.

### Kuvallinen tarkistus

[PR #89:n katselmointikorjaukset ja täyspitkät kuvat](review-fixes.md) · [Erillinen refaktorointisuunnitelma](refactoring-plan.md)

[Beta ja vedos rinnakkain, 360 px](screenshots/beta-pre-retail-360.png). Uusi ensikäyttö näyttää ensimmäisen PDF-toiminnon heti. Täytetyssä Seurannassa viimeisin netto, vuoden koonti ja verokortin tila ovat selvästi nimettyjä. 360 ja 390 px kuvissa A/B/C-tasojen rahamäärät mahtuvat rinnakkain, Historia näyttää bruton ja neton, ja alavalikko pysyy ruudulla. Laskurin KTA-polku ja tuontilomake ovat edelleen pitkiä. Asetusten alempi osuus sisältää vielä teknisiä toimintoja, jotka vaativat vieritystä.

| Näkymä | 360 px | 390 px |
|---|---|---|
| Tyhjä Seuranta | [Kuva](screenshots/retail-360-01-seuranta-tyhja.png) | [Kuva](screenshots/retail-390-01-seuranta-tyhja.png) |
| Tuonti | [Kuva](screenshots/retail-360-02-tuonti.png) | [Kuva](screenshots/retail-390-02-tuonti.png) |
| Täytetty Seuranta | [Kuva](screenshots/retail-360-03-seuranta-historia.png) | [Kuva](screenshots/retail-390-03-seuranta-historia.png) |
| Laskuri | [Kuva](screenshots/retail-360-04-laskuri.png) | [Kuva](screenshots/retail-390-04-laskuri.png) |
| Analyysi ja A/B/C | [Kuva](screenshots/retail-360-05-analyysi.png) | [Kuva](screenshots/retail-390-05-analyysi.png) |
| Historia | [Kuva](screenshots/retail-360-06-historia.png) | [Kuva](screenshots/retail-390-06-historia.png) |
| Asetukset | [Kuva](screenshots/retail-360-07-asetukset.png) | [Kuva](screenshots/retail-390-07-asetukset.png) |

## Julkaisun portit

1. Testaa tietojen siirto varmuuskopiolla ja palautus. Retailin Cloudflare-osoite ja tuotannon GitHub Pages ovat eri alkuperiä. Selaimen paikallinen historia ei siirry automaattisesti.
2. Testaa asennus ja päivitys oikeilla Android- ja iOS-laitteilla sekä molempien ruudunlukijoilla. Varmenna niukka levytila ja tuontiprosessin katkaisu natiivisti.
3. Koeponnista pitkät ja poikkeavat PDF:t, täydellinen varmuuskopion palautus keskeytystilassa ja arkaluonteisen datan säilyminen. Tarjoa päivityksen aktivoinnista ymmärrettävä palaute.
4. Varmenna verokoneisto ja palkkakäytännöt synteettisiksi muunnetuilla, domain-asiantuntijan tarkistamilla tapauksilla. C käyttää vuoden 2026 viitettä tai Veronmaksajien 20.11.2026 julkaisemaa vuoden 2027 ennakkoarviota. Tarkista lähde ja vuosimerkintä myös myöhemmille vuosille.

`npm audit` ilmoitti paikallisessa ajossa nolla tunnettua haavoittuvuutta. Se kuvaa rekisterin tiedossa olleita riippuvuusilmoituksia. PDF:n muistirajat, omien tietovirtojen koko XSS-auditointi ja CSP jäävät julkaisutarkastukseen. Palkkatiedot ja varmuuskopiot ovat paikallisia ja arkaluonteisia. Julkaisun kannalta vähemmän kiireisiä ovat irralliset Beta-CSS-ylikirjoitukset, sisäisten moduulien nimien yhtenäistys ja kuvakohteiden automaattiset kultaiset vertailut selainmatriisissa.

## Arvosanat

| Ulottuvuus | Arvio | Peruste |
|---|---:|---|
| Visuaalinen viimeistely | 7 | Selkeä ensiaskel, brändin yhtenäinen tumma pinta ja hyvä rahalukujen kontrasti kuvissa. Perittyjen osioiden taajuus vaihtelee. |
| Käytettävyys | 7 | Viisi kohdetta ja tuonti löytyvät, Historia avaa maksun tiedot. Pitkät tuonti- ja KTA-polut vaativat oikeaa käyttökoetta. |
| Ominaisuuksien hyödyllisyys | 8 | Täysi paikallinen polku PDF:stä historiaksi, varmuuskopioksi ja A/B/C-nettovertailuksi. OCR puuttuu. |
| Laskennan luotettavuus | 7 | Laskentamoduulit ja regressiot säilyvät. Sentti-, vuodenvaihde- ja lähdetapaukset on varmistettu, verovastaavuutta ei ole ulkopuolisesti tarkastettu. |
| Koodin ylläpidettävyys | 6 | Oma build, entrypoint ja navigaatiovastuu. Suuri `app.js`, osin dynaaminen DOM ja käyttämättömien kokeilujen siivous ovat kesken. |
| Tietosuoja | 8 | Selaimen oma tallennus, erillinen alkuperä, oma cache, synteettiset testit ja PDF:n paikallinen käsittely. Päätelaitteen ja varmuuskopion suoja riippuu käyttäjän ympäristöstä. |
| Saavutettavuus | 6 | Näppäimistöohitus, nykyisen näkymän tila, fokus ja kohdennettu axe. Ruudunlukijoita ja koko sovelluksen kontrastia ei ole kattavasti mitattu. |
| Suorituskyky | 6 | 150 maksun emulaatio toimii noin 1,6 sekunnissa. Tuhansien rivien, poikkeavan PDF:n ja hitaan yhteyden rajoja ei ole mitattu. |
| Julkaisukelpoisuus | 5 | Todennettava paikallinen vedos. Julkaisu-alkuperä, oikeat laitteet, palautuksen äärirajat ja riippumaton laskentatarkastus ovat auki. |
