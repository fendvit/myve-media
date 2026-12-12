/**
 * Soubory (2026-12-11): rules, the migration's guarantees, the screen, and the
 * navigation that gives it to every client. All fail on the code before it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PENDING_KEY,
  SHARED_KEY,
  attachmentDisposition,
  isAllowedSharedFile,
  sharedFileKey,
  sharedFileKind,
} from "@/portal/lib/uploadRules";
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

describe("Soubory rules (shared by the portal and the Worker)", () => {
  it("takes documents, pictures, video and ZIP, and nothing that runs", () => {
    for (const ok of ["Smlouva.PDF", "faktura.docx", "tabulka.xlsx", "IMG_1.HEIC", "klip.MOV", "podklady.zip", "logo.ai"])
      expect(isAllowedSharedFile(ok), ok).toBe(true);
    for (const bad of ["setup.exe", "index.html", "logo.svg", "app.apk", "skript.js", "run.bat", "bez-pripony"])
      expect(isAllowedSharedFile(bad), bad).toBe(false);
  });

  it("files a shared file under its client, in the shape the database checks", () => {
    const key = sharedFileKey(CLIENT, "Faktura č. 12 – prosinec.pdf", new Date("2026-12-11T09:30:05Z"), "ab12cd34");
    expect(key).toBe(`files/${CLIENT}/20261211-093005-ab12cd34-Faktura-c.-12-prosinec.pdf`);
    expect(SHARED_KEY.test(key)).toBe(true);
    // The PC's footage routes only ever accept in/ keys.
    expect(PENDING_KEY.test(key)).toBe(false);
    const long = sharedFileKey(CLIENT, "a".repeat(400) + ".pdf", new Date(), "x");
    expect(long.length - `files/${CLIENT}/`.length).toBeLessThanOrEqual(200);
    // Same pattern as portal_files.storage_key in the migration.
    expect(new RegExp("^files/[0-9a-f-]{36}/[^/]{1,200}$").test(long)).toBe(true);
  });

  it("saves a Czech name exactly, with an ASCII fallback", () => {
    expect(attachmentDisposition("Smlouva – Tupý.pdf")).toBe(
      `attachment; filename="Smlouva _ Tupy.pdf"; filename*=UTF-8''Smlouva%20%E2%80%93%20Tup%C3%BD.pdf`,
    );
    expect(attachmentDisposition('a"b.pdf')).toContain('filename="a_b.pdf"');
  });

  it("picks an icon kind from the name", () => {
    expect(sharedFileKind("x.mov")).toBe("video");
    expect(sharedFileKind("x.xlsx")).toBe("sheet");
    expect(sharedFileKind("x.pdf")).toBe("doc");
    expect(sharedFileKind("x.zip")).toBe("other");
  });
});

describe("Soubory migration", () => {
  const sql = read("supabase/migrations/20261211095128_portal_files.sql");

  it("locks the table: RLS on, anon out, no UPDATE for anyone signed in", () => {
    expect(sql).toMatch(/alter table public\.portal_files enable row level security/);
    expect(sql).toMatch(/revoke all on public\.portal_files from anon, authenticated/);
    expect(sql).toMatch(/grant select, insert, delete on public\.portal_files to authenticated/);
    expect(sql).not.toMatch(/create policy \w+ on public\.portal_files\s+for update/);
  });

  it("lets a client see and add only its own files and delete only its own uploads", () => {
    expect(sql).toMatch(/for select to authenticated\s+using \(public\.portal_is_admin\(\) or client_id = public\.portal_my_client_id\(\)\)/);
    expect(sql).toMatch(/for delete to authenticated[\s\S]*client_id = public\.portal_my_client_id\(\) and sender_role = 'client'/);
    expect(sql).toMatch(/check \(split_part\(storage_key, '\/', 2\) = client_id::text\)/);
    // Who uploaded it comes from the session, never from the request.
    expect(sql).toMatch(/new\.uploaded_by := auth\.uid\(\)/);
    expect(sql).toMatch(/new\.sender_role := case when public\.portal_is_admin\(\)/);
  });

  it("counts unread files and streams new ones", () => {
    expect(sql).toMatch(/unread_files\s+bigint/);
    expect(sql).toMatch(/alter publication supabase_realtime add table public\.portal_files/);
    expect(read("supabase/tests/portal_files_rls.template.sql")).toMatch(/PORTAL_FILES_RLS_REPORT/);
  });
});

// ---------------------------------------------------------------- the screen

const files: PortalFile[] = [];
const downloadSharedFile = vi.fn(async (_file: PortalFile) => "browser" as const);
const deleteSharedFile = vi.fn(async (_id: string) => undefined);
const markFilesSeen = vi.fn(async () => undefined);
let unreadFiles = 0;

vi.mock("@/portal/lib/files", () => ({
  cachedSharedFiles: () => undefined,
  loadSharedFiles: async () => files,
  mergeFile: (list: PortalFile[], f: PortalFile) => [f, ...list],
  rememberList: () => undefined,
  watchSharedFiles: () => () => undefined,
  prefetchLink: () => undefined,
  downloadSharedFile: (f: PortalFile) => downloadSharedFile(f),
  deleteSharedFile: (id: string) => deleteSharedFile(id),
  NOTE_MAX: 4000,
  downloadLabel: (n?: number) => (n ? `klient stáhl ${n}×` : "klient zatím nestáhl"),
  patchFile: (list: PortalFile[], f: PortalFile) => list.map((e) => (e.id === f.id ? { ...e, ...f } : e)),
  recordDownload: async () => null,
  setFileNote: async (_id: string, note: string) => note,
}));

// null = the counts have not arrived yet (cold start from a push).
let countsArrived = true;
vi.mock("@/portal/lib/unread", () => ({
  usePortalUnread: () => ({
    byClient: countsArrived
      ? new Map([[CLIENT, { client_id: CLIENT, unread_messages: 0, unread_updates: 0, unread_files: unreadFiles }]])
      : new Map(),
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
  name: "x.pdf",
  content_type: "application/pdf",
  size_bytes: 2_400_000,
  sender_role: "admin",
  created_at: "2026-12-11T09:00:00Z",
  stored_at: null,
  ...over,
});

beforeEach(() => {
  files.length = 0;
  files.push(
    row({ id: "1", name: "Smlouva o dílo.pdf", sender_role: "admin", created_at: "2026-12-11T10:00:00Z" }),
    row({ id: "2", name: "Logo klienta.ai", sender_role: "client", created_at: "2026-12-10T10:00:00Z" }),
    row({ id: "3", name: "Starší podklady.zip", sender_role: "admin", created_at: "2026-12-01T10:00:00Z" }),
  );
  unreadFiles = 0;
  countsArrived = true;
  downloadSharedFile.mockClear();
  deleteSharedFile.mockClear();
  markFilesSeen.mockClear();
});

const showSide = async (label: RegExp) => fireEvent.click(await screen.findByRole("tab", { name: label }));

describe("Soubory screen", () => {
  it("lists the client's files newest first and marks what MYVE sent since the last visit", async () => {
    unreadFiles = 1;
    render(<SharedFiles clientId={CLIENT} as="client" />);
    // Something new from MYVE: the screen opens on „Od nás“.
    await waitFor(() => expect(screen.getByRole("tab", { name: /^Od nás/ }).getAttribute("aria-selected")).toBe("true"));
    const items = await fileRows();
    expect(items[0].textContent).toContain("Smlouva o dílo.pdf");
    expect(items[0].textContent).toContain("Od MYVE");
    expect(items[0].textContent).toContain("Nové");
    expect(items[1].textContent).toContain("Starší podklady.zip");
    expect(items[1].textContent).not.toContain("Nové");
    expect(rowsNow().some((li) => li.textContent?.includes("Logo klienta.ai"))).toBe(false);
    await showSide(/^Od vás/);
    expect((await fileRows())[0].textContent).toContain("Od vás");
    // Opening the screen clears the badge.
    expect(markFilesSeen).toHaveBeenCalledWith(CLIENT);
  });

  it("waits for counts that land after the screen (opened from a push) before marking anything seen", async () => {
    countsArrived = false;
    unreadFiles = 1;
    const { rerender } = render(<SharedFiles clientId={CLIENT} as="client" />);
    await screen.findByText("Logo klienta.ai");
    // Nothing known yet: clearing the badge now would hide what is new.
    expect(markFilesSeen).not.toHaveBeenCalled();
    countsArrived = true;
    rerender(<SharedFiles clientId={CLIENT} as="client" />);
    await waitFor(() => expect(rowsNow()[0].textContent).toContain("Nové"));
    expect(markFilesSeen).toHaveBeenCalledWith(CLIENT);
  });

  it("downloads in one tap", async () => {
    render(<SharedFiles clientId={CLIENT} as="client" />);
    await showSide(/^Od nás/);
    fireEvent.click(await screen.findByRole("button", { name: "Stáhnout Smlouva o dílo.pdf" }));
    await waitFor(() => expect(downloadSharedFile).toHaveBeenCalledTimes(1));
    expect(downloadSharedFile.mock.calls[0][0]).toMatchObject({ id: "1" });
    expect(await screen.findByText("Stahování spuštěno")).toBeTruthy();
  });

  it("lets a client delete its own upload only, after a confirmation", async () => {
    render(<SharedFiles clientId={CLIENT} as="client" />);
    await screen.findByText("Logo klienta.ai");
    expect(screen.queryByRole("button", { name: "Smazat Smlouva o dílo.pdf" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Smazat Logo klienta.ai" }));
    expect(deleteSharedFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Smazat" }));
    await waitFor(() => expect(deleteSharedFile).toHaveBeenCalledWith("2"));
  });

  it("lets MYVE delete any file and says who sent what", async () => {
    render(<SharedFiles clientId={CLIENT} as="admin" />);
    await screen.findByText("Smlouva o dílo.pdf");
    expect(screen.getByRole("button", { name: "Smazat Smlouva o dílo.pdf" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Poslat soubor klientovi" })).toBeTruthy();
    await showSide(/^Od klienta/);
    expect(screen.getByRole("button", { name: "Smazat Logo klienta.ai" })).toBeTruthy();
    expect(rowsNow()[0].textContent).toContain("Od klienta");
    // The upload form belongs to MYVE's own side only.
    expect(screen.queryByRole("button", { name: "Poslat soubor klientovi" })).toBeNull();
  });

  it("shows a client upload our PC already saved as saved, without a download or a delete", async () => {
    files.push(row({ id: "9", name: "Záběry.mov", sender_role: "client", stored_at: "2026-12-11T10:05:00Z", created_at: "2026-11-01T10:00:00Z" }));
    render(<SharedFiles clientId={CLIENT} as="client" />);
    const item = await screen.findByRole("button", { name: "Záběry.mov, uloženo u MYVE" });
    expect((item as HTMLButtonElement).disabled).toBe(true);
    expect(item.textContent).toContain("uloženo u MYVE");
    expect(screen.queryByRole("button", { name: "Smazat Záběry.mov" })).toBeNull();
    fireEvent.click(item);
    expect(downloadSharedFile).not.toHaveBeenCalled();
  });

  it("shows a calm empty state with the upload button", async () => {
    files.length = 0;
    render(<SharedFiles clientId={CLIENT} as="client" />);
    expect(await screen.findByText("Zatím tu nic není")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nahrát videa a soubory" })).toBeTruthy();
  });
});

describe("Soubory for every client", () => {
  it("is in the client navigation without any module, with its own badge and route", () => {
    const app = read("src/portal/PortalApp.tsx");
    const nav = app.slice(app.indexOf("const CLIENT_NAV"), app.indexOf("const ADMIN_NAV"));
    expect(nav).toContain('{ to: "/soubory", label: "Soubory"');
    expect(app).toMatch(/item\.to === "\/soubory"\s+\? unread\?\.unread_files/);
    expect(app).toContain('<Route path="soubory" element={<SharedFiles clientId={clientId} as="client" hasPlanner={hasPlanner} />} />');
  });

  it("has its own tab in the admin client screen", () => {
    const admin = read("src/portal/pages/AdminClient.tsx");
    expect(admin).toContain('["files", "Soubory"]');
    expect(admin).toContain('<SharedFiles key={clientId} clientId={clientId} as="admin" />');
  });

  it("gives Claude the file tools and lets only the MCP's service call push a shared file", () => {
    const mcp = read("supabase/functions/portal-mcp/files.ts");
    for (const tool of ["list_files", "share_file", "finish_file_share", "mark_file_stored", "delete_file"])
      expect(mcp).toContain(`name: "${tool}"`);
    const handlers = read("supabase/functions/portal-mcp/index.ts");
    // R2 copy goes before the row is marked saved: a marked row with bytes left would cost storage for ever.
    const mark = handlers.slice(handlers.indexOf("async mark_file_stored"), handlers.indexOf("async delete_file"));
    expect(mark.indexOf("/admin/shared-delete")).toBeLessThan(mark.indexOf("stored_at: new Date()"));
    expect(mark).toContain('file.sender_role !== "client"');
    const push = read("supabase/functions/send-push/index.ts");
    expect(push).toContain('jwt === SERVICE_ROLE_KEY && kind === "file"');
  });

  it("the trigger lets only the service role share as MYVE, and clears stored_at on insert", () => {
    const sql = read("supabase/migrations/20261211095128_portal_files.sql");
    expect(sql).toMatch(/if coalesce\(auth\.role\(\), ''\) = 'service_role' then\s+new\.sender_role := 'admin';/);
    expect(sql).toMatch(/new\.stored_at\s+:= null;/);
  });

  it("opens Soubory from a push about a new file", () => {
    const push = read("supabase/functions/send-push/index.ts");
    expect(push).toMatch(/kind === "file"/);
    expect(push).toContain("`${PORTAL_ORIGIN}/soubory`");
  });
});
