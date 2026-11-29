import {describe,it,expect} from "vitest";
import {acceptsRequestCategory,evidenceCoverage,evidenceFingerprint,isOpenRequest,linkedEvidenceCategory,requestCategory,safeClientDocumentPath,validateNewRequest,type LinkedEvidence} from "@/lib/documentRequestFlow";
const request={id:"r1",tenant_id:"t1",client_id:"c1",status:"pending",document_types:["prior_accounts","trial_balance"]};
const doc=(id:string,folder:string,patch:Partial<LinkedEvidence>={}):LinkedEvidence=>({id,tenant_id:"t1",client_id:"c1",request_id:"r1",document_type:"other",folder_path:folder,status:"pending",filename:id+".pdf",updated_at:"2026-11-01T10:00:00Z",storage_path:"t1/c1/portal/"+id+".pdf",...patch});
const accounts=doc("a","/portal/prior_accounts"),tb=doc("b","/portal/trial_balance");
describe("Document request handoff",()=>{
  it("recognises outstanding legacy and current statuses, not closed or unknown ones",()=>{
    for(const status of ["pending","sent","partially_fulfilled"])expect(isOpenRequest(status)).toBe(true);
    for(const status of ["fulfilled","cancelled","unknown"])expect(isOpenRequest(status)).toBe(false);
  });
  it("maps legacy human labels without treating all other-category evidence as interchangeable",()=>{
    expect(requestCategory("Bank Statement")).toBe("bank_statement");
    expect(requestCategory("P60")).toBe("payroll");
    expect(requestCategory("Proof of Address")).toBe("id_document");
    expect(requestCategory("Tax Return")).toBe("tax");
    expect(requestCategory("constructor")).toBeNull();
    expect(acceptsRequestCategory(["previous accounts"],"prior_accounts")).toBe(true);
    expect(acceptsRequestCategory(["prior_accounts"],"trial_balance")).toBe(false);
    expect(acceptsRequestCategory(["unmapped"],"other")).toBe(false);
    expect(acceptsRequestCategory([],"receipt")).toBe(true);
  });
  it("creates canonical pending portal requests and rejects malformed requirements",()=>{
    expect(validateNewRequest({title:" Accounts ",description:"  ",dueDate:"2026-12-31",categories:["prior_accounts","trial_balance"]})).toEqual({title:"Accounts",description:null,due_date:"2026-12-31",document_types:["prior_accounts","trial_balance"],status:"pending"});
    for(const patch of [{title:" "},{dueDate:"2026-02-30"},{categories:[]},{categories:["Bank Statement"]},{categories:["receipt","receipt"]}])expect(()=>validateNewRequest({title:"Evidence",description:"",dueDate:"",categories:["receipt"],...patch})).toThrow();
  });
  it("requires linked evidence for every requested category within the same tenant and client",()=>{
    expect(evidenceCoverage(request,[accounts,tb])).toMatchObject({missing:[],canFulfil:true});
    expect(evidenceCoverage(request,[accounts,{...tb,tenant_id:"t2"}])).toMatchObject({missing:["trial_balance"],canFulfil:false});
    expect(evidenceCoverage(request,[accounts,{...tb,client_id:"c2"}]).canFulfil).toBe(false);
    expect(evidenceCoverage(request,[accounts,{...tb,request_id:"r2"}]).canFulfil).toBe(false);
    expect(evidenceCoverage(request,[accounts,{...tb,status:"archived"}]).canFulfil).toBe(false);
    expect(evidenceCoverage({...request,status:"fulfilled"},[accounts,tb]).canFulfil).toBe(false);
    expect(evidenceCoverage({...request,document_types:[]},[]).canFulfil).toBe(false);
    expect(evidenceCoverage(request,[accounts,tb,tb]).canFulfil).toBe(false);
  });
  it("keeps specialised portal folder categories distinct from the generic document type",()=>{
    expect(linkedEvidenceCategory(accounts)).toBe("prior_accounts");
    expect(linkedEvidenceCategory(tb)).toBe("trial_balance");
    expect(linkedEvidenceCategory({...accounts,document_type:"receipt"})).toBeNull();
    expect(linkedEvidenceCategory({...accounts,folder_path:"/portal/unknown"})).toBeNull();
    expect(evidenceCoverage(request,[accounts,{...tb,folder_path:"/"}]).missing).toEqual(["trial_balance"]);
    expect(evidenceCoverage({...request,document_types:["unmapped"]},[accounts,tb]).canFulfil).toBe(false);
  });
  it("detects stale confirmations when linked evidence or status changes",()=>{
    const fingerprint=evidenceFingerprint(request,[accounts,tb]);
    expect(evidenceFingerprint(request,[tb,accounts])).toBe(fingerprint);
    expect(evidenceFingerprint(request,[accounts,{...tb,updated_at:"later"}])).not.toBe(fingerprint);
    expect(evidenceFingerprint(request,[accounts])).not.toBe(fingerprint);
    expect(evidenceFingerprint({...request,status:"sent"},[accounts,tb])).not.toBe(fingerprint);
  });
  it("rejects out-of-scope storage paths and traversal",()=>{
    expect(safeClientDocumentPath("t1/c1/portal/a.pdf","t1","c1")).toBe(true);
    for(const path of ["t2/c1/a.pdf","t1/c2/a.pdf","t1/c1/../a.pdf","t1/c1/%2e%2e/a.pdf","t1/c1//a.pdf","t1/c1","/t1/c1/a.pdf"])expect(safeClientDocumentPath(path,"t1","c1")).toBe(false);
    expect(evidenceCoverage(request,[accounts,{...tb,storage_path:"t2/c1/b.pdf"}]).canFulfil).toBe(false);
  });
});
