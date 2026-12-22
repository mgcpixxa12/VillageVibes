import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {webcrypto} from "node:crypto";
import {moneyStage,moneyPermission} from "../leader-pilot.js";
const source=fs.readFileSync(new URL("../app.js",import.meta.url),"utf8");
const extract=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+1));
const users=[
 {uid:"submitter",schoolIds:["A"],pilotEnabled:true,role:"staff",perms:["submit"]},
 {uid:"reviewer",schoolIds:["A"],pilotEnabled:true,role:"leader",perms:["approvePending"]},
 {uid:"owner",schoolIds:["A"],pilotEnabled:true,role:"owner",perms:["processApproved"]},
 {uid:"other",schoolIds:["B"],pilotEnabled:true,role:"leader",perms:["approvePending"]},
 {uid:"wrongPosition",schoolIds:["A"],pilotEnabled:true,role:"leader",perms:[]},
 {uid:"optout",schoolIds:["A"],pilotEnabled:true,role:"leader",perms:["approvePending"],notificationSettings:{moneyRequests:false}},
 {uid:"receipts",schoolIds:["A"],pilotEnabled:true,role:"leader",perms:["addReceipts"]}
];
function fixture(){
  const state={session:users[1],users,moneyRequests:[],selectedMoneyApprovalIds:[]};
  const requests=new Map([["r",{id:"r",status:"pendingDoso",requestSchoolId:"A",submittedByUid:"submitter",workflowRevision:1,items:[]}]]);
  state.moneyRequests=[{...requests.get("r")}];
  const alerts=new Map(),result=[];
  const ctx=vm.createContext({console:{warn(){}},state,leaderPilotEnabled:true,db:{},crypto:webcrypto,moneyStage,moneyPermission,doc:(db,...parts)=>parts.join("/"),inboxRef:(uid,id)=>uid+"/"+id,serverTimestamp:()=>123,
    notificationSettingEnabled:(u,k)=>u.notificationSettings?.[k]!==false,notificationAllowedForUser:()=>true,isSystemAdmin:()=>false,isToolActive:()=>true,hasConfiguredToolAccess:()=>true,
    userSchoolMatchesScope:(ids,u)=>ids.some(id=>u.schoolIds.includes(id)),hasToolPermission:(u,t,k)=>u.perms.includes(k),canOpenTool:()=>true,allowedSchoolIds:(u=state.session)=>u.schoolIds,
    runTransaction:async(db,fn)=>{const pending=[];const out=await fn({get:async path=>({exists:()=>requests.has(path.split("/").pop()),data:()=>structuredClone(requests.get(path.split("/").pop()))}),update:(path,patch)=>pending.push([path.split("/").pop(),patch])});for(const [id,p] of pending)requests.set(id,{...requests.get(id),...p});return out;},
    setDoc:async(id,data)=>{if(alerts.has(id))throw Error("duplicate");alerts.set(id,data)},
    getUserUsedName:u=>u.uid,openApprovalPasswordModal:()=>{},finishMoneyMutation:async(message,failures)=>result.push({message,failures})});
  vm.runInContext([extract("function moneyRecipientEligible","async function finishMoneyMutation"),extract("function requireMoneyPermission","function validateMoneySubmission"),extract("function moneyEventPatch","async function saveEditedDeniedMoneyRequest"),extract("async function approveMoneyRequests","async function submitMoneyRequest")].join("\n"),ctx);
  return {state,requests,alerts,result,ev:s=>vm.runInContext(s,ctx)};
}
test("recipient routing honors role, location, opt-out and avoids notifying actor",async()=>{
  const f=fixture();f.state.session=users[0];
  await f.ev('sendMoneyEvent({id:"r",requestSchoolId:"A",submittedByUid:"submitter"},"submitted","event1")');
  assert.deepEqual([...f.alerts.keys()],["reviewer/event1"]);
});
test("DOSO to owner, one approval only; stale approval does not overwrite",async()=>{
  const f=fixture();await f.ev('approveMoneyRequests(["r","r"],"pendingDoso",true)');
  assert.equal(f.requests.get("r").status,"pendingOwner");
  assert.equal(f.requests.get("r").workflowRevision,2);
  assert.equal(f.alerts.size,1);
  assert.equal([...f.alerts.values()][0].recipientUid,"owner");
  await f.ev('approveMoneyRequests(["r"],"pendingDoso",true)');
  assert.equal(f.requests.get("r").workflowRevision,2);assert.equal(f.alerts.size,1);
  assert.match(f.result.at(-1).message,/1 could not/);
});
test("approval rejects stale previously reviewed revision even while stage unchanged",async()=>{
  const f=fixture();f.requests.get("r").workflowRevision=3;
  await f.ev('approveMoneyRequests(["r"],"pendingDoso",true)');
  assert.equal(f.requests.get("r").status,"pendingDoso");assert.equal(f.alerts.size,0);
});
test("receipt append uses fresh saved array, not stale screen data",async()=>{
  const f=fixture();f.state.session=users[6];f.requests.set("r",{...f.requests.get("r"),status:"finalApproved",receipts:[{vendor:"Saved earlier"}]});
  await f.ev('moneyTransaction("r",["finalApproved"],"receipt",live=>({receipts:[...live.receipts,{vendor:"Next"}]}))');
  assert.equal(f.requests.get("r").receipts.length,2);assert.equal(f.requests.get("r").receipts[0].vendor,"Saved earlier");
});
