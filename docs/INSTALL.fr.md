# Guide d'installation (pour débuter)

🇬🇧 [English version](INSTALL.md)

## 1. Installer Python (une seule fois)

1. Téléchargez Python 3.10 ou plus récent sur https://www.python.org/downloads/.
2. **Windows :** sur le premier écran, cochez **« Add python.exe to PATH »**.

## 2. Récupérer le projet

Sur GitHub, cliquez sur **Code**, puis **Download ZIP**, et décompressez le fichier.

## 3. Le lancer

| Système | Que faire |
|---|---|
| Windows | Double-cliquez sur `scripts/run.bat` |
| macOS / Linux | Ouvrez un terminal dans le dossier et tapez `./scripts/run.sh` |

Votre navigateur ouvre http://localhost:8090. Pour arrêter : `Ctrl + C` dans la fenêtre du terminal.

## En cas de problème

| Problème | Solution |
|---|---|
| `python` n'est pas reconnu | Réinstallez Python en cochant « Add python.exe to PATH » |
| `./scripts/run.sh: Permission denied` | Tapez une fois `chmod +x scripts/run.sh` |
| Le port 8090 est déjà pris | `python scripts/serve.py 8091` |
| Page vide en ouvrant `index.html` | Les navigateurs bloquent cette méthode : utilisez `scripts/run.bat` ou `scripts/run.sh` |
