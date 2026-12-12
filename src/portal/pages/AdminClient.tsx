import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import AdminChanges from "../components/AdminChanges";
import Board from "../components/Board";
import Chat from "../components/Chat";
import ClientPreview from "../components/ClientPreview";
import SharedFiles from "../components/SharedFiles";
import { PLANNER_MODULE } from "../lib/board";
import UnreadBadge from "../components/UnreadBadge";
import UpdateBody from "../components/UpdateBody";
import UpdateComposer from "../components/UpdateComposer";
import { db, deleteClient, uploadClientLogo } from "../lib/db";
import { prefetchSharedFiles } from "../lib/files";
import { relativeFromNow } from "../lib/format";
import { notifyProjectProgress, notifyProjectUpdate } from "../lib/push";
import { STATUS_PRESETS, statusTone } from "../lib/status";
import { usePortalUnread } from "../lib/unread";
import type { PortalClient, PortalProject, PortalUpdate } from "../lib/types";

function ProjectCard({
  project,
  onChanged,
}: {
  project: PortalProject;
  onChanged: () => void;
}) {
  const [status, setStatus] = useState(project.status);
  const [progress, setProgress] = useState(project.progress);
  const [liveUrl, setLiveUrl] = useState(project.live_url ?? "");
  const [saving, setSaving] = useState(false);

  const [updates, setUpdates] = useState<PortalUpdate[]>([]);

  async function loadUpdates() {
    const { data } = await db
      .from("portal_updates")
      .select("*")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false })
      .limit(20);
    setUpdates((data as PortalUpdate[]) ?? []);
  }

  useEffect(() => {
    void loadUpdates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const dirty =
    status !== project.status ||
    progress !== project.progress ||
    liveUrl !== (project.live_url ?? "");

  async function save() {
    const progressChanged = progress !== project.progress;
    setSaving(true);
    await db
      .from("portal_projects")
      .update({ status, progress, live_url: liveUrl.trim() || null })
      .eq("id", project.id);
    setSaving(false);
    if (progressChanged) void notifyProjectProgress(project.id);
    onChanged();
  }

  async function postUpdate({ title, body }: { title: string | null; body: string }) {
    const { data } = await db
      .from("portal_updates")
      .insert({ project_id: project.id, title, body, is_html: true })
      .select()
      .single();
    await loadUpdates();
    if (data) void notifyProjectUpdate((data as PortalUpdate).id);
  }

  return (
    <div
      className="bg-card border border-border rounded-2xl p-5 space-y-4"
      style={{ boxShadow: "var(--shadow-card)" }}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="font-display font-semibold text-lg">{project.name}</p>
        <span
          className={`shrink-0 text-[11px] font-medium px-2.5 py-1 rounded-full border ${statusTone(status)}`}
        >
          {status}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STATUS_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => setStatus(preset)}
            className={[
              "px-3 py-1 rounded-full text-xs font-medium border transition-colors",
              status === preset
                ? "bg-primary text-primary-foreground border-transparent"
                : "bg-secondary text-muted-foreground border-border hover:text-foreground",
            ].join(" ")}
          >
            {preset}
          </button>
        ))}
      </div>

      <div>
        <div className="flex justify-between text-xs text-muted-foreground mb-2">
          <span>Průběh</span>
          <span className="tabular-nums text-foreground font-semibold">{progress} %</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={progress}
          onChange={(event) => setProgress(Number(event.target.value))}
          className="w-full accent-primary"
        />
      </div>

      <Input
        value={liveUrl}
        onChange={(event) => setLiveUrl(event.target.value)}
        placeholder="Odkaz na projekt (nepovinné)"
        className="rounded-xl text-sm"
      />

      {dirty && (
        <Button
          onClick={save}
          disabled={saving}
          size="sm"
          className="w-full rounded-xl font-display"
          style={{ background: "var(--gradient-primary)" }}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Uložit změny"}
        </Button>
      )}

      <div className="border-t border-border pt-4 space-y-4">
        <UpdateComposer onSubmit={postUpdate} />

        {updates.length > 0 && (
          <ul className="space-y-3 border-t border-border pt-4">
            {updates.map((update) => (
              <li key={update.id}>
                <p className="text-[11px] text-muted-foreground">
                  {relativeFromNow(update.created_at)}
                </p>
                {update.title && (
                  <p className="font-display font-semibold text-sm mt-0.5">{update.title}</p>
                )}
                <UpdateBody body={update.body} isHtml={update.is_html} className="mt-1" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * The client's logo replaces the MYVE wordmark across their whole portal, so it
 * is edited here next to their name rather than buried in a settings screen.
 */
function LogoField({ client, onChanged }: { client: PortalClient; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset first: without it, re-picking the same file after a failed upload
    // fires no change event and the button looks dead.
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Nahrajte prosím obrázek.");
      return;
    }
    if (file.size > 2_000_000) {
      setError("Logo musí být menší než 2 MB.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const url = await uploadClientLogo(client.id, file);
      const { error: saveError } = await db
        .from("portal_clients")
        .update({ logo_url: url })
        .eq("id", client.id);
      if (saveError) throw new Error(saveError.message);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nahrání se nezdařilo.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    // Only the reference is cleared; the stored object stays. Every upload
    // writes a new path anyway, so reclaiming them properly means listing the
    // folder — not worth it for a few kilobytes per client.
    const { error: saveError } = await db
      .from("portal_clients")
      .update({ logo_url: null })
      .eq("id", client.id);
    setBusy(false);
    if (saveError) setError(saveError.message);
    else onChanged();
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        {client.logo_url && (
          <span className="inline-flex items-center rounded-lg bg-white px-2 py-1">
            <img src={client.logo_url} alt="" className="max-h-5 w-auto max-w-24 object-contain" />
          </span>
        )}

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-solid hover:text-foreground">
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ImagePlus className="h-3.5 w-3.5" />
          )}
          {client.logo_url ? "Změnit logo" : "Přidat logo"}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={pick}
            disabled={busy}
          />
        </label>

        {client.logo_url && (
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            aria-label="Odebrat logo"
            className="text-muted-foreground transition-colors hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** Compares the way a person typing a name into a box expects it to compare. */
function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase("cs") === b.trim().toLocaleLowerCase("cs");
}

/**
 * Ending a client, in the two flavours that mean different things.
 *
 * Archiving is the everyday one: the client drops out of the roster and loses
 * access on every device they are signed in on, but nothing is lost and one
 * click brings them back. Deleting is behind a retyped name because it takes
 * the chat, the files and the whole history with it.
 */
/**
 * The client's own tools on top of the base portal (Vít, 2026-12-04: „každý ten
 * klient by tam měl svoji vlastní věc"). Today: the content planner, plus an
 * optional subdomain that opens the portal straight on it. The subdomain still
 * needs `vercel domains add <name>.myve.media` and a host route in vercel.json.
 */
function ModulesField({ client, onChanged }: { client: PortalClient; onChanged: () => void }) {
  const [subdomain, setSubdomain] = useState(client.subdomain ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const planner = (client.modules ?? []).includes(PLANNER_MODULE);

  async function save(next: { modules?: string[]; subdomain?: string | null }) {
    setBusy(true);
    setError(null);
    const { error: saveError } = await db.from("portal_clients").update(next).eq("id", client.id);
    setBusy(false);
    if (saveError) {
      setError(
        saveError.code === "23505"
          ? "Tuto subdoménu už má jiný klient."
          : "Uložit se nepodařilo. Subdoména smí mít jen malá písmena, číslice a pomlčky.",
      );
      return;
    }
    onChanged();
  }

  const modules = client.modules ?? [];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
      <h3 className="font-display font-semibold">Nástroje klienta</h3>
      <label htmlFor="module-planner" className="flex items-center justify-between gap-3 text-sm cursor-pointer">
        <span>Plánovač obsahu (kanban příspěvků, klient přidává nápady a schvaluje)</span>
        <Switch
          id="module-planner"
          checked={planner}
          disabled={busy}
          onCheckedChange={() =>
            void save({
              modules: planner ? modules.filter((m) => m !== PLANNER_MODULE) : [...modules, PLANNER_MODULE],
            })
          }
        />
      </label>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save({ subdomain: subdomain.trim().toLowerCase() || null });
        }}
      >
        <Input
          id="client-subdomain"
          value={subdomain}
          onChange={(event) => setSubdomain(event.target.value)}
          placeholder="subdoména, např. tupy"
          className="rounded-xl max-w-[14rem]"
        />
        <span className="text-sm text-muted-foreground">.myve.media</span>
        <Button type="submit" variant="secondary" disabled={busy} className="rounded-xl">
          Uložit
        </Button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

function DangerZone({ client, onChanged }: { client: PortalClient; onChanged: () => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [typedName, setTypedName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function toggleArchived() {
    setBusy(true);
    setError(null);
    const { error: saveError } = await db
      .from("portal_clients")
      .update({ archived: !client.archived })
      .eq("id", client.id);
    setBusy(false);
    if (saveError) setError(saveError.message);
    else onChanged();
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await deleteClient(client.id, typedName);
      // replace: the detail route for a deleted client would only render
      // "Klient nenalezen" if the back button returned to it.
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Smazání se nezdařilo.");
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border p-5 space-y-4">
      <div>
        <h3 className="font-display font-semibold">Ukončit spolupráci</h3>
        <p className="text-sm text-muted-foreground leading-relaxed mt-1">
          {client.archived
            ? "Klient je archivovaný — nevidíte ho v seznamu a on se do portálu nedostane. Obnovením se mu přístup vrátí."
            : "Archivace klienta schová a okamžitě mu vezme přístup k portálu, ale všechno zůstane uložené. Můžete ji kdykoli vrátit."}
        </p>
      </div>

      <Button
        onClick={toggleArchived}
        disabled={busy}
        variant="secondary"
        size="sm"
        className="rounded-xl font-display"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : client.archived ? (
          <>
            <ArchiveRestore className="h-4 w-4 mr-1.5" /> Obnovit klienta
          </>
        ) : (
          <>
            <Archive className="h-4 w-4 mr-1.5" /> Archivovat klienta
          </>
        )}
      </Button>

      <div className="border-t border-border pt-4">
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="text-sm text-muted-foreground hover:text-destructive transition-colors"
          >
            Smazat klienta natrvalo
          </button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground leading-relaxed">
              Smaže projekty, všechny záznamy, celý chat i s přílohami, logo a přihlášení
              klienta. Tohle nejde vrátit. Pro potvrzení napište{" "}
              <strong className="text-foreground">{client.name}</strong>.
            </p>
            <Input
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
              placeholder={client.name}
              autoFocus
              className="rounded-xl"
            />
            <div className="flex gap-2">
              <Button
                onClick={remove}
                disabled={busy || !sameName(typedName, client.name)}
                variant="destructive"
                size="sm"
                className="rounded-xl font-display"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Trash2 className="h-4 w-4 mr-1.5" /> Smazat natrvalo
                  </>
                )}
              </Button>
              <Button
                onClick={() => {
                  setConfirming(false);
                  setTypedName("");
                  setError(null);
                }}
                disabled={busy}
                variant="ghost"
                size="sm"
                className="rounded-xl font-display"
              >
                Zrušit
              </Button>
            </div>
          </div>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

export default function AdminClient() {
  const { clientId } = useParams<{ clientId: string }>();
  const [client, setClient] = useState<PortalClient | null>(null);
  const [projects, setProjects] = useState<PortalProject[]>([]);
  const [loading, setLoading] = useState(true);
  const { byClient } = usePortalUnread();
  const unreadMessages = clientId ? byClient.get(clientId)?.unread_messages ?? 0 : 0;
  const unreadFiles = clientId ? byClient.get(clientId)?.unread_files ?? 0 : 0;

  // A client with messages waiting opens on the chat — that is why you tapped
  // them (or their notification). The counts can land a moment after this
  // screen does on a cold start, so the switch also happens late, but only
  // until you pick a tab yourself: after that nothing moves under your hand.
  // Plan + files seen exactly as the client sees them (Vit, 12. 12. 2026).
  const [asClient, setAsClient] = useState(false);
  const [tab, setTab] = useState<"projects" | "chat" | "files" | "changes" | "plan">(() =>
    unreadMessages > 0 ? "chat" : "projects",
  );
  const pickedTab = useRef(false);
  useEffect(() => {
    if (!pickedTab.current && unreadMessages > 0) setTab("chat");
  }, [unreadMessages]);
  const [copied, setCopied] = useState(false);

  const [newProject, setNewProject] = useState("");
  const [creating, setCreating] = useState(false);

  async function load() {
    if (!clientId) return;
    const [{ data: clientRow }, { data: projectRows }] = await Promise.all([
      db.from("portal_clients").select("*").eq("id", clientId).maybeSingle(),
      db
        .from("portal_projects")
        .select("*")
        .eq("client_id", clientId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);
    setClient((clientRow as PortalClient) ?? null);
    setProjects((projectRows as PortalProject[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    if (clientId) prefetchSharedFiles(clientId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  async function addProject(event: React.FormEvent) {
    event.preventDefault();
    if (!clientId || !newProject.trim()) return;
    setCreating(true);
    await db.from("portal_projects").insert({ client_id: clientId, name: newProject.trim() });
    setNewProject("");
    setCreating(false);
    await load();
  }

  async function copyCode() {
    if (!client) return;
    await navigator.clipboard.writeText(client.access_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (!client || !clientId) {
    return <p className="text-center py-16 text-muted-foreground">Klient nenalezen.</p>;
  }

  // On a phone the chat tab keeps only what a conversation needs — back, name,
  // tabs. The code chip and the logo control wrapped onto two more rows above
  // the thread, and with the keyboard up that left almost no thread at all.
  const phoneChat = tab === "chat" ? "hidden lg:flex" : "";

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="px-4 pt-4 lg:px-10 lg:pt-8 shrink-0 mx-auto w-full max-w-3xl lg:max-w-5xl">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-3"
        >
          <ArrowLeft className="h-4 w-4" /> Klienti
        </Link>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="font-display text-2xl lg:text-3xl font-bold tracking-tight">
            {client.name}
          </h2>
          {client.archived && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-xs text-muted-foreground">
              <Archive className="h-3.5 w-3.5" /> Archivováno
            </span>
          )}
          <button
            type="button"
            onClick={copyCode}
            className={`${phoneChat} inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors`}
            aria-label="Zkopírovat přístupový kód"
          >
            <span className="tracking-widest font-display">{client.access_code}</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-primary" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>

          <div className={phoneChat}>
            <LogoField client={client} onChanged={load} />
          </div>
        </div>

        <div className="flex gap-1 bg-secondary rounded-xl p-1 my-4 lg:max-w-xl">
          {(
            [
              ["projects", "Projekty"],
              ["chat", "Chat"],
              ["files", "Soubory"],
              ["changes", "Změny"],
              ...((client.modules ?? []).includes(PLANNER_MODULE) ? ([["plan", "Plánovač"]] as const) : []),
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                pickedTab.current = true;
                setTab(key);
              }}
              className={[
                "flex-1 min-w-0 flex items-center justify-center gap-1.5 py-2 rounded-lg text-[13px] sm:text-sm font-medium transition-colors",
                tab === key
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              ].join(" ")}
            >
              {label}
              {/* Messages that arrive while you are on the projects tab. */}
              {key === "chat" && tab !== "chat" && (
                <UnreadBadge count={unreadMessages} variant="inline" />
              )}
              {key === "files" && tab !== "files" && <UnreadBadge count={unreadFiles} variant="inline" />}
            </button>
          ))}
        </div>

        {(tab === "plan" || tab === "files") && (
          <label className="mb-3 -mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
            <Switch checked={asClient} onCheckedChange={setAsClient} />
            <span>Zobrazit očima klienta</span>
          </label>
        )}
      </div>

      {tab === "projects" ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl lg:max-w-5xl px-4 pb-6 lg:px-10 lg:pb-10 space-y-4">
            <form onSubmit={addProject} className="flex gap-2">
              <Input
                value={newProject}
                onChange={(event) => setNewProject(event.target.value)}
                placeholder="Název nového projektu"
                className="rounded-xl"
              />
              <Button
                type="submit"
                size="icon"
                disabled={creating || !newProject.trim()}
                className="rounded-xl shrink-0 h-10 w-10"
                style={{ background: "var(--gradient-primary)" }}
                aria-label="Přidat projekt"
              >
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
              </Button>
            </form>

            {projects.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-10">
                Tento klient zatím nemá projekt.
              </p>
            ) : (
              projects.map((project) => (
                <ProjectCard key={project.id} project={project} onChanged={load} />
              ))
            )}

            <ModulesField key={client.id} client={client} onChanged={load} />
            <DangerZone client={client} onChanged={load} />
          </div>
        </div>
      ) : tab === "plan" ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* Wider than the other tabs: six columns want the whole monitor. */}
          <div className="w-full px-4 pb-6 lg:px-10 lg:pb-10">
            {asClient ? (
              <ClientPreview>
                <Board key={`${clientId}-klient`} clientId={clientId} as="client" />
              </ClientPreview>
            ) : (
              <Board key={clientId} clientId={clientId} as="admin" />
            )}
          </div>
        </div>
      ) : tab === "files" ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl lg:max-w-5xl px-4 pb-6 lg:px-10 lg:pb-10">
            {/* Keyed: one client's files never flash in another's folder. */}
            {asClient ? (
              <ClientPreview>
                <SharedFiles
                  key={`${clientId}-klient`}
                  clientId={clientId}
                  as="client"
                  hasPlanner={(client.modules ?? []).includes(PLANNER_MODULE)}
                />
              </ClientPreview>
            ) : (
              <SharedFiles key={clientId} clientId={clientId} as="admin" />
            )}
          </div>
        </div>
      ) : tab === "changes" ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl lg:max-w-5xl px-4 pb-6 lg:px-10 lg:pb-10">
            <AdminChanges clientId={clientId} projects={projects} />
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0">
          {/* Keyed: one client's thread and unsent messages never show in another's. */}
          <Chat key={clientId} clientId={clientId} as="admin" />
        </div>
      )}
    </div>
  );
}
