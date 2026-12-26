import { redirect } from "next/navigation";

/** The assignment queue moved into the customers page ("No owner" tab, owner 2026-12-26). */
export default function Assign() {
  redirect("/contacts?view=unowned");
}
