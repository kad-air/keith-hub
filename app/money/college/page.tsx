import type { Metadata } from "next";
import CollegeView from "@/components/money/CollegeView";

export const metadata: Metadata = {
  title: "College · Money",
};

export default function MoneyCollegePage() {
  return <CollegeView />;
}
