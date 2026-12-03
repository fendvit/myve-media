import { beforeEach, describe, expect, it } from "vitest";
import {
  groupPosition,
  isAlreadySaved,
  makeOutgoing,
  mergeFetched,
  outboxKey,
  readUnsent,
  setStatus,
  settle,
  writeUnsent,
  type ChatMessage,
} from "@/portal/lib/outbox";
import type { PortalMessage } from "@/portal/lib/types";

const CLIENT = "11111111-1111-1111-1111-111111111111";

function server(id: string, created_at: string, sender_role: "admin" | "client" = "admin"): PortalMessage {
  return {
    id,
    client_id: CLIENT,
    sender_role,
    sender_user_id: null,
    body: `zpráva ${id}`,
    attachment_url: null,
    attachment_name: null,
    created_at,
    read_at: null,
  };
}

describe("outgoing message", () => {
  it("is on screen at once with a clock, a trimmed body and its own id", () => {
    const msg = makeOutgoing(CLIENT, "client", "  Ahoj  ", null, "abc", new Date("2026-12-03T10:00:00Z"));
    expect(msg).toMatchObject({
      id: "abc",
      body: "Ahoj",
      status: "sending",
      sender_role: "client",
      created_at: "2026-12-03T10:00:00.000Z",
    });
  });
});

describe("mergeFetched", () => {
  it("keeps a message still sending even when the fetch holds newer messages", () => {
    // The old merge kept only local messages newer than the fetch, so a photo
    // still uploading vanished when the other side wrote meanwhile.
    const sending = { ...server("local", "2026-12-03T10:00:00Z", "client"), status: "sending" } as ChatMessage;
    const fetched = [server("a", "2026-12-03T09:00:00Z"), server("b", "2026-12-03T10:05:00Z")];
    const merged = mergeFetched([sending], fetched);
    expect(merged.map((m) => m.id)).toEqual(["a", "b", "local"]);
  });

  it("takes the server copy once the server knows the message", () => {
    const sending = { ...server("x", "2026-12-03T10:00:00Z", "client"), status: "sending" } as ChatMessage;
    const merged = mergeFetched([sending], [server("x", "2026-12-03T10:00:01Z", "client")]);
    expect(merged).toHaveLength(1);
    expect(merged[0].status).toBeUndefined();
  });

  it("drops old settled messages the fetch no longer returns", () => {
    const merged = mergeFetched([server("gone", "2026-12-01T10:00:00Z")], [server("a", "2026-12-03T10:00:00Z")]);
    expect(merged.map((m) => m.id)).toEqual(["a"]);
  });
});

describe("settle / setStatus", () => {
  it("replaces the local bubble in place (clock becomes tick)", () => {
    const list: ChatMessage[] = [
      server("a", "2026-12-03T09:00:00Z"),
      { ...server("me", "2026-12-03T09:01:00Z", "client"), status: "sending" },
    ];
    const done = settle(list, server("me", "2026-12-03T09:01:02Z", "client"));
    expect(done.map((m) => m.id)).toEqual(["a", "me"]);
    expect(done[1].status).toBeUndefined();
  });

  it("appends a message it has not seen", () => {
    expect(settle([], server("n", "2026-12-03T09:00:00Z"))).toHaveLength(1);
  });

  it("marks a failed send without touching the others", () => {
    const list: ChatMessage[] = [{ ...server("me", "2026-12-03T09:01:00Z", "client"), status: "sending" }];
    expect(setStatus(list, "me", { status: "failed" })[0].status).toBe("failed");
  });
});

describe("isAlreadySaved", () => {
  it("treats a primary-key clash as a send that already landed", () => {
    expect(isAlreadySaved({ code: "23505" })).toBe(true);
    expect(isAlreadySaved({ code: "42501" })).toBe(false);
    expect(isAlreadySaved(null)).toBe(false);
  });
});

describe("groupPosition", () => {
  const list = [
    server("1", "2026-12-03T10:00:00Z", "client"),
    server("2", "2026-12-03T10:02:00Z", "client"),
    server("3", "2026-12-03T10:30:00Z", "client"),
    server("4", "2026-12-03T10:31:00Z", "admin"),
  ];

  it("joins the same side a few minutes apart", () => {
    expect(groupPosition(list, 0)).toEqual({ joinsPrevious: false, joinsNext: true });
    expect(groupPosition(list, 1)).toEqual({ joinsPrevious: true, joinsNext: false });
  });

  it("splits on a long gap and on a change of side", () => {
    expect(groupPosition(list, 2)).toEqual({ joinsPrevious: false, joinsNext: false });
    expect(groupPosition(list, 3).joinsPrevious).toBe(false);
  });
});

describe("unsent text survives leaving the chat", () => {
  const key = outboxKey(CLIENT, "client");
  beforeEach(() => localStorage.clear());

  it("stores unsent text and brings it back as a failed bubble to retry", () => {
    const list: ChatMessage[] = [
      server("ok", "2026-12-03T09:00:00Z", "client"),
      { ...server("lost", "2026-12-03T09:01:00Z", "client"), status: "sending" },
    ];
    writeUnsent(key, list);
    const back = readUnsent(key);
    expect(back.map((m) => m.id)).toEqual(["lost"]);
    expect(back[0].status).toBe("failed");
  });

  it("does not keep a photo it cannot store, and clears once all is sent", () => {
    const file = new File(["x"], "foto.jpg", { type: "image/jpeg" });
    writeUnsent(key, [{ ...server("p", "2026-12-03T09:00:00Z", "client"), status: "failed", pendingFile: file }]);
    expect(readUnsent(key)).toEqual([]);
    writeUnsent(key, [server("ok", "2026-12-03T09:00:00Z", "client")]);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("survives broken storage content", () => {
    localStorage.setItem(key, "{not json");
    expect(readUnsent(key)).toEqual([]);
  });
});
