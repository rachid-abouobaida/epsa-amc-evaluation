/**
 * scanValidationService.js
 * ─────────────────────────
 * Appelle scan_validator.py (OpenCV + NumPy) sur un fichier image/PDF
 * et retourne un rapport de qualité structuré.
 */

const { execFile } = require('child_process');
const path         = require('path');

const VALIDATOR_SCRIPT = path.join(__dirname, 'scan_validator.py');

/**
 * Valide un scan via le script Python OpenCV.
 *
 * @param {string} filePath  Chemin absolu vers l'image ou le PDF
 * @returns {Promise<{
 *   valid:   boolean,
 *   score:   number,       // 0–100
 *   issues:  string[],     // liste des problèmes détectés
 *   details: object        // rapport détaillé par check
 * }>}
 */
function validateScan(filePath) {
  return new Promise((resolve) => {
    execFile(
      'python3',
      [VALIDATOR_SCRIPT, filePath],
      { timeout: 30_000, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          console.warn('[ScanValidator] Script error:', err.message, stderr);
          // En cas d'erreur du script, on laisse passer (non bloquant)
          return resolve({
            valid: true,
            score: 100,
            issues: [],
            details: {},
            warning: `Validation indisponible: ${err.message}`
          });
        }

        try {
          const result = JSON.parse(stdout.trim());
          resolve(result);
        } catch (parseErr) {
          console.warn('[ScanValidator] JSON parse error:', parseErr.message);
          resolve({
            valid: true,
            score: 100,
            issues: [],
            details: {},
            warning: 'Réponse invalide du validateur'
          });
        }
      }
    );
  });
}

module.exports = { validateScan };
