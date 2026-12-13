import type {AgendaDraft} from "./scheduleAgenda";
import type {AgendaConversation} from "./agendaConversation";
import type {Schedule} from "./types";

export type AgendaChatStage="kind"|"details"|"confirm"|"conflict";
export type AgendaChatMessage={role:"assistant"|"user";text:string;clashes?:Schedule[]};
export type AgendaChatSnapshot={
 draft:AgendaDraft;conversation:AgendaConversation;stage:AgendaChatStage;messages:AgendaChatMessage[];
 mergeConfirmed:boolean;conflicts:Schedule[]|null;
};
/** 답변 이전의 불변 스냅샷. AI 사용량은 의도적으로 기록하지 않는다. */
export function createAgendaChatHistory(){
 let entries:AgendaChatSnapshot[]=[];
 return {
  push(s:AgendaChatSnapshot){entries=[...entries.slice(-39),{...s,draft:{...s.draft,propertyIds:[...s.draft.propertyIds]},conversation:{...s.conversation,pending:s.conversation.pending.map(p=>({...p}))},messages:[...s.messages],conflicts:s.conflicts?[...s.conflicts]:null}];},
  pop(){return entries.pop();},
  clear(){entries=[];},
 };
}
