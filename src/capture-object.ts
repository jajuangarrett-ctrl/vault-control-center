import type { WorkspaceLeaf } from "obsidian";

export interface CaptureObjectOptions {
  includeNote?: boolean;
  openSource: (path:string, anchor?:string)=>void|Promise<void>;
  openConnections?: ()=>void;
  showNote?: ()=>void;
}

interface CaptureObjectBridge {
  mountObjectTabsV1(root:HTMLElement, path:string, leaf:WorkspaceLeaf, options:CaptureObjectOptions):()=>void;
  mountReadingCardsV1?(root:HTMLElement,path:string,options:CaptureObjectOptions):void;
}

export function captureObjectBridge(provider:unknown): CaptureObjectBridge|null {
  const bridge=provider as Partial<CaptureObjectBridge>|null;
  return typeof bridge?.mountObjectTabsV1==="function" ? bridge as CaptureObjectBridge : null;
}

export function mountCaptureObject(provider:unknown, root:HTMLElement, path:string, leaf:WorkspaceLeaf, options:CaptureObjectOptions):()=>void {
  const bridge=captureObjectBridge(provider);
  if(!bridge){root.textContent="Update Capture & Relate to open connected object views.";return ()=>{};}
  try{return bridge.mountObjectTabsV1(root,path,leaf,{...options,includeNote:false});}
  catch{root.textContent="Could not load Capture & Relate. Reopen Connections to retry.";return ()=>{};}
}
