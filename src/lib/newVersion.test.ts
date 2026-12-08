import { isOutdatedBuild, reloadForNewVersion } from "./newVersion";

const memory = (): Storage => {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
};

describe("A new version of the app", () => {
  it("is recognised from each browser's message for a page file that's gone", () => {
    expect(isOutdatedBuild("'text/html' is not a valid JavaScript MIME type for module script 'https://x/assets/DashboardPage-BJN98M7T.js'.")).toBe(true);
    expect(isOutdatedBuild("Failed to fetch dynamically imported module: https://x/assets/A.js")).toBe(true);
    expect(isOutdatedBuild("Importing a module script failed.")).toBe(true);
    expect(isOutdatedBuild("Cannot read properties of undefined")).toBe(false);
  });

  it("reloads once, not again within a minute", () => {
    const storage = memory();
    const reload = vi.fn();
    expect(reloadForNewVersion(storage, reload)).toBe(true);
    expect(reloadForNewVersion(storage, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
