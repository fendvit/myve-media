import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The chat screen against a fake server: a message is in the thread the moment
 * it is sent (clock), turns into a tick once saved, and a failed send can be
 * retried with one tap — without sending it twice.
 */

type InsertResult = { data: unknown; error: { code?: string; message: string } | null };
const inserts: Record<string, unknown>[] = [];
let nextInsert: () => Promise<InsertResult>;
let lookupRow: unknown = null;

vi.mock("@/portal/lib/db", () => {
  const thread = {
    select: () => thread,
    eq: () => thread,
    order: () => Promise.resolve({ data: [], error: null }),
    single: () => Promise.resolve({ data: lookupRow, error: lookupRow ? null : { message: "none" } }),
  };
  return {
    ATTACHMENT_ACCEPT: "image/*",
    checkAttachment: () => ({ contentType: "image/jpeg" }),
    signAttachment: () => Promise.resolve(null),
    uploadAttachment: () => Promise.resolve({ path: "x/y.jpg", name: "y.jpg" }),
    supabase: {
      channel: () => {
        const ch = { on: () => ch, subscribe: () => ch };
        return ch;
      },
      removeChannel: () => undefined,
    },
    db: {
      from: () => ({
        select: () => thread,
        insert: (row: Record<string, unknown>) => {
          inserts.push(row);
          return { select: () => ({ single: () => nextInsert() }) };
        },
      }),
    },
  };
});
vi.mock("@/portal/lib/push", () => ({ notifyNewMessage: () => Promise.resolve() }));
// Stable like the real provider's callback; a new function per render would
// re-run the chat's load effect forever.
vi.mock("@/portal/lib/unread", () => {
  const markMessagesSeen = () => Promise.resolve();
  return { usePortalUnread: () => ({ markMessagesSeen }) };
});

import Chat from "@/portal/components/Chat";

class FakeResizeObserver {
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  inserts.length = 0;
  lookupRow = null;
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

function saved(row: Record<string, unknown>) {
  return { ...row, sender_user_id: null, created_at: new Date().toISOString(), read_at: null };
}

async function type(text: string) {
  const box = await screen.findByPlaceholderText("Napište zprávu…");
  fireEvent.change(box, { target: { value: text } });
  fireEvent.click(screen.getByLabelText("Odeslat"));
  return box as HTMLTextAreaElement;
}

describe("chat sending, WhatsApp-style", () => {
  it("shows the message at once with a clock, then a tick", async () => {
    let resolve!: (r: InsertResult) => void;
    nextInsert = () => new Promise((r) => (resolve = r));

    render(<Chat clientId="c1" as="client" />);
    const box = await type("Dobrý den");

    expect(box.value).toBe("");
    expect(await screen.findByText("Dobrý den")).toBeInTheDocument();
    expect(screen.getByLabelText("Odesílá se")).toBeInTheDocument();

    await waitFor(() => expect(inserts).toHaveLength(1));
    await act(async () => resolve({ data: saved(inserts[0]), error: null }));
    expect(await screen.findByLabelText("Odesláno")).toBeInTheDocument();
  });

  it("offers a retry when sending fails and reuses the same id", async () => {
    nextInsert = () => Promise.resolve({ data: null, error: { message: "offline" } });

    render(<Chat clientId="c1" as="client" />);
    await type("Pošlete fakturu");

    const retry = await screen.findByText(/Neodesláno/);
    // Lost text must survive leaving the chat.
    expect(localStorage.getItem("myve-portal-outbox:client:c1")).toContain("Pošlete fakturu");

    nextInsert = () => Promise.resolve({ data: saved(inserts[0]), error: null });
    fireEvent.click(retry);

    expect(await screen.findByLabelText("Odesláno")).toBeInTheDocument();
    expect(inserts).toHaveLength(2);
    expect(inserts[1].id).toBe(inserts[0].id);
    expect(localStorage.getItem("myve-portal-outbox:client:c1")).toBeNull();
  });

  it("treats 'already saved' on a retry as sent, not as an error", async () => {
    // The first try landed but its answer was lost; the retry hits the key.
    nextInsert = () => {
      lookupRow = saved(inserts[inserts.length - 1]);
      return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate" } });
    };
    render(<Chat clientId="c1" as="client" />);
    await type("Ahoj");
    expect(await screen.findByLabelText("Odesláno")).toBeInTheDocument();
    expect(screen.queryByText(/Neodesláno/)).toBeNull();
  });
});
