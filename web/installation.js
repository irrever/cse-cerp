// Fenêtre d’installation : invite le personnel à installer l’application sur l’écran d’accueil du téléphone.
// Android (Chrome) : un bouton lance l’installation proposée par le navigateur.
// iPhone (Safari) : les trois étapes à suivre, le navigateur ne permettant pas de l’automatiser.
// « Plus tard » et « J’ai compris » la ferment pour cette visite ; « Ne plus afficher » ne la montre plus sur ce téléphone.
// Elle ne s’affiche pas quand l’application est déjà installée et ouverte depuis son icône.

const CLE_MASQUEE = 'cse-installation-masquee';
const ETAPES_IPHONE = [
  'Touchez le bouton Partager, en bas de Safari : le carré avec une flèche vers le haut.',
  'Choisissez « Sur l’écran d’accueil ».',
  'Touchez « Ajouter », en haut à droite.',
];

let propositionNavigateur = null; // événement « beforeinstallprompt » (Android), gardé pour le bouton
let fermeePourCetteVisite = false;

// Le navigateur signale qu’il peut installer l’application : on garde l’événement pour le bouton.
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault();
  propositionNavigateur = ev;
});
window.addEventListener('appinstalled', () => fermer());

const estInstallee = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const estIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const estTelephone = () => estIphone() || /Android/.test(navigator.userAgent);

function masquee() {
  try { return localStorage.getItem(CLE_MASQUEE) === '1'; } catch (_) { return false; }
}

function doitAfficher() {
  return estTelephone() && !estInstallee() && !masquee() && !fermeePourCetteVisite;
}

function fermer(definitivement = false) {
  if (definitivement) {
    try { localStorage.setItem(CLE_MASQUEE, '1'); } catch (_) { /* stockage indisponible : la fenêtre reviendra */ }
  }
  fermeePourCetteVisite = true;
  document.getElementById('installation')?.remove();
}

async function installer() {
  const proposition = propositionNavigateur;
  // Sans proposition du navigateur, le texte d’aide explique où trouver l’installation dans le menu.
  if (!proposition) return;
  propositionNavigateur = null;
  proposition.prompt(); // appelé pendant le clic : le navigateur l’accepte
  try { await proposition.userChoice; } catch (_) { /* réponse indisponible */ }
  fermer();
}

function contenu() {
  const iphone = estIphone();
  const corps = iphone
    ? `<ol class="installation-etapes">${ETAPES_IPHONE.map((etape, i) => `
        <li><span class="installation-numero" aria-hidden="true">${i + 1}</span><span>${etape}</span></li>`).join('')}
      </ol>
      <p class="installation-aide">Ensuite, ouvrez Espace CSE depuis son icône sur l’écran d’accueil.</p>
      <button type="button" class="btn installation-principal" data-installation="plus-tard">J’ai compris</button>`
    : `<button type="button" class="btn installation-principal" data-installation="installer">Installer l’application</button>
      <p class="installation-aide">Si le bouton ne répond pas : ouvrez le menu du navigateur (les trois points en haut à droite), puis « Installer l’application ».</p>`;
  const fin = iphone ? '.' : ', sans passer par le navigateur.';
  return `
  <div class="installation-fond"></div>
  <section class="installation-feuille" role="dialog" aria-modal="true" aria-labelledby="installation-titre" tabindex="-1">
    <div class="installation-poignee" aria-hidden="true"></div>
    <div class="installation-entete">
      <img class="installation-icone" src="icons/icon-192.png" alt="" width="56" height="56">
      <div>
        <p id="installation-titre" class="installation-titre">Installez l’application</p>
        <p class="installation-sous">Espace CSE sur l’écran d’accueil</p>
      </div>
    </div>
    <p class="installation-texte">Vous l’ouvrirez ensuite d’une seule touche, comme une application${fin}</p>
    ${corps}
    <div class="installation-liens">
      <button type="button" class="installation-lien" data-installation="plus-tard">Plus tard</button>
      <button type="button" class="installation-lien discret" data-installation="ne-plus-afficher">Ne plus afficher</button>
    </div>
  </section>`;
}

function afficher() {
  const racine = document.createElement('div');
  racine.id = 'installation';
  racine.className = 'installation';
  racine.innerHTML = contenu();
  document.body.append(racine);

  const actions = {
    installer,
    'plus-tard': () => fermer(),
    'ne-plus-afficher': () => fermer(true),
  };
  racine.querySelectorAll('[data-installation]').forEach((bouton) => {
    bouton.addEventListener('click', () => actions[bouton.dataset.installation]());
  });
  racine.querySelector('.installation-fond').addEventListener('click', () => fermer());
  racine.querySelector('.installation-feuille').focus({ preventScroll: true });
}

// Appelée au démarrage : la fenêtre apparaît un instant après l’écran, pour que celui-ci soit visible d’abord.
export function proposerInstallation() {
  window.setTimeout(() => {
    if (doitAfficher() && !document.getElementById('installation')) afficher();
  }, 800);
}
