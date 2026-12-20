export const FOLDER_HOME_NAME = "Folder Home.md";
export const folderHomeNotePath = (path: string): string => path ? path + "/" + FOLDER_HOME_NAME : "";
export type HomeLink = { target: string; label: string; description: string };
export type FolderHomeContent = {
  title: string; intro: string; callout: string; groups: Array<{ title: string; links: HomeLink[] }>;
};

/** The optional note is still useful Markdown with the plugin disabled. Only
 * headings, a plain-text callout, and explicitly listed wiki links become UI. */
export function parseFolderHome(raw: string): FolderHomeContent {
  const home: FolderHomeContent = {title:"", intro:"", callout:"", groups:[]};
  const body = raw.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/, "");
  let group: FolderHomeContent["groups"][number] | undefined;
  let fence: string | undefined;
  for (const line of body.split(/\r?\n/)) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && /^\s*(`+|~+)\s*$/.test(line)) fence = undefined;
      continue;
    }
    if (fence) continue;
    const title = /^# (.+)$/.exec(line);
    const heading = /^## (.+)$/.exec(line);
    const callout = /^>\s*(?!\[!)(\S.+)$/.exec(line);
    const item = /^-\s+\[\[([^\[\]|#]+?)(?:\|([^\[\]]+))?\]\](?:\s+[—–-]\s+(.+))?\s*$/.exec(line);
    if (title && !home.title) home.title = title[1].trim();
    else if (heading) {
      group = {title: heading[1].trim(), links: []};
      home.groups.push(group);
    } else if (callout && !home.callout) home.callout = callout[1].trim();
    else if (item && group && item[1].trim() && group.links.length < 16) {
      const target = item[1].trim();
      group.links.push({target, label:item[2]?.trim() || target.split("/").pop() || target, description:item[3]?.trim() ?? ""});
    } else if (!group && !home.intro && /^[^>#\s-]/.test(line)) home.intro = line.trim();
  }
  home.groups = home.groups.filter(group => group.links.length).slice(0, 8);
  return home;
}
