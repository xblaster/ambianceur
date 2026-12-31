import type { Game } from "@ambianceur/shared";

/** L'essentiel de chaque jeu, en trois phrases que l'hôte peut lire à voix haute. */
const BRIEFS: Record<Game, readonly [string, string, string]> = {
  questions: [
    "Une question s'affiche, chacun répond en secret sur son téléphone.",
    "Seul le résultat du groupe est révélé, jamais qui a répondu quoi.",
    "Après 3 questions, on vote pour un thème. L'hôte tranche.",
  ],
  blind: [
    "Un extrait passe sur le téléphone de l'hôte : branchez-le sur une enceinte.",
    "À choix : touchez le bon titre, le plus vite possible.",
    "Au buzzer : le premier répond à voix haute, l'hôte dit si c'est juste.",
  ],
  undercover: [
    "Tout le monde a le même mot secret, sauf les intrus.",
    "Chacun à son tour donne un indice sur son mot, sans le dire.",
    "Puis on vote pour éliminer un suspect, jusqu'à trouver les intrus.",
  ],
  wave: [
    "Le guide voit une cible cachée entre deux extrêmes, comme « Froid » et « Chaud ».",
    "Il donne un indice qui tombe pile à cet endroit : « un café oublié » pour tiède.",
    "Les autres placent leur curseur. Plus c'est près, plus ça rapporte.",
  ],
  bluff: [
    "Une question insolite s'affiche. Chacun invente une fausse réponse crédible.",
    "Toutes les réponses s'affichent, avec la vraie cachée dedans.",
    "2 points si vous trouvez la vraie, 1 point par personne piégée par la vôtre.",
  ],
};

export function HostBrief({ game }: { game: Game }) {
  return (
    <section className="host-brief" aria-label="Règles à lire au groupe">
      <h3>À lire au groupe</h3>
      <ol className="help-list">
        {BRIEFS[game].map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
    </section>
  );
}
