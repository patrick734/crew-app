# Crew ($CREW)

Group buys of any coin launched on Montra on **Elysium mainnet** (chain 99901). A crew pools HYPE toward a goal; one buy
goes through the coin's own Uniswap v4 pool and every member claims tokens in proportion to what they put in. If the
buy doesn't happen, everyone takes their HYPE back.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Crew`, `CrewFeeVault`, tests (incl. a fuzz test and a fork test on $ROOM), deploy and verify scripts |
| `web/` | Next.js site: crews per coin (join, leave, buy, call off, claim, refund), start a crew with a live quote and a price cap, latest crews, your crews, creator fee claims, docs |
| `brand/` | Token image, X profile picture and banner |

## The contract

- **Start.** `create(coin, goal, minGoal, duration, maxPerWallet, minRate, name)` is payable: whatever you send is your
  own part.
  - `minGoal` is enough to buy anyway at the deadline.
  - `minRate` is the price cap: the least tokens per 1e18 HYPE swapped. The site sets it as "the price may rise X%
    from now".
- **Join and leave.** `join(id)` (payable) works up to the goal and the cap per wallet. `leave(id, amount)` works any
  time before the deadline.
- **Buy.** `buy(id)` can be called by anyone once the goal is reached, or after the deadline (for up to 2 days) if at
  least `minGoal` was raised.
  - It swaps everything raised, minus the fee, through the coin's Montra pool, all at once.
  - It reverts if it would get less than the price cap.
- **Settle.** `settle(id, wallet)` (anyone may call; it pays that wallet) does one of two things:
  - after a buy, sends the member `tokens × deposit / raised`;
  - if the crew can't buy any more (too little raised, called off with `cancel` by the organizer, or not bought within
    2 days of the deadline), refunds the deposit.
- **Fees.** `feeBps` (1% at launch, capped at 2%) is taken only from HYPE that's spent. Half goes to the coin's creator
  (claimable) and the rest to the fee vault.
- **Reading.** `getCrew(s)`, `crewsForCoin`, `crewsJoined`, `membersOf`, `depositOf`, `failed`, and `quote` (reverts
  `QuoteResult`); events `CrewCreated`, `Joined`, `Left`, `Bought`, `Cancelled`.
- **Owner:** can change only the fee and the creator's share.

## Tests

```bash
cd contracts && npm install && forge test        # 7 tests incl. a fuzz test: shares add up to what was bought
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract CrewFork -vv   # real $ROOM
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, two members pooled 3 HYPE: the crew bought 63.8M $ROOM in one swap, the members got exactly 1/3 and 2/3,
and $ROOM's creator was owed 0.015 HYPE.

The site was also tested end to end on a fork with $ROOM, using browser wallets:
- an organizer started a 5 HYPE crew with a +50% price cap and put in 1 HYPE;
- two members joined with 2 HYPE each, and the row showed the goal reached;
- a member pressed Buy, and the crew bought 102M $ROOM for 4.95 HYPE;
- members claimed exactly 2/5 and 1/5, and $ROOM's creator was owed 0.025 HYPE;
- in a second crew that fell short, a member joined and left, and after the deadline the organizer was refunded;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`, `CREATOR_SHARE_BPS`. The pool settings default to Montra's.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <crew>`.
3. **Fill in `web/src/config/site.ts`** (`crew`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $CREW**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $CREW launches**: set `addresses.token`.
