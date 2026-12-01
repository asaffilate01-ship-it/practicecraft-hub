import { parsePence } from "./quickEntry";
import { validAccountingDate } from "./bookkeepingHandoff";

export function buildManualBankAmount(amount:string,direction:string,date:string):number {
  if (!validAccountingDate(date)) throw new Error("Enter a valid transaction date");
  if (direction!=="debit"&&direction!=="credit") throw new Error("Choose debit or credit");
  const pence=parsePence(amount);
  if(pence===0)throw new Error("Enter a non-zero amount");
  return direction==="debit"?-pence:pence;
}

type Account={id:string;code:string;is_active:boolean;account_type:string};
export function requireReviewCategory(accountId:string,bankLedgerId:string|null|undefined,accounts:readonly Account[]):void{
  const bank=accounts.find(account=>account.id===bankLedgerId);
  if(!bank||!bank.is_active||bank.account_type!=="asset"||!bank.code.startsWith("10"))throw new Error("Choose a valid active bank/cash ledger mapping");
  if(accountId===bankLedgerId||!accounts.some(account=>account.id===accountId&&account.is_active))throw new Error("Choose an active ledger category different from the bank account");
}
