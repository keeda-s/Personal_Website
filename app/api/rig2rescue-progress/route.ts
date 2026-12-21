import { repoProgress } from "@/lib/repo-progress"

// Build progress for Rig2Rescue. Needs RIG2RESCUE_REPO ("owner/name"), plus GITHUB_TOKEN while the repo is private.
export const revalidate = 3600

export function GET() {
  return repoProgress(process.env.RIG2RESCUE_REPO, "Rig2Rescue")
}
