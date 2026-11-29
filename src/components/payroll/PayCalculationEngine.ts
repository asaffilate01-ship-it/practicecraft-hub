/**
 * Retired legacy payroll interface. Historical constants below are not approved calculation inputs.
 */

// ── 2025/26 Tax Thresholds ──────────────────────
const PERSONAL_ALLOWANCE = 1257000; // £12,570 in pence
const BASIC_RATE_LIMIT   = 5027000; // £50,270
const HIGHER_RATE_LIMIT  = 12507000; // £125,070 (PA tapers to 0)
const PA_TAPER_THRESHOLD = 10000000; // £100,000

const BASIC_RATE  = 0.20;
const HIGHER_RATE = 0.40;
const ADDITIONAL_RATE = 0.45;

// ── NI Thresholds (Annual, Cat A) ──────────────
const NI_PRIMARY_THRESHOLD   = 1204800; // £12,048
const NI_UPPER_EARNINGS      = 5027200; // £50,272
const NI_EMPLOYEE_MAIN_RATE  = 0.08;
const NI_EMPLOYEE_UPPER_RATE = 0.02;
const NI_EMPLOYER_THRESHOLD  = 517500;  // £5,175
const NI_EMPLOYER_RATE       = 0.138;   // 13.8%

// ── Student Loan Thresholds (Annual) ───────────
const STUDENT_LOAN: Record<string, { threshold: number; rate: number }> = {
  plan_1: { threshold: 2449500, rate: 0.09 },
  plan_2: { threshold: 2729500, rate: 0.09 },
  plan_4: { threshold: 3139500, rate: 0.09 },
  plan_5: { threshold: 2500000, rate: 0.09 },
  postgrad: { threshold: 2100000, rate: 0.06 },
};

// ── Statutory Pay Rates ────────────────────────
const SSP_WEEKLY_PENCE = 11649; // £116.75 (2025/26)
const SMP_RATE_PENCE = 18727; // £187.18 or 90% of average weekly earnings (first 6 weeks at 90%, then flat)
const SPP_WEEKLY_PENCE = 18727;
const SAP_WEEKLY_PENCE = 18727;
const SHPP_WEEKLY_PENCE = 18727;

export type PayFrequency = "weekly" | "fortnightly" | "four_weekly" | "monthly";

const periodsPerYear: Record<PayFrequency, number> = {
  weekly: 52,
  fortnightly: 26,
  four_weekly: 13,
  monthly: 12,
};

export interface PayCalcInput {
  annualSalaryPence: number;
  hourlyRatePence?: number;
  hoursWorked?: number;
  overtimeHours?: number;
  overtimeRatePence?: number;
  frequency: PayFrequency;
  taxCode: string;
  niCategory: string;
  isDirector?: boolean;
  directorsNicMethod?: "annual" | "cumulative";
  studentLoanPlan?: string;
  postgradLoan?: boolean;
  pensionEmployeePct: number;
  pensionEmployerPct: number;
  pensionOptOut?: boolean;
  week1Month1?: boolean;
  // Absences in period
  holidayDays?: number;
  sickDays?: number;
  smpWeeks?: number;
  sppWeeks?: number;
  sapWeeks?: number;
  shppWeeks?: number;
  // YTD (for cumulative calculation)
  ytdGrossPence?: number;
  ytdTaxPence?: number;
  ytdNiPence?: number;
  currentPeriod?: number; // which period in the year (1-12 or 1-52)
  // Additional pay items
  bonusPence?: number;
  commissionPence?: number;
  // Deductions
  attachmentOfEarningsPence?: number;
}

export interface PayCalcResult {
  grossPence: number;
  basicPayPence: number;
  overtimePence: number;
  holidayPayPence: number;
  sickPayPence: number;
  smpPence: number;
  sppPence: number;
  sapPence: number;
  shppPence: number;
  bonusPence: number;
  commissionPence: number;
  taxPence: number;
  niEmployeePence: number;
  niEmployerPence: number;
  studentLoanPence: number;
  postgradLoanPence: number;
  pensionEmployeePence: number;
  pensionEmployerPence: number;
  attachmentOfEarningsPence: number;
  netPence: number;
  // Breakdown for payslip
  taxablePayPence: number;
  personalAllowancePence: number;
}

function parseTaxCode(code: string): { allowancePence: number; isScottish: boolean; isWelsh: boolean; isBR: boolean; isD0: boolean; isD1: boolean; isNT: boolean; isK: boolean } {
  const upper = (code || "1257L").toUpperCase().trim();
  
  if (upper === "BR") return { allowancePence: 0, isScottish: false, isWelsh: false, isBR: true, isD0: false, isD1: false, isNT: false, isK: false };
  if (upper === "D0") return { allowancePence: 0, isScottish: false, isWelsh: false, isBR: false, isD0: true, isD1: false, isNT: false, isK: false };
  if (upper === "D1") return { allowancePence: 0, isScottish: false, isWelsh: false, isBR: false, isD0: false, isD1: true, isNT: false, isK: false };
  if (upper === "NT") return { allowancePence: 0, isScottish: false, isWelsh: false, isBR: false, isD0: false, isD1: false, isNT: true, isK: false };
  
  const isScottish = upper.startsWith("S");
  const isWelsh = upper.startsWith("C");
  const isK = upper.includes("K");
  
  // Extract numeric part
  const numMatch = upper.match(/(\d+)/);
  const num = numMatch ? parseInt(numMatch[1]) : 1257;
  const allowancePence = num * 1000; // tax code 1257 = £12,570 = 1257000 pence
  
  return { allowancePence: isK ? -allowancePence : allowancePence, isScottish, isWelsh, isBR: false, isD0: false, isD1: false, isNT: false, isK };
}

/** @deprecated The legacy calculator is not safe for current payroll.
 * Use the restricted, non-persisting deduction check or independently verified payroll evidence. */
export function calculatePay(_input: PayCalcInput): PayCalcResult {
  throw new Error("Legacy payroll calculation disabled: verify PAYE, NI, statutory pay and pensions before preparing payroll.");
}

export { SSP_WEEKLY_PENCE, SMP_RATE_PENCE, SPP_WEEKLY_PENCE, SAP_WEEKLY_PENCE, SHPP_WEEKLY_PENCE };
