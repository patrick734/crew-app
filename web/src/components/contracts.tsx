"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts() {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Crew", a.crew],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Members' HYPE sits in the Crew contract until the buy, and members can leave with it any time before the deadline.",
    "The buy goes through the coin's own Montra pool, all at once, and only if it gets at least the crew's price cap. Bought tokens are shared exactly in proportion to what each member put in.",
    "If less than the crew's minimum is raised by the deadline, the organizer calls it off, or nobody buys within 2 days of the deadline, every member can take their HYPE back.",
    "A 1% fee (never more than 2%) is taken only from HYPE that's spent: half to the coin's creator, the rest to the fee vault. The team can change only the fee and that split.",
  ];
  return (
    <Section id="contracts" index="05" title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
