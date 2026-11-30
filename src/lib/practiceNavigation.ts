import {
  LayoutDashboard, Users, CheckSquare, BookOpen, Receipt, Wallet,
  FileText, Building2, ShieldCheck, CreditCard, FolderOpen, BarChart3,
  Settings, ChevronLeft, FilePlus2, Send, Briefcase,
  Landmark, Zap, UserPlus, ClipboardList, FileQuestion, PenTool,
  Eye, Crown, ChevronDown, HardHat, TrendingUp, Code2, PiggyBank,
  Globe, CalendarDays, Upload, FileSpreadsheet,
  ScanSearch, GraduationCap,
} from "lucide-react";
import { canUseModule, type StaffRole } from "@/practice/auth/staffSession";

export type NavItem = {
  title: string;
  url: string;
  icon: typeof LayoutDashboard;
  permission?: [string, string];
  extraPermissions?: Array<[string,string]>;
  featureKey?: string;
  moduleKey?: string;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
  defaultOpen?: boolean;
};

export const navGroups: NavGroup[] = [
  {
    label: "Core",
    defaultOpen: true,
    items: [
      { title: "Overview", url: "/", icon: LayoutDashboard },
      { title: "Practice Academy", url: "/academy", icon: GraduationCap },
      { title: "Practice analytics", url: "/analytics", icon: BarChart3, permission: ["reports", "view"], featureKey:"reports", moduleKey:"reports" },
      { title: "Clients", url: "/clients", icon: Users, permission: ["clients", "view"], featureKey: "clients", moduleKey: "clients" },
      { title: "Tasks", url: "/tasks", icon: CheckSquare, permission: ["tasks", "view"], featureKey: "tasks", moduleKey: "tasks" },
      { title: "Client Onboarding", url: "/client-onboarding", icon: UserPlus, permission: ["clients", "view"], featureKey: "clients", moduleKey: "clients" },
    ],
  },
  {
    label: "Bookkeeping",
    items: [
      { title: "Bookkeeping", url: "/bookkeeping", icon: BookOpen, permission: ["ledger", "view"], featureKey: "bookkeeping", moduleKey: "bookkeeping" },
      { title: "Bank Feeds", url: "/bank-feeds", icon: Landmark, permission: ["ledger", "view"], featureKey: "bookkeeping", moduleKey: "bookkeeping" },
      { title: "Receipt Reviews", url: "/receipt-reviews", icon: ScanSearch, permission: ["ledger", "view"], extraPermissions: [["ocr","view"]], featureKey: "bookkeeping", moduleKey: "bookkeeping" },
      { title: "Auto-Categorise", url: "/categorisation-rules", icon: Zap, permission: ["ledger", "view"], featureKey: "bookkeeping", moduleKey: "bookkeeping" },
      { title: "Quick Entry", url: "/invoice-entry", icon: BookOpen, permission: ["ledger", "view"], featureKey: "bookkeeping", moduleKey: "bookkeeping" },
      { title: "Multi-Currency", url: "/multi-currency", icon: Globe, permission: ["ledger", "view"], featureKey: "bookkeeping", moduleKey: "bookkeeping" },
      { title: "TB Import", url: "/import", icon: Upload, permission: ["ledger", "view"], featureKey: "bookkeeping", moduleKey: "bookkeeping" },
    ],
  },
  {
    label: "Compliance",
    items: [
      { title: "VAT (MTD)", url: "/vat", icon: Receipt, permission: ["vat", "view"], featureKey: "vat", moduleKey: "vat" },
      { title: "Payroll (RTI)", url: "/payroll", icon: Wallet, permission: ["payroll", "view"], featureKey: "payroll", moduleKey: "payroll" },
      { title: "Accounts", url: "/accounts", icon: FileText, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "AI Review Centre", url: "/review-centre", icon: ScanSearch, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "Self Assessment", url: "/self-assessment", icon: FileText, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "Charities & Gift Aid", url: "/charities", icon: Landmark, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "Partnerships & LLPs", url: "/partnerships", icon: Users, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "Corporation Tax", url: "/corporation-tax", icon: FileText, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "CIS", url: "/cis", icon: HardHat, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "MTD IT (ITSA)", url: "/itsa", icon: TrendingUp, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "iXBRL Tagging", url: "/ixbrl", icon: Code2, permission: ["accounts", "view"], featureKey: "accounts", moduleKey: "accounts" },
      { title: "Pensions", url: "/pensions", icon: PiggyBank, permission: ["payroll", "view"], featureKey: "payroll", moduleKey: "payroll" },
      { title: "Company Secretarial", url: "/secretarial", icon: Building2, permission: ["secretarial", "view"], featureKey: "secretarial", moduleKey: "secretarial" },
      { title: "Incorporations", url: "/incorporations", icon: FilePlus2, permission: ["incorporations", "view"], featureKey: "incorporations", moduleKey: "incorporations" },
    ],
  },
  {
    label: "Risk & Submissions",
    items: [
      { title: "Regulatory Readiness", url: "/regulatory-readiness", icon: ShieldCheck, permission: ["submissions", "view"], featureKey: "submissions", moduleKey: "submissions" },
      { title: "AML / KYC", url: "/aml", icon: ShieldCheck, permission: ["aml", "view"], featureKey: "kyc_aml", moduleKey: "kyc_aml" },
      { title: "AML Monitoring", url: "/aml/monitoring", icon: Eye, permission: ["aml", "view"], featureKey: "kyc_aml", moduleKey: "kyc_aml" },
      { title: "Submissions", url: "/submissions", icon: Send, permission: ["submissions", "view"], featureKey: "submissions", moduleKey: "submissions" },
    ],
  },
  {
    label: "Billing & Documents",
    items: [
      { title: "Billing", url: "/billing", icon: CreditCard, permission: ["billing", "view"], featureKey: "billing", moduleKey: "billing" },
      { title: "Proposals", url: "/proposals", icon: FileSpreadsheet, permission: ["billing", "view"], featureKey: "billing", moduleKey: "billing" },
      { title: "Documents", url: "/documents", icon: FolderOpen, permission: ["documents", "view"], featureKey: "documents", moduleKey: "documents" },
      { title: "Document Requests", url: "/documents/requests", icon: FileQuestion, permission: ["documents", "view"], featureKey: "documents", moduleKey: "documents" },
      { title: "Message Templates", url: "/documents/templates", icon: FileText, permission: ["templates","view"], featureKey:"documents", moduleKey:"documents" },
      { title: "e-Signatures", url: "/documents/signatures", icon: PenTool, permission: ["documents", "view"], featureKey: "documents", moduleKey: "documents" },
    ],
  },
  {
    label: "Productivity",
    items: [
      { title: "Time Recording", url: "/time", icon: ClipboardList, permission: ["tasks", "view"], featureKey: "tasks", moduleKey: "tasks" },
      { title: "Calendar", url: "/calendar", icon: CalendarDays, permission:["tasks","view"], featureKey: "practice_mgmt", moduleKey: "practice_mgmt" },
      { title: "Reports", url: "/reports", icon: BarChart3, permission: ["reports", "view"], featureKey: "reports", moduleKey: "reports" },
    ],
  },
  {
    label: "Practice",
    items: [
      { title: "Practice", url: "/practice", icon: Briefcase, permission: ["settings", "view"], featureKey: "practice_mgmt", moduleKey: "practice_mgmt" },
      { title: "Workflow Automation", url: "/practice/workflows", icon: Zap, permission: ["automations","view"], featureKey:"practice_mgmt", moduleKey:"practice_mgmt" },
      { title: "Integrations", url: "/practice/integrations", icon: Globe, permission: ["integrations","view"], featureKey:"practice_mgmt", moduleKey:"practice_mgmt" },
      { title: "Staff Users", url: "/practice/users", icon: Users, permission: ["settings","view"], featureKey:"practice_mgmt", moduleKey:"practice_mgmt" },
      { title: "Roles & Permissions", url: "/practice/roles", icon: ShieldCheck, permission: ["settings","view"], featureKey:"practice_mgmt", moduleKey:"practice_mgmt" },
      { title: "CH Wizard", url: "/practice/integrations/companies-house", icon: Building2, permission: ["secretarial", "view"], featureKey: "secretarial", moduleKey: "secretarial" },
      { title: "HMRC Wizard", url: "/practice/integrations/hmrc", icon: Receipt, permission: ["vat", "view"], featureKey: "vat", moduleKey: "vat" },
      { title: "Audit Log", url: "/practice/audit-log", icon: ClipboardList, permission: ["settings", "view"], featureKey: "practice_mgmt", moduleKey: "practice_mgmt" },
      { title: "Tenant Onboarding", url: "/practice/onboarding", icon: FilePlus2, permission: ["settings", "view"], featureKey: "practice_mgmt", moduleKey: "practice_mgmt" },
    ],
  },
];

export const bottomNav: NavItem[] = [
  { title: "Admin", url: "/admin", icon: Crown, permission: ["settings", "view"] },
  { title: "Settings", url: "/settings", icon: Settings, permission: ["settings", "view"] },
];

export type NavigationAccess={can:(module:string,action:string)=>boolean;features:Readonly<Record<string,boolean>>;role:StaffRole;administrator:boolean;staff:boolean};
export function canOpenWorkspace(item:NavItem,access:NavigationAccess){
  if(!access.staff||(item.url==="/admin"&&!access.administrator))return false;
  if(item.permission&&!access.can(...item.permission))return false;
  if(item.extraPermissions?.some(([m,a])=>!access.can(m,a)))return false;
  return (!item.featureKey||access.features[item.featureKey]===true)&&(!item.moduleKey||canUseModule(access.role,item.moduleKey));
}
export function visibleWorkspaces(access:NavigationAccess){
  return [...navGroups.flatMap(group=>group.items.map(item=>({...item,group:group.label}))),...bottomNav.map(item=>({...item,group:"Settings"}))].filter(item=>canOpenWorkspace(item,access));
}
export function activeWorkspacePath(pathname:string,paths:readonly string[]){
  const canonical=pathname==="/operations"?"/":pathname.startsWith("/accounts-intelligence")?pathname.replace("/accounts-intelligence","/review-centre"):pathname.startsWith("/kyc")?pathname.replace("/kyc","/aml"):pathname;
  return paths.filter(path=>canonical===path||(path!=="/"&&canonical.startsWith(path+"/"))).sort((a,b)=>b.length-a.length)[0]??null;
}
export function searchWorkspaces(access:NavigationAccess,term:string){
  const words=term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return visibleWorkspaces(access).filter(item=>words.every(word=>(item.title+" "+item.group+" "+item.url).toLowerCase().includes(word)));
}
