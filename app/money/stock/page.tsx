import { redirect } from "next/navigation";

export default function MoneyStockRedirect() {
  redirect("/money/scenarios?view=ntra");
}
