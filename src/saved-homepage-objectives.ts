import type { App } from 'obsidian';
import { homeChild, safeHomePath } from './saved-homepage';

/** Only the manager's current canonical index is trusted, not prose, AI output,
 * filenames, related attachments, or identifiers stored in a generated page. */
type Row = { id: string; title: string; status: string; when: string; due: string; people: string[]; closed: boolean };
export type HomepageObjective = Row & { path: string; actions: Row[] };
interface Manager {
  workspaceService?: { list?: () => unknown; getById?: (id: string) => unknown; refresh?: () => unknown };
  openHomepageObjectiveV1?: (id: string, path: string, onClosed: () => void) => unknown;
  openHomepageActionV1?: (id: string, path: string, action: string, onClosed: () => void) => unknown;
  openCaptureActionV1?: (id: string, action: string) => unknown;
}
type Dict = Record<string, unknown>;
const obj = (v: unknown): Dict => typeof v === 'object' && v !== null ? v as Dict : {};
const str = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
const closed = (s: string) => s === 'completed' || s === 'archived';
function row(v: Dict, idKey: string): Row | undefined {
  const id = str(v[idKey]), title = str(v.title);
  if (!id || !title) return;
  const status = v.completed === true ? 'completed' : str(v.status);
  return { id, title, status, when: str(v.scheduled_for), due: str(v.due),
    people: Array.isArray(v.people) ? [...new Set(v.people.map(str).filter(Boolean))] : [], closed: closed(status) };
}
function order(a: Row, b: Row) {
  return Number(a.closed) - Number(b.closed) || (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
}
export function folderObjectiveRows(snapshot: unknown, folder: string): HomepageObjective[] {
  if (!safeHomePath(folder) || !Array.isArray(snapshot)) return [];
  const counts = new Map<string,number>();
  for (const entry of snapshot) {
    const id = str(obj(obj(entry).record).task_id);
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  }
  const result: HomepageObjective[] = [];
  for (const entry of snapshot) {
    const item = obj(entry), path = str(obj(item.taskFile).path);
    if (!homeChild(path, folder) || item.archived === true) continue;
    const record = obj(item.record), main = row(record, 'task_id');
    if (!main || counts.get(main.id) !== 1 || record.converted_to || (Array.isArray(record.__fjgConversionLinks) && record.__fjgConversionLinks.length)) continue;
    if (main.status === 'archived' || record.__fjgSourceArchived === true) continue;
    const actions: Row[] = [], seen = new Set<string>(), duplicates = new Set<string>();
    for (const value of Array.isArray(record.subtasks) ? record.subtasks : []) {
      const action = row(obj(value), 'id');
      if (!action) continue;
      if (seen.has(action.id)) duplicates.add(action.id);
      else { seen.add(action.id); actions.push(action); }
    }
    result.push({ ...main, path, actions: actions.filter(a => !duplicates.has(a.id) && a.status !== 'archived') });
  }
  return result.sort(order);
}
function currentManager(app: App): Manager | undefined {
  const api = (app as App & {plugins?: {getPlugin?: (id:string)=>unknown}}).plugins;
  return api?.getPlugin?.('fjg-task-manager') as Manager | undefined;
}
function displayStatus(r: Row): string {
  return [r.status ? r.status.replace(/(^|-)([a-z])/g, (_all,prefix:string,letter:string) => (prefix ? ' ' : '')+letter.toUpperCase()) : 'Status not set',
    r.when ? 'When: '+r.when : '', r.due ? 'Due: '+r.due : '', r.people.length ? 'People: '+r.people.join(', ') : ''].filter(Boolean).join(' · ');
}
function managerMessage() { return 'Enable or update FJG Objective Manager to see and open the objectives and actions for this folder.'; }
/** Mount into a dedicated, trusted host. No Markdown navigation or AI writes. */
export function mountSavedHomepageObjectives(host: HTMLElement, app: App, folderPath: string): void {
  const doc = host.ownerDocument;
  function el<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, value?: string): HTMLElementTagNameMap[K] {
    const node = doc.createElement(tag);
    if (value !== undefined) node.textContent = value;
    parent.appendChild(node); return node;
  }
  host.replaceChildren();
  const section = el(host, 'section'); section.className = 'fjg-homepage-objectives'; section.setAttribute('aria-label','Objectives and actions');
  el(section, 'h2', 'Objectives and actions');
  const refresh = el(section,'button','Refresh objectives'); refresh.type = 'button';
  refresh.title = 'Reload the Objective Manager index without rebuilding the homepage or using AI';
  const info = el(section,'p'); info.setAttribute('role','status');
  refresh.addEventListener('click',async () => {
    if (refresh.disabled) return;
    refresh.disabled = true;
    try {
      const live = currentManager(app);
      if (typeof live?.workspaceService?.refresh === 'function') await live.workspaceService.refresh();
      mountSavedHomepageObjectives(host,app,folderPath);
    } catch {
      info.textContent = 'Could not refresh the Objective Manager index. Try again.';
      refresh.disabled = false;
    }
  });
  let manager: Manager | undefined, rows: HomepageObjective[];
  try {
    manager = currentManager(app);
    if (typeof manager?.workspaceService?.list !== 'function') { info.textContent = managerMessage(); return; }
    const snapshot = manager.workspaceService.list();
    if (!Array.isArray(snapshot)) { info.textContent = managerMessage(); return; }
    rows = folderObjectiveRows(snapshot,folderPath);
  } catch { info.textContent = 'Objective Manager could not load its index. Reopen this homepage when the manager is ready.'; return; }
  if (!rows.length) { info.textContent = 'No tracked objectives in this folder or its subfolders.'; return; }
  const active = rows.filter(r => !r.closed), openActions = active.reduce((n,r)=>n+r.actions.filter(a=>!a.closed).length,0);
  const plural = (n:number,word:string)=>n+' '+word+(n===1?'':'s');
  info.textContent = plural(active.length,'open objective')+' · '+plural(openActions,'open action')+' · From Objective Manager';
  const message = el(section,'p'); message.hidden = true; message.setAttribute('role','status');
  const canOpenObj = typeof manager.openHomepageObjectiveV1 === 'function' && typeof manager.workspaceService?.getById === 'function';
  const canOpenAct = (typeof manager.openHomepageActionV1 === 'function' || typeof manager.openCaptureActionV1 === 'function') && typeof manager.workspaceService?.getById === 'function';
  if (!canOpenObj || !canOpenAct) {
    message.textContent = 'Some links are unavailable. Update FJG Objective Manager to 0.30.81 or later to open the full editable objective workspace.';
    message.hidden = false;
  }
  function itemButton(parent:HTMLElement, r:HomepageObjective, a?:Row) {
    const b = el(parent,'button',(a || r).title); b.type = 'button';
    b.title = 'Open '+(a ? 'action' : 'objective')+' in Objective Manager';
    b.setAttribute('aria-label',b.title+': '+(a || r).title);
    b.disabled = !(a ? canOpenAct : canOpenObj);
    b.addEventListener('click',async () => {
      try {
        const live = currentManager(app), service = live?.workspaceService;
        if (!live || typeof service?.getById !== 'function' || typeof service.list !== 'function') throw Error();
        const fresh = folderObjectiveRows(service.list(),folderPath).find(x=>x.id === r.id && x.path === r.path);
        if (!fresh || str(obj(obj(service.getById(r.id)).taskFile).path) !== fresh.path) throw Error();
        const onClosed = () => {
          // The manager owns edits. Re-read its synchronous canonical index after close.
          // An older/remounted homepage or disposed surface must not be redrawn.
          if (section.parentElement === host && host.isConnected) mountSavedHomepageObjectives(host,app,folderPath);
        };
        if (a) {
          if (!fresh.actions.some(x=>x.id===a.id)) throw Error();
          if (typeof live.openHomepageActionV1 === 'function') await live.openHomepageActionV1(r.id,fresh.path,a.id,onClosed);
          else if (typeof live.openCaptureActionV1 === 'function') await live.openCaptureActionV1(r.id,a.id);
          else throw Error();
        } else {
          if (typeof live.openHomepageObjectiveV1 !== 'function') throw Error();
          await live.openHomepageObjectiveV1(r.id,fresh.path,onClosed);
        }
      } catch {
        message.textContent = 'Could not open this item in Objective Manager. Check that the plugin is enabled and reopen this homepage to refresh the list.';
        message.hidden = false;
      }
    });
  }
  const list = el(section,'ul');
  let completedList: HTMLUListElement | undefined;
  for (const r of rows) {
    if (r.closed && !completedList) {
      const old = el(section,'details'); el(old,'summary','Completed objectives ('+(rows.length-active.length)+')');
      completedList = el(old,'ul');
    }
    const li = el(r.closed && completedList ? completedList : list,'li');
    itemButton(li,r); el(li,'div',displayStatus(r));
    if (!r.actions.length) continue;
    const detail = el(li,'details'), open = r.actions.filter(a=>!a.closed).length;
    el(detail,'summary','Actions ('+open+' open of '+r.actions.length+')');
    if (active.length === 1 && !r.closed) detail.open = true;
    const children = el(detail,'ul');
    for (const a of r.actions) { const child = el(children,'li'); itemButton(child,r,a); el(child,'div',displayStatus(a)); }
  }
}
