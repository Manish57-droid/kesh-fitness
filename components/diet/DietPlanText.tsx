import { Check } from "lucide-react";

/**
 * Shows a diet plan written in the admin's simple format:
 * "## Heading" starts a section, "- item" is a bullet, anything else is a paragraph.
 */
export default function DietPlanText({ text }: { text: string }) {
  const sections: { title: string; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ") || line.startsWith("# ")) sections.push({ title: line.replace(/^#+\s*/, ""), lines: [] });
    else {
      if (sections.length === 0) sections.push({ title: "", lines: [] });
      sections[sections.length - 1].lines.push(line);
    }
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {sections.map((s, i) => (
        <section key={i} className={`border border-brand-line bg-brand-black/40 p-4 print:break-inside-avoid ${i === 0 ? "sm:col-span-2 border-brand-red/60" : ""}`}>
          {s.title && <h3 className="font-display text-xl tracking-wide text-brand-red">{s.title}</h3>}
          <ul className="mt-2 space-y-1.5 text-sm">
            {s.lines.map((l, j) =>
              l.startsWith("- ") || l.startsWith("• ") ? (
                <li key={j} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" />
                  <span>{l.slice(2)}</span>
                </li>
              ) : (
                <li key={j} className="text-fg/80">{l}</li>
              )
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}
