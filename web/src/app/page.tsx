import { Contracts } from "@/components/contracts";
import { LatestCrews, MyCrews } from "@/components/crew-boxes";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Group buys on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Pool it. <span className="text-gold">Buy it together.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            Start a crew for any coin launched on Montra and set a goal. Everyone chips in HYPE; once it&apos;s reached, one buy goes through the coin&apos;s pool and each member
            claims their share of the tokens. If it doesn&apos;t happen, everyone gets their HYPE back.
          </p>
        </div>
        <Lookup />
        <LatestCrews index="02" />
        <MyCrews index="03" />
        <Contracts />
      </main>
      <Footer />
    </div>
  );
}
