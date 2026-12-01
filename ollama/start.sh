#!/bin/bash
set -e

MODELS=("mistral" "nomic-embed-text")

echo "[ollama] Démarrage du serveur Ollama..."
ollama serve &
OLLAMA_PID=$!

# Attendre que le serveur accepte les connexions
echo "[ollama] Attente de disponibilité du serveur..."
until ollama list > /dev/null 2>&1; do
  sleep 2
done
echo "[ollama] Serveur prêt."

# Tirer les modèles manquants
for MODEL in "${MODELS[@]}"; do
  if ollama list | grep -q "^${MODEL}"; then
    echo "[ollama] Modèle '${MODEL}' déjà présent, skip."
  else
    echo "[ollama] Téléchargement du modèle '${MODEL}'..."
    ollama pull "${MODEL}"
    echo "[ollama] Modèle '${MODEL}' installé."
  fi
done

echo "[ollama] Tous les modèles sont prêts."

# Garder Ollama au premier plan
wait $OLLAMA_PID
