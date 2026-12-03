/**
 * Every setting for the Crew site lives here. Until Crew's address is set, the site shows its pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Crew",
    ticker: "CREW",
    tagline: "Group buys of any Montra coin on Elysium. Pool HYPE with your crew, buy together in one swap, and everyone claims their share of the tokens.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    crew: "0xfA65D3789Ff56b7Add3c65FE95dB98f56D00f4A8" as `0x${string}` | "",
    feeVault: "0xF96Af58f82592E47f3311396B04B5c96675a660C" as `0x${string}` | "",
    /** The $CREW token, once launched on Montra. */
    token: "0x77D715B2FA1afF9139E735Dc52aFCA63F4BbCB5C" as `0x${string}` | "",
  },
  /** Block Crew was deployed at. */
  deployBlock: 16220354,

  /** ElyNames on Elysium, for showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  /** Quick picks when starting a crew. */
  goals: ["5", "10", "25", "50"],
  /** How much of the goal is enough to buy anyway at the deadline, in percent. */
  minGoalShares: [25, 50, 100],
  /** How long a crew collects: [label, seconds]. */
  durations: [
    ["1 hour", 3600],
    ["1 day", 86_400],
    ["3 days", 259_200],
  ] as const,
  /** Cap per wallet, as a share of the goal (percent; 0 = no cap). */
  capShares: [0, 10, 25],
  /** Price cap: how far the price may rise from now before the buy is refused (percent; 0 = no cap). */
  priceCaps: [25, 50, 100, 0],
  /** Quick picks for joining, in HYPE. */
  joinAmounts: ["0.5", "1", "5"],
  /** How many of the newest crews the home page lists. */
  crewsShown: 40,

  links: {
    /** The site's own address: share cards and links on X point here. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://crew.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once Crew's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.crew);
