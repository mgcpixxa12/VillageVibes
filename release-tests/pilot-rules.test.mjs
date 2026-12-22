import {test,before,after} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {collection,doc,getDoc,getDocs,setDoc,updateDoc,serverTimestamp,query,where,orderBy,limit} from "firebase/firestore";
const uid="fixture-admin",projectId="demo-village-vibes";
let env;
const stamp=()=>serverTimestamp(),authTime=()=>Math.floor(Date.now()/1000);
const permission=(enabled=true,positions=["__any__"])=>({enabled,positions});
const role=(money)=>({active:true,permissions:{moneyRequests:money,notifications:{moneyRequests:permission()}}});
const profile=(roleId,school,position="Lead")=>({accountType:"team",roleId,role:roleId,roles:[roleId],schoolIds:[school],teamPosition:position,active:true,pilotEnabled:true,passwordSet:true,notificationSettings:{inApp:true,moneyRequests:true}});
const eventId="00000000-0000-4000-8000-000000000001";
const event2="00000000-0000-4000-8000-000000000002";
const item={requestTypeId:"type",requestTypeName:"PO",budgetCode:"100",budgetCategory:"Supplies",customFields:[{label:"Amount",type:"money",value:"10"}]};
const start=(owner="submitter",school="A",status="pendingDoso")=>({status,requestSchoolId:school,schoolIds:[school],requestSchoolName:"Campus "+school,todayDate:"2026-12-21",requestedByDate:"2026-12-22",submittedByUid:owner,submittedByName:"Example",items:[item],createdAt:new Date(),updatedAt:new Date(),workflowRevision:1,lastEvent:"submitted",lastEventId:eventId,lastActionByUid:owner});
const dbFor=(u,time=authTime())=>env.authenticatedContext(u,{auth_time:time,firebase:{sign_in_provider:"password"}}).firestore();
const ref=(db,id)=>doc(db,"moneyRequests",id);
const flags=(actor,event,revision=2,id=event2)=>({lastActionByUid:actor,lastEvent:event,lastEventId:id,workflowRevision:revision,updatedAt:stamp()});
before(async()=>{
  if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error("Run through the Firestore emulator; never point this suite at production.");
  const rules=fs.readFileSync(new URL("../firestore-pilot.rules",import.meta.url),"utf8").replace("REPLACE_WITH_VERIFIED_ADMIN_AUTH_UID",uid);
  env=await initializeTestEnvironment({projectId,firestore:{rules}});
  await env.withSecurityRulesDisabled(async c=>{
    const db=c.firestore();
    const people={
      submitter:profile("submit","A"),doso:profile("review","A","DOSO"),wrongPosition:profile("review","A","Lead"),
      owner:profile("owner","A"),otherCampus:profile("review","B","DOSO"),receipt:profile("receipt","A"),
      setup:{...profile("submit","A"),passwordSet:false,passwordSetupRequired:true},
      disabled:{...profile("submit","A"),active:false},optout:{...profile("review","A","DOSO"),notificationSettings:{moneyRequests:false}}
    };
    await Promise.all([
      setDoc(doc(db,"appTools","moneyRequests"),{active:true,accessRoles:null}),
      setDoc(doc(db,"roles","submit"),role({submit:permission()})),
      setDoc(doc(db,"roles","review"),role({submit:permission(),approvePending:permission(true,["DOSO"])})),
      setDoc(doc(db,"roles","owner"),role({processApproved:permission()})),
      setDoc(doc(db,"roles","receipt"),role({addReceipts:permission()})),
      setDoc(doc(db,"pilotSettings","finance"),{revision:"v1"}),
      setDoc(doc(db,"pilotSettings","config"),{enabled:true}),
      setDoc(doc(db,"pilotLogin","100001"),{authEmail:"synthetic@test.invalid"}),
      setDoc(doc(db,"budgetCodes","raw"),{startingBalances:{B:{remaining:100}}}),
      setDoc(doc(db,"moneyRequestTypes","type"),{name:"PO"}),
      ...Object.entries(people).flatMap(([id,u])=>[
        setDoc(doc(db,"users",id),u),
        setDoc(doc(db,"pilotMembers",id),{roleId:u.roleId,schoolIds:u.schoolIds,teamPosition:u.teamPosition,active:u.active,pilotEnabled:true,notificationSettings:u.notificationSettings}),
        setDoc(doc(db,"pilotBudgetViews",id),{revision:"v1",roleId:u.roleId,teamPosition:u.teamPosition,schoolIds:u.schoolIds,codes:[{id:"code",code:"100",category:"Supplies"}],allowedBySchool:{[u.schoolIds[0]]:{"100":"Supplies"}}})
      ]),
      setDoc(ref(db,"a"),start()),setDoc(ref(db,"b"),start("otherCampus","B")),
      setDoc(ref(db,"ownerStage"),start("submitter","A","pendingOwner")),
      setDoc(ref(db,"legacy"),start("doso","A","selfDosoPasswordNeeded")),
      setDoc(ref(db,"receiptStage"),start("submitter","A","finalApproved")),
      setDoc(ref(db,"denyStage"),start("submitter","A","deniedByOwner"))
    ]);
  });
});
after(async()=>{await env?.cleanup()});
test("public gets only minimal directory entries; no user or roster enumeration",async()=>{
  const db=env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db,"pilotLogin","100001")));
  await assertFails(getDocs(collection(db,"pilotLogin")));
  await assertFails(getDoc(doc(db,"users","submitter")));
  await assertFails(getDocs(collection(db,"users")));
  await assertFails(getDoc(ref(db,"a")));
});
test("staff cannot elevate role or move their campus; disabled and incomplete accounts excluded",async()=>{
  const db=dbFor("submitter");
  await assertFails(updateDoc(doc(db,"users","submitter"),{roleId:"owner",role:"owner"}));
  await assertFails(updateDoc(doc(db,"users","submitter"),{schoolIds:["B"]}));
  await assertFails(getDoc(ref(dbFor("setup"),"a")));
  await assertFails(getDoc(doc(dbFor("disabled"),"users","disabled")));
  await assertFails(getDocs(collection(db,"users")));
  await assertFails(getDocs(collection(db,"budgetCodes")));
  await assertSucceeds(getDoc(doc(db,"pilotBudgetViews","submitter")));
  await assertFails(getDoc(doc(db,"pilotBudgetViews","otherCampus")));
});
test("scoped queries and admin override",async()=>{
  const doso=dbFor("doso");
  await assertSucceeds(getDocs(query(collection(doso,"moneyRequests"),where("requestSchoolId","==","A"),where("status","in",["pendingDoso","pending","selfDosoPasswordNeeded"]))));
  await assertFails(getDocs(collection(doso,"moneyRequests")));
  await assertFails(getDoc(ref(doso,"b")));
  await assertFails(getDoc(ref(dbFor("wrongPosition"),"a")));
  await assertSucceeds(getDocs(query(collection(dbFor("submitter"),"moneyRequests"),where("submittedByUid","==","submitter"))));
  await assertSucceeds(getDocs(collection(dbFor(uid),"moneyRequests")));
});
test("create only pending own school requests with authorized code/category",async()=>{
  const db=dbFor("submitter");
  const d={...start(),createdAt:stamp(),updatedAt:stamp()};
  await assertSucceeds(setDoc(ref(db,"new"),d));
  await assertFails(setDoc(ref(db,"forged"),{...d,submittedByUid:"doso"}));
  await assertFails(setDoc(ref(db,"approvedOnCreate"),{...d,status:"finalApproved"}));
  await assertFails(setDoc(ref(db,"foreignCampus"),{...d,requestSchoolId:"B",schoolIds:["B"]}));
  await assertFails(setDoc(ref(db,"badBudget"),{...d,items:[item,{...item,budgetCode:"999"}]}));
});
test("DOSO approval requires position, school and fresh password; duplicate approval rejected",async()=>{
  const patch={status:"pendingOwner",dosoApprovedByUid:"doso",dosoApprovedByName:"DOSO",dosoApprovedAt:stamp(),...flags("doso","dosoApproved")};
  await assertFails(updateDoc(ref(dbFor("submitter"),"a"),{...patch,dosoApprovedByUid:"submitter",lastActionByUid:"submitter"}));
  await assertFails(updateDoc(ref(dbFor("doso",authTime()-3600),"a"),patch));
  await assertSucceeds(updateDoc(ref(dbFor("doso"),"a"),patch));
  await assertFails(updateDoc(ref(dbFor("doso"),"a"),patch));
  await assertSucceeds(updateDoc(ref(dbFor("doso"),"legacy"),patch));
});
test("owner approval must be next stage and cannot rewrite original items",async()=>{
  const db=dbFor("owner"),p={status:"finalApproved",ownerApprovedByUid:"owner",ownerApprovedByName:"Owner",ownerApprovedAt:stamp(),...flags("owner","ownerApproved")};
  await assertFails(updateDoc(ref(db,"ownerStage"),{...p,items:[{...item,budgetCode:"999"}]}));
  await assertSucceeds(updateDoc(ref(db,"ownerStage"),p));
});
test("receipt only after approval, append-only, authorized budget codes",async()=>{
  const db=dbFor("receipt"),r={addedByUid:"receipt",vendor:"Shop",receiptDate:"2026-12-21",imageData:"",lines:[{description:"A",amount:"10",budgetCode:"100",budgetCategory:"Supplies"}]};
  const p={receipts:[r],...flags("receipt","receipt")};
  await assertFails(updateDoc(ref(db,"a"),p));
  await assertSucceeds(updateDoc(ref(db,"receiptStage"),p));
  await assertFails(updateDoc(ref(db,"receiptStage"),{receipts:[{...r,vendor:"altered"},r],...flags("receipt","receipt",3)}));
});
test("private money alerts must match submitted request and eligible recipient",async()=>{
  const db=dbFor("submitter");
  const alert={recipientUid:"doso",senderUid:"submitter",requestId:"new",eventId,event:"submitted",toolKey:"moneyRequests",targetTab:"pendingDoso",title:"New money request",body:"Review",schoolIds:["A"],cleared:false,createdAt:stamp()};
  const inbox=(d,u)=>doc(d,"pilotInbox",u,"items",eventId);
  await assertSucceeds(setDoc(inbox(db,"doso"),alert));
  await assertFails(setDoc(inbox(db,"otherCampus"),{...alert,recipientUid:"otherCampus"}));
  await assertFails(setDoc(inbox(db,"wrongPosition"),{...alert,recipientUid:"wrongPosition"}));
  await assertFails(setDoc(inbox(db,"optout"),{...alert,recipientUid:"optout"}));
  await assertFails(getDoc(inbox(db,"doso")));
  await assertSucceeds(getDocs(query(collection(dbFor("doso"),"pilotInbox","doso","items"),where("cleared","==",false),orderBy("createdAt","desc"),limit(40))));
  await assertSucceeds(updateDoc(inbox(dbFor("doso"),"doso"),{readBy:["doso"],clearedBy:["doso"],cleared:true}));
  await assertFails(updateDoc(inbox(dbFor("doso"),"doso"),{body:"edited"}));
});
test("denied requests may only be edited and resubmitted by their original requester",async()=>{
  const db=dbFor("submitter"), p={status:"pendingDoso",requestSchoolId:"A",requestSchoolName:"Campus A",schoolIds:["A"],todayDate:"2026-12-21",requestedByDate:"2026-12-22",items:[item],denialNote:"",deniedByUid:"",deniedByName:"",deniedAt:null,dosoApprovedByUid:null,dosoApprovedByName:"",dosoApprovedAt:null,ownerApprovedByUid:null,ownerApprovedByName:"",ownerApprovedAt:null,...flags("submitter","resubmitted")};
  await assertFails(updateDoc(ref(dbFor("doso"),"denyStage"),{...p,lastActionByUid:"doso"}));
  await assertSucceeds(updateDoc(ref(db,"denyStage"),p));
});
