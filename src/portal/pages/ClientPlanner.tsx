import Board from "../components/Board";
import { usePortalSession } from "../lib/session";

/**
 * The client's own content board, the first per-client module of the portal.
 * Full-bleed (like the chat) so a monitor shows all six columns at once; it
 * scrolls itself and keeps the same gutters as the other pages.
 */
export default function ClientPlanner() {
  const { clientId } = usePortalSession();
  if (!clientId) return null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="w-full px-4 py-5 lg:px-10 lg:py-9 space-y-5 portal-rise">
        <section>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight">Plánovač obsahu</h1>
          <p className="text-sm text-muted-foreground leading-relaxed mt-2 max-w-xl">
            Všechny příspěvky od nápadu po zveřejnění. Natočená videa a fotky nahrajete tlačítkem Nahrát záběry do
            Souborů, všechno na jedno místo a v plné kvalitě. Své nápady si přidáte tlačítkem + v prvních dvou sloupcích. Co
            čeká na vaše schválení, poznáte podle tečky u sloupce Ke schválení.
          </p>
        </section>
        <Board clientId={clientId} as="client" />
      </div>
    </div>
  );
}
