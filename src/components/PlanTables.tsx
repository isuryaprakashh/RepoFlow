"use client";

import { ROLE_COLORS } from "@/lib/layout";
import type { Plan, Role } from "@/lib/types";

const th = "px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted";
const td = "px-3 py-2 align-top text-sm";

export function RoleChip({ role }: { role: Role }) {
  const c = ROLE_COLORS[role];
  return (
    <span className="inline-block rounded-full border px-2 py-0.5 text-xs font-medium" style={{ borderColor: c.stroke, background: c.bg, color: c.stroke }}>
      {role}
    </span>
  );
}

function Table({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="hand text-2xl font-bold">{title}</h3>
      {note && <p className="mb-2 text-sm text-muted">{note}</p>}
      <div className="overflow-x-auto rounded-2xl border border-line bg-white/60">{children}</div>
    </section>
  );
}

export function PlanTables({ plan }: { plan: Plan }) {
  const name = (id: string) => plan.components.find((c) => c.id === id)?.name ?? id;
  const children = (label: string) => plan.boundaries.filter((b) => b.inside === label);

  const renderBoundary = (label: string, depth = 0): React.ReactNode => {
    const b = plan.boundaries.find((x) => x.label === label);
    if (!b) return null;
    return (
      <li key={label} className="mt-1">
        <span className="rounded-full border border-dashed border-muted px-1.5 py-0.5 text-sm">{b.label}</span>
        {b.contains.length > 0 && <span className="ml-2 text-sm text-muted">{b.contains.map(name).join(", ")}</span>}
        {children(label).length > 0 && (
          <ul className="ml-5 border-l border-dashed border-line pl-3">{children(label).map((c) => renderBoundary(c.label, depth + 1))}</ul>
        )}
      </li>
    );
  };
  const top = plan.boundaries.filter((b) => !b.inside);
  const ops = plan.components.filter((c) => c.role === "ops");

  return (
    <div>
      <Table title="A. Components" note="Boxes on the diagram. “(?)” marks anything the code doesn't directly show.">
        <table className="w-full min-w-[640px]">
          <thead className="border-b border-line">
            <tr>
              <th className={th}>Name</th>
              <th className={th}>What it does</th>
              <th className={th}>Role</th>
              <th className={th}>Where it runs</th>
              <th className={th}>Seen in</th>
            </tr>
          </thead>
          <tbody>
            {plan.components.map((c) => (
              <tr key={c.id} className="border-b border-line/60 last:border-0">
                <td className={`${td} font-medium`}>{c.name}</td>
                <td className={td}>{c.description}</td>
                <td className={td}>
                  <RoleChip role={c.role} />
                </td>
                <td className={`${td} text-muted`}>{c.where}</td>
                <td className={`${td} break-all font-mono text-xs text-muted`}>{c.guess ? "(?) inferred" : c.evidence || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Table>

      <Table title="B. Steps in order" note="Solid = main request/data path. Dashed = optional, live or side connection.">
        <table className="w-full min-w-[560px]">
          <thead className="border-b border-line">
            <tr>
              <th className={th}>#</th>
              <th className={th}>From → To</th>
              <th className={th}>Label</th>
              <th className={th}>Line</th>
              <th className={th}>Direction</th>
            </tr>
          </thead>
          <tbody>
            {plan.steps.map((s) => (
              <tr key={s.n} className="border-b border-line/60 last:border-0">
                <td className={`${td} font-semibold`}>{s.n}</td>
                <td className={td}>
                  {name(s.from)} <span className="text-muted">{s.twoWay ? "⇄" : "→"}</span> {name(s.to)}
                </td>
                <td className={td}>{s.label}</td>
                <td className={td}>{s.style}</td>
                <td className={td}>{s.twoWay ? "two-way" : "one-way"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Table>

      <Table title="C. Boundaries" note="What sits inside what. Users and third-party services stay outside; ops tools get their own strip.">
        <div className="p-3">
          {top.length ? <ul>{top.map((b) => renderBoundary(b.label))}</ul> : <p className="text-sm text-muted">No deployment boundaries are visible in the repo.</p>}
          {ops.length > 0 && (
            <p className="mt-3 text-sm">
              <span className="rounded-full border border-dashed border-muted px-1.5 py-0.5">Deploy and operate</span>
              <span className="ml-2 text-muted">{ops.map((c) => c.name).join(", ")}</span>
            </p>
          )}
        </div>
      </Table>
    </div>
  );
}
