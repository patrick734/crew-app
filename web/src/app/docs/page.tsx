import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Crew does",
      body: (
        <p>
          Crew runs group buys of any coin launched on Montra on Elysium (chain {ELYSIUM.id}). Members pool HYPE toward a goal; one buy goes through the coin&apos;s own pool and
          everyone claims tokens in proportion to what they put in.
        </p>
      ),
    },
    {
      id: "start",
      title: "Starting a crew",
      body: (
        <Bullets
          items={[
            <>Pick a goal, the minimum that&apos;s enough to buy anyway at the deadline, how long to collect, an optional cap per wallet, and a price cap.</>,
            <>The price cap is how far the coin&apos;s price may rise from when you start before the buy is refused, so nobody can push the price up and sell into the crew.</>,
            <>Put in your own part straight away if you like, then share the coin page.</>,
          ]}
        />
      ),
    },
    {
      id: "join",
      title: "Joining and the buy",
      body: (
        <Bullets
          items={[
            <>Join with any amount up to what the crew still needs (and the cap per wallet). Leave any time before the deadline.</>,
            <>Once the goal is reached, anyone can press Buy. After the deadline, the crew can still buy within 2 days if it raised at least its minimum.</>,
            <>Then each member claims their tokens. If the crew can&apos;t buy, each member takes their HYPE back instead.</>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          A 1% fee (capped at 2%) is taken from the HYPE that&apos;s spent on the buy. Half goes to the coin&apos;s creator, who can claim it any time; the rest goes to the fee
          vault, which sends it only to the treasury. ${t} is Crew&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Crew", SITE.addresses.crew],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">create(coin, goal, minGoal, duration, maxPerWallet, minRate, name)</span> (payable), <span className="num">join(id)</span>,{" "}
          <span className="num">leave(id, amount)</span>, <span className="num">buy(id)</span>, <span className="num">cancel(id)</span>,{" "}
          <span className="num">settle(id, wallet)</span>. Reads: <span className="num">getCrew(s)</span>, <span className="num">crewsForCoin</span>,{" "}
          <span className="num">crewsJoined</span>, <span className="num">membersOf</span>, <span className="num">depositOf</span>, <span className="num">failed</span>,{" "}
          <span className="num">quote</span>. Events: <span className="num">CrewCreated</span>, <span className="num">Joined</span>, <span className="num">Bought</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Group buys of any Montra coin: pool HYPE toward a goal, buy together in one swap, everyone claims their share.</p>}
      sections={sections}
    />
  );
}
