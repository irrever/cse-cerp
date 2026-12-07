#!/usr/bin/env python3
"""Relève trois articles de Force Ouvrière dans web/force-ouvriere.json : le plus récent, et deux autres qui tournent.

Usage, depuis la racine du dépôt :

    python3 scripts/actualiser-force-ouvriere.py

Le titre, le lien et la date viennent du flux RSS du site. La photo est lue sur la page de l'article
(balise og:image). L'application lit le fichier produit : le navigateur ne peut pas lire le flux lui-même,
le site n'acceptant pas les appels venus d'une autre adresse. Le workflow de publication le relance toutes les deux heures. À la main,
relancer le script, puis publier le dossier web/. Python 3 suffit, sans bibliothèque à installer.

Le flux ne donne pas toujours les articles dans l'ordre de leur date : ils sont donc triés. Parmi les dix plus
récents publiés depuis trente jours, le plus récent reste en tête, et les deux autres changent à chaque mise à jour.
Si le flux ne se lit pas, le fichier existant n'est pas modifié.
"""

import datetime
import html
import json
import os
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

FLUX = 'https://www.force-ouvriere.fr/spip.php?page=backend'
ACCUEIL = 'https://www.force-ouvriere.fr/'
NOMBRE = 3
POOL = 10  # articles du flux pris en compte, les plus récents d'abord
FENETRE = datetime.timedelta(days=30)  # au-delà, un article n'est plus proposé
SORTIE = pathlib.Path(__file__).resolve().parent.parent / 'web' / 'force-ouvriere.json'
DC = '{http://purl.org/dc/elements/1.1/}'
# Un navigateur ordinaire : le site ne reçoit ni nom de projet, ni coordonnée.
ENTETES = {'User-Agent': 'Mozilla/5.0'}
ATTRIBUT = re.compile(r'([\w:-]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\')')


def lire(adresse):
    with urllib.request.urlopen(urllib.request.Request(adresse, headers=ENTETES), timeout=30) as rep:
        return rep.read()


def instant(texte):
    # « 2026-12-06T06:00:00Z » devient une date comparable, avec son fuseau (UTC à défaut).
    d = datetime.datetime.fromisoformat(texte.strip().replace('Z', '+00:00'))
    return d if d.tzinfo else d.replace(tzinfo=datetime.timezone.utc)


def image_de_l_article(adresse):
    # La photo de l'article : la balise <meta property="og:image" content="…">, en https seulement.
    page = lire(adresse).decode('utf-8', errors='replace')
    for balise in re.findall(r'<meta\b[^>]*>', page, flags=re.IGNORECASE):
        attributs = {nom.lower(): (double or simple) for nom, double, simple in ATTRIBUT.findall(balise)}
        if attributs.get('property', '').lower() == 'og:image' and attributs.get('content'):
            image = urllib.parse.urljoin(adresse, html.unescape(attributs['content']).strip())
            if image.startswith('https://'):
                return image
    return ''


def choisir(recents, rotation):
    # Le plus récent reste en tête : un nouvel article passe donc toujours d'abord.
    # Les deux autres tournent : à chaque mise à jour, deux articles différents de la précédente.
    tete, reste = recents[0], recents[1:]
    depart = (2 * rotation) % len(reste)
    return [tete] + [reste[(depart + i) % len(reste)] for i in range(NOMBRE - 1)]


def main():
    flux = ET.fromstring(lire(FLUX))
    articles = []
    for item in flux.iter('item'):
        titre = html.unescape((item.findtext('title') or '').strip())
        lien = (item.findtext('link') or '').strip()
        date = (item.findtext(DC + 'date') or '').strip()
        if titre and lien.startswith('https://') and date:
            articles.append({'titre': titre, 'lien': lien, 'instant': instant(date)})
    articles.sort(key=lambda a: a['instant'], reverse=True)
    maintenant = datetime.datetime.now(datetime.timezone.utc)
    recents = [a for a in articles if maintenant - a['instant'] <= FENETRE][:POOL]
    if len(recents) < NOMBRE:
        sys.exit(f'Force Ouvrière : {len(recents)} article(s) récent(s) lisible(s) dans le flux, {NOMBRE} attendus. Fichier non modifié.')

    # Le numéro du run change à chaque passage : la rotation avance à chaque mise à jour.
    rotation = int(os.environ.get('GITHUB_RUN_NUMBER') or time.time() // 3600)
    retenus = []
    for article in choisir(recents, rotation):
        try:
            image = image_de_l_article(article['lien'])
        except OSError as erreur:
            print(f"Photo non lue pour « {article['titre']} » : {erreur}", file=sys.stderr)
            image = ''
        retenus.append({
            'titre': article['titre'],
            'lien': article['lien'],
            'date': article['instant'].date().isoformat(),
            'image': image,
        })

    donnees = {
        'releve': datetime.date.today().isoformat(),
        'source': ACCUEIL,
        'articles': retenus,
    }
    SORTIE.write_text(json.dumps(donnees, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    for a in retenus:
        print(f"{a['date']}  {a['titre']}")
        print(f"            photo : {'oui' if a['image'] else 'absente'}")
    print(f'Écrit : {SORTIE}')


if __name__ == '__main__':
    try:
        main()
    except OSError as erreur:
        sys.exit(f'Relevé impossible ({erreur}). Fichier non modifié.')
    except ET.ParseError as erreur:
        sys.exit(f'Flux illisible ({erreur}). Fichier non modifié.')
