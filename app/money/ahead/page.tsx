import { redirect } from "next/navigation";

export default function MoneyAheadRedirect() {
  redirect("/money/plan#timeline");
}
