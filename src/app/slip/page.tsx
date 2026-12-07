import type { Metadata } from "next";

import { SlipBuilder } from "@/components/slip-builder";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bet slip & booking codes · KINSY PREDICTOR",
  description:
    "Combine KINSY model picks and generate a SportyBet Ghana booking code, or a converted code for 1xBet GH and Betway GH.",
};

export default function SlipPage() {
  return <SlipBuilder />;
}
