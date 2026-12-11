"use client"

import { motion } from "framer-motion"
import { site } from "@/lib/projects"

/** Quiet text links, used in the page footer and in the "My work" panel. */
export const SocialLinks = () => {
  return (
    <motion.nav
      aria-label="Social links"
      className="flex items-center gap-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 1, duration: 0.8 }}
    >
      {site.socials.map((link) => (
        <a key={link.name} href={link.url} target="_blank" rel="noopener noreferrer" className="quiet-link py-3.5">
          {link.name}
        </a>
      ))}
    </motion.nav>
  )
}
