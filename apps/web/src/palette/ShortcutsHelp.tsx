import { Modal } from "../components/modals";
import { Kbd } from "./CommandPalette";
import { N_, t } from "../i18n";

// textos em inglês (chaves de tradução); traduzidos na renderização
const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: N_("General"),
    items: [
      ["mod+k", N_("Command palette and search")],
      ["c", N_("New issue")],
      ["/", N_("Search the list")],
      ["?", N_("This help")],
    ],
  },
  {
    title: N_("Navigate"),
    items: [
      ["g i", N_("My issues")],
      ["g a", N_("All issues")],
      ["g s", N_("Settings")],
    ],
  },
  {
    title: N_("List and board"),
    items: [
      ["j", N_("Next issue (or ↓)")],
      ["k", N_("Previous issue (or ↑)")],
      ["enter", N_("Open selected issue")],
      ["b", N_("Toggle list / board")],
      ["escape", N_("Clear selection")],
    ],
  },
  {
    title: N_("Focused issue (open or selected)"),
    items: [
      ["s", N_("Change status")],
      ["p", N_("Change priority")],
      ["a", N_("Assign to…")],
      ["i", N_("Assign to me")],
      ["e", N_("Edit title and description (on the issue page)")],
      ["escape", N_("Back to the list (on the issue page)")],
    ],
  },
];

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={t("Keyboard shortcuts")} onClose={onClose}>
      <div className="grid gap-5 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{t(g.title)}</h3>
            <dl className="flex flex-col gap-1.5">
              {g.items.map(([k, label]) => (
                <div key={k + label} className="flex items-center justify-between gap-3 text-sm">
                  <dt className="text-fg/85">{t(label)}</dt>
                  <dd>
                    <Kbd k={k} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="mt-5 text-xs text-muted">{t("Sequences like G I: press G, then I (within 1 second).")}</p>
    </Modal>
  );
}
