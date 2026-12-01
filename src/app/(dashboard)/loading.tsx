import { BrutalistLoader } from "@/components/ui/brutalist-loader";

/**
 * Shown while a workspace checks the session, before its shell can render.
 * Once the shell is up, the role's own loading.tsx takes over inside it.
 */
export default function WorkspaceLoading() {
  return <BrutalistLoader variant="fullscreen" size="lg" label="LOADING WORKSPACE..." />;
}
