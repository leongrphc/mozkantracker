import { describe, expect, it } from "vitest";
import { sortListItems } from "../../shared/list-sort";

const items = [
  { title: "Şahsiyet", updatedAt: 1, rating: 8.4 },
  { title: "Ayla", updatedAt: 3, userRating: 7, rating: 7.9 },
  { title: "Çukur", updatedAt: 2, userRating: 9 },
  { title: "Bihter", updatedAt: 4 },
];

const titles = (sort: Parameters<typeof sortListItems>[1]) => sortListItems(items, sort).map((item) => item.title);

describe("sortListItems", () => {
  it("sorts by last update by default", () => {
    expect(titles("recent")).toEqual(["Bihter", "Ayla", "Çukur", "Şahsiyet"]);
  });

  it("puts unrated titles after rated ones and breaks ties by last update", () => {
    expect(titles("myRating")).toEqual(["Çukur", "Ayla", "Bihter", "Şahsiyet"]);
    expect(titles("tmdbRating")).toEqual(["Şahsiyet", "Ayla", "Bihter", "Çukur"]);
  });

  it("sorts titles with Turkish collation", () => {
    expect(titles("title")).toEqual(["Ayla", "Bihter", "Çukur", "Şahsiyet"]);
  });

  it("does not mutate the input", () => {
    sortListItems(items, "title");
    expect(items[0].title).toBe("Şahsiyet");
  });
});
