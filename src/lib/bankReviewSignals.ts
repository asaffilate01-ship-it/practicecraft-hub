export type BankReviewRow={id:string;bank_connection_id:string;client_id:string;transaction_date:string;description:string;amount_pence:number;reference:string|null;categorisation_status:string;journal_entry_id:string|null;confirmed_account_id:string|null};
export type ReviewSignal={kind:"duplicate_candidate"|"missing_journal"|"missing_category"|"invalid_amount";ids:string[];label:string};
/** Bounded, advisory checks on the currently loaded authorised records only.
 * Exact duplicate candidates are not proof of a duplicate payment or allocation. */
export function bankReviewSignals(rows:readonly BankReviewRow[]):ReviewSignal[]{
  const groups=new Map<string,BankReviewRow[]>();
  const signals:ReviewSignal[]=[];
  for(const row of rows){
    if(!Number.isSafeInteger(row.amount_pence)||row.amount_pence===0){
      signals.push({kind:"invalid_amount",ids:[row.id],label:"Invalid or zero recorded amount"});continue;
    }
    if(row.categorisation_status==="posted"&&!row.journal_entry_id)signals.push({kind:"missing_journal",ids:[row.id],label:"Posted status without journal reference"});
    if(["confirmed","posted"].includes(row.categorisation_status)&&!row.confirmed_account_id)signals.push({kind:"missing_category",ids:[row.id],label:"Confirmed or posted status without category"});
    const description=row.description.trim().toLocaleLowerCase("en-GB").replace(/\s+/g," ");
    if(!description||!row.client_id||!row.bank_connection_id)continue;
    const key=JSON.stringify([row.client_id,row.bank_connection_id,row.transaction_date,row.amount_pence,description,(row.reference??"").trim().toLocaleLowerCase("en-GB")]);
    const group=groups.get(key)??[];group.push(row);groups.set(key,group);
  }
  for(const group of groups.values())if(group.length>1)signals.push({kind:"duplicate_candidate",ids:group.map(r=>r.id),label:"Same account, date, amount, description and reference"});
  return signals;
}
