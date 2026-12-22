import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {webcrypto} from "node:crypto";
import {pilotPassword,moneyStage,moneyPermission,moneyQueueSpecs,validateMoneyItems} from "../leader-pilot.js";
test("individual invitation codes are cryptographically generated, unique, not PINs",()=>{
  const codes=new Set(Array.from({length:200},()=>pilotPassword(webcrypto)));
  assert.equal(codes.size,200);for(const code of codes)assert.match(code,/^[0-9a-f]{36}$/);
});
test("legacy pending and canceled self-approval both appear in DOSO stage",()=>{
  assert.equal(moneyStage("pending"),"pendingDoso");assert.equal(moneyStage("selfDosoPasswordNeeded"),"pendingDoso");assert.equal(moneyStage("approved"),"pendingOwner");assert.equal(moneyPermission("pendingDoso"),"approvePending");
});
test("permission-scoped queries cover own requests and assigned stage/campuses only",()=>{
  const yes=new Set(["submit","approvePending"]);
  assert.deepEqual(moneyQueueSpecs("person",["A","A"],k=>yes.has(k)),[[["submittedByUid","==","person"]],[["requestSchoolId","==","A"],["status","in",["pendingDoso","pending","selfDosoPasswordNeeded"]]]]);
  assert.deepEqual(moneyQueueSpecs("person",[],()=>false),[]);
  const r=moneyQueueSpecs("person",["A"],k=>k==="addReceipts");assert.deepEqual(r,[[["requestSchoolId","==","A"],["status","in",["finalApproved"]]]]);
});
test("budget selection required, reject inaccessible code and invalid amounts",()=>{
  const good={requestTypeId:"type",budgetCode:"123",budgetCategory:"Supplies",customFields:[{required:true,type:"money",value:"12.00"}]};
  const type=id=>id==="type",code=i=>i.budgetCode==="123"&&i.budgetCategory==="Supplies";
  assert.doesNotThrow(()=>validateMoneyItems([good],type,code));
  assert.throws(()=>validateMoneyItems([{...good,budgetCode:"999"}],type,code),/budget/);
  assert.throws(()=>validateMoneyItems([{...good,budgetCategory:"wrong"}],type,code),/budget/);
  assert.throws(()=>validateMoneyItems([{...good,customFields:[{required:true,type:"money",value:""}]}],type,code),/required/);
  assert.throws(()=>validateMoneyItems([{...good,customFields:[{type:"money",value:"-42"}]}],type,code),/nonnegative/);
  assert.throws(()=>validateMoneyItems([],type,code),/lines/);
});
test("candidate rules have no broad signed-in catchall, and legacy rules are separate",()=>{
  const rules=fs.readFileSync(new URL("../firestore-pilot.rules",import.meta.url),"utf8");
  assert.match(rules,/match \/\{document=\*\*\} \{ allow read, write: if admin\(\); \}/);
  assert.match(rules,/REPLACE_WITH_VERIFIED_ADMIN_AUTH_UID/);
  assert.match(rules,/match \/pilotBudgetViews\/\{uid\}/);
  assert.match(rules,/match \/pilotInbox\/\{uid\}\/items\/\{id\}/);
  assert.doesNotMatch(rules,/match \/budgetCodes\//);
  for(let i=0;i<50;i++)assert.match(rules,new RegExp("budgetLine\\(lines,"+i+",allowed\\)"));
});
