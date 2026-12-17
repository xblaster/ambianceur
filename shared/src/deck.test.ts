import { DECK } from "./deck";
import { CATEGORIES, LIMITS, PACKS } from "./protocol";

describe("paquet de questions intégré", () => {
  it("respecte le schéma et couvre au moins 7 à 8 parties sans répétition", () => {
    expect(DECK.length).toBeGreaterThanOrEqual(700);
    const ids = new Set<string>();
    const texts = new Set<string>();
    for (const q of DECK) {
      expect(q.id).toMatch(/^[a-z]+-\d{2}$/);
      expect(CATEGORIES).toContain(q.category);
      expect(PACKS).toContain(q.pack);
      expect(["vote", "yesno"]).toContain(q.type);
      expect(q.text.length).toBeGreaterThanOrEqual(LIMITS.questionMin);
      expect(q.text.length).toBeLessThanOrEqual(LIMITS.questionMax);
      expect(q.text.trim().endsWith("?")).toBe(true);
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
      const norm = q.text.trim().toLowerCase();
      expect(texts.has(norm)).toBe(false);
      texts.add(norm);
    }
  });

  it("propose au moins 30 questions par catégorie, avec les deux types", () => {
    for (const c of CATEGORIES) {
      const inCategory = DECK.filter((q) => q.category === c);
      expect(inCategory.length).toBeGreaterThanOrEqual(30);
      expect(inCategory.some((q) => q.type === "vote")).toBe(true);
      expect(inCategory.some((q) => q.type === "yesno")).toBe(true);
    }
  });

  it("propose au moins 30 questions par pack thématique, avec les deux types", () => {
    for (const p of PACKS) {
      const inPack = DECK.filter((q) => q.pack === p);
      expect(inPack.length).toBeGreaterThanOrEqual(30);
      expect(inPack.some((q) => q.type === "vote")).toBe(true);
      expect(inPack.some((q) => q.type === "yesno")).toBe(true);
    }
  });
});
