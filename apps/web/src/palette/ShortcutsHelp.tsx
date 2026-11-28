import { Modal } from "../components/modals";
import { Kbd } from "./CommandPalette";

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "Geral",
    items: [
      ["mod+k", "Paleta de comandos e busca"],
      ["c", "Nova issue"],
      ["/", "Buscar na lista"],
      ["?", "Esta ajuda"],
    ],
  },
  {
    title: "Navegar",
    items: [
      ["g i", "Minhas issues"],
      ["g a", "Todas as issues"],
      ["g s", "Configurações"],
    ],
  },
  {
    title: "Lista e quadro",
    items: [
      ["j", "Próxima issue (ou ↓)"],
      ["k", "Issue anterior (ou ↑)"],
      ["enter", "Abrir issue selecionada"],
      ["b", "Alternar lista / quadro"],
      ["escape", "Limpar seleção"],
    ],
  },
  {
    title: "Issue em foco (aberta ou selecionada)",
    items: [
      ["s", "Mudar status"],
      ["p", "Mudar prioridade"],
      ["a", "Atribuir a…"],
      ["i", "Atribuir a mim"],
      ["e", "Editar título e descrição (na página da issue)"],
      ["escape", "Voltar para a lista (na página da issue)"],
    ],
  },
];

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Atalhos de teclado" onClose={onClose}>
      <div className="grid gap-5 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{g.title}</h3>
            <dl className="flex flex-col gap-1.5">
              {g.items.map(([k, label]) => (
                <div key={k + label} className="flex items-center justify-between gap-3 text-sm">
                  <dt className="text-fg/85">{label}</dt>
                  <dd>
                    <Kbd k={k} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="mt-5 text-xs text-muted">Sequências como G I: aperte G e depois I (em até 1 segundo).</p>
    </Modal>
  );
}
