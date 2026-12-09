-- Espace CSE, pièces jointes aux questions : la limite revient à 50 Mo (52 428 800 octets).
-- C'est la limite par fichier de l'offre gratuite de Supabase, et celle de l'application.
-- À exécuter après 0014_pieces_jointes_100_mo.sql. Le bucket reste privé, et ses types de fichiers ne changent pas.

update storage.buckets
set file_size_limit = 52428800
where id = 'pieces-jointes';
