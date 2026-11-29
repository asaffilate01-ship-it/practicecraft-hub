// @vitest-environment node
import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {activeWorkspacePath,searchWorkspaces,visibleWorkspaces,navGroups,bottomNav,type NavigationAccess} from "@/lib/practiceNavigation";
import {clientSessionScope,visibleClientSelection,clientWorkspacePaths,clientWorkspaceHref,cleanSearchTerm,exactTaskHref} from "@/lib/clientWorkspaceNavigation";
import {filterTask,taskCompletionDate,validateTaskForm,type TaskForm} from "@/lib/taskWorkflow";

const features=Object.fromEntries([...navGroups.flatMap(g=>g.items),...bottomNav].filter(item=>item.featureKey).map(item=>[item.featureKey!,true]));
const access:NavigationAccess={staff:true,administrator:true,can:()=>true,features,role:"owner"};
const paths=()=>visibleWorkspaces(access).map(w=>w.url);
const form:TaskForm={title:" Prepare accounts ",description:" Evidence ",priority:"high",dueDate:"2026-12-31",clientId:"general",status:"todo"};
describe("TaxLounge workspace navigation",()=>{
  it("exposes only actual registered routes without duplicates",()=>{
    const app=readFileSync("src/App.tsx","utf8");
    const visible=paths();
    expect(new Set(visible).size).toBe(visible.length);
    for(const path of visible)expect(app).toContain('path="'+path+'"');
    expect(visible).toContain("/practice/integrations");
    expect(visible).toContain("/practice/workflows");
  });
  it("honours staff, administrator, permission, role and entitlement gates",()=>{
    expect(visibleWorkspaces({...access,staff:false})).toEqual([]);
    expect(visibleWorkspaces({...access,administrator:false}).map(w=>w.url)).not.toContain("/admin");
    expect(visibleWorkspaces({...access,can:m=>m!=="ocr"}).map(w=>w.url)).not.toContain("/receipt-reviews");
    expect(visibleWorkspaces({...access,features:{...features,accounts:false}}).map(w=>w.url)).not.toContain("/review-centre");
    expect(visibleWorkspaces({...access,role:"payroll"}).map(w=>w.url)).not.toContain("/accounts");
    expect(visibleWorkspaces({...access,role:"payroll"}).map(w=>w.url)).toContain("/payroll");
  });
  it("finds the most specific active workspace and canonical aliases",()=>{
    expect(activeWorkspacePath("/documents/requests",paths())).toBe("/documents/requests");
    expect(activeWorkspacePath("/payroll/runs/123",paths())).toBe("/payroll");
    expect(activeWorkspacePath("/accounts-intelligence",paths())).toBe("/review-centre");
    expect(activeWorkspacePath("/operations",paths())).toBe("/");
    expect(activeWorkspacePath("/documents-invalid",paths())).toBeNull();
  });
  it("searches module names without bypassing permission checks",()=>{
    expect(searchWorkspaces(access,"workflow automation").map(w=>w.url)).toContain("/practice/workflows");
    expect(searchWorkspaces({...access,can:m=>m!=="automations"},"workflow automation")).toEqual([]);
    expect(searchWorkspaces(access,"unrecognised workspace")).toEqual([]);
  });
  it("never exposes selected client labels from a different identity or role",()=>{
    const scope=clientSessionScope("u","t","staff",true);
    const selection={scope,id:"client-a",name:"Client A"};
    expect(visibleClientSelection(selection,scope)).toEqual(selection);
    for(const other of [clientSessionScope("v","t","staff",true),clientSessionScope("u","other","staff",true),clientSessionScope("u","t","owner",true),clientSessionScope("u","t","staff",false)])expect(visibleClientSelection(selection,other)).toBeNull();
  });
  it("uses entity-relevant links and encodes record identifiers",()=>{
    expect(clientWorkspacePaths("charity")).toContain("/charities");
    expect(clientWorkspacePaths("sole_trader")).not.toContain("/corporation-tax");
    expect(clientWorkspacePaths("llp")).toContain("/partnerships");
    expect(clientWorkspaceHref("/accounts","a&b")).toBe("/accounts?client=a%26b");
    expect(exactTaskHref("task-1","client-1")).toBe("/tasks?task=task-1&client=client-1");
    expect(exactTaskHref("task-1",null)).toBe("/tasks?task=task-1");
  });
  it("bounds search terms and removes SQL-pattern and filter delimiters",()=>{
    expect(cleanSearchTerm("Acme%,_ (Ltd)")).toBe("Acme Ltd");
    expect(cleanSearchTerm("École Limited")).toBe("École Limited");
    expect(cleanSearchTerm("x".repeat(120))).toHaveLength(100);
  });
});
describe("Task workspace lifecycle",()=>{
  it("validates required fields, dates and known states",()=>{
    expect(validateTaskForm(form)).toEqual({title:"Prepare accounts",description:"Evidence",priority:"high",due_date:"2026-12-31",status:"todo"});
    for(const patch of [{title:" "},{dueDate:"2026-02-29"},{priority:"random"},{status:"unknown"}])expect(()=>validateTaskForm({...form,...patch})).toThrow();
  });
  it("distinguishes open, closed, owned and overdue tasks",()=>{
    const row={title:"VAT work",description:null,status:"awaiting_client" as const,due_date:"2026-11-28",assigned_to_user_id:"u"};
    expect(filterTask(row,"mine","vat","u","2026-11-29")).toBe(true);
    expect(filterTask(row,"overdue","","u","2026-11-29")).toBe(true);
    expect(filterTask({...row,status:"done"},"overdue","","u","2026-11-29")).toBe(false);
    expect(filterTask({...row,status:"cancelled"},"closed","","u","2026-11-29")).toBe(true);
    expect(filterTask({...row,due_date:"2026-11-29"},"overdue","","u","2026-11-29")).toBe(false);
  });
  it("retains recorded task completion time and clears it on reopen",()=>{
    const now=new Date("2026-11-29T12:00:00Z");
    expect(taskCompletionDate("done",undefined,now)).toBe(now.toISOString());
    expect(taskCompletionDate("done",{status:"done",completed_at:"2026-11-01T12:00:00Z"},now)).toBe("2026-11-01T12:00:00Z");
    expect(taskCompletionDate("todo",{status:"done",completed_at:"2026-11-01T12:00:00Z"},now)).toBeNull();
  });
});
