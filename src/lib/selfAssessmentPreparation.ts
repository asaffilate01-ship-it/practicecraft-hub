import { validAccountingDate } from "./bookkeepingHandoff";

export function selfAssessmentForm(entity:string):"sa100"|"sa800"|"sa900"|null {
  switch(entity){
    case "sole_trader":return "sa100";
    case "partnership":return "sa800";
    case "trust":return "sa900";
    default:return null;
  }
}

export function buildSelfAssessmentPeriod(input:{tenantId:string;clientId:string;entityType:string;form:string;start:string;end:string}){
  if(!input.tenantId.trim()||!input.clientId.trim())throw new Error("Choose an authorised client");
  const expected=selfAssessmentForm(input.entityType);
  if(!expected||input.form!==expected)throw new Error("Choose a supported return type matching the client entity");
  if(!validAccountingDate(input.start)||!validAccountingDate(input.end)||!input.start.endsWith("-04-06")||input.end!==`${Number(input.start.slice(0,4))+1}-04-05`)throw new Error("Choose a full tax year from 6 April to the following 5 April");
  return {
    tenant_id:input.tenantId,client_id:input.clientId,period_start:input.start,period_end:input.end,
    period_type:expected,accounts_standard:"FRS 105",filing_deadline:null,status:"open" as const,sa_status:"not_started" as const,
  };
}
