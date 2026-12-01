-- Migration : ajout du champ language à la table exams
-- Idempotent : pas d'erreur si la colonne existe déjà
ALTER TABLE exams
  ADD COLUMN IF NOT EXISTS language VARCHAR(10) NOT NULL DEFAULT 'fr';
