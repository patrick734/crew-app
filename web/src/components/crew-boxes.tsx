"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { parseEther, type Address } from "viem";
import { useAccount, useBalance, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { crew, lastIds, useNames, useTickers } from "@/lib/coins";
import { explorerTx } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { confirmed, explain, useNow, useReadyWallet } from "@/lib/hooks";
import { BUY_WINDOW, phase, quote, span, useCrews, type CrewInfo } from "@/lib/crews";
import { ClaimBox } from "./claim-box";
import { Section } from "./ui";

type Msg = { text: string; tx?: string } | null;
const chip = (on: boolean) => `chip ${on ? "border-gold/60 text-gold" : "text-muted"}`;
const parse = (v: string) => {
  try {
    return v ? parseEther(v) : 0n;
  } catch {
    return 0n;
  }
};

function useSend() {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const run = async (write: (w: typeof writeContractAsync) => Promise<`0x${string}`>, done: string) => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      setBusy("Confirm in your wallet…");
      const hash = await write(writeContractAsync);
      setBusy("Confirming…");
      await confirmed(pc!, hash);
      setMsg({ text: done, tx: hash });
      await qc.invalidateQueries();
      return true;
    } catch (e) {
      setMsg({ text: explain(e) });
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, msg, run, pc };
}

function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p className="num text-[12px] text-soft">
      {msg.text}{" "}
      {msg.tx && (
        <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
          tx ↗
        </a>
      )}
    </p>
  );
}

/** Start a crew: goal, minimum to buy anyway, how long, a cap per wallet, a price cap, a name, and your own share. */
export function CreateCrew({ coin, symbol, onDone }: { coin: Address; symbol?: string; onDone?: () => unknown }) {
  const { address } = useAccount();
  const [goal, setGoal] = useState<string>(SITE.goals[1]);
  const [minShare, setMinShare] = useState<number>(SITE.minGoalShares[1]);
  const [dur, setDur] = useState<number>(SITE.durations[1][1]);
  const [cap, setCap] = useState<number>(SITE.capShares[0]);
  const [priceCap, setPriceCap] = useState<number>(SITE.priceCaps[1]);
  const [name, setName] = useState("");
  const [mine, setMine] = useState<string>(SITE.joinAmounts[1]);
  const { busy, msg, run, pc } = useSend();
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address, refetchInterval: 10_000 } }).data?.value;
  const feeBps = (useReadContract({ ...crew, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0;
  const goalWei = parse(goal);
  const mineWei = parse(mine);
  const minGoal = (goalWei * BigInt(minShare)) / 100n;
  const maxPer = cap ? (goalWei * BigInt(cap)) / 100n : 0n;
  const amountIn = goalWei - (goalWei * BigInt(feeBps)) / 10_000n;
  const q = useQuery({
    queryKey: ["quote", coin, String(amountIn)],
    enabled: IS_LIVE && !!pc && amountIn > 0n,
    refetchInterval: 15_000,
    retry: false,
    queryFn: () => quote(pc!, coin, amountIn),
  });
  // Tokens per 1 HYPE if the whole goal were bought now; the cap allows the price to rise by `priceCap`% before the buy is refused.
  const rate = q.data != null && amountIn > 0n ? (q.data * 10n ** 18n) / amountIn : undefined;
  const minRate = !priceCap || rate == null ? 0n : (rate * 100n) / BigInt(100 + priceCap);
  const sym = symbol ? `$${symbol}` : "the coin";
  const tooMuch = (hype != null && mineWei > hype) || mineWei > goalWei || (maxPer > 0n && mineWei > maxPer);
  return (
    <div className="space-y-3">
      <span className="label">Start a crew to buy {sym}</span>
      <div>
        <span className="label">Goal (HYPE)</span>
        <input
          value={goal}
          onChange={(e) => setGoal(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          aria-label="goal"
          className="num mt-2 h-11 w-full border border-line bg-panel-2 px-3 text-[15px] outline-none focus:border-gold/60"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SITE.goals.map((g) => (
            <button key={g} onClick={() => setGoal(g)} className={chip(goal === g)}>
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label w-24">Buy anyway at</span>
        {SITE.minGoalShares.map((p) => (
          <button key={p} onClick={() => setMinShare(p)} className={chip(minShare === p)}>
            {p}% raised
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label w-24">Collect for</span>
        {SITE.durations.map(([l, s]) => (
          <button key={s} onClick={() => setDur(s)} className={chip(dur === s)}>
            {l}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label w-24">Cap per wallet</span>
        {SITE.capShares.map((p) => (
          <button key={p} onClick={() => setCap(p)} className={chip(cap === p)}>
            {p ? `${p}% of goal` : "none"}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label w-24">Price cap</span>
        {SITE.priceCaps.map((p) => (
          <button key={p} onClick={() => setPriceCap(p)} className={chip(priceCap === p)}>
            {p ? `+${p}%` : "none"}
          </button>
        ))}
      </div>
      <input
        value={name}
        onChange={(e) => setName(e.target.value.slice(0, 48))}
        aria-label="crew name"
        placeholder="Name, e.g. Friday raid"
        className="h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
      />
      <div>
        <span className="label">Your own part now (HYPE, optional)</span>
        <input
          value={mine}
          onChange={(e) => setMine(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          aria-label="my part"
          className="num mt-2 h-10 w-full border border-line bg-panel-2 px-3 text-[14px] outline-none focus:border-gold/60"
        />
      </div>
      <div className="num border border-line bg-panel-2 px-3.5 py-3 text-[12.5px] leading-relaxed">
        <div className="flex justify-between">
          <span className="text-muted">The full goal would buy now</span>
          <b className="text-gold">{q.isError ? "no Montra pool" : q.data != null ? `${fmt(q.data)} ${symbol ? `$${symbol}` : ""}` : "…"}</b>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Buys anyway at the deadline with</span>
          <span className="text-soft">{fmt(minGoal)} HYPE</span>
        </div>
        <div className="mt-1 text-[11px] text-dim">
          {feeBps / 100}% of what&apos;s spent goes in fees, half to the coin&apos;s creator. If less than the minimum is raised, or nobody buys within 2 days of the deadline,
          everyone is refunded.
        </div>
      </div>
      {tooMuch && <p className="num text-[11.5px] text-amber">Your part is more than you hold, the goal, or the cap.</p>}
      <button
        onClick={() =>
          void run(
            (w) => w({ ...crew, functionName: "create", args: [coin, goalWei, minGoal, BigInt(dur), maxPer, minRate, name.trim()], value: mineWei }),
            "Crew started. Share the coin page so others can join.",
          ).then((ok) => ok && onDone?.())
        }
        disabled={!IS_LIVE || !!busy || goalWei === 0n || minGoal === 0n || tooMuch || (priceCap > 0 && rate == null)}
        className="btn btn-gold h-12 w-full"
      >
        {busy ?? (!IS_LIVE ? "Opens at launch" : "Start crew")}
      </button>
      <Note msg={msg} />
    </div>
  );
}

function CrewRow({ c, showCoin, symbol }: { c: CrewInfo; showCoin: boolean; symbol?: string }) {
  const { address } = useAccount();
  const now = useNow();
  const [v, setV] = useState<string>(SITE.joinAmounts[1]);
  const { busy, msg, run } = useSend();
  const tickers = useTickers(showCoin ? [c.coin] : []);
  const names = useNames([c.organizer]);
  const q = { enabled: IS_LIVE && !!address, refetchInterval: 10_000 };
  const dep = (useReadContract({ ...crew, functionName: "depositOf", args: [c.id, address!], query: q }).data as bigint | undefined) ?? 0n;
  const settled = useReadContract({ ...crew, functionName: "settled", args: [c.id, address!], query: q }).data as boolean | undefined;
  const p = phase(c, now);
  const pct = c.goal > 0n ? Number((c.raised * 1000n) / c.goal) / 10 : 0;
  const isOrg = !!address && address.toLowerCase() === c.organizer.toLowerCase();
  const joinWei = parse(v);
  const room = c.goal - c.raised;
  const myTokens = c.raised > 0n ? (c.tokens * dep) / c.raised : 0n;
  const sym = (showCoin ? tickers(c.coin) : symbol ? `$${symbol}` : undefined) ?? "tokens";
  const status =
    p === "collecting"
      ? `Collecting · ${span(c.deadline - now)} left`
      : p === "full"
        ? "Goal reached · ready to buy"
        : p === "ready"
          ? `Deadline passed · buy within ${span(c.deadline + BUY_WINDOW - now)}`
          : p === "bought"
            ? `Bought ${fmt(c.tokens)} for ${fmt(c.spent)} HYPE`
            : "Didn't buy · refunds open";
  return (
    <div data-crew={String(c.id)} className="num space-y-2 py-3 text-[12.5px]">
      <div className="grid gap-2 sm:grid-cols-[1.2fr_1.4fr_1fr] sm:items-center">
        <div>
          <span className="font-semibold text-gold">
            Crew #{String(c.id)}
            {c.name ? ` · ${c.name}` : ""}
          </span>
          <div className="text-[11.5px] text-muted">
            {showCoin && (
              <>
                <Link href={`/coin/${c.coin}`} className="text-soft hover:text-sea">
                  {tickers(c.coin) ?? short(c.coin)}
                </Link>
                {" · "}
              </>
            )}
            by {isOrg ? "you" : (names(c.organizer) ?? short(c.organizer))} · {c.members} member{c.members === 1 ? "" : "s"}
          </div>
        </div>
        <div>
          <div className="text-soft">
            {fmt(c.raised)} / {fmt(c.goal)} HYPE <span className="text-muted">(buys anyway at {fmt(c.minGoal)})</span>
          </div>
          <div className="mt-1 h-1.5 w-full bg-panel-2">
            <div className="h-full bg-gold" style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
        </div>
        <div className={`text-[11.5px] ${p === "full" || p === "ready" ? "text-gold" : p === "refunding" ? "text-amber" : "text-muted"}`}>
          {status}
          {dep > 0n && <div className="text-soft">you put in {fmt(dep)} HYPE</div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {(p === "collecting" || p === "full") && room > 0n && (
          <>
            <input
              value={v}
              onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ""))}
              inputMode="decimal"
              aria-label="join amount"
              className="num h-9 w-24 border border-line bg-panel-2 px-2 text-[12.5px] outline-none focus:border-gold/60"
            />
            <button
              onClick={() => void run((w) => w({ ...crew, functionName: "join", args: [c.id], value: joinWei }), `Joined with ${fmt(joinWei)} HYPE.`)}
              disabled={!IS_LIVE || !!busy || !address || joinWei === 0n || joinWei > room}
              className="btn btn-gold h-9 px-3 text-[11px]"
            >
              {busy ?? (joinWei > room ? `Max ${fmt(room)}` : "Join")}
            </button>
          </>
        )}
        {(p === "collecting" || p === "full") && dep > 0n && (
          <button
            onClick={() => void run((w) => w({ ...crew, functionName: "leave", args: [c.id, dep] }), `Left: ${fmt(dep)} HYPE sent back.`)}
            disabled={!!busy}
            className="btn h-9 px-3 text-[11px]"
          >
            Leave
          </button>
        )}
        {(p === "full" || p === "ready") && (
          <button
            onClick={() => void run((w) => w({ ...crew, functionName: "buy", args: [c.id] }), "Bought! Members can claim their tokens now.")}
            disabled={!!busy || !address}
            className="btn btn-gold h-9 px-3 text-[11px]"
          >
            {busy ?? `Buy now with ${fmt(c.raised)} HYPE`}
          </button>
        )}
        {(p === "collecting" || p === "full") && isOrg && (
          <button
            onClick={() => void run((w) => w({ ...crew, functionName: "cancel", args: [c.id] }), "Called off. Everyone can take their HYPE back.")}
            disabled={!!busy}
            className="btn h-9 px-3 text-[11px]"
          >
            Call off
          </button>
        )}
        {p === "bought" && dep > 0n && !settled && (
          <button
            onClick={() => void run((w) => w({ ...crew, functionName: "settle", args: [c.id, address!] }), `Claimed ${fmt(myTokens)} ${sym}.`)}
            disabled={!!busy}
            className="btn btn-gold h-9 px-3 text-[11px]"
          >
            {busy ?? `Claim ${fmt(myTokens)} ${sym}`}
          </button>
        )}
        {p === "refunding" && dep > 0n && !settled && (
          <button
            onClick={() => void run((w) => w({ ...crew, functionName: "settle", args: [c.id, address!] }), `Refunded ${fmt(dep)} HYPE.`)}
            disabled={!!busy}
            className="btn btn-gold h-9 px-3 text-[11px]"
          >
            {busy ?? `Refund my ${fmt(dep)} HYPE`}
          </button>
        )}
      </div>
      <Note msg={msg} />
    </div>
  );
}

export function CrewList({ crews, showCoin = false, symbol, empty }: { crews: readonly CrewInfo[]; showCoin?: boolean; symbol?: string; empty: string }) {
  if (!crews.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line border-y border-line">
      {crews.map((c) => (
        <CrewRow key={String(c.id)} c={c} showCoin={showCoin} symbol={symbol} />
      ))}
    </div>
  );
}

export function LatestCrews({ index }: { index: string }) {
  const count = useReadContract({ ...crew, functionName: "crewCount", query: { enabled: IS_LIVE, refetchInterval: 12_000 } }).data as bigint | undefined;
  const { crews, isLoading } = useCrews(lastIds(count, SITE.crewsShown));
  return (
    <Section id="crews" index={index} title="Latest crews" right={<span className="num text-[11.5px] text-muted">{String(count ?? 0n)} in all</span>}>
      <CrewList crews={crews} showCoin empty={!IS_LIVE ? "Crews appear here once Crew is live." : isLoading ? "Loading…" : "No crews yet. Open a coin to start the first one."} />
    </Section>
  );
}

export function MyCrews({ index }: { index: string }) {
  const { address } = useAccount();
  const ids =
    (useReadContract({ ...crew, functionName: "crewsJoined", args: [address!], query: { enabled: IS_LIVE && !!address, refetchInterval: 12_000 } }).data as
      | readonly bigint[]
      | undefined) ?? [];
  const { crews } = useCrews([...ids].reverse());
  return (
    <Section id="mine" index={index} title="My crews">
      {!address ? (
        <p className="text-[13px] text-muted">Connect your wallet to see your crews.</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <CrewList crews={crews} showCoin empty="You haven't joined a crew yet." />
          <div>
            <span className="label">If you launched a coin: your half of the fee on its crews</span>
            <div className="mt-3">
              <ClaimBox creator={address} mine />
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
