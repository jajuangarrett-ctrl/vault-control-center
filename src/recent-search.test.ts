import { describe, expect, it } from "vitest";
import { readRecentSearches, rememberSearch, recentSearchKey } from "./recent-search";
describe("recent search history",()=>{
  it("keeps exactly the five most recent distinct submitted queries",()=>{
    let history: string[]=[];
    for(const term of ["alpha","beta","gamma","delta","epsilon","zeta"])history=rememberSearch(history,term);
    expect(history).toEqual(["zeta","epsilon","delta","gamma","beta"]);
    expect(rememberSearch(history," BETA  ")).toEqual(["BETA","zeta","epsilon","delta","gamma"]);
  });
  it("deduplicates spacing and case and rejects empty or corrupted values",()=>{
    expect(readRecentSearches([null,"  ","sd advance","SD   Advance",5,"CalWORKs"])).toEqual(["sd advance","CalWORKs"]);
    expect(readRecentSearches({})).toEqual([]);
    expect(rememberSearch(["alpha"]," ")).toEqual(["alpha"]);
    expect(rememberSearch(["alpha"],"a".repeat(513))).toEqual(["alpha"]);
  });
  it("keeps different search modes scoped independently",()=>{
    expect(recentSearchKey("names")).not.toEqual(recentSearchKey("omni"));
  });
});
