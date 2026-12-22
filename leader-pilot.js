// Pure workflow helpers shared by the UI and local regression tests.
export function pilotPassword(random=globalThis.crypto){
  // 18 random bytes = 144 bits, 36 hexadecimal characters.
  const bytes=random.getRandomValues(new Uint8Array(18));
  return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
export function moneyStage(status){
  return ({pending:"pendingDoso",selfDosoPasswordNeeded:"pendingDoso",approved:"pendingOwner"})[status]||status||"";
}
export function moneyPermission(stage){
  return ({pendingDoso:"approvePending",pendingOwner:"processApproved",finalApproved:"addReceipts"})[stage]||"";
}
export function moneyQueueSpecs(uid,schools,allowed){
  const q=[];
  if(allowed("submit"))q.push([["submittedByUid","==",uid]]);
  const statuses=[];
  if(allowed("approvePending"))statuses.push("pendingDoso","pending","selfDosoPasswordNeeded");
  if(allowed("processApproved"))statuses.push("pendingOwner","approved","finalApproved");
  if(allowed("addReceipts")&&!statuses.includes("finalApproved"))statuses.push("finalApproved");
  if(statuses.length)for(const id of [...new Set(schools)])q.push([["requestSchoolId","==",id],["status","in",statuses]]);
  return q;
}
export function validateMoneyItems(items,findType,findBudget){
  if(!Array.isArray(items)||!items.length||items.length>50)throw Error("Enter between 1 and 50 request lines.");
  for(const item of items){
    if(!findType(item.requestTypeId))throw Error("A request type is no longer available.");
    if(!item.budgetCode||!item.budgetCategory||!findBudget(item))throw Error("Choose a valid budget code and matching category for every line.");
    for(const f of item.customFields||[]){
      const val=String(f.value??"").trim();
      if(f.required&&!val)throw Error("Complete every required field.");
      if(val.length>4000)throw Error("A field is too long (maximum 4,000 characters).");
      if(val&&["money","number"].includes(f.type)&&(!/^\d+(\.\d+)?$/.test(val)||!Number.isFinite(Number(val))))throw Error("Enter a valid nonnegative number or amount.");
    }
  }
}
