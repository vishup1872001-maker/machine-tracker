import { redirect } from "next/navigation";
import { currentUser, homeFor } from "@/server/auth/current";

export default async function Home() {
  const user = await currentUser();
  redirect(user ? homeFor(user.role) : "/login");
}
