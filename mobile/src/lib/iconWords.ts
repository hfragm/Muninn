/**
 * French search words for the line icon sets, whose names are English
 * (Lucide, Iconoir): « maison » finds house and home. Accents already
 * folded, as the pickers fold the query. Same table in the app
 * (mobile/src/lib/iconWords.ts) and the website (lib/icon-words.ts).
 */
const FR: Record<string, string[]> = {
  maison: ["house", "home"], accueil: ["home"], cuisine: ["chef", "utensils", "cooking", "kitchen"], recette: ["chef", "utensils", "book"],
  repas: ["utensils", "pizza", "salad"], cafe: ["coffee", "cup"], the: ["cup", "coffee"], vin: ["wine", "glass"], biere: ["beer"], boisson: ["cup", "wine", "beer"],
  pain: ["croissant", "sandwich"], fruit: ["apple", "cherry", "banana", "citrus"], pomme: ["apple"], gateau: ["cake"], pizza: ["pizza"],
  courses: ["shopping", "cart", "basket", "bag"], achat: ["shopping", "cart", "bag"], panier: ["basket", "cart"], magasin: ["store", "shop"], boutique: ["store", "shop"],
  argent: ["wallet", "coins", "banknote", "money", "euro"], banque: ["landmark", "bank", "wallet"], carte: ["map", "card", "credit"], prix: ["tag", "euro", "dollar"],
  voyage: ["plane", "luggage", "map", "globe", "suitcase", "airplane"], avion: ["plane", "airplane"], train: ["train", "tram"], voiture: ["car"], velo: ["bike", "bicycle"],
  bateau: ["ship", "sailboat", "boat"], bus: ["bus"], route: ["route", "map", "signpost"], lieu: ["map", "pin", "location"], plan: ["map"], monde: ["globe", "earth"],
  plage: ["umbrella", "beach", "sun", "palmtree"], montagne: ["mountain"], foret: ["tree", "trees"], arbre: ["tree"], jardin: ["sprout", "leaf", "flower", "shovel", "garden"],
  plante: ["sprout", "leaf", "plant"], fleur: ["flower"], feuille: ["leaf"], soleil: ["sun"], lune: ["moon"], nuit: ["moon", "night"], etoile: ["star"], nuage: ["cloud"],
  pluie: ["cloud", "rain", "umbrella"], neige: ["snowflake", "snow"], meteo: ["cloud", "sun", "thermometer"], feu: ["flame", "fire"], eau: ["droplet", "water", "waves"], mer: ["waves", "ship"],
  coeur: ["heart"], amour: ["heart"], favori: ["star", "heart", "bookmark"], idee: ["lightbulb", "light", "bulb"], inspiration: ["lightbulb", "sparkles"], magie: ["sparkles", "wand"],
  livre: ["book"], lecture: ["book", "glasses", "library"], lire: ["book", "glasses"], ecole: ["school", "graduation"], etude: ["graduation", "book", "school"], bibliotheque: ["library", "book"],
  musique: ["music", "headphones", "guitar", "piano"], chanson: ["music", "mic"], concert: ["music", "mic", "ticket"], film: ["film", "clapperboard", "video", "movie"], cinema: ["film", "clapperboard", "popcorn"],
  serie: ["tv", "film"], tele: ["tv"], television: ["tv"], jeu: ["gamepad", "dice", "puzzle", "game"], jeux: ["gamepad", "dice", "puzzle", "game"], sport: ["dumbbell", "trophy", "ball", "bike"],
  course: ["footprints", "running", "timer"], foot: ["ball"], muscu: ["dumbbell"], trophee: ["trophy", "award"], medaille: ["medal", "award"],
  photo: ["camera", "image", "photo"], appareil: ["camera"], image: ["image", "photo"], video: ["video", "film"], dessin: ["pencil", "palette", "brush", "draw"], art: ["palette", "brush", "paint"],
  peinture: ["paintbrush", "palette", "paint"], couleur: ["palette", "droplet", "color"], design: ["pen", "palette", "ruler", "design"], couture: ["scissors", "shirt", "needle"], mode: ["shirt", "tshirt", "glasses"],
  vetement: ["shirt", "tshirt"], chaussure: ["footprints", "shoe"], bijou: ["gem", "diamond"], cadeau: ["gift"], fete: ["party", "cake", "gift"], anniversaire: ["cake", "gift", "party"],
  bebe: ["baby"], enfant: ["baby", "child"], famille: ["users", "home", "heart"], ami: ["users", "user", "handshake"], amis: ["users"], personne: ["user"], contact: ["user", "phone", "mail"],
  travail: ["briefcase", "laptop", "building"], bureau: ["briefcase", "building", "desk"], projet: ["folder", "clipboard", "kanban"], tache: ["check", "list", "clipboard"], liste: ["list", "check"],
  note: ["sticky", "note", "pen", "notebook"], cahier: ["notebook"], document: ["file", "doc"], fichier: ["file"], dossier: ["folder"], archive: ["archive", "box"], boite: ["box", "package"],
  colis: ["package", "box", "truck"], livraison: ["truck", "package"], outil: ["wrench", "hammer", "tool"], outils: ["wrench", "hammer", "tool"], bricolage: ["hammer", "wrench", "drill", "tool"], reparation: ["wrench", "tool"],
  ordinateur: ["laptop", "computer", "monitor"], ordi: ["laptop", "computer"], ecran: ["monitor", "screen"], telephone: ["phone", "smartphone"], code: ["code", "terminal", "braces"], imprimante: ["printer"],
  impression: ["printer", "cube"], cube: ["cube", "box"], reseau: ["wifi", "network", "globe"], lien: ["link"], web: ["globe", "link"], internet: ["globe", "wifi"], securite: ["lock", "shield"],
  cle: ["key"], cadenas: ["lock"], secret: ["lock", "eye"], oeil: ["eye"], voir: ["eye"], recherche: ["search"], loupe: ["search", "zoom"], reglage: ["settings", "sliders", "gear"],
  reglages: ["settings", "sliders", "gear"], temps: ["clock", "timer", "hourglass"], heure: ["clock"], calendrier: ["calendar"], date: ["calendar"], alarme: ["alarm", "bell"], cloche: ["bell"],
  message: ["message", "chat", "mail"], courrier: ["mail", "envelope"], mail: ["mail"], email: ["mail"], chat: ["cat", "message"], chien: ["dog"], animal: ["dog", "cat", "paw", "bird"],
  oiseau: ["bird"], poisson: ["fish"], cheval: ["horse"], sante: ["heart", "pill", "stethoscope", "health"], medicament: ["pill"], hopital: ["hospital", "cross"], docteur: ["stethoscope"],
  lit: ["bed"], sommeil: ["bed", "moon"], bain: ["bath"], douche: ["shower"], lumiere: ["lightbulb", "lamp", "sun"], lampe: ["lamp"], meuble: ["sofa", "armchair", "lamp"], canape: ["sofa"],
  vacances: ["palmtree", "plane", "sun", "umbrella"], camping: ["tent"], tente: ["tent"], drapeau: ["flag"], pays: ["flag", "globe"], ville: ["building", "city"], batiment: ["building"],
  eglise: ["church"], histoire: ["landmark", "scroll", "book"], science: ["flask", "atom", "microscope"], espace: ["rocket", "planet", "star"], fusee: ["rocket"], robot: ["bot", "robot"],
  telechargement: ["download"], partage: ["share"], poubelle: ["trash"], supprimer: ["trash"], ajouter: ["plus"], valider: ["check"], attention: ["alert", "warning"], info: ["info"],
}

/** The words to look for in an English icon name for one French query word. */
export function iconWordsFor(word: string): string[] {
  return [word, ...(FR[word] ?? [])]
}
