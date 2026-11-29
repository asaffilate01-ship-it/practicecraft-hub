export type ScopedClientSelection={scope:string;id:string;name:string};
export function clientSessionScope(userId:string|undefined|null,tenantId:string|undefined|null,role:string|undefined|null,allowed:boolean){
  return allowed&&userId&&tenantId&&role?JSON.stringify([tenantId,userId,role]):"";
}
export function visibleClientSelection(selection:ScopedClientSelection|null,scope:string){
  return scope&&selection?.scope===scope?selection:null;
}
export const entityLabels:Record<string,string>={ltd:"Ltd company",sole_trader:"Sole trader",partnership:"Partnership",llp:"LLP",charity:"Charity",trust:"Trust"};
const entityPaths:Record<string,string[]>={
  ltd:["/accounts","/corporation-tax","/secretarial"],
  sole_trader:["/bookkeeping","/accounts","/self-assessment","/itsa"],
  partnership:["/partnerships","/accounts"],
  llp:["/partnerships","/accounts","/secretarial"],
  charity:["/charities","/accounts"],
  trust:["/self-assessment"],
};
export function clientWorkspacePaths(entity:string){
  return [...new Set(["/tasks","/documents","/documents/requests","/review-centre",...(entityPaths[entity]??[])])];
}
export function clientWorkspaceHref(path:string,clientId:string){
  return path+"?"+new URLSearchParams({client:clientId});
}
export function cleanSearchTerm(value:string){
  return value.normalize("NFKC").replace(/[^\p{L}\p{N} .'-]/gu," ").replace(/\s+/g," ").trim().slice(0,100);
}
export function exactTaskHref(taskId:string,clientId:string|null){
  const query=new URLSearchParams({task:taskId});
  if(clientId)query.set("client",clientId);
  return "/tasks?"+query;
}
