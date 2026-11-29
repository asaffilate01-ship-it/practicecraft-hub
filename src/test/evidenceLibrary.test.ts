import {describe,it,expect} from "vitest";
import {staffEvidencePath,canReadLibraryPath,libraryCategory,libraryCategoryId,normaliseEvidenceTags,batchHasUncertainSave} from "@/lib/evidenceLibrary";
const tenantId="00000000-0000-4000-8000-000000000001",clientId="00000000-0000-4000-8000-000000000002",id="00000000-0000-4000-8000-000000000003";
const other="00000000-0000-4000-8000-000000000004";
const scope={tenantId,clientId};
describe("Unified evidence library",()=>{
  it("creates a unique scoped path using a sanitised file name",()=>{
    const path=staffEvidencePath(scope,"prior_accounts",id,"../annual accounts.pdf");
    expect(path).toBe(tenantId+"/"+clientId+"/staff/prior_accounts/"+id+"_.._annual_accounts.pdf");
    expect(canReadLibraryPath({tenant_id:tenantId,client_id:clientId,storage_path:path},scope)).toBe(true);
    expect(staffEvidencePath({tenantId,clientId:null},"other",id,"file.pdf")).toContain("/general/staff/other/");
  });
  it("rejects malformed scope and unsupported categories",()=>{
    expect(()=>staffEvidencePath({tenantId:"../tenant",clientId},"receipt",id,"file.pdf")).toThrow();
    expect(()=>staffEvidencePath(scope,"receipt","invalid","file.pdf")).toThrow();
    expect(libraryCategory("unknown")).toBeUndefined();
  });
  it("keeps practice-wide and selected-client downloads distinct",()=>{
    const row={tenant_id:tenantId,client_id:clientId,storage_path:staffEvidencePath(scope,"receipt",id,"file.jpg")};
    expect(canReadLibraryPath(row,{tenantId,clientId:other})).toBe(false);
    expect(canReadLibraryPath(row,{tenantId:other,clientId},true)).toBe(false);
    expect(canReadLibraryPath(row,{tenantId,clientId:null},true)).toBe(true);
    expect(canReadLibraryPath(row,{tenantId,clientId:null})).toBe(false);
    expect(canReadLibraryPath({...row,storage_path:tenantId+"/"+other+"/file.pdf"},scope,true)).toBe(false);
  });
  it("rejects general records with mismatched or unsafe object paths",()=>{
    const row={tenant_id:tenantId,client_id:null,storage_path:tenantId+"/general/file.pdf"};
    expect(canReadLibraryPath(row,{tenantId,clientId:null})).toBe(true);
    expect(canReadLibraryPath({...row,storage_path:tenantId+"/general/../file.pdf"},{tenantId,clientId:null})).toBe(false);
    expect(canReadLibraryPath({...row,storage_path:tenantId+"/"+clientId+"/file.pdf"},{tenantId,clientId:null},true)).toBe(false);
  });
  it("identifies staff and portal evidence consistently without trusting contradictory folders",()=>{
    expect(libraryCategoryId({document_type:"other",folder_path:"/staff/prior_accounts"})).toBe("prior_accounts");
    expect(libraryCategoryId({document_type:"other",folder_path:"/portal/trial_balance"})).toBe("trial_balance");
    expect(libraryCategoryId({document_type:"receipt",folder_path:"/staff/trial_balance"})).toBeNull();
    expect(libraryCategoryId({document_type:"other",folder_path:"/staff/trial_balance/extra"})).toBeNull();
    expect(libraryCategoryId({document_type:"accounts",folder_path:"/"})).toBe("prior_accounts");
  });
  it("normalises bounded tags and treats uncertain saves differently from confirmed duplicates",()=>{
    expect(normaliseEvidenceTags(" Year end, VAT, VAT, ")).toEqual(["Year end","VAT"]);
    expect(()=>normaliseEvidenceTags("x".repeat(41))).toThrow();
    expect(()=>normaliseEvidenceTags(Array.from({length:13},(_,i)=>String(i)).join(","))).toThrow();
    expect(batchHasUncertainSave([{name:"a",status:"received"},{name:"b",status:"duplicate"}])).toBe(false);
    expect(batchHasUncertainSave([{name:"a",status:"check"},{name:"b",status:"not attempted"}])).toBe(true);
  });
});
