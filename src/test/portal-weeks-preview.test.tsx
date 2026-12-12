import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ClientPreview from "@/portal/components/ClientPreview";
import { fileCount, groupByWeek, weekRange, weekStart } from "@/portal/lib/weeks";

const read = (file: string) => readFileSync(path.resolve(__dirname, "..", "..", file), "utf8");

// Ondřej Tupý, WhatsApp 12. 12. 2026: old uploads should get out of the way,
// one place per week. Saturday 12. 12. 2026 is the "today" below.
const TODAY = new Date(2026, 11, 12, 20, 0);
const at = (d: number, m: number, h = 12) => new Date(2026, m - 1, d, h).toISOString();

describe("files by week", () => {
  it("weeks run Monday to Sunday", () => {
    expect(weekStart(new Date(2026, 11, 13, 23, 0)).getDate()).toBe(7); // Sunday → Monday 7. 12.
    expect(weekStart(new Date(2026, 11, 14, 0, 30)).getDate()).toBe(14); // Monday stays
    expect(weekRange(new Date(2026, 11, 7))).toBe("7.–13. 12.");
    expect(weekRange(new Date(2026, 11, 28))).toBe("28. 12. – 3. 1.");
  });

  it("puts this week first and open, older weeks after it, nothing dropped", () => {
    const files = [
      { n: "a", t: at(1, 12) },
      { n: "b", t: at(11, 12) },
      { n: "c", t: at(9, 12) },
      { n: "d", t: at(20, 11) },
    ];
    const groups = groupByWeek(files, (f) => f.t, TODAY);
    expect(groups.map((g) => g.label)).toEqual(["Tento týden", "Minulý týden", "16.–22. 11."]);
    expect(groups[0].current).toBe(true);
    expect(groups[0].items.map((f) => f.n)).toEqual(["b", "c"]);
    expect(groups.flatMap((g) => g.items)).toHaveLength(4);
  });

  it("shows an empty current week instead of last week on top (Monday morning)", () => {
    const groups = groupByWeek([{ t: at(11, 12) }], (f) => f.t, new Date(2026, 11, 14, 8));
    expect(groups[0]).toMatchObject({ label: "Tento týden", current: true, items: [] });
    expect(groups[1].label).toBe("Minulý týden");
  });

  it("counts files in Czech", () => {
    expect([1, 2, 4, 5, 0].map(fileCount)).toEqual(["1 soubor", "2 soubory", "4 soubory", "5 souborů", "0 souborů"]);
  });

  it("is used by both upload lists", () => {
    expect(read("src/portal/components/SharedFiles.tsx")).toContain("groupByWeek(files, (f) => f.created_at)");
    expect(read("src/portal/components/Uploads.tsx")).toContain("groupByWeek(mine, (file) => file.uploadedAt)");
  });
});

describe("Očima klienta (admin preview)", () => {
  it("stops every write but lets the rest work", () => {
    const write = vi.fn();
    const look = vi.fn();
    const submit = vi.fn((event: Event) => event.preventDefault());
    render(
      <ClientPreview>
        <button type="button" data-zapis onClick={write}>
          Schválit
        </button>
        <button type="button" onClick={look}>
          Otevřít kartičku
        </button>
        <form onSubmit={(e) => submit(e.nativeEvent)}>
          <button type="submit">Uložit</button>
        </form>
      </ClientPreview>,
    );
    fireEvent.click(screen.getByText("Schválit"));
    fireEvent.click(screen.getByText("Otevřít kartičku"));
    fireEvent.click(screen.getByText("Uložit"));
    expect(write).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    expect(look).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toContain("nic neukládá");
  });

  it("marks the client's writing controls and wires the switch on Plánovač + Soubory", () => {
    expect(read("src/portal/components/Board.tsx")).toMatch(/onClick=\{onApprove\}[\s\S]{0,80}data-zapis/);
    expect(read("src/portal/components/Uploads.tsx")).toMatch(/input\.current\?\.click\(\)\}\s+data-zapis/);
    expect((read("src/portal/components/SharedFiles.tsx").match(/data-zapis/g) ?? []).length).toBe(4);
    const admin = read("src/portal/pages/AdminClient.tsx");
    expect(admin).toContain("Zobrazit očima klienta");
    expect(admin).toMatch(/<ClientPreview>\s+<Board [^>]*as="client"/);
    expect(admin).toMatch(/<ClientPreview>\s+<SharedFiles[\s\S]{0,120}as="client"/);
  });
});

describe("Soubory tells a filming client where footage goes", () => {
  it("points to Plánovač → Nahrát záběry when the client has the planner", () => {
    const files = read("src/portal/components/SharedFiles.tsx");
    expect(files).toContain("Natočené záběry nahrávejte v Plánovači tlačítkem Nahrát záběry.");
    expect(read("src/portal/PortalApp.tsx")).toContain('as="client" hasPlanner={hasPlanner}');
  });
});
