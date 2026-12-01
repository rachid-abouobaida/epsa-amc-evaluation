FROM ollama/ollama:latest

# Script de démarrage : lance le serveur puis tire les modèles si absents
COPY start.sh /start.sh
RUN chmod +x /start.sh

ENTRYPOINT ["/start.sh"]
