import {locationTree} from './location-tree.js?v=319';
// Plan only new records; existing matching siblings are reused, never overwritten.
export function planSpaceCopy(source,destination,selected,parent,makeId){
 const rows=locationTree(source), target=destination.map(x=>({...x})), ids=new Map(), writes=[];
 for(const x of rows){if(!x.available||!selected.has(x.id))continue;
 const parentId=ids.get(x.parentId)||parent||'';
 const match=target.find(y=>(y.parentId||'')===parentId&&y.name.trim().toLowerCase()===x.name.trim().toLowerCase());
 if(match){if(match.active===false)throw Error('Archived destination conflict: '+x.path);ids.set(x.id,match.id);continue;}
 const id=makeId();const data={name:x.name,type:x.type||'Space',order:Number(x.order)||0,parentId,active:true,mapVersion:0};ids.set(x.id,id);target.push({id,...data});writes.push({id,data});
 }return writes;
}
