import { validAccountingDate } from "./bookkeepingHandoff";

export const payrollRateSource = "https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027";
export const payrollLoanSource = "https://www.gov.uk/government/publications/sl3-student-loan-deduction-tables/2026-to-2027-student-and-postgraduate-loan-deduction-tables";
export const payrollNiSource = "https://www.gov.uk/government/publications/cwg2-further-guide-to-paye-and-national-insurance-contributions/2026-to-2027-employer-further-guide-to-paye-and-national-insurance-contributions";

export type RegularFrequency = "weekly" | "monthly";
const DAY = 86400000;
export function payrollPeriod(payDate: string, frequency: string) {
  if (!validAccountingDate(payDate) || payDate < "1900-01-01" || payDate > "9998-12-31") throw new Error("Enter a valid payment date.");
  if (frequency !== "weekly" && frequency !== "monthly") throw new Error("Draft date derivation currently supports weekly and monthly payroll only.");
  const [year, month, date] = payDate.split("-").map(Number);
  const startYear = month > 4 || (month === 4 && date >= 6) ? year : year - 1;
  const taxYear = startYear + "/" + String(startYear + 1).slice(-2);
  const elapsedDays = (Date.parse(payDate) - Date.UTC(startYear,3,6)) / DAY;
  const taxPeriod = frequency === "weekly" ? Math.floor(elapsedDays / 7) + 1 :
    (year - startYear) * 12 + month - 3 - (date < 6 ? 1 : 0);
  return {taxYear,taxPeriod};
}
export function validateDraftRun(payDate: string, start: string, end: string, frequency: string) {
  const result = payrollPeriod(payDate, frequency);
  if (!validAccountingDate(start) || !validAccountingDate(end) || start > end || end > payDate) throw new Error("Confirm an earnings period ending on or before the payment date.");
  return result;
}

type LoanPlan = "none" | "plan_1" | "plan_2" | "plan_4" | "plan_5";
const thresholds = {
  weekly: {pt:24200,uel:96700,st:9600,plan_1:51730,plan_2:56509,plan_4:64990,plan_5:48076,postgrad:40384},
  monthly: {pt:104800,uel:418900,st:41700,plan_1:224166,plan_2:244875,plan_4:281625,plan_5:208333,postgrad:175000},
} as const;

export function regularDeductionCheck(input: {payDate:string; frequency:string; niCategory:string; director:boolean; confirmed:boolean; niEarningsPence:number; loanEarningsPence:number; loanPlan:string; postgraduate:boolean}) {
  const period = payrollPeriod(input.payDate,input.frequency);
  if (period.taxYear !== "2026/27" || input.niCategory !== "A" || input.director || !input.confirmed) throw new Error("Only confirmed, regular non-director category A earnings in 2026/27 are supported.");
  if (![input.niEarningsPence,input.loanEarningsPence].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999999)) throw new Error("Enter verified whole-pence earnings for each calculation.");
  if (!["none","plan_1","plan_2","plan_4","plan_5"].includes(input.loanPlan)) throw new Error("Confirm the applicable loan plan.");
  const t = thresholds[input.frequency as RegularFrequency];
  const earnings = input.niEarningsPence;
  const main = Math.max(0, Math.min(earnings,t.uel)-t.pt);
  const upper = Math.max(0,earnings-t.uel);
  // HMRC exact-percentage method: sum the bands, then round each
  // contribution to the nearest penny, exact half-pennies rounded down.
  const roundNi = (hundredths: number) => Math.floor((hundredths+49)/100);
  const loan = (threshold:number,rate:number) => Math.floor(Math.max(0,input.loanEarningsPence-threshold)*rate/10000)*100;
  return {
    ...period,
    employeeNiPence:roundNi(main*8+upper*2),
    employerNiPence:roundNi(Math.max(0,earnings-t.st)*15),
    studentLoanPence:input.loanPlan==="none"?0:loan(t[input.loanPlan as Exclude<LoanPlan,"none">],9),
    postgraduatePence:input.postgraduate?loan(t.postgrad,6):0,
  };
}
