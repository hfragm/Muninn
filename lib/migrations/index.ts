/**
 * Every migration, oldest first.
 *
 * Listed by hand rather than found with a glob: the app is bundled by Next,
 * which cannot see files it is not told about. After `npm run
 * migration:generate`, add the new class here, or it will never run.
 */
import type { MigrationInterface } from "typeorm"
import { Initial1793959460203 } from "./1793959460203-Initial"
import { Lists1794065861545 } from "./1794065861545-Lists"
import { ColorHues1794152400000 } from "./1794152400000-ColorHues"
import { Video1794160000000 } from "./1794160000000-Video"
import { Place1794240000000 } from "./1794240000000-Place"
import { Icons1794250000000 } from "./1794250000000-Icons"
import { LensIcon1794260000000 } from "./1794260000000-LensIcon"
import { Accounts1794270000000 } from "./1794270000000-Accounts"
import { Profiles1794280000000 } from "./1794280000000-Profiles"
import { Social1794290000000 } from "./1794290000000-Social"
import { CollectionVisibility1794300000000 } from "./1794300000000-CollectionVisibility"
import { ListIcon1794310000000 } from "./1794310000000-ListIcon"
import { ListColorOrder1794320000000 } from "./1794320000000-ListColorOrder"
import { ColorAttempts1794330000000 } from "./1794330000000-ColorAttempts"
import { Notifications1794340000000 } from "./1794340000000-Notifications"
import { Shares1794350000000 } from "./1794350000000-Shares"
import { Billing1794360000000 } from "./1794360000000-Billing"
import { Moderation1794370000000 } from "./1794370000000-Moderation"
import { ImageDimensions1794400000000 } from "./1794400000000-ImageDimensions"
import { Imports1794420000000 } from "./1794420000000-Imports"
import { PlumeNsfw1794430000000 } from "./1794430000000-PlumeNsfw"
import { NsfwSites1794431000000 } from "./1794431000000-NsfwSites"
import { NsfwLock1794432000000 } from "./1794432000000-NsfwLock"
import { Passwords1794440000000 } from "./1794440000000-Passwords"

export const migrations: (new () => MigrationInterface)[] = [Initial1793959460203, Lists1794065861545, ColorHues1794152400000, Video1794160000000, Place1794240000000, Icons1794250000000, LensIcon1794260000000, Accounts1794270000000, Profiles1794280000000, Social1794290000000, CollectionVisibility1794300000000, ListIcon1794310000000, ListColorOrder1794320000000, ColorAttempts1794330000000, Notifications1794340000000, Shares1794350000000, Billing1794360000000, Moderation1794370000000, ImageDimensions1794400000000, Imports1794420000000, PlumeNsfw1794430000000, NsfwSites1794431000000, NsfwLock1794432000000, Passwords1794440000000]
