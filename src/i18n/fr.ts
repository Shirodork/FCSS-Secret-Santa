import { Translations } from './config';

export const fr: Translations = {
  language: {
    flag: "🇫🇷",
    name: "Français",
  },
  errors: {
    needMoreParticipants: "Il faut au moins 2 participants !",
    invalidPairs: "Impossible de générer des paires valides avec les règles actuelles. Veuillez vérifier les règles et réessayer.",
    multipleMustRules: "Conflit entre plusieurs règles requérant une association",
    conflictingRules: "Conflit entre une règle requérant une association et une règle excluant cette même association",
    emptyName: "Nom vide",
    duplicateName: "Nom en double : {{name}}",
    invalidRuleFormat: "Format de règle invalide : {{rule}}",
    unknownParticipant: "Participant inconnu dans la règle : {{name}}",
    noValidReceivers: "Aucun receveur valide restant pour ce participant",
    line: "Ligne {{number}}"
  },
  home: {
    vanity: "Adapté par Maple pour FCSS",
    sponsor: "Soutenir le développement sur Ko-fi",
    title: "Planificateur de Secret Santa",
    explanation: [
      "Bienvenue ! Cet outil est fait pour vous aider à organiser vos échanges de cadeaux. Listez simplement vos participants et nous vous constituerons aléatoirement des paires selon les règles que vous aurez définies.",
      "Vous recevrez un lien unique pour chaque participant, que vous devrez lui partager (par email, Slack, etc). [<exampleLink>Exemple de lien</exampleLink>]",
      "Pas de comptes, pas d'emails, pas de tracas, et le tout hébergé sur de simples <githubLink>GitHub Pages</githubLink> !",
    ].map(line => `<p>${line}</p>`).join(''),
    exampleLink: "Exemple de lien",
  },
  year: {
    label: "Année de l’événement",
    description: "Les participants, règles, associations et instructions de {{year}} sont enregistrés séparément dans ce navigateur.",
    legacyTitle: "Données enregistrées sans année",
    legacyDescription: "Les données précédentes n’ont pas d’année : {{participants}} participants et {{assignments}} associations. Vérifiez-les et sélectionnez leur année avant de les importer.",
    legacyInvalid: "Les données précédentes n’ont pas pu être lues. Les données d’origine du navigateur ont été conservées.",
    review: "Vérifier les données enregistrées",
    hideReview: "Masquer les données enregistrées",
    savedAssignments: "Associations enregistrées",
    import: "Importer les données vérifiées dans {{year}}",
    imported: "Copie effectuée dans {{year}}. Les données d’origine sont conservées.",
    existingData: "Cette année contient déjà des données. Sélectionnez une année vide pour importer les données précédentes.",
    importFailed: "L’importation n’a pas abouti. Les données enregistrées ont été conservées.",
  },
  pairing: {
    title: "Votre Partenaire de Secret Santa",
    assignment: "Bienvenue, <name/> ! Vous avez été sélectionné(e) pour offrir un cadeau à :",
    loading: "Chargement...",
    error: "Échec du décryptage du message. Le lien pourrait être invalide.",
    startYourOwn: "Créez Votre Secret Santa !"
  },
  participants: {
    title: "Participants",
    generationWarning: "Important: Toute modification de la liste des participants ou de leurs paramètres nécessitera la création de nouvelles associations. Les liens existants ne seront pas modifiés.",
    addPerson: "Ajouter une Personne",
    generatePairs: "Générer les Associations",
    enterName: "Entrez le nom du participant",
    editRules: "Modifier les règles",
    removeParticipant: "Supprimer le participant",
    rulesCount_one: "{{count}} règle définie",
    rulesCount_other: "{{count}} règles définies",
    switchToFormView: "Passer à la vue formulaire",
    switchToTextView: "Passer à la vue texte",
  },
  rules: {
    title: "Règles pour {{name}}",
    mustBePairedWith: "Doit être associé avec",
    mustNotBePairedWith: "Ne doit pas être associé avec",
    selectParticipant: "Sélectionnez un autre participant",
    removeRule: "Supprimer la règle",
    addMustRule: "Forcer une association",
    addMustNotRule: "Exclure une association",
    cancel: "Annuler",
    saveRules: "Enregistrer les Règles",
    hintLabel: 'Suggestions pour le cadeau',
    hintPlaceholder: 'Entrez une indication sur le type de cadeau adapté à ce participant (optionnel)',
  },
  links: {
    title: "Liens à Partager",
    warningParticipantsChanged: "Attention: Les participants ou leurs règles ont été modifiés depuis la dernière génération de ces liens.",
    resetAssignments: "Régénérer les Associations",
    shareInstructions: "Partagez chaque lien uniquement avec le donneur correspondant",
    exportCSV: "Exporter en CSV",
    copySecretLink: "Copier le Lien Secret",
    linkCopied: "Lien copié !",
    for: "pour",
  },
  settings: {
    title: "Paramètres",
    instructions: "Instructions Supplémentaires",
    instructionsPlaceholder: "Par exemple le budget, la date, le lieu...",
    instructionsHelp: "Elles seront affichées à tous les participants sur leur page d'attribution. Restez concis: cette fonction allonge la taille des liens."
  }
};
