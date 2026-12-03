"use client";

import { BaseError, ContractFunctionRevertedError, type Address, type PublicClient } from "viem";
import { useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { crew } from "./coins";

/** Matches the contract's State enum. */
export const STATE = { None: 0, Collecting: 1, Bought: 2, Refunding: 3 } as const;
/** How long after the deadline a crew can still buy (the contract's BUY_WINDOW). */
export const BUY_WINDOW = 2 * 86_400;

export type CrewInfo = {
  id: bigint;
  coin: Address;
  organizer: Address;
  state: number;
  members: number;
  createdAt: number;
  deadline: number;
  boughtAt: number;
  goal: bigint;
  minGoal: bigint;
  maxPerWallet: bigint;
  minRate: bigint;
  raised: bigint;
  tokens: bigint;
  spent: bigint;
  name: string;
};

const toCrew = (id: bigint, x: unknown): CrewInfo => {
  const c = x as Record<string, unknown>;
  return {
    id,
    coin: c.coin as Address,
    organizer: c.organizer as Address,
    state: Number(c.state),
    members: Number(c.members),
    createdAt: Number(c.createdAt),
    deadline: Number(c.deadline),
    boughtAt: Number(c.boughtAt),
    goal: c.goal as bigint,
    minGoal: c.minGoal as bigint,
    maxPerWallet: c.maxPerWallet as bigint,
    minRate: c.minRate as bigint,
    raised: c.raised as bigint,
    tokens: c.tokens as bigint,
    spent: c.spent as bigint,
    name: String(c.name ?? ""),
  };
};

export function useCrews(ids: readonly bigint[]) {
  const q = useReadContract({ ...crew, functionName: "getCrews", args: [ids as bigint[]], query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 10_000 } });
  return { crews: ((q.data as unknown[] | undefined) ?? []).map((x, i) => toCrew(ids[i], x)), refetch: q.refetch, isLoading: q.isLoading && ids.length > 0 };
}

/** Tokens the pool gives right now for `amountIn` HYPE (the contract's quote reverts with the answer). */
export async function quote(pc: PublicClient, coin: Address, amountIn: bigint): Promise<bigint> {
  try {
    await pc.simulateContract({ ...crew, functionName: "quote", args: [coin, amountIn] });
  } catch (e) {
    const r = e instanceof BaseError ? (e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null) : null;
    if (r?.data?.errorName === "QuoteResult") return r.data.args?.[0] as bigint;
    throw e;
  }
  throw new Error("No quote");
}

/** Where a crew stands right now. */
export function phase(c: CrewInfo, now: number) {
  if (c.state === STATE.Bought) return "bought" as const;
  if (c.state === STATE.Refunding) return "refunding" as const;
  if (now < c.deadline) return c.raised >= c.goal ? ("full" as const) : ("collecting" as const);
  if (c.raised >= c.minGoal && now <= c.deadline + BUY_WINDOW) return "ready" as const;
  return "refunding" as const;
}

/** "3d 4h", "5h 10m", "12m". */
export function span(seconds: number) {
  const s = Math.max(0, seconds);
  if (s >= 86_400) return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.ceil(s / 60)}m`;
}
