import { redirect } from "next/navigation";

export default function MoneyCushionRedirect() {
  redirect("/money/scenarios?view=cushion");
}
