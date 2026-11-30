import { parsePence } from "./quickEntry";
type QuarterlyForm={client_id:string;obligation_id:string;update_type:string;income:string;expenses:string};
type Obligation={id:string;client_id:string;status:string;obligation_type:string};
type DeclarationForm={client_id:string;tax_year:string;total_income:string;total_deductions:string;total_tax_due:string};

export function buildItsaQuarterlyDraft(tenantId:string,form:QuarterlyForm,obligation:Obligation){
  if(!tenantId||!form.client_id||!form.obligation_id||form.update_type!=="quarterly"||obligation.id!==form.obligation_id||obligation.client_id!==form.client_id||obligation.status!=="open"||obligation.obligation_type!=="quarterly")throw new Error("Select an open quarterly obligation belonging to this client");
  const income=parsePence(form.income),expenses=parsePence(form.expenses);
  return {tenant_id:tenantId,client_id:form.client_id,obligation_id:obligation.id,update_type:"quarterly",total_income_pence:income,total_expenses_pence:expenses,net_profit_pence:income-expenses,status:"draft"};
}
export function buildItsaDeclarationDraft(tenantId:string,form:DeclarationForm){
  const year=/^(\d{4})-(\d{2})$/.exec(form.tax_year);
  if(!tenantId||!form.client_id||!year||String((Number(year[1])+1)%100).padStart(2,"0")!==year[2])throw new Error("Select a client and valid tax year");
  return {tenant_id:tenantId,client_id:form.client_id,tax_year:form.tax_year,total_income_pence:parsePence(form.total_income),total_deductions_pence:parsePence(form.total_deductions),total_tax_due_pence:parsePence(form.total_tax_due),status:"draft",declaration_accepted:false};
}
export function previewItsaProfit(income:string,expenses:string){
  try{return new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format((parsePence(income)-parsePence(expenses))/100);}catch{return "—";}
}
