import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Awards, category, parseOscarList, settle } from "../src/catalog/awards.ts";
import { movie, put, resetDb, sqlForTests, testApp } from "./fixtures.ts";

const sql = sqlForTests();
const awards = new Awards({
  built: "2026-12-03",
  films: {
    "1001": { o: [2, 5], y: 2025, w: { Oscars: ["Best Original Score"], BAFTA: ["Best Film"] } },
    "1002": { w: { Filmfare: ["Best Film", "Best Director"] } },
    "1003": { o: [6, 13], y: 2025, best: true },
    "1004": { o: [11, 14], y: 1997, best: true },
    "9999": { o: [20, 20], y: 2025 }, // not in the catalogue
  },
});
const t = testApp(sql, { awards });

afterAll(() => sql.end());
beforeEach(async () => {
  await resetDb(sql);
  await put(t.services, movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy", 55, 1200, 7.4));
  await put(t.services, movie(1002, "Sunheri Raat", "hi", "2024-06-01", 140, "18:Drama", 30, 800, 7.9));
  await put(t.services, movie(1003, "Midnight Crawl", "en", "2025-05-01", 101, "53:Thriller", 80, 900, 6.8));
  await put(t.services, movie(1004, "Old Classic", "en", "1997-05-05", 88, "18:Drama", 5, 1500, 8.0));
});

describe("awards", () => {
  it("lets Wikipedia's count win where Wikidata disagrees", () => {
    // more categories than the film won: the count stays, and only what Wikipedia confirms is named
    expect(settle({ o: [1, 2], y: 1959, best: true, w: { Oscars: ["Best Picture", "Best Original Score"], BAFTA: ["Best Film"] } }, [])).toEqual({ o: [1, 2], y: 1959, best: true, w: { Oscars: ["Best Picture"], BAFTA: ["Best Film"] } });
    expect(settle({ o: [1, 2], y: 1996, w: { Oscars: ["Best Original Musical Score", "Best Original Score"] } }, [])).toEqual({ o: [1, 2], y: 1996 });
    // a win for a film that is not on Wikipedia's list of winners is only a nomination
    expect(settle({ w: { Oscars: ["Best Supporting Actress"] } }, ["Best Supporting Actress"])).toEqual({ n: ["Best Supporting Actress"] });
    expect(settle({}, [])).toBeNull();
  });

  it("reads Wikipedia's table, leaving honorary awards out of the count and skipping rows it cannot read", () => {
    const row = (attrs: string, ...cells: string[]) => `<tr${attrs}>${cells.map((c) => `<td>${c}\n</td>`).join("")}</tr>`;
    const link = (a: string) => `<i><a href="/wiki/${a}" title="x">x</a></i>`;
    const html = `<table><tr><th>Film</th></tr>${row(' style="background:#EEDD82"', link("Slumdog_Millionaire"), '<a href="/wiki/2008_in_film">2008</a>', "8", "10")}${row("", link("Star_Wars_(film)"), "1977", "6(1)", "10<sup>[a]</sup>")}${row("", link("Toy_Story"), "1995", "0(1)", "3")}${row("", link("Odd"), "1990", "two", "3")}</table>`;
    expect(parseOscarList(html)).toEqual({
      rows: [
        { article: "Slumdog Millionaire", year: 2008, wins: 8, nominations: 10, bestPicture: true },
        { article: "Star Wars (film)", year: 1977, wins: 6, nominations: 10, bestPicture: false },
      ],
      skipped: 1,
    });
  });

  it("sorts award names into bodies and leaves the others out", () => {
    expect(category("Academy Award for Best Picture")).toEqual({ body: "Oscars", category: "Best Picture" });
    expect(category("Filmfare Critics Award for Best Actor")).toEqual({ body: "Filmfare", category: "Best Actor (Critics)" });
    expect(category("Palme d'Or")).toEqual({ body: "Cannes", category: "Palme d'Or" });
    expect(category("Cannes Best Director Award")).toEqual({ body: "Cannes", category: "Best Director Award" });
    expect(category("Saturn Award for Best Make-up")).toBeNull();
    expect(category("Academy Scientific and Technical Award")).toBeNull();
  });

  it("Discover gets the newest ceremony, the most Oscars and Hindi winners, only for films in the catalogue", async () => {
    const { json } = await t.get("/api/home");
    expect(json.awards.ceremony).toBe(2026);
    expect(json.awards.latest.map((f: any) => f.id)).toEqual(["1003", "1001"]);
    expect(json.awards.most.map((f: any) => f.id)).toEqual(["1004", "1003", "1001"]);
    expect(json.awards.hindi.map((f: any) => f.id)).toEqual(["1002"]);
    expect(json.awards.most[0].awards.oscars).toMatchObject({ count: 11, nominations: 14, bestPicture: true });
  });

  it("a film page carries its awards, and a catalogue with none leaves the field out", async () => {
    expect((await t.get("/api/movies/1001")).json.awards).toEqual({ oscars: { count: 2, nominations: 5, bestPicture: false, categories: ["Best Original Score"] }, nominated: [], others: [{ body: "BAFTA", categories: ["Best Film"] }] });
    expect((await t.get("/api/movies/1002")).json.awards.oscars).toBeNull();
    const none = testApp(sql);
    expect("awards" in (await none.get("/api/home")).json).toBe(false);
    expect("awards" in (await none.get("/api/movies/1001")).json).toBe(false);
  });
});
