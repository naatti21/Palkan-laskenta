import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { projectPayroll } from "../model.js";
import * as payRowTools from "../pay-rows.js";

const html=readFileSync(new URL("../experiments/year-planner/index.html",import.meta.url),"utf8");
const historyJs=html.match(/<script id="planner-history-core">([\s\S]*?)<\/script>/)?.[1];
const planJs=html.match(/<script id="planner-core">([\s\S]*?)<\/script>/)?.[1];
assert.ok(historyJs&&planJs,"Embedded pure models exist");
const context={payrollProjection:projectPayroll,payRowTools};vm.runInNewContext(historyJs,context);vm.runInNewContext(planJs,context);
const suggest=context.PalkkaPlannerHistory.historySuggestions;
const compute=context.PalkkaPlannerCore.computePlan;
const weekendEstimate=context.PalkkaPlannerCore.weekendPaylineEstimate;
const pay=(month,lines,day="09",kta=24)=>({
  incomeSourceId:"job",kind:"payslip",values:{payDate:"2026-"+String(month).padStart(2,"0")+"-"+day,
  payPeriodStart:"2026-"+String(month).padStart(2,"0")+"-01",
  payPeriodEnd:"2026-"+String(month).padStart(2,"0")+"-08",grossPay:3400,netPay:2300,
  ytdTaxableIncome:3400*month,kta},
  payLines:lines
});
const monthly=[1,2,3].map(m=>pay(m,[{label:"Kuukausipalkka",amount:3500}],m===2?"09":"10"));
const hourly=[1,2,3].map(m=>pay(m,[{label:"Palkkiotyö",quantity:80,amount:1600},
  {label:"Tuotantopalkkio",quantity:80,amount:400}]));
const backup=records=>({app:"Palkka PWA",backupSchemaVersion:4,recordSchemaVersion:3,incomeSources:[{id:"job",name:"A"},{id:"job-b",name:"B"}],records});
test("monthly salary uses twelve months, not 26 biweekly wage events",()=>{
  const r=suggest(backup(monthly));assert.equal(r.wageModel,"monthly");
  assert.equal(r.baseEstimate,42000);assert.equal(r.avgHourlyRate,null);
  assert.equal(r.monthlyRate,3500);
});
test("a monthly salary printed as one piece is not an hourly wage",()=>{
  const rows=[1,2,3].map(m=>pay(m,[{label:"Kuukausipalkka",quantity:1,amount:3500}],m===2?"09":"10"));
  const r=suggest(backup(rows));assert.equal(r.wageModel,"monthly");assert.equal(r.monthlyRate,3500);
});
test("hourly wage plus separate production premium uses observed rate",()=>{
  const r=suggest(backup(hourly),40);assert.equal(r.wageModel,"hourly");
  assert.equal(r.baseEstimate,52000);assert.equal(r.avgHourlyRate,25);
});
test("ordinary hourly wage can be recognized without production premium",()=>{
  const rows=[1,2,3].map(m=>pay(m,[{label:"Tuntipalkka",quantity:80,amount:2000}]));
  const r=suggest(backup(rows),37.5);
  assert.equal(r.wageModel,"hourly");assert.equal(r.baseEstimate,48800);
});
test("unknown or conflicting salary models never invent a base salary",()=>{
  assert.equal(suggest(backup([pay(1,[]),pay(2,[]),pay(3,[])])).baseEstimate,null);
  const mixed=backup([...hourly,...monthly.map((v,i)=>({...v,values:{...v.values,payDate:"2026-0"+(i+4)+"-10",payPeriodStart:"2026-0"+(i+4)+"-01",payPeriodEnd:"2026-0"+(i+4)+"-08"}}))]);
  const r=suggest(mixed);
  assert.equal(r.wageModel,"unknown");assert.equal(r.baseEstimate,null);
});
test("unverified bonus and holiday rows remain optional",()=>{
  const rows=hourly.map((v,i)=>({...v,payLines:[
    ...v.payLines,...(i===1?[{label:"Tulospalkkio",amount:850},{label:"Lomaraha",amount:270}]:[])
  ]}));
  const r=suggest(backup(rows));assert.equal(r.bonus,850);assert.equal(r.holiday,270);
});
const scene={weekends:2,sat:8,sun:8,baseGross:42000,holiday:0,bonus:0,other:0,
 raise:0,raiseMonth:1,weekendGross:500,hourlyRate:25,ktaRate:25,
 limitA:60000,limitB:80000,rateA:30,rateB:32,extraA:45,extraB:45,otherDeductions:8};
test("regular manually supplied weekend gross is valid",()=>{
  const result=compute({...scene,weekendMethod:"manual"});
  assert.equal(result.grossPerWeekend,500);assert.equal(result.current.gross,43000);
});
test("special TES model cannot run without user confirmation",()=>{
  assert.throws(()=>compute({...scene,weekendMethod:"paylines",rulesConfirmed:false}),/Vahvista/);
  const confirmed=compute({...scene,weekendMethod:"paylines",rulesConfirmed:true});
  assert.ok(confirmed.grossPerWeekend>500);
});
test("unfilled weekend estimate is not treated as a zero-pay prediction",()=>{
  assert.throws(()=>compute({...scene,weekendGross:0,weekendMethod:"manual"}),/Anna viikonlopun/);
  assert.doesNotThrow(()=>compute({...scene,weekends:0,weekendGross:0}));
});
test("unknown record year and duplicate payroll events fail conservatively",()=>{
  assert.throws(()=>suggest(backup([])),/palkkalaskelmia/);
  assert.throws(()=>suggest(backup([...hourly,hourly[0]])),/ristiriidat/);
});
test("UI explicitly marks user-confirmed TES and bonus optional, keeps full comparison",()=>{
 assert.ok(html.includes('id="rulesConfirmed"'));
 assert.ok(html.includes('id="planYear"'));
 assert.ok(html.includes('id="allSamples"'));
 assert.ok(html.includes('id="wageModelNote"'));
});
test('confirmed separate same-day payments never select arbitrary YTD',()=>{
 const a={...hourly[0],payEventId:'pay-a',resolution:'confirmed-distinct',distinctFrom:['pay-b']};
 const b={...a,payEventId:'pay-b',distinctFrom:['pay-a'],values:{...a.values,ytdTaxableIncome:9999}};
 const first=suggest(backup([a,b])), second=suggest(backup([b,a]));
 assert.equal(first.latestYtd,null);assert.equal(second.latestYtd,null);
});

test("unknown or multiple payers retain imported gross without a fabricated annual estimate",()=>{
  for(const rows of [monthly.map(row=>({...row,incomeSourceId:null})),
    monthly.map((row,i)=>({...row,incomeSourceId:i===1?"job-b":"job"}))]) {
    const result=suggest(backup(rows));
    assert.equal(result.importedGross,10200);
    assert.equal(result.baseEstimate,null);assert.equal(result.latestYtd,null);
    assert.equal(result.ktaRate,null);assert.equal(result.deductionsRate,null);
  }
});


test("same tested special-case model computes an optional 16h preview from comparable hourly and KTA data",()=>{
  const history=suggest(backup(hourly));
  assert.equal(history.comparable,true);
  assert.equal(history.wageModel,"hourly");
  assert.equal(history.rateSamples,3);
  assert.equal(history.ktaSamples,3);
  assert.equal(history.avgHourlyRate,25);
  assert.equal(history.ktaRate,24);
  const preview=weekendEstimate(8,8,history.avgHourlyRate,history.ktaRate);
  assert.equal(preview.gross,1072);
  assert.deepEqual(JSON.parse(JSON.stringify(preview.breakdown)),{
    baseAmount:400,weekly50:96,weekly100:192,
    daily100:0,sunday:192,rest:192
  });
  const existing=compute({...scene,weekends:0,sat:8,sun:8,
    hourlyRate:25,ktaRate:24,weekendMethod:"paylines",rulesConfirmed:true});
  assert.equal(existing.grossPerWeekend,preview.gross);
  assert.equal(weekendEstimate(8,8,24.51,25.07).gross.toFixed(2),"1094.12");
});

test("a 16-hour data suggestion never grants permission to apply unfamiliar agreement rules",()=>{
  const found=weekendEstimate(8,8,24.51,25.07);
  assert.equal(found.gross.toFixed(2),"1094.12");
  assert.throws(()=>compute({...scene,weekends:1,weekendMethod:"paylines",
    hourlyRate:24.51,ktaRate:25.07,rulesConfirmed:false}),/Vahvista/);
  assert.throws(()=>weekendEstimate(8,8,0,25.07),/positiiviset/);
  assert.throws(()=>weekendEstimate(8,8,24.51,0),/positiiviset/);
  assert.throws(()=>weekendEstimate(25,8,24.51,25.07),/Lauantain/);
  const unknown=suggest(backup(hourly.slice(0,2)));
  assert.equal(unknown.wageModel,"unknown");
  assert.equal(unknown.rateSamples,2);
  assert.equal(unknown.ktaSamples,2);
  const mixed=backup(hourly.map((r,i)=>({...r,
    incomeSourceId:i===2?'job-b':'job'})));
  const unknownPayer=suggest(mixed);
  assert.equal(unknownPayer.comparable,false);
  assert.equal(unknownPayer.avgHourlyRate,null);
  assert.equal(unknownPayer.ktaRate,null);
  assert.equal(unknownPayer.ktaSamples,0);
});
