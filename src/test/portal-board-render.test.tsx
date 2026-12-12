import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalBoardCard } from "@/portal/lib/types";

const rows: PortalBoardCard[] = [];

const base = {
  client_id: "k1",
  kind: "video" as const,
  note: null,
  due_date: null,
  link: null,
  stats: {},
  approved_at: null,
  created_at: "2026-12-04T10:00:00Z",
  updated_at: "2026-12-04T10:00:00Z",
};

vi.mock("@/portal/lib/session", () => ({
  usePortalSession: () => ({ session: { user: { id: "u-client" } }, clientId: "k1", role: "client" }),
}));

vi.mock("@/portal/lib/db", () => {
  const query = {
    select: () => query,
    eq: () => Promise.resolve({ data: rows, error: null }),
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    db: { from: () => query, rpc: vi.fn() },
    supabase: { channel: () => channel, removeChannel: vi.fn() },
  };
});

import Board from "@/portal/components/Board";

beforeEach(() => {
  rows.length = 0;
  rows.push(
    { ...base, id: "1", stage: "napady", position: 1, title: "Můj nápad", created_by: "u-client", created_role: "client" },
    { ...base, id: "2", stage: "vyroba", position: 1, title: "Střih týdne", created_by: null, created_role: "admin" },
    { ...base, id: "3", stage: "schvaleni", position: 1, title: "Díl 2", created_by: null, created_role: "admin" },
    {
      ...base,
      id: "4",
      stage: "zverejneno",
      position: 1,
      title: "Díl 1",
      created_by: null,
      created_role: "admin",
      stats: { views: 1840, likes: 96 },
    },
  );
});

describe("Board as the client", () => {
  it("shows all six columns with the cards in them", async () => {
    render(
      <MemoryRouter>
        <Board clientId="k1" as="client" />
      </MemoryRouter>,
    );
    for (const label of ["Návrhy na reely", "Čeká na záběry", "Ve výrobě", "Ke schválení", "Naplánováno", "Zveřejněno"]) {
      expect(await screen.findByRole("region", { name: label })).toBeTruthy();
    }
    expect(screen.getByText("Můj nápad")).toBeTruthy();
    expect(screen.getByText(/Zhlédnutí 1\s840/)).toBeTruthy();
  });

  it("offers adding only in the first two columns and approving only what waits", async () => {
    render(
      <MemoryRouter>
        <Board clientId="k1" as="client" />
      </MemoryRouter>,
    );
    await screen.findAllByText("Díl 2");
    expect(screen.getByRole("button", { name: "Přidat do sloupce Návrhy na reely" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Přidat do sloupce Čeká na záběry" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Přidat do sloupce Ve výrobě" })).toBeNull();

    const waiting = screen.getByRole("region", { name: "Ke schválení" });
    expect(within(waiting).getByRole("button", { name: /Schválit/ })).toBeTruthy();
    const making = screen.getByRole("region", { name: "Ve výrobě" });
    expect(within(making).queryByRole("button", { name: /Schválit/ })).toBeNull();
  });
});

describe("Tento týden", () => {
  it("shows the week block above the board with what waits for the client", async () => {
    render(
      <MemoryRouter>
        <Board clientId="k1" as="client" />
      </MemoryRouter>,
    );
    const week = await screen.findByRole("region", { name: "Tento týden" });
    expect(within(week).getByText("Čeká na vaše schválení")).toBeTruthy();
    expect(within(week).getByText("Díl 2")).toBeTruthy();
  });
});

describe("Board as MYVE", () => {
  it("can add to every column and never shows the client's approve button", async () => {
    render(<Board clientId="k1" as="admin" />);
    await screen.findAllByText("Díl 2");
    expect(screen.getAllByRole("button", { name: /^Přidat do sloupce/ })).toHaveLength(6);
    expect(screen.queryByRole("button", { name: /Schválit/ })).toBeNull();
    expect(screen.getByText("od klienta")).toBeTruthy();
  });
});
