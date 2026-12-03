/**
 * The legal pages of the hosted Muninn (muninn.asgard-ht.eu): legal notice,
 * terms of use (CGU), terms of sale (CGV) and privacy policy, in French. One
 * source for the website (/legal/<slug>) and the phone app, which opens
 * those pages.
 *
 * A self-hosted server is run by whoever installs it: these texts describe
 * the hosted service only, and say so. That is why accepting them is asked
 * only where MUNINN_HOSTED is set (`legalConsentRequired`): at sign-up, and
 * again at the next sign-in whenever TERMS_VERSION changes.
 *
 * Changing the CGU, the CGV or the privacy policy: give the page a new
 * `version` (and `updated`), and say what changed in TERMS_CHANGES. Every
 * account is then asked to accept again before going on.
 *
 * Hosting facts checked on 2026-11-08: IONOS server, Muninn's
 * database backed up hourly to Asgard's MinIO (48 kept) and nightly to
 * Cloudflare R2, Western Europe (14 kept). Update them if that changes.
 */

export interface LegalSection {
  title: string
  body: string[]
}

export interface LegalPage {
  slug: "mentions" | "cgu" | "cgv" | "confidentialite"
  title: string
  updated: string
  /** For the texts an account accepts: the date of this version, YYYY-MM-DD. */
  version?: string
  sections: LegalSection[]
}

import { FREE_PLUMES, GRACE_DAYS } from "./plan"

const PUBLISHER = {
  name: "Helptech Informatique",
  person: "Antoine Kuhn",
  form: "Entreprise individuelle",
  siret: "920 976 354 00018",
  address: "83 Grand Rue, 34160 Saussines, France",
  email: "support@helptech-info.fr",
}

/** Where anyone, with or without an account, reports illegal content (single point of contact). */
export const CONTACT_EMAIL = PUBLISHER.email

const SELF_HOSTED =
  "Ces conditions valent pour le service Muninn hébergé à l'adresse muninn.asgard-ht.eu. Un serveur Muninn installé par quelqu'un d'autre (auto-hébergement) relève de la personne qui l'exploite."

export const LEGAL_PAGES: LegalPage[] = [
  {
    slug: "mentions",
    title: "Mentions légales",
    updated: "3 décembre 2026",
    sections: [
      {
        title: "Éditeur",
        body: [
          `${PUBLISHER.name}, ${PUBLISHER.person}, ${PUBLISHER.form}.`,
          `SIRET ${PUBLISHER.siret}. ${PUBLISHER.address}.`,
          `Contact : ${PUBLISHER.email}.`,
          `Directeur de la publication : ${PUBLISHER.person}.`,
        ],
      },
      {
        title: "Hébergement",
        body: [
          "Le service est exploité par Asgard Hosting, l'infrastructure d'hébergement de Helptech Informatique (même éditeur, même adresse).",
          "Serveur : IONOS SARL, 7 place de la Gare, BP 70109, 57201 Sarreguemines Cedex, France, téléphone 09 70 80 89 11 (société du groupe IONOS SE, Montabaur, Allemagne).",
        ],
      },
      {
        title: "Signaler un contenu illicite",
        body: [
          "Avec un compte : le bouton « Signaler » d'une plume reçue, d'un profil ou d'une liste.",
          `Sans compte, ou pour les autorités : ${PUBLISHER.email}, point de contact unique du service. Indique l'adresse précise du contenu, ce qui le rend illicite selon toi et, si tu le souhaites, tes coordonnées. Les échanges peuvent se faire en français ou en anglais.`,
        ],
      },
      {
        title: "Code source",
        body: [
          "Le code source de Muninn est publié sur github.com/hfragm/Muninn sous licence PolyForm Shield 1.0.0 : chacun peut l'utiliser, l'auto-héberger et le modifier, sauf pour proposer un produit concurrent (vendre Muninn ou son hébergement).",
          "Icônes : OpenMoji (licence CC BY-SA 4.0), Lucide (licence ISC) et Iconoir (licence MIT).",
        ],
      },
      { title: "Portée", body: [SELF_HOSTED] },
    ],
  },
  {
    slug: "cgu",
    title: "Conditions d'utilisation",
    updated: "3 décembre 2026",
    version: "2026-12-03",
    sections: [
      {
        title: "Objet",
        body: [
          "Muninn permet d'enregistrer des « plumes » (liens, articles, images, vidéos et notes), de les ranger en collections, tags et listes, et de les partager avec des amis. Les présentes conditions d'utilisation (CGU) encadrent l'utilisation du service par toute personne qui crée un compte.",
          "L'abonnement payant Muninn Cloud relève en plus des conditions générales de vente (CGV), sur une page à part.",
          SELF_HOSTED,
        ],
      },
      {
        title: "Compte",
        body: [
          "Le service est réservé aux personnes majeures. En créant un compte, tu déclares avoir 18 ans ou plus et fournir une adresse e-mail qui t'appartient.",
          "Ton compte est personnel. Tu es responsable de la confidentialité de ton mot de passe et de ce qui est fait depuis ton compte.",
          "Le nom d'utilisateur est visible des autres personnes : il ne doit pas usurper l'identité de quelqu'un ni être injurieux.",
        ],
      },
      {
        title: "Contenus",
        body: [
          "Tu restes propriétaire de ce que tu enregistres, et responsable de ce contenu. Tu t'engages à n'enregistrer que des contenus que tu as le droit de conserver et, pour ceux que tu partages, le droit de diffuser.",
          "Des contenus pour adultes, licites et concernant des personnes majeures consentantes, peuvent être enregistrés. Ils sont masqués tant que la majorité n'a pas été confirmée, puis selon ton réglage. Ceux que tu partages ou rends visibles doivent être marqués sensibles (tag ou collection « sensible »).",
          "Par défaut, tout est privé. Ce que tu rends visible (profil, listes) ou partages avec un ami l'est sous ta responsabilité, dans la limite que tu as choisie.",
        ],
      },
      {
        title: "Règles de contenu",
        body: [
          "Sont interdits, dans ce que tu partages ou rends visible comme dans ton profil : les contenus illicites, notamment pédopornographiques ou exploitant des mineurs, faisant l'apologie de crimes ou du terrorisme, incitant à la haine, à la discrimination ou à la violence ; le harcèlement, les menaces et les injures ; la diffusion d'informations ou d'images privées d'une personne sans son accord ; les contenus qui portent atteinte au droit d'auteur ou aux marques d'autrui ; le spam, les arnaques et l'hameçonnage ; les contenus sexuels partagés sans être marqués sensibles ; l'usurpation d'identité.",
          "Ce que tu gardes pour toi seul n'est ni lu ni contrôlé par l'éditeur. La modération porte sur ce qui est partagé ou rendu visible, et sur ce qui lui est signalé.",
        ],
      },
      {
        title: "Signaler et bloquer",
        body: [
          "Tu peux signaler une plume qu'un ami t'a partagée, un profil ou une liste qui te sont visibles, avec le bouton « Signaler » : choisis un motif et, si tu veux, précise. Ton signalement est examiné par une personne ; tu es prévenu de la suite qui lui est donnée, sans détail sur l'autre compte. Les signalements abusifs ou répétés sans fondement peuvent eux-mêmes entraîner une mesure.",
          `Sans compte, un contenu manifestement illicite peut être signalé à ${PUBLISHER.email}, point de contact unique du service, en indiquant l'adresse précise du contenu et ce qui le rend illicite.`,
          "Tu peux aussi bloquer un compte : il ne peut plus te demander en ami, te partager de plume ni t'envoyer de notification, et vous ne voyez plus le profil ni les listes l'un de l'autre. Une amitié éventuelle prend fin. Le compte bloqué n'en est pas informé.",
        ],
      },
      {
        title: "Décisions de modération",
        body: [
          "Après examen d'un signalement, ou de sa propre initiative en cas de contenu manifestement illicite, l'éditeur peut, selon la gravité et les antécédents : masquer un contenu (une plume partagée, une liste, ou la photo, le nom affiché et la bio d'un profil), qui n'est alors plus visible que de toi ; t'adresser un avertissement ; suspendre ton compte pour une durée déterminée ; ou le bannir définitivement en cas de manquement grave ou répété. Il peut aussi classer un signalement sans suite.",
          "Chaque décision qui te concerne t'est notifiée avec ses motifs : ce qui est reproché, la règle en cause, la mesure prise et sa durée éventuelle. Elle est prise par une personne, et consignée.",
          "Pendant une suspension, tu ne peux plus te connecter (site, application, extension) et ton profil, tes listes et tes partages ne sont plus visibles des autres ; tout redevient accessible à la date de fin indiquée. Un bannissement a les mêmes effets, sans date de fin ; un abonnement Muninn Cloud en cours est alors résilié dans les conditions prévues par les CGV. Tu peux demander une copie de tes données à l'adresse de contact.",
          "En cas de contenu illicite, l'éditeur peut aussi le retirer et en informer les autorités compétentes lorsque la loi l'exige.",
        ],
      },
      {
        title: "Contester une décision",
        body: [
          "Tu peux contester une décision qui te concerne, une fois, avec le bouton « Contester » de la décision (ou depuis l'écran de connexion si ton compte est suspendu ou banni), dans un délai de six mois. Ta contestation est réexaminée par une personne, et tu es prévenu de la réponse : décision maintenue, modifiée ou annulée.",
          "Tu peux également recourir à un organisme de règlement extrajudiciaire des litiges certifié, ou saisir les juridictions compétentes.",
        ],
      },
      {
        title: "Service",
        body: [
          "Le service propose une formule gratuite et un abonnement payant, Muninn Cloud, décrits dans les conditions générales de vente. Pendant la phase de test (bêta), tout est gratuit et sans limite, et rien n'est facturé.",
          "L'éditeur fait de son mieux pour que le service soit disponible et que tes données soient sauvegardées, sans pouvoir garantir une disponibilité continue. Pense à télécharger régulièrement tes données (Réglages, Compte).",
        ],
      },
      {
        title: "Fin du compte",
        body: [
          "Tu peux supprimer ton compte à tout moment depuis les réglages. La suppression efface tes plumes, collections, tags, listes, lentilles et images. Elle est définitive : télécharge tes données avant si tu veux les garder.",
          "Supprimer ton compte ne résilie pas automatiquement un abonnement en cours : résilie-le d'abord depuis Réglages, Abonnement (voir les CGV).",
        ],
      },
      {
        title: "Responsabilité",
        body: [
          "L'éditeur n'est pas responsable des contenus enregistrés ou partagés par les personnes inscrites, ni des sites vers lesquels pointent les plumes. Sa responsabilité ne peut être engagée qu'en cas de faute prouvée, dans les limites prévues par la loi.",
        ],
      },
      {
        title: "Modifications et droit applicable",
        body: [
          "Ces conditions peuvent évoluer ; la date de mise à jour figure en tête de page. Toute nouvelle version te sera présentée à ta prochaine connexion, et devra être acceptée pour continuer à utiliser le service ; tu pourras sinon télécharger tes données et supprimer ton compte.",
          "Elles sont soumises au droit français. En cas de litige, une solution amiable est recherchée en premier lieu ; à défaut, les tribunaux compétents sont ceux prévus par la loi.",
          `Contact : ${PUBLISHER.email}.`,
        ],
      },
    ],
  },
  {
    slug: "cgv",
    title: "Conditions de vente",
    updated: "3 décembre 2026",
    version: "2026-12-03",
    sections: [
      {
        title: "Objet et vendeur",
        body: [
          "Les présentes conditions générales de vente (CGV) encadrent l'abonnement payant Muninn Cloud au service Muninn hébergé. Elles complètent les conditions d'utilisation (CGU), qui s'appliquent à tout compte.",
          `Vendeur : ${PUBLISHER.name}, ${PUBLISHER.person}, ${PUBLISHER.form}, SIRET ${PUBLISHER.siret}, ${PUBLISHER.address}. Contact : ${PUBLISHER.email}.`,
          SELF_HOSTED,
        ],
      },
      {
        title: "Formule gratuite",
        body: [
          `Sans abonnement, un compte peut contenir jusqu'à ${FREE_PLUMES} plumes. Au-delà, le compte passe en lecture seule pour les ajouts : tes plumes restent consultables, modifiables, exportables et supprimables, mais tu ne peux plus en créer de nouvelles tant que tu n'es pas abonné ou que tu n'es pas repassé sous la limite. Rien n'est jamais supprimé du fait de la limite.`,
          `Les comptes créés pendant la bêta conservent un usage sans limite pendant ${GRACE_DAYS} jours après la fin de la bêta ; ils en sont prévenus sur le site et par une notification.`,
          "Pendant la phase de test (bêta), tout est gratuit et sans limite, et rien n'est facturé.",
        ],
      },
      {
        title: "Abonnement Muninn Cloud et prix",
        body: [
          "Prix : 2,99 € par mois ou 29,99 € par an, toutes taxes comprises (TTC). Le prix en vigueur est affiché sur le site (Réglages, Abonnement) avant toute souscription. L'abonnement lève la limite de plumes de la formule gratuite. Il se souscrit uniquement sur le site, jamais dans l'application.",
        ],
      },
      {
        title: "Paiement",
        body: [
          "Par carte bancaire, à la souscription puis à chaque échéance (mensuelle ou annuelle), par l'intermédiaire de Stripe, prestataire de paiement. Les données de ta carte sont traitées par Stripe et ne sont jamais transmises à l'éditeur ni conservées par lui. Une facture est disponible pour chaque paiement.",
          "Défaut de paiement : si une échéance n'est pas payée, de nouvelles tentatives sont faites pendant quelques jours et tu en es prévenu ; sans paiement, l'abonnement prend fin et le compte repasse à la formule gratuite, sans perte de données.",
        ],
      },
      {
        title: "Durée, renouvellement et résiliation",
        body: [
          "L'abonnement est sans engagement et se renouvelle automatiquement à chaque échéance pour la même durée, jusqu'à sa résiliation.",
          "Tu peux résilier à tout moment depuis Réglages, Abonnement, « Gérer mon abonnement ». La résiliation prend effet à la fin de la période déjà payée : tu gardes l'abonnement jusque-là, puis ton compte repasse à la formule gratuite, sans perte de données. Le passage du mensuel à l'annuel (ou l'inverse) se fait au même endroit.",
          "Remboursement : une période commencée est due et n'est pas remboursée au prorata, sauf obligation légale contraire.",
          "Supprimer ton compte ne résilie pas automatiquement l'abonnement : résilie-le d'abord.",
        ],
      },
      {
        title: "Droit de rétractation",
        body: [
          "En tant que consommateur, tu disposes en principe d'un délai de 14 jours à compter de la souscription pour te rétracter. En souscrivant, tu demandes expressément que le service commence immédiatement. Si tu exerces ton droit de rétractation dans ce délai, en écrivant à " +
            PUBLISHER.email +
            ", tu restes redevable du montant correspondant au service fourni jusqu'à ta demande, proportionnellement au prix total. Le reste t'est remboursé dans les 14 jours.",
        ],
      },
      {
        title: "Évolution du prix",
        body: [
          "Toute modification de prix te sera annoncée au moins 30 jours avant de s'appliquer à ton abonnement, et tu pourras résilier avant qu'elle prenne effet.",
        ],
      },
      {
        title: "Suspension ou bannissement du compte",
        body: [
          "Une suspension décidée en application des CGU n'interrompt pas l'abonnement, qui reste dû et redevient utilisable à la fin de la suspension ; tu peux le résilier à tout moment.",
          "Un bannissement résilie l'abonnement immédiatement : aucune nouvelle échéance n'est prélevée. La période en cours n'est pas remboursée, sauf obligation légale contraire ou décision annulée après contestation.",
        ],
      },
      {
        title: "Médiation et litiges",
        body: [
          "En cas de réclamation, écris d'abord à " + PUBLISHER.email + ". En cas de litige non résolu avec l'éditeur, tu peux recourir gratuitement à un médiateur de la consommation ; ses coordonnées te sont communiquées sur simple demande à la même adresse.",
          "Les présentes conditions sont soumises au droit français. À défaut d'accord amiable, les tribunaux compétents sont ceux prévus par la loi.",
        ],
      },
    ],
  },
  {
    slug: "confidentialite",
    title: "Confidentialité",
    updated: "3 décembre 2026",
    version: "2026-12-03",
    sections: [
      {
        title: "Responsable du traitement",
        body: [`${PUBLISHER.name}, ${PUBLISHER.person}, ${PUBLISHER.address}. Contact : ${PUBLISHER.email}.`, SELF_HOSTED],
      },
      {
        title: "Données traitées",
        body: [
          "Compte : adresse e-mail, nom d'utilisateur, mot de passe (stocké uniquement sous forme d'empreinte, jamais en clair), dates d'inscription et de confirmation de majorité, version et date des conditions acceptées.",
          "Profil, si tu le remplis : nom affiché, bio, photo, visibilité choisie.",
          "Contenus : tes plumes (adresses, titres, images, vidéos, notes), collections, tags, listes, lentilles, programmes du mur, et réglages.",
          "Lieu d'une photo : seulement si tu actives l'option « Lieu des photos » dans l'app. Les métadonnées de localisation des images envoyées sont sinon retirées.",
          "Relations : demandes d'amis, amitiés, listes et plumes partagées, comptes bloqués.",
          "Modération : les signalements que tu fais (cible, motif, précision), ceux qui visent tes contenus, les décisions de modération qui te concernent (motifs, dates) et tes contestations.",
          "Abonnement, si tu en souscris un : l'identifiant de client et d'abonnement Stripe, la formule, son statut et ses dates. Les données de paiement (carte, adresse de facturation) sont collectées et conservées par Stripe, jamais par l'éditeur.",
        ],
      },
      {
        title: "Pourquoi et sur quelle base",
        body: [
          "Ces données servent uniquement à faire fonctionner le service que tu utilises : te connecter, conserver et afficher tes contenus, et les partager quand tu le décides. La base légale est l'exécution des conditions d'utilisation que tu as acceptées.",
          "Les signalements, blocages et décisions de modération servent à protéger les personnes et à respecter les obligations légales de l'éditeur en matière de contenus illicites (base légale : obligation légale et intérêt légitime).",
          "Aucune publicité, aucune revente, aucun profilage, aucun traceur publicitaire. Aucun e-mail ne t'est envoyé à ce jour.",
          "Un seul cookie est déposé sur le site : celui de ta session de connexion, strictement nécessaire. L'app conserve sa clé de connexion dans le stockage sécurisé du téléphone.",
        ],
      },
      {
        title: "Qui y a accès",
        body: [
          "Toi, et les personnes avec qui tu partages : tes amis pour ce que tu leur ouvres, et toute personne connectée pour ce que tu rends public. Personne d'autre, hors l'éditeur pour l'administration technique du service, la modération et les obligations légales.",
          "Un signalement est vu des seuls modérateurs (administrateurs du service). La personne signalée n'apprend pas qui l'a signalée ; le signaleur apprend la suite donnée, sans détail sur l'autre compte. Une alerte sans contenu ni donnée personnelle (type de contenu, motif, lien vers la page de modération) peut être envoyée aux modérateurs par Discord.",
          "Paiement : Stripe Payments Europe Ltd (Irlande) traite les paiements de l'abonnement en tant que prestataire, et pour ses propres obligations (lutte contre la fraude, obligations comptables) en tant que responsable de traitement. Voir stripe.com/fr/privacy.",
          "Où sont tes données : le service tourne sur un serveur loué chez IONOS dans l'Union européenne. Les images et les sauvegardes horaires sont stockées sur l'infrastructure d'Asgard Hosting. Une sauvegarde quotidienne de la base est copiée chez Cloudflare (stockage R2, région Europe de l'Ouest) ; Cloudflare étant une société américaine, ce transfert est encadré par le cadre de protection des données UE / États-Unis et les clauses contractuelles types.",
        ],
      },
      {
        title: "Durée de conservation",
        body: [
          "Les factures et les informations liées aux paiements sont conservées le temps imposé par les obligations comptables (10 ans), y compris après la suppression du compte.",
          "Tes données sont conservées tant que ton compte existe. À sa suppression, elles sont effacées du service immédiatement, et disparaissent des sauvegardes au terme de leur rotation : 2 jours pour les sauvegardes horaires, 14 jours pour les sauvegardes quotidiennes.",
          "Les signalements que tu as faits sont effacés avec ton compte. Le journal des décisions de modération (date, mesure, motifs) est conservé après la suppression d'un compte, sans plus y être rattaché, le temps nécessaire au traitement des contestations et au respect des obligations légales.",
        ],
      },
      {
        title: "Tes droits",
        body: [
          "Accès et portabilité : Réglages, Compte, « Télécharger mes données » (un fichier JSON avec tout ton contenu).",
          "Rectification : ton profil et tes contenus se modifient à tout moment.",
          "Effacement : « Supprimer mon compte ».",
          `Pour toute autre demande (opposition, limitation, question) : ${PUBLISHER.email}. Réponse sous un mois.`,
          "Tu peux aussi adresser une réclamation à la CNIL (cnil.fr).",
        ],
      },
    ],
  },
]

export const legalPage = (slug: string) => LEGAL_PAGES.find((p) => p.slug === slug)

/** The texts an account accepts, in the order they are linked. */
export const ACCEPTED_PAGES = LEGAL_PAGES.filter((p) => p.version)

/**
 * The version of the terms as a whole: the latest version of the CGU, the
 * CGV and the privacy policy. Any of them changing asks everyone again.
 */
export const TERMS_VERSION = ACCEPTED_PAGES.map((p) => p.version!).sort().at(-1)!

/** What changed since the previous version, shown on the acceptance screen. Empty: no summary. */
export const TERMS_CHANGES: string[] = [
  "Les conditions de vente de l'abonnement Muninn Cloud ont désormais leur propre page (CGV).",
  "Les conditions d'utilisation décrivent les règles de contenu, le signalement, le blocage, les décisions de modération (masquage, avertissement, suspension, bannissement) et la façon de les contester.",
  "La politique de confidentialité précise les données liées aux signalements, aux blocages et à la modération.",
]

/**
 * Whether this server is the hosted service (MUNINN_HOSTED=1), the one these
 * texts describe. Anywhere else they neither show nor get linked: /legal/<slug>
 * says the server is run by its administrator instead.
 */
export function hostedService(): boolean {
  return /^(1|true|yes|oui|on)$/i.test(process.env.MUNINN_HOSTED?.trim() ?? "")
}

/**
 * Whether accounts must accept these texts: only on the hosted service
 * (MUNINN_HOSTED=1), whose texts they are. A self-hosted server is run by
 * someone else, under their own terms: Muninn imposes none there.
 */
export function legalConsentRequired(): boolean {
  return hostedService()
}

/** Whether an account that accepted `accepted` (or nothing) must accept the current version before going on. */
export function termsOutstanding(accepted: string | null | undefined): boolean {
  return legalConsentRequired() && accepted !== TERMS_VERSION
}
