import {test,expect} from '@playwright/test';

test('Analysis shows the latest side deduction percentage and payslip provenance',async({page})=>{
  await page.setViewportSize({width:360,height:800});
  await page.goto('/index.html');
  const backup=await page.evaluate(async()=>{
    const m=await import('/model.js');
    const lines=[
      {label:'Työeläkemaksu',amount:-200,quantity:1},
      {label:'Työttömyysvakuutusmaksu',amount:-75,quantity:1},
      {label:'Jäsenmaksu',amount:-20,quantity:1},
      {label:'Sairausvakuutusmaksu',amount:-9.8,quantity:1}
    ];
    const a=m.migrateLegacyRecord({
      recordSchemaVersion:1,id:'deduction-2026-10-09',kind:'payslip',
      values:{payDate:'2026-10-09',payPeriodStart:'2026-09-21',
        payPeriodEnd:'2026-10-04',grossPay:3000,netPay:2100},
      payLines:lines, fingerprints:['deduction-test-2026'],notices:[]
    });
    return JSON.stringify(m.makeBackup([a]));
  });
  await page.getByRole('button',{name:'Asetukset'}).click();
  await page.locator('#backupInput').setInputFiles({
    name:'synthetic-deductions.json',mimeType:'application/json',
    buffer:Buffer.from(backup,'utf8')
  });
  await expect(page.locator('#backupStatus')).toContainText('Palautus valmis');
  await page.getByRole('button',{name:'Analyysi'}).click();
  const summary=page.locator('#analysisMetrics');
  await expect(summary).toContainText('Muut palkkavähennykset');
  await expect(summary.locator('.metric').filter({hasText:'Muut palkkavähennykset'}).locator('strong'))
    .toHaveText('10,16 %');
  await expect(summary.locator('.analysis-deductions-note')).toContainText('09.10.2026');
  await expect(summary.locator('.analysis-deductions-note')).toContainText('Eläke-, työttömyysvakuutus-, jäsen- ja sairausvakuutusmaksut');
  await expect(summary.locator('.analysis-deductions-note')).toContainText('Ei koko vuoden keskiarvo');
  await page.reload();
  await page.getByRole('button',{name:'Analyysi'}).click();
  await expect(page.locator('#analysisMetrics').locator('.metric').filter({hasText:'Muut palkkavähennykset'}).locator('strong'))
    .toHaveText('10,16 %');
});

test('Without the insurance rows Analysis does not invent 10.16% from the gross/net gap',async({page})=>{
  await page.goto('/index.html');
  await page.getByRole('button',{name:'Analyysi'}).click();
  await expect(page.locator('#analysisMetrics').locator('.metric').filter({hasText:'Muut palkkavähennykset'}).locator('strong')).toHaveText('–');
  await expect(page.locator('#analysisMetrics .analysis-deductions-note')).toContainText('ei löytynyt sekä eläke- että työttömyysvakuutusmaksua');
});
