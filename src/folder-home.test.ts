import {expect,it} from "vitest";
import {folderHomeNotePath,parseFolderHome} from "./folder-home";

it("only expresses exact folder homes, not descendants or root",()=>{
  expect(folderHomeNotePath("")).toBe("");
  expect(folderHomeNotePath("Programs/Basic Needs")).toBe("Programs/Basic Needs/Folder Home.md");
  expect(folderHomeNotePath("Programs/Basic Needs/Events")).not.toBe(folderHomeNotePath("Programs/Basic Needs"));
});
it("keeps group order and parses curated paths, aliases and descriptions from portable Markdown",()=>{
  const home=parseFolderHome("---\r\nvcc-folder-home: true\r\n---\r\n# Basic Needs\n\nProgram shortcuts.\n\n> [!tip]\n> Quick paths for common work.\n\n## Start here\n- [[Programs/CalWORKs|CalWORKs]] — Related program\n- [[Reports/Data.md|Data]]\n## Empty\nNothing");
  expect(home).toEqual({title:"Basic Needs",intro:"Program shortcuts.",callout:"Quick paths for common work.",groups:[{title:"Start here",links:[
    {target:"Programs/CalWORKs",label:"CalWORKs",description:"Related program"},
    {target:"Reports/Data.md",label:"Data",description:""}
  ]}]});
});
it("ignores embeds, non-links, HTML and fenced examples instead of turning them into links",()=>{
  const home=parseFolderHome("# Pilot\n## Pins\n- ![[private.png]]\n```md\n- [[Should not render]]\n```\n<script>x()</script>\n- [[Go.md]]");
  expect(home.groups.flatMap(group=>group.links.map(link=>link.target))).toEqual(["Go.md"]);
});
