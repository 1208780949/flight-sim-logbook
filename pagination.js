// Page indices are zero based internally; labels are one based.
export function pageState(count,size,requested){
 const total=Math.max(1,Math.ceil(count/size));
 const page=Math.max(0,Math.min(total-1,Number.isInteger(requested)?requested:0));
 return {page,total,start:page*size,end:Math.min(count,(page+1)*size)};
}
export function pageButtons(total,page){
 // Keep up to seven adjacent numbers visible, plus both ends and gap markers.
 const start=Math.max(0,Math.min(page-3,total-7));
 const end=Math.min(total-1,start+6);
 const numbers=[...new Set([0,...Array.from({length:end-start+1},(_,i)=>start+i),total-1])];
 return numbers.flatMap((n,i)=>i&&n-numbers[i-1]>1?[null,n]:[n]);
}
