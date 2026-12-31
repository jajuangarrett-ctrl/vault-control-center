import { describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
import { folderObjectiveRows, mountSavedHomepageObjectives } from './saved-homepage-objectives';
const topic = '02 Programs/Career Services';
const folder = topic+'/Career Services Tasks';
function rec(id:string,path=folder+'/'+id+'/'+id+' - Objective.md',status='do-soon'){
  return { taskFile:{path}, archived:false, record:{task_id:id,title:id,status,
    due:'2027-01-11',scheduled_for:'2027-01-08',people:['Pat'],subtasks:[
      {id:'s1',title:'Confirm hours',completed:false,status:'waiting',due:'2027-01-10',people:['Lee']},
      {id:'s2',title:'Complete draft',completed:true,status:'do-soon'}
    ]}};
}
// Deliberately no vault file opening, command execution, or network surface.
class Node {
  children:Node[]=[]; textContent=''; hidden=false; disabled=false; open=false; attrs:Record<string,string>={};
  listeners:Record<string,()=>unknown>={};
  constructor(public tag:string){}
  isConnected=true; parentElement?:Node;
  ownerDocument={ createElement:(tag:string)=>new Node(tag) };
  setAttribute(k:string,v:string){this.attrs[k]=v;}
  appendChild(x:Node){x.parentElement=this;this.children.push(x); return x;}
  addEventListener(k:string,v:()=>unknown){this.listeners[k]=v;}
  replaceChildren(){for(const c of this.children)c.parentElement=undefined;this.children=[];}
  all():Node[]{return [this,...this.children.reduce<Node[]>((s,c)=>s.concat(c.all()),[])];}
}
function fixture(){
  const one=rec('Outreach'),two=rec('Reporting',undefined,'completed');
  const index=[one,two,rec('Different',topic+' East/Career Services Tasks/Outside.md')];
  const manager={workspaceService:{list:()=>index,getById:(id:string)=>index.find(t=>t.record.task_id===id)},
    openHomepageObjectiveV1:vi.fn(),openHomepageActionV1:vi.fn(),openCaptureActionV1:vi.fn()};
  const getPlugin=vi.fn(()=>manager);
  const app={plugins:{getPlugin}} as unknown as App, host=new Node('div');
  const mount=()=>mountSavedHomepageObjectives(host as unknown as HTMLElement,app,topic);
  return {manager,app,index,host,getPlugin,mount,one,two};
}
describe('authoritative saved homepage tasks',()=>{
  it('finds canonical records recursively by path, not lookalike names, tags, attachments or guessed markdown bullets',()=>{
    const f=fixture(), raw=[...f.index,rec('Direct',topic+'/Odd bucket/Deep/Canonical.md'),{record:{title:'Draft notes'}}];
    const rows=folderObjectiveRows(raw,topic);
    expect(rows.map(r=>r.id)).toEqual(['Direct','Outreach','Reporting']);
    expect(rows[1].people).toEqual(['Pat']); expect(rows[1].actions[0].people).toEqual(['Lee']);
    expect(rows[1].when).toBe('2027-01-08');expect(rows[1].due).toBe('2027-01-11');
    expect(folderObjectiveRows(raw,topic+'/..')).toEqual([]);
  });
  it('does not promote converted originals, conflicting IDs, or archived records',()=>{
    const f=fixture(),a=rec('old'),b=rec('legacy'),c=rec('dupe'),d=rec('dupe'),s=rec('subdupe');
    Object.assign(a.record,{converted_to:{parent_task_id:'x'}});
    Object.assign(b.record,{__fjgConversionLinks:[{}]});
    s.record.subtasks.push({...s.record.subtasks[0]});
    const rows=folderObjectiveRows([...f.index,a,b,c,d,s,{...rec('archived'),archived:true}],topic);
    expect(rows.map(r=>r.id)).toEqual(['Outreach','subdupe','Reporting']);
    expect(rows[1].actions.map(x=>x.id)).toEqual(['s2']);
  });
  it('opens exact native objective/action workspaces and keeps action counts per open objective',async()=>{
    const f=fixture();f.mount();
    const find=(name:string)=>f.host.all().find(n=>n.textContent===name)!;
    expect(find('1 open objective · 1 open action · From Objective Manager')).toBeTruthy();
    expect(find('Completed objectives (1)')).toBeTruthy();expect(find('Actions (1 open of 2)')).toBeTruthy();
    await find('Outreach').listeners.click();await find('Confirm hours').listeners.click();
    expect(f.manager.openHomepageObjectiveV1).toHaveBeenCalledWith('Outreach',f.one.taskFile.path,expect.any(Function));
    expect(f.manager.openHomepageActionV1).toHaveBeenCalledWith('Outreach',f.one.taskFile.path,'s1',expect.any(Function));
    expect(f.manager.openCaptureActionV1).not.toHaveBeenCalled();
    expect(f.getPlugin).toHaveBeenCalledWith('fjg-task-manager');
  });
  it('rejects stale actions and moved objectives before opening',async()=>{
    const f=fixture();f.mount();
    const buttons=f.host.all().filter(n=>n.tag==='button');
    f.one.record.subtasks.shift();
    await buttons.find(n=>n.textContent==='Confirm hours')!.listeners.click();
    f.one.taskFile.path='Elsewhere/Same.md';
    await buttons.find(n=>n.textContent==='Outreach')!.listeners.click();
    expect(f.manager.openHomepageObjectiveV1).not.toHaveBeenCalled();expect(f.manager.openHomepageActionV1).not.toHaveBeenCalled();expect(f.manager.openCaptureActionV1).not.toHaveBeenCalled();
    expect(f.host.all().some(n=>!n.hidden&&n.textContent.includes('Could not open this item'))).toBe(true);
  });
  it('refreshes the live index without changing the saved homepage or invoking AI',async()=>{
    const f=fixture(); const rebuild=vi.fn(async()=>{f.one.record.subtasks[0].completed=true;});
    Object.assign(f.manager.workspaceService,{refresh:rebuild}); f.mount();
    const button=f.host.all().find(n=>n.textContent==='Refresh objectives')!;
    await button.listeners.click();
    expect(rebuild).toHaveBeenCalledTimes(1);
    expect(f.host.all().some(n=>n.textContent==='1 open objective · 0 open actions · From Objective Manager')).toBe(true);
    expect(f.host.all().find(n=>n.textContent==='Refresh objectives')?.disabled).toBe(false);
  });
  it('re-reads canonical objective status on editor close without writing the homepage',async()=>{
    const f=fixture();f.mount();
    await f.host.all().find(n=>n.tag==='button'&&n.textContent==='Outreach')!.listeners.click();
    f.one.record.status='waiting';
    const onClosed=f.manager.openHomepageObjectiveV1.mock.calls[0][2] as ()=>void;
    onClosed();
    expect(f.host.all().some(n=>n.textContent.startsWith('Waiting · When:'))).toBe(true);
  });
  it('never sends an older manager to a limited objective preview, but preserves its complete action editor',async()=>{
    const f=fixture();const limited=vi.fn();
    Object.assign(f.manager,{openHomepageObjectiveV1:undefined,openHomepageActionV1:undefined,openObjectiveWorkspace:limited});
    f.mount();
    const find=(name:string)=>f.host.all().find(n=>n.textContent===name)!;
    expect(find('Outreach').disabled).toBe(true);
    expect(find('Confirm hours').disabled).toBe(false);
    await find('Confirm hours').listeners.click();
    expect(f.manager.openCaptureActionV1).toHaveBeenCalledWith('Outreach','s1');
    expect(limited).not.toHaveBeenCalled();
  });
  it('degrades to a read-only display for missing bridges; no fake navigation when absent',()=>{
    const f=fixture(); Object.assign(f.manager,{openHomepageActionV1:undefined,openCaptureActionV1:undefined});f.mount();
    expect(f.host.all().find(n=>n.textContent==='Confirm hours')?.disabled).toBe(true);
    expect(f.host.all().find(n=>n.textContent==='Outreach')?.disabled).toBe(false);
    expect(f.host.all().some(n=>/Some links are unavailable/.test(n.textContent))).toBe(true);
    f.getPlugin.mockImplementation(()=>undefined as unknown as typeof f.manager);f.mount();
    expect(f.host.all().filter(n=>n.tag==='button').map(b=>b.textContent)).toEqual(['Refresh objectives']);
    expect(f.host.all().some(n=>/Enable or update FJG/.test(n.textContent))).toBe(true);
  });
});
