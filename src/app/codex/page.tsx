import { redirect } from "next/navigation";

export default function CodexRedirectPage() {
  redirect("/plus?from=codex");
}
