-- Espace CSE, pièces jointes aux questions : la limite passe de 5 Mo à 100 Mo (104 857 600 octets).
-- À exécuter après 0013_supprimer_annulations.sql, sur un projet déjà en service.
-- Le bucket reste privé, et ses types de fichiers (photos JPEG et PDF) ne changent pas.

update storage.buckets
set file_size_limit = 104857600
where id = 'pieces-jointes';
