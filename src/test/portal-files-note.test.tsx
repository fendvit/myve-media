/**
 * Soubory: caption + download count (Vít, 2026-12-11: „nahraju soubor a můžu k
 * němu připsat text … indikátor, jestli už si klient stáhnul to video poprvé,
 * nebo podruhé, nebo kolikrát“). Every test fails on the code before it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalFile } from "@/portal/lib/types";

const CLIENT = "8487b9d4-eda7-48b1-a4cf-2ffa27481a88";
const root = path.resolve(__dirname, "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf-8");

// Files are grouped by week (2026-12-12): read the rows of every week, newest week first.
const rowsNow = () =>
  screen.getAllByRole("list", { name: /^Sdílené soubory/ }).flatMap((l) => within(l).getAllByRole("listitem")).filter((li, i, all) => !li.querySelector("li") && all.indexOf(li) === i);
const fileRows = async () => {
  await screen.findAllByRole("list", { name: /^Sdílené soubory/ });
  return rowsNow();
};

describe("caption + downloads: the migration", () => {
  const sql = read("supabase/migrations/20261211163241_portal_files_note_downloads.sql");

  it("adds the caption and the counters, still without an UPDATE grant on the table", () => {
    expect(sql).toMatch(/add column note\s+text/);
    expect(sql).toMatch(/add column download_count\s+integer not null default 0/);
    expect(sql).not.toMatch(/grant [^;]*update[^;]* on public\.portal_files to authenticated/i);
  });

  it("counts only the client's own downloads, never MYVE's", () => {
    const fn = sql.slice(sql.indexOf("function public.portal_file_downloaded"));
    expect(fn).toMatch(/if public\.portal_is_admin\(\) then[\s\S]*?return coalesce\(v_count, 0\);/);
    expect(fn).toMatch(/and f\.client_id = public\.portal_my_client_id\(\)/);
    expect(fn).toMatch(/download_count\s+= f\.download_count \+ 1/);
  });

  it("lets MYVE caption any file and a client only its own uploads", () => {
    const fn = sql.slice(sql.indexOf("function public.portal_file_set_note"), sql.indexOf("function public.portal_file_downloaded"));
    expect(fn).toMatch(/public\.portal_is_admin\(\)/);
    expect(fn).toMatch(/f\.client_id = public\.portal_my_client_id\(\) and f\.sender_role = 'client'/);
  });

  it("never lets a new row arrive with downloads already counted", () => {
    expect(sql).toMatch(/new\.download_count\s+:= 0;/);
  });
});

describe("caption + downloads: the MCP", () => {
  it("takes a caption when sharing and can change it later", () => {
    const files = read("supabase/functions/portal-mcp/files.ts");
    const index = read("supabase/functions/portal-mcp/index.ts");
    expect(files).toMatch(/name: "set_file_note"/);
    expect(files).toMatch(/note, download_count/);
    expect(index).toMatch(/async set_file_note\(db, args\)/);
    expect(index).toMatch(/note: typeof args\.note === "string"/);
  });
});

// ---------------------------------------------------------------- the screen

const files: PortalFile[] = [];
const recordDownload = vi.fn(async (_id: string) => 1 as number | null);
const setFileNote = vi.fn(async (_id: string, note: string) => note.trim() || null);
const enqueue = vi.fn();
const markFilesSeen = vi.fn(async () => undefined);

vi.mock("@/portal/lib/files", () => ({
  cachedSharedFiles: () => undefined,
  loadSharedFiles: async () => files,
  mergeFile: (list: PortalFile[], f: PortalFile) => [f, ...list],
  patchFile: (list: PortalFile[], f: PortalFile) => list.map((e) => (e.id === f.id ? { ...e, ...f } : e)),
  rememberList: () => undefined,
  watchSharedFiles: () => () => undefined,
  prefetchLink: () => undefined,
  downloadSharedFile: async () => "browser" as const,
  deleteSharedFile: async () => undefined,
  NOTE_MAX: 4000,
  downloadLabel: (n?: number) => (n ? `klient stáhl ${n}×` : "klient zatím nestáhl"),
  recordDownload: (id: string) => recordDownload(id),
  setFileNote: (id: string, note: string) => setFileNote(id, note),
}));
vi.mock("@/portal/lib/uploadQueue", () => ({
  enqueue: (...args: unknown[]) => enqueue(...args),
  onUploadDone: () => () => undefined,
  rejectReason: () => null,
  useUploadQueue: () => [],
}));
vi.mock("@/portal/lib/unread", () => ({
  usePortalUnread: () => ({
    byClient: new Map([[CLIENT, { client_id: CLIENT, unread_messages: 0, unread_updates: 0, unread_files: 0 }]]),
    markFilesSeen,
  }),
}));
vi.mock("@/portal/lib/push", () => ({ notifyNewFile: vi.fn() }));
vi.mock("@/portal/lib/db", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));

import SharedFiles from "@/portal/components/SharedFiles";

const row = (over: Partial<PortalFile>): PortalFile => ({
  id: "f",
  client_id: CLIENT,
  project_id: null,
  storage_key: `files/${CLIENT}/x`,
  name: "x.mp4",
  content_type: "video/mp4",
  size_bytes: 30_000_000,
  sender_role: "admin",
  created_at: "2026-12-11T09:00:00Z",
  stored_at: null,
  note: null,
  download_count: 0,
  ...over,
});

beforeEach(() => {
  files.length = 0;
  files.push(
    row({ id: "1", name: "Díl 1.mp4", note: "Triatlon v 45? Proč ne.\n\nSleduj, ať víš, jestli to dám.", download_count: 2 }),
    row({ id: "2", name: "Smlouva.pdf", download_count: 0 }),
    row({ id: "3", name: "Záběry.mov", sender_role: "client", created_at: "2026-12-10T09:00:00Z" }),
  );
  recordDownload.mockClear();
  setFileNote.mockClear();
  enqueue.mockClear();
});

const showSide = async (label: RegExp) => fireEvent.click(await screen.findByRole("tab", { name: label }));

describe("caption + downloads: the screen", () => {
  it("shows the caption under the file to the client, with a copy button", async () => {
    render(<SharedFiles clientId={CLIENT} as="client" />);
    await showSide(/^Od nás/);
    expect(await screen.findByText(/Triatlon v 45\? Proč ne\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kopírovat popisek" })).toBeTruthy();
    // A client cannot rewrite MYVE's caption.
    expect(screen.queryByRole("button", { name: /Upravit/ })).toBeNull();
  });

  it("counts the client's download tap", async () => {
    render(<SharedFiles clientId={CLIENT} as="client" />);
    await showSide(/^Od nás/);
    fireEvent.click(await screen.findByRole("button", { name: "Stáhnout Díl 1.mp4" }));
    await waitFor(() => expect(recordDownload).toHaveBeenCalledWith("1"));
  });

  it("never counts MYVE's own download", async () => {
    render(<SharedFiles clientId={CLIENT} as="admin" />);
    fireEvent.click(await screen.findByRole("button", { name: "Stáhnout Díl 1.mp4" }));
    await screen.findByText("Stahování spuštěno");
    expect(recordDownload).not.toHaveBeenCalled();
  });

  it("tells MYVE how many times the client downloaded each file it sent", async () => {
    render(<SharedFiles clientId={CLIENT} as="admin" />);
    const items = await fileRows();
    expect(items[0].textContent).toContain("klient stáhl 2×");
    expect(items[1].textContent).toContain("klient zatím nestáhl");
    // A client's own upload has no such line.
    await showSide(/^Od klienta/);
    expect((await fileRows())[0].textContent).not.toContain("stáhl");
  });

  it("sends the caption written before picking the file along with the upload", async () => {
    const { container } = render(<SharedFiles clientId={CLIENT} as="admin" />);
    await screen.findByText("Díl 1.mp4");
    fireEvent.change(screen.getByLabelText(/Popisek k souboru/), { target: { value: "Popisek na IG" } });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "reel.mp4", { type: "video/mp4" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(enqueue).toHaveBeenCalledWith([file], expect.objectContaining({ dest: "shared", note: "Popisek na IG" }));
  });

  it("lets MYVE add a caption to a file it already sent", async () => {
    render(<SharedFiles clientId={CLIENT} as="admin" />);
    await screen.findByText("Smlouva.pdf");
    fireEvent.click(screen.getAllByRole("button", { name: /Přidat popisek/ })[0]);
    fireEvent.change(screen.getByLabelText("Popisek k souboru Smlouva.pdf"), { target: { value: "Podepsat do pátku." } });
    fireEvent.click(screen.getByRole("button", { name: "Uložit popisek" }));
    await waitFor(() => expect(setFileNote).toHaveBeenCalledWith("2", "Podepsat do pátku."));
    expect(await screen.findByText("Podepsat do pátku.")).toBeTruthy();
  });
});

describe("caption on the upload queue", () => {
  it("puts the caption on the file before the other side is pushed", () => {
    const queue = read("src/portal/lib/uploadQueue.ts");
    const set = queue.indexOf("setFileNote(row.id, item.note)");
    expect(set).toBeGreaterThan(0);
    expect(set).toBeLessThan(queue.indexOf("notifyNewFile(row.id)"));
  });
});
