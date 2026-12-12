// Display minute resolution without rounding each imported flight before summation.
export const blockMinutes = seconds => Math.round(seconds / 60);
export function formatBlock(seconds){
 if(seconds==null||!Number.isFinite(seconds)||seconds<0)return '—';
 const minutes=blockMinutes(seconds);return `${Math.floor(minutes/60)}:${String(minutes%60).padStart(2,'0')}`;
}
// Compact input: one or two digits = minutes; three or more = HMM/HHMM.
// Colon input permits a single minute digit. Explicit H:MM:SS is accepted for pasting old values.
export function parseBlock(input){
 const s=String(input??'').trim();let h=0,m=0,sec=0,match;
 if(/^\d{1,2}$/.test(s))m=Number(s);
 else if(/^\d{3,6}$/.test(s)){h=Number(s.slice(0,-2));m=Number(s.slice(-2));if(m>=60)return null;}
 else if((match=/^(\d{1,4}):([0-5]?\d)(?::([0-5]?\d))?$/.exec(s))){h=Number(match[1]);m=Number(match[2]);sec=Number(match[3]||0);}
 else if((match=/^(\d{1,4})\s*h(?:\s*(\d{1,2})\s*m?)?$/i.exec(s))){h=Number(match[1]);m=Number(match[2]||0);if(m>=60)return null;}
 else return null;
 const seconds=(h*60+m+Math.round(sec/60))*60;return seconds<=3600000?seconds:null;
}
export function editedBlockHours(input,oldHours=null){
 const secs=parseBlock(input);if(secs==null)throw Error('Invalid block time. Enter hours:minutes (e.g. 2:15) or compact digits (215). Maximum 1000 hours.');
 // Avoid changing imported precision simply because another field was edited.
 return oldHours!=null&&formatBlock(oldHours*3600)===formatBlock(secs)?oldHours:secs/3600;
}
