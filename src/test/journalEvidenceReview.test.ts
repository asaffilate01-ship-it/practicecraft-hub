import {describe,expect,it} from "vitest";
import {inspectJournalEvidence} from "@/lib/journalEvidenceReview";
const scope={tenantId:"practice-a",clientId:"client-a",journalId:"journal-a"};
const header={id:"journal-a",tenant_id:"practice-a",client_id:"client-a",entry_date:"2026-12-14",reference:"JNL-1",is_posted:false};
const line=(id:string,debit:number,credit:number)=>({id,journal_entry_id:"journal-a",account_id:"account-"+id,debit,credit,chart_of_accounts:{id:"account-"+id,tenant_id:"practice-a",code:"1000",name:"Cash"}});
const rows=[line("1",12,0),line("2",0,12)];
describe("scoped journal evidence review",()=>{
 it("checks complete visible balanced lines independently of recorded posting",()=>{
  expect(inspectJournalEvidence(scope,header,rows,2)).toMatchObject({status:"balanced",recordedPosted:false,debitPence:1200,creditPence:1200,lineCount:2});
  expect(inspectJournalEvidence(scope,{...header,is_posted:true},[rows[0]],1)).toMatchObject({status:"incomplete",recordedPosted:true});
 });
 it("withholds totals on partial or capped results",()=>{
  for(const count of [null,3,101,-1,1.5])expect(inspectJournalEvidence(scope,header,rows,count)).toMatchObject({status:"unavailable"});
  expect(inspectJournalEvidence(scope,header,null,0)).toMatchObject({status:"unavailable"});
 });
 it("rejects unexpected journal, client and tenant, and invalid dates",()=>{
  for(const patch of [{id:"foreign"},{tenant_id:"foreign"},{client_id:"foreign"},{client_id:null},{entry_date:"2026-02-30"}])expect(inspectJournalEvidence(scope,{...header,...patch},rows,2)).toMatchObject({status:"unavailable"});
 });
 it("does not accept duplicated IDs or unverified account and journal links",()=>{
  for(const row of [{...rows[1],id:rows[0].id},{...rows[1],journal_entry_id:"foreign"},{...rows[1],chart_of_accounts:null},{...rows[1],chart_of_accounts:{...rows[1].chart_of_accounts,tenant_id:"foreign"}},{...rows[1],account_id:"foreign"}])expect(inspectJournalEvidence(scope,header,[rows[0],row],2)).toMatchObject({status:"unavailable"});
 });
 it("shows invalid or empty data without certifying a balance",()=>{
  expect(inspectJournalEvidence(scope,header,[rows[0],line("2",0,12.001)],2)).toMatchObject({status:"invalid",debitPence:null,creditPence:null});
  expect(inspectJournalEvidence(scope,header,[],0)).toMatchObject({status:"incomplete",lineCount:0});
 });
});
