import { repoProgress } from "@/lib/repo-progress"

// Build progress for Looksy. Needs LOOKSY_REPO ("owner/name"), plus GITHUB_TOKEN if the repo is private.
export const revalidate = 3600

export function GET() {
  return repoProgress(process.env.LOOKSY_REPO, "Looksy")
}
