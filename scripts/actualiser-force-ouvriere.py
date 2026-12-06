#!/usr/bin/env python3
"""Relève les trois articles les plus récents de Force Ouvrière dans web/force-ouvriere.json.

Usage, depuis la racine du dépôt :

    python3 scripts/actualiser-force-ouvriere.py

Le titre, le lien et la date viennent du flux RSS du site. La photo est lue sur la page de l'article
(balise og:image). L'application lit le fichier produit : le navigateur ne peut pas lire le flux lui-même,
le site n'acceptant pas les appels venus d'une autre adresse. Le workflow de publication le relance toutes les six heures. À la main,
relancer le script, puis publier le dossier web/. Python 3 suffit, sans bibliothèque à installer.

Le flux ne donne pas toujours les articles dans l'ordre de leur date : les articles sont donc triés par date,
et ce sont les trois plus récents qui sont gardés. Si le flux ne se lit pas, le fichier existant n'est pas modifié.
"""

import datetime
import html
import json
import pathlib
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

FLUX = 'https://www.force-ouvriere.fr/spip.php?page=backend'
ACCUEIL = 'https://www.force-ouvriere.fr/'
NOMBRE = 3
SORTIE = pathlib.Path(__file__).resolve().parent.parent / 'web' / 'force-ouvriere.json'
DC = '{http://purl.org/dc/elements/1.1/}'
# Un navigateur ordinaire : le site ne reçoit ni nom de projet, ni coordonnée.
ENTETES = {'User-Agent': 'Mozilla/5.0'}
ATTRIBUT = re.compile(r'([\w:-]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\')')


def lire(adresse):
    with urllib.request.urlopen(urllib.request.Request(adresse, headers=ENTETES), timeout=30) as rep:
        return rep.read()


def instant(texte):
    # « 2026-12-06T06:00:00Z » devient une date comparable, avec son fuseau.
    return datetime.datetime.fromisoformat(texte.strip().replace('Z', '+00:00'))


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
    if len(articles) < NOMBRE:
        sys.exit(f'Force Ouvrière : {len(articles)} article(s) lisible(s) dans le flux, {NOMBRE} attendus. Fichier non modifié.')

    retenus = []
    for article in articles[:NOMBRE]:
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
