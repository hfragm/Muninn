/**
 * The DataSource the TypeORM CLI uses (npm run migration:*). Same options as
 * the app (lib/db.ts), with DATABASE_URL read from .env.local / .env.
 */
import { config } from "dotenv"
config({ path: [".env.local", ".env"], quiet: true })

import { DataSource } from "typeorm"
import { dataSourceOptions } from "../lib/db"

const cliDataSource = new DataSource({ ...dataSourceOptions, url: process.env.DATABASE_URL, migrationsRun: false })

export default cliDataSource
