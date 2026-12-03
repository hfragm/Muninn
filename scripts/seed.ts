import "dotenv/config"
import { getDB } from "../lib/db"
import { BookmarkEntity } from "../lib/entities/bookmark.entity"
import { TagEntity } from "../lib/entities/tag.entity"
import { CollectionEntity } from "../lib/entities/collection.entity"

async function seed() {
  // Same connection as the app: pending migrations run first, and the schema
  // is never touched by synchronize. (This script used to open its own
  // connection with synchronize on and only four of the seven entities.)
  const db = await getDB()

  const tagRepo = db.getRepository(TagEntity)
  const colRepo = db.getRepository(CollectionEntity)
  const bmRepo = db.getRepository(BookmarkEntity)

  const tags = await Promise.all([
    tagRepo.save(tagRepo.create({ name: "design", color: "teal" })),
    tagRepo.save(tagRepo.create({ name: "dev", color: "green" })),
    tagRepo.save(tagRepo.create({ name: "read-later", color: "orange" })),
    tagRepo.save(tagRepo.create({ name: "inspiration", color: "coral" })),
  ])

  const collection = await colRepo.save(colRepo.create({ name: "Favorites", icon: "⭐" }))

  await bmRepo.save([
    bmRepo.create({
      url: "https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout",
      title: "CSS Grid Layout — MDN",
      description: "Comprehensive guide to CSS Grid Layout with examples and browser compatibility.",
      type: "article",
      favicon: "https://www.google.com/s2/favicons?domain=developer.mozilla.org&sz=32",
      tags: [tags[0], tags[1]],
      collections: [collection],
    }),
    bmRepo.create({
      url: "https://framer.com/motion",
      title: "Framer Motion",
      description: "A production-ready motion library for React. Animate anything with a simple declarative API.",
      type: "link",
      favicon: "https://www.google.com/s2/favicons?domain=framer.com&sz=32",
      tags: [tags[0], tags[2]],
    }),
    bmRepo.create({
      title: "Project ideas",
      description: "- Redesign the onboarding flow\n- Experiment with glassmorphism cards\n- Build a kanban board",
      type: "note",
      tags: [tags[1], tags[3]],
    }),
    bmRepo.create({
      url: "https://tailwindcss.com/docs",
      title: "Tailwind CSS Documentation",
      description: "Utility-first CSS framework documentation. Everything you need to build modern websites.",
      type: "article",
      favicon: "https://www.google.com/s2/favicons?domain=tailwindcss.com&sz=32",
      tags: [tags[0], tags[1]],
      collections: [collection],
    }),
    bmRepo.create({
      url: "https://typescriptlang.org/docs/handbook/2/types-from-types.html",
      title: "TypeScript — Types from Types",
      description: "Advanced TypeScript patterns: conditional types, mapped types, template literal types.",
      type: "article",
      favicon: "https://www.google.com/s2/favicons?domain=typescriptlang.org&sz=32",
      tags: [tags[1], tags[2]],
    }),
  ])

  console.log("Seeded 5 bookmarks, 4 tags, 1 collection.")
  await db.destroy()
}

seed().catch((e) => { console.error(e); process.exit(1) })
