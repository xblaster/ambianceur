import type { Game } from "@ambianceur/shared";

export function HelpButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="btn btn-ghost btn-small" onClick={onClick}>
      Comment ça marche ?
    </button>
  );
}

/** Règles du jeu en cours ; depuis l'accueil (game absent), tous les jeux. */
export function Help({ onClose, game }: { onClose: () => void; game?: Game }) {
  const shows = (g: Game) => !game || game === g;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Comment ça marche" onClick={(e) => e.stopPropagation()}>
        <h2>Comment ça marche ?</h2>
        <ol className="help-list">
          <li>Créez une partie et faites scanner le QR code (ou partagez le lien, ou donnez le code à 4 lettres).</li>
          <li>L'hôte choisit le jeu. Entre deux parties, il peut en changer : personne n'a besoin de ressaisir le code.</li>
        </ol>
        {shows("questions") && <QuestionsHelp />}
        {shows("blind") && (
          <>
            <h3>Blind test</h3>
            <ul className="help-list">
              <li>La musique sort du téléphone de l'hôte : branchez-le sur une enceinte. À distance, chacun peut activer le son chez lui.</li>
              <li>À choix : quatre propositions, une seule réponse, plus de points pour les plus rapides.</li>
              <li>Au buzzer : le premier qui buzze répond à voix haute. L'hôte arbitre et ne joue pas.</li>
            </ul>
          </>
        )}
        {shows("undercover") && (
          <>
            <h3>Undercover</h3>
            <ul className="help-list">
              <li>Les civils ont tous le même mot. L'Undercover a un mot proche, sans savoir qu'il est l'intrus.</li>
              <li>Mister White (dès 5 joueurs) n'a pas de mot : il écoute et il bluffe.</li>
              <li>Chacun à son tour donne un indice, sans dire son mot. Puis tout le monde vote pour éliminer un suspect.</li>
              <li>Les civils gagnent quand tous les intrus sont éliminés, les intrus quand il ne reste qu'un civil.</li>
              <li>Mister White éliminé peut encore gagner s'il devine le mot des civils.</li>
            </ul>
          </>
        )}
        {shows("wave") && (
          <>
            <h3>Longueur d'onde</h3>
            <ul className="help-list">
              <li>Une échelle va d'un extrême à l'autre, par exemple de « Froid » à « Chaud ». Le guide seul voit la cible.</li>
              <li>Il donne un indice qui se situe pile à cet endroit. « Un café oublié » pour tiède, par exemple.</li>
              <li>Les autres placent leur curseur : 4, 3 ou 2 points selon la distance. Le guide gagne la moyenne du groupe.</li>
              <li>Chacun guide à son tour.</li>
            </ul>
          </>
        )}
        {shows("bluff") && (
          <>
            <h3>Bluff</h3>
            <ul className="help-list">
              <li>Une question insolite mais vraie. Personne n'est censé connaître la réponse : inventez-en une crédible.</li>
              <li>La vraie réponse se cache parmi les mensonges. La trouver rapporte 2 points.</li>
              <li>Chaque personne piégée par votre mensonge vous rapporte 1 point.</li>
              <li>Vous êtes tombé sur la vraie réponse ? Le jeu vous demande d'en inventer une autre.</li>
            </ul>
          </>
        )}
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Compris !
        </button>
      </section>
    </div>
  );
}

function QuestionsHelp() {
  return (
    <>
      <h3>Ambianceur</h3>
      <ul className="help-list">
        <li>Une question s'affiche. Chacun répond en secret sur son téléphone, puis le résultat tombe pour tous.</li>
        <li>20 packs et près de 800 questions. Après 3 manches d'échauffement, le groupe vote pour un thème et l'hôte tranche, toutes les 10 questions.</li>
      </ul>
      <h3>Et l'anonymat ?</h3>
      <ul className="help-list">
        <li>Personne ne voit ta réponse, pas même l'hôte. Seuls les totaux sont affichés.</li>
        <li>Les questions proposées par les joueurs s'affichent sans le nom de leur auteur.</li>
        <li>Il faut au moins 3 réponses pour qu'un résultat s'affiche.</li>
        <li>
          Attention : si tout le monde répond pareil (« 7 sur 7 » ou « 0 sur 7 »), alors forcément, on sait ce que
          chacun a répondu !
        </li>
        <li>Rien n'est conservé : la partie disparaît quand tout le monde est parti.</li>
      </ul>
    </>
  );
}
